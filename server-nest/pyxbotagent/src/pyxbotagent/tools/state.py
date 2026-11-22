"""State tools: alerts_active, alert_events, alert_rules, health, logs, advisor, capacity_forecast. Every answer
says what an empty result does and doesn't mean, keeps NG's own reasoning for a state, and marks advice/forecasts
as not applied / predictions only rather than measurements."""

from __future__ import annotations

import math
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Iterable
from urllib.parse import quote

from ..core.envelope import (DEFAULT_PAGE_SIZE, AlsoPlatform, Coverage, CoveragePlatform, EmptyMeaning, ItemsDropped,
                             Narrowed, RefsOut, ToolAnswer, empty_meaning, paged)
from ..core.errors import NgError, Refusal
from ..core.health import assess_health
from ..core.parts import JUDGED, RECORDS_ARE, SET_NOTE, Judged
from ..core.model import Grain
from ..core.units import amount_prefix, amounts_said, key_of_unit, places_apart, plain_number
from ..core.words import words_of
from ..core.period import (HOUR_MS, LatestPeriod, StepSpan, Window, check_period_mismatch, parse_period, step_spans,
                           window_of, zone_of)
from ..core.protocols import NgClient, RefStore, ToolCtx
from ..core.refs import Column, Freshness, ObjectRef, Origin, Recipe, Result, Selection, Subject, pending_data
from ..compose.base import ng_failure_words
from ..compose.display import kind_nouns
from ..compose.sentences import join_platform_kind, key_words
from .identity import (DISPLAY_FIELDS, MAX_SELECTION_ROWS, UNIT_NOT_CONFIRMED, CheckedScope, NgMetadata,
                       _kind_label_of, _read_items, check_scope, check_scope_words, display_fields, grain_measures,
                       held_definitions, hit_of, labels_source,
                       metadata_in_cache, named_now, ng_metadata, properties_note, rows_are, set_siblings,
                       waiting_said)
from .collection import MAX_ASKED, TIMEOUT_S, facts_for_items, read_collection
from .companions import ties_beyond
from .registry import tool
from .sets import selection_scope

__all__ = [
    "alerts_active", "alert_events", "alert_rules", "health", "logs", "advisor", "capacity_forecast",
    "ACTIVE_PATH", "EVENTS_PATH", "GROUPS_PATH", "RULES_PATH", "HEALTH_PATH", "LOGS_PATH", "ADVISOR_PATH",
    "CAPACITY_PATH", "ALERT_PAGE", "MAX_ALERT_PAGES", "ALERT_ORDERS", "HEALTH_STATES", "ADVISOR_KINDS",
    "ADVISOR_RESOURCES", "ADVISOR_DIRECTIONS", "MAX_ADVISED_ROWS",
    "FORECAST_HORIZON", "MAX_LISTED_REFS", "iso_time", "ALERTS_SOURCE", "EVENTS_SOURCE", "HEALTH_SOURCE",
    "NO_REASON_SAYS", "NO_IGNORE_REASON_SAYS", "NO_HEALTH_SAYS", "CAPACITY_WORD", "own_health", "VENDOR_EVENTS_SAID",
    "collecting_platforms",
]

ACTIVE_PATH = "alerting/active"
EVENTS_PATH = "alerting/events"
GROUPS_PATH = "alerting/groups"
RULES_PATH = "alerting/alerts"
HEALTH_PATH = "global_status"
#: NG's relations of one object: each related row, and the object itself, carry their own health row.
RELATIONS_PATH = "architecture/relations"
LOGS_PATH = "logs"
ADVISOR_PATH = "advisor"
CAPACITY_PATH = "exporter/capacity"

#: NG's largest page of alert events, and how many pages one door call reads at most.
ALERT_PAGE = 1_000
MAX_ALERT_PAGES = 5
#: How the alert rows are ordered, in words a page says.
ALERT_ORDERS = {"newest_first": "newest first by the time the alert fired",
                "oldest_first": "oldest first by the time the alert fired"}
ACTIVE_ORDER = "newest first by the time the alert fired on each object"
#: NG's alert levels from the most to the least severe; "undefined" is a level NG writes, not a gap.
_LEVEL_RANK = {"critical": 5, "major": 4, "minor": 3, "warning": 2, "info": 1, "undefined": 0}
#: The health severities NG's door knows, as it writes them in a row.
HEALTH_STATES = ("ok", "warning", "error", "unknown", "ignored", "test")
#: NG's own names of its health states where the name is not the state (common STATUS: CRITICAL is 'error').
HEALTH_NAMES = {"critical": "error"}
#: States NG leaves out of watching: never ok and never an error.
LEFT_OUT_HEALTH = ("ignored", "test")
#: The states NG's status page files a device under when its health, connection or data state is one, worst first.
PROBLEM_HEALTH = ("error", "warning")
#: Worst first; a device NG gives no health state for comes last.
_HEALTH_RANK = {"error": 0, "warning": 1, "unknown": 2, "ok": 3, "ignored": 4, "test": 5}
HEALTH_ORDER = ("worst first: the devices in trouble (health error or warning, or a connection or data error), then "
                "by health (error, warning, unknown, ok, ignored, test, then no health state), newest update first")
#: The kinds NG's advisor door gives advice for.
ADVISOR_KINDS = ("vm", "server", "node", "pool")
ADVISOR_DEFAULT_WINDOW = "week"
#: The resources NG's advisor advises on, as a sentence names them.
ADVISOR_RESOURCES = {"cpu": "CPU", "memory": "memory"}
#: Which way advice goes: more of a resource (undersized) or less (oversized).
ADVISOR_DIRECTIONS = {"undersized": "more", "oversized": "less"}
#: The most advised objects one answer keeps; past it the answer says how many of how many it read.
MAX_ADVISED_ROWS = 5_000
#: NG's forecast stops at a year: it writes "365+" for a level further away than that.
FORECAST_HORIZON = "up to 365 days ahead; 365+ means further away than that"
LOGS_ORDER = "newest first by the time of the log line"
#: Right now, for log lines, is the last hour.
LOGS_LATEST_LABEL = "right now: the last hour, ending now"
#: Which of NG's sources a result is, said beside its rows: what fires now and the health status are two sources,
#: and a device can be in error while no rule fires, so neither answers a question about the other.
ALERTS_SOURCE = ("NG's alerting: which alert rules fire now and on which objects. It is not NG's health status: a "
                 "device can be in error while no rule fires; which devices NG marks in error or warning, and why, "
                 "is read with health.")
EVENTS_SOURCE = ("NG's alert history: the alerts that fired in the window. Each row names the rule that fired (its "
                 "alert group, metric, limit and level), so a question about these events is answered from these "
                 "rows.")
HEALTH_SOURCE = ("NG's status page: the devices it shows, each with its health, connection and data state and NG's "
                 "own reason. It is not the alerting: which alert rules fire now is read with alerts_active, what "
                 "fired in a period with alert_events.")
#: Beside an alert read that found nothing: NG's alert rules are one source, the events devices report another.
VENDOR_EVENTS_SAID = ("Only NG's alert rules were read. Events and alerts a device or platform reports itself are "
                      "another source NG may keep: platform_events reads them and says when NG keeps none.")
#: What a state sentence says when NG explains a state other than ok with nothing.
NO_REASON_SAYS = "NG gives no reason for this state"
NO_IGNORE_REASON_SAYS = "NG gives no reason for ignoring it"
NO_HEALTH_SAYS = "NG gives no health state for it"
#: How many rules the summary of an alert read names; the rest are counted.
_RULES_NAMED = 10
#: How many objects an answer names with a new ref; the rest stay under the stored result.
MAX_LISTED_REFS = 20
_NAMED_IN_TEXT = 10
_STATUS_RANK = {"confirmed": 0, "determined": 1, "candidate": 2}


def _text(value: Any) -> str:
    return str(value).strip() if value is not None else ""


def _number(value: Any) -> float | int | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    return value if math.isfinite(value) else None


def _int(value: Any) -> int | None:
    number = _number(value)
    return int(number) if number is not None else None


def number_by_column(value: Any, kind: str | None) -> Any:
    """Numeric-looking text becomes a number only in a number column; text columns (ids, addresses, versions) keep
    NG's text as-is."""
    if kind != "number" or not isinstance(value, str):
        return value
    text = value.strip()
    try:
        number = float(text)
    except ValueError:
        return value
    if not math.isfinite(number):
        return value
    return int(number) if number.is_integer() and "." not in text and "e" not in text.lower() else number


def rows_by_columns(rows: Iterable[dict[str, Any]], columns: Iterable[Column]) -> None:
    """Applies number_by_column to every row in place, before storing/paging, so all pages get the same types."""
    numbers = [one.key for one in columns if one.kind == "number"]
    for row in rows:
        for key in numbers:
            if key in row:
                row[key] = number_by_column(row[key], "number")


def _dicts(value: Any) -> list[dict[str, Any]]:
    return [row for row in value if isinstance(row, dict)] if isinstance(value, list) else []


def _payload(data: Any) -> Any:
    """NG's data out of a {message, data} answer the client does not unwrap (the alerting configuration doors)."""
    if isinstance(data, dict) and "data" in data and set(data) <= {"data", "message", "statusCode"}:
        return data["data"]
    return data


def _unique(values: Iterable[Any]) -> list[Any]:
    return list(dict.fromkeys(values))


def _listed(values: Iterable[Any]) -> str:
    values = [str(one) for one in values]
    head = ", ".join(values[:_NAMED_IN_TEXT])
    return head + (f" and {len(values) - _NAMED_IN_TEXT} more" if len(values) > _NAMED_IN_TEXT else "")


def _plural(count: int, word: str) -> str:
    return f"{count} {word}" + ("" if count == 1 else "s")


def _time_ms(stamp: Any) -> int | None:
    """A time NG wrote (ISO, epoch seconds or milliseconds) in epoch milliseconds; None when it cannot be read."""
    if isinstance(stamp, bool) or stamp is None:
        return None
    if isinstance(stamp, (int, float)):
        if not math.isfinite(stamp):
            return None
        number = int(stamp)
        return number if number >= 100_000_000_000 else number * 1000
    text = str(stamp).strip()
    if not text:
        return None
    if text.isdigit():
        return _time_ms(int(text))
    try:
        moment = datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        return None
    if moment.tzinfo is None:
        moment = moment.replace(tzinfo=timezone.utc)
    return int(moment.timestamp() * 1000)


def iso_time(ms: int) -> str:
    """An instant as the alert doors take it: ISO 8601 in UTC with milliseconds."""
    return datetime.fromtimestamp(ms / 1000, tz=timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def _empty(key: str, only: str | None = None, **kwargs: Any) -> EmptyMeaning:
    """Empty-answer meaning; `only` overrides the statement when a single level/severity was asked, so an
    unfiltered claim is never made under a filter."""
    meaning = empty_meaning(key, **kwargs)
    return meaning.model_copy(update={"statement": only}) if only else meaning


def _counts(values: Iterable[Any]) -> dict[str, int]:
    out: dict[str, int] = {}
    for value in values:
        key = _text(value) or "(none)"
        out[key] = out.get(key, 0) + 1
    return out


def _turn_seq(tctx: ToolCtx) -> int:
    # an MCP call has no turn; a ref made there still needs a number to hang its origin on
    return tctx.call.turn_seq or 1


def _get(ng: NgClient, path: str, params: dict[str, Any] | None, *, ids: Iterable[str] = ()) -> Any:
    """One door call; an NG error becomes the refusal it means for the asked ids (a 403 on ids from refs is lost
    access, a 404 an object gone)."""
    try:
        return ng.get(path, params or None)
    except NgError as exc:
        raise exc.refusal(asked_ids=ids) from exc


def _post(ng: NgClient, path: str, body: Any, *, ids: Iterable[str] = ()) -> Any:
    try:
        return ng.post(path, body)
    except NgError as exc:
        raise exc.refusal(asked_ids=ids) from exc


@dataclass
class _Area:
    """A class or platforms alone: every device of that area, of whatever kind."""

    meta: NgMetadata
    class_: str | None
    platforms: list[str]

    def holds(self, platform: Any) -> bool:
        if self.platforms:
            return platform in self.platforms
        return self.meta.class_of(str(platform or "")) == self.class_


@dataclass
class _Target:
    """The resolved set a state tool reads: estate, named objects, a stored selection, a checked scope, or an area."""

    how: str                                   # estate | objects | selection | scope | area
    subject: dict[str, Any] | None
    objects: list[ObjectRef] = field(default_factory=list)
    item_ids: list[str] | None = None          # a named set, in order, each once
    selection: Selection | None = None
    grains: list[tuple[str, str]] = field(default_factory=list)
    scope: CheckedScope | None = None
    #: Scope to send instead of ids, when the held selection's members equal that scope's objects.
    set_scope: CheckedScope | None = None
    known: dict[str, ObjectRef] = field(default_factory=dict)
    complete: bool = True
    notes: list[str] = field(default_factory=list)
    siblings: list[AlsoPlatform] = field(default_factory=list)  # left out by the read behind a held set
    area: _Area | None = None
    #: NG's device listing a read of the estate or an area stands for: its members NG shows no state of are said.
    listing: Selection | None = None

    @property
    def named(self) -> bool:
        return self.item_ids is not None

    @property
    def single_id(self) -> str | None:
        return self.item_ids[0] if self.item_ids is not None and len(self.item_ids) == 1 else None

    def ids(self) -> list[str]:
        return list(self.item_ids or [])

    def result_subject(self) -> Subject:
        if self.how == "objects":
            return Subject(object_refs=[one.ref for one in self.objects])
        if self.how == "selection":
            assert self.selection is not None
            return Subject(selection_ref=self.selection.ref)
        if self.how in ("scope", "area"):
            assert self.subject is not None
            return Subject(scope=dict(self.subject["scope"]))
        return Subject()

    def ref_of(self, item_id: Any) -> str | None:
        held = self.known.get(str(item_id)) if item_id else None
        return held.ref if held is not None else None

    def refs_text(self, item_ids: Iterable[str]) -> list[str]:
        """The asked objects as the model knows them: their ref and name."""
        out = []
        for item_id in item_ids:
            held = self.known.get(item_id)
            out.append(f"{held.ref} ({held.name})" if held is not None else item_id)
        return out

    def also(self) -> list[AlsoPlatform]:
        return list(self.scope.also) if self.scope is not None else list(self.siblings)

    def scope_coverage(self) -> Coverage | None:
        return self.scope.coverage() if self.scope is not None else None

    def class_of(self, platform: str | None) -> str | None:
        scope = self.scope or self.set_scope
        meta = scope.meta if scope is not None else self.area.meta if self.area is not None else None
        if meta is not None and platform:
            return meta.class_of(platform)
        return None


def _held_refs(tctx: ToolCtx, store: RefStore) -> dict[str, ObjectRef]:
    """The ref the owner holds for each item: the most settled one (confirmed, then determined), then the oldest."""
    held: dict[str, ObjectRef] = {}
    for ref in store.list_object_refs(tctx.call):
        best = held.get(ref.item_id)
        if best is None or _STATUS_RANK[ref.status] < _STATUS_RANK[best.status]:
            held[ref.item_id] = ref
    return held


def _target(tctx: ToolCtx, store: RefStore, ng: NgClient, subject: dict[str, Any] | None, *,
            tool_name: str) -> _Target:
    ctx = tctx.call
    if not subject:
        return _Target(how="estate", subject=None, known=_held_refs(tctx, store))
    if "object_ref" in subject or "object_refs" in subject:
        refs = [subject["object_ref"]] if "object_ref" in subject else list(subject["object_refs"])
        objects = named_now(tctx, store, ng, [store.get_object_ref(ctx, ref) for ref in _unique(refs)])
        known: dict[str, ObjectRef] = {}
        for one in objects:
            known.setdefault(one.item_id, one)
        return _Target(how="objects", subject=subject, objects=objects, item_ids=list(known),
                       grains=_unique((one.platform, one.kind) for one in objects), known=known)
    if "selection_ref" in subject:
        selection = store.get_selection(ctx, subject["selection_ref"])
        grains = _unique((one.platform, one.kind) for one in selection.grains)
        target = _Target(how="selection", subject=subject, item_ids=_unique(selection.item_ids), selection=selection,
                         grains=grains, set_scope=_set_scope(tctx, store, ng, selection, grains),
                         known=_held_refs(tctx, store), complete=selection.complete,
                         siblings=set_siblings(tctx, store, selection))
        if not selection.complete:
            target.notes.append(f"{selection.ref} is not the whole set it was asked for"
                                + (f" ({selection.note})" if selection.note else "") + "; neither is this answer.")
        return target
    if not _word(subject["scope"].get("kind")):
        return _area_target(tctx, store, ng, subject, tool_name=tool_name)
    checked = check_scope(tctx, store, ng, subject["scope"])
    if checked.container is not None:
        raise _no_container(checked.container, tool_name)
    return _Target(how="scope", subject=subject, scope=checked, known=_held_refs(tctx, store),
                   notes=list(checked.notes))


def _word(value: Any) -> str:
    return str(value or "").strip().lower()


def _no_container(container: ObjectRef, tool_name: str) -> Refusal:
    return Refusal("unsupported", f"This read cannot be narrowed to the objects under {container.name} "
                                  f"({container.kind}) directly.",
                   next_step=f"{tool_name} takes no container: list the objects under {container.ref} with "
                             "list_objects (a scope with container_ref) and pass its selection_ref.")


def _area_target(tctx: ToolCtx, store: RefStore, ng: NgClient, subject: dict[str, Any], *,
                 tool_name: str) -> _Target:
    """A scope without a kind: a class or platforms alone, checked like any scope's words; a named platform says
    its class."""
    scope = subject["scope"]
    if scope.get("container_ref"):
        raise _no_container(store.get_object_ref(tctx.call, scope["container_ref"]), tool_name)
    single = _word(scope.get("platform"))
    several = [_word(one) for one in scope.get("platforms") or [] if _word(one)]
    if single and several:
        raise Refusal("malformed_request", "A scope names platform or platforms, not both.")
    platforms = list(dict.fromkeys([single] if single else several))
    class_ = _word(scope.get("class")) or None
    if not class_ and not platforms:
        raise Refusal("malformed_request", "A scope names a kind, a class or a platform.")
    meta = ng_metadata(tctx, ng)
    check_scope_words(tctx, meta, class_ or "", platforms, single=bool(single), ng=ng)
    notes: list[str] = []
    classes = {meta.class_of(platform) for platform in platforms}
    if platforms and class_ and classes != {class_}:
        notes.append(f"The class {class_!r} sent beside the platforms is not theirs; the platforms decide the area.")
    if platforms:
        class_ = next(iter(classes)) if len(classes) == 1 else None
    return _Target(how="area", subject=subject, area=_Area(meta=meta, class_=class_, platforms=platforms),
                   known=_held_refs(tctx, store), notes=notes)


def _set_scope(tctx: ToolCtx, store: RefStore, ng: NgClient, selection: Selection,
               grains: list[tuple[str, str]]) -> CheckedScope | None:
    """Scope for a held selection, checked like an argument scope; falls back to ids when the selection has a
    container, mixed kinds/platforms, or fails the checks."""
    words = selection_scope(tctx, store, selection)
    if not words or words.get("container_ref"):
        return None
    try:
        checked = check_scope(tctx, store, ng, words)
    except Refusal:
        return None
    if any(kind != checked.kind for _platform, kind in grains):
        return None
    if checked.platforms and any(platform not in checked.platforms for platform, _kind in grains):
        return None
    return checked


def _scope_filters(scope: CheckedScope, *, platform_key: str = "hw_type", kind_key: str = "subsystem",
                   class_key: str | None = "class") -> list[dict[str, Any]]:
    """A checked scope as door filters: one per named platform, or one over every platform that records the kind."""
    base: dict[str, Any] = {kind_key: scope.kind}
    if class_key and scope.class_:
        base[class_key] = scope.class_
    return [{**base, platform_key: platform} for platform in scope.platforms] or [base]


def _read_as(target: _Target) -> dict[str, Any]:
    """How a held selection went to NG, for the summary: as the scope NG knows it by (one call over the scope), or
    as its ids."""
    if target.how != "selection":
        return {}
    scope = target.set_scope
    if scope is None:
        return {"set_read_as": "ids"}
    words: dict[str, Any] = {"kind": scope.kind}
    if scope.class_:
        words["class"] = scope.class_
    if scope.platforms:
        words["platforms"] = list(scope.platforms)
    return {"set_read_as": {"scope": words}}


def _outside_the_set(target: _Target, rows: list[dict[str, Any]]) -> tuple[list[dict[str, Any]], str | None]:
    """Drops rows for objects that joined the scope after the selection was made (NG re-resolves the scope on
    read); the note says how many."""
    if target.set_scope is None:
        return rows, None
    held = set(target.ids())
    kept = [row for row in rows if row.get("item_id") in held]
    outside = len(rows) - len(kept)
    if not outside:
        return rows, None
    return kept, (f"NG now lists {_plural(outside, 'more object')} in this scope than the set held when it was "
                  f"listed; {'it is' if outside == 1 else 'they are'} left out of this answer.")


def _listed_ref(tctx: ToolCtx, store: RefStore, *, item_id: str, name: Any, platform: Any, kind: Any,
                class_: str | None) -> ObjectRef | None:
    """Ref for an object NG just named in a row; determined status since it names the exact identity. None if the
    row lacks required fields."""
    if not (isinstance(name, str) and name and isinstance(platform, str) and platform and isinstance(kind, str)
            and kind):
        return None
    now = tctx.now_ms()
    try:
        ref = ObjectRef(ref=store.allocate_ref(tctx.call, "o"), item_id=item_id, class_=class_, platform=platform,
                        kind=kind, name=name, parent=None, verified_by="listing", verified_at=now,
                        status="determined", candidates_found=1,
                        origin=Origin(turn_seq=_turn_seq(tctx), how="listed", phrase=None, from_ref=None,
                                      matched_words=None),
                        access_checked_at=now)
    except ValueError:
        return None  # a platform or kind key NG spelled in a way a ref cannot hold
    store.put_object_ref(tctx.call, ref)
    return ref


def _name_objects(tctx: ToolCtx, store: RefStore, ng: NgClient, target: _Target, rows: list[dict[str, Any]],
                  shown_items: dict[str, Any] | None = None) -> tuple[list[ObjectRef], list[str]]:
    """Assigns refs to row objects (existing refs kept, up to MAX_LISTED_REFS new ones made) so follow-ups can name
    them; returns the new refs and a note for objects left without one. `shown_items` maps item id to NG's own
    labels/page path for it."""
    created: list[ObjectRef] = []
    without: set[str] = set()
    for row in rows:
        item_id = row.get("item_id")
        if not item_id or row.get("object_ref"):
            continue
        held = target.known.get(item_id)
        if held is None and len(created) < MAX_LISTED_REFS:
            held = _listed_ref(tctx, store, item_id=item_id, name=row.get("name"), platform=row.get("platform"),
                               kind=row.get("kind"), class_=target.class_of(row.get("platform")))
            if held is not None:
                target.known[item_id] = held
                created.append(held)
        if held is not None:
            row["object_ref"] = held.ref
        else:
            without.add(item_id)
    # NG's item labels first, then cached metadata as fallback, written once per row
    meta = labels_source(tctx, ng) if rows else None
    for row in rows:
        platform, kind, item_id = row.get("platform"), row.get("kind"), row.get("item_id")
        if isinstance(platform, str) and isinstance(kind, str) and isinstance(item_id, str) and item_id:
            held = target.known.get(item_id)
            shown = (shown_items or {}).get(item_id)
            row.update(display_fields(meta, class_=(held.class_ if held is not None else None)
                                      or (shown.class_ if shown is not None else None) or target.class_of(platform),
                                      platform=platform, kind=kind, item_id=item_id, hit=shown))
    notes = []
    if without:
        notes.append(f"{_plural(len(without), 'object')} in these rows {'has' if len(without) == 1 else 'have'} no "
                     "ref in this answer; they are named in the rows kept under result_ref.")
    return created, notes


def _page_row(row: dict[str, Any], *, drop: tuple[str, ...] = ()) -> dict[str, Any]:
    """Row as the model sees it: no raw id, no display-only fields (DISPLAY_FIELDS), no empty ref."""
    return {key: value for key, value in row.items()
            if key != "item_id" and key not in DISPLAY_FIELDS and key not in drop
            and not (key == "object_ref" and value is None)}


def _recipe(tctx: ToolCtx, tool_name: str, args: dict[str, Any], window: Window | None) -> Recipe:
    period = args.get("period")
    return Recipe(tool=tool_name, args=dict(args), window=window,
                  period_asked=parse_period(period) if period is not None else None,
                  catalog_version=tctx.catalog.catalog_version())


def _store_result(tctx: ToolCtx, store: RefStore, *, tool_name: str, args: dict[str, Any], subject: Subject,
                  columns: list[Column], data: Any, summary: dict[str, Any], window: Window | None,
                  empty: EmptyMeaning | None, coverage: Coverage | None, missing: list[str], complete: bool,
                  row_count: int, latest_sample_at: int | None = None, narrowed: Narrowed | None = None,
                  also: list[AlsoPlatform] | None = None) -> str:
    """Stores the whole answer as a Result (typing rows via rows_by_columns first) and returns its ref."""
    now = tctx.now_ms()
    if isinstance(data, dict) and isinstance(data.get("rows"), list):
        rows_by_columns([row for row in data["rows"] if isinstance(row, dict)], columns)
    ref = store.allocate_ref(tctx.call, "r")
    result = Result(ref=ref, tool=tool_name, recipe=_recipe(tctx, tool_name, args, window), subject=subject,
                    shape="rows", columns=columns, row_count=row_count, summary=summary, window=window,
                    values_mode=None, empty=empty, narrowed=narrowed, coverage=coverage,
                    also_platforms=list(also or []), missing_ids=missing,
                    complete=complete, freshness=Freshness(read_at=now, latest_sample_at=latest_sample_at),
                    data=pending_data(now), reloaded_from=None, created_at=now)
    store.put_result(tctx.call, result, data)
    return ref


#: Said beside alerts and health: NG's connection and data problems are no alerts, and no health row says since when.
COLLECTION_SAID = ("NG's connection and data problems that overlap this read are kept with it (they are not "
                   "alerts); the answer says them by itself.")


def _problems_beside(ng: NgClient, target: _Target, *, start: int, end: int) -> list[dict[str, Any]]:
    return _collection_problems(ng, target, start=start, end=end) or []


def _collection_problems(ng: NgClient, target: _Target, *, start: int, end: int) -> list[dict[str, Any]] | None:
    """NG's connection and data problems of the asked objects, or of every connection the caller may see, that
    overlap start..end; None means the evidence could not be read, not an empty successful read."""
    if target.named:
        names = {item_id: target.known[item_id].name if item_id in target.known else ""
                 for item_id in target.ids()[:MAX_ASKED]}
        found = read_collection(ng, target.ids()[:MAX_ASKED], start=start, end=end, problems_only=True)
        return None if found is None else facts_for_items(found, names)
    found = read_collection(ng, None, start=start, end=end, problems_only=True)
    if found is None:
        return None
    facts = [{"item_id": None, "name": None, **one.to_json()} for one in found]
    if target.scope is not None:
        # a scope of a class or kind alone covers only the platforms that record it
        platforms = target.scope.platforms or target.scope.covered
        return [one for one in facts if one["platform"] in platforms]
    if target.area is not None:
        return [one for one in facts if target.area.holds(one["platform"])]
    return facts


def _object_columns() -> list[Column]:
    return [Column(key="name", label="Object", kind="text"), Column(key="platform", label="Platform", kind="text"),
            Column(key="kind", label="Kind", kind="text")]


@dataclass
class _Read:
    """One alert-door call's read: events in door order, door's own count, and whether every counted event was
    read."""

    events: list[dict[str, Any]]
    total: int
    complete: bool
    head: dict[str, Any]
    pages: list[int]


def _events_of(data: Any) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    data = _payload(data)
    head = data if isinstance(data, dict) else {}
    return _dicts(head.get("events")), head


def _read_pages(ng: NgClient, path: str, params: dict[str, Any], *, oldest_first: bool,
                ids: Iterable[str] = (), most: int | None = None) -> _Read:
    """Reads up to `most` pages (MAX_ALERT_PAGES when not given) of a door call; picks the newest pages, or
    (oldest_first) the last pages, so "oldest" means the real oldest, not the newest page reversed."""
    ids = list(ids)
    most = MAX_ALERT_PAGES if most is None else most
    first, head = _events_of(_get(ng, path, {**params, "page": 1, "limit": ALERT_PAGE}, ids=ids))
    total = _int(head.get("count"))
    total = len(first) if total is None else max(total, 0)
    last_page = max(1, math.ceil(total / ALERT_PAGE))
    if last_page == 1:
        return _Read(events=first, total=total, complete=len(first) >= total, head=head, pages=[1])
    if oldest_first:
        wanted = sorted(range(last_page, max(0, last_page - most), -1))
    else:
        wanted = list(range(1, min(last_page, most) + 1))
    pages: dict[int, list[dict[str, Any]]] = {1: first} if 1 in wanted else {}
    for page in wanted:
        if page in pages:
            continue
        pages[page], _ = _events_of(_get(ng, path, {**params, "page": page, "limit": ALERT_PAGE}, ids=ids))
    events = [event for page in sorted(pages) for event in pages[page]]
    complete = len(wanted) == last_page and len(events) >= total
    return _Read(events=events, total=total, complete=complete, head=head, pages=sorted(pages))


def _alert_filters(target: _Target) -> list[dict[str, Any]]:
    """Door filters covering the target: estate, one id, a named set's platform/kind pairs, or a checked scope."""
    if target.how == "estate":
        return [{}]
    if target.how == "scope":
        assert target.scope is not None
        return _scope_filters(target.scope)
    if target.area is not None:
        return [{"hw_type": platform} for platform in target.area.platforms] or [{"class": target.area.class_}]
    ids = target.ids()
    if not ids:
        return []
    if target.single_id is not None:
        return [{"item_ref": target.single_id}]
    return [{"hw_type": platform, "subsystem": kind} for platform, kind in target.grains] or [{}]


def _metric_of(raw: Any) -> tuple[str | None, str | None, str | None]:
    if isinstance(raw, dict):
        return (_text(raw.get("key")) or None, _text(raw.get("label")) or None, _text(raw.get("unit")) or None)
    return (_text(raw) or None, None, None)


def _rule_words(metric: str | None, limit: float | int | None, direction: str | None = None) -> str:
    """Names a rule the way alert_rules does (e.g. "cpu_util above 90"); "at" when NG doesn't say a direction."""
    said_limit = plain_number(limit) if limit is not None else "?"
    return f"{metric or 'metric'} {direction or 'at'} {said_limit}"


def _fired_words(metric_name: str | None, overlimit: Any, limit: float | int | None, group: str | None,
                 unit: str | None = None) -> str:
    """What fired, in words, from NG's fields (metric, value, limit, group), with the metric's unit where XorMon
    confirms it (_shown_unit) and as bare numbers where it does not."""
    said = metric_name or "an alert rule"
    number = _number(number_by_column(overlimit, "number"))
    amounts = [one for one in (number, limit) if one is not None]
    # a value and its limit on one prefix, with the decimals that keep them apart and above 0
    words = dict(zip(amounts, (amounts_said(amounts, unit) if unit else None) or map(plain_number, amounts)))
    value = words[number] if number is not None else _text(overlimit)
    numbers = ([f"value {value}"] if value else []) + ([f"limit {words[limit]}"] if limit is not None else [])
    if numbers:
        said += ": " + ", ".join(numbers)
    return said + (f" (alert group {group})" if group else "")


#: Below this share of the table's prefix a row's amounts are put on their own prefix rather than said as 0.00.
TINY_ON_PREFIX = 0.01


def _amount_cells(rows: list[dict[str, Any]]) -> int | None:
    """Each row's limit and value as plain numbers on a prefix of its metric's unit, the prefixed unit in the row's
    Unit cell: the rows of one unit share the prefix that fits their largest amount, so the numbers sort as they
    are, and a row too small for it keeps its own. Answers the decimals that say no amount as 0 and keep each
    value apart from its limit; None when no row carries a unit."""
    by_unit: dict[str, list[tuple[dict[str, Any], list[float | int]]]] = {}
    for row in rows:
        unit = row.get("unit")
        amounts = [one for one in (_number(number_by_column(row.get(field), "number"))
                                   for field in ("limit", "overlimit")) if one is not None] if unit else []
        if amounts:
            by_unit.setdefault(key_of_unit(unit) or str(unit), []).append((row, amounts))
    places = []
    for held in by_unit.values():
        shared = amount_prefix([one for _row, amounts in held for one in amounts], held[0][0]["unit"])
        for row, amounts in held:
            fitted = shared
            if fitted is not None and any(0 < abs(one) / fitted[0] < TINY_ON_PREFIX for one in amounts):
                fitted = amount_prefix(amounts, row["unit"])
            if fitted is None:
                continue
            divisor, printed = fitted
            for field in ("limit", "overlimit"):
                number = _number(number_by_column(row.get(field), "number"))
                if number is not None:
                    row[f"{field}_cell"] = float(f"{number / divisor:.12g}")
            row["amount_unit"] = printed
            places.append(places_apart([one / divisor for one in amounts]))
    return max(places) if places else None


def _metric_definitions(tctx: ToolCtx, ng: NgClient,
                        events: Iterable[dict[str, Any]]) -> dict[tuple[str, str], dict[str, Any]]:
    """XorMon's metric definitions of the grains the events fire on, by (platform, kind): one read per grain through
    the cached reader capabilities uses, so later questions reuse it. A read that fails leaves the grain without
    definitions (its metrics keep their short labels), never the answer."""
    grains = {(item["platform"], item["kind"]) for event in events for item in event["items"]
              if item["platform"] and item["kind"]}
    if not grains:
        return {}
    try:
        meta = ng_metadata(tctx, ng, include_listed=False)
    except Exception:  # noqa: BLE001 - a fuller label is never worth a refused answer
        return {}
    out: dict[tuple[str, str], dict[str, Any]] = {}
    for platform, kind in grains:
        try:
            own = meta.class_of(platform)
            rows = grain_measures(tctx, ng, Grain(class_=own, platform=platform, kind=kind), "metric")[0] \
                if own else []
        except Exception:  # noqa: BLE001 - as above
            rows = []
        out[(platform, kind)] = {row["key"]: row for row in rows if row.get("key")}
    return out


def _as_defined(event: dict[str, Any], item: dict[str, Any] | None,
                definitions: dict[tuple[str, str], dict[str, Any]]) -> tuple[str | None, str | None]:
    """(metric name, unit) of an event on one item's own platform and kind: XorMon's long label where one is held,
    else the event's; no unit where XorMon marks it not confirmed (the numbers are then said bare)."""
    held = definitions.get((item["platform"], item["kind"]), {}).get(event["metric"]) if item else None
    if held is None:
        return event["metric_name"], event["unit"]
    name = " ".join(str(held["long_label"]).split()) if held.get("long_label") else event["metric_name"]
    return name, None if held.get("unit_state") == UNIT_NOT_CONFIRMED else event["unit"]


def _named_by_definition(event: dict[str, Any], definitions: dict[tuple[str, str], dict[str, Any]]) -> None:
    """The event as its first object's definition names it, for what the answer says of the rule as a whole."""
    event["metric_name"], event["unit"] = _as_defined(event, next(iter(event["items"]), None), definitions)


def _rules_read(events: Iterable[dict[str, Any]]) -> tuple[list[dict[str, Any]], int]:
    """Rules the read events fired under, ranked by event count; returns the first _RULES_NAMED plus the total."""
    counted: dict[tuple[Any, ...], dict[str, Any]] = {}
    for event in events:
        key = (event.get("group_id") or event.get("group"), event.get("metric"), event.get("limit"),
               event.get("level"))
        held = counted.get(key)
        if held is None:
            counted[key] = {"rule": _rule_words(event.get("metric"), event.get("limit")), "group": event.get("group"),
                            "metric": event.get("metric_name"), "level": event.get("level"), "events": 1}
        else:
            held["events"] += 1
    ranked = sorted(counted.values(), key=lambda one: -one["events"])
    return ranked[:_RULES_NAMED], len(ranked)


def _shown_items(events: Iterable[dict[str, Any]]) -> dict[str, Any]:
    """The objects of the events as NG's own items described them, by item id (the first description of each)."""
    out: dict[str, Any] = {}
    for event in events:
        for item in event.get("items") or []:
            if item.get("shown") is not None:
                out.setdefault(item["item_id"], item["shown"])
    return out


def _event_of(raw: dict[str, Any], *, active: bool) -> dict[str, Any]:
    """One alert event as NG listed it, with its objects."""
    key, label, unit = _metric_of(raw.get("metric"))
    group = raw.get("alerting_group") if isinstance(raw.get("alerting_group"), dict) else {}
    limit = _number(raw.get("limit"))
    event = {
        ("rule_id" if active else "event_id"): _text(raw.get("alerting_id" if active else "alerting_history_id"))
        or None,
        "level": _text(raw.get("level")) or None, "metric": key, "metric_label": label,
        "metric_name": label or key, "unit": unit, "limit": limit, "rule": _rule_words(key, limit),
        "triggered_at": _time_ms(raw.get("triggered")),
        "group": _text(group.get("label")) or None, "group_id": _text(group.get("alerting_group_id")) or None,
    }
    if active:
        event["state"] = _text(raw.get("state")) or "active"
    items = []
    for item in _dicts(raw.get("items")):
        item_id = _text(item.get("item_id"))
        if item_id:
            items.append({"item_id": item_id, "name": _text(item.get("label")) or None,
                          "platform": _text(item.get("hw_type_key") or item.get("hw_type")) or None,
                          "kind": _text(item.get("subsystem")) or None,
                          "overlimit": item.get("overlimit"), "triggered_at": _time_ms(item.get("triggered")),
                          # NG's own labels of the object and the path of its page, when the item carries them
                          "shown": hit_of(item)})
    event["items"] = items
    if not active:
        event["objects_hidden"] = _int(raw.get("items_dropped")) or 0
    return event


def _merge_events(reads: list[_Read], *, active: bool) -> list[dict[str, Any]]:
    """The events of several door calls, each once (an event met twice keeps the objects of both)."""
    key = "rule_id" if active else "event_id"
    merged: dict[str, dict[str, Any]] = {}
    loose: list[dict[str, Any]] = []
    for read in reads:
        for raw in read.events:
            event = _event_of(raw, active=active)
            if event[key] is None:
                loose.append(event)
                continue
            held = merged.get(event[key])
            if held is None:
                merged[event[key]] = event
                continue
            seen = {item["item_id"] for item in held["items"]}
            held["items"] += [item for item in event["items"] if item["item_id"] not in seen]
    return list(merged.values()) + loose


def _only_asked(events: list[dict[str, Any]], asked: set[str] | None) -> list[dict[str, Any]]:
    """Keep the events that name an asked object, each with only the asked objects; everything when nothing was
    named."""
    if asked is None:
        return events
    out = []
    for event in events:
        items = [item for item in event["items"] if item["item_id"] in asked]
        if items:
            out.append({**event, "items": items, "objects_hidden": 0} if "objects_hidden" in event
                       else {**event, "items": items})
    return out


def _levels(events: Iterable[dict[str, Any]]) -> dict[str, int]:
    counts = _counts(event.get("level") for event in events)
    return dict(sorted(counts.items(), key=lambda pair: -_LEVEL_RANK.get(pair[0], -1)))


def _asked_set(target: _Target) -> set[str] | None:
    """The ids an answer is cut down to in code: a named set the door could not address one by one."""
    if target.named and target.single_id is None:
        return set(target.ids())
    return None


def _alert_columns(*, active: bool, places: int | None = None) -> list[Column]:
    return _object_columns() + [
        Column(key="level", label="Level", kind="status", palette="alerts"),
        # XorMon's long label of the metric, else its label, else its key: a metric is always named in the table
        Column(key="metric_name", label="Metric", kind="text"),
        Column(key="limit", label="Limit", kind="number", precision=places),
        # the measured value that fired the rule: a number, even where NG sends it as text
        Column(key="overlimit", label="Value", kind="number", precision=places),
        # the unit of the row's limit and value, on the prefix their numbers are on
        Column(key="amount_unit", label="Unit", kind="text"),
        Column(key="triggered_at", label="Fired" if active else "Triggered", kind="time"),
        Column(key="group", label="Alert group", kind="text"),
    ]


def _short_read_note(reads: list[_Read], *, oldest_first: bool) -> str | None:
    counted = sum(read.total for read in reads)
    read_now = sum(len(read.events) for read in reads)
    if all(read.complete for read in reads):
        return None
    end = "oldest" if oldest_first else "newest"
    return (f"NG counts {counted} events for this request and at most {MAX_ALERT_PAGES} pages of {ALERT_PAGE} are "
            f"read per call, so the {end} {read_now} were read; narrow the period, the level or the objects for the "
            "rest.")


def _active_period(raw: Any) -> None:
    """Rejects any period for alerts_active except "latest" (right now); anything else belongs to alert_events."""
    if raw is None or isinstance(parse_period(raw), LatestPeriod):
        return
    raise Refusal("unsupported", "What is firing right now is read without a period; what fired over a period is "
                                 "read from the alert history.",
                  next_step="alerts_active reads no period; send the period to alert_events instead.")


@tool("alerts_active")
def alerts_active(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    """What's firing right now (never a history); alerts_active takes no period other than "latest"."""
    _active_period(args.get("period"))
    target = _target(tctx, store, ng, args.get("subject"), tool_name="alerts_active")
    level = args.get("level")
    reads: list[_Read] = []
    for params in _alert_filters(target):
        if level:
            params = {**params, "level": level}
        reads.append(_read_pages(ng, ACTIVE_PATH, params, oldest_first=False, ids=target.ids()))
    events = _only_asked(_merge_events(reads, active=True), _asked_set(target))
    definitions = _metric_definitions(tctx, ng, events)
    as_of = max((one for one in (_time_ms(read.head.get("as_of")) for read in reads) if one is not None),
                default=None)

    rows: list[dict[str, Any]] = []
    for event in events:
        for item in event["items"]:
            name, unit = _as_defined(event, item, definitions)
            rows.append({
                "item_id": item["item_id"], "object_ref": target.ref_of(item["item_id"]), "name": item["name"],
                "platform": item["platform"], "kind": item["kind"], "state": event["state"], "level": event["level"],
                "metric": event["metric"], "metric_label": event["metric_label"],
                "metric_name": name, "unit": unit,
                "limit": event["limit"], "overlimit": item["overlimit"],
                "triggered_at": item["triggered_at"] if item["triggered_at"] is not None else event["triggered_at"],
                "rule_id": event["rule_id"], "rule": event["rule"], "group": event["group"],
                "group_id": event["group_id"],
                # what fires, the way a state sentence says it beside the word "active"
                "detail": _fired_words(name, item["overlimit"], event["limit"], event["group"], unit),
            })
    for event in events:
        _named_by_definition(event, definitions)
    rows.sort(key=lambda row: -(row["triggered_at"] or 0))
    places = _amount_cells(rows)
    created, ref_notes = _name_objects(tctx, store, ng, target, rows, _shown_items(events))

    complete = target.complete and all(read.complete for read in reads)
    notes = list(target.notes) + ref_notes
    short = _short_read_note(reads, oldest_first=False)
    if short:
        notes.append(short)
    firing_ids = {row["item_id"] for row in rows}
    quiet = [one for one in target.ids() if one not in firing_ids] if target.named else []
    levels = _levels(events)
    now = tctx.now_ms()
    empty = None
    if not events:
        empty = _empty("alerts_active", f"No alert from NG rules of level {level} is firing now for this scope; "
                                        "other levels were not asked." if level else None)
        notes.append(VENDOR_EVENTS_SAID)
    rules, rules_total = _rules_read(events)
    summary: dict[str, Any] = {
        "state": "what is firing now, as NG computed it at as_of", "as_of": as_of,
        "events": len(events), "objects": len(firing_ids), "rows": len(rows), "levels": levels,
        "order": ACTIVE_ORDER, "level_asked": level, "rules": rules, "rules_total": rules_total,
        "source": ALERTS_SOURCE,
        "rule_coverage": _unverified_rule_coverage("current_activity"),
        SET_NOTE: "NG rule coverage was not verified by this activity read; device health is a separate source.",
        **rows_are("alert", "objects an alert rule fires on now, one row per rule and object"),
    }
    if complete:
        # the active alerts, one per rule firing, however many objects each fires on
        summary["count"] = len(events)
    extras: dict[str, Any] = {"read_at": now, "levels": levels, "as_of": as_of}
    if target.named:
        summary["objects_asked"] = len(target.ids())
        if quiet and events:
            extras["objects_without_active_alerts"] = target.refs_text(quiet)
    evidence = [{key: value for key, value in event.items() if key != "items"} | {"objects": len(event["items"])}
                for event in events]
    beside = _problems_beside(ng, target, start=now, end=now)
    if beside:
        summary["collection"] = {"said": COLLECTION_SAID, "problems": len(beside)}
    ref = _store_result(tctx, store, tool_name="alerts_active", args=args, subject=target.result_subject(),
                        columns=_alert_columns(active=True, places=places),
                        data={"rows": rows, "events": evidence, "count": summary.get("count"), "as_of": as_of,
                              **({"collection": beside} if beside else {})},
                        summary=summary, window=None,
                        empty=empty, coverage=target.scope_coverage(), missing=[], complete=complete,
                        row_count=len(rows), latest_sample_at=as_of, also=target.also())
    answer = ToolAnswer(tool="alerts_active", refs_out=RefsOut(object_refs=[one.summary() for one in created],
                                                               result_ref=ref),
                        summary=summary, empty=empty, coverage=target.scope_coverage(), also_platforms=target.also(),
                        extras=extras, notes=notes)
    page_rows = [_page_row(row, drop=("rule_id", "group_id", "state", "metric_name", "detail", "limit_cell",
                                      "overlimit_cell", "amount_unit")) for row in rows]
    return paged(answer, page_rows, page_size=DEFAULT_PAGE_SIZE, complete=complete,
                 note=" ".join(notes) if not complete and notes else None, order=ACTIVE_ORDER)


def _events_window(tctx: ToolCtx, period: Any, *, steps: bool = False) -> Window:
    if isinstance(period, LatestPeriod):
        raise Refusal("unsupported", "The alert history reads the alerts that fired in a period; what is firing "
                                     "right now is read without a period.",
                      next_step="For right now call alerts_active (no period); alert_events takes a calendar, "
                                "rolling or explicit period.")
    check_period_mismatch(period, tctx.sentence, timezone=tctx.call.timezone, now_ms=tctx.now_ms())
    return window_of(period, timezone=tctx.call.timezone, now_ms=tctx.now_ms(), steps=steps)


def _as_used(window: Window, reads: list[_Read]) -> Window:
    """The window with the bounds the door says it used, when it says them."""
    for read in reads:
        lo, hi = _time_ms(read.head.get("from")), _time_ms(read.head.get("to"))
        if lo is not None and hi is not None and hi > lo:
            return Window(kind=window.kind, label=window.label, from_=lo, to=hi, timezone=window.timezone,
                          note=window.note)
    return window


#: The most pages of alert events one count per object or per step reads; past it the count says what it covers.
MAX_COUNTED_PAGES = 10
#: The most steps one count per step goes through.
MAX_EVENT_STEPS = 62
#: The most objects a count per object keeps, most first; each gets a ref.
MAX_COUNTED_OBJECTS = MAX_LISTED_REFS


def _per_step(ng: NgClient, target: _Target, base: dict[str, Any], filters: list[dict[str, Any]],
              asked: set[str] | None, spans: list[StepSpan], oldest_first: bool
              ) -> tuple[list[int], list[_Read], list[dict[str, Any]]]:
    """How many events fired in each step: NG's own count per step when one call covers the target, else counted
    here over the events read, each once."""
    if asked is None and len(filters) == 1:
        counts = []
        for span in spans:
            data = _payload(_get(ng, EVENTS_PATH, {**base, **filters[0], "from": iso_time(span.from_),
                                                   "to": iso_time(span.to), "count": True}, ids=target.ids()))
            counted = _int(data.get("count")) if isinstance(data, dict) else None
            counts.append(max(counted or 0, 0))
        return counts, [], []
    reads = [_read_pages(ng, EVENTS_PATH, {**base, **params}, oldest_first=oldest_first, ids=target.ids(),
                         most=MAX_COUNTED_PAGES) for params in filters]
    events = _only_asked(_merge_events(reads, active=False), asked)
    counts = [sum(1 for event in events if span.from_ <= (event["triggered_at"] or -1) < span.to) for span in spans]
    return counts, reads, events


def _per_object(target: _Target, events: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """One row per object the events fired on: how many events name it, by level, and when the newest fired."""
    rows: dict[str, dict[str, Any]] = {}
    for event in events:
        for item in event["items"]:
            row = rows.get(item["item_id"])
            if row is None:
                row = rows[item["item_id"]] = {
                    "item_id": item["item_id"], "object_ref": target.ref_of(item["item_id"]), "name": item["name"],
                    "platform": item["platform"], "kind": item["kind"], "value": 0, "by_level": {}, "last_at": None}
            row["value"] += 1
            level = event["level"] or "undefined"
            row["by_level"][level] = row["by_level"].get(level, 0) + 1
            at = item["triggered_at"] if item["triggered_at"] is not None else event["triggered_at"]
            if at is not None and (row["last_at"] is None or at > row["last_at"]):
                row["last_at"] = at
    for row in rows.values():
        row["text"] = _plural(row["value"], "alert event")
        row["levels"] = ", ".join(f"{level} {count}" for level, count in
                                  sorted(row.pop("by_level").items(), key=lambda pair: -_LEVEL_RANK.get(pair[0], -1)))
    return list(rows.values())


def _events_counted(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any], period: Any
                    ) -> ToolAnswer:
    """Alert events counted in code over every event of the window: per object (group_by, ranked) or per step."""
    step = getattr(period, "step", None)
    if step is not None and args.get("group_by"):
        raise Refusal("malformed_request", "Counts per object and counts per step are two reads; send group_by or "
                                           "period.step, not both.")
    if args.get("count_only"):
        raise Refusal("malformed_request", "count_only is one number for the whole window; leave it out to count "
                                           "per object or per step.")
    window = _events_window(tctx, period, steps=step is not None)
    target = _target(tctx, store, ng, args.get("subject"), tool_name="alert_events")
    level = args.get("level")
    asked = _asked_set(target)
    oldest_first = args.get("order") == "oldest_first"
    base: dict[str, Any] = {"from": iso_time(window.from_), "to": iso_time(window.to)}
    if level:
        base["level"] = level
    filters = _alert_filters(target)
    of_level = f" of level {level}" if level else ""
    if step is not None:
        spans = step_spans(window, step.every)
        if len(spans) > MAX_EVENT_STEPS:
            raise Refusal("unsupported", f"{window.label} holds {len(spans)} steps of a {step.every}; one answer "
                                         f"counts at most {MAX_EVENT_STEPS}.",
                          detail={"steps": len(spans), "max": MAX_EVENT_STEPS},
                          next_step="Say that so many steps are not counted in one answer; a longer step or a "
                                    "shorter period only when the person names one.")
        counts, reads, events = _per_step(ng, target, base, filters, asked, spans, oldest_first)
        window = Window(kind=window.kind, label=f"{window.label.split(f', by {step.every}: ', 1)[0]}, by "
                        f"{step.every}: the alert events{of_level} of each {step.every}", from_=window.from_,
                        to=window.to, timezone=window.timezone, note=window.note,
                        bucket_minutes=window.bucket_minutes)
        rows = [{"step": span.label + (" (part of it)" if span.partial else ""), "from": span.from_, "to": span.to,
                 "partial": span.partial, "value": count, "text": _plural(count, "alert event")}
                for span, count in zip(spans, counts)]
        columns = [Column(key="step", label=step.every.capitalize(), kind="text"),
                   Column(key="value", label=f"Alert events{of_level}", kind="number")]
        total = sum(counts)
        order_label = f"{step.every} by {step.every}, oldest first"
        said = rows_are("event", f"{step.every}s, each with how many alert events{of_level} fired in it")
    else:
        reads = [_read_pages(ng, EVENTS_PATH, {**base, **params}, oldest_first=oldest_first, ids=target.ids(),
                             most=MAX_COUNTED_PAGES) for params in filters]
        events = _only_asked(_merge_events(reads, active=False), asked)
        counted = sorted(_per_object(target, events), key=lambda row: (-row["value"], str(row["name"] or "")))
        rows, beyond = counted[:MAX_COUNTED_OBJECTS], counted[MAX_COUNTED_OBJECTS:]
        columns = _object_columns() + [Column(key="value", label=f"Alert events{of_level}", kind="number"),
                                       Column(key="levels", label="Levels", kind="text"),
                                       Column(key="last_at", label="Last fired", kind="time")]
        total = len(events)
        order_label = f"most alert events{of_level} first"
        said = rows_are("event", f"objects, each with how many alert events{of_level} fired on it, "
                                 f"{order_label}")
    whole = all(read.complete for read in reads)
    complete = target.complete and whole
    created, ref_notes = _name_objects(tctx, store, ng, target, rows if step is None else [],
                                       _shown_items(events) if step is None else None)
    notes = list(target.notes) + ref_notes
    if not whole:
        notes.append(f"NG counts {sum(read.total for read in reads)} events for this request and at most "
                     f"{MAX_COUNTED_PAGES} pages of {ALERT_PAGE} are read per call, so the counts cover the "
                     f"{'oldest' if oldest_first else 'newest'} {len(events)}; narrow the period, the level or the "
                     "objects for whole counts.")
    empty = None
    if total == 0:
        empty = _empty("alert_events", f"No events from NG alert rules of level {level} were recorded for this scope "
                                       "in this window; other levels were not asked." if level else None)
        notes.append(VENDOR_EVENTS_SAID)
    summary: dict[str, Any] = {"events": total, "count_only": False, "order": order_label,
                               "levels": _levels(events), "level_asked": level, "counted": "events",
                               "rows": len(rows), "source": EVENTS_SOURCE,
                               "rule_coverage": _unverified_rule_coverage("historical_events"),
                               SET_NOTE: "NG rule coverage in this window was not verified by this event read; "
                                         "current rule configuration cannot establish past coverage or device health.",
                               **said}
    if step is not None and not reads:
        summary["levels_note"] = "NG counted each step itself, so events were not read by level"
    stored_args = dict(args)
    narrowed = None
    data: dict[str, Any] = {"rows": rows, "count": total if complete else None, "count_only": False,
                            "order": order_label}
    if step is not None:
        summary["step"] = {"every": step.every, "steps": len(spans),
                           "said": f"each row counts the alert events that fired in one {step.every} (the "
                                   f"{step.every}s of {window.timezone}); a step the window cuts short is marked "
                                   "part of it"}
        if complete:
            summary["count"] = total
    else:
        # the objects ranked, not the events: each event counts once for every object it fired on
        summary["objects"] = len(counted)
        if complete:
            summary["count"] = len(counted)
            narrowed = Narrowed(by=f"the {len(rows)} objects with the most alert events{of_level}",
                                asked=len(counted), outside=len(beyond))
        data = {"rows": rows, "count": None, "count_only": False, "order": order_label,
                "events": [{key: value for key, value in event.items() if key != "items"}
                           | {"objects": len(event["items"])} for event in events]}
        # "which one the most" is place 1: whoever shares it is said with it
        ties = ties_beyond(counted[:1], counted[1:], len(counted))
        if ties is not None:
            data["ties_beyond"] = ties
            summary["ties_beyond"] = {key: ties[key] for key in ("position", "count", "at_least", "text")}
        # the composer reads a ranking's order from the call that made it
        stored_args["ordering"] = {"direction": "desc", "limit": max(1, len(rows))}
    beside = _problems_beside(ng, target, start=window.from_, end=window.to)
    if beside:
        summary["collection"] = {"said": COLLECTION_SAID, "problems": len(beside)}
        data["collection"] = beside
    ref = _store_result(tctx, store, tool_name="alert_events", args=stored_args, subject=target.result_subject(),
                        columns=columns, data=data, summary=summary, window=window, empty=empty,
                        coverage=target.scope_coverage(), missing=[], complete=complete, row_count=len(rows),
                        narrowed=narrowed, also=target.also())
    answer = ToolAnswer(tool="alert_events", refs_out=RefsOut(object_refs=[one.summary() for one in created],
                                                              result_ref=ref),
                        summary=summary, window=window, empty=empty, coverage=target.scope_coverage(),
                        also_platforms=target.also(), narrowed=narrowed,
                        extras={"count": total, "count_only": False, "levels": summary["levels"]}, notes=notes)
    page_rows = [_page_row(row, drop=("from", "to")) for row in rows]
    return paged(answer, page_rows, page_size=DEFAULT_PAGE_SIZE, complete=complete,
                 note=" ".join(notes) if not complete and notes else None, order=order_label)


@tool("alert_events")
def alert_events(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    """The alerts that fired in a period, newest or oldest first, or only how many; counted per object or per step
    by _events_counted."""
    period = parse_period(args["period"])
    if getattr(period, "step", None) is not None or args.get("group_by"):
        return _events_counted(tctx, store, ng, args, period)
    window = _events_window(tctx, period)
    target = _target(tctx, store, ng, args.get("subject"), tool_name="alert_events")
    order = args.get("order") or "newest_first"
    oldest_first = order == "oldest_first"
    count_only = bool(args.get("count_only"))
    level = args.get("level")
    asked = _asked_set(target)
    base: dict[str, Any] = {"from": iso_time(window.from_), "to": iso_time(window.to)}
    if level:
        base["level"] = level

    filters = _alert_filters(target)
    reads: list[_Read] = []
    counted: int | None = None
    if count_only and asked is None and len(filters) == 1:
        # NG counts the events itself; no row is read
        data = _payload(_get(ng, EVENTS_PATH, {**base, **filters[0], "count": True}, ids=target.ids()))
        head = data if isinstance(data, dict) else {}
        counted = max(_int(head.get("count")) or 0, 0)
        reads.append(_Read(events=[], total=counted, complete=True, head=head, pages=[]))
        events: list[dict[str, Any]] = []
    else:
        # several calls may list one event twice, so their events are read and counted once each
        for params in filters:
            reads.append(_read_pages(ng, EVENTS_PATH, {**base, **params}, oldest_first=oldest_first,
                                     ids=target.ids()))
        events = _only_asked(_merge_events(reads, active=False), asked)
        events.sort(key=lambda event: event["triggered_at"] or 0, reverse=not oldest_first)
    definitions = _metric_definitions(tctx, ng, events) if not count_only else {}
    window = _as_used(window, reads)
    if counted is not None:
        count, whole = counted, True
    elif asked is not None or len(reads) != 1:
        # counted here, each event once: a total only when every call was read to its end
        count, whole = len(events), all(read.complete for read in reads)
    else:
        # NG's own total for the one call, whether or not every page of it was read
        count, whole = reads[0].total, True
    whole = whole and target.complete
    # a count asked alone that could not be read whole is not a count: it is stored as a part, never as a total
    stored_count_only = count_only and whole

    rows: list[dict[str, Any]] = []
    if not count_only:
        for event in events:
            common = {"event_id": event["event_id"], "level": event["level"], "metric": event["metric"],
                      "metric_label": event["metric_label"], "limit": event["limit"],
                      "triggered_at": event["triggered_at"], "rule": event["rule"], "group": event["group"],
                      "group_id": event["group_id"]}
            if not event["items"]:
                name, unit = _as_defined(event, None, definitions)
                rows.append({"item_id": None, "object_ref": None, "name": None, "platform": None, "kind": None,
                             **common, "metric_name": name, "unit": unit, "overlimit": None})
            for item in event["items"]:
                name, unit = _as_defined(event, item, definitions)
                rows.append({"item_id": item["item_id"], "object_ref": target.ref_of(item["item_id"]),
                             "name": item["name"], "platform": item["platform"], "kind": item["kind"], **common,
                             "metric_name": name, "unit": unit, "overlimit": item["overlimit"]})
        for event in events:
            _named_by_definition(event, definitions)
    places = _amount_cells(rows)
    created, ref_notes = _name_objects(tctx, store, ng, target, rows, _shown_items(events) if not count_only else None)

    complete = target.complete and all(read.complete for read in reads)
    notes = list(target.notes) + ref_notes
    short = _short_read_note(reads, oldest_first=oldest_first)
    if short:
        notes.append(short)
    if count_only and counted is None:
        notes.append("The events were read and counted here, each once (NG could not count this set in one call); "
                     "no row is shown.")
    if count_only and not whole:
        notes.append(f"Only the number was asked, but {count} is not a total: not all that was asked could be read "
                     "(the other notes say what is missing); narrow the period, the level or the objects for a "
                     "count.")
    hidden = sum(event.get("objects_hidden") or 0 for event in events)
    coverage = target.scope_coverage()
    if hidden:
        coverage = coverage or Coverage()
        coverage.items_dropped = ItemsDropped(acl=hidden)
        notes.append(f"{_plural(hidden, 'object')} on these events {'is' if hidden == 1 else 'are'} not visible to "
                     "you and left out of the rows.")
    order_label = ALERT_ORDERS[order]
    levels = _levels(events) if counted is None else {}
    # a count of zero is an answer without data and says so, in both modes
    empty = None
    if count == 0:
        empty = _empty("alert_events", f"No events from NG alert rules of level {level} were recorded for this scope "
                                       "in this window; other levels were not asked." if level else None)
        notes.append(VENDOR_EVENTS_SAID)
    summary: dict[str, Any] = {"events": count, "count_only": stored_count_only,
                               "order": None if count_only else order_label, "levels": levels, "level_asked": level,
                               "counted": "events", "rows": len(rows), "source": EVENTS_SOURCE,
                               "rule_coverage": _unverified_rule_coverage("historical_events"),
                               SET_NOTE: "NG rule coverage in this window was not verified by this event read; "
                                         "current rule configuration cannot establish past coverage or device health.",
                               **rows_are("event", "alert events, one row per event and object it fired on")}
    if whole:
        summary["count"] = count
    if counted is not None:
        summary["levels_note"] = "only the number was asked, so events were not read by level"
    else:
        # the rules these events fired under, so "what rule is that" is answered from the events themselves
        rules, rules_total = _rules_read(events)
        summary.update({"rules": rules, "rules_total": rules_total,
                        "rules_over": "every event of the window" if complete and whole
                        else f"the {len(events)} events read"})
    evidence = [{key: value for key, value in event.items() if key != "items"} | {"objects": len(event["items"])}
                for event in events]
    beside = _problems_beside(ng, target, start=window.from_, end=window.to)
    if beside:
        summary["collection"] = {"said": COLLECTION_SAID, "problems": len(beside)}
    ref = _store_result(tctx, store, tool_name="alert_events", args=args, subject=target.result_subject(),
                        columns=_alert_columns(active=False, places=places),
                        data={"rows": rows, "events": evidence, "count": count if whole else None,
                              "count_only": stored_count_only,
                              "order": order_label, **({"collection": beside} if beside else {})},
                        summary=summary, window=window, empty=empty, coverage=coverage, missing=[],
                        complete=complete, row_count=len(rows), also=target.also())
    answer = ToolAnswer(tool="alert_events", refs_out=RefsOut(object_refs=[one.summary() for one in created],
                                                              result_ref=ref),
                        summary=summary, window=window, empty=empty, coverage=coverage, also_platforms=target.also(),
                        extras={"count": count, "count_only": count_only, "levels": levels}, notes=notes)
    page_rows = [_page_row(row, drop=("group_id", "metric_name", "limit_cell", "overlimit_cell", "amount_unit"))
                 for row in rows]
    return paged(answer, page_rows, page_size=DEFAULT_PAGE_SIZE, complete=complete,
                 note=" ".join(notes) if not complete and notes else None,
                 order=None if count_only else order_label, count_only=count_only)


#: NG's own state of the rules of one alert group: triggered now as its alert page shows it, and when each last fired.
RULE_STATE_PATH = "alerting/alerts/group/status"
#: The most alert groups one answer reads the state of, newest firing first; the rest keep no state.
MAX_STATE_READS = 20
TRIGGERED, NOT_TRIGGERED = "triggered", "not triggered"
RULES_SAID = ("Rules are configuration: they say what would fire, not that anything fired (alerts_active and "
              "alert_events say that).")
STATE_SAID = ("Rules are configuration; the state beside them is NG's own, as its alert page shows it. Which objects "
              "fire now is read with alerts_active.")


def _state_columns() -> list[Column]:
    return [Column(key="state", label="State", kind="text"),
            Column(key="last_fired", label="Last fired", kind="time", empty_text="Never")]


def _fired_at(rule: dict[str, Any]) -> int | None:
    return _time_ms(rule.get("triggered"))


def _newest_firing(rules: Iterable[dict[str, Any]]) -> int | None:
    return max((one for one in map(_fired_at, rules) if one is not None), default=None)


def _says_when_fired(rules: Iterable[dict[str, Any]]) -> bool:
    # rules without the field at all come from an NG that says nothing of firing, which is not "never fired"
    return any("triggered" in rule for rule in rules)


def _state_said(active: Any) -> str | None:
    return TRIGGERED if active is True else NOT_TRIGGERED if active is False else None


#: Why a state read got no answer: NG left it unanswered, it came after one NG did, or no time was left to send it.
UNANSWERED, NOT_ASKED, NO_TIME = "unanswered", "not asked", "no time"


def _unread_said(left: Iterable[tuple[str, int]], noun: str) -> list[str]:
    """Why the state of the rows is left empty, one sentence per reason, counted in the rows the table shows."""
    counts: dict[str, int] = {}
    for why, count in left:
        counts[why] = counts.get(why, 0) + count
    said = []
    for why, count in counts.items():
        if count and why not in (UNANSWERED, NOT_ASKED):
            words = f"the answer had no time left to read {'it' if count == 1 else 'them'}" if why == NO_TIME else why
            said.append(f"The state of {_plural(count, noun)} is left empty: {words}.")
    if counts.get(UNANSWERED):
        rest = counts.get(NOT_ASKED, 0)
        words = (ng_failure_words("ng_error", None) if not rest else "NG did not answer the read of one, so "
                 + ("the other one was" if rest == 1 else f"the other {rest} were") + " not asked")
        said.append(f"The state of {_plural(counts[UNANSWERED] + rest, noun)} is left empty: {words}.")
    return said


def _rule_states(ng: NgClient, group_ids: list[str]
                 ) -> tuple[dict[str, dict[str, Any]], set[str], dict[str, str]]:
    """NG's state of each rule of the groups by rule id, the groups NG answered for, and why each other is unread."""
    states: dict[str, dict[str, Any]] = {}
    answered: set[str] = set()
    unread: dict[str, str] = {}
    for at, group_id in enumerate(group_ids):
        try:
            data = _payload(ng.get(f"{RULE_STATE_PATH}/{quote(group_id, safe='')}", None, timeout_s=TIMEOUT_S))
        except NgError as exc:
            if exc.status is None:
                # an NG that left one state read unanswered would hold up the answer on each of the rest too
                unread[group_id] = NO_TIME if exc.unsent_for_time else UNANSWERED
                unread.update((rest, NO_TIME if exc.unsent_for_time else NOT_ASKED) for rest in group_ids[at + 1:])
                break
            # kept as the words said, since statuses of one class are said alike
            unread[group_id] = ng_failure_words("ng_error", exc.status) or ""
            continue
        answered.add(group_id)
        for one in _dicts(data):
            rule_id = _text(one.get("alerting_id"))
            if rule_id:
                states[rule_id] = {"state": _state_said(one.get("isAlertActive")),
                                   "last_fired": _time_ms(one.get("lastCheck"))}
    return states, answered, unread


def _state_of(rules: list[dict[str, Any]], states: dict[str, dict[str, Any]]) -> tuple[str | None, int | None]:
    """Triggered when one rule is; not triggered only when NG said so of every rule that ever fired."""
    fired = [rule for rule in rules if _fired_at(rule) is not None]
    said = [states.get(_text(rule.get("alerting_id"))) for rule in fired]
    last = max((one for one in [*(held["last_fired"] for held in said if held), *(_fired_at(rule) for rule in fired)]
                if one is not None), default=None)
    if any(held and held["state"] == TRIGGERED for held in said):
        return TRIGGERED, last
    return (NOT_TRIGGERED if all(held and held["state"] == NOT_TRIGGERED for held in said) else None), last


def _state_groups(ng: NgClient, rows: list[dict[str, Any]], rules_of: dict[int, list[dict[str, Any]]],
                  said: list[str]) -> bool:
    """Writes NG's state beside each group; False when NG's rules say nothing of firing."""
    if not _says_when_fired(rule for row in rows for rule in rules_of[id(row)]):
        return False
    fired = [row for row in rows if not row["disabled"] and row["group_id"]
             and _newest_firing(rules_of[id(row)]) is not None]
    # past the cap the groups left unread are the ones that fired longest ago, the least likely to fire now
    newest_first = sorted(fired, key=lambda row: _newest_firing(rules_of[id(row)]) or 0, reverse=True)
    states, answered, unread = _rule_states(ng, [row["group_id"] for row in newest_first[:MAX_STATE_READS]])
    said.extend(_unread_said(((why, 1) for why in unread.values()), "alert group"))
    if len(fired) > MAX_STATE_READS:
        said.append(f"The state of the {_plural(len(fired) - MAX_STATE_READS, 'alert group')} that fired longest ago "
                    f"is left empty: one answer reads the state of at most {MAX_STATE_READS}.")
    for row in rows:
        row["state"], row["last_fired"] = _state_of(rules_of[id(row)], states)
        if row["disabled"]:
            # a switched-off group fires nothing, and NG's alert page shows it no state
            row["state"] = None
    _say_unsaid(sum(1 for row in rows if row["state"] is None and not row["disabled"] and row["group_id"] in answered),
                "alert group", said)
    return True


def _state_rules(ng: NgClient, group: dict[str, Any], rows: list[dict[str, Any]], rules: list[dict[str, Any]],
                 said: list[str]) -> bool:
    """Writes NG's state beside each rule of one group; False when NG's rules say nothing of firing."""
    if not _says_when_fired(rules):
        return False
    asked = not group["disabled"] and group["group_id"] and _newest_firing(rules) is not None
    states, answered, unread = _rule_states(ng, [group["group_id"]]) if asked else ({}, set(), {})
    for row, rule in zip(rows, rules):
        row["state"], row["last_fired"] = _state_of([rule], states)
        if group["disabled"]:
            row["state"] = None
    # the table shows rules, so why the group's read failed is counted in the rule rows it left empty
    empty = 0 if group["disabled"] else sum(1 for row in rows if row["state"] is None)
    said.extend(_unread_said([(why, empty) for why in unread.values()], "alert rule"))
    _say_unsaid(empty if group["group_id"] in answered else 0, "alert rule", said)
    return True


def _say_unsaid(count: int, noun: str, said: list[str]) -> None:
    """Rows NG answered for yet gave no yes or no of, such as a rule its state answer leaves out."""
    if count:
        said.append(f"The state of {_plural(count, noun)} is left empty: NG answered without it.")


def _state_counts(rows: list[dict[str, Any]], noun: str, *, switched_off: bool = False) -> dict[str, int]:
    """How many rows NG says are triggered, and beside it how many have no known state, so the first is a floor."""
    unknown = 0 if switched_off else sum(1 for row in rows if row["state"] is None and not row.get("disabled"))
    return {f"triggered_{noun}": sum(1 for row in rows if row["state"] == TRIGGERED), f"state_unknown_{noun}": unknown}


def _unverified_rule_coverage(source: str) -> dict[str, Any]:
    return {"status": "unknown", "eligibility": "unknown", "visibility": "caller_visible", "source": source,
            "reason": "Firing records do not determine which rules apply to every requested object."}


def _configuration_coverage(groups: list[dict[str, Any]], *, undecided: int, scope: str
                            ) -> tuple[dict[str, Any], str]:
    """Configuration is visible to this caller; membership and engine eligibility are separate evidence."""
    enabled = [group for group in groups if group.get("disabled") is False and group.get("rules_known")]
    candidates = sum(group["rules"] for group in enabled)
    unknown = undecided + sum(group.get("disabled") is not True
                              and (group.get("disabled") is None or not group.get("rules_known")) for group in groups)
    status = "configured_candidate_rules" if candidates else "unknown" if unknown else "no_visible_enabled_rules"
    boundary = ("The public configuration does not establish resolved object membership, the rule owner's access "
                "or whether quiet hours suspend evaluation; actual rule eligibility and device health remain unverified.")
    if candidates:
        number = ("at least " if unknown else "") + _plural(candidates, "rule")
        verb = "is a configured candidate" if candidates == 1 else "are configured candidates"
        said = f"Among alert groups visible to you{scope}, {number} in enabled groups {verb}. " + boundary
        if unknown:
            said += f" {_plural(unknown, 'group')} could not be fully assessed."
    elif unknown:
        said = (f"Rule coverage cannot be determined from alert groups visible to you{scope}: "
                f"{_plural(unknown, 'group')} lack the requested scope, enabled state or full rule list. " + boundary)
    else:
        said = (f"Among alert groups visible to you{scope}, no enabled rule is configured. "
                "This is limited to your visible configuration and does not determine device health.")
    said += (" Disabled groups do not evaluate their rules; other enabled groups may cover the same objects.")
    return {"status": status, "eligibility": "unknown", "visibility": "caller_visible",
            "source": "current_ng_rule_configuration", "candidate_rules": candidates,
            "candidates_complete": unknown == 0,
            "disabled_groups": sum(group.get("disabled") is True for group in groups),
            "unassessed_groups": unknown, "reason": boundary}, said


def _group_row(group: dict[str, Any]) -> dict[str, Any]:
    return {"group_id": _text(group.get("alerting_group_id")) or None, "name": _text(group.get("label")) or None,
            "alert_type": _text(group.get("alertType") or group.get("alert_type")) or None,
            "class": _text(group.get("class")) or None, "platform": _text(group.get("hw_type")) or None,
            "kind": _text(group.get("subsystem")) or None,
            "disabled": group.get("disabled") if isinstance(group.get("disabled"), bool) else None,
            "item_group_id": _text(group.get("item_group_id")) or None,
            "custom_group_id": _text(group.get("custom_group_id")) or None,
            "rules_known": (isinstance(group.get("alerts"), list)
                            and all(isinstance(rule, dict) for rule in group["alerts"])),
            "rules": len(_dicts(group.get("alerts")))}


def _rule_row(rule: dict[str, Any], group: dict[str, Any]) -> dict[str, Any]:
    metric = _text(rule.get("metric")) or None
    limit = _number(rule.get("limit"))
    above = rule.get("limitGreaterThan")
    direction = "above" if above is True else "below" if above is False else None
    name = _rule_words(metric, limit, direction)
    return {"rule_id": _text(rule.get("alerting_id")) or None, "name": name, "group": group.get("name"),
            "group_id": group.get("group_id"), "metric": metric, "level": _text(rule.get("level")) or None,
            "limit": limit, "direction": direction,
            "detection_mode": _text(rule.get("detectionMode") or rule.get("detection_mode")) or None,
            "status": rule.get("status") if isinstance(rule.get("status"), (str, int, float)) else None,
            **{key: rule.get(key) for key in ("exclude_start", "exclude_end", "ignore_start", "ignore_end", "runAt")
               if key in rule}}


def _same_words(left: str, right: str) -> bool:
    return " ".join(left.casefold().split()) == " ".join(right.casefold().split())


#: What the alert groups can be narrowed to: the class, platform and kind NG says each group is for.
GROUP_SCOPE_KEYS = ("class", "platform", "kind")


def _groups_for(groups: list[dict[str, Any]], scope: dict[str, str]
                ) -> tuple[list[dict[str, Any]], dict[str, Any], Narrowed]:
    """Filters alert groups to the asked class/platform/kind; groups NG can't judge (missing fields) are kept
    aside, not counted as failing, so an empty result is a real answer, not the whole unfiltered list."""
    kept, failed, undecided = [], [], []
    for group in groups:
        verdicts = [None if not group.get(key) else str(group[key]).lower() == value for key, value in scope.items()]
        if any(verdict is False for verdict in verdicts):
            failed.append(group)
        elif all(verdict is True for verdict in verdicts):
            kept.append(group)
        else:
            undecided.append(group)
    by = "; ".join(f"{key} is {value}" for key, value in scope.items())
    judged = {"asked": len(groups), "set_size": len(groups), "passed": len(kept),
              "not_passed": len(failed), "undecided": len(undecided),
              "beside": {"not_passed": failed, "undecided": undecided}}
    return kept, judged, Narrowed(by=by, asked=len(groups), outside=len(failed))


def _configuration_rows(value: Any) -> list[dict[str, Any]]:
    if not isinstance(value, list) or any(not isinstance(row, dict) for row in value):
        raise Refusal("ng_error", "NG did not return a complete alert configuration list; rule coverage cannot "
                                 "be determined from this response.", detail={"kind": "incomplete"})
    return value


@tool("alert_rules")
def alert_rules(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    """Alert configuration (groups, or one group's rules), with NG's own state of each when NG says they fired."""
    raw_groups = _configuration_rows(_payload(_get(ng, GROUPS_PATH, None)))
    groups = [_group_row(one) for one in raw_groups]
    rules_of = {id(row): _dicts(one.get("alerts")) for row, one in zip(groups, raw_groups)}
    asked = _text(args.get("group"))
    notes: list[str] = []
    said: list[str] = []
    scope = {key: _text(args.get(key)).lower() for key in GROUP_SCOPE_KEYS if _text(args.get(key))}
    narrowed: Narrowed | None = None
    if not asked:
        rows = groups
        judged: dict[str, Any] = {}
        if scope:
            rows, judged, narrowed = _groups_for(groups, scope)
        empty = empty_meaning("alert_rules/groups") if not rows else None
        if scope and not rows:
            by = narrowed.by if narrowed else ""
            statement = (f"Whether alert groups visible to you are for {by} cannot be determined: "
                         f"NG left scope fields unknown for {judged['undecided']} groups."
                         if judged.get("undecided") else f"No alert group visible to you is for {by}.")
            empty = EmptyMeaning(statement=statement,
                                 does_not_mean=["no alert groups exist", "nothing is watched"])
        stated = _state_groups(ng, rows, rules_of, said)
        extras = {"groups": len(rows), "rules": sum(row["rules"] for row in rows)}
        summary = {"groups": len(rows), "rules": extras["rules"],
                   "disabled_groups": sum(1 for row in rows if row["disabled"] is True),
                   **rows_are("group", "alert groups, each with how many rules it holds"
                                       + (", NG's state of it now and when it last fired" if stated else ""))}
        if stated:
            counts = _state_counts(rows, "groups")
            extras.update(counts)
            summary.update(counts)
        if scope:
            summary["judged"] = {key: value for key, value in judged.items() if key != "beside"}
            summary["filters_applied"] = [{"axis": None, "key": key, "op": "eq", "value": value, "unit": None,
                                           "source": "user"} for key, value in scope.items()]
        summary["rule_coverage"], coverage_said = _configuration_coverage(
            rows, undecided=judged.get("undecided", 0), scope=f" for {narrowed.by}" if narrowed else "")
        said.append(coverage_said)
        columns = [Column(key="name", label="Alert group", kind="text"),
                   Column(key="platform", label="Platform", kind="text"),
                   Column(key="kind", label="Kind", kind="text"), Column(key="rules", label="Rules", kind="number"),
                   Column(key="disabled", label="Disabled", kind="text")] + (_state_columns() if stated else [])
        data: dict[str, Any] = {"rows": rows, **(judged.get("beside") or {})}
    else:
        matches = [one for one in groups if one["group_id"] == asked
                   or (one["name"] and _same_words(one["name"], asked))]
        if not matches:
            raise Refusal("unknown_item", f"No alert group {asked!r} is visible to you.",
                          detail={"groups": [one["name"] for one in groups][:100]},
                          next_step="detail.groups are the ones that are.")
        if len(matches) > 1:
            raise Refusal("ambiguous_subject", f"{len(matches)} alert groups are named {asked!r}.",
                          next_step="Send the group_id of one of them (detail.groups), or ask which one is meant.",
                          detail={"groups": [{"group_id": one["group_id"], "name": one["name"],
                                              "platform": one["platform"], "kind": one["kind"]}
                                             for one in matches]})
        group = matches[0]
        raw = _configuration_rows(_payload(_get(ng, f"{RULES_PATH}/{quote(group['group_id'] or asked, safe='')}", None)))
        rows = [_rule_row(one, group) for one in raw]
        stated = _state_rules(ng, group, rows, raw, said)
        empty = empty_meaning("alert_rules") if not rows else None
        extras = {"groups": 1, "rules": len(rows)}
        summary = {"group": group["name"], "platform": group["platform"], "kind": group["kind"],
                   "disabled": group["disabled"], "rules": len(rows), "levels": _counts(row["level"] for row in rows),
                   **rows_are("rule", f"alert rules of the alert group {group['name'] or asked}")}
        if stated:
            counts = _state_counts(rows, "rules", switched_off=group["disabled"])
            extras.update(counts)
            summary.update(counts)
        summary["rule_coverage"], coverage_said = _configuration_coverage(
            [{**group, "rules_known": True, "rules": len(rows)}], undecided=0,
            scope=f" in {group['name'] or asked}")
        said.append(coverage_said)
        columns = [Column(key="name", label="Rule", kind="text"),
                   Column(key="level", label="Level", kind="status", palette="alerts"),
                   Column(key="metric", label="Metric", kind="text"), Column(key="limit", label="Limit", kind="number"),
                   Column(key="direction", label="Fires", kind="text")] + (_state_columns() if stated else [])
        data = {"rows": rows, "group": group}
    notes.insert(0, STATE_SAID if stated else RULES_SAID)
    if said:
        summary[SET_NOTE] = " ".join(said)
    ref = _store_result(tctx, store, tool_name="alert_rules", args=args, subject=Subject(), columns=columns,
                        data=data, summary=summary, window=None, empty=empty, coverage=None, missing=[],
                        complete=True, row_count=len(rows), narrowed=narrowed)
    answer = ToolAnswer(tool="alert_rules", refs_out=RefsOut(result_ref=ref), summary=summary, empty=empty,
                        extras=extras, notes=notes, narrowed=narrowed)
    return paged(answer, [_page_row(row) for row in rows], page_size=DEFAULT_PAGE_SIZE,
                 order="in the order NG listed them")


#: The groups of NG's states health takes besides NG's own words, and what each keeps.
HEALTH_GROUPS = {"trouble": "a health warning or error, or a connection or data error",
                 "not_ok": "health warning, error or unknown, or a connection or data error",
                 "down": "a connection or data error"}
#: The kinds of state one row of NG's status page carries; error is health alone, the groups take the others too.
STATE_KINDS = ("health", "connection", "data")
#: What each group keeps, by kind of state.
_GROUP_STATES = {"trouble": {"health": PROBLEM_HEALTH, "connection": PROBLEM_HEALTH, "data": PROBLEM_HEALTH},
                 "not_ok": {"health": ("error", "warning", "unknown"), "connection": PROBLEM_HEALTH,
                            "data": PROBLEM_HEALTH},
                 "down": {"connection": ("error",), "data": ("error",)}}
#: The conditions a health state of unknown cannot rule out: an unknown device may be in them.
_UNKNOWN_UNDECIDES = ("error", "warning", "trouble")
#: NG's LAST_DATA_UPDATE_LIMIT: its page shows a row older than this as unknown unless it says error.
STATUS_AGE_LIMIT_MS = int(HOUR_MS * 1.1)
NO_CURRENT_DATA = "No current data"
#: How many devices a verdict names with their state, and how many parts after each device.
VERDICT_NAMED = 20
PARTS_NAMED = 5
#: What a no-state device of a held set is said by.
NO_STATE_SAID = "NG's Health status page shows no row for it"
#: What the model is told of a read of a set: its answer is the verdict, one count draft over it.
VERDICT_NOTE = ("summary.verdict is this read's answer: one count draft over {ref} says it first, with each device of "
                "it, its parts, what NG watches and what it leaves out, and one table.")


def _health_severity(raw: Any) -> tuple[str | None, str | None]:
    """critical is NG's name for error, so the asked word is kept to say that beside the answer."""
    word = _text(raw).lower().replace("-", "_").replace(" ", "_")
    if not word:
        return None, None
    if word in HEALTH_NAMES:
        return HEALTH_NAMES[word], word
    if word not in HEALTH_STATES and word not in HEALTH_GROUPS:
        raise Refusal("unknown_scope_value", f"severity {raw!r} is not one NG's health status knows; it knows: "
                                             f"{', '.join(HEALTH_STATES)} (critical is error), and the groups "
                                             f"{', '.join(HEALTH_GROUPS)}.",
                      detail={"severities": list(HEALTH_STATES), "groups": dict(HEALTH_GROUPS),
                              "named": dict(HEALTH_NAMES)})
    return word, None


def _condition_text(condition: str) -> str:
    if condition in HEALTH_GROUPS:
        return f"with {HEALTH_GROUPS[condition]}"
    return f"with health status {condition}"


def _hit_types(condition: str, health: str | None, columns: dict[str, str | None], ignored: bool) -> list[str]:
    """The groups count a connection or data error too; a state, error among them, is health alone."""
    if ignored:
        return ["health"] if condition == "ignored" else []
    own = {"health": health, **columns}
    if condition in _GROUP_STATES:
        return [kind for kind in STATE_KINDS if own.get(kind) in _GROUP_STATES[condition].get(kind, ())]
    return ["health"] if health == condition else []


def _masked(health: str | None, columns: dict[str, str | None]) -> bool:
    # NG shows the health of a device it lost the connection to as unknown
    return health in (None, "unknown") and columns.get("connection") == "error"


def _health_judged(condition: str, rows: list[dict[str, Any]], missing: int, no_state: int = 0) -> Judged:
    """An unknown health leaves open only the conditions it could hide; a masked one is unknown too (a group takes it
    by its connection, as a hit)."""
    judged: Judged = {"passed": 0, "not_passed": 0, "undecided": missing, "ignored": 0}
    masked = 0
    for row in rows:
        if row["masked"]:
            masked += 1
        if row["hit"]:
            judged["passed"] += 1
        elif row["ignored"] or (row["state"] == "test" and condition != "test"):
            judged["ignored"] += 1
        elif row["state"] in (None, "unknown") and condition in _UNKNOWN_UNDECIDES:
            judged["undecided"] += 1
        else:
            judged["not_passed"] += 1
    if masked:
        judged["masked"] = masked
    if no_state:
        judged["no_state"] = no_state
    judged["set_size"] = len(rows) + missing + no_state
    return judged


def _left_out_said(states: list[str | None]) -> str | None:
    """One sentence on the devices NG leaves out of watching (ignored) or keeps in test: neither ok nor an error."""
    ignored, test = states.count("ignored"), states.count("test")
    if not ignored and not test:
        return None
    parts = []
    if ignored:
        parts.append(f"{_plural(ignored, 'device')} {'is' if ignored == 1 else 'are'} ignored (NG leaves "
                     f"{'it' if ignored == 1 else 'them'} out of watching)")
    if test:
        said = f"{test} {'is' if test == 1 else 'are'} in test" if ignored else \
            f"{_plural(test, 'device')} {'is' if test == 1 else 'are'} in test"
        parts.append(said)
    one = ignored + test == 1
    return f"{' and '.join(parts)}; {'it counts' if one else 'they count'} neither as ok nor as an error."


def _health_rank(state: str | None) -> int:
    return _HEALTH_RANK.get(state, len(_HEALTH_RANK)) if state else len(_HEALTH_RANK) + 1


def _problem_beside(health: str | None, columns: dict[str, str | None], asked: str | None, *,
                    named: bool) -> dict[str, Any] | None:
    """NG shows a device red or orange for its connection or data even when its health says otherwise."""
    if asked and asked not in HEALTH_GROUPS and health != asked:
        by = [name for name, value in columns.items() if value == asked] if asked in PROBLEM_HEALTH else []
        # a named device's worst problem is said whatever was asked; a set's verdict says it for a set
        if by or not named:
            return {"state": asked, "by": by} if by else None
    worst = min((value for value in columns.values() if value in PROBLEM_HEALTH), key=_health_rank, default=None)
    if worst is None or _health_rank(worst) >= _health_rank(health):
        return None
    return {"state": worst, "by": [name for name, value in columns.items() if value == worst]}


def _beside_said(beside: list[dict[str, Any]]) -> str | None:
    """Each device NG shows in error or warning by its connection or data, with its own health state beside."""
    said = []
    for state in PROBLEM_HEALTH:
        held = [one for one in beside if one["state"] == state]
        if len(held) == 1:
            one = held[0]
            health = f"its own health state is {one['health']}" if one["health"] else NO_HEALTH_SAYS
            said.append(f"NG shows {one['name']} in {state} for its {' and '.join(one['by'])}; {health}.")
        elif held:
            named = _listed(f"{one['name']} ({' and '.join(one['by'])}; "
                            f"{'health ' + one['health'] if one['health'] else 'no health state'})" for one in held)
            said.append(f"NG shows {len(held)} devices in {state} for their connection or data, not their health: "
                        f"{named}.")
    return " ".join(said) or None


def _health_filters(target: _Target) -> list[dict[str, Any]]:
    """NG's health door takes no class, so any set is one read of the whole page, kept to it here."""
    if target.how != "objects":
        return [{}]
    ids = target.ids()
    if not ids:
        return []
    if target.single_id is not None:
        return [{"item_id": target.single_id}]
    platforms = _unique(platform for platform, _kind in target.grains)
    return [{"hw_type": platforms[0]}] if len(platforms) == 1 else [{}]


def _devices_listing(selection: Selection) -> dict[str, Any] | None:
    """An empty answer is every device; None keeps a set made any other way to its members."""
    recipe = selection.recipe
    if recipe.tool != "devices" or selection.origin.operation != "tool" or not selection.complete:
        return None
    args = recipe.args if isinstance(recipe.args, dict) else {}
    return {key: args[key] for key in ("class", "platform") if isinstance(args.get(key), str) and args[key].strip()}


def _health_target(tctx: ToolCtx, store: RefStore, ng: NgClient, subject: dict[str, Any] | None) -> _Target:
    """NG's device listing and its status page are different sets, so a held listing reads as the estate or its area."""
    target = _target(tctx, store, ng, subject, tool_name="health")
    listed = _devices_listing(target.selection) if target.how == "selection" and target.selection else None
    if listed is None:
        return target
    held = target.selection.ref if target.selection is not None else "the set"
    said = (f"{held} is NG's device listing; health reads NG's Health status page once for every device it shows "
            "and answers over that page.")
    if listed:
        area = _area_target(tctx, store, ng, {"scope": listed}, tool_name="health")
        area.notes.insert(0, said)
        area.listing = target.selection
        return area
    return _Target(how="estate", subject=None, known=_held_refs(tctx, store), notes=[said], listing=target.selection)


def _health_devices(data: Any) -> list[dict[str, Any]]:
    """The rows of NG's status page, one per device."""
    return _dicts(_payload(data))


def _status_word(value: Any) -> str | None:
    # NG writes "undefined" where it keeps no state of that kind
    word = _text(value).lower()
    return word if word and word != "undefined" else None


def _one_line(value: Any) -> str:
    """NG's text as one line: NG joins the notes of several parts of a device with line breaks."""
    if not isinstance(value, str):
        return ""
    return "; ".join(" ".join(line.split()) for line in value.splitlines() if line.strip())


def _health_reason(device: dict[str, Any], state: str | None, ignored: bool) -> tuple[str | None, str | None,
                                                                                        str | None]:
    """NG's own reason for a health state (ignore_reason for ignored devices, else note); says explicitly when NG
    gave none rather than implying the reason is known."""
    if ignored:
        why = _one_line(device.get("ignore_reason"))
        if why:
            return why, "NG's reason for ignoring it", why
    note = _one_line(device.get("note"))
    if state is None:
        return note or None, "NG's reason on its status page" if note else None, (
            f"{NO_HEALTH_SAYS}; {note}" if note else NO_HEALTH_SAYS)
    if note:
        return note, "NG's reason on its status page", note
    if ignored:
        return None, None, NO_IGNORE_REASON_SAYS
    if state == "ok":
        return None, None, None
    return None, None, NO_REASON_SAYS


def collecting_platforms(ng: NgClient) -> set[str] | None:
    """The platforms NG's status page shows collecting data now (a device whose data state is ok); None when NG
    does not answer, so nothing is taken as collecting."""
    try:
        devices = _health_devices(_get(ng, HEALTH_PATH, None))
    except Refusal:
        return None
    return {_text(one.get("hw_type")) for one in devices
            if _status_word(one.get("data_status")) == "ok" and _text(one.get("hw_type"))}


def own_health(ng: NgClient, item_id: str) -> dict[str, Any] | None:
    """NG's status-page row of exactly this object: its health state, NG's reason and when; None when NG keeps none
    for it (a row of another object never stands in) or does not answer."""
    try:
        devices = _health_devices(_get(ng, HEALTH_PATH, {"item_id": item_id}, ids=[item_id]))
    except Refusal:
        return None
    for device in devices:
        if _text(device.get("item_id")) != item_id:
            continue
        ignored = device.get("ignored") is True
        state = "ignored" if ignored else _status_word(device.get("status"))
        if state is None:
            return None
        reason, _said_by, _detail = _health_reason(device, state, ignored)
        return {"state": state, "reason": reason, "as_of": _time_ms(device.get("updatedAt"))}
    return None


def _worst_first(row: dict[str, Any]) -> tuple[bool, int, bool, int]:
    columns = {"connection": row.get("connection_state"), "data": row.get("data_state")}
    trouble = bool(_hit_types("trouble", row["state"], columns, row.get("ignored") is True))
    return not trouble, _health_rank(row["state"]), row["as_of"] is None, -(row["as_of"] or 0)


#: The objects whose parts are read for their health: the named ones, or the worst rows of a wider read.
MAX_DRILLED = 5
#: The parts not ok one row keeps (worst first); the rest are counted.
MAX_PARTS = 50
OWN_ROW = "NG's health row of the object itself"
#: What a read of an object's parts gives when NG failed to answer it.
PARTS_UNREAD = "parts unread"


def _health_row_of(value: Any) -> tuple[str | None, str | None, int | None] | None:
    """NG's own health row of one item, as its relations give it: (state, note, time); None without one."""
    if not isinstance(value, dict):
        return None
    return _status_word(value.get("status")), _one_line(value.get("note")) or None, _time_ms(value.get("updated_at"))


def _aged(state: str | None, as_of: int | None, now: int) -> bool:
    """NG's status page shows a row that is not error and older than its limit as unknown."""
    return state not in (None, "error", "unknown") and as_of is not None and now - as_of > STATUS_AGE_LIMIT_MS


def _children_health(ng: NgClient, item_id: str, now: int) -> tuple[list[dict[str, Any]], Any] | None:
    """NG's relations give raw rows, so they are aged here as NG's page ages them."""
    try:
        data = _get(ng, f"{RELATIONS_PATH}/{quote(item_id, safe='')}", {"direction": "children"}, ids=[item_id])
    except Refusal as exc:
        # a 404 or NG's no items found means no row; any other failure leaves the parts unread
        status = exc.detail.get("status") if isinstance(exc.detail, dict) else None
        return None if status == 404 or exc.code == "unknown_item" else ([], PARTS_UNREAD)
    data = _payload(data)
    if not isinstance(data, dict):
        return None
    parts = []
    for row in _dicts(data.get("items")):
        held = _health_row_of(row.get("health"))
        if held is None or held[0] is None:
            continue
        state, note, as_of = held
        aged = _aged(state, as_of, now)
        if aged:
            state, note = "unknown", NO_CURRENT_DATA
        if state == "ok":
            continue
        parts.append({"name": _text(row.get("label")) or None, "platform": _text(row.get("hw_type")) or None,
                      "kind": _text(row.get("subsystem")) or None, "state": state, "note": note, "as_of": as_of,
                      **({"stored_state": held[0]} if aged else {})})
    parts.sort(key=lambda one: (_HEALTH_RANK.get(one["state"], len(_HEALTH_RANK)), one["name"] or ""))
    return parts, data.get("item") if isinstance(data.get("item"), dict) else {}


def _parts_of(ng: NgClient, target: _Target, rows: list[dict[str, Any]], missing: list[str],
              asked: set[str] | None, now: int) -> tuple[list[dict[str, Any]], list[str]]:
    """An object with no page row is said by its own row, read for a few objects only."""
    drilled = [row for row in rows if row["item_id"] and (asked is not None or (
        row["state"] not in (None, "ok") and not row["ignored"]))]
    made: list[dict[str, Any]] = []
    unread: list[str] = []
    for row in drilled[:MAX_DRILLED]:
        found = _children_health(ng, row["item_id"], now)
        if found is not None and found[1] is PARTS_UNREAD:
            row["parts_unread"] = True
        elif found is not None and found[0]:
            row["parts"], row["parts_not_ok"] = found[0][:MAX_PARTS], len(found[0])
    for item_id in missing[:MAX_DRILLED]:
        found = _children_health(ng, item_id, now)
        if found is not None and found[1] is PARTS_UNREAD:
            unread.append(item_id)
            continue
        item = found[1] if found is not None else {}
        own = _health_row_of(item.get("health"))
        if own is None or own[0] is None:
            continue
        state, note = own[0], own[1]
        if _aged(state, own[2], now):
            state, note = "unknown", NO_CURRENT_DATA
        held = target.known.get(item_id)
        made.append({"item_id": item_id, "object_ref": target.ref_of(item_id),
                     "name": held.name if held is not None else _text(item.get("label")) or None,
                     "platform": held.platform if held is not None else _text(item.get("hw_type")) or None,
                     "kind": held.kind if held is not None else _text(item.get("subsystem")) or None,
                     "state": state, "connection_state": None,
                     "data_state": None, "ignored": False, "as_of": own[2], "reason": note,
                     "reason_from": OWN_ROW if note else None, "detail": note or NO_REASON_SAYS
                     if state != "ok" else None, **({"parts": found[0][:MAX_PARTS], "parts_not_ok": len(found[0])}
                                                    if found and found[0] else {})})
    return made, unread


def _class_of_row(device: dict[str, Any], meta: NgMetadata | None, platform: str | None) -> str | None:
    own = _text(device.get("class"))
    if own or meta is None or not platform:
        return own or None
    key = meta.class_of(platform)
    return meta.class_label(key) or key


def _in_scope(scope: CheckedScope, platform: str | None, kind: str | None) -> bool | None:
    """NG keeps health per device, so another kind of the scope's platforms is said apart, not dropped."""
    if scope.platforms and platform not in scope.platforms:
        return False
    if not scope.platforms and scope.class_ and scope.meta.class_of(str(platform or "")) != scope.class_:
        return False
    return True if kind == scope.kind else None


def _by_class(entries: list[dict[str, Any]]) -> dict[str, dict[str, int]]:
    """Connection and data errors are counted apart so no row is counted twice in the health states."""
    out: dict[str, dict[str, int]] = {}
    for one in entries:
        held = out.setdefault(one.get("class") or "(no class)", {"objects": 0})
        held["objects"] += 1
        state = one["state"] or "(none)"
        held[state] = held.get(state, 0) + 1
        for kind in ("connection", "data"):
            if not one["ignored"] and one[kind] == "error":
                held[f"{kind}_error"] = held.get(f"{kind}_error", 0) + 1
    return out


def named_as_said(named_as: str, severity: str) -> str:
    return f"{named_as.capitalize()} health is NG's health state {severity}."


def _page_entry(row: dict[str, Any], hit: bool) -> dict[str, Any]:
    """Kept with the read so two reads that overlap count each row once."""
    return {"key": row["item_id"] or f"{row['platform']}:{row['name']}", "name": row["name"],
            "class": row.get("class"), "state": row["state"], "ignored": row["ignored"],
            "connection": row["connection_state"], "data": row["data_state"], "hit": hit, "masked": row["masked"],
            "reason": row["reason"] if row["ignored"] else None, "word": row.get("status_word"),
            "shown_unknown": row["ignored"] and row.get("status_word") == "unknown"}


#: The states NG's own status counters show, the bell being its error count.
PAGE_COUNTED = ("error", "warning", "unknown", "ok", "ignored")


def verdict_counts(entries: list[dict[str, Any]]) -> dict[str, Any]:
    """The composer recounts reads that overlap with it, so each row is counted once."""
    ignored = [one for one in entries if one["ignored"]]
    reasons: dict[str, int] = {}
    for one in ignored:
        reasons[one["reason"] or ""] = reasons.get(one["reason"] or "", 0) + 1
    rest = [one for one in entries if not one["hit"] and not one["ignored"] and one["state"] != "test"]
    unknown = [one for one in rest if one["state"] in (None, "unknown")]
    # NG's own counters file a device under every state its health, connection or data shows
    counted = {state: sum(1 for one in entries if state in (one["word"], one["connection"], one["data"]))
               for state in PAGE_COUNTED} if all("word" in one for one in entries) else None
    return {**({"page_counts": counted} if counted is not None else {}), "base": len(entries),
            "page_rows": len(entries),
            "watched": sum(1 for one in entries if not one["ignored"] and one["state"] != "test"),
            "hit_count": sum(1 for one in entries if one["hit"]), "unknown_count": len(unknown),
            "watched_others_count": len(rest) - len(unknown), "ignored": len(ignored),
            "ignored_reasons": [{"reason": reason or None, "count": count}
                                for reason, count in sorted(reasons.items(), key=lambda one: -one[1])][:3],
            "ignored_shown_unknown": sum(1 for one in ignored if one["shown_unknown"]),
            "test": sum(1 for one in entries if one["state"] == "test" and not one["ignored"]),
            "by_class": _by_class(entries)}


def _attention_of(row: dict[str, Any], types: list[str], fact: dict[str, Any] | None) -> dict[str, Any]:
    out = {"item_id": row["item_id"], "object_ref": row.get("object_ref"), "name": row["name"],
           "class": row.get("class"), "platform": row["platform"], "types": list(types), "health": row["state"],
           "connection": row["connection_state"], "data": row["data_state"], "masked": row["masked"],
           "reason": row["reason"], "as_of": row["as_of"]}
    if fact is not None:
        out["since"] = fact.get("since")
        out["since_at_least"] = bool(fact.get("since_at_least"))
        out["problem"] = fact.get("situation")
    if row.get("parts"):
        out["parts"] = [{key: one.get(key) for key in ("name", "kind", "state", "note", "as_of", "stored_state")
                         if one.get(key) is not None} for one in row["parts"][:PARTS_NAMED]]
        out["parts_not_ok"] = row.get("parts_not_ok", len(row["parts"]))
    if row.get("parts_unread"):
        out["parts_unread"] = True
    return out


def _fact_of(facts: list[dict[str, Any]], row: dict[str, Any]) -> dict[str, Any] | None:
    """NG's data status names connections and devices, not item ids, so a device is matched by NG's names."""
    names = {one.casefold() for one in (row.get("name"), row.get("parent")) if isinstance(one, str) and one}
    for fact in facts:
        if fact.get("situation") not in ("connection_lost", "data_failing"):
            continue
        held = {_text(one).casefold() for one in [fact.get("connection"), *(fact.get("devices") or [])] if one}
        if names & held:
            return fact
    return None


#: How many of the platforms NG's status page has no row of a no-state line names.
NO_STATE_PLATFORMS = 5
#: The most ids of held objects with no row a verdict keeps, to say their absences in it.
NO_STATE_IDS = 1_000


def _no_state(held: Selection | None, members: list[str], page: list[dict[str, Any]], shown: set[str],
              meta: NgMetadata | None, *, whole: bool = True) -> dict[str, Any] | None:
    """A device NG's page has no row for has no state there, which is never ok and never unchecked."""
    missing = [one for one in members if one not in {row["item_id"] for row in page}]
    if not missing:
        return None
    absent: dict[str, int] = {}
    # the held set's counts by platform only split its members when every member is in them
    if held is not None and held.grains and whole:
        matched: dict[tuple[str, str], int] = {}
        member_set = set(members)
        for row in page:
            if row["item_id"] in member_set:
                key = (str(row["platform"]), str(row["kind"]))
                matched[key] = matched.get(key, 0) + 1
        for grain in held.grains:
            left = grain.count - matched.get((grain.platform, grain.kind), 0)
            if left > 0 and grain.platform not in shown:
                absent[grain.platform] = absent.get(grain.platform, 0) + left
    platforms = [{"platform": platform, "label": (meta.platform_label(platform) if meta is not None else None),
                  "count": count} for platform, count in sorted(absent.items(), key=lambda one: -one[1])]
    of_absent = min(sum(absent.values()), len(missing))
    return {"count": len(missing), "said": NO_STATE_SAID, "item_ids": missing[:NO_STATE_IDS],
            "absent_platforms": platforms[:NO_STATE_PLATFORMS], "of_absent_platforms": of_absent,
            "others": len(missing) - of_absent}


def _unassessed_scopes(target: _Target, page: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """A checked scope with no status-page rows is not an inventory absence or a health verdict.

    Metadata supplies names and the scope's platforms, never a substitute health state. No additional objects
    are read: their own health remains a separate, bounded read through an explicitly listed selection.
    """
    checked = target.scope
    area = target.area
    if checked is None and area is None:
        return []
    meta = checked.meta if checked is not None else area.meta
    kind = checked.kind if checked is not None else None
    platforms = (checked.platforms or checked.covered) if checked is not None else area.platforms
    scopes = [{"platform": platform, **({"kind": kind} if kind else {})} for platform in platforms]
    if not scopes:
        class_ = checked.class_ if checked is not None else area.class_
        scopes = [{**({"class": class_} if class_ else {}), **({"kind": kind} if kind else {})}]
    out = []
    for scope in scopes:
        if any(all(row.get(key) == value for key, value in scope.items() if key != "class") for row in page):
            continue
        platform = scope.get("platform")
        platform_label = meta.platform_label(platform) or (key_words(platform) if platform else None)
        if kind:
            label = join_platform_kind(platform_label,
                                       _kind_label_of(meta, platform, kind) or key_words(kind))
        else:
            label = platform_label or meta.class_label(scope.get("class"))
        if kind and not platform and scope.get("class"):
            label = f"{meta.class_label(scope['class']) or key_words(scope['class'])} {label}"
        out.append({"scope": scope, "label": label or key_words(platform or scope.get("class"))})
    return out


def _verdict(condition: str | None, rows: list[dict[str, Any]], facts: list[dict[str, Any]],
             no_state: dict[str, Any] | None,
             unread: list[str]) -> tuple[dict[str, Any], set[int], list[dict[str, Any]]]:
    """With no condition asked the verdict is for trouble, so an overview still says what is wrong."""
    asked = condition or "trouble"
    said_facts: set[int] = set()
    hits, others, unknown, entries = [], [], [], []
    for row in rows:
        types = row["types"] if condition else _hit_types("trouble", row["state"],
                                                          {"connection": row["connection_state"],
                                                           "data": row["data_state"]}, row["ignored"])
        entries.append(_page_entry(row, bool(types)))
        if types:
            # NG's open problem of the connection is said with the device only when the verdict names it by that
            fact = _fact_of(facts, row) if {"connection", "data"} & set(types) else None
            if fact is not None:
                said_facts.add(id(fact))
            hits.append(_attention_of(row, types, fact))
        elif row["ignored"] or row["state"] == "test":
            continue
        elif row["state"] in (None, "unknown"):
            unknown.append({"item_id": row["item_id"], "name": row["name"], "health": row["state"],
                            "reason": row["reason"], "as_of": row["as_of"]})
        else:
            others.append({"item_id": row["item_id"], "name": row["name"], "health": row["state"],
                           "types": [kind for kind in STATE_KINDS if (row["state"] if kind == "health"
                                                                      else row[f"{kind}_state"]) == "error"]})
    verdict: dict[str, Any] = {"condition": asked, "asked": condition, **verdict_counts(entries),
                               "hits": hits[:VERDICT_NAMED], "unknown": unknown[:PARTS_NAMED],
                               "watched_others": others[:PARTS_NAMED]}
    if no_state:
        verdict["no_state"] = no_state
    if unread:
        verdict["unread"], verdict["unread_ids"] = len(unread), unread[:NO_STATE_IDS]
    return verdict, said_facts, entries


@tool("health")
def health(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    """A state is only ever the row NG gave for that exact object."""
    severity, named_as = _health_severity(args.get("severity"))
    if args.get("view") == "all_states" and severity is not None:
        raise Refusal("malformed_request", "All health states cannot be combined with a severity filter.")
    target = _health_target(tctx, store, ng, args.get("subject"))
    raw: list[dict[str, Any]] = []
    for params in _health_filters(target):
        raw += _health_devices(_get(ng, HEALTH_PATH, params, ids=target.ids() if target.how == "objects" else ()))

    now = tctx.now_ms()
    rows: list[dict[str, Any]] = []
    seen: set[str] = set()
    asked = set(target.ids()) if target.named else None
    named = target.how == "objects"
    page: list[dict[str, Any]] = []
    meta: NgMetadata | None = None
    other_kinds: list[str] = []
    other_states: list[str] = []
    beside_health: list[dict[str, Any]] = []
    for device in raw:
        item_id = _text(device.get("item_id"))
        key = item_id or f"{device.get('hw_type')}:{device.get('label')}"
        if key in seen:
            continue
        seen.add(key)
        # only the object's own row: a sibling or a same-named device is not the object
        if asked is not None and item_id not in asked:
            continue
        kind = _text(device.get("subsystem")) or None
        platform = _text(device.get("hw_type")) or None
        inside = _in_scope(target.scope, platform, kind) if target.scope is not None else True
        if inside is None:
            other_kinds.append(kind or "(none)")
        if not inside:
            continue
        if target.area is not None and not target.area.holds(platform):
            continue
        ignored = device.get("ignored") is True
        status_word = _status_word(device.get("status"))
        # NG files an ignored device under IGNORED, whatever status its row still carries
        state_word = "ignored" if ignored else status_word
        columns = {"connection": _status_word(device.get("connection_status")),
                   "data": _status_word(device.get("data_status"))}
        types = _hit_types(severity, state_word, columns, ignored) if severity else []
        # a set's overview and groups name a connection or data error themselves; a state read says it beside
        problem = None if state_word in LEFT_OUT_HEALTH or (not named and severity in (None, *HEALTH_GROUPS)) \
            else _problem_beside(state_word, columns, severity, named=named)
        if problem is not None:
            beside_health.append({"name": _text(device.get("label")) or item_id, "platform": platform, "kind": kind,
                                  "health": state_word, **problem})
        reason, reason_from, detail = _health_reason(device, state_word, ignored)
        row = {"item_id": item_id or None, "object_ref": target.ref_of(item_id),
               "name": _text(device.get("label")) or None, "platform": platform, "kind": kind,
               "state": state_word, "connection_state": columns["connection"], "data_state": columns["data"],
               "ignored": ignored, "as_of": _time_ms(device.get("updatedAt")), "reason": reason,
               "reason_from": reason_from, "detail": detail}
        if meta is None and not _text(device.get("class")) and not named:
            meta = labels_source(tctx, ng)
        page.append({**row, "class": _class_of_row(device, meta, platform), "parent": _text(device.get("parent")),
                     "status_word": status_word, "types": types, "hit": bool(types),
                     "masked": not ignored and _masked(state_word, columns)})
        if severity and not types:
            other_states.append(item_id)
            continue
        if severity and types != ["health"]:
            row["shown_by"] = ", ".join(types)
        rows.append(row)
    rows.sort(key=_worst_first)
    answered = {row["item_id"] for row in rows} | set(other_states)
    without_row = [one for one in target.ids() if one not in answered]
    # NG's page keeps device rows only, so a held set's members without one are read by their own row
    of_held_set = target.how == "selection"
    own_rows, failed = _parts_of(ng, target, rows, without_row if of_held_set or not severity else [], asked, now)
    unread = failed + without_row[MAX_DRILLED:] if of_held_set else []
    if own_rows and meta is None and not named:
        meta = labels_source(tctx, ng)
    for own in own_rows:
        types = _hit_types(severity, own["state"], {"connection": None, "data": None}, False) if severity else []
        page.append({**own, "class": _class_of_row({}, meta, own["platform"]), "parent": None,
                     "status_word": own["state"], "types": types, "hit": bool(types), "masked": False})
        if severity and not types:
            other_states.append(own["item_id"])
    own_rows = [own for own in own_rows if not severity or own["item_id"] not in other_states]
    if own_rows:
        rows = sorted(rows + own_rows, key=_worst_first)
    created, ref_notes = _name_objects(tctx, store, ng, target, rows)
    held_refs = {row["item_id"]: row.get("object_ref") for row in rows if row.get("item_id")}
    for one in page:
        one["object_ref"] = held_refs.get(one["item_id"]) or one["object_ref"]
        drilled = next((row for row in rows if row.get("item_id") == one["item_id"]
                        and (row.get("parts") or row.get("parts_unread"))), None)
        if drilled is not None and drilled.get("parts"):
            one["parts"], one["parts_not_ok"] = drilled["parts"], drilled["parts_not_ok"]
        elif drilled is not None:
            one["parts_unread"] = True

    # an asked object read in another state than the one asked has a row; it is not missing
    answered = {row["item_id"] for row in rows} | set(other_states)
    missing = [one for one in target.ids() if one not in answered] if named else unread
    held_set = target.selection if of_held_set else target.listing
    unread_set = set(unread)
    members = [one for one in _unique(held_set.item_ids) if one not in unread_set] if held_set is not None else []
    if members and meta is None:
        meta = labels_source(tctx, ng)
    shown_platforms = {_text(device.get("hw_type")) for device in raw}
    no_state = None if named else _no_state(held_set, members, page, shown_platforms, meta, whole=not unread)
    if no_state is not None:
        no_state["objects"] = [{"item_id": item_id, "name": target.known[item_id].name,
                                "kind": target.known[item_id].kind}
                               for item_id in no_state["item_ids"] if item_id in target.known][:VERDICT_NAMED]
    no_row = int(no_state["count"]) if no_state else 0
    notes = list(target.notes) + ref_notes
    if missing and named and (rows or other_states):
        notes.append(f"No health row came back for {_listed(target.refs_text(missing))}; their health cannot be "
                     "determined from this answer.")
    if unread:
        notes.append(f"{_plural(len(unread), 'member')} of {held_set.ref if held_set is not None else 'the set'} "
                     f"{'has' if len(unread) == 1 else 'have'} no row on NG's Health status page and "
                     f"{'was' if len(unread) == 1 else 'were'} not read by own health row, which is read for "
                     f"{MAX_DRILLED} at most; their health is not known from this answer.")
    if no_row:
        notes.append(f"NG's Health status page shows no row for {_plural(no_row, 'member')} of "
                     f"{held_set.ref if held_set is not None else 'the set'}: NG keeps no health state for "
                     f"{'it' if no_row == 1 else 'them'} there; that is no state, never ok and never unchecked.")
    if severity and other_states and named:
        notes.append(f"{_listed(target.refs_text(_unique(other_states)))} "
                     f"{'is' if len(other_states) == 1 else 'are'} in another health state, not "
                     f"{_condition_text(severity)}; only that is listed.")
    if not rows and other_kinds:
        notes.append(f"NG's health rows for this scope carry the kinds {_listed(_unique(other_kinds))}, not "
                     f"{target.scope.kind if target.scope else ''}; health is kept per device.")
    without_health = sum(1 for row in rows if row["state"] is None)
    if without_health:
        notes.append(f"NG gives no health state for {_plural(without_health, 'device')} in these rows; an empty "
                     "health state is not ok.")
    untimed = sum(1 for row in rows if row["state"] is not None and row["as_of"] is None)
    if untimed:
        notes.append(f"{_plural(untimed, 'row')} carry no time: their state is not known to be current.")
    by_status = _counts(row["state"] for row in rows)
    empty = None
    if not rows and severity:
        empty = _empty("health", (
            f"No device {_condition_text(severity)} was returned for the asked object or scope; "
            f"{_plural(len(other_states), 'device')} read there {'is' if len(other_states) == 1 else 'are'} in "
            "another health state, and only that was asked.") if other_states else (
            f"No device {_condition_text(severity)} was returned for the asked object or scope; only that was "
            "asked, so its health cannot be determined from this answer."))
    elif not rows:
        empty = _empty("health")
    latest = max((row["as_of"] for row in rows if row["as_of"] is not None), default=None)
    summary: dict[str, Any] = {"rows": len(rows), "by_status": by_status,
                               "by_connection": _counts(row["connection_state"] for row in rows),
                               "by_data": _counts(row["data_state"] for row in rows), "severity_asked": severity,
                               "rows_without_time": untimed, "rows_without_health": without_health,
                               "order": HEALTH_ORDER,
                               "rows_with_ng_reason": sum(1 for row in rows if row["reason"]),
                               "source": HEALTH_SOURCE,
                               **rows_are("health", "devices on NG's status page, each with its health, connection "
                                                    "and data state and NG's reason")}
    said: list[str] = []
    if args.get("view") == "all_states":
        summary["view"] = "all_states"
    if severity:
        summary["rows_in_other_states"] = len(other_states)
        summary[JUDGED] = _health_judged(severity, page, len(missing), no_row)
        if named_as:
            summary["severity_named_as"] = named_as
            said.append(named_as_said(named_as, severity))
            notes.append(f"'{named_as}' was read as NG's health state {severity}; the answer says so beside it.")
        if severity in HEALTH_GROUPS:
            notes.append(f"'{severity}' keeps {HEALTH_GROUPS[severity]}; rows say by which in shown_by.")
        elif severity == "error":
            notes.append("error lists the devices whose health is error; a device in error by its connection or data "
                         "is said beside, never as a health error (down or trouble lists those).")
    beside_said = _beside_said(beside_health)
    if beside_said:
        summary["shown_beside_health"] = beside_health[:MAX_LISTED_REFS]
        said.append(beside_said)
    collection = _collection_problems(ng, target, start=now, end=now)
    beside = collection or []
    entries: list[dict[str, Any]] = []
    if not named:
        verdict, used, entries = _verdict(severity, page, beside, no_state, unread)
        verdict["of_set"] = target.how == "selection"
        unassessed = _unassessed_scopes(target, page)
        if unassessed:
            verdict["unassessed_scopes"] = unassessed
            notes.append("NG's Health status page returned no rows for " +
                         ", ".join(one["label"] for one in unassessed) +
                         "; this does not establish whether those objects exist or are healthy. "
                         "For their own recorded health, list_objects can list exactly these scopes and health "
                         "can read that selection_ref; that bounded read reports any unchecked members.")
        beside = [one for one in beside if id(one) not in used]
        # A connection has no device identity merely because its label resembles a health row.
        # Keep unrepresented evidence separate from device counts, but include it in the verdict.
        verdict["collection_problem_count"] = sum(one.get("situation") in ("connection_lost", "data_failing")
                                                  for one in beside)
        verdict["collection_unread"] = (collection is None or (target.named and len(target.ids()) > MAX_ASKED)
                                         or any(one.get("situation") == "unknown" for one in collection or []))
        assessment = assess_health(verdict, complete=target.complete and not unassessed)
        verdict.update(outcome=assessment.outcome, complete=assessment.complete)
        summary["verdict"] = verdict
        summary["needs_attention"] = verdict["hit_count"]
        summary["by_class"] = verdict["by_class"]
    else:
        left_out = _left_out_said([row["state"] for row in page]) if severity not in LEFT_OUT_HEALTH else None
        if left_out:
            said.append(left_out[:1].upper() + left_out[1:])
    if said:
        summary[SET_NOTE] = " ".join(said)
    parts = sum(row.get("parts_not_ok", 0) for row in rows)
    if parts:
        summary["parts_not_ok"] = parts
        if named:
            notes.append("parts_not_ok counts the parts of an object that are not ok (the stored rows keep them with "
                         "NG's own notes); a state draft of that object names them.")
    if own_rows:
        verb = "is" if len(own_rows) == 1 else "are"
        notes.append(f"{_plural(len(own_rows), 'object')} not on NG's status page {verb} said by NG's health row of "
                     "the object itself.")
    if target.named:
        summary["objects_asked"] = len(target.ids())
        summary["objects_without_a_row"] = len(missing) if named else no_row
        if unread and not named:
            summary["objects_not_read"] = len(unread)
    if beside:
        summary["collection"] = {"said": COLLECTION_SAID, "problems": len(beside)}
    ref = _store_result(tctx, store, tool_name="health", args=args, subject=target.result_subject(),
                        columns=_object_columns() + [Column(key="state", label="Health", kind="status",
                                                            palette="health"),
                                                     Column(key="connection_state", label="Connection",
                                                            kind="status", palette="health"),
                                                     Column(key="data_state", label="Data", kind="status",
                                                            palette="health"),
                                                     *([Column(key="shown_by", label="Shown by", kind="text")]
                                                       if any(row.get("shown_by") for row in rows) else []),
                                                     Column(key="reason", label="Reason", kind="text"),
                                                     Column(key="as_of", label="Updated", kind="time")],
                        data={"rows": rows, **({"collection": beside} if beside else {}),
                              **({"page": entries} if not named else {})}, summary=summary,
                        window=None, empty=empty, coverage=target.scope_coverage(), missing=missing,
                        complete=target.complete, row_count=len(rows), latest_sample_at=latest, also=target.also())
    extras: dict[str, Any] = {"read_at": tctx.now_ms(), "by_status": by_status}
    if not named:
        notes.append(VERDICT_NOTE.format(ref=ref))
        extras.update(needs_attention=summary["verdict"]["hit_count"],
                      by_class={label: dict(counts) for label, counts in summary["by_class"].items()},
                      not_watched=summary["verdict"]["ignored"] + summary["verdict"]["test"])
    answer = ToolAnswer(tool="health", refs_out=RefsOut(object_refs=[one.summary() for one in created],
                                                        result_ref=ref),
                        summary=_model_summary(summary), empty=empty, coverage=target.scope_coverage(),
                        also_platforms=target.also(), missing_ids=missing, extras=extras, notes=notes)
    # the page keeps NG's reason and where it came from; the sentence form of it is for the composer
    return paged(answer, [_page_row(row, drop=("detail", "parts")) for row in rows], page_size=DEFAULT_PAGE_SIZE,
                 complete=target.complete, order=HEALTH_ORDER)


def _model_summary(summary: dict[str, Any]) -> dict[str, Any]:
    """The model needs the verdict's counts and named devices; classes and parts would only fill its context."""
    verdict = summary.get("verdict")
    if not isinstance(verdict, dict):
        return summary
    told = {key: verdict[key] for key in ("condition", "base", "watched", "hit_count", "unknown_count",
                                          "ignored", "collection_problem_count", "collection_unread",
                                          "outcome", "complete", "unassessed_scopes")
            if key in verdict}
    told["devices"] = [{key: one.get(key) for key in ("name", "object_ref", "types", "health")}
                       for one in verdict["hits"][:_NAMED_IN_TEXT]]
    return {**{key: value for key, value in summary.items() if key not in ("verdict", "by_class")}, "verdict": told}


def _logs_window(tctx: ToolCtx, period: Any) -> Window:
    check_period_mismatch(period, tctx.sentence, timezone=tctx.call.timezone, now_ms=tctx.now_ms())
    now = tctx.now_ms()
    if isinstance(period, LatestPeriod):
        zone_of(tctx.call.timezone)
        return Window(kind="latest", label=LOGS_LATEST_LABEL, from_=now - HOUR_MS, to=now,
                      timezone=tctx.call.timezone, note="right now was read as the last hour")
    return window_of(period, timezone=tctx.call.timezone, now_ms=now)


def _logs_filters(target: _Target) -> list[dict[str, Any]]:
    if target.how == "estate":
        raise Refusal("malformed_request", "logs are read for named objects, a selection or a scope (a kind, e.g. "
                                           "{kind: lpar}); the whole estate at once is not asked.")
    if target.how == "scope":
        assert target.scope is not None
        return [{"subject": one} for one in _scope_filters(target.scope)]
    ids = target.ids()
    if ids and target.set_scope is not None:
        # log lines carry no object id, so they cannot be held to the set afterwards: the scope is what was read
        return [{"subject": one} for one in _scope_filters(target.set_scope)]
    return [{"item_ids": ids}] if ids else []


@tool("logs")
def logs(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    """The log lines the OS agents wrote for a set of objects in a period, optionally of one severity."""
    period = parse_period(args["period"])
    window = _logs_window(tctx, period)
    target = _target(tctx, store, ng, args.get("subject"), tool_name="logs")
    severity = _text(args.get("severity")) or None
    start, end = window.from_ // 1000, max(window.to // 1000, window.from_ // 1000 + 1)
    rows: list[dict[str, Any]] = []
    reasons: list[str] = []
    calls = _logs_filters(target)
    for extra in calls:
        body: dict[str, Any] = {"start": start, "end": end, **extra}
        if severity:
            body["severity"] = severity
        data = _payload(_post(ng, LOGS_PATH, body, ids=extra.get("item_ids", ())))
        head = data if isinstance(data, dict) else {"items": data}
        if head.get("reason"):
            reasons.append(_text(head["reason"]))
        for line in _dicts(head.get("items")):
            parent = line.get("parent")
            rows.append({"time": _time_ms(line.get("time")), "severity": _text(line.get("severity")) or None,
                         "message": line.get("message"), "object": _text(line.get("label")) or None,
                         "parent": _text(parent.get("label")) or None if isinstance(parent, dict) else None,
                         "log_id": line.get("log_id")})
    rows.sort(key=lambda row: -(row["time"] or 0))
    window = Window(kind=window.kind, label=window.label, from_=start * 1000, to=end * 1000,
                    timezone=window.timezone, note=window.note)

    # a reason NG itself gave rides along as it was said; none is ever made up here
    reason = None
    if not rows and reasons and len(reasons) == len(calls):
        reason = ("NG says no OS agent log is present for these objects" if set(reasons) == {"os_agent_not_present"}
                  else "NG says: " + ", ".join(_unique(reasons)))
    empty = None
    if not rows:
        empty = _empty("logs", f"No log line of severity {severity} was returned for this set in this window; other "
                               "severities were not asked." if severity else None,
                       reason=reason, source="backend" if reason else "tool")
    by_severity = _counts(row["severity"] for row in rows)
    times = [row["time"] for row in rows if row["time"] is not None]
    summary: dict[str, Any] = {"lines": len(rows), "by_severity": by_severity, "severity_asked": severity,
                               "newest": max(times, default=None), "oldest": min(times, default=None),
                               "order": LOGS_ORDER, **rows_are("log_line", "log lines the OS agents wrote"),
                               RECORDS_ARE: "event", **_read_as(target)}
    notes = list(target.notes)
    ref = _store_result(tctx, store, tool_name="logs", args=args, subject=target.result_subject(),
                        columns=[Column(key="time", label="Time", kind="time"),
                                 Column(key="severity", label="Severity", kind="status"),
                                 Column(key="object", label="Object", kind="text"),
                                 Column(key="message", label="Message", kind="text")],
                        data={"rows": rows, "reason": reason}, summary=summary, window=window, empty=empty,
                        coverage=target.scope_coverage(), missing=[], complete=target.complete, row_count=len(rows),
                        latest_sample_at=summary["newest"], also=target.also())
    answer = ToolAnswer(tool="logs", refs_out=RefsOut(result_ref=ref), summary=summary, window=window, empty=empty,
                        coverage=target.scope_coverage(), also_platforms=target.also(),
                        extras={"count": len(rows), "by_severity": by_severity}, notes=notes)
    return paged(answer, [_page_row(row, drop=("log_id",)) for row in rows], page_size=DEFAULT_PAGE_SIZE,
                 complete=target.complete, order=LOGS_ORDER)


@dataclass
class _AdvisorCall:
    platform: str
    kind: str
    body: dict[str, Any]
    ids: list[str]
    #: True when the platform was named explicitly (or is the only one); NG refusing it then refuses the whole
    #: question instead of just being left out of coverage.
    explicit: bool


def _or_listed(values: Iterable[str]) -> str:
    values = [str(one) for one in values]
    return values[0] if len(values) == 1 else ", ".join(values[:-1]) + " or " + values[-1]


def _and_listed(values: Iterable[str]) -> str:
    values = list(values)
    return values[0] if len(values) == 1 else ", ".join(values[:-1]) + " and " + values[-1]


#: Told to the assistant beside the refusal; the answer is the same regardless of which object was meant.
ADVISOR_NEXT_STEP = ("Say this refusal as the answer (unavailable, unsupported); do not ask which of these objects "
                     "was meant - the answer is the same for each. Objects of a kind the advisor covers that belong "
                     "to them (the VMs on a host: relations, direction children, kind vm) can be advised when the "
                     "person asks for those.")


#: Told to the assistant when NG's advisor itself refused a platform and kind: something else still answers.
ADVISOR_REFUSED_NEXT_STEP = (ADVISOR_NEXT_STEP + " NG's advisor has no advice for this kind here: read the capacity "
                             "forecast of the same objects or scope instead (capacity_forecast, which also holds the "
                             "capacity used now) and answer with it beside this refusal.")


def _kind_said(meta: Any, platform: str | None, kind: str, own: str | None = None) -> str:
    """A kind as NG labels it, with its platform's label beside it when NG gives one; its key only when NG has no
    label for it."""
    label = own or (_kind_label_of(meta, platform, kind) if platform else None) or key_words(kind)
    platform_said = meta.platform_label(platform) if meta is not None and platform else None
    return f"{label} ({platform_said})" if platform_said else label


def _objects_said(meta: Any, platform: str, kind: str) -> str:
    """The objects of one platform and kind as a person names them: 'Dell Compellent Pools'."""
    label = _kind_label_of(meta, platform, kind)
    platform_said = meta.platform_label(platform) if meta is not None else None
    if not label:
        return f"objects on {platform_said}" if platform_said else "these objects"
    return join_platform_kind(platform_said, kind_nouns(label, kind)[1])


def _advisor_refuses(what_is: str, grains: Iterable[tuple[str | None, str]], objects: Iterable[ObjectRef] = ()
                     ) -> Refusal:
    """Refusal for kinds the advisor doesn't cover; detail lists them so the assistant never asks which one was
    meant."""
    return Refusal("unsupported", f"NG's advisor gives right-sizing advice only for objects of kind "
                                  f"{_or_listed(ADVISOR_KINDS)}; {what_is}.",
                   detail={"advisor_kinds": list(ADVISOR_KINDS),
                           "not_covered": [{"platform": platform, "kind": kind} for platform, kind in _unique(grains)],
                           "object_refs": _unique(one.ref for one in objects)},
                   next_step=ADVISOR_NEXT_STEP)


#: What the assistant is told when it sent objects the person has not chosen between yet.
CHOICE_FIRST_NEXT_STEP = ("Ask which one is meant (a question with these refs as options) and call the advisor with "
                          "the ref the person picks; when the person already picked, send only the confirmed ref.")


def _choice_first(waiting: list[ObjectRef]) -> Refusal:
    """Refuses to read any candidate object until the person picks which one is meant."""
    return Refusal("ambiguous_subject", waiting_said(waiting, "NG's advisor was not asked"),
                   detail={"object_refs": _unique(one.ref for one in waiting)}, next_step=CHOICE_FIRST_NEXT_STEP)


def _objects_of_kinds(objects: list[ObjectRef], meta: Any = None) -> str:
    """Formats objects by kind for a refusal, e.g. "esxi-01 is of kind ESXi (VMware), which it does not cover"."""
    by_grain: dict[tuple[str, str], list[str]] = {}
    kind_said: dict[tuple[str, str], str] = {}
    for one in objects:
        names = by_grain.setdefault((one.platform, one.kind), [])
        if one.name not in names:
            names.append(one.name)
        if one.kind_label:
            kind_said.setdefault((one.platform, one.kind), one.kind_label)
    said = []
    for index, ((platform, kind), names) in enumerate(by_grain.items()):
        verb = ("is " if len(names) == 1 else "are ") if index == 0 else ""
        said.append(f"{_listed(names)} {verb}of kind {_kind_said(meta, platform, kind, kind_said.get((platform, kind)))}")
    return _and_listed(said) + ", which it does not cover"


def _advisor_calls(target: _Target, window: str, notes: list[str], meta: Any = None
                   ) -> tuple[list[_AdvisorCall], list[CoveragePlatform]]:
    """Builds the advisor calls for the target and the grains skipped for uncovered kinds. Refuses upfront when
    nothing asked is covered, so choosing between candidates is never needed just to learn that."""
    calls: list[_AdvisorCall] = []
    skipped: list[CoveragePlatform] = []
    if target.how == "objects":
        outside = [one for one in target.objects if one.kind not in ADVISOR_KINDS]
        if len(outside) == len(target.objects):
            raise _advisor_refuses(_objects_of_kinds(outside, meta), [(None, one.kind) for one in outside], outside)
        waiting = [one for one in target.objects if one.status == "candidate"]
        if waiting:
            raise _choice_first(waiting)
        for platform, kind in target.grains:
            of_grain = [one for one in target.objects if (one.platform, one.kind) == (platform, kind)]
            if kind not in ADVISOR_KINDS:
                reason = (f"NG's advisor gives advice only for objects of kind {_or_listed(ADVISOR_KINDS)}; "
                          f"{_objects_of_kinds(of_grain, meta)}")
                skipped.append(CoveragePlatform(platform=platform, kind=kind, status="skipped", reason=reason))
                notes.append(reason[0].upper() + reason[1:] + ".")
                continue
            ids = _unique(one.item_id for one in of_grain)
            calls.append(_AdvisorCall(platform, kind, {"hw_type": platform, "kind": kind, "window": window,
                                                       "item_ids": ids}, ids, True))
        return calls, skipped
    if target.how == "selection":
        ids = target.ids()
        if not ids:
            return [], []
        if not target.grains:
            raise Refusal("unsupported", "The set asked about does not say the platforms of its objects, so NG's "
                                         "advisor cannot be asked for it.",
                          next_step="Name the objects (their o_ refs) or a scope instead of this selection.")
        covered = [(platform, kind) for platform, kind in target.grains if kind in ADVISOR_KINDS]
        if not covered:
            kinds = _and_listed([_kind_said(meta, platform, kind) for platform, kind in target.grains])
            raise _advisor_refuses(f"the set asked about holds objects of kind {kinds} only, which it does not "
                                   "cover", [(None, kind) for _platform, kind in target.grains])
        for platform, kind in target.grains:
            if kind not in ADVISOR_KINDS:
                reason = (f"NG's advisor gives advice only for objects of kind {_or_listed(ADVISOR_KINDS)}; the "
                          f"objects of kind {_kind_said(meta, platform, kind)} in the set are left out")
                skipped.append(CoveragePlatform(platform=platform, kind=kind, status="skipped", reason=reason))
                notes.append(reason[0].upper() + reason[1:] + ".")
                continue
            if target.set_scope is not None:
                # the members are the whole kind on this platform: the door is asked for that, not for the ids
                calls.append(_AdvisorCall(platform, kind, {"hw_type": platform, "kind": kind, "window": window}, [],
                                          len(covered) == 1))
                continue
            calls.append(_AdvisorCall(platform, kind, {"hw_type": platform, "kind": kind, "window": window,
                                                       "item_ids": ids}, ids, len(covered) == 1))
        return calls, skipped
    assert target.scope is not None
    kind = target.scope.kind
    if kind not in ADVISOR_KINDS:
        raise _advisor_refuses(f"objects of kind {kind} are not covered", [(None, kind)])
    platforms = target.scope.platforms or target.scope.covered
    explicit = bool(target.scope.platforms) or len(platforms) == 1
    return [_AdvisorCall(platform, kind, {"hw_type": platform, "kind": kind, "window": window}, [], explicit)
            for platform in platforms], []


def _advice_direction(raw: dict[str, Any]) -> str | None:
    """undersized when the advice adds to the resource, oversized when it takes away, None when it changes
    nothing; read from the sign of NG's diff, else of advice minus current."""
    diff = _number(raw.get("diff"))
    if diff is None:
        current, advice = _number(raw.get("current")), _number(raw.get("advice"))
        diff = advice - current if current is not None and advice is not None else None
    if not diff:
        return None
    return "undersized" if diff > 0 else "oversized"


def _resource(raw: Any) -> dict[str, Any] | None:
    if not isinstance(raw, dict):
        return None
    out = {key: raw.get(key) for key in ("current", "advice", "diff", "status", "reason")}
    out["direction"] = _advice_direction(raw)
    return out


@dataclass(frozen=True)
class _AdviceFilter:
    """The advice asked for: a direction, a resource, both or neither (every row)."""

    direction: str | None
    resource: str | None

    @property
    def on(self) -> bool:
        return bool(self.direction or self.resource)

    def passes(self, row: dict[str, Any]) -> bool:
        for key in [self.resource] if self.resource else list(ADVISOR_RESOURCES):
            said = (row.get(key) or {}).get("direction")
            if said and (self.direction is None or said == self.direction):
                return True
        return False

    def words(self) -> str:
        """E.g. "undersized, advised more CPU or memory"."""
        what = ADVISOR_RESOURCES[self.resource] if self.resource else "CPU or memory"
        if self.direction is None:
            return f"advised a change of {what}"
        return f"{self.direction}, advised {ADVISOR_DIRECTIONS[self.direction]} {what}"

    def applied(self) -> dict[str, Any]:
        key = f"{self.resource}.direction" if self.resource else "direction"
        if self.direction is None:
            return {"axis": "column", "key": key, "op": "in", "value": list(ADVISOR_DIRECTIONS), "unit": None,
                    "source": "user"}
        return {"axis": "column", "key": key, "op": "eq", "value": self.direction, "unit": None, "source": "user"}


def _advice_kept(chosen: _AdviceFilter, rows: list[dict[str, Any]]
                 ) -> tuple[list[dict[str, Any]], Narrowed | None, str | None]:
    """The rows that pass the asked advice, at most MAX_ADVISED_ROWS of them, how they were narrowed, and a note
    saying how many were read of how many when the rest did not fit."""
    kept = [row for row in rows if chosen.passes(row)] if chosen.on else rows
    narrowed = (Narrowed(by=chosen.words(), asked=len(rows), outside=len(rows) - len(kept)) if chosen.on
                else None)
    passing = len(kept)
    if passing <= MAX_ADVISED_ROWS:
        return kept, narrowed, None
    that = f" that are {chosen.words()}" if chosen.on else ""
    rest = "narrow the scope" if chosen.on else "narrow the scope or ask for one direction"
    return kept[:MAX_ADVISED_ROWS], narrowed, (
        f"One answer keeps at most {MAX_ADVISED_ROWS} advised objects, so it read {MAX_ADVISED_ROWS} of {passing}"
        f"{that}, in the order NG's advisor listed them; {rest} for the rest.")


@tool("advisor")
def advisor(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    """NG's right-sizing advice (VM/server/node/pool, over a window); read-only - every row says it was not
    applied."""
    window = args.get("window") or ADVISOR_DEFAULT_WINDOW
    target = _target(tctx, store, ng, args["subject"], tool_name="advisor")
    notes = list(target.notes) + ["Advice only: nothing was changed; applying it is up to a person in NG."]
    if "window" not in args:
        notes.append(f"No window was sent; NG's advisor read the last {ADVISOR_DEFAULT_WINDOW}.")
    rows: list[dict[str, Any]] = []
    savings: list[dict[str, Any]] = []
    reasons: list[str] = []
    seen: set[str] = set()
    meta = metadata_in_cache(tctx)
    calls, covered = _advisor_calls(target, window, notes, meta)
    # the grains left out by kind come first in the coverage; NG's own refusals follow them
    left_out = [one.reason or "" for one in covered]
    for call in calls:
        try:
            data = ng.post(ADVISOR_PATH, call.body)
        except NgError as exc:
            if exc.status == 400:
                if call.explicit:
                    # NG's own words go to the assistant and the log; the person reads NG's labels
                    raise Refusal("unsupported", f"NG gives no sizing advice for "
                                                 f"{_objects_said(meta, call.platform, call.kind)}.",
                                  detail={"platform": call.platform, "kind": call.kind,
                                          "not_covered": [{"platform": call.platform, "kind": call.kind}],
                                          "object_refs": [one.ref for one in target.objects
                                                          if (one.platform, one.kind) == (call.platform, call.kind)],
                                          "ng_said": exc.body or None},
                                  next_step=ADVISOR_REFUSED_NEXT_STEP) from exc
                covered.append(CoveragePlatform(platform=call.platform, kind=call.kind, status="skipped",
                                                reason=exc.body or "NG's advisor does not answer for this platform"))
                continue
            raise exc.refusal(asked_ids=call.ids) from exc
        head = _payload(data)
        head = head if isinstance(head, dict) else {}
        covered.append(CoveragePlatform(platform=call.platform, kind=call.kind, status="covered"))
        if head.get("reason"):
            reasons.append(_text(head["reason"]))
        if head.get("savings") is not None:
            savings.append({"platform": call.platform, "kind": call.kind, "savings": head.get("savings")})
        used = _text(head.get("window")) or window
        for item in _dicts(head.get("items")):
            item_id = _text(item.get("item_id"))
            if not item_id or item_id in seen:
                continue
            seen.add(item_id)
            rows.append({"item_id": item_id, "object_ref": target.ref_of(item_id),
                         "name": _text(item.get("label")) or None, "parent": _text(item.get("parent")) or None,
                         "platform": call.platform, "kind": call.kind, "score": _number(item.get("score")),
                         "cpu": _resource(item.get("cpu")), "memory": _resource(item.get("memory")),
                         "advisor_window": used, "applied": False})
    rows, outside = _outside_the_set(target, rows)
    if outside:
        notes.append(outside)
    chosen = _AdviceFilter(direction=args.get("direction"), resource=args.get("resource"))
    judged = len(rows)
    # the filter runs over NG's whole list before any page, so a page never mixes directions
    rows, narrowed, cut = _advice_kept(chosen, rows)
    if cut:
        notes.append(cut)
    created, ref_notes = _name_objects(tctx, store, ng, target, rows)
    notes += ref_notes

    missing = [one for one in target.ids() if one not in seen] if target.named else []
    skipped = [one for one in covered if one.status == "skipped"]
    short = None
    refused_by_ng = skipped[len(left_out):]
    if refused_by_ng:
        short = (f"NG's advisor did not answer for {_listed(one.platform for one in refused_by_ng)} (coverage says "
                 "why); the answer does not cover them.")
        notes.append(short)
    if left_out:
        short = " ".join([*(one[:1].upper() + one[1:] + "." for one in left_out if one), *([short] if short else [])])
    complete = target.complete and not skipped and not cut
    coverage = Coverage(platforms=covered) if covered else None
    reason = None
    if not rows and reasons:
        reason = ("NG says the advice is not generated yet" if set(reasons) == {"not_generated_yet"}
                  else "NG says: " + ", ".join(_unique(reasons)))
    empty = None
    if not rows and judged and chosen.on:
        empty = EmptyMeaning(statement=f"None of the {_plural(judged, 'object')} NG's advisor listed here is "
                                       f"{chosen.words()}.",
                             does_not_mean=["right-sized", "no advice at all"])
    elif not rows:
        empty = empty_meaning("advisor/objects" if target.named else "advisor", reason=reason,
                              source="backend" if reason else "tool")
    of_total = len(target.ids()) if target.named else None
    summary: dict[str, Any] = {"advised": len(rows), "of_total": of_total, "advisor_window": window,
                               "applied": False, "says": "advice, not a change: nothing was changed",
                               "by_cpu_status": _counts((row["cpu"] or {}).get("status") for row in rows),
                               "by_memory_status": _counts((row["memory"] or {}).get("status") for row in rows
                                                           if row["memory"] is not None),
                               "by_cpu_direction": _counts((row["cpu"] or {}).get("direction") for row in rows),
                               "by_memory_direction": _counts((row["memory"] or {}).get("direction")
                                                              for row in rows if row["memory"] is not None),
                               **rows_are("advice", "objects, each with NG's right-sizing advice (not applied)"),
                               **_read_as(target)}
    extras: dict[str, Any] = {"advised": len(rows), "of_total": of_total, "applied": False, "advisor_window": window}
    if chosen.on:
        summary.update({"direction_asked": chosen.direction, "resource_asked": chosen.resource,
                        "judged": {"set_size": judged, "passed": narrowed.asked - narrowed.outside,
                                   "not_passed": narrowed.outside},
                        "filters_applied": [chosen.applied()]})
        extras.update({"read": judged, "direction": chosen.direction, "resource": chosen.resource})
    if missing and rows:
        notes.append(f"No advice came back for {_listed(target.refs_text(missing))}.")
    ref = _store_result(tctx, store, tool_name="advisor", args=args, subject=target.result_subject(),
                        columns=_object_columns() + [Column(key="cpu.current", label="CPU now", kind="number"),
                                                     Column(key="cpu.advice", label="CPU advised", kind="text"),
                                                     Column(key="cpu.direction", label="CPU sizing", kind="text"),
                                                     Column(key="memory.current", label="Memory now", kind="number"),
                                                     Column(key="memory.advice", label="Memory advised", kind="text"),
                                                     Column(key="memory.direction", label="Memory sizing",
                                                            kind="text")],
                        data={"rows": rows, "savings": savings, "applied": False, "window": window},
                        summary=summary, window=None, empty=empty, coverage=coverage, missing=missing,
                        complete=complete, row_count=len(rows), narrowed=narrowed, also=target.also())
    answer = ToolAnswer(tool="advisor", refs_out=RefsOut(object_refs=[one.summary() for one in created],
                                                         result_ref=ref),
                        summary=summary, empty=empty, narrowed=narrowed, coverage=coverage,
                        also_platforms=target.also(), missing_ids=missing, extras=extras, notes=notes)
    incomplete = " ".join(one for one in (*target.notes, short, cut) if one) if not complete else None
    return paged(answer, [_page_row(row) for row in rows], page_size=DEFAULT_PAGE_SIZE, complete=complete,
                 note=incomplete or None, order="in the order NG's advisor listed them")


@dataclass
class _CapacityCall:
    grain: tuple[str, str] | None
    body: dict[str, Any]
    ids: list[str]


def _capacity_calls(target: _Target) -> list[_CapacityCall]:
    base = {"format": "json", "include_analyzer_state": True}
    if target.how == "estate":
        raise Refusal("malformed_request", "capacity_forecast reads a named set: object refs, a selection, or a "
                                           "scope such as {kind: pool} or {kind: datastore}; the whole estate at "
                                           "once is not asked.")
    if target.how == "scope":
        assert target.scope is not None
        return [_CapacityCall((one["hw_type"], one["subsystem"]) if "hw_type" in one else None,
                              {**base, "subject": one, "subsystem": one["subsystem"]}, [])
                for one in _scope_filters(target.scope)]
    ids = target.ids()
    if not ids:
        return []
    if target.set_scope is not None:
        # the members are the whole kind on each of their platforms: the door is asked for that, not for the ids
        return [_CapacityCall((platform, kind), {**base, "subject": {"hw_type": platform, "subsystem": kind},
                                                 "subsystem": kind}, [])
                for platform, kind in target.grains]
    if target.how == "objects" or len(target.grains) == 1:
        calls = []
        for platform, kind in target.grains:
            of_grain = ([one.item_id for one in target.objects if (one.platform, one.kind) == (platform, kind)]
                        if target.how == "objects" else ids)
            # naming the grain beside the ids makes NG check that every id is still visible to the caller
            calls.append(_CapacityCall((platform, kind), {**base, "uuids": _unique(of_grain),
                                                          "subject": {"hw_type": platform, "subsystem": kind},
                                                          "subsystem": kind}, _unique(of_grain)))
        return calls
    # a selection over several platforms: the ids alone, NG leaves out what the caller may not see
    return [_CapacityCall(None, {**base, "uuids": ids}, ids)]


#: The reason a row has no forecast when NG's capacity analyzer is not running.
ANALYZER_INACTIVE = "analyzer_inactive"

#: Why a row keeps no forecast to a level NG gives 0 days to while its own current values put the object below that
#: level (5 Oct: NetApp aggregates 67 % used with 0 days to 90 % and to 100 %): relayed, it would read as full now.
BELOW_LEVEL_NOW = "below_level_now"
#: How many percentage points below a level the current fill must lie before 0 days to it is not taken: NG's 0 is
#: its analyzer's first forecast step, so a pool a day's growth away may rightly get it (review of 5 Oct).
FILL_SLACK = 10.0


def _used_percent(capacity: dict[str, Any] | None) -> float | None:
    """The share of the total NG's own current values say is used, when they say it."""
    if not capacity:
        return None

    def number(key: str) -> float | None:
        value = capacity.get(key)
        if isinstance(value, bool):
            return None
        try:
            found = float(value)
        except (TypeError, ValueError):
            return None
        return found if math.isfinite(found) else None

    total, used, free = number("capacity_total"), number("capacity_used"), number("capacity_free")
    if used is None and total is not None and free is not None:
        used = total - free
    return used / total * 100 if used is not None and total is not None and total > 0 else None


def _capacity_rows(data: Any) -> tuple[list[dict[str, Any]], bool | None]:
    data = _payload(data)
    if isinstance(data, list):
        return _dicts(data), None
    if not isinstance(data, dict):
        return [], None
    active = data.get("analyzer_active")
    return _dicts(data.get("items")), (active if isinstance(active, bool) else None)


#: What NG's capacity door reads: its metrics carry this word, and so may the properties that hold the same fact.
CAPACITY_WORD = "capacity"


def _capacity_words(tctx: ToolCtx, grains: Iterable[tuple[str, str]]) -> set[str]:
    """The words of NG's capacity metrics of these kinds (their keys and labels), as far as the cache holds them."""
    words = {CAPACITY_WORD}
    for platform, kind in grains:
        for row in held_definitions(tctx, "metrics", platform, kind):
            said = words_of(_text(row.get("metric"))) + words_of(_text(row.get("label")))
            if CAPACITY_WORD in said:
                words.update(said)
    return words


def _capacity_labelled(tctx: ToolCtx, rows: list[dict[str, Any]]) -> None:
    """Each value NG's capacity door gave, with NG's label and unit of its metric where the cache holds them."""
    labels: dict[tuple[Any, Any], dict[str, dict[str, Any]]] = {}
    for row in rows:
        if not row["capacity"]:
            continue
        grain = (row["platform"], row["kind"])
        if grain not in labels:
            labels[grain] = {_text(one.get("metric")): one for one in held_definitions(tctx, "metrics", *grain)}
        known = labels[grain]
        row["capacity_said"] = [{"key": key, "label": _text(known.get(key, {}).get("label")) or None,
                                 "unit": _text(known.get(key, {}).get("unit")) or None, "value": value}
                                for key, value in row["capacity"].items() if value is not None]


#: The levels NG forecasts the days until, each with the row field that holds them.
FORECAST_FIELDS = {90: "days_to_90", 100: "days_to_100"}
FORECAST_LEVEL = 100
#: The scope keys a call names a whole kind by; a container or ids read only part of it.
WHOLE_KIND_KEYS = frozenset({"class", "hw_type", "subsystem"})
#: The row field naming the cut a row lies outside of; the row is kept so every object read is still said.
OUTSIDE_FIELD = "outside"


def forecast_days(value: Any) -> tuple[float | None, int | None]:
    """Days until a level as NG gives them: a number, or 'N+' as further than N days, or neither."""
    if isinstance(value, bool):
        return None, None
    text = _text(value)
    if text.endswith("+") and text[:-1].isdigit():
        return None, int(text[:-1])
    try:
        days = float(text)
    except ValueError:
        return None, None
    return (days, None) if math.isfinite(days) else (None, None)


def _soonest(days: tuple[float | None, int | None]) -> tuple[int, float]:
    """Sort key: every number before every 'further than N days'."""
    number, beyond = days
    return (0, number) if number is not None else (1, float(beyond or 0))


@dataclass
class _ForecastOrder:
    level: int
    label: str
    listed: list[dict[str, Any]]
    held: list[dict[str, Any]]
    summary: dict[str, Any]
    ties: dict[str, Any] | None
    narrowed: Narrowed | None


def _forecast_order(rows: list[dict[str, Any]], args: dict[str, Any], named: set[str]) -> _ForecastOrder:
    """Rows ranked by the days to one level and cut, then the unranked; rows the cut leaves out are held after them."""
    level = args.get("level") or FORECAST_LEVEL
    field_name = FORECAST_FIELDS[level]
    ordering = args.get("ordering") or {}
    direction, limit, within = ordering.get("direction") or "asc", ordering.get("limit"), args.get("within_days")
    label = f"{'soonest' if direction == 'asc' else 'latest'} to reach {level} % first"
    judged = [(row, days) for row in rows if (days := forecast_days(row[field_name])) != (None, None)]
    without = [row for row in rows if forecast_days(row[field_name]) == (None, None)]
    judged.sort(key=lambda one: _soonest(one[1]), reverse=direction == "desc")
    kept = [one for one in judged if within is None or (one[1][0] is not None and one[1][0] <= within)]
    due = {id(row) for row, _days in kept}
    ties = None
    if limit is not None and len(kept) > limit:
        last = _soonest(kept[limit - 1][1])
        tied = [row for row, days in kept[limit:] if _soonest(days) == last]
        kept = kept[:limit]
        if tied:
            ties = {"position": limit, "count": len(tied), "at_least": False, "value": kept[-1][1][0],
                    "names": [{"name": one.get("name"), "parent": one.get("parent")} for one in tied]}
    said_by = ([f"within {within} days to {level} %"] if within is not None else []) + (
        [f"the {limit} {label}"] if limit is not None else [])
    narrowed = (Narrowed(by="; ".join(said_by), asked=len(judged), outside=len(judged) - len(kept))
                if said_by else None)
    listed = {id(row) for row, _days in kept}
    beyond = [row for row, _days in judged if id(row) not in listed]
    for row in beyond:
        row[OUTSIDE_FIELD] = said_by[0] if id(row) not in due else said_by[-1]
    beside = [row for row in beyond if row["item_id"] in named]
    apart = [row for row in beyond if row["item_id"] not in named]
    kinds = list(dict.fromkeys(row["kind"] for row in rows if row["kind"]))
    summary = {"by": field_name, "direction": direction, "level": level, "with_forecast": len(judged),
               "kept": len(kept), "without_forecast": len(without), "within_days": within,
               "kind": kinds[0] if len(kinds) == 1 else None,
               "platforms": list(dict.fromkeys(row["platform"] for row in rows if row["platform"]))}
    if beside:
        summary["named_outside"] = len(beside)
    listing = [row for row, _days in kept] + beside + without
    # held rows keep the listing's positions, so a row a draft points at by position is the row listed there
    return _ForecastOrder(level=level, label=label, listed=listing, held=listing + apart, summary=summary, ties=ties,
                          narrowed=narrowed)


def _valued(values: Any) -> bool:
    return isinstance(values, dict) and any(value is not None for key, value in values.items()
                                            if key not in ("days_to_90%", "days_to_100%", "days_reason"))


def _place_rows(ng: NgClient, calls: list[_CapacityCall], rows: list[dict[str, Any]]) -> None:
    """Rows of a call over every platform take their platform from NG's listing of the same scope."""
    for call in calls:
        subject = call.body.get("subject") or {}
        kind = subject.get("subsystem")
        if call.grain or call.ids or subject.get("hw_type") or not kind:
            continue
        unplaced = {row["item_id"]: row for row in rows if not row["platform"] and row["kind"] == kind}
        if not unplaced or all(_valued(row["capacity"]) for row in rows if row["kind"] == kind):
            continue
        try:
            listed, _count, _data = _read_items(ng, {"subject": subject}, [], [], MAX_SELECTION_ROWS)
        except Refusal:
            continue
        for item in listed:
            hit = hit_of(item)
            row = unplaced.get(hit.item_id) if hit is not None and hit.kind == kind else None
            if row is not None:
                row["platform"] = hit.platform


def _kinds_without_values(tctx: ToolCtx, ng: NgClient, calls: list[_CapacityCall],
                          rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Kinds of one platform NG's capacity door gave no value for any object of; one read in part is read whole."""
    grains: dict[tuple[Any, Any], list[dict[str, Any]]] = {}
    for row in rows:
        grains.setdefault((row["platform"], row["kind"]), []).append(row)
    whole = {(call.body["subject"].get("hw_type"), call.body["subject"].get("subsystem")) for call in calls
             if not call.ids and set(call.body.get("subject") or {}) <= WHOLE_KIND_KEYS}
    # a call over every platform read each platform whole once every row of the kind is placed
    whole |= {(platform, kind) for platform, kind in grains if (None, kind) in whole and (None, kind) not in grains}
    out: list[dict[str, Any]] = []
    for (platform, kind), held in grains.items():
        if not kind or any(_valued(row["capacity"]) for row in held):
            continue
        if not platform and any(_valued(row["capacity"]) for row in rows if row["kind"] == kind):
            # rows left unplaced may belong to a platform that has values
            continue
        read = len(held)
        if (platform, kind) not in whole:
            if not platform:
                continue
            try:
                found, _active = _capacity_rows(ng.post(CAPACITY_PATH, {
                    "format": "json", "include_analyzer_state": True,
                    "subject": {"hw_type": platform, "subsystem": kind}, "subsystem": kind}))
            except NgError:
                continue
            if not found or any(_valued(item.get("data")) for item in found):
                continue
            read = len(found)
        said = _objects_said(labels_source(tctx, ng), platform, kind) if platform else kind_nouns(None, kind)[1]
        out.append({"platform": platform, "kind": kind, "objects": read, "said": said})
    return out


#: What the model is told when NG gives no forecast: the trend of the history answers 'when will it fill' instead.
TREND_INSTEAD = ("Where NG gives no forecast, the history still answers how fast it fills and when: read_table over "
                 "the same objects with their used (and total) capacity as columns and series {analysis: trend, "
                 "threshold: {percent: 90, of: the total column} or a value with its unit}; its answer says it is "
                 "computed from the history, not NG's forecast.")


@tool("capacity_forecast")
def capacity_forecast(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    """NG's capacity forecast (days to 90%/100%) alongside current values; always a prediction, never a
    measurement, and NG never says when it was computed."""
    target = _target(tctx, store, ng, args.get("subject"), tool_name="capacity_forecast")
    calls = _capacity_calls(target)
    rows: list[dict[str, Any]] = []
    states: list[bool | None] = []
    seen: set[str] = set()
    for call in calls:
        found, active = _capacity_rows(_post(ng, CAPACITY_PATH, call.body, ids=call.ids))
        states.append(active)
        for item in found:
            item_id = _text(item.get("item_id"))
            if not item_id or item_id in seen:
                continue
            seen.add(item_id)
            values = item.get("data") if isinstance(item.get("data"), dict) else None
            held = target.known.get(item_id)
            platform = call.grain[0] if call.grain else (held.platform if held else None)
            kind = call.grain[1] if call.grain else (held.kind if held else
                                                     target.scope.kind if target.scope else None)
            to90 = values.get("days_to_90%") if values else None
            to100 = values.get("days_to_100%") if values else None
            capacity = ({key: value for key, value in values.items()
                         if key not in ("days_to_90%", "days_to_100%", "days_reason")} if values else None)
            reason = _text(values.get("days_reason")) or None if values else None
            used = _used_percent(capacity)
            below = [level for level, days in ((90, to90), (100, to100))
                     if used is not None and forecast_days(days)[0] == 0 and used < level - FILL_SLACK]
            if below:
                to90, to100 = (None if 90 in below else to90), (None if 100 in below else to100)
                reason = BELOW_LEVEL_NOW
            if active is False and to90 is None and to100 is None and reason is None:
                # NG gives no reason while its analyzer is off; this call's own state says why
                reason = ANALYZER_INACTIVE
            rows.append({"item_id": item_id, "object_ref": target.ref_of(item_id),
                         "name": _text(item.get("label")) or None, "parent": _text(item.get("parent")) or None,
                         "platform": platform, "kind": kind, "capacity": capacity or None,
                         "days_to_90": to90, "days_to_100": to100,
                         "days_reason": reason,
                         "has_forecast": to90 is not None or to100 is not None, "is_prediction": True,
                         "horizon": FORECAST_HORIZON, "computed_at": None})
    _place_rows(ng, calls, rows)
    rows, outside = _outside_the_set(target, rows)
    order = _forecast_order(rows, args, {one.item_id for one in target.objects} if target.how == "objects" else set())
    if order.summary["kind"]:
        meta = labels_source(tctx, ng)
        order.summary["kind_label"] = next((label for platform in order.summary["platforms"]
                                            if (label := _kind_label_of(meta, platform, order.summary["kind"]))), None)
    listed = order.listed
    created, ref_notes = _name_objects(tctx, store, ng, target, order.held)
    if outside:
        ref_notes = [outside] + ref_notes
    _capacity_labelled(tctx, order.held)

    analyzer_active = False if False in states else (True if states and all(one is True for one in states) else None)
    with_values = [row for row in rows if any(value is not None for value in (row["capacity"] or {}).values())]
    forecasts = [row for row in rows if row["has_forecast"]]
    answered = {row["item_id"] for row in with_values}
    missing = ([one for one in target.ids() if one not in answered] if target.named
               else [row["item_id"] for row in rows if row["item_id"] not in answered])
    notes = list(target.notes) + ["A forecast is a prediction, not a measurement.",
                                  "NG does not say when the forecast was computed."] + ref_notes
    if analyzer_active is False:
        notes.append("NG says its capacity analyzer is not running, so no row carries a forecast.")
    elif rows and not forecasts:
        notes.append("No row carries a forecast; days_reason says NG's reason where it gave one.")
    if order.summary["within_days"] is not None and order.summary["with_forecast"] and not order.summary["kept"]:
        notes.append(f"None of the {order.summary['with_forecast']} rows with a forecast reaches {order.level} % "
                     f"within {order.summary['within_days']} days, so none is listed for it; a ranking over this "
                     "result says so.")
    if order.narrowed is not None and order.narrowed.outside:
        notes.append(f"result_ref also holds the {_plural(order.narrowed.outside, 'row')} the cut leaves out, each "
                     f"with {OUTSIDE_FIELD} naming the cut" + (", named objects' rows listed after those it keeps"
                                                             if order.summary.get("named_outside") else "")
                     + "; a ranking leaves them out and a forecast of each says its days.")
    blind = _kinds_without_values(tctx, ng, calls, rows)
    if blind:
        notes.append(f"NG's capacity door returned no capacity value for any of the "
                     f"{_and_listed(str(one['objects']) + ' ' + one['said'] for one in blind)} it read, so NG gives "
                     f"no forecast for {'that kind' if len(blind) == 1 else 'those kinds'}; say so"
                     + ("" if target.named else " with one ranking over this result, which says every row it read")
                     + ", and read their capacity metrics or properties for the fill now.")
    if (rows and not forecasts) or blind or not with_values:
        # NG's own forecast is missing: the history of the used capacity still tells how fast it fills
        notes.append(TREND_INSTEAD)
    empty = None
    if not with_values:
        empty = empty_meaning("capacity_forecast/objects" if (target.named or rows) else "capacity_forecast")
        if target.named:
            notes.append(properties_note(tctx, target.grains, _capacity_words(tctx, target.grains),
                                         "their capacity"))
    summary: dict[str, Any] = {
        "rows": len(rows), "with_values": len(with_values), "with_forecast": len(forecasts),
        "without_forecast_by_reason": _counts(row["days_reason"] for row in rows if not row["has_forecast"]),
        "analyzer_active": analyzer_active, "is_prediction": True, "horizon": FORECAST_HORIZON,
        "computed_at": None, "levels": "days_to_90 and days_to_100: days until 90 % and 100 % of capacity",
        "level": order.level, "order": order.label, "ranked": order.summary,
        **rows_are("forecast", "objects, each with NG's capacity forecast (a prediction)"), **_read_as(target),
    }
    if order.ties is not None:
        summary["ties_beyond"] = {key: order.ties[key] for key in ("position", "count", "at_least")}
    if blind:
        summary["kinds_without_forecast"] = blind
    data: dict[str, Any] = {"rows": order.held, "listed": len(listed), "analyzer_active": analyzer_active}
    if order.ties is not None:
        data["ties_beyond"] = order.ties
    ref = _store_result(tctx, store, tool_name="capacity_forecast", args=args, subject=target.result_subject(),
                        columns=_object_columns() + [Column(key="days_to_90", label="Days to 90 %", kind="text"),
                                                     Column(key="days_to_100", label="Days to 100 %", kind="text")],
                        data=data, summary=summary, window=None, empty=empty, coverage=target.scope_coverage(),
                        missing=missing, complete=target.complete, row_count=len(order.held), narrowed=order.narrowed,
                        also=target.also())
    answer = ToolAnswer(tool="capacity_forecast",
                        refs_out=RefsOut(object_refs=[one.summary() for one in created], result_ref=ref),
                        summary=summary, empty=empty, narrowed=order.narrowed, coverage=target.scope_coverage(),
                        also_platforms=target.also(), missing_ids=missing,
                        extras={"computed_at": None, "is_prediction": True, "horizon": FORECAST_HORIZON,
                                "analyzer_active": analyzer_active, "with_forecast": len(forecasts)},
                        notes=notes)
    page_rows = [_page_row(row, drop=("is_prediction", "horizon", "computed_at", "capacity_said")) for row in listed]
    beside = "named rows outside the cut, then " if order.summary.get("named_outside") else ""
    return paged(answer, page_rows, page_size=DEFAULT_PAGE_SIZE, complete=target.complete,
                 order=f"{order.label}; {beside}rows without a forecast at {order.level} % follow, unranked")
