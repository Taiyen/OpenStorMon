"""health_history: the health problems NG recorded for objects over a period (warning, error, unknown), per object:
how many began in the period, how long each state lasted inside it and the newest problem with NG's reason. Read from
NG's public health_history door, never inferred from the state now (health) or from alerts."""

from __future__ import annotations

from typing import Any

from ..compose.links import page_field
from ..core.envelope import DEFAULT_PAGE_SIZE, RefsOut, ToolAnswer, empty_meaning, paged
from ..core.parts import RECORDS_ARE, Narrowed
from ..core.errors import NgError, Refusal
from ..core.period import RollingPeriod, window_of
from ..core.protocols import NgClient, RefStore, ToolCtx
from ..core.refs import Column
from .identity import rows_are
from .registry import tool
from .state import _dicts, _in_scope, _object_columns, _page_row, _payload, _store_result, _target

__all__ = ["health_history", "HEALTH_HISTORY_PATH", "DEFAULT_DAYS"]

HEALTH_HISTORY_PATH = "health_history"
#: The days read when the question names no period; the answer says so.
DEFAULT_DAYS = 30
#: NG reads at most this many asked objects at once.
MAX_ASKED = 200
#: The problem states NG records, worst first.
STATES = ("error", "warning", "unknown")
HOUR_MS = 3_600_000
#: How each ordering is said.
#: What a ranking ranks by, as the answer names it.
RANKED_BY = {"changes": "health problems begun", "hours_in_problem": "hours in a problem state"}
ORDER_WORDS = {("changes", "desc"): "most health changes first", ("changes", "asc"): "fewest health changes first",
               ("hours_in_problem", "desc"): "longest in a problem state first",
               ("hours_in_problem", "asc"): "shortest in a problem state first"}


def _read(ng: NgClient, body: dict[str, Any], ids: list[str]) -> list[dict[str, Any]]:
    try:
        data = ng.post(HEALTH_HISTORY_PATH, body)
    except NgError as exc:
        if exc.status == 404:
            raise Refusal("unsupported", "This NG does not give the history of its health states.",
                          next_step="Say that this version of NG keeps no readable health history; health gives "
                                    "the state now.") from exc
        raise exc.refusal(asked_ids=ids) from exc
    return _dicts(_payload(data))


def _hours(ms: Any) -> float:
    return round(ms / HOUR_MS, 2) if isinstance(ms, (int, float)) and not isinstance(ms, bool) else 0.0


@tool("health_history")
def health_history(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    """The recorded health problems of the asked objects, a held set, a scope or an area (or of everything the caller
    may see) over a period; ranked by code when an ordering is asked."""
    target = _target(tctx, store, ng, args.get("subject"), tool_name="health_history")
    ids = target.ids() if target.named else None
    if ids and len(ids) > MAX_ASKED:
        raise Refusal("malformed_request", f"{len(ids)} objects is more than one read of NG's health history takes "
                                           f"({MAX_ASKED}); narrow the set first.")
    now = tctx.now_ms()
    note = None if args.get("period") else f"no period was asked; the last {DEFAULT_DAYS} days are read"
    period = args.get("period") or RollingPeriod(kind="rolling", rolling="lastDay", count=DEFAULT_DAYS)
    window = window_of(period, timezone=tctx.call.timezone, now_ms=now, note=note)
    statuses = [one for one in STATES if one in (args.get("statuses") or STATES)]
    body: dict[str, Any] = {"start": window.from_, "end": window.to, "statuses": statuses}
    if ids:
        body["item_ids"] = ids
    found = _read(ng, body, ids or [])
    rows: list[dict[str, Any]] = []
    # asked objects NG answered with an empty history: answered, but not an object with a problem
    quiet: set[str] = set()
    other_kinds = 0
    # what NG recorded a problem for beyond the scope's kind, by class and kind: never said as none recorded
    left_out: dict[str, int] = {}
    for one in found:
        item_id = str(one.get("item_id") or "")
        platform, kind = str(one.get("hw_type") or "") or None, str(one.get("subsystem") or "") or None
        if not target.named:
            if target.scope is not None:
                inside = _in_scope(target.scope, platform, kind)
                if not inside:
                    if inside is None:
                        other_kinds += 1
                        said = f"{target.class_of(platform) or 'no class'} {kind or 'object'}"
                        left_out[said] = left_out.get(said, 0) + 1
                    continue
            if target.area is not None and not target.area.holds(platform):
                continue
        spent = one.get("ms_in_state") if isinstance(one.get("ms_in_state"), dict) else {}
        events = _dicts(one.get("events"))
        if not int(one.get("periods") or 0) and not events and not args.get("ordering"):
            # no period and no event is none recorded, kept only where a ranking orders the objects asked
            quiet.add(item_id)
            continue
        newest = events[0] if events else {}
        row = {"item_id": item_id or None, "object_ref": target.ref_of(item_id),
               "name": str(one.get("label") or item_id), "platform": platform, "kind": kind,
               "changes": int(one.get("changes") or 0), "periods": int(one.get("periods") or 0),
               **{f"hours_{state}": _hours(spent.get(state)) for state in STATES},
               "hours_in_problem": round(sum(_hours(spent.get(state)) for state in statuses), 2),
               "last_state": newest.get("status"), "last_began": newest.get("started_at"),
               "last_ended": newest.get("ended_at"), "last_reason": newest.get("reason")}
        rows.append(row)
    if not rows and left_out:
        # NG keeps health for the objects it watches (devices, mostly); a kind that holds none of the recorded problems
        # is a scope the problems were not read for, never an answer that none were recorded
        kinds = target.scope.kind if target.scope is not None else None
        listed = ", ".join(f"{count} {said}" for said, count in sorted(left_out.items(), key=lambda one: -one[1]))
        raise Refusal("unknown_scope_value",
                      f"NG recorded health problems in the period for {other_kinds} object(s), none of kind "
                      f"{kinds!r}: {listed}. NG records health for the objects it watches, so the scope's kind holds "
                      "no health history here.",
                      detail={"recorded_for": left_out, "scope_kind": kinds},
                      next_step="Send subject {\"scope\": {\"class\": ...}} for the watched objects of one area (the "
                                "class the question names) or no subject for all; never answer that no problem was "
                                "recorded.")
    ordering = args.get("ordering") if isinstance(args.get("ordering"), dict) else None
    by = (ordering or {}).get("by") or "changes"
    direction = (ordering or {}).get("direction") or "desc"
    rows.sort(key=lambda row: (row["name"] or "").casefold())
    rows.sort(key=lambda row: (row[by], row["hours_in_problem"] if by == "changes" else row["changes"]),
              reverse=direction == "desc")
    ranked = len(rows)
    if ordering and ordering.get("limit"):
        rows = rows[:int(ordering["limit"])]
    for row in rows:
        # the page NG gave the object, for the rows the table keeps (the log line counts these)
        row.update(page_field(row["item_id"]))
        number = row[by]
        row["value"] = number
        row["text"] = (f"{number} change{'' if number == 1 else 's'}" if by == "changes"
                       else f"{number:g} h in a problem state")
    order = ORDER_WORDS[(by, direction)]
    columns = _object_columns()[:3] + [
        Column(key="changes", label="Problems begun in the period", kind="number"),
        Column(key="hours_error", label="Hours in error", kind="number"),
        Column(key="hours_warning", label="Hours in warning", kind="number"),
        Column(key="hours_unknown", label="Hours unknown", kind="number"),
        Column(key="last_state", label="Newest problem", kind="status", palette="health"),
        Column(key="last_began", label="It began", kind="time"),
        Column(key="last_ended", label="It ended", kind="time", empty_text="Still open"),
        Column(key="last_reason", label="NG's reason", kind="text")]
    summary: dict[str, Any] = {
        "count": len(rows), "ranked": ranked, "states": statuses, "window": window.label, "order": order,
        "ranked_by": RANKED_BY[by],
        **rows_are("object", "objects with a health problem NG recorded in the period, each with how many problems "
                             "began in it, the hours of each state inside it and the newest problem with NG's reason"),
        RECORDS_ARE: "event"}
    if not target.named:
        summary["read"] = "only the objects with a recorded health problem in the period"
    empty = empty_meaning("health_history") if not rows else None
    # a ranking cut at its limit keeps only its first rows: the set says it was narrowed, never all there was
    narrowed = (Narrowed(by=f"ranking: the {len(rows)} {order}", asked=ranked, outside=ranked - len(rows))
                if len(rows) < ranked else None)
    answered = {row["item_id"] for row in rows} | quiet
    missing = [one for one in target.ids() if one not in answered]
    ref = _store_result(tctx, store, tool_name="health_history", args=args, subject=target.result_subject(),
                        columns=columns, data={"rows": rows}, summary=summary, window=window, empty=empty,
                        coverage=target.scope_coverage(), missing=missing, complete=target.complete,
                        row_count=len(rows), narrowed=narrowed)
    notes = list(target.notes)
    if note:
        notes.append(f"No period was asked: the last {DEFAULT_DAYS} days were read, and the answer says so.")
    if other_kinds:
        notes.append(f"{other_kinds} object(s) of other kinds of the scope's platforms had a recorded problem; they "
                     "are left out.")
    answer = ToolAnswer(tool="health_history", refs_out=RefsOut(result_ref=ref), summary=summary, window=window,
                        empty=empty, narrowed=narrowed, coverage=target.scope_coverage(), missing_ids=missing,
                        extras={"read_at": now}, notes=notes)
    return paged(answer, [_page_row(row) for row in rows], page_size=DEFAULT_PAGE_SIZE, complete=target.complete,
                 order=order)
