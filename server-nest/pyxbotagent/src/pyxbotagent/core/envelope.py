"""Tool answer envelope (tool-envelope.json), bounded to MAX_ANSWER_BYTES; a page never stands in for the whole selection, which lives in result_ref."""

from __future__ import annotations

from typing import Any, Literal, Sequence

from pydantic import Field, model_validator

from .bounds import MAX_ANSWER_BYTES, fit, json_bytes
from .errors import Refusal, RefusalBody
from .ids import MeasureRefId, ResultRefId, SelectionRefId
from .model import TOOLS_CONTRACT, Bytes, ItemId, NonNegInt, ToolName, XbotModel
from .parts import AlsoPlatform, Coverage, CoveragePlatform, EmptyMeaning, ItemsDropped, Narrowed
from .period import Window
from .refs import MeasureRef, ObjectRefSummary
from .units import printable_unit

__all__ = [
    "AlsoPlatform", "Coverage", "CoveragePlatform", "EmptyMeaning", "ItemsDropped", "Narrowed", "Page", "RefsOut",
    "MeasureRefOut", "ToolAnswer", "ToolError", "EMPTY_MEANINGS", "empty_meaning", "page_facts", "paged", "finish",
    "MAX_ANSWER_BYTES", "DEFAULT_PAGE_SIZE", "MAX_PAGE_SIZE", "COUNT_ONLY_SAYS",
]

DEFAULT_PAGE_SIZE = 20
MAX_PAGE_SIZE = 100
#: Non-row parts (summary, extras, coverage) leave rows at least this much room; over that, their largest parts get described too.
MIN_ROWS_BYTES = 8_000
#: What a page says in place of its rows when only the number was asked.
COUNT_ONLY_SAYS = "Only the number was asked; rows were not read. Ask without count_only to list them."


class Page(XbotModel):
    """What one page shows, in numbers and in one sentence."""

    from_row: NonNegInt
    to_row: NonNegInt
    rows_in_page: NonNegInt
    rows_in_selection: NonNegInt
    next_offset: NonNegInt | None = None
    whole_selection_in_this_answer: bool
    page_size: int = Field(ge=1)
    shows: str
    order: str | None = None
    described_rows: NonNegInt | None = None
    note: str | None = None
    count_only: bool = False


class MeasureRefOut(XbotModel):
    """A measure ref as a tool hands it to the model: NG's unit key in `unit` and the unit a person reads in
    `unit_shortcut`. A caller that does not give the short form gets the one NG prints for the key."""

    ref: MeasureRefId
    label: str
    unit: str | None = None
    key: str | None = None
    measure_kind: Literal["metric", "property"]
    unit_shortcut: str | None = None

    @model_validator(mode="before")
    @classmethod
    def _printed_unit(cls, data: Any) -> Any:
        if isinstance(data, dict) and "unit_shortcut" not in data:
            data = {**data, "unit_shortcut": printable_unit(data.get("unit"))}
        return data

    @classmethod
    def of(cls, measure: MeasureRef) -> "MeasureRefOut":
        """The ref out of a measure ref, with NG's own short form of its unit when NG gave one."""
        return cls(ref=measure.ref, label=measure.label or measure.key or measure.ref, unit=measure.unit,
                   key=measure.key, measure_kind=measure.measure_kind,
                   unit_shortcut=printable_unit(measure.unit, shortcut=measure.shortcut))


class RefsOut(XbotModel):
    """Every ref this call created or confirmed."""

    object_refs: list[ObjectRefSummary] = Field(default_factory=list)
    selection_ref: SelectionRefId | None = None
    result_ref: ResultRefId | None = None
    measure_refs: list[MeasureRefOut] = Field(default_factory=list)

    def ids(self) -> list[str]:
        out = [one.ref for one in self.object_refs]
        out += [ref for ref in (self.selection_ref, self.result_ref) if ref]
        out += [one.ref for one in self.measure_refs]
        return out


class ToolAnswer(XbotModel):
    """One answer of one tool. `rows` is one bounded page; the whole data is behind refs_out.result_ref. `bytes` is
    the size of the answer as it travels and is set by finish(), the last step of every tool call."""

    contract: Literal["agent.tools/1"] = TOOLS_CONTRACT
    tool: ToolName
    refs_out: RefsOut = Field(default_factory=RefsOut)
    page: Page | None = None
    summary: dict[str, Any] = Field(default_factory=dict)
    window: Window | None = None
    empty: EmptyMeaning | None = None
    narrowed: Narrowed | None = None
    coverage: Coverage | None = None
    also_platforms: list[AlsoPlatform] = Field(default_factory=list)
    missing_ids: list[ItemId] = Field(default_factory=list)
    rows: list[Any] = Field(default_factory=list)
    extras: dict[str, Any] = Field(default_factory=dict)
    notes: list[str] = Field(default_factory=list)
    bytes: Bytes = Field(default=0, le=MAX_ANSWER_BYTES)


class ToolError(XbotModel):
    """The refusal form of a tool result: {contract, tool, error}."""

    contract: Literal["agent.tools/1"] = TOOLS_CONTRACT
    tool: ToolName
    error: RefusalBody


#: Per tool (or "<tool>/<variant>"), what an answer without data means and must not be read as.
#: Written for the assistant, not the person - the composer speaks these in its own words (pyxbotagent.compose.facts).
EMPTY_MEANINGS: dict[str, tuple[str, tuple[str, ...]]] = {
    "search_objects": ("No object with this name was found in this installation.",
                       ("the object does not exist",)),
    "find_by_address": ("No object with a matching address was returned.", ("the address is unused",)),
    "list_objects": ("No object was returned for this request.", ("none exist",)),
    "relations": ("No related object was returned for this object in this direction.", ("the object is unknown",)),
    "relations/available_kinds": ("No related object of kind {kind} in this direction; this object has: "
                                  "{available_kinds}.",
                                  ("the object is unknown", "nothing of that sort is related to it")),
    "topology": ("No row of this topology type was returned for this request.",
                 ("not connected", "no dependencies")),
    "list_topology_types": ("No topology type was returned for this class.", ("the objects are not connected",)),
    "read_metrics": ("No value was returned for this set in this window.", ("zero",)),
    "read_metrics/objects": ("No value was returned for the objects in missing_ids in this window.",
                             ("zero", "the objects are unknown")),
    "read_metrics/narrowed": ("No object of this set was returned by this ranking or filter in this window.",
                              ("the objects are unknown", "zero")),
    "read_series": ("No series was returned for these objects in this window.", ("zero",)),
    "read_series/objects": ("No value was returned for the objects in missing_ids in this window.", ("zero",)),
    "distribution": ("No value was returned for this set in this window, so nothing was binned.", ("zero",)),
    "distribution/objects": ("No value was returned for the objects in missing_ids in this window; they are in no "
                             "bin.", ("zero",)),
    "read_properties": ("No value of the requested configuration properties was returned for these objects.",
                        ("empty value", "not set")),
    "read_properties/objects": ("An asked property was not returned for the objects in missing_ids.",
                                ("empty value", "not set")),
    "alerts_active": ("No NG alert rule is firing now for this scope.",
                      ("healthy", "no problems", "no vendor events", "nothing is watched")),
    "alert_events": ("No events from NG alert rules were recorded for this scope in this window.",
                     ("healthy", "no problems", "no vendor events", "nothing is watched")),
    "alert_rules": ("No alert rule was returned.", ("none exist",)),
    "alert_rules/groups": ("No alert group was returned.", ("none exist",)),
    "health": ("No health status was returned for the asked object or scope; its health cannot be determined from "
               "this answer.", ("healthy", "no problems")),
    "data_status": ("NG reports no connection or data problem now.", ("every measure has data",)),
    "data_status/outages": ("NG recorded no connection or data outage in this window.", ("every measure has data",)),
    "health_history": ("NG recorded no health problem for this scope in this window.",
                       ("healthy now", "nothing is watched")),
    "advisor": ("No right-sizing advice was returned for this platform and kind.",
                ("right-sized", "no change needed")),
    "advisor/objects": ("No advice was returned for the objects in missing_ids.",
                        ("right-sized", "no change needed")),
    "capacity_forecast": ("No object was returned for this set.", ("not filling up", "no capacity risk")),
    "capacity_forecast/objects": ("No capacity values were returned for the objects in missing_ids.",
                                  ("not filling up", "no capacity risk")),
    "logs": ("No log line was returned for this set in this window.", ("no errors", "no problems")),
    "custom_groups": ("No custom group was returned for these filters.", ("none exist",)),
    "custom_groups/items": ("No member was returned for this group.", ("the group is empty",)),
    "tags": ("No tag was returned.", ("none exist",)),
    "tags/categories": ("No tag category was returned.", ("none exist",)),
    "tags/items": ("No object carrying this tag was returned.", ("nothing carries the tag",)),
    "tags/item_tags": ("No tag was returned for this object.", ("the object is unknown",)),
    "reports": ("No scheduled report was returned for these filters.", ("none exist",)),
    "reports/mail_groups": ("No mail group was returned for these filters.", ("none exist",)),
    "devices": ("No root device was returned for these filters.", ("nothing is monitored",)),
}


class _Spoken(dict):
    """The fields of an answer as a sentence says them; a name the answer does not carry stays as written."""

    def __missing__(self, key: str) -> str:
        return "{" + key + "}"


def _spoken(value: Any) -> str:
    if isinstance(value, dict):
        return ", ".join(f"{key} ({count})" for key, count in value.items()) or "none"
    if isinstance(value, (list, tuple)):
        return ", ".join(str(one) for one in value) or "none"
    return "none" if value is None else str(value)


def empty_meaning(key: str, *, reason: str | None = None, source: Literal["tool", "backend"] = "tool",
                  **fields: Any) -> EmptyMeaning:
    """The meaning of an answer without data for `key` (an unknown variant falls back to the tool's own sentence); `reason` only when the backend gave one."""
    entry = EMPTY_MEANINGS.get(key) or EMPTY_MEANINGS.get(key.split("/", 1)[0])
    if entry is None:
        raise KeyError(f"no empty meaning is declared for {key!r}")
    statement, does_not_mean = entry
    if "{" in statement:
        statement = statement.format_map(_Spoken({name: _spoken(value) for name, value in fields.items()}))
    return EmptyMeaning(statement=statement, does_not_mean=list(does_not_mean), reason=reason, source=source)


def _rows_word(count: int) -> str:
    return "1 row" if count == 1 else f"{count} rows"


def page_facts(offset: int, shown: int, total: int, page_size: int, *, complete: bool = True,
               note: str | None = None, described: int = 0, inner_note: str | None = None,
               outside_described: bool = False, kept: bool = True, order: str | None = None,
               count_only: bool = False) -> Page:
    """What one page shows, in numbers and a sentence; any described/partial row or count-only means the data isn't all here."""
    end = offset + shown
    every_row = offset == 0 and shown == total
    whole = every_row and not (described or inner_note or outside_described)
    where = "kept under result_ref" if kept else "not kept (page.note)"
    if not shown:
        shows = COUNT_ONLY_SAYS if count_only else "no rows"
    else:
        span = f"row {offset + 1}" if shown == 1 else f"rows {offset + 1}-{end}"
        qualifier = ("the whole selection" if whole else "every row of the selection" if every_row
                     else "one page, not the whole selection")
        shows = f"{span} of {total}: {qualifier}"
        asked = min(page_size, total - offset)
        if shown < asked:
            shows += f" ({_rows_word(shown)}, not {asked}, to stay under {MAX_ANSWER_BYTES} bytes)"
        if inner_note:
            shows += f"; {inner_note}"
        if described:
            shows += (f"; {_rows_word(described)} described, too large for any answer: "
                      f"{'its' if described == 1 else 'their'} large fields are {where}, not in this answer")
    if outside_described:
        shows += f"; large parts beside the rows are {where}, not in this answer"
    if not complete:
        shows += "; the selection is not all there is (page.note)"
    return Page(from_row=offset + 1 if shown else 0, to_row=end, rows_in_page=shown, rows_in_selection=total,
                next_offset=end if end < total else None, whole_selection_in_this_answer=whole,
                page_size=page_size, shows=shows, order=order, described_rows=described or None, note=note,
                count_only=count_only)


def _inner_part(row: dict[str, Any], inner: str, start: int, count: int | None) -> dict[str, Any]:
    """A row with its inner list sliced from `start`, plus <inner>_total/_from/_to/_next_offset counters."""
    items = row[inner]
    shown = items[start:] if count is None else items[start:start + count]
    end = start + len(shown)
    out = {key: value for key, value in row.items() if key != inner}
    out.update({f"{inner}_total": len(items), f"{inner}_from": start + 1 if shown else 0, f"{inner}_to": end,
                f"{inner}_next_offset": end if end < len(items) else None, inner: shown})
    return out


def _inner_fit(row: dict[str, Any], inner: str, start: int, room: int) -> int:
    """How many items of a row's inner list, from `start`, fit into `room` bytes with the rest of the row."""
    used = json_bytes(_inner_part(row, inner, start, 0)) + 32  # the counters grow by a few digits
    count = 0
    for item in row[inner][start:]:
        cost = json_bytes(item) + (1 if count else 0)
        if used + cost > room:
            break
        used += cost
        count += 1
    while count and json_bytes(_inner_part(row, inner, start, count)) > room:
        count -= 1
    return count


def _told_row(row: Any, room: int, inner: str | None, start: int, kept: bool) -> tuple[Any, str]:
    """One row within `room` bytes: whole, part (inner list truncated from `start`), or described (large fields stored)."""
    if inner and isinstance(row, dict) and isinstance(row.get(inner), list):
        whole = _inner_part(row, inner, start, None)
        if json_bytes(whole) <= room:
            return whole, ("whole" if start == 0 else "part")
        count = _inner_fit(row, inner, start, room)
        if count:
            return _inner_part(row, inner, start, count), "part"
        return fit(row, room, kept), "described"
    if json_bytes(row) <= room:
        return row, "whole"
    return fit(row, room, kept), "described"


def paged(answer: ToolAnswer, rows: Sequence[Any], *, offset: int = 0, page_size: int = DEFAULT_PAGE_SIZE,
          complete: bool = True, note: str | None = None, order: str | None = None, count_only: bool = False,
          kept: bool = True, inner: str | None = None, inner_offset: int = 0) -> ToolAnswer:
    """Puts one page of `rows` into `answer`, bounded to MAX_ANSWER_BYTES; a row too large for any page is described, and with `inner` the first row may show part of that list from `inner_offset`. Raises Refusal on an out-of-range offset."""
    total = len(rows)
    if isinstance(offset, bool) or not isinstance(offset, int) or offset < 0:
        raise Refusal("malformed_request", "offset is a whole number, 0 or more (take it from page.next_offset).")
    if offset and offset >= total:
        raise Refusal("malformed_request", f"offset {offset} is past the end of the selection, which has "
                                           f"{_rows_word(total)}; the first row is offset 0.",
                      detail={"rows_in_selection": total})
    page_size = max(1, min(int(page_size), MAX_PAGE_SIZE))
    wanted = list(rows[offset:offset + page_size])
    if inner_offset:
        first = wanted[0] if wanted else None
        held = first.get(inner) if inner and isinstance(first, dict) else None
        count = len(held) if isinstance(held, list) else 0
        if inner_offset >= count:
            raise Refusal("malformed_request", f"{inner}_offset {inner_offset} is past the end of row {offset + 1}, "
                                               f"which has {count} {inner}; the first is {inner}_offset 0.",
                          detail={f"{inner}_total": count})

    base = answer.model_copy(deep=True)
    outside_described = False
    # describe the non-row parts first if they'd leave rows less than their share
    head = _answer_bytes(base, rows=[])
    if head > MAX_ANSWER_BYTES - MIN_ROWS_BYTES:
        outside_described = _describe_beside(base, head - (MAX_ANSWER_BYTES - MIN_ROWS_BYTES), kept)

    def build(told: list[tuple[Any, str]]) -> ToolAnswer:
        part = told[0][0] if told and told[0][1] == "part" else None
        inner_note = None
        if part is not None and inner:
            inner_note = (f"row {offset + 1} shows {inner} {part[inner + '_from']}-{part[inner + '_to']} of "
                          f"{part[inner + '_total']}")
            if part[inner + "_next_offset"] is not None:
                inner_note += (f"; for the rest ask for offset {offset} with {inner}_offset "
                               f"{part[inner + '_next_offset']}")
        page = page_facts(offset, len(told), total, page_size, complete=complete, note=note,
                          described=sum(1 for _row, how in told if how == "described"), inner_note=inner_note,
                          outside_described=outside_described, kept=kept, order=order, count_only=count_only)
        out = base.model_copy()
        out.page = page
        out.rows = [row for row, _how in told]
        return out

    room = MAX_ANSWER_BYTES - _answer_bytes(build([(None, "whole")])) + json_bytes(None)
    told: list[tuple[Any, str]] = []
    used = 0
    for row in wanted:
        comma = 1 if told else 0
        left = room - used - comma
        shown, how = _told_row(row, left, inner, 0 if told else inner_offset, kept)
        # a row that doesn't fit starts the next page; only an oversized row is described here, and inner-list rows page only as the first
        if told and how != "whole" and (inner or json_bytes(row) <= room or json_bytes(shown) > left):
            break
        told.append((shown, how))
        used += json_bytes(shown) + comma
        if how == "part" and shown.get(f"{inner}_next_offset") is not None:
            break
    result = build(told)
    # the page's own words grow with its rows: what they took comes back off the last row, or off the one row there is
    while told and _answer_bytes(result) > MAX_ANSWER_BYTES:
        if len(told) > 1:
            told.pop()
        else:
            before = json_bytes(told[0][0])
            over = _answer_bytes(result) - MAX_ANSWER_BYTES
            told = [_told_row(wanted[0], before - over, inner, inner_offset, kept)]
            if json_bytes(told[0][0]) >= before:
                break
        result = build(told)
    return finish(result)


def _answer_bytes(answer: ToolAnswer, *, rows: list[Any] | None = None) -> int:
    """The size of an answer measured with the widest `bytes` number it can hold (a few bytes on the safe side)."""
    data = answer.to_json()
    if rows is not None:
        data["rows"] = rows
    data["bytes"] = MAX_ANSWER_BYTES
    return json_bytes(data)


def _describe_beside(answer: ToolAnswer, excess: int, kept: bool) -> bool:
    """Shrink the parts beside the rows (extras, then summary) by `excess` bytes, largest parts first."""
    changed = False
    for name in ("extras", "summary"):
        if excess <= 0:
            break
        part = getattr(answer, name)
        size = json_bytes(part)
        if not part or size <= 2:
            continue
        told = fit(part, max(2, size - excess), kept)
        if not isinstance(told, dict):
            told = {"described": told}
        if told != part:
            setattr(answer, name, told)
            excess -= size - json_bytes(told)
            changed = True
    return changed


def _shorten_lists(data: dict[str, Any], excess: int) -> list[str]:
    """Last resort: shorten the longest plain lists to their first items, noting how many were dropped."""
    said: list[str] = []
    places = [("missing_ids", data), ("notes", data), ("also_platforms", data),
              ("object_refs", data["refs_out"]), ("measure_refs", data["refs_out"])]
    for name, holder in sorted(places, key=lambda place: -json_bytes(place[1][place[0]])):
        if excess <= 0:
            break
        items = holder[name]
        if len(items) < 2:
            continue
        sizes = [json_bytes(item) for item in items]
        whole = json_bytes(items)
        kept_bytes = whole
        keep = len(items)
        # what is left must free the excess and the room of the note that says it was shortened
        while keep > 1 and whole - kept_bytes < excess + 120:
            keep -= 1
            kept_bytes -= sizes[keep] + 1
        excess -= whole - kept_bytes
        holder[name] = items[:keep]
        said.append(f"{name} shows the first {keep} of {len(items)} to stay under {MAX_ANSWER_BYTES} bytes")
    return said


def finish(answer: ToolAnswer) -> ToolAnswer:
    """Bounds `answer` to MAX_ANSWER_BYTES: rows are described first (large fields to stored markers), then extras/summary, then lists are shortened as a last resort; sets the final `bytes`."""
    data = answer.to_json()
    kept = answer.refs_out.result_ref is not None or answer.refs_out.selection_ref is not None
    if _json_size(data) > MAX_ANSWER_BYTES and data["rows"]:
        # rows added without paged(): largest rows lose large fields to markers first; a whole row becomes a marker only if that's not enough
        rows = list(data["rows"])
        described: set[int] = set()
        for whole_rows in (False, True):
            for index in sorted(range(len(rows)), key=lambda one: -json_bytes(rows[one])):
                data["rows"] = rows
                excess = _json_size(data) - MAX_ANSWER_BYTES
                if excess <= 0:
                    break
                before = json_bytes(rows[index])
                told = fit(rows[index], max(2, before - excess), kept, top=whole_rows)
                if json_bytes(told) < before:
                    rows[index] = told
                    described.add(index)
            data["rows"] = rows
            if _json_size(data) <= MAX_ANSWER_BYTES:
                break
        if described:
            data["notes"] = list(data["notes"]) + [
                f"{_rows_word(len(described))} described to stay under {MAX_ANSWER_BYTES} bytes: large fields are "
                f"{'kept under result_ref' if kept else 'not kept'}, not in this answer"]
    for name in ("extras", "summary"):
        if _json_size(data) > MAX_ANSWER_BYTES and data[name]:
            excess = _json_size(data) - MAX_ANSWER_BYTES
            told = fit(data[name], max(2, json_bytes(data[name]) - excess), kept)
            data[name] = told if isinstance(told, dict) else {"described": told}
    if _json_size(data) > MAX_ANSWER_BYTES:
        said = _shorten_lists(data, _json_size(data) - MAX_ANSWER_BYTES)
        data["notes"] = list(data["notes"]) + said
    size = _json_size(data)
    if size > MAX_ANSWER_BYTES:
        raise ValueError(f"the answer of {answer.tool} cannot be told in {MAX_ANSWER_BYTES} bytes ({size})")
    data["bytes"] = size
    return ToolAnswer.model_validate(data)


def _json_size(data: dict[str, Any]) -> int:
    """The exact size of the answer with its own `bytes` field holding that size."""
    probe = dict(data)
    size = 0
    for _ in range(4):  # the number's digits change the size it states; this settles in two rounds at most
        probe["bytes"] = size
        measured = json_bytes(probe)
        if measured == size:
            break
        size = measured
    return size
