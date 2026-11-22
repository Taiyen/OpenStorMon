"""Turns editor picks (bindings) into object refs: visibility checked against NG before the turn, refs made in it."""

from __future__ import annotations

import logging
import time
from dataclasses import dataclass, field
from typing import Any, Mapping, Sequence

from ..compose.links import keeping_pages
from ..core.ask import AskRequest, Binding
from ..core.bindings import check_bindings
from ..core.deadline import TimedNg
from ..core.errors import BindingRefused, NgError, Refusal
from ..core.protocols import NgClient, RefStore, ToolCtx
from ..core.refs import ObjectRef, Origin
from ..store.access import NotConfirmed, ask_access

LOG = logging.getLogger("pyxbotagent.agent.composer")

#: Seconds NG has to confirm the picks before the turn; the person waits on it.
COMPOSER_BUDGET_S = 5.0
NOT_CONFIRMED_SAID = "XorMon did not confirm the selected objects. Nothing was sent."
NO_CLIENT_SAID = ("No NG client is installed in this service, so the selected objects cannot be confirmed. Nothing "
                  "was sent.")
NAME_CHARS = 60
COUNT_NOT_CONFIRMED = "same-name count not confirmed by this NG"
COUNT_NOT_READ = "same-name count not read: NG did not answer"


def _name(binding: Binding) -> str:
    return " ".join(binding.text.split())[:NAME_CHARS] or "the selection"


def _not_visible(bindings: Sequence[Binding], gone: list[int]) -> BindingRefused:
    names = list(dict.fromkeys(f"'{_name(bindings[index])}'" for index in gone))
    listed = names[0] if len(names) == 1 else ", ".join(names[:-1]) + " and " + names[-1]
    verb, it = ("is", "it") if len(names) == 1 else ("are", "they")
    said = (f"{listed} {verb} not available to you in XorMon any more: {it} may have been removed or your access "
            f"changed. Pick {'it' if len(names) == 1 else 'them'} again or send the sentence without the selection.")
    return BindingRefused("binding_not_visible", said,
                          detail={"reason": "not_visible",
                                  "bindings": [{"index": index, "item_id": bindings[index].target.item_id}
                                               for index in gone]})


def _not_confirmed(exc: Refusal) -> BindingRefused:
    """NG's own check failed (no answer, bad key, broken response) or NG refused it (no licence, no access), said
    with NG's refusal sentence; neither says anything about the objects themselves."""
    status = exc.detail.get("status") if isinstance(exc.detail, dict) else None
    LOG.warning("NG did not confirm the picked objects: %s (NG status %s)", exc.code, status)
    if exc.code == "timeout":
        return BindingRefused("timeout", NOT_CONFIRMED_SAID, status=504)
    if exc.code == "ng_not_configured":
        return BindingRefused("ng_not_configured", NO_CLIENT_SAID, status=503)
    if exc.code == "no_access":
        door = exc.detail.get("door") if isinstance(exc.detail, dict) else None
        # never 401/403 outward: Nest reads those on the ask route as its own service token failing
        return BindingRefused("no_access", exc.message, status=402 if status == 402 else 400,
                              detail={"reason": "no_access", "status": status, "door": door})
    return BindingRefused("ng_error", NOT_CONFIRMED_SAID, status=502)


def _rows_by_id(data: Any) -> dict[str, dict[str, Any]]:
    """NG's rows of the access call by their item ids: a bare list, or the data or items of its answer."""
    if isinstance(data, dict) and "data" in data:
        data = data["data"]
    if isinstance(data, dict):
        data = data.get("items")
    rows = [row for row in data if isinstance(row, dict)] if isinstance(data, list) else []
    return {str(row.get("item_id")): row for row in rows if str(row.get("item_id") or "").strip()}


def _visible_one_by_one(ng: NgClient, item_ids: list[str]) -> dict[str, dict[str, Any]]:
    """After NG refused the call for all the picks together: each object alone, so only those NG refuses fall."""
    rows: dict[str, dict[str, Any]] = {}
    for item_id in item_ids:
        try:
            rows.update(_rows_by_id(ask_access(ng, [item_id])))
        except NotConfirmed:
            continue
        except Refusal as exc:
            if exc.code == "unknown_item":  # gone and not shown read alike
                continue
            raise _not_confirmed(exc) from None
    return rows


def _close(client: Any) -> None:
    for name in ("take_calls", "close"):
        step = getattr(client, name, None)
        if callable(step):
            try:
                step()
            except Exception:  # noqa: BLE001 - a client that does not let go cleanly changes no answer
                pass


def composer_rows(runtime: Any, request: AskRequest) -> dict[str, dict[str, Any]]:
    """Row of every picked object, by item id, once NG confirms visibility; raises BindingRefused otherwise.
    Runs before the turn, so a refusal leaves no thread, turn or ref behind."""
    bindings = list(request.bindings or [])
    if not bindings:
        return {}
    check_bindings(request.message, bindings)
    from ..tools.identity import hit_of, reading  # the tools load with the registry, not with this module

    factory = runtime.ng_factory
    if factory is None:
        raise BindingRefused("ng_not_configured", NO_CLIENT_SAID, status=503)
    try:
        client = factory(request.context, request.credentials)
    except Refusal as exc:
        raise _not_confirmed(exc) from None
    started = time.monotonic()
    # rows name their parents as the chat reads them
    ng = reading(TimedNg(keeping_pages(client), lambda: COMPOSER_BUDGET_S - (time.monotonic() - started),
                         reserve_s=0.0))
    item_ids = list(dict.fromkeys(one.target.item_id for one in bindings))
    try:
        try:
            rows = _rows_by_id(ask_access(ng, item_ids))
        except NotConfirmed:
            rows = _visible_one_by_one(ng, item_ids)
        except Refusal as exc:
            if exc.code != "unknown_item":
                raise _not_confirmed(exc) from None
            rows = _visible_one_by_one(ng, item_ids)
    finally:
        _close(client)
    gone = [index for index, one in enumerate(bindings) if one.target.item_id not in rows]
    if gone:
        raise _not_visible(bindings, gone)
    if any(hit_of(rows[item_id]) is None for item_id in item_ids):
        # NG showed the object but its row names no platform or kind: no ref can be made of it
        LOG.warning("NG answered a picked object with a row that names no platform or kind")
        raise BindingRefused("ng_error", NOT_CONFIRMED_SAID, status=502)
    return {item_id: rows[item_id] for item_id in item_ids}


def _same_name_count(ng: NgClient, text: str, notes: list[str]) -> int:
    """How many objects NG counts under exactly this name, only when NG confirms an equality match (not a substring one)."""
    from ..tools.identity import read_search, reading

    try:
        found = read_search(reading(ng), {"search": text, "name_op": "eq", "limit": 1})
    except (NgError, Refusal):
        notes.append(COUNT_NOT_READ)
        return 1
    finally:
        ng.take_calls()
    if str((found.name_filter or {}).get("op") or "") == "eq":
        return max(1, found.total)
    notes.append(COUNT_NOT_CONFIRMED)
    return 1


def composer_objects(tctx: ToolCtx, store: RefStore, ng: NgClient, rows: Mapping[str, dict[str, Any]],
                     bindings: Sequence[Binding], turn_seq: int, *, notes: list[str] | None = None,
                     meta: Any = None) -> list[tuple[ObjectRef, Binding]]:
    """Ref for every picked object, in binding order, built only from the row the pre-turn check already fetched
    (origin composer_pick); extra trace notes go to `notes`."""
    from ..tools.identity import hit_of, keep_object_ref

    said = notes if notes is not None else []
    ctx = tctx.call
    made: list[tuple[ObjectRef, Binding]] = []
    for binding in bindings:
        row = rows.get(binding.target.item_id)
        hit = hit_of(row) if row is not None else None
        if hit is None:
            continue  # pre-turn check already filtered these out
        hinted = [one for one in (binding.target.platform, binding.target.kind) if one]
        if (binding.target.platform not in (None, hit.platform)) or (binding.target.kind not in (None, hit.kind)):
            said.append(f"editor pick: {binding.text}: the editor said {' · '.join(hinted)}, NG says "
                        f"{hit.platform} · {hit.kind}; NG's row stands")
        held = store.object_refs_for_item(ctx, hit.item_id)
        found = held[0].candidates_found if held else _same_name_count(ng, binding.text, said)
        origin = Origin(turn_seq=turn_seq, how="composer_pick", phrase=binding.text)
        obj = keep_object_ref(tctx, store, hit, status="confirmed", candidates_found=found, origin=origin,
                              verified_by="access_check", meta=meta)
        # this pick's origin wins now, like the page's own object takes the page as its origin
        now = tctx.now_ms()
        obj = obj.model_copy(update={"status": "confirmed", "origin": origin, "verified_by": "access_check",
                                     "verified_at": now, "access_checked_at": now})
        store.put_object_ref(ctx, obj)
        made.append((obj, binding))
    return made


def _platform_label(meta: Any, platform: str) -> str | None:
    try:
        return meta.platform_label(platform) if meta is not None else None
    except Exception:  # noqa: BLE001 - a label NG does not give is said by its key
        return None


def pick_words(obj: ObjectRef, meta: Any) -> list[str]:
    """Words that distinguish a picked object: kind label, platform label (or its key), and parent name if any."""
    words = [obj.kind_label or obj.kind, _platform_label(meta, obj.platform) or obj.platform,
             obj.parent.name if obj.parent is not None and obj.parent.name else None]
    return [one for one in words if one]


def picks_note(made: Sequence[tuple[ObjectRef, Binding]], meta: Any) -> str | None:
    """The line the model reads about the objects the sentence named by picks, None without picks."""
    objects = list({obj.ref: obj for obj, _binding in made}.values())
    if not objects:
        return None
    listed = ", ".join(f'{obj.ref} "{obj.name}" ({" · ".join(pick_words(obj, meta))})' for obj in objects)
    one = len(objects) == 1
    it, comes = ("it", "it comes") if one else ("them", "they come")
    return (f"Named in this sentence (picked in the editor): {listed}. For this sentence {comes} before the Subject "
            f"line above; the sentence says what to do with {it}; read nothing about {it} on your own and never "
            f"look {it} up by name again.")


@dataclass
class Picked:
    """What the turn takes from the picks: the refs, the steps of the trace (with the ref each one made) and the
    line the model reads."""

    made: list[tuple[ObjectRef, Binding]] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)
    checks: list[tuple[str, list[str]]] = field(default_factory=list)
    said: str | None = None


def picks_in_turn(tctx: ToolCtx, store: RefStore, ng: NgClient, rows: Mapping[str, dict[str, Any]],
                  bindings: Sequence[Binding], turn_seq: int) -> Picked:
    """Runs composer_objects for a turn and builds the trace lines and the note the model reads; labels come
    through the shared label cache."""
    if not bindings:
        return Picked()
    from ..tools.identity import labels_source

    try:
        meta = labels_source(tctx, ng)
        notes: list[str] = []
        made = composer_objects(tctx, store, ng, rows, bindings, turn_seq, notes=notes, meta=meta)
    finally:
        ng.take_calls()  # what was read for the picks is not a call of the model's first tool
    checks = [(f"editor pick: {binding.text} → {obj.ref} ({', '.join(pick_words(obj, meta))}; NG confirmed)",
               [obj.ref]) for obj, binding in made]
    return Picked(made=made, notes=notes, checks=checks, said=picks_note(made, meta))


__all__ = ["COMPOSER_BUDGET_S", "NOT_CONFIRMED_SAID", "Picked", "composer_objects", "composer_rows", "pick_words",
           "picks_in_turn", "picks_note"]
