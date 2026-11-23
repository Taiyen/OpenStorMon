"""platform_events: the events and alerts devices report themselves, as NG keeps them apart from its alert rules."""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from datetime import datetime, timezone as tz
from typing import Any, Iterable

from ..compose.sentences import counted_noun, key_words, moment, window_phrase
from ..core.envelope import (DEFAULT_PAGE_SIZE, Coverage, CoveragePlatform, EmptyMeaning, RefsOut, ToolAnswer,
                             paged)
from ..core.errors import NEXT_STEP, NgError, Refusal
from ..core.parts import RECORDS_OF
from ..core.period import DAY_MS, LatestPeriod, Window, check_period_mismatch, parse_period, window_of
from ..core.protocols import NgClient, RefStore, ToolCtx
from ..core.refs import Column, ObjectRef
from .identity import _kind_label_of, check_scope, labels_source, ng_metadata, rows_are
from .registry import tool
from .relations import RELATIONS_PATH, _dict_rows, _quote, _unwrap
from .state import _Target, _name_objects, _page_row, _plural, _post, _store_result, _target

__all__ = ["platform_events", "EVENTS_PATH", "CONFIGURATION_PATH", "SOURCE", "MAX_TABLE_ROWS", "MAX_DETAIL",
           "EVENT_ORDERS", "severity_matches"]

EVENTS_PATH = "platform_events"
CONFIGURATION_PATH = "exporter/configuration"
#: The most events of NG's event tables one answer keeps; past it the answer says how many of how many it holds.
MAX_TABLE_ROWS = 1_000
TABLE_PAGE = 500
#: The most event objects one answer reads in full; NG's time of each is read for all of them.
MAX_DETAIL = 1_000
MAX_ASKED = 50
#: The most values of one property a refusal lists as what NG holds.
MAX_HELD_VALUES = 12
EVENT_ORDERS = {"newest_first": "newest first by the time of the event",
                "oldest_first": "oldest first by the time of the event"}
SOURCE = ("Vendor events: what a device or platform reported itself and NG keeps, in an event table NG declares for "
          "the kind or as objects of an event or alert kind. They are not NG's alert rules (alerts_active, "
          "alert_events) and not NG's health status.")
DOES_NOT_MEAN = ["healthy", "no NG alert rule fired", "nothing happened before the oldest event NG keeps"]
#: What a read of NG's event tables leaves out, said wherever it says what it found.
OBJECTS_NOT_READ = "events NG keeps as objects of their own kind were not read; they are read by naming that kind"
OBJECTS_NOT_READ_STEP = ("Events NG keeps as objects of their own kind are read with record_kind and a platform or its "
                         "objects as the subject; this read never says they are none.")
#: What a read of anything but named objects leaves out, said wherever it says what it found.
STORED_NOT_READ = ("records kept inside the objects' own stored properties were not read; they are read by naming the "
                   "object")
STORED_NOT_READ_STEP = "Records kept inside an object's own stored properties are read by naming that object."
#: What a read of event objects leaves out, said wherever it says what it found.
TABLES_NOT_READ = ("NG's event tables and records kept inside the objects' own stored properties were not read; they "
                   "are read without naming an event kind")
#: The earliest instant a value in a stored record is read as.
EARLIEST_MS = 946_684_800_000
#: How far back a bare number is read as an instant; a size or a count rarely lands this close to now.
NUMBER_SPAN_MS = 5 * 365 * DAY_MS
#: How deep inside a stored property a list of records is looked for.
STORED_DEPTH = 3
_BASE_KEYS = ("item_id", "object_ref", "name", "platform", "kind", "time", "source", "device")


@dataclass
class _Source:
    """One place NG keeps vendor events in, as this read found it."""

    label: str
    objects: list[str]
    kept: int = 0
    first: int | None = None
    last: int | None = None
    matched: int = 0
    last_before: int | None = None
    timed: int | None = None
    applies: bool = True
    one: str | None = None
    #: The record key the time of each record was read from, for records NG keeps inside a stored property.
    time_from: str | None = None
    #: Where else the object keeps the same records, read once.
    copies: str | None = None

    def named(self, count: int) -> str:
        return self.one if count == 1 and self.one else self.label

    def to_json(self) -> dict[str, Any]:
        out: dict[str, Any] = {"source": self.label, "objects": self.objects[:10], "kept": self.kept,
                               "kept_from": self.first, "kept_to": self.last, "matched": self.matched}
        if len(self.objects) > 10:
            out["objects_total"] = len(self.objects)
        if self.timed is not None:
            out["kept_with_time"] = self.timed
        if self.time_from is not None:
            out["time_from"] = self.time_from
        if self.copies is not None:
            out["copies"] = self.copies
        if self.last_before is not None:
            out["newest_matching_before_window"] = self.last_before
        if not self.applies:
            out["severity_not_held"] = True
        return out


@dataclass
class _Read:
    rows: list[dict[str, Any]]
    columns: list[Column]
    sources: list[_Source]
    count: int | None
    complete: bool
    matched_values: list[str] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)
    #: Whom the read covered, when it is not just what was asked.
    whom: str | None = None
    #: The asked objects or platforms it read nothing for, each with why.
    unread: list[str] = field(default_factory=list)
    #: Where it looked, said with every statement over it.
    read_in: str | None = None
    #: Where vendor events may be kept that this read never looks in, said with every statement over it.
    leftover: list[str] = field(default_factory=list)
    #: The platforms of a scope it read; None when it read no scope.
    platforms_read: list[str] | None = None
    why_not: dict[str, str] = field(default_factory=dict)
    #: NG's (platform, kind) of the objects the records kept as objects are rooted in.
    owners: list[list[str]] = field(default_factory=list)


@dataclass
class _List:
    """One list of records inside an object's stored property, whose records carry a time under some key."""

    item_id: str
    name: str
    platform: str
    kind: str
    segments: list[str]
    records: list[dict[str, Any]]
    #: The keys that hold a time or nothing in every record; the first that holds a time in every one times them.
    time_keys: list[str]
    every: str | None
    instants: list[dict[str, int | None]]
    #: Later properties of the same object holding copies of these records, with how many; the copies are not read.
    again: dict[str, int] = field(default_factory=dict)
    #: Earlier properties whose records this one holds copies of, with how many; those copies are not read here.
    before: dict[str, int] = field(default_factory=dict)

    @property
    def path(self) -> str:
        return _said_path(self.segments)

    @property
    def label(self) -> str:
        return f"records in {self.name}'s stored property {self.path}"

    @property
    def time_from(self) -> str:
        return " or ".join(key_words(one) or one for one in ([self.every] if self.every else self.time_keys))

    @property
    def copies(self) -> str | None:
        """Where else the object keeps the same records, said beside what this list keeps."""
        said = []
        if self.again:
            (path, count), *rest = self.again.items()
            said.append(_all_names([f"{count:,} of them also kept under {path}",
                                    *(f"{more:,} under {where}" for where, more in rest)]) + ", read once")
        said += [f"besides {count:,} {'copy' if count == 1 else 'copies'} of records read under {path}"
                 for path, count in self.before.items()]
        return ", ".join(said) or None

    def at(self, index: int) -> int | None:
        held = self.instants[index]
        if self.every is not None:
            return held[self.every]
        return next((held[key] for key in self.time_keys if held[key] is not None), None)


@dataclass
class _Kind:
    """One kind of event objects the read looks at, with the time NG declares for it."""

    platform: str
    kind: str
    label: str
    platform_label: str
    time_key: str | None
    definitions: list[dict[str, Any]]
    stamps: list[str] = field(default_factory=list)


def _names(names: list[str]) -> str:
    if len(names) <= 1:
        return "".join(names)
    if len(names) <= 3:
        return ", ".join(names[:-1]) + f" and {names[-1]}"
    return f"{names[0]}, {names[1]} and {len(names) - 2} more"


def _words(value: Any) -> list[str]:
    """A value split into its words at spaces, punctuation and case changes, lower-cased, one-letter words left out."""
    text = str(value or "")
    words: list[str] = []
    current = ""
    for at, char in enumerate(text):
        starts = char.isupper() and current and (current[-1].islower() or (
            at + 1 < len(text) and text[at + 1].islower() and current[-1].isupper()))
        if not char.isalnum() or starts:
            if current:
                words.append(current)
            current = char if char.isalnum() else ""
            continue
        current += char
    if current:
        words.append(current)
    return [word.casefold() for word in words if len(word) > 1]


def severity_matches(asked: str, value: Any) -> bool:
    """A severity as NG writes it, such as kCritical, Critical or ERROR, is the asked word when its words match."""
    if not isinstance(value, str) or not str(asked or "").strip():
        return False
    if str(asked).strip().casefold() == value.strip().casefold():
        return True
    wanted = _words(asked)
    return bool(wanted) and _words(value) == wanted


def _ms(value: Any) -> int | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return int(value * 1000) if value < 1e11 else int(value)
    text = str(value or "").strip()
    if not text:
        return None
    if text.replace(".", "", 1).isdigit():
        return _ms(float(text))
    try:
        return int(datetime.fromisoformat(text.replace("Z", "+00:00")).timestamp() * 1000)
    except ValueError:
        return None


def _all_names(names: list[str]) -> str:
    """Every name, as a sentence lists them; what was not read is never cut short."""
    return names[0] if len(names) == 1 else ", ".join(names[:-1]) + f" and {names[-1]}" if names else ""


def _clock(text: str) -> datetime | None:
    try:
        return datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        pass
    try:
        return datetime.strptime(" ".join(text.split()), "%a %b %d %H:%M:%S %Y")
    except ValueError:
        return None


def _instant(value: Any, now_ms: int) -> int | None:
    """A stored record's value as an instant: ISO 8601, a C-library date, or epoch s, ms, µs or ns; else None."""
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        for factor in (1000, 1, 1e-3, 1e-6):
            if max(EARLIEST_MS, now_ms - NUMBER_SPAN_MS) <= value * factor <= now_ms + DAY_MS:
                return int(value * factor)
        return None
    text = value.strip() if isinstance(value, str) else ""
    if not text:
        return None
    if text.replace(".", "", 1).isdigit():
        return _instant(float(text), now_ms)
    held = _clock(text)
    if held is None:
        return None
    ms = int((held if held.tzinfo else held.replace(tzinfo=tz.utc)).timestamp() * 1000)
    return ms if EARLIEST_MS <= ms <= now_ms + DAY_MS else None


def _zoneless(value: Any) -> bool:
    if not isinstance(value, str) or value.strip().replace(".", "", 1).isdigit():
        return False
    held = _clock(value.strip())
    return held is not None and held.tzinfo is None


def _parsed(value: Any) -> Any:
    if isinstance(value, (list, dict)):
        return value
    if not isinstance(value, str) or value.lstrip()[:1] not in ("[", "{"):
        return None
    try:
        return json.loads(value)
    except ValueError:
        return None


def _record_lists(value: Any, path: list[str], depth: int = 0) -> Iterable[tuple[list[str], list[dict[str, Any]]]]:
    """The lists of records inside a stored value: at its top or under its keys, a few levels deep."""
    if isinstance(value, list) and value and all(isinstance(one, dict) for one in value):
        yield path, value
    elif isinstance(value, dict) and depth < STORED_DEPTH:
        for key, inner in value.items():
            if isinstance(inner, (list, dict)):
                yield from _record_lists(inner, [*path, str(key)], depth + 1)


def _said_path(segments: list[str]) -> str:
    return "/".join(key_words(one) or one for one in segments)


@dataclass
class _Found:
    """One record list of an object's store, holding only the records no earlier list of that store holds."""

    segments: list[str]
    records: list[dict[str, Any]]
    again: dict[str, int] = field(default_factory=dict)
    before: dict[str, int] = field(default_factory=dict)


def _once(found: list[tuple[list[str], list[dict[str, Any]]]]) -> list[_Found]:
    """One object's record lists with each record read under the first property holding it, copies counted aside."""
    out = [_Found(segments=path, records=[]) for path, _records in found]
    kept_in: dict[str, list[int]] = {}
    for index, (path, records) in enumerate(found):
        # a copy is matched only against earlier lists, so equal records of one list stay apart
        earlier = {form: list(where) for form, where in kept_in.items()}
        for record in records:
            form = json.dumps(record, sort_keys=True, default=str)
            if earlier.get(form):
                first = out[earlier[form].pop(0)]
                where, here = _said_path(path), _said_path(first.segments)
                first.again[where] = first.again.get(where, 0) + 1
                out[index].before[here] = out[index].before.get(here, 0) + 1
                continue
            out[index].records.append(record)
            kept_in.setdefault(form, []).append(index)
    return [one for one in out if one.records]


def _empty(value: Any) -> bool:
    return value is None or value == "" or (value == 0 and not isinstance(value, bool))


def _timed(records: list[dict[str, Any]], now_ms: int) -> tuple[list[str], str | None, list[dict[str, int | None]]]:
    """Keys holding a time or nothing in every record, the first holding a time in all, and each record's instants."""
    keys = list(dict.fromkeys(key for one in records for key in one))
    time_keys: list[str] = []
    every = None
    for key in keys:
        instants = [_instant(one.get(key), now_ms) for one in records]
        if not any(at is not None for at in instants):
            continue
        if all(at is not None or _empty(one.get(key)) for at, one in zip(instants, records)):
            time_keys.append(key)
            if every is None and all(at is not None for at in instants):
                every = key
    return time_keys, every, [{key: _instant(one.get(key), now_ms) for key in time_keys} for one in records]


def _stores(tctx: ToolCtx, ng: NgClient, target: _Target) -> tuple[list[_List], dict[str, list[str]]]:
    """The timed record lists inside the named objects' own stored properties, and each object's untimed ones."""
    ids = target.ids()
    now = tctx.now_ms()
    lists: list[_List] = []
    untimed: dict[str, list[str]] = {}
    for at in range(0, len(ids), TABLE_PAGE):
        chunk = ids[at:at + TABLE_PAGE]
        answer = _ng(ng, CONFIGURATION_PATH, {"uuids": chunk, "typed": True}, chunk)
        for item in answer if isinstance(answer, list) else []:
            if not isinstance(item, dict) or not item.get("item_id"):
                continue
            item_id = str(item["item_id"])
            held = target.known.get(item_id)
            name = held.name if held is not None else str(item.get("label") or item_id)
            found = []
            for key, typed in (item.get("configuration") or {}).items():
                parsed = _parsed(_typed(typed))
                found += list(_record_lists(parsed, [str(key)])) if parsed is not None else []
            lists_once = _once(found)
            own = {_said_path(one.segments) for one in lists_once}
            for one in lists_once:
                flat = [{name_: value for name_, value in record.items() if not isinstance(value, (dict, list))}
                        for record in one.records]
                time_keys, every, instants = _timed(flat, now)
                if not time_keys:
                    untimed.setdefault(item_id, []).extend(
                        [_said_path(one.segments), *(path for path in one.again if path not in own)])
                    continue
                lists.append(_List(item_id=item_id, name=name, platform=str(item.get("hw_type") or ""),
                                   kind=str(item.get("subsystem") or ""), segments=one.segments, records=flat,
                                   time_keys=time_keys, every=every, instants=instants, again=one.again,
                                   before=one.before))
    return lists, untimed


def _carries(record: dict[str, Any], severity: list[str]) -> list[str]:
    return [value for value in record.values() if isinstance(value, str) and value
            and any(severity_matches(word, value) for word in severity)]


def _stored_values(lists: list[_List]) -> str:
    """The values the stored records carry, per key, for a refusal to offer."""
    said = []
    for one in lists:
        for key in dict.fromkeys(key for record in one.records for key in record):
            if key in one.time_keys:
                continue
            shown = list(dict.fromkeys(text for text in (_shown(record.get(key)) for record in one.records)
                                       if text and len(text) <= 40))
            if shown and len(shown) <= MAX_HELD_VALUES:
                said.append(f"{key_words(key) or key}: {', '.join(shown)} ({one.label})")
    return "; ".join(said)


@dataclass
class _Picked:
    """What the stored records gave a read: its rows, each field still under the record's own key, and its sources."""

    rows: list[dict[str, Any]] = field(default_factory=list)
    sources: list[_Source] = field(default_factory=list)
    #: The values carrying the asked severity in any stored record, in the period or not.
    held: list[str] = field(default_factory=list)
    matched_values: list[str] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)


def _picked(lists: list[_List], target: _Target, *, window: Window | None, severity: list[str],
            text: str | None) -> _Picked:
    out = _Picked()
    zoneless = False

    def passes(record: dict[str, Any]) -> bool:
        if severity and not _carries(record, severity):
            return False
        return not text or any(text.casefold() in shown.casefold() for shown in
                               (_shown(value) for value in record.values()) if shown)

    for one in lists:
        out.held += [hit for record in one.records for hit in _carries(record, severity)]
        times = [one.at(index) for index in range(len(one.records))]
        known = [at for at in times if at is not None]
        source = _Source(label=one.label, one=f"record in {one.name}'s stored property {one.path}", objects=[one.name],
                         kept=len(one.records), timed=len(known), first=min(known, default=None),
                         last=max(known, default=None), time_from=one.time_from, copies=one.copies)
        for index, record in enumerate(one.records):
            at = times[index]
            if window is not None and (at is None or not window.from_ <= at <= window.to):
                if at is not None and at < window.from_ and passes(record):
                    source.last_before = max(at, source.last_before or at)
                continue
            if not passes(record):
                continue
            source.matched += 1
            out.matched_values += _carries(record, severity)
            zoneless = zoneless or any(_zoneless(record.get(key)) for key in one.time_keys)
            fields = [(key, one.instants[index][key] if key in one.time_keys else value, key in one.time_keys)
                      for key, value in record.items()]
            out.rows.append({"item_id": one.item_id, "object_ref": target.ref_of(one.item_id), "name": one.name,
                             "platform": one.platform or None, "kind": one.kind or None, "time": at,
                             "source": one.label, "_fields": fields})
        untimed = len(one.records) - len(known)
        if untimed and window is not None:
            out.notes.append(f"{_plural(untimed, 'record')} in {one.name}'s stored property {one.path} "
                             f"{'carries' if untimed == 1 else 'carry'} no time under {one.time_from}; "
                             f"{'it is' if untimed == 1 else 'they are'} left out of a read in time.")
        out.sources.append(source)
    if zoneless:
        out.notes.append("Times the stored records write without a zone were read as UTC.")
    out.matched_values = sorted(set(out.matched_values))
    return out


def _key_of(label: str, taken: set[str], *, as_is: bool = False) -> str:
    key = label if as_is else "_".join(_words(label)) or "field"
    if key in _BASE_KEYS or key in taken:
        key = f"event_{key}"
    while key in taken:
        key += "_"
    taken.add(key)
    return key


def _window(tctx: ToolCtx, raw: Any) -> Window | None:
    if raw is None:
        return None
    period = parse_period(raw)
    if isinstance(period, LatestPeriod):
        raise Refusal("unsupported", "Events are read over a period; right now holds no events of its own.",
                      next_step="Send a period, or leave period out to read every event NG keeps.")
    check_period_mismatch(period, tctx.sentence, timezone=tctx.call.timezone, now_ms=tctx.now_ms())
    return window_of(period, timezone=tctx.call.timezone, now_ms=tctx.now_ms())


def _platforms(target: _Target) -> list[str]:
    if target.scope is not None:
        return list(target.scope.platforms or target.scope.covered)
    if target.area is not None:
        if target.area.platforms:
            return list(target.area.platforms)
        meta = target.area.meta
        return [key for key in meta.platforms if meta.class_of(key) == target.area.class_]
    known = [target.known[one].platform for one in target.ids() if one in target.known]
    return list(dict.fromkeys([*known, *(platform for platform, _kind in target.grains)]))


def _platform_label(meta: Any, platform: str) -> str:
    return (meta.platform_label(platform) if meta is not None else None) or platform


def _whom(target: _Target, meta: Any) -> str:
    if target.named:
        return _asked_whom(target, target.ids())
    platforms = _platforms(target)
    labels = [_platform_label(meta, one) for one in platforms]
    if target.scope is not None:
        kind = (_kind_label_of(meta, platforms[0], target.scope.kind) if platforms else None) or target.scope.kind
        return f"the {' and '.join(labels)} {kind} objects" if labels else f"the {kind} objects"
    if target.area is not None:
        return " and ".join(labels) if labels else "this area"
    return "the objects you see"


def _asked_whom(target: _Target, item_ids: list[str]) -> str:
    names = [target.known[one].name for one in item_ids if one in target.known]
    if not names or len(names) < len(item_ids):
        return f"the {_plural(len(item_ids), 'object')} asked" if len(item_ids) > 1 else "the object asked"
    return _names(names)


def _table_bodies(target: _Target) -> list[dict[str, Any]]:
    if target.named:
        ids = target.ids()
        return [{"item_ids": ids[at:at + MAX_ASKED]} for at in range(0, len(ids), MAX_ASKED)]
    if target.scope is not None:
        base = {"subsystem": target.scope.kind, **({"class": target.scope.class_} if target.scope.class_ else {})}
        return [{"subject": {**base, "hw_type": one}} for one in target.scope.platforms] or [{"subject": base}]
    if target.area is not None:
        if target.area.platforms:
            return [{"subject": {"hw_type": one}} for one in target.area.platforms]
        return [{"subject": {"class": target.area.class_}}] if target.area.class_ else [{}]
    return [{}]


def _ng(ng: NgClient, path: str, body: dict[str, Any], ids: Iterable[str]) -> Any:
    if path != EVENTS_PATH:
        data = _post(ng, path, body, ids=ids)
        return data if isinstance(data, (dict, list)) else {}
    try:
        data = ng.post(path, body)
    except NgError as exc:
        # NG answers an unknown or hidden object with 403, so a 404 here is a version of NG without this door
        if exc.status == 404:
            raise Refusal("unsupported", "This NG does not give the events devices report themselves.",
                          detail={NEXT_STEP: "Say that this version of NG cannot answer it."}) from exc
        raise exc.refusal(asked_ids=ids) from exc
    return data if isinstance(data, (dict, list)) else {}


def _source_label(meta: Any, row: dict[str, Any]) -> str:
    return f"{_owner(meta, row)} {str(row.get('label') or 'events').lower()}".strip()


def _owner(meta: Any, row: dict[str, Any]) -> str:
    """The platform and kind an event table belongs to, as NG labels them."""
    kinds = row.get("kinds") if isinstance(row.get("kinds"), list) else []
    first = kinds[0] if kinds and isinstance(kinds[0], dict) else {}
    platform, kind = str(first.get("hw_type") or ""), str(first.get("subsystem") or "")
    platform_label = _platform_label(meta, platform) if platform else platform
    kind_label = (_kind_label_of(meta, platform, kind) if platform and kind else None) or kind
    return " ".join(one for one in (platform_label, kind_label) if one)


def _merged(answers: list[dict[str, Any]], meta: Any) -> tuple[dict[str, dict[str, Any]], list[dict[str, Any]]]:
    """Sources of several calls by their table, and the asked objects whose kind declares none."""
    by_type: dict[str, dict[str, Any]] = {}
    without: list[dict[str, Any]] = []
    for answer in answers:
        without += [one for one in answer.get("without_table") or [] if isinstance(one, dict)]
        for row in answer.get("sources") or []:
            if not isinstance(row, dict) or not row.get("type"):
                continue
            held = by_type.get(row["type"])
            if held is None:
                by_type[row["type"]] = {**row, "facets": list(row.get("facets") or []),
                                        "_label": _source_label(meta, row), "_owner": _owner(meta, row),
                                        "_objects": [str(one.get("label") or "") for one in row.get("items") or []]}
                continue
            held["_objects"] += [str(one.get("label") or "") for one in row.get("items") or []]
            held["facets"] += list(row.get("facets") or [])
            kept, other = held.get("kept") or {}, row.get("kept") or {}
            held["kept"] = {"count": int(kept.get("count") or 0) + int(other.get("count") or 0),
                            "first": min((one for one in (kept.get("first"), other.get("first")) if one), default=None),
                            "last": max((one for one in (kept.get("last"), other.get("last")) if one), default=None)}
            held["matched"] = int(held.get("matched") or 0) + int(row.get("matched") or 0)
            held["last_before"] = max((one for one in (held.get("last_before"), row.get("last_before")) if one),
                                      default=None)
    return by_type, without


def _resolved(severity: list[str], sources: dict[str, dict[str, Any]]) -> tuple[list[dict[str, Any]], list[str]]:
    """The asked severities as the values NG holds in each table's declared columns, as match entries."""
    entries: dict[str, set[str]] = {}
    for row in sources.values():
        for facet in row.get("facets") or []:
            if not isinstance(facet, dict):
                continue
            for held in facet.get("values") or []:
                value = held.get("value") if isinstance(held, dict) else None
                if isinstance(value, str) and any(severity_matches(word, value) for word in severity):
                    entries.setdefault(str(facet.get("column")), set()).add(value)
    match = [{"column": column, "values": sorted(values)} for column, values in entries.items()]
    return match, sorted({value for values in entries.values() for value in values})


def _values_held(sources: dict[str, dict[str, Any]]) -> str:
    said = []
    for row in sources.values():
        for facet in row.get("facets") or []:
            if isinstance(facet, dict) and facet.get("complete") and facet.get("values"):
                values = list(dict.fromkeys(str(one.get("value")) for one in facet["values"] if isinstance(one, dict)
                                            and one.get("value") not in (None, "")))
                if values and len(values) <= MAX_HELD_VALUES:
                    said.append(f"{', '.join(values)} ({row['_label']}, {facet.get('column')})")
    return "; ".join(dict.fromkeys(said))


def _facet_columns(sources: dict[str, dict[str, Any]], *, complete: bool) -> list[str]:
    return list(dict.fromkeys(str(facet.get("column")) for row in sources.values() for facet in row.get("facets") or []
                              if isinstance(facet, dict) and bool(facet.get("complete")) == complete))


def _not_tabled(target: _Target, meta: Any, without: list[dict[str, Any]], whom: str) -> Refusal:
    platforms = _platforms(target) or list(dict.fromkeys(str(one.get("hw_type") or "") for one in without))
    kinds = []
    for platform in [one for one in platforms if one][:4]:
        listed = meta.kinds_of(platform) if meta is not None else []
        kinds.append(f"{_platform_label(meta, platform)}: "
                     + ", ".join(f"{one['label']} ({one['kind']})" for one in listed[:40]))
    if target.named:
        many = len(target.ids()) > 1
        said = (f"NG declares no event table for {whom} and none of {'their' if many else 'its'} stored properties "
                "holds records with a time, so no event of its own was read.")
        kept = "NG keeps no events of the device itself for it in an event table or its stored properties"
    else:
        said = (f"NG declares no event table for {whom}, so no event of its own was read." if target.how != "estate"
                else "No object you see is of a kind NG declares an event table for, so no event table was read.")
        kept = (f"NG keeps no events of the device itself for it in an event table or an event kind. "
                f"{STORED_NOT_READ_STEP}")
    return Refusal("unsupported", said,
                   detail={NEXT_STEP: "A vendor that keeps each event as an NG object of its own kind is read by "
                                      "naming that kind in record_kind, with the same subject. Kinds NG records: "
                                      + ("; ".join(kinds) or "none listed") + ". When none of them is an event or "
                                      f"alert kind, say that {kept}.",
                           "platforms": platforms})


def _kinds_read(meta: Any, sources: dict[str, dict[str, Any]]) -> list[str]:
    """The kinds whose event tables a read covered, as NG labels them."""
    said = []
    for row in sources.values():
        for one in row.get("kinds") or []:
            platform = str(one.get("hw_type") or "") if isinstance(one, dict) else ""
            kind = str(one.get("subsystem") or "") if isinstance(one, dict) else ""
            if platform and kind:
                said.append(f"{_platform_label(meta, platform)} {_kind_label_of(meta, platform, kind) or kind}")
    return list(dict.fromkeys(said))


def _table_cover(target: _Target, meta: Any, sources: dict[str, dict[str, Any]], without: list[dict[str, Any]],
                 stored: list[_List]) -> tuple[str | None, list[str], dict[str, str]]:
    """Whom a table read covered when that is not what was asked, what it read nothing for, and why per platform."""
    if target.named:
        timed = {one.item_id for one in stored}
        lost = [one for one in dict.fromkeys(str(row.get("item_id")) for row in without if row.get("item_id"))
                if one not in timed]
        if not lost:
            return None, [], {}
        labels = {str(one.get("item_id")): str(one.get("label") or "") for one in without}
        names = [target.known[one].name if one in target.known else labels.get(one) for one in lost]
        many = len(lost) > 1
        return (_asked_whom(target, [one for one in target.ids() if one not in lost]),
                [f"{_names(names) if all(names) else _asked_whom(target, lost)} {'were' if many else 'was'} not read: "
                 f"NG declares no event table for {'their kinds' if many else 'its kind'} and none of "
                 f"{'their' if many else 'its'} stored properties holds records with a time"], {})
    kinds = _kinds_read(meta, sources)
    read = {str(one.get("hw_type")) for row in sources.values() for one in row.get("kinds") or []
            if isinstance(one, dict)}
    whom = f"the {_names(kinds)} objects" if kinds else "the objects of the kinds NG declares an event table for"
    if target.scope is not None:
        left = [one for one in (target.scope.platforms or target.scope.covered) if one not in read]
        if not left:
            return None, [], {}
        noun = _kind_label_of(meta, left[0], target.scope.kind) or target.scope.kind
        many = len(left) > 1
        return whom, [f"{_all_names([_platform_label(meta, one) for one in left])} {'were' if many else 'was'} not "
                      f"read: NG declares no event table for {'their' if many else 'its'} {noun} objects"], \
            {one: f"NG declares no event table for its {noun} objects" for one in left}
    unread = []
    if target.area is not None and target.area.platforms:
        left_labels = [_platform_label(meta, one) for one in target.area.platforms if one not in read]
        if left_labels:
            many = len(left_labels) > 1
            unread.append(f"{_all_names(left_labels)} {'were' if many else 'was'} not read: NG declares no event "
                          f"table for {'their' if many else 'its'} objects")
    return whom, unread, {}


def _read_in(sources: dict[str, dict[str, Any]], stored: list[_List] | None, whose: str) -> str:
    """Where a table read looked: NG's event tables, and the named objects' own stored properties."""
    places = [f"NG's {row['_owner'] or 'vendor'} event table" for row in sources.values()]
    if stored is not None:
        paths = list(dict.fromkeys(path for one in stored for path in (one.path, *one.again)))
        once = ", each record read once" if any(one.again for one in stored) else ""
        places.append(f"the records with a time in {whose} stored {'property' if len(paths) == 1 else 'properties'} "
                      f"{_all_names(paths)}{once}" if paths else f"{whose} stored properties (no records with a time)")
    return _all_names(list(dict.fromkeys(places)))


def _whose(target: _Target, without: list[dict[str, Any]], stored: list[_List]) -> str:
    """Whose stored properties a named read says it read: of the objects it read anything for."""
    lost = {str(row.get("item_id")) for row in without} - {one.item_id for one in stored}
    return "its" if len([one for one in target.ids() if one not in lost]) == 1 else "their"


def _off(answer: dict[str, Any]) -> dict[str, Any]:
    """An events answer whose tables hold no value of the asked severity: what they keep, none of it matched."""
    sources = [{**row, "matched": 0, "match_applies": False, "last_before": None}
               for row in answer.get("sources") or [] if isinstance(row, dict)]
    return {**answer, "sources": sources, "count": 0, "events": []}


def _tables(tctx: ToolCtx, ng: NgClient, target: _Target, meta: Any, *, window: Window | None,
            severity: list[str], text: str | None, order: str, limit: int | None, count_only: bool,
            whom: str) -> _Read:
    base: dict[str, Any] = {"order": order}
    if window is not None:
        base.update({"from": window.from_, "to": window.to})
    if text:
        base["text"] = text
    bodies = _table_bodies(target)
    ids = target.ids()
    match: list[dict[str, Any]] = []
    matched_values: list[str] = []
    probe = ([_ng(ng, EVENTS_PATH, {**body, **base, "facets": True, "count": True}, ids) for body in bodies]
             if severity else [])
    stored, untimed = _stores(tctx, ng, target) if target.named else ([], {})
    picked = _picked(stored, target, window=window, severity=severity, text=text)
    leftover = [OBJECTS_NOT_READ] if target.named else [OBJECTS_NOT_READ, STORED_NOT_READ]
    tables_off = False
    if severity:
        probed, without = _merged(probe, meta)
        if not probed and not stored:
            raise _not_tabled(target, meta, without, whom)
        match, matched_values = _resolved(severity, probed)
        if not match and not picked.held:
            cover, unread, _why = _table_cover(target, meta, probed, without, stored)
            held = "; ".join(one for one in (_values_held(probed), _stored_values(stored)) if one)
            asked = " or ".join(severity)
            said = f"No event NG keeps for {cover or whom} carries the severity {asked}"
            partial, whole = _facet_columns(probed, complete=False), _facet_columns(probed, complete=True)
            if partial:
                # a column with more values than NG lists is not known to lack the asked one
                said += ((f" in {_names(whole)}" if whole else "")
                         + f"; of {_names(partial)} NG lists only the most frequent values, none of them {asked}")
            whose = _whose(target, without, stored)
            said += f"; read in {_read_in(probed, stored if target.named else None, whose)}"
            said += "".join(f"; {one}" for one in [*unread, *leftover])
            step = "Send severity as one of the values NG holds" + (f": {held}" if held else "") + ", or leave it out."
            steps = [step, OBJECTS_NOT_READ_STEP] + ([] if target.named else [STORED_NOT_READ_STEP])
            raise Refusal("malformed_request", f"{said}.", detail={NEXT_STEP: " ".join(steps), "values": held})
        if match:
            base["match"] = match
        else:
            # no table holds the asked severity, so only the stored records can match it
            tables_off = True
        matched_values = sorted({*matched_values, *picked.matched_values})
    answers: list[dict[str, Any]] = []
    rows_raw: list[dict[str, Any]] = []
    wanted = min(limit or MAX_TABLE_ROWS, MAX_TABLE_ROWS)
    size = min(TABLE_PAGE, wanted)
    for body in [] if tables_off else bodies:
        if count_only:
            answers.append(_ng(ng, EVENTS_PATH, {**body, **base, "count": True}, ids))
            continue
        page, got = 1, 0
        while True:
            answer = _ng(ng, EVENTS_PATH, {**body, **base, "page": page, "limit": size}, ids)
            if page == 1:
                answers.append(answer)
            events = [one for one in answer.get("events") or [] if isinstance(one, dict)]
            rows_raw += events
            got += len(events)
            if len(events) < size or got >= min(int(answer.get("count") or 0), wanted):
                break
            page += 1
    if tables_off:
        answers = [_off(answer) for answer in probe]
    sources_raw, without = _merged(answers, meta)
    if not sources_raw and not stored:
        raise _not_tabled(target, meta, without, whom)
    count = sum(int(row.get("matched") or 0) for row in sources_raw.values()) + len(picked.rows)
    columns_of: dict[str, list[str]] = {key: [str(one) for one in row.get("columns") or []]
                                        for key, row in sources_raw.items()}
    taken: set[str] = set()
    field_keys: dict[str, str] = {}
    for labels in columns_of.values():
        for label in labels:
            if label not in field_keys:
                field_keys[label] = _key_of(label, taken)
    rows: list[dict[str, Any]] = []
    for event in rows_raw:
        source = sources_raw.get(str(event.get("type")))
        row = {"item_id": str(event.get("item_id") or ""), "object_ref": target.ref_of(event.get("item_id")),
               "name": event.get("label") or None, "platform": event.get("hw_type") or None,
               "kind": event.get("subsystem") or None, "time": _ms(event.get("time")),
               "source": source["_label"] if source else None}
        for one in event.get("fields") or []:
            if isinstance(one, dict) and one.get("column") in field_keys:
                row[field_keys[one["column"]]] = one.get("value")
        rows.append(row)
    # a stored record's key shares the column of a table's column of the same words; its times get their own
    same_words = {"_".join(_words(label)): key for label, key in field_keys.items()}
    stored_keys: dict[tuple[str, bool], str] = {}
    for one in picked.rows:
        row = {key: value for key, value in one.items() if key != "_fields"}
        for name, value, is_time in one["_fields"]:
            key = stored_keys.get((name, is_time))
            if key is None:
                key = (None if is_time else same_words.get("_".join(_words(name)))) or _key_of(name, taken)
                stored_keys[(name, is_time)] = key
            row[key] = value
        rows.append(row)
    newest = order == "newest_first"
    rows.sort(key=lambda row: (row["time"] is None, -(row["time"] or 0) if newest else row["time"] or 0))
    rows = [] if count_only else rows[:wanted]
    cover, unread, why_not = _table_cover(target, meta, sources_raw, without, stored)
    sources = []
    for row in sources_raw.values():
        kept = row.get("kept") or {}
        head, _space, last = str(row["_label"]).rpartition(" ")
        sources.append(_Source(label=row["_label"], one=f"{head} {counted_noun(last, 1)}".strip(),
                               objects=[one for one in row["_objects"] if one],
                               kept=int(kept.get("count") or 0), first=_ms(kept.get("first")),
                               last=_ms(kept.get("last")), matched=int(row.get("matched") or 0),
                               last_before=_ms(row.get("last_before")), applies=row.get("match_applies") is not False))
    sources += picked.sources
    columns = [Column(key="time", label="Time", kind="time"), Column(key="name", label="Object", kind="text")]
    columns += [Column(key=key, label=label, kind="text") for label, key in field_keys.items()]
    columns += [Column(key=key, label=key_words(name) or name, kind="time" if is_time else "text")
                for (name, is_time), key in stored_keys.items() if key not in field_keys.values()]
    columns.append(Column(key="source", label="Source", kind="text", show="detail"))
    whose = _whose(target, without, stored)
    read_in = _read_in(sources_raw, stored if target.named else None, whose)
    tableless = {str(row.get("item_id")) for row in without} - {one.item_id for one in stored}
    plain = list(dict.fromkeys(path for item_id, paths in untimed.items() if item_id not in tableless
                               for path in paths))
    if plain:
        leftover = [*leftover, f"lists without a time in {whose} stored properties were not read: {_names(plain)}"]
    notes = []
    if not count_only and len(rows) < count and len(rows) < (limit or count):
        which = "newest" if newest else "oldest"
        notes.append(f"NG counted {count:,} events; the {len(rows):,} {which} are kept here (at most "
                     f"{MAX_TABLE_ROWS:,}): narrow the period, the severity or the text for the rest.")
    if without:
        names = [str(one.get("label") or "") for one in without if one.get("label")]
        notes.append(f"NG declares no event table for {', '.join(names[:5]) or 'some asked objects'}; their events, "
                     "if the vendor keeps them as objects of their own kind, are read with record_kind.")
    else:
        notes.append(f"Read in {read_in}. {OBJECTS_NOT_READ_STEP}"
                     + ("" if target.named else f" {STORED_NOT_READ_STEP}"))
    notes += picked.notes
    platforms_read = None
    if target.scope is not None:
        platforms_read = [one for one in (target.scope.platforms or target.scope.covered) if one not in why_not]
    return _Read(rows=rows, columns=columns, sources=sources, count=count, complete=count_only or len(rows) >= count,
                 matched_values=matched_values, notes=notes, whom=cover, unread=unread, read_in=read_in,
                 leftover=leftover, platforms_read=platforms_read, why_not=why_not)


def _typed(value: Any) -> Any:
    if isinstance(value, dict):
        held = value.get("value")
        return value.get("raw") if held is None else held
    return value


def _shown(value: Any) -> str | None:
    """A property value as text, numbers as NG writes them; None for nothing or a value that is not one."""
    if isinstance(value, bool) or value is None:
        return None
    if isinstance(value, float) and value.is_integer():
        return str(int(value))
    if isinstance(value, (int, float)):
        return str(value)
    return str(value) if isinstance(value, str) and value else None


def _hits(held: dict[str, Any], severity: list[str]) -> list[str]:
    """The values of an object NG writes as the asked severity; a number never is a severity word."""
    return [value for value in held.values() if isinstance(value, str) and value
            and any(severity_matches(word, value) for word in severity)]


def _event_kinds(meta: Any, kinds: list[tuple[str, str]]) -> list[_Kind]:
    out = []
    for platform, kind in kinds:
        definitions = [one for one in meta.view.properties(platform, kind) if isinstance(one, dict)] if meta else []
        timed = [str(one.get("property_name")) for one in definitions
                 if one.get("unit") == "timestamp" or one.get("type") == "timestamp"]
        platform_label = _platform_label(meta, platform)
        out.append(_Kind(platform=platform, kind=kind, platform_label=platform_label,
                         label=f"{platform_label} {_kind_label_of(meta, platform, kind) or kind}",
                         time_key=timed[0] if timed else None, definitions=definitions, stamps=timed))
    return out


def _children(ng: NgClient, item_id: str, platform: str, kind: str) -> set[str]:
    """The objects of the kind NG's relations list right below the object."""
    try:
        data = _unwrap(ng.get(f"{RELATIONS_PATH}/{_quote(item_id)}",
                              {"direction": "children", "kind": kind, "hw_type": platform}))
    except NgError as exc:
        raise exc.refusal(asked_ids=[item_id]) from exc
    return {str(row["item_id"]) for row in _dict_rows(data) if row.get("item_id")}


def _related(ng: NgClient, item_id: str, held: ObjectRef | None, items: dict[str, dict[str, Any]],
             event: _Kind) -> set[str]:
    """The event objects that are the asked object or that NG relates to it; never its parent's."""
    if item_id in items:
        return {item_id}
    rooted = {one for one, item in items.items() if str(item.get("parent_id") or "") == item_id}
    if rooted or (held is not None and held.platform == event.platform and held.kind == event.kind):
        return rooted
    return set(_children(ng, item_id, event.platform, event.kind)) & set(items)


def _tied_to(held: ObjectRef | None, items: list[dict[str, Any]]) -> list[str]:
    """The objects NG ties the event objects to, the asked object's own parent first when it is one of them."""
    roots: dict[str, str] = {}
    for item in items:
        if item.get("parent"):
            roots.setdefault(str(item.get("parent_id") or item["parent"]), str(item["parent"]))
    near = held.parent.item_id if held is not None and held.parent is not None else None
    return [roots[near]] if near in roots else list(roots.values())[:5]


def _unrelated(target: _Target, lost: dict[str, tuple[_Kind, list[dict[str, Any]]]]) -> Refusal:
    said, ties = [], []
    for item_id, (event, items) in lost.items():
        said.append(f"NG relates no {event.label} object to {_asked_whom(target, [item_id])}")
        ties += _tied_to(target.known.get(item_id), items)
    return _not_theirs(said, list(dict.fromkeys(ties)), _asked_whom(target, list(lost)))


def _not_theirs(said: list[str], ties: list[str], whom: str) -> Refusal:
    return Refusal("unsupported", "; ".join(said) + ", so no event was read as its own.",
                   detail={NEXT_STEP: (f"NG ties them to {_names(ties)}. " if ties else "")
                           + f"Never say {whom} has none and never give those events as {whom}'s. To read them, send "
                             "the platform's scope or that object as the subject; a text with one asked object's name "
                             "keeps the ones whose properties carry it, said as exactly that.",
                           "tied_to": ties})


@dataclass
class _Held:
    """The values the looked-through objects carry, per property, apart for the properties NG keeps as numbers."""

    words: list[str] = field(default_factory=list)
    numbers: list[str] = field(default_factory=list)
    number_labels: list[str] = field(default_factory=list)


def _held(details: dict[str, dict[str, Any]], looked: list[dict[str, Any]], labels: dict[str, str],
          stamps: set[str]) -> _Held:
    held = _Held()
    for name, label in labels.items():
        if name in stamps:
            continue
        values = [details.get(one["item_id"], {}).get(name) for one in looked]
        shown = list(dict.fromkeys(text for text in (_shown(value) for value in values) if text and len(text) <= 40))
        if not shown or len(shown) > MAX_HELD_VALUES:
            continue
        if all(isinstance(value, (int, float)) and not isinstance(value, bool) for value in values
               if value not in (None, "")):
            held.numbers.append(f"{label}: {', '.join(shown)}")
            held.number_labels.append(label)
        else:
            held.words.append(f"{label}: {', '.join(shown)}")
    return held


def _severity_not_held(event_labels: list[str], whom: str, severity: list[str], looked: int, kept: int,
                       held: _Held) -> Refusal:
    among = f" among the {looked:,} newest of the {kept:,} NG keeps" if looked < kept else ""
    said = (f"No {' or '.join(event_labels)} object NG keeps for {whom}{among} carries the severity "
            f"{' or '.join(severity)}")
    if held.numbers:
        said += f" as a word; NG keeps {_names(held.number_labels)} as numbers, never compared with a severity word"
    words, numbers = "; ".join(held.words), "; ".join(held.numbers)
    # every property is listed, so an id or a description is named as what the objects carry, never as a severity
    step = (f"The objects carry these values: {words}. Send as severity only a value of the property that holds "
            "their severity, or leave it out." if words else "Leave severity out to read every event.")
    if numbers:
        step += (f" NG keeps these as numbers: {numbers}. Leave severity out to read the events with the number NG "
                 "keeps, and say that number, never a word for it.")
    return Refusal("malformed_request", f"{said}.",
                   detail={NEXT_STEP: step, "values": "; ".join(one for one in (words, numbers) if one)})


def _records(tctx: ToolCtx, store: RefStore, ng: NgClient, target: _Target, meta: Any, record_kind: str, *,
             window: Window | None, severity: list[str], text: str | None, order: str, limit: int | None,
             count_only: bool, whom: str) -> _Read:
    platforms = _platforms(target)
    if not platforms:
        raise Refusal("malformed_request", "Events kept as objects are read for a platform or its objects.",
                      detail={NEXT_STEP: "Give the subject: the device, a set of devices or a scope with the "
                                         "platform."})
    kinds: list[tuple[str, str]] = []
    refused: list[tuple[str, Refusal]] = []
    for platform in platforms:
        try:
            checked = check_scope(tctx, store, ng, {"platform": platform, "kind": record_kind})
        except Refusal as exc:
            refused.append((platform, exc))
            continue
        kinds.append((platform, checked.kind))
    if not kinds:
        raise refused[0][1]
    asked = target.ids() if target.named else []

    def on(platform: str) -> list[str]:
        return [one for one in asked if one not in target.known or target.known[one].platform == platform]

    notes: list[str] = []
    unread: list[tuple[list[str] | str, str]] = []
    why_not: dict[str, str] = {}
    for platform, _exc in refused:
        said = _platform_label(meta, platform)
        notes.append(f"{said} records no kind {record_kind}; its objects were not read.")
        unread.append((on(platform) if target.named else said, f"{said} records no kind {record_kind}"))
        why_not[platform] = f"{said} records no kind {record_kind}"
    newest = order == "newest_first"
    mine_all: list[dict[str, Any]] = []
    sources: list[_Source] = []
    labels: dict[str, str] = {}
    read_ids: set[str] = set()
    read_platforms: list[str] = []
    lost: dict[str, tuple[_Kind, list[dict[str, Any]]]] = {}
    untimed_kinds: list[str] = []
    stamps: set[str] = set()
    scope_lost: list[tuple[_Kind, list[dict[str, Any]]]] = []
    for event in _event_kinds(meta, kinds):
        stamps.update(event.stamps)
        if event.time_key is None and window is not None:
            untimed_kinds.append(event.label)
            notes.append(f"NG declares no time for {event.label} objects, so they cannot be placed in time and were "
                         "not read.")
            unread.append((on(event.platform) if target.named else event.platform_label,
                           f"NG declares no time for {event.label} objects"))
            why_not[event.platform] = f"NG declares no time for {event.label} objects"
            continue
        for one in event.definitions:
            name = str(one.get("property_name") or "")
            if name and name != event.time_key:
                labels.setdefault(name, str(one.get("label") or name))
        listed = _ng(ng, CONFIGURATION_PATH, {"subject": {"hw_type": event.platform, "subsystem": event.kind},
                                              "typed": True, "properties": [event.time_key] if event.time_key else []},
                     [])
        items = {str(item["item_id"]): item for item in (listed if isinstance(listed, list) else [])
                 if isinstance(item, dict) and item.get("item_id")}
        if target.named:
            keep: set[str] = set()
            for one in on(event.platform):
                found = _related(ng, one, target.known.get(one), items, event)
                if found or not items:
                    read_ids.add(one)
                    keep |= found
                else:
                    lost.setdefault(one, (event, list(items.values())))
            items = {one: item for one, item in items.items() if one in keep}
        elif target.scope is not None and target.scope.kind != event.kind:
            # objects of another kind own only the event objects NG roots in an object of that kind
            rooted = {one: item for one, item in items.items()
                      if str(item.get("parent_subsystem") or "") == target.scope.kind}
            if items and not rooted:
                scope_lost.append((event, list(items.values())))
                continue
            items = rooted
        read_platforms.append(event.platform)
        label = f"{event.label} objects"
        mine = []
        for item_id, item in items.items():
            at = _ms(_typed((item.get("configuration") or {}).get(event.time_key))) if event.time_key else None
            mine.append({"item_id": item_id, "name": item.get("label"), "platform": event.platform,
                         "kind": event.kind, "device": item.get("parent"), "time": at, "source": label,
                         "rooted_in": item.get("parent_subsystem")})
        times = [one["time"] for one in mine if one["time"] is not None]
        sources.append(_Source(label=label, one=f"{event.label} object",
                               objects=list(dict.fromkeys(str(one["device"]) for one in mine if one["device"])),
                               kept=len(mine), timed=len(times), first=min(times, default=None),
                               last=max(times, default=None)))
        untimed = len(mine) - len(times)
        if untimed:
            carries = (f"{_plural(untimed, 'object')} of {label} {'carries' if untimed == 1 else 'carry'} no time NG "
                       "declares")
            notes.append(f"{carries}; they are left out of a read in time." if window is not None
                         else f"{carries}; they are counted among every event NG keeps and listed last.")
        mine_all += mine
    lost = {one: held for one, held in lost.items() if one not in read_ids}
    if target.named and not read_ids and lost:
        raise _unrelated(target, lost)
    if scope_lost and not sources:
        raise _not_theirs([f"NG relates no {event.label} object to {whom}" for event, _items in scope_lost],
                          list(dict.fromkeys(tie for _event, items in scope_lost for tie in _tied_to(None, items))),
                          whom)
    for event, items in scope_lost:
        ties = _tied_to(None, items)
        own = _kind_label_of(meta, event.platform, target.scope.kind) if target.scope is not None else None
        notes.append(f"NG relates no {event.label} object to {whom}; "
                     + (f"NG ties them to {_names(ties)}." if ties else "they were not read."))
        unread.append((event.platform_label, f"NG relates no {event.label} object to its {own or 'asked'} objects"))
        why_not[event.platform] = f"NG relates no {event.label} object to its {own or 'asked'} objects"
    if not sources:
        raise Refusal("unsupported", f"NG declares no time for {' or '.join(untimed_kinds) or record_kind} objects, so "
                                     "they cannot be placed in a period.",
                      detail={NEXT_STEP: "Leave period out to read every one NG keeps, or say that NG declares no "
                                         "time for them, so they cannot be read for a period."})
    for one, (event, items) in lost.items():
        ties = _tied_to(target.known.get(one), items)
        notes.append(f"NG relates no {event.label} object to {_asked_whom(target, [one])}; "
                     + (f"NG ties them to {_names(ties)}. " if ties else "")
                     + "Its parent's events are never its own.")
        unread.append(([one], f"NG relates no {event.label} object to it"))
    read_whom = whom
    if unread and target.named:
        read_whom = _asked_whom(target, [one for one in asked if one in read_ids])
    elif unread:
        labels_read = " and ".join(_platform_label(meta, one) for one in dict.fromkeys(read_platforms))
        own = _kind_label_of(meta, read_platforms[0], target.scope.kind) if target.scope is not None else None
        read_whom = f"the {labels_read} {own or target.scope.kind} objects" if target.scope is not None else labels_read

    def order_key(one: dict[str, Any], *, newest_first: bool = newest) -> tuple[bool, int]:
        at = one["time"]
        return at is None, -(at or 0) if newest_first else (at or 0)

    inside = [one for one in mine_all
              if window is None or one["time"] is not None and window.from_ <= one["time"] <= window.to]
    inside.sort(key=order_key)
    filtered = bool(severity or text)
    taken: set[str] = set()
    keys = {name: _key_of(name, taken, as_is=True) for name in labels}
    detail_ids = [one["item_id"] for one in inside[:MAX_DETAIL]] if (filtered or not count_only) else []
    details = _detail(ng, detail_ids, list(labels))

    def passes(one: dict[str, Any]) -> bool:
        held = details.get(one["item_id"], {})
        if severity and not _hits(held, severity):
            return False
        said = [_shown(one["name"]), *(_shown(value) for value in held.values())]
        return not text or any(text.casefold() in shown.casefold() for shown in said if shown)

    read = inside[:MAX_DETAIL]
    kept_rows = [one for one in read if passes(one)] if filtered else list(read)
    matched_values = sorted({hit for one in kept_rows for hit in _hits(details.get(one["item_id"], {}), severity)})
    looked: list[dict[str, Any]] = []
    if filtered and (severity and not matched_values or window is not None and not kept_rows):
        looked = sorted(mine_all, key=lambda one: order_key(one, newest_first=True))[:MAX_DETAIL]
        need = [one["item_id"] for one in looked if one["item_id"] not in details]
        if need:
            details.update(_detail(ng, need, list(labels)))
    if severity and not matched_values and looked and not any(_hits(details.get(one["item_id"], {}), severity)
                                                              for one in looked):
        raise _severity_not_held([source.label.removesuffix(" objects") for source in sources], read_whom, severity,
                                 len(looked), len(mine_all), _held(details, looked, labels, stamps))
    exact = not filtered or len(inside) <= MAX_DETAIL
    count = len(kept_rows) if filtered else len(inside)
    for source in sources:
        source.matched = sum(1 for one in (kept_rows if filtered else inside) if one["source"] == source.label)
    if window is not None and not kept_rows:
        if not filtered:
            before = [one for one in mine_all if one["time"] is not None and one["time"] < window.from_]
            for source in sources:
                source.last_before = max((one["time"] for one in before if one["source"] == source.label), default=None)
        else:
            before = [one for one in looked if one["time"] is not None and one["time"] < window.from_]
            for source in sources:
                hit = next((one for one in before if one["source"] == source.label and passes(one)), None)
                source.last_before = hit["time"] if hit else None
            if not any(source.last_before for source in sources) and len(mine_all) > len(looked):
                notes.append(f"Only the newest {MAX_DETAIL} events were looked through for one before the window "
                             "that matches.")
    rows = []
    for one in kept_rows[:limit or MAX_DETAIL]:
        row = {"item_id": one["item_id"], "object_ref": target.ref_of(one["item_id"]), "name": one["name"],
               "platform": one["platform"], "kind": one["kind"], "device": one["device"], "time": one["time"],
               "source": one["source"]}
        for name, value in details.get(one["item_id"], {}).items():
            if name in keys and value not in (None, ""):
                row[keys[name]] = value
        rows.append(row)
    if not exact:
        notes.append(f"{len(inside)} events lie in the window; only the {MAX_DETAIL} "
                     f"{'newest' if newest else 'oldest'} were read in full, so what matches is counted among those.")
    columns = [Column(key="time", label="Time", kind="time"), Column(key="name", label="Event", kind="text"),
               Column(key="device", label="Device", kind="text")]
    columns += [Column(key=key, label=labels[name], kind="text") for name, key in keys.items()]
    columns.append(Column(key="source", label="Source", kind="text", show="detail"))
    known = count if exact else None
    said_unread = []
    for who, why in unread:
        if not who:
            continue
        names = who if isinstance(who, str) else _asked_whom(target, who)
        many = not isinstance(who, str) and len(who) > 1
        said_unread.append(f"{names} {'were' if many else 'was'} not read: {why}")
    return _Read(rows=rows, columns=columns, sources=sources, count=known,
                 complete=count_only and known is not None or known is not None and len(rows) >= known,
                 matched_values=matched_values, notes=notes, whom=read_whom if unread else None,
                 unread=said_unread, read_in=_all_names([f"the {source.label}" for source in sources]),
                 leftover=[TABLES_NOT_READ], why_not=why_not,
                 platforms_read=list(dict.fromkeys(read_platforms)) if target.scope is not None else None,
                 owners=[list(one) for one in sorted({(str(row["platform"]), str(row["rooted_in"]))
                                                      for row in kept_rows if row.get("rooted_in")})])


def _detail(ng: NgClient, ids: list[str], properties: list[str]) -> dict[str, dict[str, Any]]:
    out: dict[str, dict[str, Any]] = {}
    for at in range(0, len(ids), TABLE_PAGE):
        chunk = ids[at:at + TABLE_PAGE]
        answer = _ng(ng, CONFIGURATION_PATH, {"uuids": chunk, "typed": True, "properties": properties}, chunk)
        for item in answer if isinstance(answer, list) else []:
            if isinstance(item, dict) and item.get("item_id"):
                config = item.get("configuration") or {}
                out[str(item["item_id"])] = {name: _typed(value) for name, value in config.items()}
    return out


def _said_time(ms: int | None, timezone: str | None) -> str:
    return moment(ms, timezone) if ms is not None else "an unknown time"


def _none_said(read: _Read, *, whom: str, window: Window | None, severity: list[str], text: str | None,
               timezone: str | None) -> str:
    what = "event" if not severity else f"event of severity {' or '.join(severity)}"
    if text:
        what += f' containing "{text}"'
    when = window_phrase(window.to_json()) if window is not None else "among every event NG keeps"
    lead = f"NG keeps no {what} for {read.whom or whom} {when}".strip()
    if read.read_in:
        lead += f", read in {read.read_in}"
    kept = []
    for source in read.sources:
        if source.kept == 0:
            kept.append(f"its {source.label} hold none at all")
            continue
        first, last = _said_time(source.first, timezone), _said_time(source.last, timezone)
        span = "" if source.first is None else f" from {first}" if first == last else f" from {first} to {last}"
        timed = ""
        if source.timed is not None and source.timed != source.kept:
            timed = f", {source.timed} with a time," if source.timed else ", none with a time"
        part = f"NG keeps {source.kept:,} {source.named(source.kept)}{timed}{span}"
        if source.time_from is not None:
            part += f", timed by {source.time_from}"
        if source.copies is not None:
            part += f", {source.copies}"
        if window is not None and source.last_before is not None:
            part += (f"; the newest {'matching ' if severity or text else ''}one is from "
                     f"{_said_time(source.last_before, timezone)}")
        kept.append(part)
    kept += read.unread + read.leftover
    return f"{lead}; {'; '.join(kept)}." if kept else f"{lead}."


def _coverage(target: _Target, read: _Read) -> Coverage | None:
    """The scope's platforms, each covered only when the read read it."""
    coverage = target.scope_coverage()
    if coverage is None or read.platforms_read is None:
        return coverage
    done = set(read.platforms_read)
    return Coverage(platforms=[one if one.platform in done else
                               CoveragePlatform(platform=one.platform, kind=one.kind, status="skipped",
                                                reason=read.why_not.get(one.platform) or "it was not read",
                                                reason_code="other")
                               for one in coverage.platforms], items_dropped=coverage.items_dropped)


@tool("platform_events")
def platform_events(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    """The events and alerts devices report themselves, newest or oldest first, or only how many."""
    window = _window(tctx, args.get("period"))
    target = _target(tctx, store, ng, args.get("subject"), tool_name="platform_events")
    order = args.get("order") or "newest_first"
    severity = [str(one).strip() for one in args.get("severity") or [] if str(one).strip()]
    text = str(args.get("text") or "").strip() or None
    limit = args.get("limit")
    count_only = bool(args.get("count_only"))
    record_kind = str(args.get("record_kind") or "").strip() or None
    meta = labels_source(tctx, ng)
    whom = _whom(target, meta)
    if record_kind:
        read = _records(tctx, store, ng, target, meta or ng_metadata(tctx, ng), record_kind, window=window,
                        severity=severity, text=text, order=order, limit=limit, count_only=count_only, whom=whom)
    else:
        read = _tables(tctx, ng, target, meta, window=window, severity=severity, text=text, order=order,
                       limit=limit, count_only=count_only, whom=whom)
    created, ref_notes = _name_objects(tctx, store, ng, target, read.rows)
    order_label = EVENT_ORDERS[order]
    complete = read.complete and target.complete
    counted = read.count if target.complete else None
    empty = None
    if counted == 0:
        empty = EmptyMeaning(statement=_none_said(read, whom=whom, window=window, severity=severity, text=text,
                                                  timezone=tctx.call.timezone),
                             does_not_mean=list(DOES_NOT_MEAN))
    summary: dict[str, Any] = {
        "events": read.count, "count_only": count_only and counted is not None, "order": order_label,
        "source": SOURCE, "sources": [one.to_json() for one in read.sources], "severity_asked": severity or None,
        "severity_read_as": read.matched_values or None, "text_asked": text, "rows": len(read.rows),
        "window": window.label if window is not None else "every event NG keeps",
        **rows_are("event", "vendor events, one row per event, with the object it belongs to and NG's time of it"),
    }
    if read.owners:
        summary[RECORDS_OF] = read.owners
    if read.whom is not None:
        summary["read_for"] = read.whom
    summary["read_in"] = read.read_in
    summary["not_read"] = read.unread + read.leftover
    if counted is not None:
        summary["count"] = counted
    if limit is not None and read.count is not None and read.count > len(read.rows):
        summary["listed"] = f"the {len(read.rows)} {'newest' if order == 'newest_first' else 'oldest'} of {read.count}"
    notes = list(target.notes) + read.notes + ref_notes
    coverage = _coverage(target, read)
    ref = _store_result(tctx, store, tool_name="platform_events", args=args, subject=target.result_subject(),
                        columns=read.columns,
                        data={"rows": read.rows, "count": counted, "count_only": count_only and counted is not None,
                              "order": order_label},
                        summary=summary, window=window, empty=empty, coverage=coverage, missing=[],
                        complete=complete, row_count=len(read.rows), also=target.also())
    answer = ToolAnswer(tool="platform_events", refs_out=RefsOut(object_refs=[one.summary() for one in created],
                                                                 result_ref=ref),
                        summary=summary, window=window, empty=empty, coverage=coverage,
                        also_platforms=target.also(),
                        extras={"count": read.count, "count_only": count_only, "read_at": tctx.now_ms()},
                        notes=notes)
    rows = [] if count_only else [_page_row(row) for row in read.rows]
    return paged(answer, rows, page_size=DEFAULT_PAGE_SIZE, complete=complete,
                 note=" ".join(notes) if not complete and notes else None, order=None if count_only else order_label,
                 count_only=count_only)
