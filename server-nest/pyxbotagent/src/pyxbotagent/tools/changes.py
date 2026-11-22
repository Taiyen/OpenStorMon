"""configuration_changes: what NG's Change Tracker recorded for a set in a period, per object or per change."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

from ..compose.sentences import moment, span_phrase
from ..core.envelope import DEFAULT_PAGE_SIZE, RefsOut, ToolAnswer, paged
from ..core.errors import NgError, Refusal
from ..core.ids import is_ref
from ..core.parts import RECORDS_ARE, SET_NOTE, EmptyMeaning
from ..core.period import LatestPeriod, Window, check_period_mismatch, parse_period, window_of
from ..core.protocols import NgClient, RefStore, ToolCtx
from ..core.refs import Column, ObjectRef
from .identity import display_fields, hit_of, labels_source, ng_metadata, rows_are
from .registry import tool
from .state import (_Target, _counts, _dicts, _name_objects, _objects_said, _page_row, _payload, _scope_filters,
                    _store_result, _target, _time_ms)

__all__ = ["configuration_changes", "CHANGES_PATH", "EVENT_WORDS", "MAX_EVENTS", "MAX_OBJECTS", "PAGE"]

TOOL_NAME = "configuration_changes"
CHANGES_PATH = "configuration/changes"
#: The most rows one NG page holds.
PAGE = 1000
MAX_OBJECTS = 5 * PAGE
MAX_EVENTS = PAGE
#: The most ids one NG call takes.
MAX_IDS = 5000
EVENT_WORDS = {"property_changed": "changed", "item_created": "object created", "item_deleted": "object deleted"}
OBJECTS_ORDER = "the object changed last first"
EVENTS_ORDER = "newest change first"
DETECTED = ("A change is timed when NG recorded it, not when it was made on the system, and NG does not record who "
            "made it.")
DOES_NOT_MEAN = ["nothing changed", "every property is tracked"]
#: What a read narrowed to some properties or event kinds does not say of the changes it left out.
NARROWED_DOES_NOT_MEAN = "no other configuration change was recorded"
#: The most untracked kinds a note names by name.
NAMED_KINDS = 5
#: The most properties a count or an absence names by name.
NAMED_PROPERTIES = 5
#: One change and many of each event kind, as a count or an absence names a read narrowed to it.
KIND_NOUNS = {"property_changed": ("property change", "property changes"), "item_created": ("creation", "creations"),
              "item_deleted": ("deletion", "deletions")}
UNNARROWED = ("configuration change", "configuration changes")


@dataclass
class _Read:
    """What NG answered over every call of one read: rows in NG's order, NG's totals and its history."""

    items: list[dict[str, Any]] = field(default_factory=list)
    events: int = 0
    objects: int = 0
    scope_objects: int = 0
    complete: bool = True
    records_begin_at: str | None = None
    retention_days: int | None = None
    coverage: str = "unknown"
    gaps: list[str] = field(default_factory=list)
    deleted_objects: str = "included"
    tracked: dict[tuple[str, str], list[dict[str, Any]]] = field(default_factory=dict)
    untracked: list[tuple[str, str]] = field(default_factory=list)
    not_tracked: list[str] = field(default_factory=list)
    calls: int = 0

    def add(self, data: dict[str, Any], items: list[dict[str, Any]], complete: bool) -> None:
        totals = data.get("totals") if isinstance(data.get("totals"), dict) else {}
        self.items += items
        self.events += int(totals.get("events") or 0)
        self.objects += int(totals.get("objects") or 0)
        self.scope_objects += int(data.get("scope_objects") or 0)
        self.complete = self.complete and complete
        history = data.get("history") if isinstance(data.get("history"), dict) else {}
        self.records_begin_at = history.get("records_begin_at") or self.records_begin_at
        self.retention_days = history.get("retention_days") or self.retention_days
        if history.get("coverage") == "partial":
            self.coverage = "partial"
        self.gaps = list(dict.fromkeys(self.gaps + [str(one) for one in history.get("gaps") or []]))
        if history.get("deleted_objects") == "not_rated":
            self.deleted_objects = "not_rated"
        for kind in _dicts(history.get("tracked")):
            self.tracked[(str(kind.get("hw_type")), str(kind.get("subsystem")))] = _dicts(kind.get("properties"))
        for kind in _dicts(history.get("untracked")):
            grain = (str(kind.get("hw_type")), str(kind.get("subsystem")))
            if grain not in self.untracked:
                self.untracked.append(grain)
        told = list(dict.fromkeys(str(one) for one in history.get("properties_not_tracked") or []))
        # a key goes unread only when no call tracks it, as each platform may keep a property under its own key
        self.not_tracked = [one for one in self.not_tracked if one in told] if self.calls else told
        self.calls += 1


def _window(tctx: ToolCtx, period: Any) -> Window:
    if isinstance(period, LatestPeriod):
        raise Refusal("unsupported", "Configuration changes are read over a period; right now holds none.",
                      next_step="Send the period the person named; when they named none, ask for one (question why "
                                "missing_period).")
    check_period_mismatch(period, tctx.sentence, timezone=tctx.call.timezone, now_ms=tctx.now_ms())
    return window_of(period, timezone=tctx.call.timezone, now_ms=tctx.now_ms())


def _bodies(target: _Target) -> list[dict[str, Any]]:
    """The calls that read the target: everything, a scope per platform, an area, or the named objects."""
    if target.how == "estate":
        return [{"all": True}]
    if target.how == "scope":
        assert target.scope is not None
        return [{"subject": one} for one in _scope_filters(target.scope)]
    if target.how == "area":
        assert target.area is not None
        if target.area.platforms:
            return [{"subject": {"hw_type": one}} for one in target.area.platforms]
        return [{"subject": {"class": target.area.class_}}]
    ids = target.ids()
    return [{"item_ids": ids[at:at + MAX_IDS]} for at in range(0, len(ids), MAX_IDS)]


def _post(ng: NgClient, body: dict[str, Any]) -> dict[str, Any]:
    try:
        data = _payload(ng.post(CHANGES_PATH, body))
    except NgError as exc:
        if exc.status == 404:
            raise Refusal("unsupported", "This NG does not give the history of its Change Tracker to this service.",
                          next_step="Say that this version of NG cannot answer it (unavailable, unsupported); "
                                    "NG's own Change Tracker page shows the history.") from exc
        raise exc.refusal(asked_ids=body.get("item_ids") or ()) from exc
    if not isinstance(data, dict):
        raise Refusal("ng_error", "NG answered the Change Tracker history in a shape this service does not read.")
    return data


def _read(ng: NgClient, bodies: list[dict[str, Any]], *, view: str, asked: dict[str, Any]) -> _Read:
    most = MAX_OBJECTS if view == "objects" else MAX_EVENTS
    read = _Read()
    for body in bodies:
        items: list[dict[str, Any]] = []
        cursor: str | None = None
        while True:
            data = _post(ng, {**body, **asked, "view": view, "limit": PAGE, **({"cursor": cursor} if cursor else {})})
            items += _dicts(data.get("items"))
            cursor = data.get("next_cursor") if data.get("has_more") else None
            if cursor is None or len(items) >= most:
                break
        read.add(data, items, cursor is None)
    key = "last_detected_at" if view == "objects" else "detected_at"
    # NG writes its times at one precision, so they order as text
    read.items.sort(key=lambda one: str(one.get(key) or ""), reverse=True)
    if len(read.items) > most:
        read.items, read.complete = read.items[:most], False
    return read


def _plain(word: str) -> str:
    return "".join(ch for ch in word.casefold() if ch.isalnum())


def _asked_keys(tctx: ToolCtx, store: RefStore, words: list[str] | None) -> list[str] | None:
    """NG's keys of the properties asked: a p_ ref by its key, anything else as sent."""
    if not words:
        return None
    keys = []
    for word in words:
        if is_ref(word, "p", "m"):
            measure = store.get_measure_ref(tctx.call, word)
            if measure.measure_kind != "property":
                raise Refusal("wrong_ref_kind", "A measurement is recorded over time, not as configuration changes.",
                              next_step="Read its course with read_series, or send the p_ refs of configuration "
                                        "properties.")
            keys.append(measure.key)
        else:
            keys.append(word.strip())
    return list(dict.fromkeys(key for key in keys if key))


def _label(one: dict[str, Any]) -> str:
    return " ".join(str(one.get("property_label") or one.get("property") or "").split())


def _keys_named(read: _Read, words: list[str]) -> tuple[list[str], list[str]]:
    """The keys that read the words: each key of the scope a word names by NG's key or label; and words naming none."""
    tracked = [(str(one["property"]), _plain(_label(one))) for kind in read.tracked.values() for one in kind
               if one.get("property")]
    keys: set[str] = set()
    unknown = []
    for word in words:
        plain = _plain(word)
        named = {key for key, label in tracked if plain in (_plain(key), label)}
        # a word no call names untracked is read as sent, like the version an OS agent gives its object
        named |= set() if word in read.not_tracked else {word}
        keys |= named
        if not named:
            unknown.append(word)
    # a property is said by its label, so every key that label stands for in the scope is read with it
    while True:
        labels = {label for key, label in tracked if key in keys}
        more = {key for key, label in tracked if label in labels} - keys
        if not more:
            return sorted(keys), unknown
        keys |= more


def _labels_tracked(read: _Read) -> list[str]:
    return sorted({str(one.get("property_label") or one.get("property")) for kind in read.tracked.values()
                   for one in kind})


def _what_changed(item: dict[str, Any]) -> str:
    said = [f"{one.get('property_label') or one.get('property')} ({one.get('changes')})"
            for one in _dicts(item.get("properties"))]
    if item.get("created_events"):
        said.append(EVENT_WORDS["item_created"])
    if item.get("deleted_events"):
        said.append(EVENT_WORDS["item_deleted"])
    return ", ".join(said)


def _object_of(item: dict[str, Any]) -> dict[str, Any]:
    row = {"name": item.get("label"), "platform": item.get("hw_type"), "kind": item.get("subsystem"),
           "parent": item.get("root_parent")}
    item_id = str(item.get("item_id") or "")
    # a later read checks every item_id with NG again, and NG no longer holds a deleted one
    return {"deleted_id": item_id, **row, "deleted": "deleted in NG"} if item.get("deleted") else {
        "item_id": item_id, **row}


def _object_row(item: dict[str, Any]) -> dict[str, Any]:
    return {**_object_of(item), "changes": int(item.get("events") or 0), "what_changed": _what_changed(item),
            "last_change": _time_ms(item.get("last_detected_at")),
            "first_change": _time_ms(item.get("first_detected_at"))}


def _event_row(item: dict[str, Any]) -> dict[str, Any]:
    kind = str(item.get("event_kind") or "property_changed")
    return {**_object_of(item), "time": _time_ms(item.get("detected_at")), "change": EVENT_WORDS.get(kind, kind),
            "property": item.get("property_label") or item.get("property"), "old": item.get("old_display"),
            "new": item.get("new_display"), "recorded_by": "its OS agent" if item.get("via_os_agent") else None,
            "old_raw": item.get("old_value"), "new_raw": item.get("new_value"), "detected_at": item.get("detected_at"),
            "event_id": item.get("event_id")}


def _columns(view: str, rows: list[dict[str, Any]]) -> list[Column]:
    head = [Column(key="name", label="Object", kind="text"), Column(key="platform", label="Platform", kind="text"),
            Column(key="kind", label="Kind", kind="text")]
    gone = ([Column(key="deleted", label="In NG", kind="text"),
             Column(key="deleted_id", label="Id it had in NG", kind="text", show="export")]
            if any(row.get("deleted") for row in rows) else [])
    if view == "objects":
        return head + [Column(key="changes", label="Changes", kind="number"),
                       Column(key="what_changed", label="What changed", kind="text"),
                       Column(key="last_change", label="Last change detected", kind="time"),
                       Column(key="first_change", label="First change detected", kind="time", show="detail")] + gone
    return [Column(key="time", label="Detected", kind="time")] + head + [
        Column(key="change", label="Change", kind="text"), Column(key="property", label="Property", kind="text"),
        Column(key="old", label="Old value", kind="text"), Column(key="new", label="New value", kind="text"),
        Column(key="recorded_by", label="Recorded by", kind="text", show="detail"),
        Column(key="old_raw", label="Old value as NG stores it", kind="text", show="export"),
        Column(key="new_raw", label="New value as NG stores it", kind="text", show="export"),
        Column(key="detected_at", label="Detected (UTC)", kind="text", show="export")] + gone


def _name_rows(tctx: ToolCtx, store: RefStore, ng: NgClient, target: _Target, items: list[dict[str, Any]],
               rows: list[dict[str, Any]]) -> tuple[list[ObjectRef], list[str]]:
    """Refs for the objects NG still holds; a deleted one keeps its name and gets neither a ref nor a page."""
    shown = {hit.item_id: hit for item in items if (hit := hit_of(item)) is not None}
    live = [row for row in rows if not row.get("deleted")]
    created, notes = _name_objects(tctx, store, ng, target, live, shown)
    meta = labels_source(tctx, ng) if len(live) < len(rows) else None
    for row in rows:
        if row.get("deleted"):
            row.update(display_fields(meta, class_=None, platform=row.get("platform"), kind=row.get("kind"),
                                      item_id=row["deleted_id"], hit=shown.get(row["deleted_id"])))
    return created, notes


def _kinds_said(tctx: ToolCtx, ng: NgClient, grains: list[tuple[str, str]]) -> str:
    meta = ng_metadata(tctx, ng)
    said = [_objects_said(meta, platform, kind) for platform, kind in grains[:NAMED_KINDS]]
    more = len(grains) - NAMED_KINDS
    return ", ".join(said) + (f" and {more} more" if more > 0 else "")


def _coverage_said(tctx: ToolCtx, ng: NgClient, read: _Read, window: Window) -> str:
    """How far NG's records reach over the window and what they leave out, in the person's words."""
    zone = tctx.call.timezone
    said = []
    begins = _time_ms(read.records_begin_at)
    if "before_records_begin" in read.gaps and begins is not None and begins > window.from_:
        said.append(f"NG's change records begin at {moment(begins, zone)}; nothing before that is covered.")
    elif "before_records_begin" in read.gaps:
        said.append("NG holds no change records yet.")
    if "past_retention" in read.gaps and read.retention_days:
        # the setting says what NG removes; it does not prove that the removal ran
        said.append(f"NG is set to keep change records for {read.retention_days} days, so older ones may be gone.")
    if read.untracked:
        said.append(f"NG does not track configuration changes of {_kinds_said(tctx, ng, read.untracked)}.")
    if read.deleted_objects == "not_rated":
        said.append("Objects deleted from NG are not included for this user.")
    return " ".join(said)


def _either(words: list[str]) -> str:
    return words[0] if len(words) == 1 else f"{', '.join(words[:-1])} or {words[-1]}"


def _labels_of(read: _Read, keys: list[str]) -> list[str]:
    """NG's labels of the keys read, from what it says it tracks in the scope; a key it gives no label is said as is."""
    said: dict[str, str] = {}
    for key in keys:
        for label in [_label(one) for kind in read.tracked.values() for one in kind
                      if one.get("property") == key] or [key]:
            said.setdefault(_plain(label), label)
    labels = [label for label in said.values() if label]
    more = len(labels) - NAMED_PROPERTIES
    return labels[:NAMED_PROPERTIES] + [f"{more} other properties"] if more > 1 else labels


def _changes_said(read: _Read, keys: list[str] | None, kinds: list[str]) -> tuple[str, str]:
    """What the read counts, one and many, naming the properties and event kinds NG read when it was narrowed."""
    read_kinds = [one for one in KIND_NOUNS if one in kinds] if kinds else (
        ["property_changed"] if keys else list(KIND_NOUNS))
    labels = _labels_of(read, [key for key in keys or [] if key not in read.not_tracked])
    if not labels and len(read_kinds) == len(KIND_NOUNS):
        return UNNARROWED
    said = [(f"change of {_either(labels)}", f"changes of {_either(labels)}")
            if kind == "property_changed" and labels else KIND_NOUNS[kind] for kind in read_kinds]
    return _either([one for one, _many in said]), _either([many for _one, many in said])


def _empty(window: Window, reason: str | None, one: str) -> EmptyMeaning:
    statement = f"NG's Change Tracker recorded no {one} for these objects {span_phrase(window.to_json())}."
    narrowed = [NARROWED_DOES_NOT_MEAN] if one != UNNARROWED[0] else []
    return EmptyMeaning(statement=statement, does_not_mean=[*DOES_NOT_MEAN, *narrowed], reason=reason,
                        source="backend" if reason else "tool")


def _properties(ng: NgClient, bodies: list[dict[str, Any]], view: str, asked: dict[str, Any], read: _Read,
                keys: list[str], notes: list[str]) -> tuple[_Read, list[str]]:
    """The properties asked, read again by every key they name in the scope; refused when they name none."""
    named, unknown = _keys_named(read, keys)
    if not named:
        raise Refusal("unknown_measure", f"NG's Change Tracker does not track {', '.join(unknown)} here.",
                      detail={"tracked": _labels_tracked(read)[:40]},
                      next_step="Send properties NG tracks (detail.tracked), or say that NG keeps no history of "
                                "this property.")
    if unknown:
        notes.append(f"NG does not track {', '.join(unknown)}; only the other properties asked were read.")
    if set(named) == set(keys):
        return read, keys
    asked["properties"] = named
    return _read(ng, bodies, view=view, asked=asked), named


@tool(TOOL_NAME)
def configuration_changes(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    """The configuration changes NG recorded for a set in a period, per changed object or per change."""
    window = _window(tctx, parse_period(args["period"]))
    target = _target(tctx, store, ng, args.get("subject"), tool_name=TOOL_NAME)
    view = args.get("view") or "objects"
    keys = _asked_keys(tctx, store, args.get("properties"))
    kinds = list(args.get("event_kinds") or [])
    asked: dict[str, Any] = {"start": window.from_, "end": max(window.to, window.from_ + 1)}
    if keys:
        asked["properties"] = keys
    if kinds:
        asked["event_kinds"] = kinds
    bodies = _bodies(target)
    read = _read(ng, bodies, view=view, asked=asked) if bodies else _Read()
    notes = list(target.notes)
    # a kind NG tracks nothing of is said as such before any property of it is judged
    if not read.events and read.untracked and not read.tracked and read.scope_objects:
        raise Refusal("unsupported", f"NG does not track configuration changes of "
                                     f"{_kinds_said(tctx, ng, read.untracked)}, so it has no history of them.",
                      for_person=True,
                      next_step="Say this refusal (unavailable, unsupported); read_properties reads their "
                                "configuration as it is now.")
    if keys:
        read, keys = _properties(ng, bodies, view, asked, read, keys, notes)

    rows = [(_object_row if view == "objects" else _event_row)(item) for item in read.items]
    created, ref_notes = _name_rows(tctx, store, ng, target, read.items, rows)
    notes += ref_notes
    count = read.objects if view == "objects" else read.events
    order = OBJECTS_ORDER if view == "objects" else EVENTS_ORDER
    one, many = _changes_said(read, keys, kinds)
    counted = f"objects with a recorded {one}" if view == "objects" else f"recorded {many}"
    if len(rows) < count:
        held = f"a {one} on {count} objects" if view == "objects" else f"{count} {many}"
        notes.append(f"NG recorded {held} here; the first {len(rows)} were read ({order}).")
    history = {"records_begin_at": read.records_begin_at, "retention_days": read.retention_days,
               "coverage": read.coverage, "gaps": read.gaps,
               "untracked": [f"{platform}/{kind}" for platform, kind in read.untracked]}
    coverage = _coverage_said(tctx, ng, read, window)
    empty = _empty(window, coverage or None, one) if not rows else None
    summary: dict[str, Any] = {
        "objects": read.objects, "events": read.events, "view": view, "counted": counted,
        "changes_said": {"one": one, "many": many}, "scope_objects": read.scope_objects,
        "order": order, "history": history, SET_NOTE: f"{coverage} {DETECTED}".strip(),
        **rows_are("object" if view == "objects" else "event",
                   f"objects with the {many} NG recorded in the window, how many and which"
                   if view == "objects" else f"{many} NG recorded, each with its old and new value"),
        RECORDS_ARE: "event"}
    if target.complete:
        # NG counts only the members a set holds, so a set that is not whole gives no count of what was asked
        summary["count"] = count
    if view == "objects" and len(rows) == count:
        # a split of the rows read is a split of NG's objects only when every object was read
        summary["by_platform"] = _counts(row.get("platform") for row in rows)
    if len(rows) < count:
        summary["rows_read"] = len(rows)
    if keys:
        summary["properties_asked"] = keys
    columns = _columns(view, rows)
    ref = _store_result(tctx, store, tool_name=TOOL_NAME, args=args, subject=target.result_subject(), columns=columns,
                        data={"rows": rows}, summary=summary, window=window, empty=empty,
                        coverage=target.scope_coverage(), missing=[], complete=read.complete and target.complete,
                        row_count=len(rows), also=target.also())
    answer = ToolAnswer(tool=TOOL_NAME, refs_out=RefsOut(object_refs=[one.summary() for one in created],
                                                        result_ref=ref), summary=summary, window=window,
                        empty=empty, coverage=target.scope_coverage(), also_platforms=target.also(),
                        extras={"view": view, "objects": read.objects, "events": read.events,
                                "rows_read": len(rows)}, notes=notes)
    drop = ("event_id", "old_raw", "new_raw", "detected_at", "deleted_id")
    return paged(answer, [_page_row(row, drop=drop) for row in rows], page_size=DEFAULT_PAGE_SIZE,
                 complete=read.complete and target.complete, order=order)
