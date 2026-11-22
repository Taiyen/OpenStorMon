"""data_status: whether NG collects objects now (the connection, NG's connection and data state with its reason,
since when, the last data), or the connection and data outages NG recorded over a number of days."""

from __future__ import annotations

from typing import Any

from ..compose.collection import _holder
from ..compose.gaps import NOT_COMING
from ..compose.links import page_field
from ..compose.sentences import moment
from ..core.envelope import DEFAULT_PAGE_SIZE, RefsOut, ToolAnswer, empty_meaning, paged
from ..core.errors import NgError, Refusal
from ..core.period import RollingPeriod, window_of
from ..core.protocols import NgClient, RefStore, ToolCtx
from ..core.refs import Column
from .collection import MAX_ASKED, Collection, facts_for_items, read_collection
from .identity import rows_are
from .registry import tool
from .state import _object_columns, _page_row, _store_result, _target

__all__ = ["data_status", "DEFAULT_DAYS", "SITUATION_WORDS"]

#: The days of outages read when the question names none; the answer says so.
DEFAULT_DAYS = 30
#: What each of NG's situations is, in a person's words.
SITUATION_WORDS = {
    "not_collected": "no XorMon connection collects it, and XorMon recorded no problem for it",
    "switched_off": "its connection is switched off in XorMon",
    "connection_lost": "XorMon cannot connect",
    "data_failing": "data collection is failing",
    "ignored": "XorMon is set to ignore its connection and data state",
    "collecting": "collected normally",
    "unknown": "XorMon gives no connection or data state",
}
#: A last datum this close to now is said as when it came.
RECENT_MS = 3_600_000
#: What a state word alone leaves open when NG gives no reason and no time.
_UNSAID = {"ignored": "NG gives no reason for ignoring it", "not_collected": "NG has no record of collecting it",
           "unknown": SITUATION_WORDS["unknown"]}
_STATE_OF = {"not_collected": "no connection", "switched_off": "switched off", "ignored": "ignored",
             "collecting": "ok"}
STATE_ORDER = ("problems first (cannot connect, data failing, no connection, switched off, ignored), then collected "
               "normally")
_RANK = {"connection_lost": 0, "data_failing": 1, "not_collected": 2, "switched_off": 3, "ignored": 4, "unknown": 5,
         "collecting": 6}


def _read(ng: NgClient, ids: list[str] | None, *, start: int, end: int, problems_only: bool) -> list[Collection]:
    try:
        found = read_collection(ng, ids, start=start, end=end, problems_only=problems_only, quiet=False)
    except NgError as exc:
        if exc.status == 404:
            raise Refusal("unsupported", "This NG does not tell whether it collects the data of its objects.",
                          next_step="Say that this version of NG cannot answer it; health gives the connection and "
                                    "data state of the devices on NG's status page.") from exc
        raise exc.refusal(asked_ids=ids or ()) from exc
    return found or []


def _state_word(fact: dict[str, Any]) -> str:
    situation = fact["situation"]
    if situation in _STATE_OF:
        return _STATE_OF[situation]
    held = fact["connection_state"] if situation == "connection_lost" else fact["data_state"]
    return held or fact["connection_state"] or "unknown"


def _joined(pieces: list[str]) -> str:
    said = ""
    for piece in pieces:
        if not said:
            said = piece
        elif said[-1] in ".!?":
            said += f" {piece[:1].upper()}{piece[1:]}"
        else:
            said += f"; {piece}"
    return said


def _said(fact: dict[str, Any], timezone: str | None, now: int | None = None) -> str | None:
    """What the state word leaves unsaid: why, and since when no data has come when NG's own since does not say it."""
    situation = fact["situation"]
    # NG gave a state no situation fits: saying NG gives no state would be wrong
    if situation == "collecting" or (situation == "unknown" and (fact["connection_state"] or fact["data_state"])):
        return None
    last, since = fact["last_good_at"], fact["since"]
    holder, tie = _holder(fact)
    other = f"its {tie} {holder}" if tie else None
    # a lost connection's state word is NG's bare "error"
    lost = situation == "connection_lost" and not fact["why"]
    why = f"{SITUATION_WORDS['connection_lost']} to {other or 'it'}" if lost else fact["why"]
    source = f" from {other}" if other and not lost else ""
    came = None
    if situation == "switched_off" and last and since is None and (
            fact.get("came_since_start") or (now is not None and last >= now - RECENT_MS)):
        # data that came lately is said as when it came: 'no data has come since' would read as stopped long ago (SIM -
        # cohesity, 5 Oct: listed as switched off while its data came every minute)
        came = f"the last data{source} came on {moment(last, timezone)}"
    elif situation in NOT_COMING and since is None:
        came = (f"no data has come{source} since {moment(last, timezone)}" if last
                else f"NG holds no time of the last data{source}")
    elif situation in NOT_COMING and fact["since_at_least"] and last and last < since:
        # NG's since is only the oldest failed run it kept
        came = f"no data has come{source} since {moment(last, timezone)} and every data collection has failed"
    return _joined([one for one in (why, came) if one]) or _UNSAID.get(situation)


@tool("data_status")
def data_status(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    """Whether NG collects the asked objects now, or the outages it recorded; a read with no object asked names only
    the connections with a problem."""
    op = args.get("op") or "state"
    refs = args.get("object_refs")
    target = _target(tctx, store, ng, {"object_refs": refs} if refs else None, tool_name="data_status")
    ids = target.ids() if target.named else None
    if ids and len(ids) > MAX_ASKED:
        raise Refusal("malformed_request", f"{len(ids)} objects is more than one read of NG's data state takes "
                                           f"({MAX_ASKED}); narrow the set first.")
    now = tctx.now_ms()
    window = None
    if op == "outages":
        days = args.get("days") or DEFAULT_DAYS
        note = None if args.get("days") else f"no period was asked; the last {DEFAULT_DAYS} days are read"
        window = window_of(RollingPeriod(kind="rolling", rolling="lastDay", count=days),
                           timezone=tctx.call.timezone, now_ms=now, note=note)
    found = _read(ng, ids, start=window.from_ if window else now, end=window.to if window else now,
                  problems_only=not target.named)
    names = {item_id: held.name for item_id, held in target.known.items()}
    if target.named:
        facts = facts_for_items(found, names)
    else:
        facts = [{"item_id": None, "name": None, **one.to_json()} for one in found]
    answered = {one["item_id"] for one in facts if one["item_id"]}
    missing = [one for one in target.ids() if one not in answered]

    if op == "outages":
        rows = []
        for fact in facts:
            who = fact["name"] or fact["connection"] or ", ".join(fact["devices"])
            for outage in fact["outages"]:
                rows.append({"item_id": fact["item_id"], "object_ref": target.ref_of(fact["item_id"]), "name": who,
                             **page_field(fact["item_id"]),
                             "connection": fact["connection"], "type": outage["type"], "started": outage["started"],
                             "ended": outage["ended"], "reason": outage["reason"]})
        rows.sort(key=lambda row: -(row["started"] or 0))
        columns = [Column(key="name", label="Object", kind="text"), Column(key="type", label="Outage", kind="text"),
                   Column(key="started", label="From", kind="time"),
                   Column(key="ended", label="To", kind="time", empty_text="Still open"),
                   Column(key="reason", label="Reason", kind="text")]
        order = "newest outage first"
        summary: dict[str, Any] = {
            "outages": len(rows), "window": window.label if window else None,
            "outages_capped": any(one["outages_total"] > len(one["outages"]) for one in facts),
            **rows_are("event", "connection and data outages NG recorded, each with its start, its end (none while "
                                "still open) and NG's reason")}
        empty_key = "data_status/outages"
    else:
        rows = []
        for fact in sorted(facts, key=lambda one: _RANK.get(one["situation"], len(_RANK))):
            rows.append({"item_id": fact["item_id"], "object_ref": target.ref_of(fact["item_id"]),
                         **page_field(fact["item_id"]),
                         "name": fact["name"] or fact["connection"], "platform": fact["platform_label"]
                         or fact["platform"], "kind": None, "connection": fact["connection"],
                         "state": _state_word(fact), "situation": SITUATION_WORDS[fact["situation"]],
                         "since": fact["since"], "since_at_least": fact["since_at_least"], "reason": fact["why"],
                         "note": _said(fact, tctx.call.timezone, now), "last_data": fact["last_good_at"],
                         # the door answers as of this read when NG's own state row keeps no time
                         "as_of": fact["as_of"] or now})
        columns = _object_columns()[:2] + [
            Column(key="connection", label="Connection", kind="text"),
            Column(key="state", label="Data collection", kind="status", palette="health"),
            Column(key="situation", label="Situation", kind="text"), Column(key="since", label="Since", kind="time"),
            Column(key="reason", label="Reason", kind="text"), Column(key="last_data", label="Last data", kind="time")]
        order = STATE_ORDER
        summary = {"rows": len(rows),
                   "by_situation": {key: sum(1 for one in facts if one["situation"] == key)
                                    for key in SITUATION_WORDS if any(one["situation"] == key for one in facts)},
                   **rows_are("health", "objects or connections, each with whether NG collects their data now, "
                                        "since when a problem lasts and NG's reason")}
        empty_key = "data_status"
    # an object may have several outages: the count is of rows, never of objects
    summary["count"] = len(rows)
    if not target.named:
        summary["read"] = "only the connections with a connection or data problem"
    empty = empty_meaning(empty_key) if not rows else None
    ref = _store_result(tctx, store, tool_name="data_status", args=args, subject=target.result_subject(),
                        columns=columns, data={"rows": rows}, summary=summary, window=window,
                        empty=empty, coverage=target.scope_coverage(), missing=missing, complete=target.complete,
                        row_count=len(rows))
    notes = list(target.notes)
    if window is not None and window.note:
        notes.append(f"No period was asked: the last {DEFAULT_DAYS} days were read, and the answer says so.")
    answer = ToolAnswer(tool="data_status", refs_out=RefsOut(result_ref=ref), summary=summary, window=window,
                        empty=empty, coverage=target.scope_coverage(), missing_ids=missing,
                        extras={"read_at": now}, notes=notes)
    return paged(answer, [_page_row(row) for row in rows], page_size=DEFAULT_PAGE_SIZE, complete=target.complete,
                 order=order)
