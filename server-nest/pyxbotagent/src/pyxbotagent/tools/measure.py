"""Measurement tools: read_metrics, read_series, distribution, read_properties - all read through NG's exporter
door, store the full result, and hand the model a bounded page or summary only, never raw series points or ids.
"""

from __future__ import annotations

import json
import math
import weakref
from bisect import bisect_left
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any, Callable, Iterable
from urllib.parse import quote

from ..catalog.metadata import is_family_default
from ..compose.gaps import stretches_of, thin, window_cover
from ..compose.links import page_field
from ..compose.measures import mean_of
from ..compose.pairs import key_side
from ..compose.sentences import NAMES_SAID, is_time_unit, listed_names, moment, wrong_kind_sentence
from ..core.envelope import (DEFAULT_PAGE_SIZE, MAX_PAGE_SIZE, AlsoPlatform, Coverage, CoveragePlatform, EmptyMeaning,
                             ItemsDropped, MeasureRefOut, Narrowed, RefsOut, ToolAnswer, empty_meaning, paged)
from ..core.model import Grain
from ..core.parts import JUDGED, SET_NOTE, STATISTIC_ASSUMED
from ..core.units import (YES_NO_TYPE, conversion_from, convert, count_words, declares_yes_no, drawn_as_said, flag_of,
                          is_count, output_unit_of, prefix_ladder, printable_unit, said_whole, unit_key_of, yes_no)
from ..core.words import says, words_of
from ..core.errors import PUT_RIGHT, SCOPE_PUT_RIGHT, NgError, NotInUse, Refusal
from ..core.period import (HOUR_MS, compares_two_windows, note_as_sent, LATEST_WINDOW_MS, MINUTE_MS, STEP_MINUTES, STEP_VALUES_WORDS, LatestPeriod, Step,
                           StepSpan, Window, check_period_mismatch, check_step_fits, compared_windows, hour_spans,
                           hours_words, parse_period, span_words, statistics_in, step_label, step_spans, step_took,
                           window_of)
from ..core.protocols import NgClient, RefStore, ToolCtx
from ..core.refs import (Column, Filter, Freshness, GrainCount, MeasureOrigin, MeasureRef, ObjectRef, Order, Origin,
                         Recipe, RelatedTo, Result, Selection, SelectionOrigin, Subject, pending_data)
from .identity import (DISPLAY_FIELDS, FINAL_FOR_TURN_SAYS, NG_FAILED_CODES, OBJECT_NAMED, AskedScope, CountedKinds,
                       Hit, NgMetadata, _CachedOnly, _count_of, _items_call, _read_items, also_platforms,
                       bookkeeping_row, check_kind, check_scope_words, class_put_right, counted_kinds,
                       display_fields, grain_measures, hit_of, unit_evidence, unit_not_confirmed, parent_cell,
                       labels_source, metadata_in_cache, named_now, ng_metadata, reads_its_family, reads_ng, rows_are,
                       same_fact_properties_note, scope_classes, set_siblings, settled_container,
                       several_classes_said)
from .catalog_reads import (NO_VALID_VALUE, bound_concepts, concept_apart, fix_metric_rows, fix_property_cells,
                            fixed_beside, instead_of, invalid_value, not_used, percent_from_sums, percent_pair,
                            refusal_for, ruled_out)
from .collection import LOOK_BACK_DAYS, facts_for_items, read_collection
from .companions import (BESIDE_SAID, MAX_BESIDE_OBJECTS, MAX_CAPACITY_OBJECTS, MAX_CARD_OBJECTS, MAX_RANKED,
                         TIE_LOOK, WINDOW_STATISTICS, capacity_beside, capacity_said, is_size, page_companions,
                         ties_beyond, window_beside)
from .registry import tool
from .series_events import (FLAT_SAMPLES, THRESHOLD_KINDS, Spacing, Spec, SpecError, bridged, detect, duration_words,
                            spacing_of, spec_of)
from .sets import _in_metric_unit, relisted_scope, rows_of, selection_scope
from .state import CAPACITY_PATH, CAPACITY_WORD, own_health

__all__ = [
    "read_metrics", "read_series", "distribution", "read_properties",
    "AGGREGATE_PATH", "SERIES_PATH", "DISTRIBUTION_PATH", "CONFIGURATION_PATH", "property_definitions_path",
    "BUCKET_MINUTES", "MAX_SERIES_OBJECTS", "spoken_number",
]

AGGREGATE_PATH = "exporter/timeseries/aggregate"
SERIES_PATH = "exporter/timeseries"
DISTRIBUTION_PATH = "exporter/timeseries/distribution"
CONFIGURATION_PATH = "exporter/configuration"

BUCKET_MINUTES = {"hour": 60, "day": 1440}
#: The series door reads named objects; more than this many series in one call is refused (narrow the set first).
MAX_SERIES_OBJECTS = 50
#: Finest-first sample intervals for step reads; a day's peak is its highest sample, never the highest of NG's day averages.
SAMPLE_MINUTES = (5, 20, 60, 360, 1440)
MAX_SAMPLES_PER_SERIES = 2_300
MAX_SAMPLES_PER_READ = 20_000
#: 744 is a month of hours.
MAX_STEPS = 744
#: Below this, a missing value likely means NG samples coarser than the window; offer the newest sample before it instead.
SHORT_WINDOW_MS = HOUR_MS
#: Newest-sample times are fetched by id, so at most this many per answer; a larger set gets values without times.
MAX_TIMED_OBJECTS = 50
_NAMED_IN_TEXT = 10

_STATUS_RANK = {"confirmed": 0, "determined": 1, "candidate": 2}
_OP_WORDS = {"gt": "above", "ge": "at or above", "lt": "below", "le": "at or below", "eq": "equal to"}


def property_definitions_path(platform: str, kind: str) -> str:
    return f"exporter/v1/props/{quote(platform, safe='')}/{quote(kind, safe='')}"



def _number(value: Any) -> float | int | None:
    """A finite number, or None - a missing sample is never read as zero."""
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    return value if math.isfinite(value) else None


#: NG's unit prefixes (core.units.prefix_ladder): bytes step by 1024 (KiB, GiB), rates/frequencies by 1000 (MB/s,
#: GHz). A unit already carrying a prefix is normalized to its base first.
_PREFIX_LADDERS: dict[str, tuple[int, tuple[str, ...]]] = {
    printable_unit(key) or key: prefix_ladder(key)
    for key in ("hertz", "watt", "bit", "bits_per_second", "bytes_per_second", "bytes")}


def _printed(unit: Any) -> str:
    """Unit as NG prints it, whether given as a key ("bytes_per_second") or short form ("B/s")."""
    return printable_unit(unit) or str(unit or "").strip()
#: The most decimal places a number is written with; a number too small for them is written in exponent form.
_MOST_PLACES = 9


def _ladder_of(unit: str) -> tuple[str, int, tuple[str, ...], int] | None:
    """None when the unit isn't part of a known prefix ladder."""
    unit = _printed(unit)
    for base, (step, prefixes) in _PREFIX_LADDERS.items():
        if unit.endswith(base) and unit[: len(unit) - len(base)] in prefixes:
            return base, step, prefixes, prefixes.index(unit[: len(unit) - len(base)])
    return None


def _scaled(number: float, unit: str) -> tuple[float, str]:
    """Scales to the fitting prefix, e.g. 33 666.8 Hz -> 33.7 kHz; clamps at the ladder's ends."""
    found = _ladder_of(unit)
    if found is None or number == 0:
        return number, unit
    base, step, prefixes, at = found
    value = number * step ** at
    index = 0
    while index + 1 < len(prefixes) and abs(value) >= step ** (index + 1):
        index += 1
    return value / step ** index, prefixes[index] + base


def _rounded(number: float) -> str:
    """Rounds by size (whole >=100, 1 place >=10, else 2 sig figs) and never to 0; too-small numbers use exponent form."""
    size = abs(number)
    if size >= 100:
        places = 0
    elif size >= 10:
        places = 1
    elif size >= 1 or size == 0:
        places = 2
    else:
        places = 1 - math.floor(math.log10(size))
        if places > _MOST_PLACES:
            return f"{number:.1e}"
    text = f"{number:.{places}f}"
    if "." in text:
        text = text.rstrip("0").rstrip(".")
    return "0" if text == "-0" else text


def _reads_as_zero(number: float | int | None, display: Any) -> bool:
    """True when NG's display tier rounds a non-zero value down to 0 (e.g. 33 666 Hz shown as '0 GHz')."""
    shown = _number(display.get("value")) if isinstance(display, dict) else None
    return shown == 0 and number is not None and number != 0


#: NG's print hides the recorded value when it is off it by more than this share of it (a ratio of 1.61 printed 2).
PRINT_OFF_SHARE = 0.05


def _gives_way(number: float | int | None, display: Any, unit: Any) -> bool:
    """True when NG's print hides the recorded value: a non-zero value read as 0, a value below 1 in a prefixed unit
    of the recorded one (0.0061 kW for 6.1 W), or a print in the same unit, a count aside, rounded off the value by
    more than PRINT_OFF_SHARE of it (1.61 multiples printed as 2); a zero is said in the recorded unit when there is
    one."""
    if number is None or not isinstance(display, dict):
        return False
    shown = _number(display.get("value"))
    if shown is None:
        return False
    if shown == 0:
        return number != 0 or bool(unit)
    tier, recorded = _ladder_of(str(display.get("unit") or "")), _ladder_of(str(unit or ""))
    if tier is not None and recorded is not None and tier[0] == recorded[0]:
        if tier[3] > 0 and abs(shown) < 1:
            return True
        shown, number = shown * tier[1] ** tier[3], number * recorded[1] ** recorded[3]
    elif _printed(display.get("unit") or unit) != _printed(unit) or is_count(unit) or is_count(display.get("unit")):
        return False
    return number != 0 and abs(shown - number) > PRINT_OFF_SHARE * abs(number)


def spoken_number(value: Any, unit: str | None = None, display: Any = None, *, unit_key: Any = None,
                  exact: bool = False, precision: int | None = None) -> str:
    """Formats a value with its unit, preferring NG's own print; where that print hides the value, the recorded
    number is said stepped to its own size (6.1 W, never 0.0061 kW). A unit that only says 'count' is not said; a
    count NG declares whole (`precision` 0) is said whole ('about 4') unless `exact` (a threshold) needs its
    digits."""
    return _spoken(value, unit, display, unit_key=unit_key, exact=exact, precision=precision)[0]


def _spoken(value: Any, unit: str | None = None, display: Any = None, *, unit_key: Any = None, exact: bool = False,
            precision: int | None = None) -> tuple[str, bool]:
    """The words for a number, and whether they moved it into another unit than the one NG keeps it in."""
    number = _number(value)
    count = is_count(unit, unit_key) or is_count(display.get("unit") if isinstance(display, dict) else None)
    printed = isinstance(display, dict) and _number(display.get("value")) is not None
    if printed and not _gives_way(number, display, unit):
        shown_unit = "" if count else str(display.get("unit") or unit or "").strip()
        stepped = printable_unit(display.get("unit") or unit) != printable_unit(unit)
        return f"{display['value']} {shown_unit}".strip(), stepped
    if number is None:
        return "no value", False
    if not exact and said_whole(precision, unit, unit_key):
        return count_words(number), False
    recorded = "" if count else _printed(unit) if unit else ""
    said_unit = recorded
    if said_unit:
        number, said_unit = _scaled(number, said_unit)
    text = _rounded(number)
    return (f"{text} {said_unit}".strip() if said_unit else text), said_unit != recorded


def _zero_print_notes(data: Any, measure: MeasureRef) -> list[str]:
    """Flags when NG's display tier rounds non-zero values to 0 - a data disagreement worth surfacing, not hiding."""
    entries = _items(data)
    kept_set = data.get("set") if isinstance(data, dict) else None
    if isinstance(kept_set, dict):
        entries = entries + [kept_set]
    count, tiers, units = 0, [], []
    for entry in entries:
        pairs = [(entry.get("value"), entry.get("display"))]
        if isinstance(entry.get("values"), list) and isinstance(entry.get("displays"), list):
            pairs += list(zip(entry["values"], entry["displays"]))
        recorded = _unit_of(entry) or ""
        for value, display in pairs:
            tier = str(display.get("unit") or "").strip() if isinstance(display, dict) else ""
            if _reads_as_zero(_number(value), display) and tier and tier != recorded:
                count += 1
                tiers.append(tier)
                units.append(recorded)
    if not count:
        return []
    recorded_in = ", ".join(one for one in _unique(units) if one) or "its own unit"
    shown_in = ", ".join(_unique(tiers))
    return [f"NG's own display ({shown_in}) reads {count} non-zero value{'s' if count != 1 else ''} of "
            f"{_label(measure)} as 0. Each is said here from the number NG recorded in {recorded_in}, stepped to its "
            f"own size. The size of the recorded value and the unit NG displays it in ({shown_in}) disagree, so the "
            "value may be recorded in another unit than NG says; do not present it as certain, and do not compare it "
            "with other measures."]


def _unit_of(row: dict[str, Any]) -> str | None:
    return printable_unit(row.get("unit"), shortcut=row.get("unit_shortcut"))


def _key_of_unit(items: Iterable[dict[str, Any]], unit: Any) -> str | None:
    """NG's key of the printed unit, only if the key prints the same: a value NG already scaled is not scaled twice."""
    printed = printable_unit(unit)
    if printed is None:
        return None
    named = {unit_key_of(item.get("unit")) for item in items if _unit_of(item) == printed} | {unit_key_of(unit)}
    keys = {key for key in named if key is not None and printable_unit(key) == printed}
    return next(iter(keys)) if len(keys) == 1 else None


def _items(data: Any) -> list[dict[str, Any]]:
    """The rows of a door's answer: {items: [...]}, or a bare list."""
    if isinstance(data, dict):
        data = data.get("items")
    return [row for row in (data or []) if isinstance(row, dict)] if isinstance(data, list) else []


def _metadata(data: Any) -> dict[str, Any]:
    meta = data.get("metadata") if isinstance(data, dict) else None
    return meta if isinstance(meta, dict) else {}


def _listed(values: Iterable[Any]) -> str:
    values = [str(one) for one in values]
    head = ", ".join(values[:_NAMED_IN_TEXT])
    return head + (f" and {len(values) - _NAMED_IN_TEXT} more" if len(values) > _NAMED_IN_TEXT else "")


def _time_ms(stamp: Any) -> int | None:
    """Epoch ms from an ISO time, an interval's start, or an epoch number; None for anything else."""
    if isinstance(stamp, bool):
        return None
    if isinstance(stamp, (int, float)):
        number = int(stamp)
        return number if number >= 100_000_000_000 else number * 1000
    text = str(stamp or "").strip().split("/", 1)[0]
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



@dataclass(frozen=True)
class _Scope:
    """A set as NG names it in one call: a kind, narrowed by a class, platforms and one container."""

    kind: str
    class_: str | None = None
    platforms: tuple[str, ...] = ()
    container_id: str | None = None

    def door_scope(self, kind: str) -> dict[str, Any]:
        """The scope of the aggregate and distribution doors: no id list, NG finds the members itself."""
        scope: dict[str, Any] = {"kind": kind}
        if self.class_:
            scope["class"] = self.class_
        if self.platforms:
            scope["platforms"] = list(self.platforms)
        if self.container_id:
            scope["container"] = {"item_id": self.container_id}
        return scope

    def configuration_subjects(self, kind: str) -> list[dict[str, Any]] | None:
        """One subject per platform (the door takes one at a time); None for a set under a container."""
        if self.container_id:
            return None
        base: dict[str, Any] = {"subsystem": kind}
        if self.class_:
            base["class"] = self.class_
        return [{**base, "hw_type": platform} for platform in self.platforms] or [base]

    def grains(self) -> list[tuple[str, str]]:
        return [(platform, self.kind) for platform in self.platforms]


@dataclass
class _Target:
    """The set a tool reads. A set with a scope goes to NG's doors as that scope; only a set without one goes by
    its held ids."""

    how: str                                   # objects | selection | scope
    subject: dict[str, Any]                    # the argument as the model sent it
    item_ids: list[str] | None = None          # the held set in order, each once
    objects: list[ObjectRef] = field(default_factory=list)
    selection: Selection | None = None
    scope: _Scope | None = None
    kinds: list[str] = field(default_factory=list)
    platforms: list[str] = field(default_factory=list)
    grains: list[tuple[str, str]] = field(default_factory=list)
    known: dict[str, ObjectRef] = field(default_factory=dict)
    complete: bool = True
    notes: list[str] = field(default_factory=list)
    siblings: list[AlsoPlatform] = field(default_factory=list)  # left out by the read behind a held set
    relisted: Selection | None = None          # a held part of a listing, read whole as the listing's scope

    @property
    def named(self) -> bool:
        """True when the caller holds the members (object refs or a selection), whatever the doors are sent."""
        return self.item_ids is not None

    @property
    def by_ids(self) -> bool:
        """True when the doors get the held ids: the set has no scope NG could name it by."""
        return self.scope is None

    @property
    def scope_class(self) -> str | None:
        return self.scope.class_ if self.scope is not None else None

    @property
    def door_ids(self) -> list[str]:
        """Ids to blame in a refusal: the held ids, or a scope's container."""
        if self.scope is None:
            return list(self.item_ids or [])
        return [self.scope.container_id] if self.scope.container_id else []

    def result_subject(self, measure_refs: list[str]) -> Subject:
        if self.how == "objects":
            return Subject(object_refs=[one.ref for one in self.objects], measure_refs=measure_refs)
        if self.how == "selection":
            assert self.selection is not None
            return Subject(selection_ref=self.selection.ref, measure_refs=measure_refs)
        return Subject(scope=dict(self.subject["scope"]), measure_refs=measure_refs)

    def door_scope(self, kind: str) -> dict[str, Any]:
        """The set's scope when it has one, else the held ids on their platforms."""
        if self.scope is not None:
            return self.scope.door_scope(kind)
        scope: dict[str, Any] = {"kind": kind}
        if self.platforms:
            scope["platforms"] = list(self.platforms)
        scope["item_ids"] = list(self.item_ids or [])
        return scope

    def ref_of(self, item_id: str) -> str | None:
        held = self.known.get(item_id)
        return held.ref if held is not None else None


#: Reads that can measure a whole scope; without ordering/filter, the resulting set is that whole scope.
_MEASURING_TOOLS = ("read_metrics", "distribution", "read_properties")
_CUTTING_ARGS = ("ordering", "filter")


def _measured_scope(selection: Selection) -> dict[str, Any] | None:
    """The scope a selection is exactly the whole, unranked, unfiltered result of; None otherwise."""
    recipe = selection.recipe
    if recipe.tool not in _MEASURING_TOOLS or any(recipe.args.get(one) for one in _CUTTING_ARGS):
        return None
    subject = recipe.args.get("subject")
    scope = subject.get("scope") if isinstance(subject, dict) else None
    if not isinstance(scope, dict) or not scope.get("kind"):
        return None
    members = _unique(selection.item_ids)
    if (not selection.complete or not members or selection.total_count != len(members) or selection.filters
            or selection.narrowed is not None or selection.origin.derived_from):
        return None
    return dict(scope)


def _scope_of(tctx: ToolCtx, store: RefStore, scope: dict[str, Any], ng: NgClient | None = None) -> _Scope:
    """Resolves a scope argument to NG's scope; an unsettled container is refused before any read under it."""
    if scope.get("platform") and scope.get("platforms"):
        raise Refusal("malformed_request", "scope takes platform or platforms, not both.")
    platforms = _unique([scope["platform"]] if scope.get("platform") else list(scope.get("platforms") or []))
    container_id = None
    if scope.get("container_ref"):
        container_id = settled_container(tctx, store, scope["container_ref"], ng).item_id
    class_ = scope.get("class") or None
    meta = metadata_in_cache(tctx)
    if meta is not None:
        _check_scope_words(tctx, meta, scope, platforms, store, ng)
    if meta is not None and platforms:
        classes = scope_classes(meta, scope["kind"], platforms)
        if classes:
            # one class when the named platforms share it; none when they do not (each platform then says its own)
            class_ = next(iter(classes)) if len(classes) == 1 else None
    return _Scope(kind=scope["kind"], class_=class_, platforms=tuple(platforms), container_id=container_id)


def _check_scope_words(tctx: ToolCtx, meta: NgMetadata, scope: dict[str, Any], platforms: list[str],
                       store: RefStore | None = None, ng: NgClient | None = None) -> None:
    """The class, platforms and kind checked against the metadata the cache holds, so a word NG does not know is
    refused with the words that put it right before any read; NG is not asked for them (only a refused word the
    sentence writes as an object's name is looked up, once)."""
    def key(value: Any) -> str:
        return str(value or "").strip().lower()

    asked = [key(one) for one in platforms]
    listed = bool(asked) and all(one in meta.platforms for one in asked)
    # platforms NG lists say their own class (_scope_of), so a class word beside them is not checked
    class_ = "" if listed else key(scope.get("class"))
    try:
        check_scope_words(tctx, meta, class_, asked, single=bool(scope.get("platform")), ng=None, names=ng)
        if listed or not asked:
            covered = check_kind(tctx, meta, key(scope["kind"]), asked, class_ or None, ng=None)
            class_put_right(AskedScope(tctx, store), meta, scope, key(scope["kind"]), covered)
    except _CachedOnly.NotCached:
        return  # what the cache does not hold is left to NG's own check
    except NotInUse:
        raise
    except Refusal as exc:
        # refused here only with the words that put it right; else NG's own check says it
        if _put_right_said(exc):
            raise


def _put_right_said(exc: Refusal) -> bool:
    detail = exc.detail if isinstance(exc.detail, dict) else {}
    return bool(detail.get(SCOPE_PUT_RIGHT) or detail.get("platforms_like") or detail.get("kinds_like")
                or detail.get(OBJECT_NAMED) or detail.get("property_of"))


def _covered_platforms(tctx: ToolCtx, ng: NgClient, scope: _Scope) -> tuple[str, ...]:
    """Platforms a scope reaches: named platforms, or every platform NG's metadata lists for the kind; empty when
    metadata can't be read (nothing is guessed)."""
    if scope.platforms:
        return scope.platforms
    try:
        classes = scope_classes(ng_metadata(tctx, ng), scope.kind, (), scope.class_)
    except (NgError, Refusal):
        return ()
    return tuple(sorted(platform for found in classes.values() for platform in found))


def _selection_scope(tctx: ToolCtx, store: RefStore, selection: Selection) -> _Scope | None:
    """The scope a selection is exactly the objects of, or None when only its ids name it."""
    return _held_as_scope(tctx, store, selection, selection_scope(tctx, store, selection) or _measured_scope(selection))


def _relisted(tctx: ToolCtx, store: RefStore, selection: Selection, ng: NgClient | None) -> _Target | None:
    """A held part of a listing, read as the scope it was listed by: every member that listing gives now, no other."""
    words = relisted_scope(tctx, store, selection)
    scope = _held_as_scope(tctx, store, selection, words)
    if not words or scope is None:
        return None
    # the members beyond the held rows may be on platforms the held rows never showed
    covered = _covered_platforms(tctx, ng, scope) if ng is not None else scope.platforms
    target = _Target(how="scope", subject={"scope": words}, scope=scope, kinds=[scope.kind],
                     platforms=list(scope.platforms), grains=[(one, scope.kind) for one in covered],
                     known=_held_refs(tctx, store), relisted=selection)
    target.notes.append(f"{selection.ref} held only {len(_unique(selection.item_ids))} of its members, those among the "
                        "first rows of its listing, so it was read whole as the scope it was listed by: this answer "
                        f"covers every object NG lists in that scope now, not only the rows {selection.ref} holds (a "
                        f"draft over it does not name {selection.ref}).")
    return target


def _held_as_scope(tctx: ToolCtx, store: RefStore, selection: Selection,
                   words: dict[str, Any] | None) -> _Scope | None:
    if not words:
        return None
    try:
        scope = _scope_of(tctx, store, words)
    except Refusal:
        return None  # a container this thread no longer holds: the ids still name the set
    kinds = {one.kind.lower() for one in selection.grains}
    platforms = {one.platform.lower() for one in selection.grains}
    if kinds - {scope.kind.lower()} or (scope.platforms and platforms - {one.lower() for one in scope.platforms}):
        return None
    return scope


def _held_refs(tctx: ToolCtx, store: RefStore) -> dict[str, ObjectRef]:
    """The ref the owner holds for each item: the most settled one (confirmed, then determined), then the oldest."""
    held: dict[str, ObjectRef] = {}
    for ref in store.list_object_refs(tctx.call):
        best = held.get(ref.item_id)
        if best is None or _STATUS_RANK[ref.status] < _STATUS_RANK[best.status]:
            held[ref.item_id] = ref
    return held


def _unique(values: Iterable[Any]) -> list[Any]:
    """The values in the order first met, each once."""
    return list(dict.fromkeys(values))


def _target(tctx: ToolCtx, store: RefStore, subject: dict[str, Any], ng: NgClient | None = None, *,
            relist: bool = True) -> _Target:
    """The set a read's subject names; relist=False keeps a held part of a listing to the rows it holds."""
    ctx = tctx.call
    if "object_ref" in subject or "object_refs" in subject:
        refs = [subject["object_ref"]] if "object_ref" in subject else list(subject["object_refs"])
        objects = named_now(tctx, store, ng, [store.get_object_ref(ctx, ref) for ref in _unique(refs)])
        known: dict[str, ObjectRef] = {}
        for one in objects:
            known.setdefault(one.item_id, one)
        return _Target(how="objects", subject=subject, item_ids=list(known), objects=objects,
                       kinds=_unique(one.kind for one in objects), platforms=_unique(one.platform for one in objects),
                       grains=_unique((one.platform, one.kind) for one in objects), known=known)
    if "selection_ref" in subject:
        selection = store.get_selection(ctx, subject["selection_ref"])
        whole = None if selection.complete or not relist else _relisted(tctx, store, selection, ng)
        if whole is not None:
            return whole
        target = _Target(how="selection", subject=subject, item_ids=_unique(selection.item_ids), selection=selection,
                         scope=_selection_scope(tctx, store, selection),
                         kinds=_unique(one.kind for one in selection.grains),
                         platforms=_unique(one.platform for one in selection.grains),
                         grains=_unique((one.platform, one.kind) for one in selection.grains),
                         known=_held_refs(tctx, store), complete=selection.complete,
                         siblings=set_siblings(tctx, store, selection))
        if not selection.complete:
            target.notes.append(f"{selection.ref} is not the whole set it was asked for"
                                + (f" ({selection.note})" if selection.note else "") + "; neither is this answer.")
        return target
    scope = _scope_of(tctx, store, subject["scope"], ng)
    target = _Target(how="scope", subject=subject, scope=scope, kinds=[scope.kind], platforms=list(scope.platforms),
                     grains=scope.grains(), known=_held_refs(tctx, store))
    said = _classes_said(tctx, ng, scope) if ng is not None else None
    if said:
        target.notes.append(said)
    return target


def _classes_said(tctx: ToolCtx, ng: NgClient, scope: _Scope) -> str | None:
    """None when a class, platform or container already decides the set, or metadata can't be read."""
    if scope.platforms or scope.class_ or scope.container_id:
        return None
    try:
        meta = ng_metadata(tctx, ng)
    except (NgError, Refusal):
        return None
    return several_classes_said(meta, scope.kind, scope_classes(meta, scope.kind))


def _count_differs(target: _Target, counted: int | None) -> list[str]:
    """Notes when NG's count for a selection's scope differs from the count the selection was held with."""
    if target.selection is None or target.scope is None or counted is None:
        return []
    held = len(target.item_ids or [])
    if counted == held:
        return []
    return [f"The set held {held} object{'s' if held != 1 else ''} when it was made; it was read as the scope it is "
            f"({_scope_words(target.scope)}), and NG counts {counted} in that scope now. This answer is about the "
            f"{counted} NG counts now."]


def _scope_words(scope: _Scope) -> str:
    said = f"every {scope.kind}"
    if scope.platforms:
        said += f" on {', '.join(scope.platforms)}"
    if scope.container_id:
        said += " under the same container"
    return said


def _metric_of(tctx: ToolCtx, store: RefStore, ref: str) -> MeasureRef:
    measure = store.get_measure_ref(tctx.call, ref)
    if measure.measure_kind != "metric":
        # a domain fact the person is told, not a slip of the call
        raise Refusal("wrong_ref_kind", wrong_kind_sentence(measure), for_person=True,
                      next_step=f"{ref} is a configuration property with only its current value: read it with "
                                "read_properties. For a graph or a value over a period, offer a metric of the same "
                                "thing from capabilities (on this object, or with scope on the kind under it the "
                                "property is about) as a question (why missing_measure), or answer unavailable with "
                                "this refusal.")
    refused = not_used(tctx, measure.grain.platform, measure.grain.kind, measure.key, "metric")
    if refused is not None:
        raise refusal_for(tctx, None, refused, measure.label)
    if measure.key is None and not measure.unit:
        raise Refusal("unknown_measure", f"The measure {_label(measure)} names a family of metrics without a unit, "
                                         "so NG cannot tell which of them to read.",
                      next_step=f"{ref} names the metric family {measure.family} without a unit; take a measure from "
                                "capabilities.")
    return measure


def _label(measure: MeasureRef) -> str:
    return measure.label or measure.key or measure.family or measure.ref


def _own_words(measure: MeasureRef) -> list[set[str]]:
    """The words of the measure's key and of its label beyond its family word ('util' of cpu_util)."""
    family = set(words_of(measure.family))
    own = [{word for word in words_of(text) if len(word) >= 3} - family for text in (measure.key, measure.label)]
    return [one for one in own if one]


def _check_kind(target: _Target, measure: MeasureRef, ng: NgClient | None = None) -> str:
    """The kind the read runs on: the measure's own. Objects of another kind are refused by name, never skipped; one
    object that holds objects of the measure's kind is put right to them (_members_put_right)."""
    kind = measure.grain.kind
    if target.how == "objects":
        others = [one for one in target.objects if one.kind != kind]
        other = [f"{one.name} (of kind {one.kind})" for one in others]
    else:
        others = []
        other = [f"objects of kind {found}" for found in target.kinds if found != kind]
    if other:
        under = _members_put_right(ng, target, measure) if len(others) == 1 and len(target.objects) == 1 else None
        detail: dict[str, Any] = {"measure_kind": kind, "subject_kinds": target.kinds,
                                  "object_refs": [one.ref for one in others]}
        next_step = f"{measure.ref} is for {kind} only: take a measure of the other kind from capabilities."
        if under is not None:
            detail[PUT_RIGHT], counted = under
            next_step = (f"{measure.ref} is for {kind}: NG lists {counted} {kind} objects under {others[0].name}; read "
                         "them with the subject put right (a scope under it), and say that they were read, not "
                         f"{others[0].name} itself.")
        raise Refusal("unknown_measure", f"{_label(measure)} is a measure of {measure.grain.platform} {kind}; it "
                                         f"cannot be read on {_listed(other)}.",
                      detail=detail, next_step=next_step)
    return kind


def _members_put_right(ng: NgClient | None, target: _Target, measure: MeasureRef
                       ) -> tuple[dict[str, Any], int] | None:
    """One object of another kind that holds objects of the measure's kind (a cluster and its nodes): the subject put
    right to a scope under it, and how many NG lists there (4 Oct: a node's CPU sent for the cluster SIM -
    kubernetes, refused with no way on). None when NG lists none, or the count can't be read."""
    if ng is None or not target.objects:
        return None
    obj, platform, kind = target.objects[0], measure.grain.platform, measure.grain.kind
    subject = {"subsystem": kind, "hw_type": platform, "container": {"item_id": obj.item_id}}
    try:
        counted = _count_of(_items_call(ng, {"subject": subject, "count": True}, [], [obj.item_id]))
    except (NgError, Refusal):
        return None
    if not counted:
        return None
    return {"subject": {"scope": {"kind": kind, "platform": platform, "container_ref": obj.ref}}}, counted


def _measure_body(measure: MeasureRef, *, by_family: bool = False) -> dict[str, Any]:
    """The door's measure body: key, or family+unit when read by family or when there's no key."""
    if measure.key and not by_family:
        return {"metric": [measure.key]}
    return {"metric_family": measure.family, "unit": measure.unit}


def _read_by_family(tctx: ToolCtx, ng: NgClient, measure: MeasureRef, target: _Target) -> bool:
    """True for a multi-platform scope whose family stands for this exact measure; lets the door pick each
    platform's own key instead of missing ones."""
    scope = target.scope
    if scope is None or len(scope.platforms) == 1 or not (measure.key and measure.family and measure.unit):
        return False
    # the kind's own metrics first: usually held since the offer, while the platforms of a whole kind may need NG
    return (_family_reads_it(tctx, ng, measure) and len(_covered_platforms(tctx, ng, scope)) > 1
            and not _family_apart(measure, scope, tctx, ng))


def _family_apart(measure: MeasureRef, scope: _Scope, tctx: ToolCtx, ng: NgClient) -> bool:
    """The family door would read on some platform a key the catalogue says is not what another platform's key is
    (HCP LUN busy % beside used capacity %); a platform whose metrics NG cannot give keeps the door shut."""
    kind = measure.grain.kind
    picks = [(measure.grain.platform, str(measure.key))]
    for platform in _covered_platforms(tctx, ng, scope):
        if platform == measure.grain.platform:
            continue
        rows = _grain_metrics(tctx, ng, platform, kind)
        if rows is None:
            return True  # what the family would read there is unknown: read by key
        picked = _family_pick(rows, measure.family, measure.unit)
        if picked:
            picks.append((platform, picked))
    concepts = bound_concepts(tctx, kind, picks)
    return bool(concepts) and any(ruled_out(tctx, concepts, platform, key, kind) for platform, key in picks)


def _family_reads_it(tctx: ToolCtx, ng: NgClient, measure: MeasureRef) -> bool:
    """True when this measure is the only one of its family on the kind, or the kind's marked default - otherwise
    the family would read a different measure."""
    family = _family_rows(tctx, ng, measure.family, measure.grain.platform, measure.grain.kind,
                          class_=measure.grain.class_)
    return reads_its_family(family or [], measure.key, measure.family)


def _family_rows(tctx: ToolCtx, ng: NgClient, family: str | None, platform: str, kind: str, *,
                 class_: str | None = None) -> list[dict[str, Any]] | None:
    """Metrics of one grain in `family`; None when they can't be read (unknown, not assumed false)."""
    if not family:
        return []
    rows = _grain_metrics(tctx, ng, platform, kind, class_=class_)
    return None if rows is None else [row for row in rows if row.get("family") == family]


def _grain_metrics(tctx: ToolCtx, ng: NgClient, platform: str, kind: str, *,
                   class_: str | None = None) -> list[dict[str, Any]] | None:
    """NG's metrics of one grain; None when they can't be read (unknown, not assumed empty)."""
    try:
        own = class_ or ng_metadata(tctx, ng).class_of(platform)
        if not own:
            return None
        rows, _version = grain_measures(tctx, ng, Grain(class_=own, platform=platform, kind=kind), "metric")
    except (NgError, Refusal, _CachedOnly.NotCached):
        return None
    return rows


def _family_pick(rows: list[dict[str, Any]], family: str | None, unit: str | None) -> str | None:
    """The key NG's family door reads on a grain: the family's marked usual metric or its only one, in the unit."""
    members = [row for row in rows if family and row.get("family") == family]
    picked = [row for row in members if is_family_default(row)] or (members if len(members) == 1 else [])
    return picked[0]["key"] if len(picked) == 1 and picked[0].get("unit") == unit else None


def _same_measure(measure: MeasureRef, itself: dict[str, Any], own: list[dict[str, Any]],
                  rows: list[dict[str, Any]]) -> str | None:
    """The key that is this measure on another platform, by NG's metadata only: the metric NG gives the same capacity
    role, else the one of the same family and unit that the family reads there or that the measure's own words name;
    None when no single metric is."""
    alike = [row for row in rows if row.get("key") and row.get("unit") == itself.get("unit")]
    roles = itself.get("capacity_roles")
    found = [row for row in alike if roles and row.get("capacity_roles") == roles]
    if not found:
        members = [row for row in alike if itself.get("family") and row.get("family") == itself.get("family")]
        if reads_its_family(own, measure.key, measure.family):
            found = members if len(members) == 1 else [row for row in members if is_family_default(row)]
        else:
            # one of several in its family: only the member holding the words that set it apart there
            found = [row for row in members if any(words <= {word for text in (row["key"], row.get("label"),
                                                                                row.get("long_label"))
                                                              for word in words_of(text)}
                                                   for words in _own_words(measure))]
    return found[0]["key"] if len(found) == 1 else None


@dataclass(frozen=True)
class _EveryPlatform:
    """A kind asked without a platform, read on each platform recording it by the key that is the measure there."""

    keys: dict[str, str]
    left_out: tuple[str, ...]

    def body(self) -> dict[str, Any]:
        return {"metric": _unique(self.keys.values())}

    def said(self, measure: MeasureRef) -> str:
        return (f"The kind was asked without a platform, so each of {_listed(self.keys)} was read by its own metric "
                f"of {_label(measure)} (summary.measure.read_as_family).")

    def metadata(self, metadata: dict[str, Any]) -> dict[str, Any]:
        """The door's coverage without a platform's word that it lacks another platform's key; a platform left out
        keeps one row."""
        kept, seen = [], set()
        for row in metadata.get("coverage") or []:
            platform = row.get("platform") if isinstance(row, dict) else None
            if platform in self.keys:
                if row.get("reason") == "no_metric" and self.keys[platform] not in (row.get("keys") or []):
                    continue
            elif platform in seen:
                continue
            seen.add(platform)
            kept.append(row)
        return {**metadata, "coverage": kept}

    def series_said(self, measure: MeasureRef) -> str:
        others = [platform for platform in self.keys if platform != measure.grain.platform]
        return (f"Only {measure.grain.platform} was read: a series is read on its measure's own platform, and "
                f"{_listed(others)} keep{'s' if len(others) == 1 else ''} {_label(measure)} as well; read their "
                "series with each platform's own measure from capabilities, or say they were not read."
                + (f" {_listed(self.left_out)} keep no metric of it." if self.left_out else ""))


def _every_platform(tctx: ToolCtx, store: RefStore, measure: MeasureRef, target: _Target, *,
                    by_family: bool) -> _EveryPlatform | None:
    """The keys of one measure across the platforms a bare kind spans; None when the read as sent already reads every
    platform it can, a platform's metrics are not known, or one key would be read where it is not the measure."""
    scope = target.scope
    if (target.how not in ("scope", "selection") or scope is None or scope.platforms or scope.container_id
            or not (measure.key and measure.unit)):
        return None
    try:
        return _keys_of_every_platform(tctx, store, measure, scope, by_family=by_family)
    except _CachedOnly.NotCached:
        return None


def _keys_of_every_platform(tctx: ToolCtx, store: RefStore, measure: MeasureRef, scope: _Scope, *,
                            by_family: bool) -> _EveryPlatform | None:
    # only what NG's metadata already told this caller (the offer of the scope reads it): NG is not asked again
    held: Any = _CachedOnly()
    meta, covered = ng_metadata(tctx, held, include_listed=False), _covered_platforms(tctx, held, scope)
    metrics = {one: _grain_metrics(tctx, held, one, scope.kind,
                                   class_=measure.grain.class_ if one == measure.grain.platform else None)
               for one in dict.fromkeys([measure.grain.platform, *covered])}
    own = metrics[measure.grain.platform]
    itself = next((row for row in own or [] if row.get("key") == measure.key), None)
    if itself is None or len(covered) < 2 or any(metrics[one] is None for one in covered):
        return None
    asked = AskedScope(tctx, store)
    keys: dict[str, str] = {}
    left_out: list[str] = []
    recorded = {one: {str(row["key"]) for row in metrics[one] or [] if row.get("key")} for one in covered}
    for platform in covered:
        inside = asked.inside(meta, platform, scope.kind) is not False
        found = measure.key if measure.key in recorded[platform] else None
        if found is None and inside:
            alike = [row for row in metrics[platform] or [] if not concept_apart(
                tctx, scope.kind, (measure.grain.platform, str(measure.key)), (platform, str(row.get("key"))))]
            found = _same_measure(measure, itself, own or [], alike)
        if found and not inside:
            return None  # a platform the person did not name is never read by a wider call
        if found:
            keys[platform] = found
        elif inside:
            left_out.append(platform)
    # a key another platform's key's concept names as not it is left out (HCP LUN busy % beside used capacity %)
    concepts = bound_concepts(tctx, scope.kind, [(measure.grain.platform, str(measure.key)), *keys.items()])
    for platform, key in list(keys.items()):
        if ruled_out(tctx, concepts, platform, key, scope.kind):
            del keys[platform]
            left_out.append(platform)
    every = set(keys.values())
    if len(every) < 2 or any(recorded[one] & every != ({keys[one]} if one in keys else set()) for one in covered):
        return None
    if by_family and all(_family_pick(metrics[one] or [], measure.family, measure.unit) == key
                         for one, key in keys.items()):
        return None  # the family door reads these very keys already
    return _EveryPlatform(keys=keys, left_out=tuple(left_out))


def _family_not_used(tctx: ToolCtx, ng: NgClient, measure: MeasureRef, target: _Target) -> dict[str, Any] | None:
    """Explains why a multi-platform read used the measure's key instead of its family (family would read a
    different measure); None otherwise."""
    scope = target.scope
    if scope is None or len(scope.platforms) == 1 or not (measure.key and measure.family and measure.unit):
        return None
    family = _family_rows(tctx, ng, measure.family, measure.grain.platform, measure.grain.kind,
                          class_=measure.grain.class_)
    itself = [row for row in family or [] if row.get("key") == measure.key]
    if len(family or []) < 2 or not itself or is_family_default(itself[0]):
        return None  # the family reads this very measure there, or NG's metrics of the kind do not say
    if not scope.platforms and len(_covered_platforms(tctx, ng, scope)) < 2:
        return None  # one platform: a key read whatever the family says
    return {"family": measure.family,
            "why": f"NG lists {len(family)} metrics of the family {measure.family} on {measure.grain.platform} "
                   f"{measure.grain.kind} and {measure.key} is not the one it reads for the family there, so the "
                   "family would read another measure; it was read by its key"}


def _other_keys_said(tctx: ToolCtx, ng: NgClient, measure: MeasureRef, kind: str, coverage: Coverage) -> None:
    """For a platform missing the key: notes other metrics of the same family it has, without claiming any of them
    is this measure."""
    if not (measure.key and measure.family):
        return
    for one in coverage.platforms:
        if one.reason_code != "no_metric":
            continue
        family = _family_rows(tctx, ng, measure.family, one.platform, kind)
        keys = [str(row["key"]) for row in family or [] if row.get("key")]
        if keys:
            one.reason_code = "other_key"
            one.reason = (f"this platform does not record {measure.key}; it records other metrics of the family "
                          f"{measure.family} ({_listed(keys)}), and none of them was read: the read went by the key "
                          f"{measure.key}")


_STATISTIC_SAID = {"avg": "the average", "max": "the peak (highest sample)", "min": "the lowest sample"}
#: These args force one value per object (their statistic may default to average, unsaid).
_ONE_VALUE_ARGS = ("ordering", "filter", "set_aggregate", "compare_period")


_STATISTIC_WORDS = {"avg": "average", "max": "maximum", "min": "minimum", "last": "latest sample"}
#: How a threshold's statistic is said: what each object's window was tested by.
_TESTED_WORDS = {"avg": "average", "max": "peak", "min": "lowest", "last": "latest"}
#: A threshold with no statistic named tests the side of the window that can cross it (D1); eq has no side.
_UNNAMED_FILTER = {"gt": "max", "ge": "max", "lt": "min", "le": "min", "eq": "avg"}
_UNNAMED_SAID = {"max": "peak (the highest point of the window) \u2014 no statistic was read from the question; the average can be "
                        "asked for",
                 "min": "lowest point of the window \u2014 no statistic was read from the question; the average can be asked for",
                 "avg": "average \u2014 no statistic was read from the question"}
_TOTAL_SAID = {"max": "the total adds up each one's average; the limit was checked against each one's peak (the "
                      "highest point of the window) \u2014 no statistic was read from the question",
               "min": "the total adds up each one's average; the limit was checked against each one's lowest point "
                      "of the window \u2014 no statistic was read from the question"}


def _sample_of(raw_filter: dict[str, Any]) -> str | None:
    """any or every when the call speaks of single samples; the old any_sample of older callers says the same."""
    if raw_filter.get("sample") in ("any", "every"):
        return str(raw_filter["sample"])
    if isinstance(raw_filter.get("any_sample"), bool):
        return "any" if raw_filter["any_sample"] else "every"
    return None


def _sampled_statistic(raw_filter: dict[str, Any]) -> str | None:
    """The window statistic that single samples crossing the threshold come to: any above = the peak above."""
    sample = _sample_of(raw_filter)
    if sample is None:
        return None
    if raw_filter["op"] == "eq":
        raise Refusal("malformed_request", "a threshold equal to a value has no 'any' or 'every' sample; leave "
                                           "filter.sample out.")
    upward = raw_filter["op"] in ("gt", "ge")
    return "max" if upward == (sample == "any") else "min"


def _threshold_values(tctx: ToolCtx, asked: str | None, raw_filter: dict[str, Any]) -> tuple[str, str | None]:
    """The statistic a threshold tests, which is also the value shown: the one the question names (over any sample
    sent), the one single samples come to, or with none named the peak (the low for below) - said, with the average
    offered."""
    sampled = _sampled_statistic(raw_filter)
    said = statistics_in(tctx.sentence) if tctx.sentence else []
    if said:
        if asked is not None and asked not in said:
            raise Refusal("malformed_request", f"The question tests {_STATISTIC_SAID.get(said[0], said[0])} over "
                                               f"the window, but values {asked} was asked.",
                          detail={"said": said, "sent": asked, "why": "other_statistic"},
                          next_step=f"Send values {said[0]}, the statistic the question names.")
        return asked or (sampled if sampled in said else said[0]), None
    if sampled is not None:
        return asked or sampled, None
    if asked is not None:
        return asked, (f"{_STATISTIC_WORDS.get(asked, asked)} \u2014 no statistic was read from the question" if tctx.sentence
                       else None)
    unnamed = _UNNAMED_FILTER[raw_filter["op"]]
    return unnamed, _UNNAMED_SAID[unnamed]


def _total_values(tctx: ToolCtx, args: dict[str, Any], tested: str, note: str | None) -> tuple[str, str | None]:
    """What a set total with a threshold adds up: the average unless a statistic is named or sent, since peaks added
    up never happened at one time. The threshold keeps testing `tested`."""
    named = statistics_in(tctx.sentence) if tctx.sentence else []
    if args.get("values") or named or tested not in _TOTAL_SAID:
        return tested, note
    return "avg", _TOTAL_SAID[tested]


def _values_mode(tctx: ToolCtx, args: dict[str, Any], period: Any,
                 target: _Target | None = None) -> tuple[str, str | None]:
    """The statistic to read for one value per object; never defaults silently - a plain read of drawable objects
    with none named is refused toward read_series instead."""
    asked = args.get("values")
    if isinstance(period, LatestPeriod):
        if asked not in (None, "last"):
            raise Refusal("malformed_request", f"period latest reads the newest sample (values last); for {asked} "
                                               "over a window send a calendar or rolling period.")
        return "last", None
    if args.get("filter") and not (args.get("ordering") or args.get("compare_period")):
        return _threshold_values(tctx, asked, args["filter"])
    plain = not any(args.get(one) for one in _ONE_VALUE_ARGS)
    said = statistics_in(tctx.sentence) if tctx.sentence and plain else []
    if said:
        if asked is None:
            return said[0], None
        if asked not in said:
            raise Refusal("malformed_request", f"The question asks for {_STATISTIC_SAID.get(said[0], said[0])} over "
                                               f"the window, but values {asked} was asked.",
                          detail={"said": said, "sent": asked, "why": "other_statistic"},
                          next_step=f"Send values {said[0]}, the statistic the question names.")
        return asked, None
    if not plain:
        return asked or "avg", None
    drawable = (target is not None and target.how in ("objects", "selection") and target.item_ids is not None
                and 0 < len(target.item_ids) <= MAX_SERIES_OBJECTS)
    # whichever statistic the call sends, none was named: one number is read as sent and said as assumed
    if tctx.sentence and drawable and not note_as_sent("course_asked"):
        raise Refusal("malformed_request", "No statistic of the window (average, peak, lowest) was read from the "
                                           "question, so it reads as asking for the course over the window, not one "
                                           "number for it.",
                      detail={"said": [], "sent": asked, "why": "course_asked"},
                      next_step="Read the course with read_series for the same subject, measure_ref and period (its "
                                "answer also says the average and the peak). When the person named a statistic in "
                                "their own words (in any language), send this read_metrics call again as it is.")
    values = asked or "avg"
    # the person named no statistic: whatever stands in - the average, or one the assistant chose - is said as that
    if tctx.sentence or asked is None:
        return values, f"{_STATISTIC_WORDS.get(values, values)} \u2014 no statistic was read from the question"
    return values, None


def _window(tctx: ToolCtx, period: Any, *, steps: bool = False, hours: bool = False, rate_per: str | None = None) -> Window:
    """Only a step-based read (`steps=True`) accepts a period with a step, and only a read that keeps hours of each day (`hours=True`) one with hours; others refuse them.
    `rate_per`: the read computes a rate per that unit (a trend per week), so the unit in the sentence is no step."""
    check_period_mismatch(period, tctx.sentence, timezone=tctx.call.timezone, now_ms=tctx.now_ms(), rate_per=rate_per)
    return window_of(period, timezone=tctx.call.timezone, now_ms=tctx.now_ms(), steps=steps, hours=hours)


def _seconds(window: Window) -> tuple[int, int]:
    start, end = window.from_ // 1000, window.to // 1000
    return start, max(end, start + 1)


def _as_used(window: Window, start_s: Any, end_s: Any, *, bucket_minutes: int | None = None) -> Window:
    """The window with the bounds the door says it used (epoch seconds), when it says them."""
    start, end = _number(start_s), _number(end_s)
    if start is None or end is None or end <= start:
        start, end = _seconds(window)
    return Window(kind=window.kind, label=window.label, from_=int(start) * 1000, to=int(end) * 1000,
                  timezone=window.timezone, note=window.note,
                  bucket_minutes=bucket_minutes if bucket_minutes is not None else window.bucket_minutes
                  ).in_hours(window.hours)


def _door_bounds(metadata: dict[str, Any], index: int) -> tuple[Any, Any]:
    """The bounds (epoch seconds) of one window as the aggregate door reported them in metadata.windows."""
    used = [one for one in (metadata.get("windows") or []) if isinstance(one, dict)]
    if index < len(used):
        return used[index].get("start"), used[index].get("end")
    return None, None


def _post(ng: NgClient, path: str, body: Any, *, ids: Iterable[str] = ()) -> Any:
    """One door call; an NG error becomes the refusal it means for the asked ids (403 = lost access, 404 = gone)."""
    try:
        return ng.post(path, body)
    except NgError as exc:
        raise exc.refusal(asked_ids=ids) from exc


def _turn_seq(tctx: ToolCtx) -> int:
    # an MCP call has no turn; its refs still need a number to hang their origin on
    return tctx.call.turn_seq or 1



#: The parts of what a read asks that decide what its answer is about, in the order a refusal names them.
QUESTION_PARTS = ("period", "compare_period", "values", "ordering", "filter", "set_aggregate")


@dataclass
class _Question:
    """What one read asks NG, used to detect repeat/changed questions after a failure."""

    tool: str
    measure_ref: str
    item_ids: frozenset[str] | None            # a set sent by its ids; None for a set sent as a scope
    grains: frozenset[tuple[str, str]]         # (platform, kind); the platform is "" where a scope names none
    parts: dict[str, str | None]
    said: dict[str, str]
    scope: str | None = None                   # the scope NG was sent, one key whoever held the set


@dataclass
class _Failed:
    question: _Question
    code: str
    message: str


#: Failures per turn, keyed by the turn's tool context so entries are freed when the turn ends (see weakref.finalize below).
_FAILED_IN_TURN: dict[int, list[_Failed]] = {}


def _canonical(value: Any) -> str | None:
    return None if value is None else json.dumps(value, sort_keys=True, ensure_ascii=False, default=str)


def _objects_words(target: _Target) -> str:
    if target.selection is not None:
        return f"the {len(target.item_ids or [])} objects of {target.selection.ref}"
    if target.named and target.how != "scope":
        count = len(target.item_ids or [])
        return f"{count} named object{'s' if count != 1 else ''}"
    kind = target.kinds[0] if target.kinds else "object"
    return f"every {kind}" + (f" on {', '.join(target.platforms)}" if target.platforms else "")


def _question(tool_name: str, measure: MeasureRef, target: _Target, args: dict[str, Any], *, window: Window,
              compare_window: Window | None = None, values: str | None = None,
              statistic: str | None = None) -> _Question:
    ordering, raw_filter, total = args.get("ordering"), args.get("filter"), args.get("set_aggregate")
    compare = args.get("compare_period")
    by = measure.key or f"{measure.family} [{measure.unit}]"
    parts = {
        "period": _canonical(parse_period(args["period"]).to_json()),
        "compare_period": _canonical(parse_period(compare).to_json()) if compare else None,
        "values": values,
        "ordering": _canonical({**ordering, "by": by}) if ordering else None,
        "filter": _canonical({**raw_filter, "on": by}) if raw_filter else None,
        "set_aggregate": total or None,
    }
    said = {
        "period": window.label,
        "compare_period": compare_window.label if compare_window is not None else "no second period",
        "values": values or "every sample",
        "ordering": (f"ranking: the {ordering['limit']} {_order_label(ordering, measure, values or 'avg')}"
                     if ordering else "no ranking"),
        "filter": (_filter_words(raw_filter, measure, values or "avg",
                                 statistic or _filter_statistic(raw_filter, values or "avg", compared=bool(compare)))
                   if raw_filter else "no filter"),
        "set_aggregate": f"set total: {total}" if total else "no set total",
        "objects": _objects_words(target),
    }
    # a set sent as a scope is that scope regardless of who holds it, so it's keyed and grained by what NG was sent
    if target.scope is not None:
        grains = {(platform, target.scope.kind) for platform in target.scope.platforms} or {("", target.scope.kind)}
        scope_key = _canonical(target.scope.door_scope(target.scope.kind))
    else:
        grains = {(platform or "", kind) for platform, kind in target.grains}
        grains |= {("", kind) for kind in target.kinds if not any(one[1] == kind for one in grains)}
        scope_key = None
    return _Question(tool=tool_name, measure_ref=measure.ref,
                     item_ids=frozenset(target.item_ids or ()) if target.by_ids else None,
                     grains=frozenset(grains), parts=parts, said=said, scope=scope_key)


def _same_objects(first: _Question, second: _Question) -> bool:
    """True when two reads share an object: by id for named sets, else by platform and kind."""
    if first.item_ids is not None and second.item_ids is not None:
        return bool(first.item_ids & second.item_ids)
    return any(kind == other_kind and (not platform or not other or platform == other)
               for platform, kind in first.grains for other, other_kind in second.grains)


def _same_set(first: _Question, second: _Question) -> bool:
    return first.item_ids == second.item_ids and first.grains == second.grains and first.scope == second.scope


def _same_read(first: _Question, second: _Question) -> bool:
    """True when two reads are one and the same: tool, measure and exactly the same objects."""
    return first.tool == second.tool and first.measure_ref == second.measure_ref and _same_set(first, second)


def _of_the_whole_set(question: _Question) -> bool:
    """True for a ranking, filter or set total - a question about the whole set, not per-object values."""
    return any(question.parts[part] for part in ("ordering", "filter", "set_aggregate"))


def _changed_parts(before: _Question, now: _Question) -> list[str]:
    # the series door has no statistic of its own, so a statistic is compared only between reads that both have one
    return [part for part in QUESTION_PARTS
            if not (part == "values" and (before.parts[part] is None or now.parts[part] is None))
            and before.parts[part] != now.parts[part]]


def _hold_to_failed(tctx: ToolCtx, question: _Question) -> None:
    """Refuses before asking NG, when this turn already failed on the same or a rephrased question."""
    for failed in _FAILED_IN_TURN.get(id(tctx), ()):
        before = failed.question
        if not _same_objects(before, question):
            continue
        changed = _changed_parts(before, question)
        if _of_the_whole_set(before) and not _same_set(before, question):
            changed = ["objects", *changed]
        # fewer of the same objects asked in the same form is still the asked question, only for fewer of them
        again = not changed and _same_read(before, question)
        if not changed and not again:
            continue
        shown = changed or ["period"]
        raise Refusal(failed.code, failed.message, detail={
            "not_asked": ("NG was not asked: NG failed on this question earlier in this turn, and this read asks it "
                          + ("again." if again else "in another form: " + ", ".join(shown) + ".")),
            "failed_in_this_turn": {"tool": before.tool, **{part: before.said[part] for part in shown}},
            "this_read": {"tool": question.tool, **{part: question.said[part] for part in shown}},
            "changed": changed,
            "final_for_this_turn": True,
            "what_it_means": FINAL_FOR_TURN_SAYS,
        })


def _remember_failed(tctx: ToolCtx, question: _Question, refusal: Refusal) -> None:
    key = id(tctx)
    kept = _FAILED_IN_TURN.get(key)
    if kept is None:
        try:
            weakref.finalize(tctx, _FAILED_IN_TURN.pop, key, None)
        except TypeError:
            return  # a context whose end cannot be followed keeps nothing, rather than something that may go stale
        kept = _FAILED_IN_TURN.setdefault(key, [])
    kept.append(_Failed(question=question, code=refusal.code, message=refusal.message))


def _ask_once(tctx: ToolCtx, question: _Question, ng: NgClient, path: str, body: Any, *,
              ids: Iterable[str] = ()) -> Any:
    """A door call that remembers NG failures for the turn, so the same question isn't asked again in any form."""
    _hold_to_failed(tctx, question)
    try:
        return ng.post(path, body)
    except NgError as exc:
        refusal = exc.refusal(asked_ids=ids)
        if refusal.code in NG_FAILED_CODES:
            _remember_failed(tctx, question, refusal)
        raise refusal from exc



COVERAGE_CODES = ("no_metric", "no_family", "ambiguous", "unit")


def _coverage(metadata: dict[str, Any], kind: str) -> tuple[Coverage, list[str]]:
    platforms: list[CoveragePlatform] = []
    unmeasured: list[str] = []
    for row in metadata.get("coverage") or []:
        if not isinstance(row, dict) or not row.get("platform"):
            continue
        code = row.get("reason")
        # "unit" with a key means read-in-its-own-unit; without a key it means a family read in another unit, not read at all
        read_in_own_unit = code == "unit" and isinstance(row.get("key"), str) and bool(row.get("key"))
        status = ("covered" if code in (None, "") or read_in_own_unit
                  else "ambiguous" if code == "ambiguous" else "skipped")
        reason = _coverage_reason(row) if code else None
        # the door's own code, said to the person in their words; a code the door did not give is not guessed
        reason_code = (str(code) if code in COVERAGE_CODES else "other") if code else None
        platforms.append(CoveragePlatform(platform=str(row["platform"]), kind=kind, status=status, reason=reason,
                                          key=row.get("key") if isinstance(row.get("key"), str) else None,
                                          reason_code=reason_code))
        count = _number(row.get("items_count"))
        if status != "covered" and (count is None or count > 0):
            unmeasured.append(str(row["platform"]))
    return Coverage(platforms=platforms), _unique(unmeasured)


def _coverage_reason(row: dict[str, Any]) -> str:
    code = str(row.get("reason"))
    keys = f" (keys: {_listed(row['keys'])})" if isinstance(row.get("keys"), list) and row["keys"] else ""
    if code == "unit" and not (isinstance(row.get("key"), str) and row["key"]):
        # a family read in a unit the platform's metric of the family is not in: NG did not read the platform
        said = f"its metric of this family{keys} is in another unit and was not read"
        keys = ""
    else:
        said = {
            "no_metric": "this platform does not record the asked metric",
            "no_family": "this platform has no metric of this family",
            "ambiguous": "several metrics of this family fit here",
            "unit": "the metric could not be read in the asked unit and answers in its own",
        }.get(code, code)
    said += keys
    if isinstance(row.get("available"), list) and row["available"]:
        said += f"; it records: {_listed(row['available'])}"
    if row.get("message"):
        said += f"; {row['message']}"
    return said


def _asked_count(target: _Target, metadata: dict[str, Any]) -> int | None:
    """How many objects the read addressed: the ids sent, or what the door counted per platform for a scope."""
    if target.by_ids:
        return len(target.item_ids or [])
    counts: dict[str, int] = {}
    for row in metadata.get("coverage") or []:
        if isinstance(row, dict) and row.get("platform") is not None and _number(row.get("items_count")) is not None:
            counts[str(row["platform"])] = max(counts.get(str(row["platform"]), 0), int(row["items_count"]))
    return sum(counts.values()) if counts else None


def _metric_rows(data: Any, target: _Target, *, compare: bool, precision: int | None = None) -> list[dict[str, Any]]:
    """One row per object from the door's answer, in its order. A null value stays null."""
    rows: list[dict[str, Any]] = []
    for item in _items(data):
        item_id = str(item.get("item_id") or "")
        if not item_id:
            continue
        unit = _unit_of(item)
        if compare:
            pair = item.get("values") if isinstance(item.get("values"), list) else []
            pair = (list(pair) + [None, None])[:2]
            shows = item.get("displays") if isinstance(item.get("displays"), list) else []
            shows = (list(shows) + [None, None])[:2]
            value, second = _number(pair[0]), _number(pair[1])
        else:
            value, second, shows = _number(item.get("value")), None, [item.get("display"), None]
        held = (list(item["values"]) + [None, None])[:2] if compare and isinstance(item.get("values"), list) else [
            item.get("value"), None]
        row = {"item_id": item_id, "object_ref": target.ref_of(item_id), "name": item.get("label"),
               "platform": item.get("hw_type"), "kind": item.get("subsystem"), "parent": item.get("parent"),
               "key": item.get("contributed_key"), "unit": unit, "value": value,
               "text": spoken_number(value, unit, shows[0], unit_key=item.get("unit"), precision=precision)}
        if compare:
            row["compare_value"] = second
            row["compare_text"] = spoken_number(second, unit, shows[1], unit_key=item.get("unit"),
                                                precision=precision)
        if invalid_value(held[0]):
            row["no_value_reason"] = NO_VALID_VALUE
        if compare and invalid_value(held[1]):
            row["compare_no_value_reason"] = NO_VALID_VALUE
        rows.append(row)
    return rows


def _compared_without_rows(ng: NgClient, body: dict[str, Any], windows: tuple[Window, Window], target: _Target,
                           measure: MeasureRef) -> Refusal | None:
    """A read of two periods that NG answered without a single row: each period is read once alone, so the answer
    says which of them holds no value (last month's first days lying before NG's samples) - never that the objects
    have no values at all (4 Oct: "no Used for the VMAX pools this month" while this month had them). None when both
    periods or neither have values, or a read fails: NG's own empty answer stands."""
    held: list[int] = []
    for one in windows:
        alone = {key: value for key, value in body.items() if key not in ("windows", "ordering")}
        alone["start"], alone["end"] = one.from_, one.to
        try:
            data = ng.post(AGGREGATE_PATH, alone)
        except NgError:
            return None
        held.append(sum(1 for row in _metric_rows(data, target, compare=False) if row["value"] is not None))
    if all(held) or not any(held):
        return None
    label = _label(measure)
    with_values = [(one, count) for one, count in zip(windows, held) if count]
    without = [one for one, count in zip(windows, held) if not count]
    return Refusal("unsupported",
                   f"NG has no {label} for these objects in {without[0].label}, so no change between the two periods "
                   f"can be computed; {with_values[0][0].label} has values for {with_values[0][1]} of them.",
                   detail={"values_in": {one.label: count for one, count in zip(windows, held)}},
                   next_step=f"Read {with_values[0][0].label} alone (a change within it is compare_period "
                             "{kind: start_to_end}) when that answers the question; never say that the objects have "
                             f"no {label} in {with_values[0][0].label}.")


#: The summary field of a read that found no value at all of a metric NG declares for other kinds of the platform
#: too: each such kind with NG's label.
KEPT_ON_OTHER_KINDS = "kept_on_other_kinds"


def _kept_on_other_kinds(tctx: ToolCtx, ng: NgClient, measure: MeasureRef) -> list[dict[str, str]]:
    """The other kinds of the measure's platform whose NG metadata declares the same metric key (NG declares Paging
    'Usage Device' for the Linux Server and keeps its samples on the server's Paging Device objects): read when a
    read found no value at all, so its empty answer names where else NG keeps the metric. [] when none does or the
    metadata can't be read."""
    platform, kind = measure.grain.platform, measure.grain.kind
    if measure.measure_kind != "metric" or not platform or not kind or not measure.key:
        return []
    try:
        meta = ng_metadata(tctx, ng)
        return [{"kind": other, "label": meta.view.kind_label(platform, other) or other}
                for other in meta.kind_keys(platform) if other != kind
                and any(row.get("metric") == measure.key for row in meta.view.metrics(platform, other))]
    except (NgError, Refusal):
        return []


def kept_on_other_kinds_note(meta_name: str, label: str, kind_label: str, others: list[dict[str, str]]) -> str:
    kinds = ", ".join(f"{one['label']} ({one['kind']})" for one in others)
    return (f"No value of {label} was read for these {kind_label} objects, and NG declares {label} for other kinds of "
            f"{meta_name} too: {kinds}. When the question is about those parts of the object, list them under it "
            "(relations, direction children, with that kind) and read the measure capabilities gives for their kind; "
            f"never say that NG has no {label} for it.")


def _door_parents(items: Iterable[dict[str, Any]]) -> dict[str, Hit]:
    """The objects of the door's answer as NG named them, by id: those whose row carried their page (ui_path, a null
    included) and those whose parent the door named by id, not just by name (name-only parents stay plain text)."""
    out: dict[str, Hit] = {}
    for item in items:
        hit = hit_of(item)
        if hit is not None and (hit.ui_path_sent or (hit.parent_id and hit.parent_name)):
            out[hit.item_id] = hit
    return out


def _with_display(tctx: ToolCtx, ng: NgClient, rows: list[dict[str, Any]], target: _Target,
                  parents: dict[str, Hit] | None = None) -> NgMetadata | None:
    """Adds NG's display labels/page path to each row in place, and a linked parent cell where the door named the
    parent by id; answers the metadata the labels came from."""
    meta = labels_source(tctx, ng) if rows else None
    for row in rows:
        platform, kind, item_id = row.get("platform"), row.get("kind"), row.get("item_id")
        if not (isinstance(platform, str) and isinstance(kind, str) and isinstance(item_id, str)):
            continue
        held = target.known.get(item_id)
        named = (parents or {}).get(item_id)
        # the page NG's row gave the object, a null included (NG has none), over a page it gave before
        row.update(display_fields(meta, class_=(held.class_ if held is not None else None) or target.scope_class,
                                  platform=platform, kind=kind, item_id=item_id,
                                  hit=named if named is not None and named.ui_path_sent else None))
        cell = parent_cell(named, meta) if named is not None else None
        if cell is not None:
            row["parent_cell"] = cell
    return meta


def _without_value(rows: list[dict[str, Any]], *, compare: bool) -> list[str]:
    fields = ("value", "compare_value") if compare else ("value",)
    return _unique(row["item_id"] for row in rows if all(row.get(name) is None for name in fields))


def _missing(target: _Target, rows: list[dict[str, Any]], without_value: list[str], *, narrowed: bool) -> list[str]:
    """Ids without a value; under a ranking/filter, an id with no row was excluded on purpose, not missing."""
    missing = list(without_value)
    if target.named and not narrowed:
        answered = {row["item_id"] for row in rows}
        missing += [one for one in target.item_ids or [] if one not in answered]
    return _unique(missing)


def _page_row(row: dict[str, Any]) -> dict[str, Any]:
    """Strips the raw id, display-only fields and empty refs before the model sees a row."""
    return {key: value for key, value in row.items()
            if key != "item_id" and key not in DISPLAY_FIELDS and not (key == "object_ref" and value is None)}


def _also_platforms(tctx: ToolCtx, ng: NgClient, target: _Target, kind: str | None) -> list[AlsoPlatform]:
    """Sibling platforms of the same family left out of the scope (e.g. veeam without veeambr) that do record this
    kind, or left out by the read behind a held set."""
    if target.how == "selection":
        return list(target.siblings)
    if target.how != "scope" or not target.platforms:
        return []
    asked = set(target.platforms)
    if not any(asked & set(members) for members in tctx.catalog.platform_families().values()):
        return []
    container_id = target.scope.container_id if target.scope is not None else None
    try:
        return also_platforms(tctx, ng_metadata(tctx, ng), list(target.platforms), kind, ng=ng,
                              container_id=container_id)
    except (NgError, Refusal):
        return []


def _grain_counts(rows: Iterable[dict[str, Any]], scope_class: str | None) -> list[GrainCount]:
    counts: dict[tuple[str, str], int] = {}
    for row in rows:
        platform, kind = row.get("platform"), row.get("kind")
        if platform and kind:
            counts[(str(platform), str(kind))] = counts.get((str(platform), str(kind)), 0) + 1
    return [GrainCount(class_=scope_class, platform=platform, kind=kind, count=count)
            for (platform, kind), count in counts.items()]



def _listed_ref(tctx: ToolCtx, store: RefStore, *, item_id: str, name: Any, platform: Any, kind: Any,
                class_: str | None, from_ref: str | None, verified_by: str) -> ObjectRef | None:
    """A ref for an object NG just listed; None when the answer lacks what a ref needs."""
    if not (isinstance(name, str) and name and isinstance(platform, str) and platform and isinstance(kind, str)
            and kind):
        return None
    now = tctx.now_ms()
    try:
        ref = ObjectRef(ref=store.allocate_ref(tctx.call, "o"), item_id=item_id, class_=class_, platform=platform,
                        kind=kind, name=name, parent=None, verified_by=verified_by, verified_at=now,
                        status="determined", candidates_found=1,
                        origin=Origin(turn_seq=_turn_seq(tctx), how="listed", phrase=None, from_ref=from_ref,
                                      matched_words=None),
                        access_checked_at=now)
    except ValueError:
        return None  # a platform or kind key NG spelled in a way a ref cannot hold
    store.put_object_ref(tctx.call, ref)
    return ref


def _recipe(tctx: ToolCtx, tool_name: str, args: dict[str, Any], window: Window | None) -> Recipe:
    period = args.get("period")
    return Recipe(tool=tool_name, args=dict(args), window=window,
                  period_asked=parse_period(period) if period is not None else None,
                  catalog_version=tctx.catalog.catalog_version())


def _selection(tctx: ToolCtx, store: RefStore, *, ref: str, target: _Target, recipe: Recipe,
               rows: list[dict[str, Any]], order: Order, filters: list[Filter], complete: bool,
               narrowed: Narrowed | None, coverage: Coverage | None, result_ref: str,
               note: str | None) -> Selection:
    derived = [target.selection.ref] if target.selection is not None else []
    selection = Selection(
        ref=ref, recipe=recipe, item_ids=_unique(row["item_id"] for row in rows),
        grains=_grain_counts(rows, target.scope_class), order=order, filters=filters, complete=complete,
        total_count=len(_unique(row["item_id"] for row in rows)), note=note, narrowed=narrowed, coverage=coverage,
        origin=SelectionOrigin(turn_seq=_turn_seq(tctx), phrase=None, operation="tool", derived_from=derived),
        related_to=RelatedTo(ref=derived[0], relation="narrowed_from") if derived else None,
        result_ref=result_ref, created_at=tctx.now_ms())
    store.put_selection(tctx.call, selection)
    return selection


def _store_result(tctx: ToolCtx, store: RefStore, *, ref: str, tool_name: str, recipe: Recipe, subject: Subject,
                  shape: str, columns: list[Column], data: Any, summary: dict[str, Any], window: Window | None,
                  values_mode: str | None, empty: EmptyMeaning | None, narrowed: Narrowed | None,
                  coverage: Coverage | None, missing: list[str], complete: bool, row_count: int = 0,
                  point_count: int = 0, series_count: int = 0, latest_sample_at: int | None = None,
                  also: list[AlsoPlatform] | None = None) -> Result:
    now = tctx.now_ms()
    result = Result(ref=ref, tool=tool_name, recipe=recipe, subject=subject, shape=shape, columns=columns,
                    row_count=row_count, point_count=point_count, series_count=series_count, summary=summary,
                    window=window, values_mode=values_mode, empty=empty, narrowed=narrowed, coverage=coverage,
                    also_platforms=list(also or []), missing_ids=missing, complete=complete,
                    freshness=Freshness(read_at=now, latest_sample_at=latest_sample_at), data=pending_data(now),
                    reloaded_from=None, created_at=now)
    return store.put_result(tctx.call, result, data)


def _object_columns() -> list[Column]:
    # the parent names an object of NG: a link where the door named it by its id, its name otherwise
    return [Column(key="name", label="Object", kind="text"), Column(key="platform", label="Platform", kind="text"),
            Column(key="kind", label="Kind", kind="text"), Column(key="parent", label="Parent", kind="link")]


def _measure_summary(measure: MeasureRef) -> dict[str, Any]:
    # NG's key of the unit in unit, the short form a person reads beside it
    out: dict[str, Any] = {"ref": measure.ref, "label": _label(measure), "unit": measure.unit,
                           "unit_shortcut": printable_unit(measure.unit, shortcut=measure.shortcut)}
    if measure.key:
        out["key"] = measure.key
    else:
        out["family"] = measure.family
    return out


def _read_as_family(measure: MeasureRef, metadata: dict[str, Any]) -> dict[str, Any]:
    """The family/unit sent and the key NG picked per platform; platforms with no key chosen or no objects are left
    out."""
    keys: dict[str, str] = {}
    for row in metadata.get("coverage") or []:
        if not isinstance(row, dict) or row.get("reason") or not isinstance(row.get("key"), str):
            continue
        if row.get("platform") and _number(row.get("items_count")) != 0:
            keys.setdefault(str(row["platform"]), row["key"])
    return {"family": measure.family, "unit": measure.unit, "keys_by_platform": keys}


#: Said once when XorMon cut a ranking by numbers in several units of one family.
MIXED_CUT = ("XorMon gives {label} in several units and picked these objects by their numbers before they were "
             "put into one unit, so the top {shown} may leave out an object that belongs in it.")


def _in_one_unit_order(rows: list[dict[str, Any]], direction: str
                       ) -> tuple[list[dict[str, Any]], Callable[[dict[str, Any]], Any] | None]:
    """Rows NG ordered by raw numbers in several units of one family (bytes and gibibytes), ordered by their value
    in one unit, and the reader of that value (None when NG's order stands: one unit, another family, or a valued
    row without a unit); rows without a value stay last."""
    valued = [row for row in rows if _number(row.get("value")) is not None]
    units = list(dict.fromkeys(str(row.get("unit") or "") for row in valued))
    output = output_unit_of(units[0]) if len(units) > 1 and all(units) else None
    factors = {unit: conversion_from(unit, output) for unit in units} if output is not None else {}
    if not factors or any(one is None for one in factors.values()):
        return rows, None

    def in_one_unit(row: dict[str, Any]) -> Any:
        number = _number(row.get("value"))
        factor = factors.get(str(row.get("unit") or ""))
        return convert(number, factor) if number is not None and factor is not None else None

    rest = [row for row in rows if _number(row.get("value")) is None]
    return sorted(valued, key=in_one_unit, reverse=direction == "desc") + rest, in_one_unit


def _answer_unit(rows: list[dict[str, Any]], measure: MeasureRef, *,
                 ranked: bool = False) -> tuple[str | None, str | None]:
    """The answer's unit, or None plus an explanatory note when NG mixed units across rows."""
    by_unit: dict[str, list[str]] = {}
    for row in rows:
        if row.get("unit"):
            unit = _printed(row["unit"])
            by_unit.setdefault(unit, [])
            if row.get("platform") and row["platform"] not in by_unit[unit]:
                by_unit[unit].append(str(row["platform"]))
    if len(by_unit) < 2:
        return (next(iter(by_unit), None) or measure.unit), None
    said = "; ".join(f"{unit}" + (f" on {', '.join(platforms)}" if platforms else "")
                     for unit, platforms in by_unit.items())
    note = (f"NG answered {_label(measure)} in different units ({said}); each value is said in its own unit and a "
            "value in one unit is not compared with a value in another.")
    if ranked:
        note += (" NG ranked or filtered them together, so the order and the cut are not those of one measure and "
                 "are not said as a ranking or a filter.")
    return None, note


def _held_count(target: _Target) -> dict[str, Any]:
    """How many objects a held selection had, beside what NG counted, when it was read as its scope."""
    if target.relisted is not None:
        return {"held": len(_unique(target.relisted.item_ids)), "read_whole_from": target.relisted.ref}
    if target.selection is None or target.scope is None:
        return {}
    return {"held": len(target.item_ids or [])}


def _incomplete_note(target: _Target, unmeasured: list[str], acl: int) -> list[str]:
    notes = list(target.notes)
    if unmeasured:
        notes.append(f"Objects on {_listed(unmeasured)} were not measured (coverage says why); the answer does not "
                     "cover the whole set.")
    if acl:
        notes.append(f"{acl} object{'s' if acl != 1 else ''} of the set {'are' if acl != 1 else 'is'} not visible to "
                     "you and left out; the answer does not cover the whole set.")
    return notes



def _filter_statistic(raw: dict[str, Any], values: str, *, compared: bool,
                      named: Iterable[str] = ()) -> str | None:
    """The statistic of each object's window the threshold tests; None for two windows, which keep the old
    single-sample filter. `named` are the statistics the question names."""
    if compared:
        return None
    sampled, named = _sampled_statistic(raw), list(named)
    # a statistic the question names is tested, whatever sample was sent with it
    if sampled is None or (named and sampled not in named):
        return values
    return sampled


def _metric_filter(raw: dict[str, Any], measure: MeasureRef, statistic: str | None, *,
                   by_family: bool = False) -> dict[str, Any]:
    """The door's metricFilter; a metric key's threshold goes in its own unit (one given in another unit of its
    family is converted by the unit table, 1 TB = 1024^4 bytes as in NG), a family's in the unit sent (or the
    family's default)."""
    body: dict[str, Any] = {"operator": raw["op"], "value": raw["value"]}
    if statistic is not None:
        body["statistic"] = statistic
    else:
        body["any"] = _sample_of(raw) != "every"
    unit = raw.get("unit")
    if measure.key and not by_family:
        body["metric"] = measure.key
        if unit and unit != measure.unit:
            converted = _in_metric_unit(raw["value"], str(unit), measure.unit)
            if converted is None:
                own = _printed(measure.unit) or "as recorded"
                raise Refusal("malformed_request", f"filter.unit {unit} does not convert to {own}, the unit of "
                                                   f"{measure.key}; send the threshold in {own} or in a unit of its "
                                                   "family.", detail={"unit": unit, "metric_unit": own})
            body["value"] = converted
    else:
        body["unit"] = unit or measure.unit
    return body


def _filter_words(raw: dict[str, Any], measure: MeasureRef, values: str, statistic: str | None,
                  minutes: Any = None) -> str:
    unit = raw.get("unit") or measure.unit or ""
    threshold = f"{_OP_WORDS.get(raw['op'], raw['op'])} {spoken_number(raw['value'], unit, exact=True)}"
    if statistic is None:
        where = "at every sample in the window" if _sample_of(raw) == "every" else "at any sample in the window"
        said = f"filter: {_label(measure)} {threshold} {where}"
    else:
        said = f"filter: {_TESTED_WORDS.get(statistic, statistic)} {_label(measure)} {threshold}"
    if statistic == "avg":
        said += " over the window"
    elif statistic in ("max", "min") and isinstance(minutes, int) and not isinstance(minutes, bool) and minutes > 0:
        side = "highest" if statistic == "max" else "lowest"
        said += f" (the {side} {minutes}-minute point in the window)"
    if values != statistic:
        said += f"; the values shown are the {_STATISTIC_WORDS.get(values, values)}"
    return said


def _judged_by_ng(said: Any, asked: int | None) -> dict[str, Any] | None:
    """How NG's filter by a statistic judged the set (metadata.filter): no value, or not judged by NG, is undecided."""
    if not isinstance(said, dict):
        return None
    counts = {key: said.get(key) for key in ("evaluated", "passed", "no_data")}
    if not all(isinstance(one, int) and not isinstance(one, bool) and one >= 0 for one in counts.values()):
        return None
    # a member on a platform NG keeps no such metric for is in neither of NG's counts
    unjudged = max(0, asked - counts["evaluated"] - counts["no_data"]) if isinstance(asked, int) else 0
    return {"set_size": asked, "passed": counts["passed"],
            "not_passed": max(0, counts["evaluated"] - counts["passed"]), "undecided": counts["no_data"] + unjudged}


def _order_label(ordering: dict[str, Any] | None, measure: MeasureRef, values: str) -> str | None:
    if not ordering:
        return None
    return f"{'highest' if ordering['direction'] == 'desc' else 'lowest'} {values} {_label(measure)} first"


DIRECTIONS = ("down", "up", "same")


def _add_changes(rows: list[dict[str, Any]], *, later_first: bool) -> None:
    """Computes each row's change (later minus earlier) and direction here, so the model never has to work it out."""
    for row in rows:
        later, earlier = ((row.get("value"), row.get("compare_value")) if later_first
                          else (row.get("compare_value"), row.get("value")))
        if later is None or earlier is None:
            row["change"], row["direction"] = None, None
            continue
        change = later - earlier
        row["change"] = change
        row["direction"] = "down" if change < 0 else "up" if change > 0 else "same"


#: What a ranking by change sorts each row by, and how its order is said.
CHANGE_ORDERS = {"change": "change", "change_percent": "change in percent", "change_per_day": "change per day"}
COMPARE_FORMS = ("{kind: previous} for the period of the same length right before",
                 "{kind: start_to_end} for its end against its start", "another period that does not overlap")


def _check_order_by(ordering: dict[str, Any] | None, args: dict[str, Any]) -> str:
    """The column a ranking sorts by; a change needs two periods, so without compare_period it is refused."""
    by = (ordering or {}).get("by") or "value"
    if by != "value" and not args.get("compare_period"):
        raise Refusal("malformed_request", f"ordering by {by} ranks the change between two periods, so it needs "
                                           f"compare_period: {'; '.join(COMPARE_FORMS)}.",
                      detail={"by": by, "allowed": list(COMPARE_FORMS)},
                      next_step="Send the same read with compare_period as the person's words give it, or order by "
                                "value.")
    return by


def _middle(window: Window) -> float:
    return (window.from_ + window.to) / 2


def _signed(number: float, unit: str | None, unit_key: Any, precision: int | None, *, per: str = "") -> str:
    """A change in words with its sign; a change of a percentage is said in percentage points."""
    sign = "+" if number > 0 else "-" if number < 0 else ""
    if printable_unit(unit) == "%":
        said = f"{_rounded(abs(number))} percentage points"
    else:
        said = spoken_number(abs(number), unit, unit_key=unit_key, exact=True, precision=precision)
    return f"{sign}{said}{per}"


def _rank_by_change(rows: list[dict[str, Any]], by: str, ordering: dict[str, Any], *, later_first: bool,
                    later: Window, earlier: Window,
                    precision: int | None) -> tuple[list[dict[str, Any]], dict[str, Any], dict[str, Any] | None]:
    """Each row's change first, then ranked over the whole set read and cut; rows it cannot rank are counted apart."""
    if len(rows) > MAX_RANKED:
        raise Refusal("unsupported", f"A ranking by change compares at most {MAX_RANKED} objects; this read holds "
                                     f"{len(rows)}.",
                      detail={"objects": len(rows), "max": MAX_RANKED},
                      next_step="Say that the set is too large to rank by change in one answer; narrow it (a "
                                "platform, a parent) only when the person names one.")
    _add_changes(rows, later_first=later_first)
    days = (_middle(later) - _middle(earlier)) / DAY_MS
    for row in rows:
        change = row.get("change")
        if change is None:
            continue
        before = row.get("compare_value") if later_first else row.get("value")
        unit, key = row.get("unit"), row.get("unit_key")
        row["change_text"] = _signed(change, unit, key, precision)
        row["change_percent"] = change / abs(before) * 100 if before else None
        if row["change_percent"] is not None:
            row["change_percent_text"] = f"{'+' if change > 0 else '-' if change < 0 else ''}" \
                                         f"{_rounded(abs(row['change_percent']))} %"
        row["change_per_day"] = change / days if days > 0 else None
        if row["change_per_day"] is not None:
            row["change_per_day_text"] = _signed(row["change_per_day"], unit, key, precision, per=" per day")
    lacking = [row for row in rows if row.get("change") is None]
    from_zero = ([row for row in rows if row.get("change") is not None and row.get(by) is None]
                 if by == "change_percent" else [])
    ranked = sorted((row for row in rows if row.get(by) is not None), key=lambda row: row[by],
                    reverse=ordering["direction"] == "desc")
    kept, beyond = ranked[:ordering["limit"]], ranked[ordering["limit"]:]
    # a tie is one at the precision said, and every row past the cut was looked at, so it is never 'at least'
    said_as = {text: index for index, text in enumerate(dict.fromkeys(str(row.get(f"{by}_text")) for row in ranked))}
    shadow = [{**row, "value": said_as[str(row.get(f"{by}_text"))], "text": row.get(f"{by}_text")} for row in kept]
    ties = ties_beyond(shadow, [{**row, "value": said_as[str(row.get(f"{by}_text"))]} for row in beyond],
                       len(beyond) + 1)
    if ties is not None:
        ties["value"] = kept[-1][by]
    said = {"by": by, "direction": ordering["direction"], "ranked": len(ranked), "without_both_periods": len(lacking),
            "from_zero": len(from_zero), "earlier": earlier.to_json(), "later": later.to_json()}
    if by == "change_per_day":
        said["days"] = round(days, 3)
        said["days_said"] = span_words(int(round(_middle(later) - _middle(earlier))))
    return kept, said, ties


def _change_order_label(said: dict[str, Any], measure: MeasureRef, values: str) -> str:
    end = "highest" if said["direction"] == "desc" else "lowest"
    label = (f"{end} {CHANGE_ORDERS[said['by']]} of the {_STATISTIC_WORDS.get(values, values)} {_label(measure)} "
             f"from {said['earlier']['label']} to {said['later']['label']} first")
    if said.get("days_said"):
        label += f" (the change divided by the {said['days_said']} between the middles of the two periods)"
    return label


def _change_notes(said: dict[str, Any]) -> list[str]:
    notes = []
    if said["without_both_periods"]:
        notes.append(f"{said['without_both_periods']} of the objects read have no value in one of the two periods, "
                     "so they are not ranked.")
    if said["from_zero"]:
        notes.append(f"{said['from_zero']} of the objects read start from 0 in the earlier period, which gives no "
                     "change in percent, so they are not ranked.")
    return notes


def _newest_before(ng: NgClient, measure: MeasureRef, target: _Target, ids: list[str],
                   window: Window, *, back_ms: int = LATEST_WINDOW_MS) -> tuple[list[dict[str, Any]], str | None]:
    """The newest sample in the hour (or `back_ms`) before a valueless window's end - offered separately, never as
    the window's value."""
    if not measure.key or not ids or len(ids) > MAX_TIMED_OBJECTS:
        return [], None
    body = {"uuids": list(ids), "metric": [measure.key], "values": "last", "start": window.to - back_ms,
            "end": window.to}
    try:
        data = ng.post(AGGREGATE_PATH, body)
    except NgError:
        return [], None
    samples: list[dict[str, Any]] = []
    spacing: int | None = None
    for item in _items(data):
        item_id = str(item.get("item_id") or "")
        if item_id not in ids or _metric_key_of(item, measure.key) != measure.key:
            continue
        points = [point for point in _points(item.get("timeseries")) if point[1] is not None]
        if not points:
            continue
        if len(points) >= 2 and spacing is None:
            spacing = points[-1][0] - points[-2][0]
        unit = _unit_of(item) or measure.unit
        held = target.known.get(item_id)
        samples.append({"item_id": item_id, "object_ref": held.ref if held else None,
                        "name": item.get("label") or (held.name if held else None), "value": points[-1][1],
                        "unit": unit, "text": spoken_number(points[-1][1], unit, unit_key=item.get("unit"),
                                                            precision=measure.precision),
                        "time": points[-1][0]})
    if not samples:
        return [], None
    length = window.to - window.from_
    said = f"{window.label} ({span_words(length)}) holds no sample of {_label(measure)} for these objects"
    if spacing is not None and spacing > length:
        said += f": NG's samples of it are {span_words(spacing)} apart, longer than the window"
    said += (". The newest sample before the window's end is offered with the time it was taken; it is not the "
             "value of the window and is never said as one.")
    return samples, said


#: The most objects a read asks NG about when they came back without data or with little.
MAX_WHY = 10
DAY_MS = 24 * HOUR_MS
WHY_SAID = ("NG's own facts on why these objects have no data (or little) are kept with this result; the answer says "
            "them by itself.")


def _why_no_data(ng: NgClient, measure: MeasureRef, target: _Target, ids: list[str], window: Window, *,
                 offered: Iterable[str] = ()) -> list[dict[str, Any]]:
    """NG's facts on whether it collects the objects a read found no data (or little) for; for one it collects
    normally, the newest sample of the measure is looked for up to a month back. Nothing when NG does not say."""
    names = {item_id: target.known[item_id].name for item_id in ids if item_id in target.known}
    asked = [item_id for item_id in dict.fromkeys(ids) if item_id in names][:MAX_WHY]
    found = read_collection(ng, asked, start=window.from_, end=window.to) if asked else None
    facts = facts_for_items(found or [], names)
    held = set(offered)
    # a connection NG lists as switched off whose data came after the window began is looked back for too: the
    # measure's own samples say what its state alone cannot (SIM - cohesity, 5 Oct)
    fine = [fact["item_id"] for fact in facts if fact["item_id"] not in held and (
        fact["situation"] == "collecting" or (fact["situation"] == "switched_off" and fact.get("came_since_start")))]
    if fine and measure.key:
        samples, _said = _newest_before(ng, measure, target, fine, window, back_ms=LOOK_BACK_DAYS * DAY_MS)
        newest = {one["item_id"]: one["time"] for one in samples}
        for fact in facts:
            if fact["item_id"] in fine:
                fact.update({"looked_back_days": LOOK_BACK_DAYS, "looked_back_to": window.to,
                             "newest_sample_at": newest.get(fact["item_id"])})
    return facts


def _thin(points: list[list[Any]], window: Window, minutes: int, now_ms: int) -> bool:
    return thin(window_cover(points, window.to_json(), window.bucket_minutes or minutes, now_ms,
                             spans=stretches_of(window)))


#: Told beside an object whose connection NG lists as switched off while its data came after the window began.
STILL_CAME = ("its connection is listed as switched off, yet its data came after this window began: only this measure "
              "has no sample here, its other measures may")


def _why_summary(target: _Target, facts: list[dict[str, Any]]) -> dict[str, Any]:
    # 'switched off' alone sent the model to read the collection state instead of the object's other measures
    # (SIM - cohesity, 5 Oct)
    return {"said": WHY_SAID, "objects": [
        {"object_ref": target.ref_of(fact["item_id"]), "situation": fact["situation"], "since": fact["since"],
         **({"note": STILL_CAME} if fact["situation"] == "switched_off" and fact.get("came_since_start") else {})}
        for fact in facts]}


def _set_row(data: Any, compare: bool, precision: int | None = None) -> dict[str, Any] | None:
    raw = data.get("set") if isinstance(data, dict) else None
    if not isinstance(raw, dict):
        return None
    unit = _unit_of(raw)
    if compare:
        pair = (list(raw.get("values") or []) + [None, None])[:2]
        shows = (list(raw.get("displays") or []) + [None, None])[:2]
        value, second, display = _number(pair[0]), _number(pair[1]), shows[0]
    else:
        value, second, display = _number(raw.get("value")), None, raw.get("display")
        shows = [display, None]
    dropped = raw.get("items_dropped") if isinstance(raw.get("items_dropped"), dict) else {}
    out = {"label": raw.get("label"), "value": value, "unit": unit,
           "text": spoken_number(value, unit, display, unit_key=raw.get("unit"), precision=precision),
           "items_count": _number(raw.get("items_count")),
           "items_dropped": {"acl": int(_number(dropped.get("acl")) or 0),
                             "no_data": int(_number(dropped.get("no_data")) or 0)}}
    if compare:
        out["compare_value"] = second
        out["compare_text"] = spoken_number(second, unit, shows[1], unit_key=raw.get("unit"), precision=precision)
    return out


def _metric_key_of(item: dict[str, Any], asked: str) -> str:
    """The metric key a row of the door by ids is about; that door writes it as 'key [shortcut]'."""
    said = str(item.get("metric") or "").split(" [", 1)[0].strip()
    return said or asked


def _stamp_sample_times(ng: NgClient, rows: list[dict[str, Any]], window: Window,
                        measure: MeasureRef) -> tuple[int | None, str, str | None]:
    """Adds sample times to newest-value rows; a row gets a time only when the by-id door confirms the same value,
    so a late-arriving sample is never mis-timed."""
    for row in rows:
        row["time"] = None
    valued = [row for row in rows if row.get("value") is not None]
    if not valued:
        return None, "time is when each object's newest sample was taken; no object has a value here", None
    if len(valued) > MAX_TIMED_OBJECTS:
        return None, (f"the times of the newest samples are read for at most {MAX_TIMED_OBJECTS} objects; these "
                      f"{len(valued)} values have no time, so none of them may be said as current"), None
    groups: dict[str, list[dict[str, Any]]] = {}
    for row in valued:
        key = row.get("key") or measure.key
        if key:
            groups.setdefault(str(key), []).append(row)
    failed = None
    for key, group in groups.items():
        body = {"uuids": _unique(row["item_id"] for row in group), "metric": [key], "values": "last",
                "start": window.from_, "end": window.to}
        try:
            data = ng.post(AGGREGATE_PATH, body)
        except NgError as exc:
            if exc.refusal().code == "no_access":
                raise exc.refusal(asked_ids=body["uuids"]) from exc
            failed = ("NG did not answer when the newest samples were taken; the values stand, but without their "
                      "times none of them may be said as current.")
            break
        newest: dict[str, list[Any]] = {}
        for item in _items(data):
            if _metric_key_of(item, key) != key:
                continue
            points = [point for point in _points(item.get("timeseries")) if point[1] is not None]
            if points:
                newest[str(item.get("item_id") or "")] = points[-1]
        for row in group:
            point = newest.get(row["item_id"])
            if point is not None and point[1] == row["value"]:
                row["time"] = point[0]
    times = [row["time"] for row in valued if row["time"] is not None]
    said = "time is when each object's newest sample was taken"
    if len(times) < len(valued):
        said += (f"; {len(valued) - len(times)} of {len(valued)} values have no time (NG gave none, or a newer sample "
                 "came in between), so those may not be said as current")
    return (max(times) if times else None), said, failed


BESIDE_FAILED = "NG did not answer {what}, so the value is said without it."


def _window_companions(tctx: ToolCtx, ng: NgClient, measure: MeasureRef, rows: list[dict[str, Any]],
                       window: Window, values: str, notes: list[str]) -> dict[str, Any] | None:
    """The window's other statistics beside the one the person named, from one read of NG's samples of the valued
    rows; each row gets them under beside. None when NG did not answer (a note says so) or gave no samples."""
    valued = [row for row in rows if row.get("value") is not None]
    ids = _unique(row["item_id"] for row in valued)
    minutes = _sample_minutes(window, STEP_MINUTES["day"], len(ids)) if ids and measure.key else None
    if minutes is None:
        return None
    start, end = _seconds(window)
    body = {"uuids": ids, "metric": [measure.key], "start": start, "end": end, "overrideInterval": minutes,
            "format": "json"}
    try:
        data = ng.post(SERIES_PATH, body)
    except NgError:
        notes.append(BESIDE_FAILED.format(what="the samples of the window"))
        return None
    items: dict[str, dict[str, Any]] = {}
    for item in _items(data):
        items.setdefault(str(item.get("item_id") or ""), item)
    expected = max(1, (min(window.to, tctx.now_ms()) - window.from_) // (minutes * MINUTE_MS))
    series = []
    for row in valued:
        item = items.get(row["item_id"])
        points = _points(item.get("timeseries")) if item is not None else []
        beside = window_beside(points, values=values, headline=row["value"], minutes=minutes, expected=expected,
                               precision=measure.precision)
        if beside is None:
            continue
        row["beside"] = {**row.get("beside", {}), **beside}
        series.append({"item_id": row["item_id"], "object_ref": row["object_ref"], "unit": row.get("unit"),
                       "points": points})
    return {"series": series, "minutes": minutes} if series else None


def _shown_with(tctx: ToolCtx, ng: NgClient, measure: MeasureRef, target: _Target, rows: list[dict[str, Any]],
                kind: str, body: dict[str, Any], notes: list[str]) -> None:
    """The other lines of the chart NG's page draws the measure on, read in one call with the same objects, window
    and statistic; each row gets them under beside.shown_with with the chart's title."""
    grains = _unique((row.get("platform"), row.get("kind")) for row in rows if row.get("value") is not None)
    if len(grains) != 1 or not all(grains[0]) or not measure.key:
        return
    try:
        found = page_companions(ng_metadata(tctx, ng), str(grains[0][0]), str(grains[0][1]), measure.key)
    except (NgError, Refusal):
        return
    if found is None:
        return
    keys = [one["key"] for one in found["lines"]]
    asked = {key: value for key, value in body.items() if key not in ("metric", "metric_family", "unit")}
    try:
        data = ng.post(AGGREGATE_PATH, {**asked, "metric": keys, "scope": target.door_scope(kind)})
    except NgError:
        notes.append(BESIDE_FAILED.format(what=f"the other lines of its {found['chart']} chart"))
        return
    lines = {one["key"]: one for one in found["lines"]}
    by_item: dict[str, list[dict[str, Any]]] = {}
    for item in _items(data):
        key = str(item.get("contributed_key") or "")
        value = _number(item.get("value"))
        read = fixed_beside(tctx, item.get("hw_type"), item.get("subsystem"), key, value, _unit_of(item))
        if key in lines and value is not None and read is not None:
            line = lines[key]
            value, unit_key = read if read else (value, None)
            text = (spoken_number(value, printable_unit(unit_key), None, unit_key=unit_key) if unit_key
                    else spoken_number(value, _unit_of(item), item.get("display"), unit_key=item.get("unit")))
            by_item.setdefault(str(item.get("item_id") or ""), []).append(
                {"key": key, "label": line["label"], "value": value, "text": text})
    for row in rows:
        said = sorted(by_item.get(row["item_id"], []), key=lambda one: keys.index(one["key"]))
        if said:
            row["beside"] = {**row.get("beside", {}), "shown_with": {"chart": found["chart"], "lines": said}}


def _capacity_companions(tctx: ToolCtx, ng: NgClient, measure: MeasureRef, rows: list[dict[str, Any]],
                         notes: list[str]) -> None:
    """A size NG's capacity row keeps, read now for a few named objects: the other sizes of that row (its total,
    used, free) under beside.capacity, each by NG's label of its metric."""
    grains = _unique((row.get("platform"), row.get("kind")) for row in rows if row.get("value") is not None)
    if len(grains) != 1 or not all(grains[0]) or not measure.key:
        return
    platform, kind = str(grains[0][0]), str(grains[0][1])
    try:
        metrics = ng_metadata(tctx, ng).view.metrics(platform, kind)
    except (NgError, Refusal):
        return
    ids = _unique(row["item_id"] for row in rows if row.get("value") is not None)
    body = {"format": "json", "include_analyzer_state": True, "uuids": ids,
            "subject": {"hw_type": platform, "subsystem": kind}, "subsystem": kind}
    try:
        data = ng.post(CAPACITY_PATH, body)
    except NgError:
        notes.append(BESIDE_FAILED.format(what="its capacity row"))
        return
    found = data.get("items") if isinstance(data, dict) else data
    held = {str(item.get("item_id") or ""): item.get("data") for item in found or [] if isinstance(item, dict)}
    for row in rows:
        said = _capacity_read(tctx, platform, kind, capacity_beside(held.get(row["item_id"]), measure.key, metrics))
        if said:
            row["beside"] = {**row.get("beside", {}), "capacity": said}


def _capacity_read(tctx: ToolCtx, platform: str, kind: str, said: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The sizes of NG's capacity row as the catalogue reads them: a key not to use is left out."""
    out = []
    for one in said:
        unit = printable_unit(one["unit"], shortcut=one["shortcut"])
        read = fixed_beside(tctx, platform, kind, one["key"], one["value"], unit)
        if read is None:
            continue
        value, unit_key = read if read else (one["value"], one["unit"])
        out.append({"key": one["key"], "label": one["label"], "value": value,
                    "text": spoken_number(value, printable_unit(unit_key) if read else unit, unit_key=unit_key)})
    return out


def _series_shown_with(tctx: ToolCtx, ng: NgClient, measure: MeasureRef, series: list[dict[str, Any]],
                       window: Window, notes: list[str]) -> None:
    """For a course: the other lines of NG's chart of the measure over the same window (their average; the newest
    sample for right now), each series getting them under shown_with."""
    ids = [one["item_id"] for one in series if any(point[1] is not None for point in one["points"])]
    if not ids:
        return
    platform, kind = measure.grain.platform, measure.grain.kind
    rows = [{"item_id": one, "platform": platform, "kind": kind, "value": 0} for one in ids]
    body = {"values": "last" if window.kind == "latest" else "avg", "metric": [measure.key],
            "start": window.from_, "end": window.to}
    target = _Target(how="objects", subject={}, item_ids=ids, platforms=[platform], grains=[(platform, kind)])
    _shown_with(tctx, ng, measure, target, rows, kind, body, notes)
    for one, row in zip([one for one in series if one["item_id"] in ids], rows):
        said = (row.get("beside") or {}).get("shown_with")
        if said:
            one["shown_with"] = said


def _card_beside(tctx: ToolCtx, ng: NgClient, rows: list[dict[str, Any]], notes: list[str]
                 ) -> dict[str, dict[str, Any]]:
    """What NG's own summary of an object shows beside its configuration: its health row and, for a kind NG
    measures capacity of, its capacity row. Nothing is said for what NG keeps no row of."""
    beside: dict[str, dict[str, Any]] = {}
    for row in rows:
        health = own_health(ng, row["item_id"])
        if health is not None:
            beside.setdefault(row["item_id"], {})["health"] = health
    for platform, kind in _unique((row.get("platform"), row.get("kind")) for row in rows):
        if not (isinstance(platform, str) and isinstance(kind, str)):
            continue
        try:
            metrics = ng_metadata(tctx, ng).view.metrics(platform, kind)
        except (NgError, Refusal):
            continue
        if not any(CAPACITY_WORD in words_of(f"{one.get('metric') or ''} {one.get('label') or ''}")
                   for one in metrics):
            continue
        ids = [row["item_id"] for row in rows if (row.get("platform"), row.get("kind")) == (platform, kind)]
        body = {"format": "json", "include_analyzer_state": True, "uuids": ids,
                "subject": {"hw_type": platform, "subsystem": kind}, "subsystem": kind}
        try:
            data = ng.post(CAPACITY_PATH, body)
        except NgError:
            notes.append(BESIDE_FAILED.format(what="the capacity row"))
            continue
        found = data.get("items") if isinstance(data, dict) else data
        for item in found or []:
            item_id = str(item.get("item_id") or "") if isinstance(item, dict) else ""
            said = _capacity_read(tctx, platform, kind, capacity_said(item.get("data"), metrics) if item_id in ids
                                  else [])
            if said:
                beside.setdefault(item_id, {})["capacity"] = said
    return beside


def _card_page(beside: dict[str, Any] | None) -> dict[str, Any]:
    """The health and capacity a card read, as the model reads them."""
    if not beside:
        return {}
    page: dict[str, Any] = {}
    if beside.get("health"):
        page["health"] = beside["health"]["state"]
    if beside.get("capacity"):
        page["capacity_row"] = {one["label"]: one["text"] for one in beside["capacity"]}
    return page


def _held_capacity(measure: MeasureRef) -> bool:
    """A measure NG's capacity door keeps: a size NG names as capacity."""
    return is_size(measure.unit) and CAPACITY_WORD in words_of(f"{measure.key or ''} {measure.label or ''}")


def _beside_page(row: dict[str, Any], places: int | None = None) -> dict[str, Any]:
    """A row as the model reads it: what stands beside its value in words, never raw samples."""
    page = _page_row(row)
    beside = row.get("beside")
    if not isinstance(beside, dict):
        return page
    unit = row.get("unit")
    said: dict[str, Any] = {}
    if "average" in beside:
        said.update({"average": spoken_number(beside["average"], unit, precision=places),
                     "highest_sample": spoken_number(beside["peak"], unit, precision=places),
                     "highest_at": beside["peak_at"], "sample_minutes": beside["sample_minutes"],
                     "samples": f"{beside['samples']['valued']} of {beside['samples']['expected']}"})
    if "shown_with" in beside:
        said["ng_chart"] = {beside["shown_with"]["chart"]: {one["label"]: one["text"]
                                                             for one in beside["shown_with"]["lines"]}}
    if "capacity" in beside:
        said["capacity_row"] = {one["label"]: one["text"] for one in beside["capacity"]}
    page["beside"] = said
    return page


#: The most stretches of hours one read asks NG for; each stretch is one call of the aggregate door.
MAX_HOUR_STRETCHES = 62


def _over_stretches(found: list[tuple[float, int]], values: str) -> float | None:
    """One statistic over an object's stretches (value, length in ms, oldest first): the mean weighted by length,
    the highest, the lowest or the newest."""
    if not found:
        return None
    if values == "avg":
        return sum(value * length for value, length in found) / sum(length for _value, length in found)
    if values in ("max", "min"):
        return (max if values == "max" else min)(value for value, _length in found)
    return found[-1][0]


def _first_value(item: dict[str, Any]) -> float | int | None:
    return _number(item["values"][0]) if "values" in item else _number(item.get("value"))


def _stretches_said(window: Window, spans: list[StepSpan], found: dict[str, list[tuple[float, int]]],
                    items: dict[str, dict[str, Any]], values: str) -> str:
    """What a read of some hours of each day covered: its stretches, and the objects some of them hold no sample for."""
    assert window.hours is not None
    cut = sum(span.partial for span in spans)
    said = (f"{window.label}: {len(spans)} stretch{'es' if len(spans) != 1 else ''} of {hours_words(window.hours)} "
            f"read" + (f", {cut} of them cut short by the period" if cut else "")
            + f"; each object's {values} is taken over these hours only")
    short = [str(item.get("label") or UNNAMED) for item_id, item in items.items()
             if 0 < len(found.get(item_id, [])) < len(spans)]
    if short:
        said += f"; no sample in some of them for {_listed(short[:5])}" + (
            f" and {len(short) - 5} more" if len(short) > 5 else "")
    return said + "."


def _read_hours(tctx: ToolCtx, question: _Question, ng: NgClient, body: dict[str, Any], windows: list[Window], *,
                values: str, ordering: dict[str, Any] | None, looked: int,
                ids: Iterable[str]) -> tuple[dict[str, Any], list[str]]:
    """Some hours of each day: the aggregate door reads one stretch at a time, and each object's statistic is taken
    here over its stretches only; answers in the door's own shape, with what was read said."""
    stretches = [hour_spans(window) for window in windows]
    total = sum(len(spans) for spans in stretches)
    if total > MAX_HOUR_STRETCHES:
        raise Refusal("unsupported", f"{'; '.join(window.label for window in windows)}: {total} stretches of hours, "
                                     f"and one answer reads at most {MAX_HOUR_STRETCHES}.",
                      detail={"stretches": total, "max": MAX_HOUR_STRETCHES},
                      next_step="Say that so many days of those hours are not read in one answer; a shorter period "
                                "only when the person names one.")
    plain = {key: value for key, value in body.items() if key not in ("ordering", "windows", "start", "end")}
    items: dict[str, dict[str, Any]] = {}
    found: list[dict[str, list[tuple[float, int]]]] = [{} for _ in windows]
    metadata: dict[str, Any] | None = None
    for side, spans in enumerate(stretches):
        for span in spans:
            data = _ask_once(tctx, question, ng, AGGREGATE_PATH, {**plain, "start": span.from_, "end": span.to},
                             ids=ids)
            metadata = _metadata(data) if metadata is None else metadata
            for item in _items(data):
                item_id = str(item.get("item_id") or "")
                value = _number(item.get("value"))
                if not item_id:
                    continue
                items.setdefault(item_id, item)
                if value is not None:
                    found[side].setdefault(item_id, []).append((value, span.to - span.from_))
    rows: list[dict[str, Any]] = []
    for item_id, item in items.items():
        # NG's display of one stretch's value is not the value of all of them
        row = {key: value for key, value in item.items() if key not in ("value", "display", "values", "displays")}
        said = [_over_stretches(side.get(item_id, []), values) for side in found]
        rows.append({**row, **({"values": said} if len(windows) > 1 else {"value": said[0]})})
    if ordering:
        rows = sorted((row for row in rows if _first_value(row) is not None), key=_first_value,
                      reverse=ordering["direction"] == "desc")[:looked]
    notes = [_stretches_said(window, spans, side, items, values)
             for window, spans, side in zip(windows, stretches, found) if window.hours is not None]
    # the bounds of one stretch are not the window's: the window keeps its own
    kept = {key: value for key, value in (metadata or {}).items() if key not in ("windows", "filter")}
    return {"metadata": kept, "items": rows}, notes


def _statistic_read_as_variant(tctx: ToolCtx, store: RefStore, measure: MeasureRef, values: str) -> None:
    """A metric whose NG label is a held metric's label of the same platform and kind followed by the very statistic
    the call takes ('CPU Avg' read as an average beside 'CPU'): the statistic over the period was read as NG's other
    metric. The call is put right to the metric of the bare label, unless the sentence says the variant's label."""
    own = words_of(measure.label or "")
    if len(own) < 2 or own[-1] != values or says(tctx.sentence, measure.label or ""):
        return
    grain = (measure.grain.platform, measure.grain.kind)
    for held in store.list_measure_refs(tctx.call):
        if (held.ref != measure.ref and held.measure_kind == "metric" and held.unit == measure.unit
                and (held.grain.platform, held.grain.kind) == grain and words_of(held.label or "") == own[:-1]):
            said = "an average" if values == "avg" else "a peak" if values == "max" else f"the {values} value"
            raise Refusal("unknown_measure",
                          f"{measure.label} is NG's own metric, not the {values} of {held.label}: {said} over the "
                          f"period is that statistic of {held.label}, the measure NG shows.",
                          detail={"measure_ref": measure.ref, "usual": held.ref, PUT_RIGHT: {"measure_ref": held.ref}},
                          next_step=f"Send measure_ref {held.ref} ({held.label}) with values {values}; read "
                                    f"{measure.ref} only when the person says {measure.label}.")


@tool("read_metrics")
@reads_ng
def read_metrics(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    """One value per object over a window - or a ranking, a filter, a set total, or two windows side by side."""
    measure = _metric_of(tctx, store, args["measure_ref"])
    target = _target(tctx, store, args["subject"], ng)
    kind = _check_kind(target, measure, ng)
    period = parse_period(args["period"])
    if args.get("values") == "sum":
        return _window_total(tctx, store, ng, args, measure, target, period)
    ordering, raw_filter, set_aggregate = args.get("ordering"), args.get("filter"), args.get("set_aggregate")
    if ordering and set_aggregate:
        raise Refusal("malformed_request", "a ranking and a set total are two questions; send ordering or "
                                           "set_aggregate, not both.")
    by = _check_order_by(ordering, args)
    # a total of a percent the catalogue works out of sums is the share of the sums, never a sum of percents
    share = percent_pair(tctx, measure) if set_aggregate == "sum" and not adds_up(measure.unit) else None
    if set_aggregate == "sum" and not adds_up(measure.unit) and share is None:
        raise not_added(measure.long_label or _label(measure), measure.unit,
                        _added_instead(tctx, store, ng, measure))
    compared = None
    if args.get("compare_period"):
        # both periods are checked against the sentence; overlapping windows are refused
        check_period_mismatch(period, tctx.sentence, timezone=tctx.call.timezone, now_ms=tctx.now_ms(),
                              rate_per_day=by == "change_per_day",
                              paired=compares_two_windows(args["compare_period"]))
        check_period_mismatch(args["compare_period"], tctx.sentence, compare=True, timezone=tctx.call.timezone,
                              now_ms=tctx.now_ms())
        compared = compared_windows(period, args["compare_period"], timezone=tctx.call.timezone,
                                    now_ms=tctx.now_ms())
        window, compare_window = compared.first, compared.second
    else:
        window, compare_window = _window(tctx, period, hours=True), None
    compare = compare_window is not None
    hours = window.hours or (compare_window.hours if compare_window is not None else None)
    if hours is not None and (raw_filter or set_aggregate):
        raise Refusal("unsupported", "A threshold or a set total over only some hours of each day is not read here.",
                      detail={"hours": hours.to_json()},
                      next_step="Read each object's value over those hours (with ordering for a ranking) and say "
                                "which pass; or send the period without hours and say that it covers whole days.")
    # which window is read is checked first (above); what is taken of it after
    values, statistic_assumed = _values_mode(tctx, args, period, target)
    _statistic_read_as_variant(tctx, store, measure, values)
    tested = values
    if raw_filter and set_aggregate:
        values, statistic_assumed = _total_values(tctx, args, tested, statistic_assumed)
    if set_aggregate == "sum" and values in ("max", "min") and not raw_filter:
        # each object's peak added up is no total of anything that happened: 'how many events' is each object's
        # total over the window (values sum), added up
        raise Refusal("malformed_request", f"set_aggregate sum over values {values} adds up each object's "
                      f"{'peak' if values == 'max' else 'lowest value'}, which is no total of {_label(measure)}.",
                      next_step="For how much or how many in the period, read values sum (each object's total over "
                                "the window) with set_aggregate sum; for the highest of the set, read values max with "
                                "ordering.")

    by_family = _read_by_family(tctx, ng, measure, target)
    # a threshold in another unit is converted by the family door only, never with named keys
    # every key read shares the metric's unit, and _metric_filter puts the threshold into it
    every = (None if raw_filter and raw_filter.get("unit")
             and _in_metric_unit(raw_filter["value"], str(raw_filter["unit"]), measure.unit) is None
             else _every_platform(tctx, store, measure, target, by_family=by_family))
    by_family = by_family and every is None
    body: dict[str, Any] = {"values": values,
                            **(every.body() if every is not None else _measure_body(measure, by_family=by_family)),
                            "scope": target.door_scope(kind)}
    if compare_window is not None:
        first, second = _seconds(window), _seconds(compare_window)
        body["windows"] = [{"start": first[0], "end": first[1]}, {"start": second[0], "end": second[1]}]
    else:
        body["start"], body["end"] = window.from_, window.to
    looked = min(ordering["limit"] + TIE_LOOK, MAX_RANKED) if ordering else 0
    if ordering and by == "value":
        # a few rows past the cut show whether its last place is shared
        body["ordering"] = {"direction": ordering["direction"], "limit": looked}
    # with a ranking, highest or lowest is its direction, not the statistic the threshold tests
    named = statistics_in(tctx.sentence) if tctx.sentence and not ordering else []
    statistic = (_filter_statistic(raw_filter, tested, compared=compare_window is not None, named=named)
                 if raw_filter else None)
    if raw_filter:
        body["metricFilter"] = _metric_filter(raw_filter, measure, statistic, by_family=by_family)
        if every is not None:
            # NG tests each platform's threshold on the one key read there
            body["metricFilter"].pop("metric", None)
    if set_aggregate:
        body["set_aggregate"] = "avg" if share else set_aggregate

    question = _question("read_metrics", measure, target, args, window=window, compare_window=compare_window,
                         values=values, statistic=statistic)
    hours_said: list[str] = []
    if hours is not None:
        data, hours_said = _read_hours(tctx, question, ng, body, [window] + ([compare_window] if compare else []),
                                       values=values, ordering=ordering if by == "value" else None, looked=looked,
                                       ids=target.door_ids)
    else:
        data = _ask_once(tctx, question, ng, AGGREGATE_PATH, body, ids=target.door_ids)
    summed = data.get("set") if isinstance(data, dict) and set_aggregate == "sum" and not measure.unit else None
    if isinstance(summed, dict) and not adds_up(summed.get("unit")):
        # a ref that carries no unit is judged by the unit NG summed in
        raise not_added(measure.long_label or _label(measure), summed.get("unit"),
                        _added_instead(tctx, store, ng, measure))
    metadata = _metadata(data) if every is None else every.metadata(_metadata(data))
    window = _as_used(window, *_door_bounds(metadata, 0))
    if compare_window is not None:
        compare_window = _as_used(compare_window, *_door_bounds(metadata, 1))

    rows = _metric_rows(data, target, compare=compare, precision=measure.precision)
    catalog_said = fix_metric_rows(tctx, rows, measure, compare=compare)
    if compare_window is not None and not rows and not raw_filter and not set_aggregate and hours is None:
        one_sided = _compared_without_rows(ng, body, (window, compare_window), target, measure)
        if one_sided is not None:
            raise one_sided
    ties = None
    by_change: dict[str, Any] | None = None
    one_unit_order, beyond = False, []
    if ordering and by != "value" and compared is not None and compare_window is not None:
        later, earlier = ((window, compare_window) if compared.later_first else (compare_window, window))
        rows, by_change, ties = _rank_by_change(rows, by, ordering, later_first=compared.later_first, later=later,
                                                earlier=earlier, precision=measure.precision)
    elif ordering:
        rows, in_one_unit = _in_one_unit_order(rows, ordering["direction"])
        one_unit_order = in_one_unit is not None
        rows, beyond = rows[:ordering["limit"]], rows[ordering["limit"]:]
        ties = None if compare else ties_beyond(rows, beyond, looked - ordering["limit"], value_of=in_one_unit)
    _with_display(tctx, ng, rows, target, _door_parents(_items(data)))
    if compared is not None:
        _add_changes(rows, later_first=compared.later_first)
    # rows ordered here in one unit form a ranking; only NG's own cut by numbers in several units does not
    unit, mixed = _answer_unit(rows, measure, ranked=bool(ordering or raw_filter) and not one_unit_order)
    cut_in_units = one_unit_order and int(metadata.get("total") or 0) > len(rows) + len(beyond)
    from ..compose.tables import TESTED_FIRST, by_tested_value
    shown_first = (TESTED_FIRST.get(raw_filter["op"]) if raw_filter and not ordering and statistic == values
                   and not mixed else None)
    if shown_first:
        # what passed a threshold is kept in the order every table shows it, so "the first one" is the first shown
        rows = by_tested_value(rows, shown_first)
    # a newest value gets its sample time, except with two periods where one time field can't say which
    timed = values == "last" and not compare
    newest_sample, sample_time, times_failed = (_stamp_sample_times(ng, rows, window, measure) if timed
                                                else (None, None, None))
    late = stale_times(dict(enumerate(row.get("time") for row in rows)), window, tctx.now_ms()) if timed else set()
    stale = [row for index, row in enumerate(rows) if index in late]
    for row in stale:
        row[SAMPLE_STATE.key] = STALE
    # what NG shows beside the value of a few named objects is read here, never by the model
    beside_notes: list[str] = []
    beside_series = None
    # what NG shows beside a value covers whole windows, never only some hours of each day
    alone = not (ordering or raw_filter or set_aggregate or compare or by_family or every is not None
                 or hours is not None)
    few = target.named and 0 < len(target.item_ids or []) <= MAX_BESIDE_OBJECTS
    if alone and few:
        if values in WINDOW_STATISTICS and window.kind != "latest" and statistics_in(tctx.sentence) == [values]:
            beside_series = _window_companions(tctx, ng, measure, rows, window, values, beside_notes)
        _shown_with(tctx, ng, measure, target, rows, kind, body, beside_notes)
        if values == "last" and len(target.item_ids or []) <= MAX_CAPACITY_OBJECTS and _held_capacity(measure):
            _capacity_companions(tctx, ng, measure, rows, beside_notes)
    set_row = _set_row(data, compare, measure.precision)
    if share is not None and set_row is not None and not compare:
        summed = percent_from_sums(ng, share, body)
        if summed is not None:
            set_row.update(value=summed, text=spoken_number(summed, "%", None), mode="share",
                           computed_from={"part": share[0], "whole": share[1]})
            beside_notes.append(f"The set's {_label(measure)} is its share of the sums, sum({share[0]}) / "
                                f"sum({share[1]}) x 100 of the same objects, never a sum of percents.")
    coverage, unmeasured = _coverage(metadata, kind)
    if not by_family:
        _other_keys_said(tctx, ng, measure, kind, coverage)
    acl = set_row["items_dropped"]["acl"] if set_row else 0
    narrowing = bool(ordering or raw_filter)
    without_value = _without_value(rows, compare=compare)
    missing = _missing(target, rows, without_value, narrowed=narrowing)
    asked = _asked_count(target, metadata)
    judged = _judged_by_ng(metadata.get("filter"), asked) if statistic is not None else None
    # the platforms NG did not read are in coverage already; dropped for no data is what NG read without a value
    no_data = metadata["filter"]["no_data"] if judged is not None else 0
    coverage.items_dropped = ItemsDropped(no_data=max(len(missing), no_data), acl=acl, other=0)
    # a ranking or a filter across values of different units ranks no one measure; a stale value is no current one
    complete = target.complete and not unmeasured and not acl and not (mixed and narrowing) and not stale

    narrowed = None
    order_label = (_change_order_label(by_change, measure, values) if by_change is not None
                   else _order_label(ordering, measure, values))
    shown_label = _order_label({"direction": shown_first}, measure, values) if shown_first else order_label
    minutes = (metadata.get("filter") or {}).get("resolution_minutes") if judged is not None else None
    said_by = [part for part in (
        f"ranking: the {ordering['limit']} {order_label}" if ordering else None,
        _filter_words(raw_filter, measure, values, statistic, minutes) if raw_filter else None) if part]
    if narrowing and asked is not None:
        returned = len({row["item_id"] for row in rows})
        # left out by the filter is only what NG judged as not passing; no value in the window is neither
        outside = judged["not_passed"] if judged is not None and not ordering else max(0, asked - returned)
        narrowed = Narrowed(by="; ".join(said_by), asked=asked, outside=outside)

    no_value = set(without_value)
    with_value = [row for row in rows if row["item_id"] not in no_value]
    empty = None
    if not with_value:
        empty = empty_meaning("read_metrics/narrowed" if narrowing else
                              "read_metrics/objects" if target.named else "read_metrics")
    # a window shorter than NG's sampling holds no sample; the newest sample before it is offered, never as the window's value
    offered: list[dict[str, Any]] = []
    offered_said: str | None = None
    if (target.named and not compare and values != "last" and not narrowing and missing
            and window.to - window.from_ < SHORT_WINDOW_MS):
        offered, offered_said = _newest_before(ng, measure, target, missing, window)
    why = (_why_no_data(ng, measure, target, missing, window, offered=[one["item_id"] for one in offered])
           if target.named and not compare and not narrowing and missing else [])

    ctx = tctx.call
    result_ref = store.allocate_ref(ctx, "r")
    recipe = _recipe(tctx, "read_metrics", args, window)
    differs = _count_differs(target, asked)
    if cut_in_units:
        differs.append(MIXED_CUT.format(label=_label(measure), shown=len(rows)))
    stale_said = ([stale_sentence([(row.get("name") or row["item_id"], row["time"]) for row in stale], window,
                                  tctx.now_ms(), tctx.call.timezone, total=set_row is not None)] if stale else [])
    notes = (_incomplete_note(target, unmeasured, acl) + ([mixed] if mixed else [])
             + ([every.said(measure)] if every is not None else [])
             + differs + stale_said + ([times_failed] if times_failed else []) + beside_notes
             + (_change_notes(by_change) if by_change is not None else []) + hours_said + catalog_said)
    if any(row.get("no_value_reason") or row.get("compare_no_value_reason") for row in rows):
        notes.append(f"{NO_VALID_VALUE} for the values marked no_value_reason (it stores ±Infinity or NaN): say that, "
                     "never a number and never that nothing was measured.")
    if target.named and not with_value and not narrowing and not compare:
        pointed = same_fact_properties_note(tctx, target.grains, _own_words(measure), _label(measure))
        notes += [pointed] if pointed else []
    # a two-window read makes its own selection, so a later narrowing by its columns (e.g. "which went down") has a set to work from
    makes_selection = (target.how == "scope" or (target.how == "selection" and narrowing)
                       or (compare and target.how in ("selection", "objects")))
    selection_ref = store.allocate_ref(ctx, "s") if makes_selection else None

    created: list[ObjectRef] = []
    if ordering:
        # a ranking names objects the model will follow up on ("the first one's memory"): each gets a ref
        for row in rows:
            if row["object_ref"] is None:
                made = _listed_ref(tctx, store, item_id=row["item_id"], name=row["name"], platform=row["platform"],
                                   kind=row["kind"], class_=target.scope_class, from_ref=selection_ref,
                                   verified_by="listing")
                if made is not None:
                    target.known[made.item_id] = made
                    created.append(made)
                    row["object_ref"] = made.ref

    places, unit_key = measure.precision, _key_of_unit(_items(data), unit)
    columns = _object_columns() + [Column(key="value", label=f"{_label(measure)}, {window.label}", unit=unit,
                                          unit_key=unit_key, kind="number", precision=places)]
    if compare_window is not None:
        columns.append(Column(key="compare_value", label=f"{_label(measure)}, {compare_window.label}", unit=unit,
                              unit_key=unit_key, kind="number", precision=places))
        columns.append(Column(key="change", label=f"{_label(measure)}, change from the earlier period to the later",
                              unit=unit, unit_key=unit_key, kind="number", precision=places))
        columns.append(Column(key="direction", label="Direction of the change", kind="status"))
    if by_change is not None and by != "change":
        per_day = by == "change_per_day"
        columns.append(Column(key=by, label=f"{_label(measure)}, {CHANGE_ORDERS[by]}", unit=unit if per_day else "%",
                              unit_key=unit_key if per_day else None, kind="number",
                              precision=places if per_day else None))
    if mixed:
        columns.append(Column(key="unit", label="Unit", kind="text"))
    if timed:
        columns.append(Column(key="time", label="Sample time", kind="time"))
    if stale:
        columns.append(SAMPLE_STATE)
    summary: dict[str, Any] = {
        "measure": _measure_summary(measure), "values": values,
        "objects": {"asked": asked, "returned": len(rows), "with_value": len(with_value),
                    "without_value": len(without_value), **_held_count(target)},
        "order": shown_label, "filter": said_by[-1] if raw_filter else None,
        **rows_are("measurement", f"objects, each with its {values} {_label(measure)}"
                   + (" in each of the two periods" if compare_window is not None else "")
                   + (f", ranked {order_label}" if order_label else "")),
    }
    if hours_said:
        summary["hours"] = " ".join(hours_said)
    if statistic_assumed:
        summary[STATISTIC_ASSUMED] = statistic_assumed
    if judged is not None:
        summary[JUDGED] = judged
    if any(isinstance(row.get("beside"), dict) for row in rows):
        summary["beside"] = BESIDE_SAID
    if ties is not None:
        summary["ties_beyond"] = {key: ties[key] for key in ("position", "count", "at_least", "text")}
    if by_change is not None:
        summary["ranked_by_change"] = {key: value for key, value in by_change.items()
                                       if key not in ("earlier", "later")}
    if by_family or every is not None:
        summary["measure"]["read_as_family"] = _read_as_family(measure, metadata)
    else:
        not_used = _family_not_used(tctx, ng, measure, target)
        if not_used:
            summary["measure"]["family_not_used"] = not_used
    unsettled = unit_not_confirmed(metadata_in_cache(tctx), measure)
    if differs or unsettled or stale_said:
        # a fact about the set or the unit a person must read goes where the answer says it, not only to the model
        summary[SET_NOTE] = " ".join(differs + stale_said + ([unsettled] if unsettled else []))
    if unsettled:
        summary["unit_evidence"] = unit_evidence(metadata_in_cache(tctx), measure)
    if compared is not None and compare_window is not None:
        summary["compare"] = (f"value is {window.label}, compare_value {compare_window.label}; windows lists both in "
                              "that order; change is the later value minus the earlier one (below 0 a decrease), "
                              "direction says down, up or same")
        summary["reading"] = compared.reading
        # the only values the direction can hold, so a narrowing by it knows a word that is none of them
        summary["column_values"] = {"direction": list(DIRECTIONS)}
    if offered:
        summary["newest_before_window"] = {"said": offered_said,
                                           "samples": [_page_row(one) for one in offered]}
    if why:
        summary["collection"] = _why_summary(target, why)
    if mixed:
        summary["units"] = mixed
    if timed:
        summary["sample_time"] = sample_time
    elif values == "last":
        summary["sample_time"] = ("with two periods the times of the newest samples are not given, so none of these "
                                  "values may be said as current")
    if set_row is not None:
        summary["set"] = {key: set_row[key] for key in ("value", "compare_value", "unit", "items_count",
                                                        "items_dropped") if key in set_row}
        summary["set"]["mode"] = set_row.get("mode") or set_aggregate
        if stale:
            summary["set"]["stale"] = len(stale)
    side_note: list[str] = []
    other = _other_side(tctx, store, ng, measure) if ordering else None
    if other is not None:
        # a ranking by one direction of a pair is not a ranking by traffic as a whole
        summary["other_side"] = other
        named = f"{other['label']} ({other['ref']})" if other.get("ref") else (
            f"{other['label']} (key {other['key']}; take its ref from capabilities)")
        side_note.append(f"The ranking is by {_label(measure)} only. For 'busiest' or 'most traffic', read {named} "
                         "with the same ordering and draft both, or say which direction was ranked.")
    windows = [window] + ([compare_window] if compare_window is not None else [])
    stored = {"rows": rows, "set": {**set_row, "mode": set_row.get("mode") or set_aggregate} if set_row else None,
              "windows": [one.to_json() for one in windows]}
    if raw_filter:
        # what the threshold really tested, so the answer says that and not what the call's arguments suggest
        stored["filter"] = {"statistic": statistic,
                            "sample": None if statistic else (_sample_of(raw_filter) or "any"),
                            "resolution_minutes": minutes}
    if offered:
        stored["newest_before_window"] = {"said": offered_said, "samples": offered}
    if why:
        stored["collection"] = why
    if beside_series is not None:
        # never under "series": the result stays one value per object, not a course
        stored["beside_series"], stored["beside_minutes"] = beside_series["series"], beside_series["minutes"]
    if ties is not None:
        stored["ties_beyond"] = ties
    if by_change is not None:
        stored["ranked_by_change"] = by_change
    incomplete = " ".join(notes) if not complete and notes else None
    also = _also_platforms(tctx, ng, target, kind)
    _store_result(tctx, store, ref=result_ref, tool_name="read_metrics", recipe=recipe,
                  subject=target.result_subject([measure.ref]), shape="rows", columns=columns, data=stored,
                  summary=summary, window=window, values_mode=values, empty=empty, narrowed=narrowed,
                  coverage=coverage, missing=missing, complete=complete, row_count=len(rows),
                  latest_sample_at=newest_sample, also=also)
    if selection_ref is not None:
        filters = [Filter(axis="measure", key=measure.key or str(measure.family), op=raw_filter["op"],
                          value=raw_filter["value"], unit=raw_filter.get("unit") or measure.unit, source="user")
                   ] if raw_filter else []
        direction = ordering["direction"] if ordering else shown_first
        order = (Order(by=by if by_change is not None else measure.key or measure.family, direction=direction,
                       label=shown_label or "")
                 if direction else Order(by=None, direction=None, label="in the order NG returned them"))
        _selection(tctx, store, ref=selection_ref, target=target, recipe=recipe, rows=rows, order=order,
                   filters=filters, complete=complete, narrowed=narrowed, coverage=coverage, result_ref=result_ref,
                   note=incomplete)

    set_value = None
    if set_row is not None:
        set_value = {"number": set_row["value"], "unit": set_row["unit"], "text": set_row["text"]}
    answer = ToolAnswer(
        tool="read_metrics",
        refs_out=RefsOut(object_refs=[one.summary() for one in created], selection_ref=selection_ref,
                         result_ref=result_ref),
        summary=summary, window=window, empty=empty, narrowed=narrowed, coverage=coverage,
        also_platforms=also, missing_ids=missing,
        extras={"windows": [one.to_json() for one in windows], "set_value": set_value, "unit": unit},
        notes=notes + ([offered_said] if offered_said else []) + _zero_print_notes(data, measure) + side_note)
    page_size = max(DEFAULT_PAGE_SIZE, min(MAX_PAGE_SIZE, ordering["limit"])) if ordering else DEFAULT_PAGE_SIZE
    return paged(answer, [_beside_page(row, measure.precision) for row in rows], page_size=page_size,
                 complete=complete, note=incomplete, order=shown_label)



#: NG's row lengths a total over a window is read at, finest first (the 5m, 1h, 6h and 1d tables).
TOTAL_MINUTES = (5, 60, 360, 1440)


def _rollup_of(tctx: ToolCtx, ng: NgClient, measure: MeasureRef) -> str | None:
    """How NG rolls the metric up into its coarser rows (avg, max or sum), as its metadata states; None when unsaid."""
    try:
        rows = ng_metadata(tctx, ng).view.metrics(measure.grain.platform, measure.grain.kind)
    except (NgError, Refusal, _CachedOnly.NotCached):
        return None
    said = next((row.get("rollup") for row in rows if row.get("metric") == measure.key), None)
    return said if said in ("avg", "max", "sum") else None


def _total_minutes(window: Window, objects: int) -> int:
    """The finest of NG's rows that one read of the whole window holds for every object."""
    length = (window.to - window.from_) / MINUTE_MS
    for minutes in TOTAL_MINUTES:
        rows = length / minutes
        if rows <= MAX_SAMPLES_PER_SERIES and rows * max(1, objects) <= MAX_SAMPLES_PER_READ:
            return minutes
    raise Refusal("unsupported", f"A total over {window.label} for {objects} objects needs more rows than one answer "
                                 "reads.", next_step="Narrow the set of objects, or say that it cannot be read in one "
                                                     "answer.")


def _window_total(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any], measure: MeasureRef,
                  target: _Target, period: Any) -> ToolAnswer:
    """values sum: each object's total over the window, added up here from the rows NG keeps, when NG adds the
    metric up over time; a metric NG averages or keeps the peak of is refused, and one NG says nothing of is said
    as a sum of its samples."""
    if args.get("filter") or args.get("compare_period") or args.get("set_aggregate") not in (None, "sum"):
        raise Refusal("malformed_request", "values sum is each object's total over the window; it is read alone, "
                                           "with ordering, or with set_aggregate sum.")
    ordering = args.get("ordering")
    if ordering and ordering.get("by") not in (None, "value"):
        raise Refusal("malformed_request", "A ranking of totals ranks by the total itself; leave ordering.by out.")
    if isinstance(period, LatestPeriod):
        raise Refusal("malformed_request", "A total is taken over a window; send a calendar, rolling or date period, "
                                           "not latest.")
    label = _label(measure)
    if not measure.key:
        raise Refusal("unsupported", f"{label} is a family of metrics, and a total is added up for one metric.",
                      next_step=f"{measure.ref} is a family: take one key from capabilities.")
    rollup = _rollup_of(tctx, ng, measure)
    if rollup in ("avg", "max"):
        kept = "averages its samples" if rollup == "avg" else "keeps the peak of its samples"
        raise Refusal("unsupported", f"NG keeps {label} as a level: it {kept} over time and never adds them up, so "
                                     "they do not add up to how many or how much there was in the window.",
                      detail={"measure": measure.ref, "rollup": rollup, "why": "not_added_over_time"},
                      next_step="Say that NG keeps no total of it over time; read values avg or max when the person "
                                "names one. A running count that only grows grew by its newest value minus its value "
                                "before the window: values last with compare_period {kind: previous}.")
    if rollup is None:
        # summing the samples of a level would invent a total, so only what NG states adds up is added up
        raise Refusal("unsupported", f"NG does not state that {label} adds up over time, so its samples are not added "
                                     "into a total.",
                      detail={"measure": measure.ref, "rollup": None, "why": "not_added_over_time"},
                      next_step="Say that NG states no total of it over time; read values avg or max when the person "
                                "names one, or values last with compare_period {kind: previous} for a count that "
                                "only grows.")
    window = _window(tctx, period)
    if target.relisted is not None and {platform for platform, _kind in target.grains} != {measure.grain.platform}:
        target = _target(tctx, store, args["subject"], ng, relist=False)
    if target.how == "scope":
        held = _held_scope_set(tctx, store, measure, target)
        if held is None:
            _scope_members(ng, measure, target)
        else:
            target.how, target.selection, target.subject = "selection", held, {"selection_ref": held.ref}
            target.item_ids, target.complete = _unique(held.item_ids), held.complete
    target.scope = None  # the rows are read by id, so even a set NG knows by a scope goes by its ids
    ids = target.item_ids or []
    if len(ids) > MAX_SERIES_OBJECTS:
        raise _too_many_series(len(ids))
    minutes = _total_minutes(window, len(ids))
    grain = _series_grain(target)
    start, end = _seconds(window)
    data: Any = None
    if ids:
        body = {"uuids": ids, "metric": [measure.key], "start": start, "end": end, "overrideInterval": minutes,
                "format": "json"}
        data = _ask_once(tctx, _question("read_metrics", measure, target, args, window=window, values="sum"), ng,
                         SERIES_PATH, body, ids=ids)
    metadata = _metadata(data)
    window = _as_used(window, metadata.get("start", start), metadata.get("end", end), bucket_minutes=minutes)
    step = span_words(minutes * MINUTE_MS)
    rows: list[dict[str, Any]] = []
    for item in _items(data):
        item_id = str(item.get("item_id") or "")
        if item_id not in ids or any(row["item_id"] == item_id for row in rows):
            continue
        held = target.known.get(item_id)
        if held is None and grain is not None:
            held = _listed_ref(tctx, store, item_id=item_id, name=item.get("label"), platform=grain[0],
                               kind=grain[1], class_=measure.grain.class_,
                               from_ref=target.subject.get("selection_ref"), verified_by="selection_member")
            if held is not None:
                target.known[item_id] = held
        points = _points(item.get("timeseries"))
        valued = [point for point in points if point[1] is not None]
        unit = _unit_of(item) or measure.unit
        total = sum(point[1] for point in valued) if valued else None
        rows.append({"item_id": item_id, "object_ref": held.ref if held else None,
                     "name": item.get("label") or (held.name if held else None),
                     "parent": item.get("parent") if isinstance(item.get("parent"), str) else None,
                     "platform": held.platform if held else (grain[0] if grain else None),
                     "kind": held.kind if held else (grain[1] if grain else None), "value": total,
                     "text": spoken_number(total, unit, precision=measure.precision), "unit": unit,
                     "rows": f"{len(valued)} of {len(points)} rows of {step} hold a value",
                     "first_at": valued[0][0] if valued else None,
                     "last_at": valued[-1][0] + minutes * MINUTE_MS if valued else None})
    for item_id in ids:
        if not any(row["item_id"] == item_id for row in rows):
            held = target.known.get(item_id)
            rows.append({"item_id": item_id, "object_ref": held.ref if held else None,
                         "name": held.name if held else UNNAMED, "parent": None,
                         "platform": held.platform if held else None, "kind": held.kind if held else None,
                         "value": None, "text": None, "unit": measure.unit, "rows": f"no row of {step} holds a value",
                         "first_at": None, "last_at": None})
    _with_display(tctx, ng, rows, target, {})
    with_value = [row for row in rows if row["value"] is not None]
    missing = [row["item_id"] for row in rows if row["value"] is None]
    # a total over part of the window is said with what it covers, never as the whole window's
    short = [row for row in with_value if row["first_at"] > window.from_ + minutes * MINUTE_MS
             or row["last_at"] < min(window.to, tctx.now_ms()) - minutes * MINUTE_MS]
    narrowed, ties, order_label = None, None, None
    if ordering:
        ranked = sorted(with_value, key=lambda row: row["value"], reverse=ordering["direction"] == "desc")
        kept, beyond = ranked[:ordering["limit"]], ranked[ordering["limit"]:]
        ties = ties_beyond(kept, beyond, len(beyond) + 1)
        order_label = f"{'highest' if ordering['direction'] == 'desc' else 'lowest'} total {label} first"
        narrowed = Narrowed(by=f"ranking: the {ordering['limit']} {order_label}", asked=len(rows),
                            outside=len(rows) - len(kept))
        rows = kept
    unit = next((row["unit"] for row in with_value if row.get("unit")), None) or measure.unit
    said = (f"each total adds up the object's rows of {step} in the window; NG adds {label} up over time, so its rows "
            "add up to the window's total" if rollup == "sum" else
            f"each value is the sum of the object's samples of {step} in the window: NG does not say whether {label} "
            "adds up over time, so this is a sum of samples, not a total NG states")
    notes = list(target.notes)
    person = [] if rollup == "sum" else [said[0].upper() + said[1:] + "."]
    if short:
        person.append(f"The total of {listed_names([str(row['name']) for row in short])} covers only part of the "
                      "window: NG holds no rows for the rest of it.")
    if missing:
        notes.append(f"{len(missing)} object(s) have no row with a value in the window, so no total; a missing row "
                     "is not zero.")
    summary: dict[str, Any] = {
        "measure": _measure_summary(measure), "values": "sum",
        "objects": {"asked": len(ids), "returned": len(rows), "with_value": len(with_value),
                    "without_value": len(missing), **_held_count(target)},
        "order": order_label, "filter": None, "total": {"row_minutes": minutes, "said": said},
        **rows_are("measurement", f"objects, each with its total {label} over the window"
                   + (f", ranked {order_label}" if order_label else ""))}
    if person:
        summary[SET_NOTE] = " ".join(person)
    if ties is not None:
        summary["ties_beyond"] = {key: ties[key] for key in ("position", "count", "at_least", "text")}
    set_row = None
    if args.get("set_aggregate") == "sum":
        value = sum(row["value"] for row in with_value) if with_value else None
        set_row = {"label": label, "value": value, "unit": unit,
                   "text": spoken_number(value, unit, precision=measure.precision), "items_count": len(with_value),
                   "items_dropped": {"acl": 0, "no_data": len(missing)}, "mode": "sum"}
        summary["set"] = {key: set_row[key] for key in ("value", "unit", "items_count", "items_dropped", "mode")}
    complete = target.complete and not short
    empty = None if with_value else empty_meaning("read_metrics/objects" if target.named else "read_metrics")
    columns = _object_columns() + [
        Column(key="value", label=f"Total {label}, {window.label}", unit=unit, unit_key=_key_of_unit(_items(data), unit),
               kind="number", precision=measure.precision),
        Column(key="rows", label="Rows read", kind="text")]
    stored: dict[str, Any] = {"rows": rows, "set": set_row, "windows": [window.to_json()]}
    if ties is not None:
        stored["ties_beyond"] = ties
    result_ref = store.allocate_ref(tctx.call, "r")
    recipe = _recipe(tctx, "read_metrics", args, window)
    also = _also_platforms(tctx, ng, target, None)
    _store_result(tctx, store, ref=result_ref, tool_name="read_metrics", recipe=recipe,
                  subject=target.result_subject([measure.ref]), shape="rows", columns=columns, data=stored,
                  summary=summary, window=window, values_mode="sum", empty=empty, narrowed=narrowed, coverage=None,
                  missing=missing, complete=complete, row_count=len(rows), also=also)
    set_value = ({"number": set_row["value"], "unit": set_row["unit"], "text": set_row["text"]}
                 if set_row is not None else None)
    answer = ToolAnswer(tool="read_metrics", refs_out=RefsOut(result_ref=result_ref), summary=summary, window=window,
                        empty=empty, narrowed=narrowed, also_platforms=also, missing_ids=missing,
                        extras={"windows": [window.to_json()], "set_value": set_value, "unit": unit},
                        notes=notes + person)
    incomplete = " ".join(notes + person) if not complete and (notes or person) else None
    return paged(answer, [_page_row({k: v for k, v in row.items() if k not in ("first_at", "last_at")})
                          for row in rows], complete=complete, note=incomplete, order=order_label)


def _other_side(tctx: ToolCtx, store: RefStore, ng: NgClient, measure: MeasureRef) -> dict[str, Any] | None:
    """The opposite side of the in/out or read/write pair a metric is one side of, when its kind records it: its key,
    NG's label and the ref the thread holds for it. None for a metric that names no side."""
    side = key_side(measure.key) if measure.measure_kind == "metric" else None
    if side is None or not measure.grain.class_:
        return None
    stem, rank = side
    try:
        rows, _digest = grain_measures(tctx, ng, measure.grain, "metric")
    except (NgError, Refusal):
        return None
    for row in rows:
        found = key_side(row.get("key"))
        if (found is None or found[0] != stem or found[1] == rank
                or (measure.family and row.get("family") and row["family"] != measure.family)
                or (measure.unit and row.get("unit") and row["unit"] != measure.unit)):
            continue
        held = next((one.ref for one in store.list_measure_refs(tctx.call)
                     if one.measure_kind == "metric" and one.key == row["key"]
                     and (one.grain.platform, one.grain.kind) == (measure.grain.platform, measure.grain.kind)), None)
        return {"key": row["key"], "label": row.get("label") or row["key"], **({"ref": held} if held else {})}
    return None


def _series_grain(target: _Target) -> tuple[str, str] | None:
    """The selection's one grain, needed to make refs for unnamed members since the series door omits platform;
    None once every member has a ref."""
    lacking = [one for one in target.item_ids or [] if one not in target.known]
    if not lacking:
        return None
    if len(target.grains) != 1:
        raise Refusal("unsupported", f"The set asked about spans several platforms and {len(lacking)} of its "
                                     "objects are not known by name here yet, so their series cannot be told apart.",
                      next_step=f"{target.subject.get('selection_ref')}: name the objects (o_ refs) or narrow the "
                                "selection to one platform first.")
    return target.grains[0]


def _points(series: Any) -> list[list[Any]]:
    """[[epoch_ms, value]] sorted by time; a null sample stays null. A time that cannot be read is left out."""
    if not isinstance(series, dict):
        return []
    points = []
    for stamp, value in series.items():
        at = _time_ms(stamp)
        if at is not None:
            points.append([at, _number(value)])
    points.sort(key=lambda point: point[0])
    return points


def _series_summary(ref: str, points: list[list[Any]]) -> dict[str, Any]:
    """Series stats (peak/min/avg/last); a null sample counts toward the point count but not the average."""
    valued = [point for point in points if point[1] is not None]
    peak = min_ = last = None
    if valued:
        top = max(valued, key=lambda point: (point[1], -point[0]))
        low = min(valued, key=lambda point: (point[1], point[0]))
        peak, min_ = {"value": top[1], "at": top[0]}, {"value": low[1], "at": low[0]}
        last = {"value": valued[-1][1], "at": valued[-1][0]}
    return {"object_ref": ref, "points": len(points), "peak": peak, "min": min_,
            "avg": mean_of(point[1] for point in valued), "last": last}


#: NG itself reads windows shorter than this from five-minute samples, longer ones from hourly averages.
NG_FIVE_MINUTE_WINDOW_MS = 36 * HOUR_MS


def default_interval_minutes(window: Window, objects: int = 1) -> int:
    """Default series resolution: matches NG's own (5 min up to ~1.5 days, then hourly), falling back to hourly
    when too many objects for 5-min samples."""
    length = window.to - window.from_
    if length < 5 * MINUTE_MS:
        return 1
    if length < NG_FIVE_MINUTE_WINDOW_MS and length / (5 * MINUTE_MS) * max(1, objects) <= MAX_SAMPLES_PER_READ:
        return 5
    return 60


#: A row's status, and the column marking it, when its newest sample is no current value of the window.
STALE = "stale"
SAMPLE_STATE = Column(key="sample_state", label="Sample", kind="status")
#: The table NG's exporter reads, by how far back the window starts (Exporter.ts, ExporterLimits): its sample spacing.
NG_TABLES_BY_START = ((90 * 24 * HOUR_MS, 5), (180 * 24 * HOUR_MS, 60), (360 * 24 * HOUR_MS, 360))
NG_COARSEST_MINUTES = 1440
#: Twice the longest interval NG lets a collector fetch at (60 min), so an hourly-fed device is never stale.
STALE_GRACE_MS = 2 * HOUR_MS


def ng_spacing_ms(window: Window, now_ms: int) -> int:
    """The spacing of the samples NG's exporter reads for a window, chosen by how far back the window starts."""
    back = now_ms - window.from_
    minutes = next((one for limit, one in NG_TABLES_BY_START if back < limit), NG_COARSEST_MINUTES)
    return minutes * MINUTE_MS


def stale_times(times: dict[Any, Any], window: Window, now_ms: int) -> set[Any]:
    """The keys whose newest sample is no current value: behind the read's newest sample by more than one of NG's
    samples plus STALE_GRACE_MS, or behind the period's end by more than two (NG keeps complete buckets only) plus
    it. Never for a window read only some hours of each day, whose samples end with those hours."""
    known = {key: at for key, at in times.items() if isinstance(at, int) and not isinstance(at, bool)}
    if not known or window.hours:
        return set()
    newest, end, spacing = max(known.values()), min(window.to, now_ms), ng_spacing_ms(window, now_ms)
    return {key for key, at in known.items()
            if newest - at > spacing + STALE_GRACE_MS or end - at > 2 * spacing + STALE_GRACE_MS}


def _age_words(ms: int) -> str:
    for size, unit in ((24 * HOUR_MS, "day"), (HOUR_MS, "hour"), (MINUTE_MS, "minute")):
        if ms >= size or unit == "minute":
            count = max(1, ms // size)
            return f"{count} {unit}{'s' if count != 1 else ''}"
    return ""


def stale_sentence(stale: list[tuple[str, int]], window: Window, now_ms: int, timezone: str | None, *,
                   total: bool = False) -> str:
    """What a person reads of values whose newest sample is stale: whose, from when and how long before the end of
    the period; with `total`, that the set total holds them."""
    end, one = min(window.to, now_ms), len(stale) == 1
    said = "; ".join(f"{name}'s newest sample is from {moment(at, timezone)}, {_age_words(end - at)} before the end "
                     "of the period" for name, at in stale[:NAMES_SAID])
    more = f" ({len(stale) - NAMES_SAID} more likewise)" if len(stale) > NAMES_SAID else ""
    return (f"Stale: {said}{more}, so {'that value is' if one else 'those values are'} not current and marked stale"
            + (f"; the set total includes {'it' if one else 'them'}, so it is no current total." if total else "."))


#: Coarser samples asked once more, in turn, when a past window came back without a single sample: NG keeps its finest
#: samples for days only, its hourly and daily ones far longer (on .40: 5-minute from 15 days back, daily from 45).
COARSER_MINUTES = (60, 1440)
#: A window that began longer ago than this may lie before NG's finest samples; a newer one has them in any
#: installation, so its empty read stands.
FINE_SAMPLES_KEPT_MS = 7 * 24 * HOUR_MS
COARSER_WORDS = {60: "hourly", 1440: "daily"}


def _sampled(data: Any) -> bool:
    return any(point[1] is not None for item in _items(data) for point in _points(item.get("timeseries")))


def _coarser_samples(ng: NgClient, data: Any, body: dict[str, Any], window: Window, minutes: int,
                     now_ms: int) -> tuple[Any, int] | None:
    """A series read of a past window that NG answered without a single sample, read once more at each coarser
    interval NG keeps longer, until one has samples: the answer and its interval; None when the read had samples,
    the window is recent, or no coarser read has any (then the empty answer stands). A window kept to some hours of
    the day is never read in daily samples."""
    if _sampled(data) or now_ms - window.from_ < FINE_SAMPLES_KEPT_MS:
        return None
    for coarser in COARSER_MINUTES:
        if coarser <= minutes or (window.hours is not None and coarser > 60):
            continue
        try:
            again = ng.post(SERIES_PATH, {**body, "overrideInterval": coarser})
        except NgError:
            return None
        if _sampled(again):
            return again, coarser
    return None


def _sample_minutes(window: Window, step_minutes: int, objects: int) -> int | None:
    """Finest sample interval within the read's bounds and no longer than the step; None when even the step is too fine."""
    length = (window.to - window.from_) / MINUTE_MS
    for minutes in SAMPLE_MINUTES:
        if minutes > step_minutes:
            break
        per_series = length / minutes
        if per_series <= MAX_SAMPLES_PER_SERIES and per_series * max(1, objects) <= MAX_SAMPLES_PER_READ:
            return minutes
    return None


def _spacing(points: list[list[Any]]) -> int | None:
    """How far apart NG's samples are, as the middle of the gaps between neighbouring samples; None below two."""
    gaps = sorted(later[0] - earlier[0] for earlier, later in zip(points, points[1:]) if later[0] > earlier[0])
    return gaps[len(gaps) // 2] if gaps else None


def _fold(points: list[list[Any]], spans: list[StepSpan], values: str, unit: str | None,
          precision: int | None = None) -> list[dict[str, Any]]:
    """Per-step average/high/low from raw samples; a step with no sample has no value, never zero."""
    valued = [point for point in points if point[1] is not None]
    times = [point[0] for point in valued]
    out: list[dict[str, Any]] = []
    for span in spans:
        inside = valued[bisect_left(times, span.from_):bisect_left(times, span.to)]
        value: float | None = None
        at: int | None = None
        if inside and values == "avg":
            value = mean_of(point[1] for point in inside)
        elif inside and values == "max":
            value, at = max(((point[1], -point[0]) for point in inside))
            at = -at
        elif inside:
            value, at = min(((point[1], point[0]) for point in inside))
        out.append({**span.to_json(), "value": value, "text": spoken_number(value, unit, precision=precision), "at": at,
                    "samples": len(inside)})
    return out


def _in_stretches(points: list[list[Any]], spans: list[StepSpan]) -> list[list[Any]]:
    """The samples taken inside the stretches, in order."""
    return [point for point in points if any(span.from_ <= point[0] < span.to for span in spans)]


def _step_notes(step: Step, asked_minutes: int, seen: int | None) -> list[str]:
    """Notes when NG answered coarser samples than asked, or when a step holds at most one sample."""
    notes = []
    if seen is not None and seen > asked_minutes * MINUTE_MS:
        notes.append(f"NG answered samples {span_words(seen)} apart, not {span_words(asked_minutes * MINUTE_MS)}; "
                     f"{STEP_VALUES_WORDS[step.values]} of each {step.every} is taken from those.")
    if seen is not None and step.values != "avg" and seen >= STEP_MINUTES[step.every] * MINUTE_MS:
        notes.append(f"Each {step.every} holds at most one of NG's samples here, so "
                     f"{STEP_VALUES_WORDS[step.values]} of each {step.every} is that one sample, an average of its "
                     "own stretch; it is not said as a peak.")
    return notes


#: Said when a ranked set larger than one chart is drawn by its first objects.
SERIES_CUT_SAID = ("One chart draws at most {shown} objects: the first {shown} of the {total}{order} are drawn, and "
                   "the other {rest} are not.")
#: Said when members of a held set are on platforms whose metrics hold no key of the one the chart reads.
SERIES_READS_SAID = "This chart reads the {platform} metric {label}:"
SERIES_KEY_SAID = "{rest} of the {total} objects (on {others}) do not record it, so they are not drawn."
#: Said when the members' platform keeps a metric of that key in another unit or meaning.
SERIES_OTHER_SAID = ("{rest} of the {total} objects (on {others}) record a metric by that name with another unit or "
                     "meaning, so they are not drawn.")
#: Said when NG's metrics of the members' platform could not be read.
SERIES_UNKNOWN_SAID = ("{rest} of the {total} objects (on {others}) are not drawn: whether they record it could not be "
                       "read from XorMon.")


def _members_keeping_its_key(tctx: ToolCtx, store: RefStore, ng: NgClient, measure: MeasureRef,
                             target: _Target) -> tuple[list[str], str | None, dict[str, dict[str, Any]]]:
    """A held set over several platforms, read by ids with the measure's one key. Each member is placed by its ref or
    by the row the set was read with. A platform is read only when its NG metrics hold the key in the measure's unit
    and family and no concept of the catalogue sets it apart there; members elsewhere, or whose metrics cannot be
    read, are said and never read as having no data, and the model is told which ref draws those keeping the measure
    by another key (NG's metadata, as a kind read over every platform finds it). Gives the members kept, what is said
    of the others and the rows by id (to name the members read)."""
    ids = target.item_ids or []
    selection = target.selection
    if selection is None or len({platform for platform, _kind in target.grains}) < 2:
        return ids, None, {}
    rows: dict[str, dict[str, Any]] = {}
    if selection.result_ref:
        try:
            rows = {row["item_id"]: row for row in rows_of(store.read_result_data(tctx.call, selection.result_ref))
                    if isinstance(row, dict) and isinstance(row.get("item_id"), str)}
        except Refusal as exc:
            if exc.code not in ("result_expired", "unknown_ref"):
                raise

    def placed(one: str) -> tuple[Any, Any, Any]:
        held = target.known.get(one)
        if held is not None:
            return held.platform, held.kind, held.class_
        row = rows.get(one) or {}
        return (row.get("platform") or row.get("hw_type"), row.get("kind") or row.get("subsystem"),
                row["class"] if isinstance(row.get("class"), str) else None)

    own, key = (measure.grain.platform, measure.grain.kind), str(measure.key)
    mine = (measure.grain.platform, key)
    grains: dict[tuple[str, str], Any] = {}
    for one in ids:
        platform, kind, class_ = placed(one)
        if isinstance(platform, str) and platform and isinstance(kind, str) and kind and (platform, kind) != own:
            grains.setdefault((platform, kind), class_)
    own_rows = _grain_metrics(tctx, ng, measure.grain.platform, measure.grain.kind, class_=measure.grain.class_)
    itself = next((row for row in own_rows or [] if row.get("key") == measure.key), None)
    recorded: dict[tuple[str, str], set[str] | None] = {own: {str(row["key"]) for row in own_rows or []
                                                              if row.get("key")} or None}
    rows_of_grain: dict[tuple[str, str], list[dict[str, Any]]] = {}
    for (platform, kind), class_ in grains.items():
        metrics = _grain_metrics(tctx, ng, platform, kind, class_=class_)
        rows_of_grain[(platform, kind)] = metrics or []
        recorded[(platform, kind)] = {str(row["key"]) for row in metrics if row.get("key")} if metrics else None
    concepts = bound_concepts(tctx, measure.grain.kind, [mine, *((platform, key) for platform, _kind in grains)])

    def means_it(grain: tuple[str, str], row: dict[str, Any]) -> bool:
        """The key's own row on a grain is this measure: the same unit and family where both say one, and no concept
        of the catalogue sets it apart or rules it out there."""
        stated = itself or {}
        return (all(not row.get(one) or not stated.get(one) or row[one] == stated[one] for one in ("unit", "family"))
                and not concept_apart(tctx, grain[1], mine, (grain[0], key))
                and not ruled_out(tctx, concepts, grain[0], key, grain[1]))

    # read / absent (no such key) / other (the key with another unit or meaning) / unknown (metrics not read)
    reads: dict[tuple[str, str], str] = {own: "read"}
    for grain in grains:
        row = next((one for one in rows_of_grain[grain] if one.get("key") == key), None)
        reads[grain] = ("unknown" if recorded[grain] is None else "absent" if row is None
                        else "read" if means_it(grain, row) else "other")
    apart: dict[str, list[str]] = {"absent": [], "other": [], "unknown": []}
    for one in ids:
        platform, kind, _class = placed(one)
        verdict = reads.get((platform, kind), "read")  # a member nothing places is judged by _series_grain
        if verdict != "read":
            apart[verdict].append(one)
    if not any(apart.values()):
        return ids, None, rows
    gone = {one for way in apart.values() for one in way}
    kept, total = [one for one in ids if one not in gone], len(ids)
    # another key is offered only if every platform of the set holding it means this measure by it
    other: dict[tuple[str, str], str] = {}
    for grain, verdict in reads.items():
        if verdict in ("absent", "other") and itself is not None:
            alike = [row for row in rows_of_grain[grain]
                     if not concept_apart(tctx, grain[1], mine, (grain[0], str(row.get("key"))))]
            found = _same_measure(measure, itself, own_rows or [], alike)
            if found and found != key:
                other[grain] = found
    if other:
        bound = bound_concepts(tctx, measure.grain.kind, [mine, *((grain[0], one) for grain, one in other.items())])
        other = {grain: one for grain, one in other.items() if not ruled_out(tctx, bound, grain[0], one, grain[1])}
    with_members = {tuple(placed(one)[:2]) for one in ids}
    meant = {grain: key if reads.get(grain) == "read" else other.get(grain) for grain in recorded
             if grain in with_members}
    by_key: dict[str, list[tuple[str, str]]] = {}
    counts: dict[str, int] = {}
    for one in apart["absent"] + apart["other"]:
        platform, kind, _class = placed(one)
        alt = other.get((platform, kind))
        if alt is None or any(alt in (held or ()) and meant.get(grain) != alt for grain, held in recorded.items()
                              if grain in meant):
            continue
        if (platform, kind) not in by_key.setdefault(alt, []):
            by_key[alt].append((platform, kind))
        counts[alt] = counts.get(alt, 0) + 1
    told, offers = _read_them_by(store, tctx, by_key, counts) if by_key else ("", [])
    rest = ("Read the series of each other platform of the set with that platform's own measure from capabilities, or "
            "say they were not drawn.")
    if told and sum(counts.values()) < len(gone):
        told += f" {rest}"
    if not kept:
        raise Refusal("unknown_measure", f"{_label(measure)} is a metric of {measure.grain.platform}, and none of the "
                                         f"{total} objects of the set is shown to record it.",
                      detail={"platforms": _unique(placed(one)[0] for one in gone),
                              **({"same_measure": offers} if offers else {})},
                      next_step=(f"Of the set, {told}" if told else
                                 "Read the series of each platform of the set with that platform's own measure from "
                                 "capabilities."))
    said = " ".join([SERIES_READS_SAID.format(platform=measure.grain.platform, label=_label(measure))] + [
        text.format(rest=len(apart[way]), total=total, others=_listed(_unique(placed(one)[0] for one in apart[way])))
        for way, text in (("absent", SERIES_KEY_SAID), ("other", SERIES_OTHER_SAID), ("unknown", SERIES_UNKNOWN_SAID))
        if apart[way]])
    target.notes.append(f"{said} " + (f"Of those, {told}" if told else rest))
    target.item_ids, target.complete = kept, False
    target.grains = [grain for grain in target.grains if reads.get(grain, "read") == "read"]
    return kept, said, rows


def _read_them_by(store: RefStore, tctx: ToolCtx, by_key: dict[str, list[tuple[str, str]]],
                  counts: dict[str, int]) -> tuple[str, list[dict[str, Any]]]:
    """What the model is told of members set apart whose platforms keep this measure by another key: the measure ref
    the thread holds for that key, else to take it from capabilities; one read draws every member of a key."""
    held = store.list_measure_refs(tctx.call)
    offers, said = [], []
    for key, grains in sorted(by_key.items(), key=lambda one: -counts[one[0]]):
        ref = next((one.ref for one in held if one.measure_kind == "metric" and one.key == key
                    and (one.grain.platform, one.grain.kind) in grains), None)
        platforms = _unique(platform for platform, _kind in grains)
        offers.append({"key": key, "platforms": platforms, "objects": counts[key], "measure_ref": ref})
        how = (f"read_series over the same subject with measure_ref {ref} draws them" if ref else
               f"take the {key} measure of {platforms[0]} from capabilities and read the same subject with it")
        said.append(f"{counts[key]} of them keep this measure as {key} (on {_listed(platforms)}): {how}")
    return "; ".join(said) + ".", offers


def _named_from_rows(tctx: ToolCtx, store: RefStore, target: _Target, ids: list[str],
                     rows: dict[str, dict[str, Any]]) -> None:
    """Members about to be read that nobody named yet get refs from the rows the set was read with."""
    for one in ids:
        row = rows.get(one)
        if one in target.known or row is None or target.selection is None:
            continue
        made = _listed_ref(tctx, store, item_id=one, name=row.get("name") or row.get("label"),
                           platform=row.get("platform") or row.get("hw_type"),
                           kind=row.get("kind") or row.get("subsystem"),
                           class_=row["class"] if isinstance(row.get("class"), str) else None,
                           from_ref=target.selection.ref, verified_by="selection_member")
        if made is not None:
            target.known[one] = made


def _too_many_series(objects: int) -> Refusal:
    return Refusal("unsupported", f"The scope holds {objects} objects, too many series for one answer (at most "
                                  f"{MAX_SERIES_OBJECTS}).",
                   detail={"objects": objects, "max": MAX_SERIES_OBJECTS},
                   next_step="Rank or filter it with read_metrics first, then read_series with subject selection_ref "
                             "of that set.")


def _held_scope_set(tctx: ToolCtx, store: RefStore, measure: MeasureRef, target: _Target) -> Selection | None:
    """The newest whole set the thread holds that is exactly the scope's objects on the measure's grain."""
    scope = target.scope
    assert scope is not None
    grain = (measure.grain.platform, measure.grain.kind)
    wanted = (scope.kind, scope.container_id, frozenset(scope.platforms))
    for selection in sorted(store.list_selections(tctx.call), key=lambda one: one.created_at, reverse=True):
        if (not selection.complete or not selection.item_ids
                or any((one.platform, one.kind) != grain for one in selection.grains)):
            continue
        same = _selection_scope(tctx, store, selection)
        if same is not None and (same.kind, same.container_id, frozenset(same.platforms)) == wanted:
            return selection
    return None


def _scope_members(ng: NgClient, measure: MeasureRef, target: _Target) -> None:
    """The members of a small scope on the measure's platform, listed once so their series are read by id; a scope
    of more than MAX_SERIES_OBJECTS is refused with its count before anything else is read."""
    scope = target.scope
    assert scope is not None
    platform, kind = measure.grain.platform, measure.grain.kind
    if scope.platforms and platform not in scope.platforms:
        raise Refusal("unknown_measure", f"{_label(measure)} is a measure of {platform} {kind}; it cannot be read on "
                                         f"the {kind} objects of {_listed(scope.platforms)}.",
                      detail={"measure_platform": platform, "subject_platforms": list(scope.platforms)},
                      next_step=f"{measure.ref} is for {platform} only: take a measure of the other platform from "
                                "capabilities.")
    subject: dict[str, Any] = {"subsystem": kind, "hw_type": platform}
    if scope.class_:
        subject["class"] = scope.class_
    if scope.container_id:
        subject["container"] = {"item_id": scope.container_id}
    blamed = [scope.container_id] if scope.container_id else []
    counted = _count_of(_items_call(ng, {"subject": subject, "count": True}, [], blamed))
    if counted > MAX_SERIES_OBJECTS:
        raise _too_many_series(counted)
    rows, total, _data = _read_items(ng, {"subject": subject}, [], blamed, MAX_SERIES_OBJECTS + 1)
    ids = _unique(str(row["item_id"]) for row in rows if row.get("item_id") and not bookkeeping_row(row))
    if len(ids) > MAX_SERIES_OBJECTS:
        raise _too_many_series(len(ids))
    target.item_ids = ids
    target.platforms, target.grains = [platform], [(platform, kind)]
    target.complete = len(rows) >= total


#: Events of one object, and of all objects, the model is shown; every event stays in the stored result.
MAX_EVENTS_SAID = 10
MAX_EVENTS_LISTED = 50
UNNAMED = "an object NG gave no name for"
EVENTS_DRAFT = ("A count draft over this result lists the events found, or says that none was found; the course "
                "itself stays a value draft.")


def _sized(asked: Any) -> bool:
    return asked is not None and not isinstance(asked, bool) and isinstance(asked, (int, float))


def _threshold_in(value: float, asked: Any, held: Any, label: str) -> float:
    """A threshold in the unit the series is kept in: given in that unit, or in one the unit table converts."""
    if not asked or not held or _printed(asked) == _printed(held):
        return value
    converted = _in_metric_unit(value, str(asked), str(held))
    if converted is not None:
        return converted
    raise Refusal("malformed_request", f"detect.unit {asked} is no unit {label} can be said in (it is kept in "
                                       f"{_printed(held)}); send the value in {_printed(held)}, or leave unit out.",
                  detail={"unit": asked, "kept_in": _printed(held)})


def _detect_spec(raw: Any, measure: MeasureRef) -> Spec | None:
    if raw is None:
        return None
    try:
        spec = spec_of(raw)
    except SpecError as exc:
        raise Refusal("malformed_request", f"{exc}.", next_step="Send detect as its schema says, or leave it out.") \
            from None
    if spec.value is not None and (spec.kind in THRESHOLD_KINDS or spec.jump == "absolute"):
        _threshold_in(spec.value, raw.get("unit"), measure.unit, _label(measure))
    return spec


def _looked_for(spec: Spec, raw: dict[str, Any], measure: MeasureRef, unit: str | None) -> tuple[str, str]:
    """What was looked for, one and many: 'stretch with CPU above 80 %'."""
    label = _label(measure)
    if spec.kind in THRESHOLD_KINDS:
        threshold = f"{_OP_WORDS[str(spec.op)]} {spoken_number(spec.value, raw.get('unit') or unit, exact=True)}"
        one, many = f"stretch with {label} {threshold}", f"stretches with {label} {threshold}"
    elif spec.kind == "jump":
        # a percentage's own change is in percentage points, so a relative size says what it is relative to
        size = (f"{_rounded(float(spec.value or 0))} % of its value" if spec.jump == "percent"
                else _signed(float(spec.value or 0), raw.get("unit") or unit, None, None).lstrip("+"))
        return (f"change of {label} by {size} or more from one sample to the next",
                f"changes of {label} by {size} or more from one sample to the next")
    elif spec.kind == "zero":
        one, many = f"stretch with {label} at 0", f"stretches with {label} at 0"
    elif spec.kind == "flatline":
        one, many = f"stretch with {label} unchanged", f"stretches with {label} unchanged"
    else:
        one, many = f"stretch without a sample of {label}", f"stretches without a sample of {label}"
    if spec.min_minutes is not None:
        lasting = f" lasting at least {span_words(spec.min_minutes * MINUTE_MS)}"
    elif spec.kind == "flatline":
        lasting = f" over at least {FLAT_SAMPLES} samples"
    else:
        lasting = ""
    return one + lasting, many + lasting


def _event_row(one: dict[str, Any], event: dict[str, Any], kind: str, unit: str | None,
               precision: int | None, *, below: bool = False) -> dict[str, Any]:
    """One event as a stored row; below a threshold its extreme is the lowest sample, said as that."""
    row: dict[str, Any] = {"object_ref": one["object_ref"], "item_id": one["item_id"], "name": one["name"],
                           **page_field(one["item_id"]),
                           "parent": one["parent"], "event": kind, "start": event["start"], "end": event["end"],
                           "minutes": event["minutes"], "duration": duration_words(event["minutes"]),
                           "from_start": event["from_start"], "to_end": event["to_end"]}
    for key in ("before", "after", "peak", "value"):
        if _sized(event.get(key)):
            row[key] = event[key]
            row[f"{key}_text"] = spoken_number(event[key], unit, precision=precision)
    if event.get("peak_at") is not None:
        row["peak_at"] = event["peak_at"]
    if below and "peak" in row:
        row["low"], row["low_text"], row["low_at"] = row.pop("peak"), row.pop("peak_text"), row.pop("peak_at", None)
    if _sized(event.get("change")):
        row.update({"change": event["change"], "direction": event["direction"],
                    "change_text": _signed(event["change"], unit, None, precision)})
        if _sized(event.get("percent")):
            row["percent"] = event["percent"]
    return row


def _said_event(row: dict[str, Any]) -> dict[str, Any]:
    return {key: row[key] for key in ("start", "end", "duration", "from_start", "to_end", "before_text",
                                      "after_text", "peak_text", "peak_at", "low_text", "low_at", "value_text",
                                      "change_text")
            if key in row}


#: How the time of an event stands to NG's samples, whatever their spacing.
RESOLUTION_RULE = ("each time is the start of the stretch its sample stands for, so anything shorter between two "
                   "samples may not show; no event is made across a missing sample")
#: Objects named for one spacing when the objects read are sampled at different spacing.
NAMED_PER_SPACING = 3


def apart_by_object(steps: dict[str, int], names: dict[str, str]) -> str:
    """'for A 5 minutes apart and for B 10 minutes apart': each spacing with the objects sampled at it."""
    groups: dict[int, list[str]] = {}
    for item_id, step_ms in steps.items():
        groups.setdefault(step_ms, []).append(names[item_id])
    said = {step_ms: listed_names(members) if len(members) <= NAMED_PER_SPACING else f"{len(members)} objects"
            for step_ms, members in groups.items()}
    return listed_names([f"for {who} {span_words(step_ms)} apart" for step_ms, who in sorted(said.items())])


#: A series with too few samples to tell its spacing, where NG holds no value between them.
FEW_SAID = ("only {samples} samples, too few to tell how far apart they are; NG holds no value at {empty} times "
            "between them, where a missing sample would not show")


def _series_events(series: list[dict[str, Any]], spec: Spec, measure: MeasureRef, raw: dict[str, Any],
                   window: Window, minutes: int, absent: list[str], now_ms: int) -> dict[str, Any]:
    """Each series' events at its own spacing, shown and stored; `absent` names objects NG returned no series for."""
    spacing: dict[str, Spacing] = {one["item_id"]: spacing_of(one["points"], minutes * MINUTE_MS) for one in series}
    steps = {item_id: told.step_ms for item_id, told in spacing.items()}
    rows: list[dict[str, Any]] = []
    objects: list[dict[str, Any]] = []
    said: dict[str, dict[str, Any]] = {}
    unit = next((one["unit"] for one in series if one.get("unit")), None) or measure.unit
    scaled = spec.value is not None and (spec.kind in THRESHOLD_KINDS or spec.jump == "absolute")
    listed = 0
    for one in series:
        held = (Spec(kind=spec.kind, op=spec.op, jump=spec.jump, min_minutes=spec.min_minutes,
                     value=_threshold_in(float(spec.value or 0), raw.get("unit"), one["unit"], _label(measure)))
                if scaled else spec)
        found = detect(one["points"], held, step_ms=steps[one["item_id"]], start_ms=window.from_,
                       end_ms=min(window.to, now_ms), precision=measure.precision)
        mine = [_event_row(one, event, spec.kind, one["unit"] or unit, measure.precision,
                           below=spec.op in ("lt", "le")) for event in found["events"]]
        rows += mine
        objects.append({"object_ref": one["object_ref"], "item_id": one["item_id"], "name": one["name"],
                        "found": len(mine), "stretches": found["stretches"], "minutes_past": found["minutes_past"],
                        "past_said": duration_words(found["minutes_past"]) if found["minutes_past"] else None,
                        "from_zero": found["from_zero"], "samples": found["samples"],
                        "resolution_minutes": steps[one["item_id"]] // MINUTE_MS,
                        "spacing_ms": steps[one["item_id"]], "spacing_by": spacing[one["item_id"]].by})
        unsure = bridged(one["points"], steps[one["item_id"]]) if spacing[one["item_id"]].by == "few_samples" else []
        shown = mine[:max(0, min(MAX_EVENTS_SAID, MAX_EVENTS_LISTED - listed))]
        listed += len(shown)
        said[one["item_id"]] = {"found": len(mine), "stretches": found["stretches"],
                                "listed": [_said_event(row) for row in shown],
                                **({"minutes_past": found["minutes_past"]} if found["minutes_past"] else {}),
                                **({"from_zero": found["from_zero"]} if found["from_zero"] else {}),
                                **({"not_known": FEW_SAID.format(samples=found["samples"], empty=len(unsure))}
                                   if unsure else {})}
    singular, plural = _looked_for(spec, raw, measure, unit)
    # an object without a sample has no spacing of its own to tell
    with_samples = {one["item_id"] for one in objects if one["samples"]}
    sampled = {item_id: step_ms for item_id, step_ms in steps.items() if item_id in with_samples} or steps
    spacings = sorted(set(sampled.values())) or [minutes * MINUTE_MS]
    if len(spacings) == 1:
        apart = span_words(spacings[0])
        resolution = (f"NG's samples {apart} apart: each time is the start of the {apart} its sample stands for, so "
                      "anything shorter between two samples may not show; no event is made across a missing sample")
    else:
        names = {one["item_id"]: one["name"] or UNNAMED for one in objects}
        resolution = (f"NG's samples, {apart_by_object(sampled, names)}, each object's events found at its own "
                      f"spacing: {RESOLUTION_RULE}")
        for item_id, step_ms in steps.items():
            said[item_id]["resolution_minutes"] = step_ms // MINUTE_MS
    one_spacing = spacings[0] // MINUTE_MS if len(spacings) == 1 else None
    # a series without any sample still has its gap; a series NG never returned is looked at by no kind
    without = [one["name"] or UNNAMED for one in objects if not one["samples"] and spec.kind != "gap"] + absent
    stored = {"kind": spec.kind, "looked_for": [singular, plural], "resolution_minutes": one_spacing,
              "resolution": resolution, "rows": rows, "objects": objects, "without_samples": without}
    summary: dict[str, Any] = {"looked_for": plural, "found": len(rows), "said": resolution, "draft": EVENTS_DRAFT}
    if one_spacing is not None:
        summary["resolution_minutes"] = one_spacing
    if without:
        summary["without_samples"] = len(without)
    if listed < len(rows):
        summary["listed"] = f"{listed} of the {len(rows)} events are listed by series; the others are in the result"
    if spec.kind == "longest_above" and rows and len(objects) > 1:
        longest = max(rows, key=lambda row: (row["minutes"], -row["start"]))
        summary["longest_of_all"] = {"object_ref": longest["object_ref"], "name": longest["name"],
                                     **_said_event(longest)}
    return {"said": said, "stored": stored, "summary": summary}


@tool("read_series")
@reads_ng
def read_series(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    """The series of one metric on named objects; points are stored for a chart, the model gets a summary. A period
    with a step (e.g. "peak of each day") reads finer samples and folds them per step, so a day's peak is its
    highest sample, not the highest of day averages."""
    measure = _metric_of(tctx, store, args["measure_ref"])
    if not measure.key:
        raise Refusal("unsupported", f"{_label(measure)} is a family of metrics, and a series is read for one "
                                     "metric.",
                      next_step=f"{measure.ref} is a family: read it with read_metrics, or take one key from "
                                "capabilities.")
    spec = _detect_spec(args.get("detect"), measure)
    target = _target(tctx, store, args["subject"], ng)
    if target.relisted is not None and {platform for platform, _kind in target.grains} != {measure.grain.platform}:
        # the series door reads a scope on the measure's one platform only, so a listing over more goes by its rows
        target = _target(tctx, store, args["subject"], ng, relist=False)
    _check_kind(target, measure, ng)
    if target.how == "scope":
        every = _every_platform(tctx, store, measure, target, by_family=False)
        held = _held_scope_set(tctx, store, measure, target)
        if held is None:
            _scope_members(ng, measure, target)
        elif len(_unique(held.item_ids)) > MAX_SERIES_OBJECTS:
            raise _too_many_series(len(_unique(held.item_ids)))
        else:
            # the thread already holds exactly these objects: read as that set, not listed again
            target.how, target.selection, target.subject = "selection", held, {"selection_ref": held.ref}
            target.item_ids, target.complete = _unique(held.item_ids), held.complete
        if every is not None:
            # the series door reads one platform's members by id: the others are said, never dropped unsaid
            target.notes.append(every.series_said(measure))
            target.complete = False
    target.scope = None  # the series door takes object ids only, so even a set NG knows by a scope goes by its ids
    ids, key_said, read_rows = _members_keeping_its_key(tctx, store, ng, measure, target)
    order = target.selection.order if target.selection is not None else None
    series_cut = None
    if len(ids) > MAX_SERIES_OBJECTS and order is not None and order.by and order.direction in ("asc", "desc"):
        # a ranked set is drawn by its first ones, and the rest are said to the person
        series_cut = SERIES_CUT_SAID.format(shown=MAX_SERIES_OBJECTS, total=len(ids),
                                            order=f" ({order.label})" if order.label else "",
                                            rest=len(ids) - MAX_SERIES_OBJECTS)
        target.notes.append(series_cut)
        ids = target.item_ids = ids[:MAX_SERIES_OBJECTS]
        target.complete = False
    if len(ids) > MAX_SERIES_OBJECTS:
        raise Refusal("malformed_request", f"{len(ids)} objects is too many series for one answer (at most "
                                           f"{MAX_SERIES_OBJECTS}); narrow the selection first.",
                      detail={"objects": len(ids), "max": MAX_SERIES_OBJECTS},
                      next_step=f"Rank the set with read_metrics (ordering) and read_series over that ranked set: its "
                                f"first {MAX_SERIES_OBJECTS} are drawn. Or say that one chart draws at most "
                                f"{MAX_SERIES_OBJECTS} objects and ask which; it is no question XorMon cannot answer.")
    period = parse_period(args["period"])
    window = _window(tctx, period, steps=True, hours=True)
    step: Step | None = getattr(period, "step", None)
    bucket, interval = args.get("bucket"), args.get("interval_minutes")
    spans: list[StepSpan] = []
    if step is not None and spec is not None:
        raise Refusal("malformed_request", "detect looks at NG's own samples, and a period with step folds them "
                                           "first; leave period.step out.")
    if step is not None:
        if (interval is not None and interval != STEP_MINUTES[step.every]) or (bucket and bucket != step.every):
            raise Refusal("malformed_request", f"the step of this read is the period's ({step.every}); leave bucket "
                                               "and interval_minutes out.")
        spans = step_spans(window, step.every)
        if len(spans) > MAX_STEPS:
            raise Refusal("unsupported", f"{window.label} holds {len(spans)} steps of a {step.every}; one answer "
                                         f"reads at most {MAX_STEPS} for each object.",
                          next_step="Say that so many steps are not read in one answer; a shorter period or a "
                                    "longer step only when the person names one.")
        objects = len(ids)
        sample = _sample_minutes(window, STEP_MINUTES[step.every], objects)
        if sample is None:
            raise Refusal("unsupported", f"Reading {STEP_VALUES_WORDS[step.values]} of each {step.every} for "
                                         f"{objects} objects over {window.label} needs more samples than one "
                                         "answer reads.",
                          next_step="Narrow the set of objects, or say that it cannot be read in one answer.")
        minutes = sample
    elif interval is not None or bucket:
        minutes = interval or BUCKET_MINUTES[str(bucket)]
        check_step_fits(minutes, window)
    else:
        minutes = default_interval_minutes(window, len(ids))
    _named_from_rows(tctx, store, target, ids, read_rows)
    grain = _series_grain(target)

    start, end = _seconds(window)
    data: Any = None
    kept_longer: str | None = None
    if ids:
        body = {"uuids": ids, "metric": [measure.key], "start": start, "end": end, "overrideInterval": minutes,
                "format": "json"}
        data = _ask_once(tctx, _question("read_series", measure, target, args, window=window), ng, SERIES_PATH,
                         body, ids=ids)
        # never for steps or for events looked for in the samples: a daily average hides the peak that passed a line
        coarser = (None if step is not None or args.get("detect")
                   else _coarser_samples(ng, data, body, window, minutes, tctx.now_ms()))
        if coarser is not None:
            # NG no longer keeps the finer samples of this window: the coarser ones it keeps longer were read
            kept_longer = (f"NG no longer keeps the {minutes}-minute samples of {window.label}; its "
                           f"{COARSER_WORDS[coarser[1]]} samples were read.")
            data, minutes = coarser
    metadata = _metadata(data)
    window = _as_used(window, metadata.get("start", start), metadata.get("end", end),
                      bucket_minutes=STEP_MINUTES[step.every] if step is not None else minutes)

    asked = set(ids)
    notes = list(target.notes) + ([kept_longer] if kept_longer else [])
    by_item: dict[str, dict[str, Any]] = {}
    for item in _items(data):
        item_id = str(item.get("item_id") or "")
        if item_id not in asked or item_id in by_item:
            continue
        held = target.known.get(item_id)
        if held is None and grain is not None:
            # a selection member named for the first time: by NG's own label, on the selection's one grain
            held = _listed_ref(tctx, store, item_id=item_id, name=item.get("label"), platform=grain[0],
                               kind=grain[1], class_=measure.grain.class_,
                               from_ref=target.subject.get("selection_ref"),
                               verified_by="listing" if target.how == "scope" else "selection_member")
            if held is not None:
                target.known[item_id] = held
        # the parent the series door names is kept, so two objects that share a name stay distinguishable
        by_item[item_id] = {"item_id": item_id, "object_ref": held.ref if held else None,
                            "name": item.get("label") or (held.name if held else None),
                            "parent": item.get("parent") if isinstance(item.get("parent"), str) else None,
                            "platform": held.platform if held else (grain[0] if grain else None),
                            "kind": held.kind if held else (grain[1] if grain else None), "key": measure.key,
                            "unit": _unit_of(item) or measure.unit, "points": _points(item.get("timeseries"))}
    series = [by_item[one] for one in ids if one in by_item]
    if window.hours is not None:
        stretches = hour_spans(window)
        for one in series:
            one["points"] = _in_stretches(one["points"], stretches)
        notes.append(f"Only {hours_words(window.hours)} of each day was read ({len(stretches)} "
                     f"stretch{'es' if len(stretches) != 1 else ''}); samples outside these hours are left out.")

    step_rows: list[dict[str, Any]] = []
    if step is not None:
        seen = None
        for one in series:
            valued = [point for point in one["points"] if point[1] is not None]
            seen = seen or _spacing(valued)
            one["steps"] = _fold(one["points"], spans, step.values, one["unit"], measure.precision)
            # for a step-based series, points are the steps: a peak at its sample time, an average at the step's start
            one["points"] = [[cell["at"] if cell["at"] is not None else cell["from"], cell["value"]]
                             for cell in one["steps"]]
            step_rows += [{"object_ref": one["object_ref"], "name": one["name"], "step": cell["label"],
                           "from": cell["from"], "to": cell["to"], "partial": cell["partial"], "value": cell["value"],
                           "text": cell["text"], "at": cell["at"], "samples": cell["samples"]}
                          for cell in one["steps"]]
        notes += _step_notes(step, minutes, seen)
        # a peak's precision follows the sample interval asked for (coarser answers are noted above)
        sampled = minutes
        window = Window(kind=window.kind, label=step_label(window.label, step, sampled), from_=window.from_,
                        to=window.to, timezone=window.timezone, note=window.note,
                        bucket_minutes=window.bucket_minutes).in_hours(window.hours)

    # NG's own chart lines cover the whole window, never only some hours of each day
    if step is None and measure.key and window.hours is None:
        _series_shown_with(tctx, ng, measure, series, window, notes)
    absent = [target.known[one].name if one in target.known else UNNAMED for one in ids if one not in by_item]
    events = (_series_events(series, spec, measure, args.get("detect") or {}, window, minutes, absent,
                             tctx.now_ms()) if spec else None)
    unnamed = [one for one in series if one["object_ref"] is None]
    if unnamed:
        notes.append(f"{len(unnamed)} series came back without a name to hang a ref on; they are stored under "
                     "result_ref but not summarised here.")
    summaries = [{**_series_summary(one["object_ref"], one["points"]),
                  **({"ng_chart": {one["shown_with"]["chart"]: {line["label"]: line["text"]
                                                                for line in one["shown_with"]["lines"]}}}
                     if one.get("shown_with") else {}),
                  **({"events": events["said"][one["item_id"]]} if events is not None else {})}
                 for one in series if one["object_ref"]]
    with_values = {one["item_id"] for one in series if any(point[1] is not None for point in one["points"])}
    missing = [one for one in ids if one not in with_values]
    empty = empty_meaning("read_series/objects") if not with_values else None
    latest = max((one["last"]["at"] for one in summaries if one["last"]), default=None)
    unit = next((one["unit"] for one in series if one.get("unit")), None) or measure.unit
    # a window shorter than NG's sampling holds no sample: said, with the newest sample before it offered apart
    offered: list[dict[str, Any]] = []
    offered_said: str | None = None
    if missing and step is None and window.to - window.from_ < SHORT_WINDOW_MS:
        offered, offered_said = _newest_before(ng, measure, target, missing, window)
        if offered_said:
            notes.append(offered_said)
    # little data is asked about too: NG's outages in the window say why the course has holes
    # hours of each day leave gaps between them by design, so only a whole window is judged thin
    little = [one["item_id"] for one in series if step is None and window.hours is None
              and one["item_id"] in with_values and _thin(one["points"], window, minutes, tctx.now_ms())]
    why = (_why_no_data(ng, measure, target, missing + little, window, offered=[one["item_id"] for one in offered])
           if missing or little else [])

    # a metric that came back without a single value may be kept on other kinds of the platform: they are named
    others = (_kept_on_other_kinds(tctx, ng, measure)
              if ids and not any(point[1] is not None for one in series for point in one["points"]) else [])
    if others:
        meta = ng_metadata(tctx, ng)
        notes.append(kept_on_other_kinds_note(meta.name_of(measure.grain.platform), _label(measure),
                                              meta.view.kind_label(measure.grain.platform, measure.grain.kind)
                                              or measure.grain.kind, others))

    result_ref = store.allocate_ref(tctx.call, "r")
    summary: dict[str, Any] = {
        "measure": _measure_summary(measure), "bucket_minutes": window.bucket_minutes, "series": len(series),
        "points": sum(len(one["points"]) for one in series), "objects_without_values": len(missing), "unit": unit,
        "points_are": "stored under result_ref for the chart, not in this answer",
        **rows_are("series", f"objects, each with the samples of {_label(measure)}")}
    if any(one.get("shown_with") for one in series):
        summary["beside"] = BESIDE_SAID
    if others:
        summary[KEPT_ON_OTHER_KINDS] = others
    unsettled = unit_not_confirmed(metadata_in_cache(tctx), measure)
    if unsettled or series_cut or key_said:
        summary[SET_NOTE] = " ".join(one for one in (key_said, series_cut, unsettled) if one)
    if unsettled:
        summary["unit_evidence"] = unit_evidence(metadata_in_cache(tctx), measure)
    unit_key = _key_of_unit(_items(data), unit)
    columns = [Column(key="time", label="Time", kind="time"),
               Column(key="value", label=_label(measure), unit=unit, unit_key=unit_key, kind="number",
                      precision=measure.precision)]
    if step is not None:
        took = step_took(step.values, sampled)
        summary["step"] = {
            "every": step.every, "values": step.values, "steps": len(spans), "sample_minutes": sampled,
            "asked_sample_minutes": minutes,
            "said": (f"each point is {took} of one {step.every} (the {step.every}s of {window.timezone}); "
                     + ("its time is when that sample was taken" if step.values != "avg"
                        else f"its time is the start of its {step.every}")
                     + "; a step the window cuts short is marked partial, one without a sample has no value")}
        summary["points_are"] = (f"one point per {step.every}; the rows here are the steps, each with its value and, "
                                 "for a peak or a low, the time it was taken")
        columns = [Column(key="time", label="Time of the sample" if step.values != "avg"
                          else f"Start of the {step.every}", kind="time"),
                   Column(key="value", label=f"{_label(measure)}, {took} of each {step.every}", unit=unit,
                          unit_key=unit_key, kind="number", precision=measure.precision)]
    if offered:
        summary["newest_before_window"] = {"said": offered_said, "samples": [_page_row(one) for one in offered]}
    if events is not None:
        summary["detect"] = events["summary"]
    stored: dict[str, Any] = {"series": series}
    if events is not None:
        stored["events"] = events["stored"]
    if offered:
        stored["newest_before_window"] = {"said": offered_said, "samples": offered}
    if why:
        summary["collection"] = _why_summary(target, why)
        stored["collection"] = why
    also = _also_platforms(tctx, ng, target, None)
    _store_result(tctx, store, ref=result_ref, tool_name="read_series", recipe=_recipe(tctx, "read_series", args,
                                                                                         window),
                  subject=target.result_subject([measure.ref]), shape="series", columns=columns,
                  data=stored, summary=summary, window=window, values_mode=step.values if step else None,
                  empty=empty, narrowed=None, coverage=None, missing=missing, complete=target.complete,
                  point_count=summary["points"], series_count=len(series), latest_sample_at=latest, also=also)
    answer = ToolAnswer(tool="read_series", refs_out=RefsOut(result_ref=result_ref), summary=summary, window=window,
                        empty=empty, also_platforms=also, missing_ids=missing, extras={"series": summaries},
                        notes=notes)
    if step is None:
        return answer
    return paged(answer, step_rows, complete=target.complete, order=f"by object, then {step.every} by {step.every}")



def _histograms(data: Any) -> list[dict[str, Any]]:
    spread = data.get("distribution") if isinstance(data, dict) else None
    found = spread.get("histograms") if isinstance(spread, dict) else None
    return [one for one in (found or []) if isinstance(one, dict)]


def _compact_histogram(histogram: dict[str, Any]) -> dict[str, Any]:
    """Bins as [lower, upper, count]; only the last bin includes its upper bound."""
    bins = [[one.get("lower"), one.get("upper"), one.get("count")] for one in histogram.get("bins") or []
            if isinstance(one, dict)]
    return {"platform": histogram.get("platform"), "kind": histogram.get("kind"), "key": histogram.get("key"),
            "label": histogram.get("label"), "unit": _unit_of(histogram),
            "item_count": histogram.get("item_count"), "measured_count": histogram.get("measured_count"),
            "missing_count": histogram.get("missing_count"), "bins": bins}


@tool("distribution")
@reads_ng
def distribution(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    """Value distribution across a set, binned per platform x kind x key x unit; an object without a value falls in
    no bin."""
    measure = _metric_of(tctx, store, args["measure_ref"])
    target = _target(tctx, store, args["subject"], ng)
    kind = _check_kind(target, measure, ng)
    period = parse_period(args["period"])
    # a distribution is one value per object by what it is: the statistic said is read, the course never asked
    values, statistic_assumed = _values_mode(tctx, args, period)
    window = _window(tctx, period)
    every = _every_platform(tctx, store, measure, target, by_family=False)
    body: dict[str, Any] = {"values": values, **(every.body() if every is not None else _measure_body(measure)),
                            "scope": target.door_scope(kind), "start": window.from_, "end": window.to}
    if args.get("bins") is not None:
        body["bins"] = args["bins"]
    question = _question("distribution", measure, target, args, window=window, values=values)
    data = _ask_once(tctx, question, ng, DISTRIBUTION_PATH, body, ids=target.door_ids)
    metadata = _metadata(data) if every is None else every.metadata(_metadata(data))
    window = _as_used(window, *_door_bounds(metadata, 0))
    spread = data.get("distribution") if isinstance(data, dict) else None
    bins_requested = spread.get("bins_requested") if isinstance(spread, dict) else None

    rows = _metric_rows(data, target, compare=False, precision=measure.precision)
    _with_display(tctx, ng, rows, target, _door_parents(_items(data)))
    unit, mixed = _answer_unit(rows, measure)
    timed = values == "last"
    newest_sample, sample_time, times_failed = (_stamp_sample_times(ng, rows, window, measure) if timed
                                                else (None, None, None))
    histograms = _histograms(data)
    coverage, unmeasured = _coverage(metadata, kind)
    _other_keys_said(tctx, ng, measure, kind, coverage)
    without_value = _without_value(rows, compare=False)
    missing = _missing(target, rows, without_value, narrowed=False)
    coverage.items_dropped = ItemsDropped(no_data=len(missing), acl=0, other=0)
    complete = target.complete and not unmeasured
    measured = sum(int(_number(one.get("measured_count")) or 0) for one in histograms)
    empty = None
    if not measured:
        empty = empty_meaning("distribution/objects" if target.named else "distribution")
    notes = (_incomplete_note(target, unmeasured, 0) + ([mixed] if mixed else [])
             + ([every.said(measure)] if every is not None else [])
             + _count_differs(target, _asked_count(target, metadata)) + ([times_failed] if times_failed else []))

    ctx = tctx.call
    result_ref = store.allocate_ref(ctx, "r")
    selection_ref = store.allocate_ref(ctx, "s") if target.how == "scope" else None
    recipe = _recipe(tctx, "distribution", args, window)
    summary = {"measure": _measure_summary(measure), "values": values, "histograms": len(histograms),
               "bins_requested": bins_requested,
               "objects": {"returned": len(rows), "with_value": len(rows) - len(without_value),
                           "without_value": len(without_value), **_held_count(target)},
               "values_per_object_are": "stored under result_ref, not in this answer",
               # the stored rows are the values per object; the bins beside them are said by the histograms
               **rows_are("measurement", f"objects, each with its {values} {_label(measure)}")}
    if statistic_assumed:
        summary[STATISTIC_ASSUMED] = statistic_assumed
    if every is not None:
        summary["measure"]["read_as_family"] = _read_as_family(measure, metadata)
    if timed:
        summary["sample_time"] = sample_time
    if mixed:
        summary["units"] = mixed
    columns = _object_columns() + [Column(key="value", label=f"{_label(measure)}, {window.label}", unit=unit,
                                          unit_key=_key_of_unit(_items(data), unit), kind="number")]
    if mixed:
        columns.append(Column(key="unit", label="Unit", kind="text"))
    if timed:
        columns.append(Column(key="time", label="Sample time", kind="time"))
    also = _also_platforms(tctx, ng, target, kind)
    _store_result(tctx, store, ref=result_ref, tool_name="distribution", recipe=recipe,
                  subject=target.result_subject([measure.ref]), shape="distribution", columns=columns,
                  data={"histograms": histograms, "rows": rows, "windows": [window.to_json()]}, summary=summary,
                  window=window, values_mode=values, empty=empty, narrowed=None, coverage=coverage,
                  missing=missing, complete=complete, row_count=len(rows), latest_sample_at=newest_sample,
                  also=also)
    if selection_ref is not None:
        _selection(tctx, store, ref=selection_ref, target=target, recipe=recipe, rows=rows,
                   order=Order(by=None, direction=None, label="in the order NG returned them"), filters=[],
                   complete=complete, narrowed=None, coverage=coverage, result_ref=result_ref,
                   note=" ".join(notes) if not complete and notes else None)
    return ToolAnswer(tool="distribution", refs_out=RefsOut(selection_ref=selection_ref, result_ref=result_ref),
                      summary=summary, window=window, empty=empty, coverage=coverage,
                      also_platforms=also, missing_ids=missing,
                      extras={"histograms": [_compact_histogram(one) for one in histograms]},
                      notes=notes + _zero_print_notes(data, measure))



def _definitions(ng: NgClient, grains: list[tuple[str, str]]) -> dict[tuple[str, str], list[dict[str, Any]]]:
    out: dict[tuple[str, str], list[dict[str, Any]]] = {}
    for platform, kind in grains:
        try:
            listed = ng.get(property_definitions_path(platform, kind))
        except NgError as exc:
            raise exc.refusal() from exc
        out[(platform, kind)] = [row for row in (listed if isinstance(listed, list) else _items(listed))
                                 if isinstance(row, dict) and row.get("property_name")]
    return out


def _property_names(tctx: ToolCtx, store: RefStore, ng: NgClient, target: _Target,
                    args: dict[str, Any], labels: dict[str, str] | None = None,
                    pending: dict[str, Any] | None = None) -> list[str]:
    """Resolves asked property names/refs against NG's definitions for the subject's grains; unknown names are
    refused with the known list, or, given `pending`, kept there to be checked against what the objects store."""
    labels = labels if labels is not None else {}
    names: list[str] = []
    for ref in args.get("property_refs") or []:
        measure = store.get_measure_ref(tctx.call, ref)
        if measure.measure_kind != "property":
            raise Refusal("wrong_ref_kind", wrong_kind_sentence(measure), for_person=True,
                          next_step=f"{ref} is a metric: read it with read_metrics or read_series.")
        if not measure.key:
            raise Refusal("wrong_ref_kind", "That property names no single setting NG can read.",
                          next_step=f"{ref} names a family, not one property; take a p_ ref from capabilities.")
        grain = (measure.grain.platform, measure.grain.kind)
        fits = grain in target.grains if target.grains else measure.grain.kind in target.kinds
        if not fits:
            raise Refusal("unknown_measure", f"{_label(measure)} is a property of {grain[0]} {grain[1]}; the "
                                             "objects asked are not of that platform and kind.",
                          detail={"property_grain": list(grain), "subject_grains": [list(one) for one in target.grains]})
        names.append(measure.key)
        if measure.label and measure.key not in labels:
            labels[measure.key] = measure.label
    asked = [str(one) for one in args.get("properties") or []]
    if not asked and not names:
        # nothing named: read every property NG defines for the objects' kinds, in NG's order
        if not target.grains:
            raise Refusal("malformed_request", "Name the properties to read, or read named objects: every property "
                                               "is read only for objects whose platform and kind are known.")
        for rows in _definitions(ng, target.grains).values():
            for row in rows:
                label = " ".join(str(row.get("label") or "").split())
                if label and row["property_name"] not in labels:
                    labels[row["property_name"]] = label
                names.append(row["property_name"])
        return _unique(names)
    if asked:
        if not target.grains:
            raise Refusal("malformed_request", "property names are checked on a platform and kind; name the platform "
                                               "in the scope, or send property refs from capabilities.")
        known = _definitions(ng, target.grains)
        exact = {row["property_name"] for rows in known.values() for row in rows}
        for rows in known.values():
            for row in rows:
                label = " ".join(str(row.get("label") or "").split())
                if label and row["property_name"] not in labels:
                    labels[row["property_name"]] = label
        loose: dict[str, set[str]] = {}
        for rows in known.values():
            for row in rows:
                for word in (row["property_name"], row.get("label")):
                    if isinstance(word, str) and word:
                        loose.setdefault(word.casefold(), set()).add(row["property_name"])
        unknown = []
        for name in asked:
            if name in exact:
                names.append(name)
            elif len(loose.get(name.casefold(), ())) == 1:
                names.append(next(iter(loose[name.casefold()])))
            else:
                unknown.append(name)
        if unknown:
            listing = {f"{platform}/{kind}": [row["property_name"] for row in rows]
                       for (platform, kind), rows in known.items()}
            if pending is None:
                raise _not_a_property(unknown, listing)
            # NG's definitions are not all it stores: the read itself says whether the objects keep the key
            pending.update(unknown=unknown, known=listing)
            names += unknown
    return _unique(names)


def _not_a_property(unknown: list[str], listing: dict[str, list[str]]) -> Refusal:
    return Refusal("unknown_measure", f"{_listed(unknown)} {'is' if len(unknown) == 1 else 'are'} not a "
                                      "configuration property of the asked objects.",
                   detail={"unknown": unknown, "known": listing},
                   next_step="The known properties are in detail.known.")


def _typed_value(cell: Any) -> dict[str, Any]:
    if not isinstance(cell, dict):
        return {"value": cell, "unit": None, "raw": None if cell is None else str(cell), "type": None, "label": None,
                "text": "" if cell is None else str(cell)}
    unit = str(cell.get("unit") or "").strip() or None
    value = cell.get("value")
    display = cell.get("display")
    if (isinstance(value, float) and invalid_value(value)) or (value is None and invalid_value(cell.get("raw"))) or (
            cell.get("type") in (None, "number") and invalid_value(value)):
        # nothing of the stored text is kept, so no later step can say it
        return {"value": None, "unit": unit, "raw": None, "type": cell.get("type"), "label": cell.get("label"),
                "text": NO_VALID_VALUE, "invalid": NO_VALID_VALUE}
    if cell.get("type") == YES_NO_TYPE or isinstance(value, bool):
        raw = cell.get("raw")
        return _as_yes_no({"value": value, "unit": unit, "raw": raw, "type": cell.get("type"),
                           "label": cell.get("label"), "text": "" if raw is None else str(raw)})
    stepped = False
    if isinstance(display, dict) and _number(display.get("value")) is not None:
        text, stepped = _spoken(value, unit, display)
    elif _number(value) is not None:
        text, stepped = _spoken(value, unit)
    else:
        text = str(cell.get("raw") if cell.get("raw") is not None else ("" if value is None else value))
    return {"value": value, "unit": unit, "raw": cell.get("raw"), "type": cell.get("type"), "label": cell.get("label"),
            "text": text, **({"stepped": True} if stepped else {})}



def _configuration_value(cell: Any, *, dictionary_missing: bool) -> dict[str, Any]:
    """A dictionary-free number has no declared unit; retain its value without guessing one from its key."""
    typed = _typed_value(cell)
    if (dictionary_missing and not typed.get("unit") and typed.get("type") in (None, "number")
            and _number(typed.get("value")) is not None):
        raw = typed.get("raw")
        shown = raw.strip() if isinstance(raw, str) and raw.strip() else typed["text"]
        typed = {**typed, "unit_unknown": True, "text": f"{shown} (unit not supplied by XorMon)"}
    return typed

def _flag_like(cell: dict[str, Any]) -> bool:
    """A value without a unit that spells a flag (0/1, true/false), whatever NG typed it as."""
    held = cell.get("value") if cell.get("value") is not None else cell.get("raw")
    return not cell.get("unit") and flag_of(held) is not None


def _as_yes_no(cell: dict[str, Any]) -> dict[str, Any]:
    """The stored cell of a yes/no flag: NG's value and raw kept, said as yes or no."""
    flag = flag_of(cell.get("value")) if cell.get("value") is not None else flag_of(cell.get("raw"))
    if flag is None:
        return cell
    return {**cell, "type": YES_NO_TYPE, "text": yes_no(flag)}


def _yes_no_declared(meta: NgMetadata | None, rows: list[dict[str, Any]]) -> set[tuple[str, str, str]]:
    """(platform, kind, key) of the properties NG's typed definitions declare yes/no; asked only for the kinds whose
    rows hold a 0/1 value, so no other read reaches NG for them."""
    if meta is None:
        return set()
    grains = sorted({(row["platform"], row["kind"]) for row in rows
                     if isinstance(row.get("platform"), str) and isinstance(row.get("kind"), str)
                     and any(cell.get("type") != YES_NO_TYPE and _flag_like(cell)
                             for cell in row["properties"].values())})
    declared: set[tuple[str, str, str]] = set()
    for platform, kind in grains:
        try:
            definitions = meta.view.properties(platform, kind)
        except (NgError, Refusal, _CachedOnly.NotCached):
            continue  # definitions NG cannot give now leave the value as NG stored it
        declared |= {(platform, kind, str(one["property_name"])) for one in definitions
                     if isinstance(one, dict) and one.get("property_name") and declares_yes_no(one)}
    return declared


def _property_refs(tctx: ToolCtx, store: RefStore, target: _Target, names: list[str],
                   labels: dict[str, str]) -> dict[str, str]:
    """A stable property ref (p_) per grain/key, reused if already held, so later claims never name a property by a
    label they made up."""
    ctx = tctx.call
    held = {(one.grain.platform, one.grain.kind, one.key): one for one in store.list_measure_refs(ctx)
            if one.measure_kind == "property" and one.key}
    classes = {obj.platform: obj.class_ for obj in target.objects if obj.class_}
    if target.scope is not None and target.scope.class_:
        classes.update({platform: target.scope.class_ for platform, _kind in target.grains})
    out: dict[str, str] = {}
    for name in names:
        for platform, kind in target.grains:
            old = held.get((platform, kind, name))
            if old is None:
                try:
                    old = MeasureRef(
                        ref=store.allocate_ref(ctx, "p"), measure_kind="property",
                        grain=Grain(class_=classes.get(platform), platform=platform, kind=kind), key=name,
                        family=None, unit=None, label=labels.get(name), shortcut=None, direction="unknown",
                        source="ng-metadata", ng_metadata_version=None,
                        catalog_version=tctx.catalog.catalog_version(),
                        origin=MeasureOrigin(turn_seq=_turn_seq(tctx), phrase=None, how="capabilities"))
                except ValueError:
                    continue  # a key NG spells in a way a ref cannot hold stays without one
                store.put_measure_ref(ctx, old)
                held[(platform, kind, name)] = old
            out.setdefault(name, old.ref)
    return out


def _counted(tctx: ToolCtx, meta: NgMetadata | None, target: _Target, rows: list[dict[str, Any]],
             labels: dict[str, str]) -> list[CountedKinds]:
    """The other kinds the properties read count ('Port Count' and the switch's Port objects), from the metadata
    the rows' labels came from; none without it."""
    read = _unique((row["platform"], row["kind"], name, labels.get(name) or name) for row in rows
                   if isinstance(row.get("platform"), str) and isinstance(row.get("kind"), str)
                   for name in row["properties"])
    if meta is None or not read:
        return []
    return counted_kinds(tctx, meta, read, leave_out=[one.name for one in target.objects if one.name])


def _counted_under(target: _Target, group: CountedKinds) -> str | None:
    """The one object of the group's grain the objects it counts lie under, when the call named exactly one."""
    refs = _unique(one.ref for one in target.objects if (one.platform, one.kind) == (group.platform, group.kind))
    return refs[0] if len(refs) == 1 else None


def _property_column(rows: list[dict[str, Any]], name: str, label: str) -> tuple[Column, tuple[str, ...]]:
    """A number column only when NG gives the values one unit the window can show them in; else NG's print stays."""
    numbers = [(row, cell) for row in rows if isinstance(cell := row["properties"].get(name), dict)
               and cell.get("type") not in (YES_NO_TYPE, "timestamp") and not is_time_unit(cell.get("unit"))
               and _number(cell.get("value")) is not None]
    units = {cell["unit"] for _row, cell in numbers if cell.get("unit")}
    if len(units) != 1 or not all(drawn_as_said(cell.get("unit"), cell.get("stepped")) for _row, cell in numbers):
        return Column(key=f"properties.{name}", label=label, kind="text"), ()
    unit = units.pop()
    held = Column(key=f"properties.{name}", label=label, kind="number", unit=printable_unit(unit),
                  unit_key=unit_key_of(unit))
    bare = {" ".join(str(row.get(f"{field}_label") or row.get(field) or "") for field in ("platform", "kind"))
            for row, cell in numbers if not cell.get("unit")}
    return held, tuple(sorted(bare))


def _no_unit_notes(typed: list[tuple[Column, tuple[str, ...]]]) -> list[str]:
    """One note per set of kinds NG gives no unit on, naming every column that shares it."""
    shared: dict[tuple[str, ...], list[str]] = {}
    for held, bare in typed:
        if bare:
            shared.setdefault(bare, []).append(held.label)
    return [f"NG gives no unit for {_listed(labels)} on {_listed(bare)}: the numbers there are shown as NG stores "
            "them, without a unit." for bare, labels in shared.items()]


#: What a set of objects' values of one numeric property can be taken as, each object counted once.
PROPERTY_TOTALS = ("sum", "avg", "min", "max")


def _check_total(args: dict[str, Any], names: list[str]) -> str | None:
    """The set total asked of a property read; one numeric property only, so nothing unlike is added up."""
    mode = args.get("set_aggregate")
    if not mode:
        return None
    if mode not in PROPERTY_TOTALS:
        raise Refusal("malformed_request", f"set_aggregate is one of {', '.join(PROPERTY_TOTALS)}.")
    if len(names) != 1:
        raise Refusal("malformed_request", "A set total adds up one property: name exactly one.",
                      detail={"properties": names},
                      next_step="Send one property (property_refs or properties) with set_aggregate; read another "
                                "property's total in its own call.")
    return mode


#: Told the model beside a read of one number per object that was not asked for their total.
SET_TOTAL_OFFER = ("none read: set_aggregate (sum, avg, min or max) gives one number over these objects, added up by "
                   "code")
#: NG's unit keys of quantities that make no amount when added over objects: durations, shares, readings.
NOT_ADDED_UNITS = frozenset({"days", "second", "millisecond", "timestamp", "percent", "ratio", "compression_factor",
                             "multiples", "temperature", "voltage", "decibel_milliwatts", "sfp_power", "sfp_power_in",
                             "sfp_power_out", "phase", "rpm"})


def adds_up(unit: Any) -> bool:
    """False for a quantity whose values over several objects are not added into one amount."""
    return not (isinstance(unit, str) and unit.strip() in NOT_ADDED_UNITS)


#: At most this many measures that add up are named beside a sum refused.
MAX_ADDED_NAMED = 3
NOT_ADDED_STEP = "Send set_aggregate avg, min or max for one number over these objects, or show each one's value"


def not_added(label: str, unit: Any, instead: list[str] | None = None) -> Refusal:
    """The refusal of a sum over objects of a quantity that does not add up, with the average and what adds up."""
    step = NOT_ADDED_STEP + (f"; what NG records of it that adds up, read with set_aggregate sum: "
                             f"{' or '.join(instead)}" if instead else "")
    return Refusal("malformed_request", f"{label} ({printable_unit(unit)}) is not an amount that adds up over "
                                        "objects: its sum would mean nothing.", next_step=step + ".")


def _added_instead(tctx: ToolCtx, store: RefStore, ng: NgClient, measure: MeasureRef) -> list[str]:
    """Measures of the same kind that add up, offered under the measure's word or in its NG family, its label first."""
    word, grain = measure.origin.offered_under, (measure.grain.platform, measure.grain.kind)
    held = [one for one in store.list_measure_refs(tctx.call)
            if one.ref != measure.ref and (one.grain.platform, one.grain.kind) == grain and one.unit
            and adds_up(one.unit) and ((word and one.origin.offered_under == word)
                                       or (measure.family and one.family == measure.family))]
    held.sort(key=lambda one: one.label != measure.label)
    named = [_in_unit(one.long_label or _label(one), one.unit, one.shortcut)
             + (f" (read_metrics measure_ref {one.ref})" if one.measure_kind == "metric"
                else f" (read_properties properties [{one.key}])") for one in held]
    if not named and measure.family and measure.grain.class_:
        try:
            rows, _digest = grain_measures(tctx, ng, measure.grain, "metric")
        except (NgError, Refusal):
            rows = []
        named = [_in_unit(row.get("label") or row["key"], row["unit"], row.get("shortcut"))
                 + f" (key {row['key']}; take its ref from capabilities)" for row in rows
                 if row.get("family") == measure.family and row["key"] != measure.key and row.get("unit")
                 and adds_up(row["unit"])]
    return named[:MAX_ADDED_NAMED]


def _in_unit(name: str, unit: Any, shortcut: Any) -> str:
    printed = printable_unit(unit, shortcut=shortcut)
    return name if not printed or printed in name.split() else f"{name} in {printed}"


def _total_offered(rows: list[dict[str, Any]], names: list[str]) -> bool:
    """True when one property read over several objects holds a number in one unit that adds up."""
    if len(names) != 1 or len(rows) < 2:
        return False
    held = [cell for row in rows if isinstance(cell := row["properties"].get(names[0]), dict)
            and cell.get("value") not in (None, "")]
    return (bool(held) and len({cell.get("unit") for cell in held}) == 1 and adds_up(held[0].get("unit"))
            and all(cell.get("type") not in (YES_NO_TYPE, "timestamp") and _number(cell.get("value")) is not None
                    for cell in held))


#: The most of the kinds' other properties named beside a set total or its offer.
OTHER_PROPERTIES_NAMED = 30
#: Said beside a set total or its offer when NG's definitions of the kinds are at hand.
TOTAL_OF_OTHERS = (" Another quantity's total reads the property that counts it: read_properties with its key in "
                   "properties and set_aggregate; other_properties are NG's other properties of these kinds, "
                   "key: label")


def _amount_like(row: dict[str, Any]) -> bool:
    """False for a property NG types as no amount: not a number, a yes/no, a closed list or one that does not add up."""
    return (row.get("type") in (None, "number") and not declares_yes_no(row) and adds_up(row.get("unit"))
            and not (isinstance(row.get("allowed_values"), list) and row["allowed_values"]))


def _kind_definitions(tctx: ToolCtx, ng: NgClient, target: _Target, by_name: bool) -> list[dict[str, Any]]:
    """NG's property definitions of the kinds read: as the cache holds them, else as the name check just read them."""
    meta = metadata_in_cache(tctx)
    rows: list[dict[str, Any]] = []
    unheld: list[tuple[str, str]] = []
    for platform, kind in target.grains:
        try:
            held = meta.view.properties(platform, kind) if meta is not None else []
        except (_CachedOnly.NotCached, NgError, Refusal):
            held = []
        rows += held
        if not held:
            unheld.append((platform, kind))
    if unheld and by_name:
        try:
            rows += [row for listed in _definitions(ng, unheld).values() for row in listed]
        except Refusal:
            pass  # the names were checked a moment ago; a list NG cannot give now names nothing more
    return rows


def _total_of(tctx: ToolCtx, ng: NgClient, target: _Target, name: str, label: str, by_name: bool) -> dict[str, Any]:
    """The one property a set total adds up, beside the kinds' other properties by NG's key and label."""
    others: dict[str, str] = {}
    for row in _kind_definitions(tctx, ng, target, by_name):
        key = str(row.get("property_name") or "")
        if key and key != name and key not in others and _amount_like(row):
            others[key] = " ".join(str(row.get("label") or "").split()) or key
    said = f"{label} ({name}) only." if label != name else f"{name} only."
    if not others:
        return {"total_of": said}
    listed = dict(list(others.items())[:OTHER_PROPERTIES_NAMED])
    more = (f"; {len(others) - len(listed)} more are not listed: a name NG does not define is refused with every "
            "known one" if len(others) > len(listed) else "")
    return {"total_of": said + TOTAL_OF_OTHERS + more, "other_properties": listed}


def _property_total(rows: list[dict[str, Any]], name: str, mode: str, label: str, *, unanswered: list[str],
                    complete: bool) -> dict[str, Any]:
    """The total of one numeric property over the objects read, each once; an object without a number is left
    out and counted, never read as zero."""
    known: list[tuple[str, float | int]] = []
    without: list[str] = []
    words = 0
    units: set[str | None] = set()
    for row in rows:
        cell = row["properties"].get(name)
        if isinstance(cell, dict) and cell.get("type") == YES_NO_TYPE:
            raise Refusal("malformed_request", f"{label} is a yes or no: it is counted, not added up.",
                          next_step="Count the objects with it set: list_objects with a condition on it.")
        if isinstance(cell, dict) and cell.get("type") == "timestamp":
            raise Refusal("malformed_request", f"{label} is a moment in time, not an amount: it is not added up.")
        number = _number(cell.get("value")) if isinstance(cell, dict) else None
        if number is None:
            without.append(row["item_id"])
            if isinstance(cell, dict) and cell.get("value") not in (None, ""):
                words += 1
            continue
        known.append((row["item_id"], number))
        units.add(cell.get("unit"))
    if words and not known:
        raise Refusal("malformed_request", f"{label} holds words, not numbers, on these objects: it is not added up.")
    if len(units) > 1:
        raise Refusal("malformed_request", f"{label} is recorded in more than one unit here "
                                           f"({_listed(sorted(str(one) for one in units))}); it is not added up.")
    if mode == "sum" and units and not adds_up(next(iter(units))):
        raise not_added(label, next(iter(units)))
    numbers = [value for _item, value in known]
    value = None
    if numbers:
        value = {"sum": sum(numbers), "avg": sum(numbers) / len(numbers), "min": min(numbers),
                 "max": max(numbers)}[mode]
    unit = next(iter(units)) if units else None
    return {"mode": mode, "property": name, "value": value, "unit": unit,
            "text": spoken_number(value, unit) if value is not None else "no value",
            "items_count": len(known), "without_value": len(without), "not_returned": len(unanswered),
            # a total over fewer objects than were asked is the total of the known ones only
            "complete": complete and not without and not unanswered,
            "item_ids": [item for item, _value in known], "without_value_ids": without}


@tool("read_properties")
@reads_ng
def read_properties(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    """Configuration properties of objects as they are at the moment of reading - not over a period."""
    if args.get("rows") is not None:
        return _record_rows(tctx, store, ng, args)
    return read_property_values(tctx, store, ng, args)


def _configuration_target(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any], *,
                          exact_selection: bool = False) -> tuple[_Target, list[dict[str, Any]] | None]:
    """The objects a configuration read names, and the door subjects that read a whole scope (None: by ids)."""
    target = _target(tctx, store, args["subject"], ng, relist=not exact_selection)
    if exact_selection:
        if target.how != "selection":
            raise Refusal("malformed_request", "An exact configuration read requires a selection.")
        target.scope = None
    if target.how == "scope" and target.scope is not None and not target.grains:
        _grains_of_the_kind(tctx, ng, target)
    if target.relisted is not None and target.scope is not None and target.scope.container_id:
        # the configuration door takes no container, so a cut listing under one goes by the rows it holds
        target = _target(tctx, store, args["subject"], ng, relist=False)
    # the configuration door names a set by platform+kind; a scope under a container is listed once and read by ids
    subjects = target.scope.configuration_subjects(target.scope.kind) if target.scope is not None else None
    if subjects is None and not target.named and not _listed_under_container(ng, target):
        raise Refusal("unsupported", "Configuration properties cannot be read for everything under a container "
                                     "at once.",
                      next_step="read_properties takes no container: list the objects under it first (list_objects, "
                                "a scope with container_ref) and read their properties by that selection.")
    return target, subjects


def _grains_of_the_kind(tctx: ToolCtx, ng: NgClient, target: _Target) -> None:
    """A scope of a kind alone, or of a kind and a class, covers every platform that records the kind, the way a
    listing of it does: their definitions check the names asked, and NG reads the scope in one call. Left as it is
    when NG's metadata cannot be read."""
    scope = target.scope
    try:
        covered = check_kind(tctx, ng_metadata(tctx, ng), scope.kind, [], scope.class_, ng=None)
    except NgError:
        return
    target.platforms = list(covered)
    target.grains = [(platform, scope.kind) for platform in covered]


#: The most objects under a container whose configuration one read takes by their ids.
MAX_CONTAINER_MEMBERS = 500


def _listed_under_container(ng: NgClient, target: _Target) -> bool:
    """The objects of a scope under a container, listed once so their configuration is read by id (4 Oct: four
    questions gave up after 'cannot be read for everything under a container'); False when the scope has no
    container or holds more than MAX_CONTAINER_MEMBERS, which keeps the refusal and its next step."""
    scope = target.scope
    if scope is None or not scope.container_id:
        return False
    subject: dict[str, Any] = {"subsystem": scope.kind, "container": {"item_id": scope.container_id}}
    if scope.class_:
        subject["class"] = scope.class_
    if len(scope.platforms) == 1:
        subject["hw_type"] = scope.platforms[0]
    blamed = [scope.container_id]
    if _count_of(_items_call(ng, {"subject": subject, "count": True}, [], blamed)) > MAX_CONTAINER_MEMBERS:
        return False
    rows, total, _data = _read_items(ng, {"subject": subject}, [], blamed, MAX_CONTAINER_MEMBERS + 1)
    rows = [row for row in rows if row.get("item_id") and not bookkeeping_row(row)
            and (not scope.platforms or row.get("hw_type") in scope.platforms)]
    target.item_ids = _unique(str(row["item_id"]) for row in rows)
    target.complete = len(rows) >= total
    target.notes.append(f"Read over the {len(target.item_ids)} {scope.kind} objects NG lists under the container, "
                        "each by its id.")
    return True


def _configured(ng: NgClient, target: _Target, subjects: list[dict[str, Any]] | None,
                property_filter: dict[str, Any]) -> list[dict[str, Any]]:
    """The configuration door's rows for the target: by its ids, or by each subject of its scope."""
    if subjects is None:
        if not target.item_ids:
            return []
        return _items(_post(ng, CONFIGURATION_PATH, {"uuids": list(target.item_ids), "typed": True,
                                                     **property_filter}, ids=target.item_ids))
    answered: list[dict[str, Any]] = []
    for subject in subjects:
        answered += _items(_post(ng, CONFIGURATION_PATH, {"subject": subject, "typed": True, **property_filter}))
    return answered


#: How many of the objects' stored keys are read to find a key the catalog spells otherwise.
SPELLING_SAMPLE = 5


def _folded_key(text: Any) -> str:
    return "".join(one for one in str(text).casefold() if one.isalnum())


def _stored_spellings(ng: NgClient, answered: list[dict[str, Any]], names: list[str],
                      labels: dict[str, str]) -> tuple[dict[str, str], dict[str, list[str]]]:
    """Where the objects keep a key NG's catalog names that no object returned. Read once, from the stored keys of a
    few of the objects: (1) the one stored key that folds to the asked key or to its label (the catalog's Size and
    VolumeType, labelled Type, are stored on AWS EBS volumes as size and type), and (2) else a property whose stored
    records hold a field of that name (iLO memory modules keep Device Locator and Capacity MiB inside the records of
    hwinv). Data against data, never the person's words; empty when every key came back or nothing matches."""
    held = {key for item in answered if isinstance(item.get("configuration"), dict) for key in item["configuration"]}
    absent = [name for name in names if name not in held]
    ids = list(dict.fromkeys(str(item["item_id"]) for item in answered if item.get("item_id")))[:SPELLING_SAMPLE]
    if not absent or not ids:
        return {}, {}
    try:
        sample = _items(_post(ng, CONFIGURATION_PATH, {"uuids": ids, "typed": True}, ids=ids))
    except (NgError, Refusal):
        return {}, {}
    configs = [item["configuration"] for item in sample if isinstance(item.get("configuration"), dict)]
    stored = {key for config in configs for key in config}
    found: dict[str, str] = {}
    in_records: dict[str, list[str]] = {}
    for name in absent:
        wanted = {_folded_key(name)} | ({_folded_key(labels[name])} if labels.get(name) else set())
        spelled = [key for key in stored if key not in names and _folded_key(key) in wanted]
        if len(spelled) == 1:
            found[name] = spelled[0]
            continue
        keeping = next((key for config in configs for key, cell in config.items()
                        if wanted & _record_fields(cell)), None)
        if keeping is not None and name not in in_records.setdefault(keeping, []):
            in_records[keeping].append(name)
    return found, in_records


def _record_fields(cell: Any) -> set[str]:
    """The folded field names of the records a stored value keeps (the first records of each list); none for a
    plain value."""
    structure = _stored_structure(cell)
    if structure is None:
        return set()
    return {_folded_key(field) for _path, records in _record_lists(structure) for record in records[:20]
            for field in _flat_record(record)}


def read_property_values(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any], *,
                         exact_selection: bool = False) -> ToolAnswer:
    """Shared configuration reader; task execution may pin an existing selection instead of re-reading its scope."""
    target, subjects = _configuration_target(tctx, store, ng, args, exact_selection=exact_selection)
    labels: dict[str, str] = {}
    pending: dict[str, Any] = {}
    names = _property_names(tctx, store, ng, target, args, labels, pending)
    total_mode = _check_total(args, names)
    every = not (args.get("property_refs") or args.get("properties"))
    refused = [found for name in names for platform, kind in target.grains
               if (found := not_used(tctx, platform, kind, name, "property")) is not None]
    if not every and names and target.grains and len(refused) == len(names) * len(target.grains):
        raise refusal_for(tctx, ng, refused[0], labels.get(refused[0].key))
    instead = [f"for {one.key} read the {named['measure_kind']} {named['key']} instead" for one in refused
               if (named := instead_of(tctx, ng, one))]
    all_stored = every and not names
    # An empty dictionary is not an empty store; omit the key filter only for this all-properties read.
    property_filter = {} if all_stored else {"properties": names}
    ctx = tctx.call
    now = tctx.now_ms()

    answered = _configured(ng, target, subjects, property_filter)
    # a key the catalog spells otherwise than the objects store it is read under the stored spelling, said beside
    # a name NG does not declare is read as asked and no further: never a read of every stored key to find it
    declared = [name for name in names if name not in (pending.get("unknown") or [])]
    spelled, in_records = (_stored_spellings(ng, answered, declared, labels) if declared and not all_stored
                           else ({}, {}))
    if spelled:
        answered = _configured(ng, target, subjects, {"properties": [spelled.get(name, name) for name in names]})
    undeclared: list[str] = []
    if pending.get("unknown"):
        stored = {key for item in answered if isinstance(item.get("configuration"), dict)
                  for key in item["configuration"]}
        in_a_record = {name for found in in_records.values() for name in found}
        absent = [name for name in pending["unknown"]
                  if spelled.get(name, name) not in stored and name not in in_a_record]
        if absent:
            raise _not_a_property(absent, pending["known"])
        undeclared = [name for name in pending["unknown"] if spelled.get(name, name) in stored]

    rows: list[dict[str, Any]] = []
    seen: set[str] = set()
    for item in answered:
        item_id = str(item.get("item_id") or "")
        if exact_selection and (item_id not in target.item_ids
                                or (item.get("hw_type"), item.get("subsystem")) not in target.grains):
            raise Refusal("ng_error", "NG returned an object outside the requested selection.")
        if not item_id or item_id in seen:
            continue
        seen.add(item_id)
        configuration = item.get("configuration") if isinstance(item.get("configuration"), dict) else {}
        rows.append({"item_id": item_id, "object_ref": target.ref_of(item_id), "name": item.get("label"),
                     "platform": item.get("hw_type"), "kind": item.get("subsystem"), "parent": item.get("parent"),
                     "properties": {name: _configuration_value(configuration[spelled.get(name, name)],
                                                               dictionary_missing=all_stored)
                                    for name in (configuration if all_stored else names)
                                    if spelled.get(name, name) in configuration}})
    if all_stored:
        names = _unique(name for row in rows for name in row["properties"])
    if target.named:
        order = {item_id: index for index, item_id in enumerate(target.item_ids or [])}
        rows.sort(key=lambda row: order.get(row["item_id"], len(order)))
    meta = _with_display(tctx, ng, rows, target, _door_parents(answered))
    yes_no_keys = _yes_no_declared(meta, rows)
    for row in rows:
        row["properties"] = {name: _as_yes_no(cell) if (row["platform"], row["kind"], name) in yes_no_keys else cell
                             for name, cell in row["properties"].items()}
    catalog_said = fix_property_cells(tctx, rows)

    for row in rows:
        for name, cell in row["properties"].items():
            label = " ".join(str(cell.get("label") or "").split())
            if label and name not in labels:
                labels[name] = label  # NG's label of the property, as its typed value carries it
    property_refs = _property_refs(tctx, store, target, names, labels)
    lacking = [row["item_id"] for row in rows if len(row["properties"]) < len(names)]
    unanswered = [one for one in target.item_ids or [] if one not in seen] if target.named else []
    missing = _unique(unanswered + lacking)
    not_returned = {name: sum(1 for row in rows if name not in row["properties"]) + len(unanswered)
                    for name in names}
    empty = None
    if not any(row["properties"] for row in rows):
        empty = empty_meaning("read_properties/objects" if target.named else "read_properties")

    notes = list(target.notes) + (_count_differs(target, len(seen)) if subjects is not None else [])
    notes += [f"NG's catalog names the property {labels.get(name) or name} {name}; these objects store it as {key}, "
              "which is what was read." for name, key in spelled.items()]
    notes += catalog_said + ([f"Not used here: {'; '.join(dict.fromkeys(instead))}."] if instead else [])
    if any(cell.get("invalid") for row in rows for cell in row["properties"].values()):
        notes.append(f"{NO_VALID_VALUE} for the values marked invalid (it stores ±Infinity or NaN): say that, never "
                     "a number.")
    if undeclared:
        notes.append(f"NG's definitions of these objects do not list {_listed(undeclared)}, but the objects store "
                     f"{'it' if len(undeclared) == 1 else 'them'}: read as stored.")
    for kept, asked in in_records.items():
        said = ", ".join(labels.get(one) or one for one in asked)
        notes.append(f"NG keeps {said} inside the records of the property {kept}: read them as rows (read_properties "
                     f"with rows {{property: {kept}}}) and answer from those; never say that NG has no {said}.")
    # a card of a few named objects says what NG's own summary shows beside their configuration
    card = (_card_beside(tctx, ng, rows, notes) if every and target.named and rows
            and len(target.item_ids or []) <= MAX_CARD_OBJECTS else {})
    # a count the object reports and the objects NG monitors are two readings: never one of them silently
    counted = _counted(tctx, meta, target, rows, labels)
    notes += [group.note(_counted_under(target, group)) for group in counted]
    result_ref = store.allocate_ref(ctx, "r")
    selection_ref = store.allocate_ref(ctx, "s") if target.how == "scope" else None
    recipe = _recipe(tctx, "read_properties", args, None)
    # a scope without a platform makes no ref of its own; the refs the model sent still name what was read
    sent = {one.key: one.ref for one in (store.get_measure_ref(ctx, ref) for ref in args.get("property_refs") or [])}
    named_by = {**sent, **property_refs}
    summary = {"properties": names, "read_at": now,
               "every_property": not (args.get("property_refs") or args.get("properties")),
               # each property read, by the ref a claim names it with, its key and NG's label
               "property_refs": [{"ref": named_by[name], "key": name, "label": labels.get(name)}
                                 for name in names if name in named_by],
               "objects": {"asked": len(target.item_ids or []) if target.by_ids else None, "returned": len(rows),
                           "with_every_property": len(rows) - len(lacking), **_held_count(target)},
               "not_returned": {name: count for name, count in not_returned.items() if count},
               "as_of": "configuration as read now, not over a period",
               **rows_are("properties", f"objects, each with {', '.join(names) or 'no property'} as read now")}
    if exact_selection:
        summary["exact_selection"] = True
    if in_records:
        summary["kept_in_records"] = in_records
    if card:
        summary["beside"] = BESIDE_SAID
    total = (_property_total(rows, names[0], total_mode, labels.get(names[0]) or names[0], unanswered=unanswered,
                             complete=target.complete) if total_mode else None)
    if total is not None:
        summary["set"] = {key: value for key, value in total.items() if not key.endswith("_ids")}
    elif _total_offered(rows, names):
        summary["set_total"] = SET_TOTAL_OFFER
    if total is not None or "set_total" in summary:
        summary.update(_total_of(tctx, ng, target, names[0], labels.get(names[0]) or names[0],
                                 bool(args.get("properties"))))
    if counted:
        summary["counted_kinds"] = [group.to_json() for group in counted]
        said = [text for text in (group.said() for group in counted) if text]
        if said:
            summary["also_reads_as"] = [one for group in counted for one in group.also_reads_as()]
            summary[SET_NOTE] = " ".join(said)
    # a property's column is headed by NG's label of it, never by its key where NG gives one
    typed = [_property_column(rows, name, labels.get(name) or name) for name in names]
    columns = _object_columns() + [held for held, _bare in typed]
    bare = _no_unit_notes(typed)
    if bare:
        summary[SET_NOTE] = " ".join(([summary[SET_NOTE]] if summary.get(SET_NOTE) else []) + bare)
    also = _also_platforms(tctx, ng, target, target.scope.kind if target.scope is not None else None)
    _store_result(tctx, store, ref=result_ref, tool_name="read_properties", recipe=recipe,
                  subject=target.result_subject(list(args.get("property_refs") or [])), shape="rows",
                  columns=columns, data={"rows": rows, "read_at": now, **({"beside": card} if card else {}),
                                         **({"set": total} if total is not None else {})},
                  summary=summary, window=None,
                  values_mode=None, empty=empty, narrowed=None, coverage=None, missing=missing,
                  complete=target.complete, row_count=len(rows), also=also)
    if selection_ref is not None:
        _selection(tctx, store, ref=selection_ref, target=target, recipe=recipe, rows=rows,
                   order=Order(by=None, direction=None, label="in the order NG returned them"), filters=[],
                   complete=target.complete, narrowed=None, coverage=None, result_ref=result_ref, note=None)

    page = [{**{key: value for key, value in _page_row(row).items() if key != "properties"},
             "properties": {name: cell["text"] for name, cell in row["properties"].items()},
             **_card_page(card.get(row["item_id"]))} for row in rows]
    measure_outs = []
    for name in names:
        if name in property_refs:
            try:
                measure_outs.append(MeasureRefOut.of(store.get_measure_ref(ctx, property_refs[name])))
            except Refusal:
                continue
    answer = ToolAnswer(tool="read_properties",
                        refs_out=RefsOut(selection_ref=selection_ref, result_ref=result_ref,
                                         measure_refs=measure_outs),
                        summary=summary, empty=empty, also_platforms=also, missing_ids=missing,
                        extras={"read_at": now, **({"set_value": {"number": total["value"], "unit": total["unit"],
                                                                  "text": total["text"]}} if total else {})},
                        notes=notes)
    return paged(answer, page, complete=target.complete,
                 note=" ".join(target.notes) if target.notes else None)


#: How many levels into a stored value its lists of records are looked for.
RECORDS_DEPTH = 3
#: How a rows filter compares a record's own value; the order comparisons take numbers only.
ROW_OPERATORS = ("eq", "ne", "gt", "ge", "lt", "le", "contains")
#: The objects whose whole store is read to name the properties that do hold records.
OFFER_OBJECTS = 10
#: The most stored properties, and keys of each, a refused rows read names.
MAX_OFFERED = 12
#: The most records one rows read keeps; a read that holds more says it kept the first ones.
MAX_RECORD_ROWS = 2_000
ROWS_AS_OF = "the records as NG stores them in the property now, not over a period"
ROWS_NO_UNIT = "NG states no unit for the values inside the records: each is shown as stored."


def _stored_structure(cell: Any) -> Any:
    """The list or map a property keeps as JSON text; None for a plain value."""
    held = cell.get("raw") if isinstance(cell, dict) and cell.get("raw") is not None else (
        cell.get("value") if isinstance(cell, dict) else cell)
    if isinstance(held, (list, dict)):
        return held
    if not isinstance(held, str) or held.lstrip()[:1] not in ("[", "{"):
        return None
    try:
        return json.loads(held)
    except ValueError:
        return None


def _holds_list(value: Any) -> bool:
    return isinstance(value, list) or (isinstance(value, dict) and any(_holds_list(one) for one in value.values()))


def _record_lists(value: Any, path: tuple[str, ...] = (), depth: int = 0
                  ) -> Iterable[tuple[tuple[str, ...], list[dict[str, Any]]]]:
    """The lists of records a stored value holds: a list of maps, a map of maps by their key, one flat map, or any
    of them under a key of the value."""
    if isinstance(value, list):
        if value and all(isinstance(one, dict) for one in value):
            yield path, value
    elif isinstance(value, dict) and value and not _holds_list(value):
        if all(isinstance(one, dict) and one for one in value.values()):
            # a map's key names its record; kept as a field where the record does not hold it already
            yield path, [one if key in (str(inner) for inner in one.values()) else {"key": key, **one}
                         for key, one in value.items()]
        elif depth == 0:
            yield path, [value]
    elif isinstance(value, dict) and depth < RECORDS_DEPTH:
        for key, inner in value.items():
            if isinstance(inner, (list, dict)):
                yield from _record_lists(inner, (*path, str(key)), depth + 1)


def _flat_record(record: dict[str, Any], prefix: str = "") -> dict[str, Any]:
    """A record's values by key; a value nested in a map is read by its dotted key, a list as one text."""
    out: dict[str, Any] = {}
    for key, value in record.items():
        name = f"{prefix}{key}"
        if isinstance(value, dict) and prefix.count(".") < RECORDS_DEPTH:
            out.update(_flat_record(value, f"{name}."))
        elif isinstance(value, list):
            out[name] = (", ".join(str(one) for one in value) if not any(isinstance(one, (dict, list)) for one in value)
                         else json.dumps(value, ensure_ascii=False, default=str))
        else:
            out[name] = value
    return out


def _record_number(value: Any) -> float | int | None:
    """A number a record holds, as a number or as plain digits; a code written with leading zeros stays words."""
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return _number(value)
    text = value.strip() if isinstance(value, str) else ""
    digits = text[1:] if text[:1] == "-" else text
    if not digits.replace(".", "", 1).isdigit() or (len(digits) > 1 and digits[0] == "0" and digits[1] != "."):
        return None
    try:
        return int(text) if digits.isdigit() else _number(float(text))
    except ValueError:
        return None


def _record_cell(key: str, value: Any) -> dict[str, Any]:
    """A record's own value as a typed cell, said as stored: NG states no unit inside a record, so none is given."""
    number = _record_number(value)
    raw = value if isinstance(value, str) else None if value is None else (
        json.dumps(value) if isinstance(value, bool) else str(value))
    cell = _typed_value({"value": value if number is None else number, "raw": raw, "unit": None,
                         "type": "number" if number is not None else None, "label": key})
    return cell if number is None else {**cell, "text": raw}


def _record_key(keys: list[str], wanted: Any, label: str) -> str:
    """The records' own key a filter, order or sum names: as written, else the only one alike in case and spaces."""
    said = str(wanted or "")
    if said in keys:
        return said
    loose = [key for key in keys if "".join(key.casefold().replace("_", " ").split())
             == "".join(said.casefold().replace("_", " ").split())]
    if len(loose) == 1:
        return loose[0]
    raise Refusal("unknown_measure", f"The records of {label} hold no key {said!r}.",
                  detail={"keys": keys[:40]},
                  next_step="Send rows again naming a key from detail.keys exactly as listed.")


def _passes(cell: dict[str, Any] | None, op: str, wanted: Any) -> bool:
    """True when a record's value meets one condition; a record without the value never does."""
    if cell is None or cell.get("value") in (None, ""):
        return False
    value = cell.get("value")
    stored = str(cell.get("raw") if cell.get("raw") is not None else value)
    if op == "contains":
        return str(wanted).casefold() in stored.casefold()
    left, right = _record_number(value), _record_number(wanted)
    if left is not None and right is not None:
        return {"eq": left == right, "ne": left != right, "gt": left > right, "ge": left >= right,
                "lt": left < right, "le": left <= right}[op]
    same = " ".join(stored.casefold().split()) == " ".join(str(wanted).casefold().split())
    return same if op == "eq" else not same if op == "ne" else False


#: The words and signs a rows condition is written with, by the comparison each one means.
ROW_SIGNS = {">=": "ge", "<=": "le", "!=": "ne", "<>": "ne", "==": "eq", "=": "eq", ">": "gt", "<": "lt",
             "~": "contains"}
ROW_WORDS = {"contains": "contains", "like": "contains", "is not": "ne", "is": "eq"}
#: The fields of rows; a filter sent in place of where is read as where.
ROW_FIELDS = ("property", "where", "order_by", "limit", "sum")
WHERE_SAID = "where is 'key op value' (op one of = != > >= < <= contains), or a list of them"
ORDER_SAID = "order_by is 'key asc' or 'key desc'"


def _written_condition(text: str) -> tuple[str, str, Any] | None:
    """A condition written as 'key op value': the first sign or spaced word splits it; quotes around the value go."""
    found = [(text.find(sign), -len(sign), sign, op) for sign, op in ROW_SIGNS.items() if sign in text]
    lowered = text.casefold()
    found += [(lowered.find(f" {word} "), -len(word) - 2, f" {word} ", op) for word, op in ROW_WORDS.items()
              if f" {word} " in lowered]
    if not found:
        return None
    at, _length, sign, op = min(found)
    key, value = text[:at].strip(), text[at + len(sign):].strip()
    if len(value) > 1 and value[0] == value[-1] and value[0] in "'\"":
        value = value[1:-1]
    return (key, op, value.strip("%") if op == "contains" else value) if key and value else None


def _conditions(asked: dict[str, Any], keys: list[str], label: str) -> list[tuple[str, str, Any]]:
    """The conditions of rows.where, written out or as {key, op, value}, each on a key the records hold."""
    held = asked.get("where") if asked.get("where") not in (None, "", []) else asked.get("filter")
    out = []
    for one in held if isinstance(held, list) else [held] if held not in (None, "") else []:
        parts = ([_written_condition(part) for part in str(one).replace(" AND ", ";").replace(" and ", ";").split(";")
                  if part.strip()] if isinstance(one, str)
                 else [(one.get("key"), one.get("op"), one.get("value"))] if isinstance(one, dict) else [None])
        for part in parts:
            if part is None or part[1] not in ROW_OPERATORS:
                raise Refusal("malformed_request", f"The rows condition {one!r} is not one this read takes.",
                              next_step=f"Send rows again: {WHERE_SAID}, on keys of the records.")
            key, op, wanted = _record_key(keys, part[0], label), part[1], part[2]
            if (isinstance(wanted, str) and wanted.strip().endswith("%")
                    and _record_number(wanted.strip()[:-1].strip()) is not None):
                wanted = wanted.strip()[:-1].strip()  # a bound written with its percent sign compares as its number
            if op in ("gt", "ge", "lt", "le") and _record_number(wanted) is None:
                raise Refusal("malformed_request", f"{op} compares numbers, and {wanted!r} is not one.",
                              next_step="Send the value as a plain number, without its unit or a percent sign.")
            out.append((key, op, wanted))
    return out


def _order(asked: dict[str, Any], keys: list[str], label: str) -> tuple[str, str] | None:
    """The key and direction of rows.order_by, written 'key desc' or '-key', or as {key, direction}."""
    held = asked.get("order_by")
    if held in (None, "", {}):
        return None
    key, direction = None, None
    if isinstance(held, str):
        words = held.strip().rsplit(None, 1)
        if held.strip().startswith("-"):
            key, direction = held.strip()[1:].strip(), "desc"
        elif len(words) == 2 and words[1].casefold() in ("asc", "desc", "ascending", "descending"):
            key, direction = words[0], words[1].casefold()[:3] if words[1].casefold()[:3] == "asc" else "desc"
    elif isinstance(held, dict):
        if isinstance(held.get("key"), str):
            key = held["key"]
            way = str(held.get("direction") or ("desc" if held.get("desc") is True else "")).casefold()
            direction = "desc" if way.startswith("desc") else "asc" if way.startswith("asc") else None
        elif len(held) == 1:
            key, way = next(iter(held.items()))
            direction = "desc" if str(way).casefold().startswith("desc") else (
                "asc" if str(way).casefold().startswith("asc") else None)
    if not key or direction is None:
        raise Refusal("malformed_request", f"The rows order {held!r} does not say a key and which end comes first.",
                      next_step=f"Send rows again: {ORDER_SAID}, on a key of the records.")
    return _record_key(keys, key, label), direction


def _ordered(rows: list[dict[str, Any]], key: str, direction: str) -> list[dict[str, Any]]:
    """Rows by one key of their records, as numbers when every value is one; rows without it come last."""
    held = [row for row in rows if row["properties"].get(key, {}).get("value") not in (None, "")]
    rest = [row for row in rows if row not in held]
    numbers = [_record_number(row["properties"][key]["value"]) for row in held]
    if all(number is not None for number in numbers):
        keyed = sorted(zip(numbers, range(len(held))), reverse=direction == "desc")
    else:
        texts = [" ".join(str(row["properties"][key].get("raw") or row["properties"][key]["value"]).casefold().split())
                 for row in held]
        keyed = sorted(zip(texts, range(len(held))), reverse=direction == "desc")
    return [held[index] for _value, index in keyed] + rest


def _rows_property(tctx: ToolCtx, store: RefStore, said: str) -> tuple[str, str]:
    """The stored key a rows read names, by itself or by the p_ ref it was offered as, with NG's label of it."""
    if not said:
        raise Refusal("malformed_request", "rows.property names the property whose records are read.")
    if not said.startswith("p_") or not said[2:].isdigit():
        return said, said
    measure = store.get_measure_ref(tctx.call, said)
    if measure.measure_kind != "property" or not measure.key:
        raise Refusal("wrong_ref_kind", wrong_kind_sentence(measure), for_person=True,
                      next_step=f"{said} is no stored property: rows reads a property's records.")
    return measure.key, measure.label or measure.key


def _record_offers(ng: NgClient, item_ids: list[str]) -> dict[str, list[str]]:
    """The stored properties of a few of the objects that do hold records, each with its records' keys."""
    if not item_ids:
        return {}
    chunk = item_ids[:OFFER_OBJECTS]
    offers: dict[str, list[str]] = {}
    for item in _items(_post(ng, CONFIGURATION_PATH, {"uuids": chunk, "typed": True}, ids=chunk)):
        configuration = item.get("configuration") if isinstance(item.get("configuration"), dict) else {}
        for name, cell in configuration.items():
            for _path, records in _record_lists(_stored_structure(cell)):
                offers[str(name)] = _unique([*offers.get(str(name), []),
                                             *(key for record in records for key in _flat_record(record))])
    return {name: keys[:MAX_OFFERED] for name, keys in list(offers.items())[:MAX_OFFERED]}


def _record_rows(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    """The records one property keeps as a list, each a row of the object it belongs to, as stored now."""
    asked = args["rows"]
    unknown = [name for name in asked if name not in (*ROW_FIELDS, "filter")]
    if unknown:
        raise Refusal("malformed_request", f"rows takes {', '.join(ROW_FIELDS)}; {_listed(unknown)} is not one of "
                                           "them.",
                      next_step=f"Send rows again: property names the stored property; {WHERE_SAID}; {ORDER_SAID}.")
    beside = [name for name in ("property_refs", "properties", "set_aggregate") if args.get(name)]
    if beside:
        raise Refusal("malformed_request", f"rows reads the records of the one property it names; {_listed(beside)} "
                                           "is not sent beside it.",
                      detail={"retry_with": {key: value for key, value in args.items() if key not in beside}},
                      next_step="Send the call again without them; rows.sum adds up one key of the records.")
    target, subjects = _configuration_target(tctx, store, ng, args)
    key, label = _rows_property(tctx, store, str(asked.get("property") or "").strip())
    answered = _configured(ng, target, subjects, {"properties": [key]})
    rows: list[dict[str, Any]] = []
    seen: list[str] = []
    listing: list[str] = []
    for item in answered:
        item_id = str(item.get("item_id") or "")
        if not item_id or item_id in seen:
            continue
        seen.append(item_id)
        configuration = item.get("configuration") if isinstance(item.get("configuration"), dict) else {}
        cell = configuration.get(key)
        stored = _stored_structure(cell)
        if stored is None:
            continue
        listing.append(item_id)
        if isinstance(cell, dict) and str(cell.get("label") or "").strip() and label == key:
            label = " ".join(str(cell["label"]).split())  # NG's label of the property, as its typed value carries it
        for path, records in _record_lists(stored):
            for record in records:
                rows.append({"item_id": item_id, "object_ref": target.ref_of(item_id), "name": item.get("label"),
                             "platform": item.get("hw_type"), "kind": item.get("subsystem"),
                             "parent": item.get("parent"), "list": "/".join(path) or None,
                             "properties": {name: _record_cell(name, value)
                                            for name, value in _flat_record(record).items()}})
    if not listing:
        offers = _record_offers(ng, seen)
        named = "; ".join(f"{name} ({', '.join(keys)})" for name, keys in offers.items())
        raise Refusal("unknown_measure", f"No object asked keeps {label} as a list of records.",
                      detail={"property": key, "objects_read": len(seen), "offers": offers},
                      next_step=(f"These stored properties do hold records (their keys in brackets): {named}. Send "
                                 "rows.property as the one whose records the question is about." if offers else
                                 "None of these objects' stored properties holds records: say that NG keeps no such "
                                 "list for them."))
    held = len(rows)
    rows = rows[:MAX_RECORD_ROWS]
    keys = _unique(name for row in rows for name in row["properties"])
    conditions = _conditions(asked, keys, label)
    kept = [row for row in rows if all(_passes(row["properties"].get(name), op, wanted)
                                       for name, op, wanted in conditions)]
    order = _order(asked, keys, label)
    by = order[0] if order else None
    if order:
        kept = _ordered(kept, *order)
    passed = len(kept)
    limit = asked.get("limit")
    if isinstance(limit, int) and not isinstance(limit, bool) and limit > 0:
        kept = kept[:limit]
    total = _records_total(kept, _record_key(keys, asked["sum"], label), label) if asked.get("sum") else None
    if target.named and not by:
        place = {item_id: index for index, item_id in enumerate(target.item_ids or [])}
        kept.sort(key=lambda row: place.get(row["item_id"], len(place)))
    lists = _unique(row["list"] for row in rows if row["list"])
    for row in kept:
        if len(lists) < 2:
            row.pop("list")
    shown = _unique(name for row in kept for name in row["properties"]) or keys
    now = tctx.now_ms()
    _with_display(tctx, ng, kept, target, _door_parents(answered))
    unanswered = [one for one in target.item_ids or [] if one not in seen] if target.named else []
    objects_with = len({row["item_id"] for row in rows})
    said = [f"conditions {', '.join(f'{name} {op} {wanted}' for name, op, wanted in conditions)}"] if conditions else []
    said += [f"ordered by {by}, {'highest' if order[1] == 'desc' else 'lowest'} first"] if order else []
    said += [f"the first {len(kept)}"] if passed > len(kept) else []
    said += [f"read from the first {len(rows)} of {held} records"] if held > len(rows) else []
    summary = {"property": key, "label": label, "properties": shown, "read_at": now, "as_of": ROWS_AS_OF,
               "records": {"held": held, "passed": passed, "returned": len(kept)},
               "objects": {"read": len(seen), "with_records": objects_with,
                           "with_an_empty_list": len(listing) - objects_with,
                           "without_the_property": len(seen) - len(listing), "not_returned": len(unanswered)},
               "every_property": False, "order": "; ".join(said) or "in the order NG stores them",
               "note": ROWS_NO_UNIT,
               **rows_are("properties", f"records of {label}, one row per record with the object that keeps it")}
    if len(lists) > 1:
        summary["lists"] = lists
    if total is not None:
        summary["set"] = {name: value for name, value in total.items() if not name.endswith("_ids")}
    columns = (_object_columns() + ([Column(key="list", label="List", kind="text")] if len(lists) > 1 else [])
               + [Column(key=f"properties.{name}", label=name, kind="text") for name in shown])
    empty = _records_empty(label, rows, conditions) if not kept else None
    result_ref = store.allocate_ref(tctx.call, "r")
    _store_result(tctx, store, ref=result_ref, tool_name="read_properties",
                  recipe=_recipe(tctx, "read_properties", args, None), subject=target.result_subject([]),
                  shape="rows", columns=columns,
                  data={"rows": kept, "read_at": now, **({"set": total} if total is not None else {})},
                  summary=summary, window=None, values_mode=None, empty=empty, narrowed=None, coverage=None,
                  missing=unanswered, complete=target.complete and not unanswered and held == len(rows),
                  row_count=len(kept), also=None)
    page = [{**{name: value for name, value in _page_row(row).items() if name != "properties"},
             "properties": {name: cell["text"] for name, cell in row["properties"].items()}} for row in kept]
    answer = ToolAnswer(tool="read_properties", refs_out=RefsOut(result_ref=result_ref), summary=summary, empty=empty,
                        missing_ids=unanswered,
                        extras={"read_at": now, **({"set_value": {"number": total["value"], "unit": None,
                                                                  "text": total["text"]}}
                                                   if total is not None and total["value"] is not None else {})},
                        notes=list(target.notes))
    return paged(answer, page, complete=target.complete, note=" ".join(target.notes) if target.notes else None)


def _records_total(rows: list[dict[str, Any]], key: str, label: str) -> dict[str, Any]:
    """The sum of one key over the records kept, each once; a record without a number is left out and counted."""
    numbers = [number for row in rows if (number := _record_number(row["properties"].get(key, {}).get("value")))
               is not None]
    words = sum(1 for row in rows if row["properties"].get(key, {}).get("value") not in (None, "")) - len(numbers)
    if words and not numbers:
        raise Refusal("malformed_request", f"{key} holds words, not numbers, in the records of {label}: it is not "
                                           "added up.")
    value = sum(numbers) if numbers else None
    return {"mode": "sum", "property": key, "value": value, "unit": None,
            "text": spoken_number(value, None) if value is not None else "no value", "items_count": len(numbers),
            "without_value": len(rows) - len(numbers), "not_returned": 0, "complete": len(numbers) == len(rows)}


def _records_empty(label: str, rows: list[dict[str, Any]], conditions: list[tuple[str, str, Any]]) -> EmptyMeaning:
    """What a read that kept no record means: none met the conditions, or the lists stored are empty."""
    if rows and conditions:
        met = "; ".join(f"{name} {op} {wanted}" for name, op, wanted in conditions)
        return EmptyMeaning(statement=f"No record of {label} on the objects read meets {met}.",
                            does_not_mean=["no records stored", "the property is unknown"])
    return EmptyMeaning(statement=f"The objects read keep {label} as an empty list: it holds no record now.",
                        does_not_mean=["the property is unknown", "not read"])
