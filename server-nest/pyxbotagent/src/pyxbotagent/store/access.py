"""The one live access check (POST exporter/configuration, typed) used both for a first read and every later read of
stored data: nothing is cached, and every item_id found in the data (except a cell marked link_only) is checked
before anything is shown. Works over any RefStore (the memory store or a turn's buffer)."""

from __future__ import annotations

import logging
from dataclasses import dataclass, field
from typing import Any

from ..core.errors import ACCESS_NOT_CONFIRMED, NgError, Refusal
from ..core.ids import is_ref
from ..core.protocols import NgClient, RefStore
from ..core.context import CallContext
from ..core.datapage import LINK_ONLY
from ..core.refs import Result, ResultAccess

LOG = logging.getLogger("pyxbotagent.access")

CONFIGURATION_PATH = "exporter/configuration"
#: What the person reads whenever NG does not confirm access - one message for every case, never a guessed reason.
NOT_CONFIRMED_SENTENCE = ACCESS_NOT_CONFIRMED
#: The same sentence under the name the data page reads it by.
FORBIDDEN_SENTENCE = NOT_CONFIRMED_SENTENCE


@dataclass
class ResultRead:
    """What reading a stored result gave: the outcome, the data if present and allowed, and the ids checked/left out."""

    access: ResultAccess
    result: Result | None = None
    data: Any = None
    checked_at: int | None = None
    item_ids: list[str] = field(default_factory=list)
    left_out: list[str] = field(default_factory=list)

    @property
    def outcome(self) -> str:
        return self.access.outcome


@dataclass
class Behind:
    """NG objects behind a stored result: ids to check, its selection, whether the identity still holds, and ids left out."""

    item_ids: list[str]
    selection_ref: str | None
    held: bool
    left_out: list[str] = field(default_factory=list)


class NotConfirmed(Exception):
    """Access check got a 403: NG didn't confirm every id is visible (unknown and invisible ids refuse alike)."""

    #: What every reader of this event says to the person.
    sentence = NOT_CONFIRMED_SENTENCE

    def __init__(self, status: int, said: str, item_ids: list[str]) -> None:
        super().__init__(f"NG answered {status} to the access check")
        self.status = status
        self.said = said
        self.item_ids = item_ids

    def detail(self) -> dict[str, Any]:
        return {"status": self.status, "ng_said": self.said, "asked": len(self.item_ids)}


def item_ids_in(data: Any) -> list[str]:
    """Every item_id found anywhere in the data, in order, once - except a cell marked link_only, whose id is a link target, not an object being reported on."""
    found: dict[str, None] = {}
    stack = [data]
    while stack:
        part = stack.pop()
        if isinstance(part, dict):
            value = part.get("item_id")
            if isinstance(value, str) and value.strip() and part.get(LINK_ONLY) is not True:
                found.setdefault(value, None)
            stack.extend(reversed(list(part.values())))
        elif isinstance(part, (list, tuple)):
            stack.extend(reversed(part))
    return list(found)


def _held(store: RefStore, ctx: CallContext, getter: str, ref: str) -> Any:
    """A ref this owner still holds, or None when it is gone; any other refusal stands."""
    try:
        return getattr(store, getter)(ctx, ref)
    except Refusal as exc:
        if exc.code == "unknown_ref":
            return None
        raise


def subject_of(store: RefStore, ctx: CallContext, result: Result) -> tuple[list[str], str | None, bool]:
    """Item ids of a result's subject plus its selection, and whether that identity is still held (a result anchored on neither has no identity to reload)."""
    ids: list[str] = []
    held = True
    for ref in result.subject.object_refs:
        object_ref = _held(store, ctx, "get_object_ref", ref)
        if object_ref is None:
            held = False
        else:
            ids.append(object_ref.item_id)
    selection_ref = result.subject.selection_ref
    if selection_ref is None:
        linked = [one.ref for one in store.list_selections(ctx) if one.result_ref == result.ref]
        selection_ref = linked[0] if linked else None
    if selection_ref is not None:
        selection = _held(store, ctx, "get_selection", selection_ref)
        if selection is None:
            held = False
        else:
            ids.extend(selection.item_ids)
    anchored = bool(result.subject.object_refs) or selection_ref is not None
    return ids, selection_ref, held and anchored


def _unique(ids: list[str], leave_out: list[str]) -> list[str]:
    skip = set(leave_out)
    seen: dict[str, None] = {}
    for one in ids:
        if one not in skip:
            seen.setdefault(one, None)
    return list(seen)


def objects_behind(store: RefStore, ctx: CallContext, result: Result, data: Any) -> Behind:
    """NG objects behind a result: ids from its subject plus every item_id in its data; a subject id the result
    reports missing with no trace in the data is left out (see left_out)."""
    subject_ids, selection_ref, held = subject_of(store, ctx, result)
    data_ids = item_ids_in(data) if data is not None else []
    shown = set(data_ids)
    left_out = [one for one in dict.fromkeys(result.missing_ids) if one not in shown and one in set(subject_ids)]
    return Behind(item_ids=_unique(subject_ids + data_ids, left_out), selection_ref=selection_ref, held=held,
                  left_out=left_out)


def ask_access(ng: NgClient, item_ids: list[str], *, properties: list[str] | None = None) -> Any:
    """The one access call: POST exporter/configuration, typed, for every id. Raises NotConfirmed on 403, else the
    refusal the error means - data is never served unchecked."""
    ids = list(item_ids)
    try:
        return ng.post(CONFIGURATION_PATH, {"uuids": ids, "typed": True, "properties": list(properties or [])})
    except NgError as err:
        if err.status == 403:
            raise NotConfirmed(403, err.body, ids) from None
        raise err.refusal(asked_ids=ids) from None


def verify_access(ng: NgClient, item_ids: list[str], *, now_ms: int) -> int:
    """ask_access for a reader that only needs the verdict; skips the call when there are no ids to check."""
    if item_ids:
        ask_access(ng, item_ids)
    return now_ms


def check_result_access(store: RefStore, ctx: CallContext, ng: NgClient, ref: str, *, now_ms: int) -> ResultRead:
    """Reads a stored result with a live access check: the outcome, and its data when present and allowed (reading
    it extends its expiry). An r_ ref this owner doesn't hold answers outcome unknown_ref."""
    try:
        result = store.get_result(ctx, ref)
    except Refusal as exc:
        if exc.code == "unknown_ref" and is_ref(ref, "r"):
            return ResultRead(access=ResultAccess(ref=ref, outcome="unknown_ref", reload_possible=False))
        raise
    present = result.data.state == "present"
    data: Any = None
    if present:
        try:
            data = store.read_result_data(ctx, ref)
        except Refusal as exc:
            if exc.code != "result_expired":
                raise
            present = False
            result = store.get_result(ctx, ref)
    behind = objects_behind(store, ctx, result, data if present else None)
    selection_ref, held, ids = behind.selection_ref, behind.held, behind.item_ids
    if not present and not held:
        return ResultRead(access=ResultAccess(ref=ref, outcome="identity_expired", reload_possible=False,
                                              selection_ref=None), result=result)
    try:
        checked_at = verify_access(ng, ids, now_ms=now_ms)
    except NotConfirmed as refused:
        LOG.info("NG did not confirm access to the %d objects behind %s: %s", len(ids), ref, refused.said)
        return ResultRead(access=ResultAccess(ref=ref, outcome="forbidden", reload_possible=False,
                                              selection_ref=selection_ref), result=result, item_ids=ids,
                          left_out=behind.left_out)
    outcome = "data_present" if present else "data_expired_identity_present"
    return ResultRead(access=ResultAccess(ref=ref, outcome=outcome, reload_possible=held,
                                          selection_ref=selection_ref),
                      result=result, data=data if present else None, checked_at=checked_at, item_ids=ids,
                      left_out=behind.left_out)


def read_checked(store: RefStore, ctx: CallContext, ng: NgClient, ref: str, *, now_ms: int) -> ResultRead:
    """check_result_access, but refuses (with the matching code) instead of returning anything less than present, allowed data."""
    read = check_result_access(store, ctx, ng, ref, now_ms=now_ms)
    outcome = read.access.outcome
    if outcome == "data_present":
        return read
    detail = {"ref": ref, "outcome": outcome, "reload_possible": read.access.reload_possible,
              "selection_ref": read.access.selection_ref}
    if outcome == "forbidden":
        raise Refusal("no_access", FORBIDDEN_SENTENCE, detail=detail, for_person=True)
    if outcome == "data_expired_identity_present":
        state = read.result.data.state if read.result is not None else "expired"
        raise Refusal("result_expired", f"The data read before is {state}; the same objects are still held and can "
                                        "be read again.", detail={**detail, "state": state},
                      next_step=f"reload_result({ref}) reads them again.")
    if outcome == "identity_expired":
        raise Refusal("selection_expired", "The data read before and the set it was read for are no longer held; "
                                           "only a new selection, made on purpose, can answer again.", detail=detail)
    raise Refusal("unknown_ref", f"{ref} is not held in this thread or tool context.", detail=detail)


__all__ = ["CONFIGURATION_PATH", "FORBIDDEN_SENTENCE", "NOT_CONFIRMED_SENTENCE", "Behind", "NotConfirmed",
           "ResultRead", "ask_access",
           "check_result_access", "item_ids_in", "objects_behind", "read_checked", "subject_of", "verify_access"]
