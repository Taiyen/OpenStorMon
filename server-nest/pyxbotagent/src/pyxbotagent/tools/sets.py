"""Operations on stored selections and results: combine_selections, narrow_selection, pick_from_result,
reload_result, read_selection, read_result. Every read here goes through the live access check first."""

from __future__ import annotations

import copy
import math
import urllib.parse
from dataclasses import dataclass
from datetime import datetime
from typing import Any, Iterable

from ..compose.base import read_covers, read_for
from ..compose.measures import mean_of
from ..core import schemas
from ..core.bounds import json_bytes
from ..core.envelope import (DEFAULT_PAGE_SIZE, AlsoPlatform, EmptyMeaning, Narrowed, RefsOut, ToolAnswer, finish,
                             page_facts, paged)
from ..core.errors import AT_ARGS, PUT_RIGHT, NgError, Refusal
from ..core.ids import is_ref
from ..core.parts import Coverage, CoveragePlatform, SET_NOTE, VALUES_NOT_CARRIED
from ..core.period import Window, parse_period, zone_of
from ..core.protocols import NgClient, RefStore, ToolCtx
from ..core.refs import (Column, Filter, Freshness, GrainCount, ObjectRef, Order, Origin, Recipe, RelatedTo, Result,
                         ResultAccess, Selection, SelectionOrigin, Subject, pending_data)
from ..core.scope_ask import family_left_unread, family_own_unnamed
from ..core.threads import working_state
from ..core.asked_unit import OUTPUT_UNIT, asked_unit
from ..core.units import conversion_from, in_ng_unit, output_unit_of, printable_unit
from ..core.words import key_word_groups, says
from ..store.access import NOT_CONFIRMED_SENTENCE, NotConfirmed, ask_access, item_ids_in, objects_behind
from .identity import (AGE_OPS, DISPLAY_FIELDS, NG_BOOKKEEPING_PLATFORM, AskedScope, Hit, SearchRead, _CachedOnly,
                       count_objects, held_definitions, keep_object_ref, kept_as_metric, metadata_in_cache,
                       names_written, ng_bookkeeping, ng_metadata, read_search, reads_ng, reads_said, rows_are,
                       rows_kept_from, set_siblings, settle_name, settled_container, summary_of, view_owners)
from .catalog_reads import fix_config_rows, refusal_for
from .registry import REGISTRY, Registry, tool

__all__ = [
    "combine_selections", "narrow_selection", "pick_from_result", "reload_result", "read_selection", "read_result",
    "check_access", "result_access", "rows_of", "shown_of", "selection_scope", "ng_scopes", "one_call_note", "values_over_rows", "ACCESS_PATH",
    "SET_TOOLS", "unrecorded_words", "not_carried_sentence", "refuse_outside_vocabulary",
    "refuse_a_not_on_an_unheld_word", "COLUMN_VALUES",
    "NOT_CONFIRMED_SENTENCE",
]

#: The door that answers, for a list of ids, whether the caller may still see every one of them (403 when not).
ACCESS_PATH = "exporter/configuration"
RELATIONS_PATH = "architecture/relations"
#: The tools of this module: they compute over stored sets, so their results are made again, not reloaded.
SET_TOOLS = frozenset({"combine_selections", "narrow_selection", "pick_from_result", "reload_result",
                       "read_selection", "read_result"})
#: Where an object holding stored data keeps its rows.
ROW_LIST_KEYS = ("rows", "series", "items", "bins", "nodes", "hits")
#: A phrase kept as the user's words is at most this long; a longer sentence is not cut into a false quote.
MAX_PHRASE = 200

IDENTITY_COLUMNS = (
    Column(key="item_id", label="Item id", unit=None, kind="id"),
    Column(key="object_ref", label="Ref", unit=None, kind="id"),
    Column(key="name", label="Name", unit=None, kind="text"),
    Column(key="platform", label="Platform", unit=None, kind="text"),
    Column(key="kind", label="Kind", unit=None, kind="text"),
)

#: A pick rule as the claim's derivation names it.
DERIVED_OPERATION = {
    "max": "max", "min": "min", "first": "first", "last": "last", "newest": "last", "oldest": "first",
    "at_time": "at_time", "position": "position", "bin_with_most": "bin_count", "avg": "mean",
}
#: How a pick rule is said when there was nothing to pick.
_PICK_WORDS = {
    "max": "as the highest", "min": "as the lowest", "first": "as the first", "last": "as the last",
    "newest": "as the newest", "oldest": "as the oldest", "at_time": "at that time", "position": "at that position",
    "bin_with_most": "as the fullest bin", "avg": "as the average",
}
OP_WORDS = {"intersect": "intersection", "subtract": "difference", "union": "union"}


def _unique(values: Iterable[Any]) -> list[Any]:
    return list(dict.fromkeys(values))


def _is_number(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def _as_number(value: Any) -> float | None:
    if _is_number(value):
        return float(value)
    if isinstance(value, str):
        try:
            number = float(value.strip())
        except ValueError:
            return None
        return number if math.isfinite(number) else None
    return None


def _first_of(row: Any, *keys: str) -> Any:
    if not isinstance(row, dict):
        return None
    for key in keys:
        value = row.get(key)
        if value not in (None, ""):
            return value
    return None


def _turn_seq(tctx: ToolCtx) -> int:
    # A tool context of an MCP client has no turns; what it makes counts as made in its first one.
    return tctx.call.turn_seq or 1


def _phrase(tctx: ToolCtx) -> str | None:
    sentence = (tctx.sentence or "").strip()
    return sentence if sentence and len(sentence) <= MAX_PHRASE else None


def _objects_word(count: int) -> str:
    return "1 object" if count == 1 else f"{count} objects"


def rows_of(data: Any) -> list[Any]:
    """A list as-is, or the first known key's list of a dict, or the dict itself as a single row."""
    if isinstance(data, list):
        return data
    if isinstance(data, dict):
        for key in ROW_LIST_KEYS:
            if isinstance(data.get(key), list):
                return data[key]
        return [data] if data else []
    return [] if data is None else [data]


def _item_ids_of_rows(rows: Iterable[Any]) -> list[str]:
    return [row["item_id"] for row in rows
            if isinstance(row, dict) and isinstance(row.get("item_id"), str) and row["item_id"]]


def _is_series(result: Result, rows: list[Any]) -> bool:
    return result.shape == "series" or any(isinstance(row, dict) and isinstance(row.get("points"), list)
                                           for row in rows)


def _point(raw: Any) -> tuple[Any, Any] | None:
    """(time, value) of a stored point: [time, value] or {time, value}."""
    if isinstance(raw, (list, tuple)) and len(raw) == 2:
        return raw[0], raw[1]
    if isinstance(raw, dict):
        return raw.get("time", raw.get("t")), raw.get("value", raw.get("v"))
    return None


def _series_summary(row: Any) -> Any:
    """A series as count/range/min/max/avg/last instead of raw points; a null point counts but isn't a value."""
    if not isinstance(row, dict) or not isinstance(row.get("points"), list):
        return row
    points = [one for one in (_point(raw) for raw in row["points"]) if one is not None]
    valued = [(t, v) for t, v in points if _is_number(v)]
    lowest = min(valued, key=lambda one: one[1]) if valued else None
    highest = max(valued, key=lambda one: one[1]) if valued else None
    out = {key: value for key, value in row.items() if key != "points"}
    out.update({
        "points_count": len(points),
        "null_points": len(points) - len(valued),
        "first_time": points[0][0] if points else None,
        "last_time": points[-1][0] if points else None,
        "min": {"value": lowest[1], "time": lowest[0]} if lowest else None,
        "max": {"value": highest[1], "time": highest[0]} if highest else None,
        "avg": mean_of(v for _t, v in valued),
        "last": {"value": valued[-1][1], "time": valued[-1][0]} if valued else None,
    })
    return out


def _paging(args: dict[str, Any]) -> tuple[int, int]:
    paging = args.get("paging") or {}
    return int(paging.get("offset", 0)), int(paging.get("page_size", DEFAULT_PAGE_SIZE))


def _tools_registry() -> Registry:
    """Where a reload finds the tool that made a result."""
    return REGISTRY


def _read_access(tctx: ToolCtx, ng: NgClient | None, item_ids: Iterable[str], *, what: str,
                 ref: str | None = None, selection_ref: str | None = None,
                 properties: list[str] | None = None) -> tuple[int | None, dict[str, dict[str, Any]]]:
    """The live access check; a 403 refuses the whole read rather than dropping just the forbidden ids."""
    ids = _unique(one for one in item_ids if isinstance(one, str) and one)
    if not ids:
        return None, {}
    if ng is None:
        raise Refusal("ng_not_configured", "The public API is not configured for this call, so access to the objects "
                                           "asked about cannot be checked; nothing is shown without it.",
                      detail={"of": what})
    try:
        data = ask_access(ng, ids, properties=properties)
    except NotConfirmed as refused:
        # `what` names refs and NG's words are technical: both go to the detail, the person reads what NG did
        detail: dict[str, Any] = {**refused.detail(), "of": what}
        if ref is not None:
            detail["access"] = ResultAccess(ref=ref, outcome="forbidden", reload_possible=False,
                                            selection_ref=selection_ref).to_json()
        raise Refusal("no_access", refused.sentence, detail=detail, for_person=True) from None
    return tctx.now_ms(), _config_rows(data)


def check_access(tctx: ToolCtx, ng: NgClient | None, item_ids: Iterable[str], *, what: str,
                 ref: str | None = None, selection_ref: str | None = None) -> int | None:
    """Checks the caller can still see every id before anything stored is shown; all-or-nothing, never partial."""
    checked_at, _rows = _read_access(tctx, ng, item_ids, what=what, ref=ref, selection_ref=selection_ref)
    return checked_at


def _check_result(tctx: ToolCtx, store: RefStore, ng: NgClient | None, result: Result, data: Any,
                  selection_ref: str | None) -> int | None:
    """The access check for a stored result, over the same objects_behind set every consumer of it uses."""
    behind = objects_behind(store, tctx.call, result, data)
    return check_access(tctx, ng, behind.item_ids, what=result.ref, ref=result.ref, selection_ref=selection_ref)


def _config_rows(data: Any) -> dict[str, dict[str, Any]]:
    """The typed configuration rows by item id (NG answers a bare list; a wrapped one is read too)."""
    if isinstance(data, dict) and isinstance(data.get("data"), list):
        data = data["data"]
    return {row["item_id"]: row for row in rows_of(data)
            if isinstance(row, dict) and isinstance(row.get("item_id"), str)}


def _page_row(row: Any) -> Any:
    """The model-facing row: strips item_id, DISPLAY_FIELDS and an empty object_ref (the stored row keeps them all)."""
    if not isinstance(row, dict):
        return row
    return {key: value for key, value in row.items()
            if key != "item_id" and key not in DISPLAY_FIELDS and not (key == "object_ref" and value is None)}


class _Members:
    """What the thread already holds about a set's members (refs, rows), so they can be shown without a new read."""

    def __init__(self, tctx: ToolCtx, store: RefStore) -> None:
        self._ctx = tctx.call
        self._store = store
        self.refs: dict[str, ObjectRef] = {}
        for held in store.list_object_refs(self._ctx):
            self.refs[held.item_id] = held  # the newest ref of an item wins
        self.rows: dict[str, dict[str, Any]] = {}
        #: DISPLAY_FIELDS of members, from the rows of the set they came from.
        self.shown: dict[str, dict[str, Any]] = {}

    def learn_shown(self, selection: Selection) -> None:
        """Pulls DISPLAY_FIELDS for the set's members from its stored rows, while they're still held."""
        if selection.result_ref is None:
            return
        try:
            rows = rows_of(self._store.read_result_data(self._ctx, selection.result_ref))
        except Refusal as exc:
            if exc.code not in ("result_expired", "unknown_ref"):
                raise
            return
        for row in rows:
            if isinstance(row, dict) and isinstance(row.get("item_id"), str):
                self.shown.setdefault(row["item_id"], {key: row[key] for key in DISPLAY_FIELDS if key in row})

    def learn(self, rows: Iterable[Any]) -> None:
        for row in rows:
            if isinstance(row, dict) and isinstance(row.get("item_id"), str):
                self.rows.setdefault(row["item_id"], row)

    def learn_selection(self, selection: Selection) -> None:
        """The rows the selection was read with, while its result still has them."""
        if selection.result_ref is None:
            return
        try:
            self.learn(rows_of(self._store.read_result_data(self._ctx, selection.result_ref)))
        except Refusal as exc:
            if exc.code not in ("result_expired", "unknown_ref"):
                raise

    def row(self, item_id: str) -> dict[str, Any]:
        """The member as a row, keeping the display labels its own source row was stored with."""
        held = self.refs.get(item_id)
        seen = self.rows.get(item_id, {})
        shown = {**{key: seen[key] for key in DISPLAY_FIELDS if key in seen}, **self.shown.get(item_id, {})}
        if held is not None:
            return {"item_id": item_id, "object_ref": held.ref, "name": held.name, "platform": held.platform,
                    "kind": held.kind, **shown}
        return {"item_id": item_id, "object_ref": _first_of(seen, "object_ref"),
                "name": _first_of(seen, "name", "label", "item_name"),
                "platform": _first_of(seen, "platform", "hw_type"), "kind": _first_of(seen, "kind", "subsystem"),
                **shown}

    def grain_class(self, item_id: str) -> str | None:
        held = self.refs.get(item_id)
        return held.class_ if held is not None else _first_of(self.rows.get(item_id), "class")


def _grains(rows: list[dict[str, Any]], members: _Members | None = None) -> list[GrainCount]:
    """One count per platform and kind; its class from any member that knows it (a row without a ref may not)."""
    counts: dict[tuple[str, str], int] = {}
    classes: dict[tuple[str, str], str] = {}
    for row in rows:
        platform, kind = row.get("platform"), row.get("kind")
        if not platform or not kind:
            continue
        klass = members.grain_class(row["item_id"]) if members is not None else row.get("class")
        key = (str(platform), str(kind))
        counts[key] = counts.get(key, 0) + 1
        if klass and key not in classes:
            classes[key] = klass
    return [GrainCount(class_=classes.get(key), platform=key[0], kind=key[1], count=count)
            for key, count in counts.items()]


def _save_set(tctx: ToolCtx, store: RefStore, *, tool_name: str, args: dict[str, Any], item_ids: list[str],
              rows: list[dict[str, Any]], columns: list[Column], order: Order, filters: list[Filter], complete: bool,
              note: str | None, narrowed: Narrowed | None, empty: EmptyMeaning | None, operation: str,
              derived_from: list[str], related_to: RelatedTo | None, summary: dict[str, Any],
              grains: list[GrainCount], beside: dict[str, Any] | None = None,
              window: Window | None = None, also: list[AlsoPlatform] | None = None,
              coverage: Coverage | None = None) -> tuple[Selection, Result]:
    """Store a new selection and its result. `beside` holds judged-but-not-kept members, never as rows."""
    ctx = tctx.call
    now = tctx.now_ms()
    selection_ref = store.allocate_ref(ctx, "s")
    result_ref = store.allocate_ref(ctx, "r")
    recipe = Recipe(tool=tool_name, args=copy.deepcopy(args), window=None, period_asked=None,
                    catalog_version=tctx.catalog.catalog_version())
    result = Result(ref=result_ref, tool=tool_name, recipe=recipe, subject=Subject(selection_ref=selection_ref),
                    shape="rows", columns=list(columns), row_count=len(rows), summary=summary, window=window,
                    empty=empty, narrowed=narrowed, also_platforms=list(also or []), coverage=coverage, complete=complete,
                    freshness=Freshness(read_at=now), data=pending_data(now), created_at=now)
    result = store.put_result(ctx, result, {"rows": rows, **(beside or {})})
    selection = Selection(ref=selection_ref, recipe=recipe, item_ids=item_ids, grains=grains, order=order,
                          filters=filters, complete=complete, total_count=len(item_ids), note=note, coverage=coverage,
                          narrowed=narrowed, origin=SelectionOrigin(turn_seq=_turn_seq(tctx), phrase=_phrase(tctx),
                                                                    operation=operation,
                                                                    derived_from=derived_from),
                          related_to=related_to, result_ref=result_ref, created_at=now)
    store.put_selection(ctx, selection)
    return selection, result


def _not_complete(selection: Selection) -> str:
    return f"{selection.ref} is not complete ({selection.note or 'its source read only part of the set'})"


#: What a narrowing may say that NG's scope cannot: a set narrowed by any of these is named only by its ids.
_NARROWED_BEYOND_SCOPE = ("name_contains", "conditions", "object_refs")
#: Tools that measure a whole scope, unless cut down by a ranking/filter (_CUTTING_ARGS).
_MEASURING_TOOLS = ("read_metrics", "distribution", "read_properties")
_MEASURED_ROWS = ("measurement", "properties")
_CUTTING_ARGS = ("ordering", "filter")


def _given(value: Any) -> bool:
    """Whether an argument was actually used: None, false and an empty text or list mean it was left out."""
    return value is not None and value is not False and value != "" and value != [] and value != {}


def _key(value: Any) -> str:
    """A class, platform or kind the way NG spells its keys: lower case, no surrounding spaces."""
    return str(value or "").strip().lower()


def _scope_words(scope: Any) -> dict[str, Any] | None:
    """A scope in ScopeArg words (kind, class, platforms, container); None if it names no kind."""
    if not isinstance(scope, dict) or not _key(scope.get("kind")):
        return None
    out: dict[str, Any] = {"kind": _key(scope["kind"])}
    if _key(scope.get("class")):
        out["class"] = _key(scope["class"])
    asked = [scope["platform"]] if scope.get("platform") else list(scope.get("platforms") or [])
    platforms = _unique(_key(one) for one in asked if _key(one))
    if platforms:
        out["platforms"] = platforms
    if scope.get("container_ref"):
        out["container_ref"] = scope["container_ref"]
    return out


def _held_item(tctx: ToolCtx, store: RefStore, ref: str) -> str | None:
    try:
        return store.get_object_ref(tctx.call, ref).item_id
    except Refusal as exc:
        if exc.code == "unknown_ref":
            return None
        raise


def _carried(tctx: ToolCtx, store: RefStore, selection: Selection) -> Result | None:
    """The result a set's rows were read with, if the thread still knows it (data may have expired)."""
    if selection.result_ref is None:
        return None
    try:
        return store.get_result(tctx.call, selection.result_ref)
    except Refusal as exc:
        if exc.code == "unknown_ref":
            return None
        raise


def _rows_kind(tctx: ToolCtx, store: RefStore, selection: Selection) -> str | None:
    """What the tool that made a set said its rows are (a row kind of ROW_KINDS), or None when it said nothing."""
    carried = _carried(tctx, store, selection)
    return rows_kept_from(carried.summary).get("row_kind") if carried is not None else None


def _siblings_combined(tctx: ToolCtx, store: RefStore, op: str, a: Selection, b: Selection,
                       grains: list[GrainCount]) -> list[AlsoPlatform]:
    """Family siblings a combined set still leaves out: a difference holds only a's members, and a union covers a
    sibling the other set read."""
    held = {one.platform for one in grains}
    out: dict[str, AlsoPlatform] = {}
    for side, other in ((a, b),) if op == "subtract" else ((a, b), (b, a)):
        read = _carried(tctx, store, side)
        kind = read_for(store, tctx.call, read)[1] if read is not None else None
        covering = _carried(tctx, store, other) if op == "union" else None
        for one in set_siblings(tctx, store, side):
            if one.platform in held or one.platform in out:
                continue
            if covering is not None and read_covers(store, tctx.call, covering, one.platform, kind):
                continue
            out[one.platform] = one
    return list(out.values())


def _siblings_narrowed_off(tctx: ToolCtx, ng: NgClient, platforms: list[str],
                           config: dict[str, dict[str, Any]]) -> list[AlsoPlatform]:
    """Family siblings of the kept platforms whose members a narrowing to those platforms dropped."""
    if not platforms:
        return []
    kept = set(platforms)
    families = [{one.casefold() for one in members} for members in tctx.catalog.platform_families().values()]
    dropped = _unique(str(row["hw_type"]) for row in config.values()
                      if row.get("hw_type") and str(row["hw_type"]).casefold() not in kept)
    off = [one for one in dropped if any(one.casefold() in members and kept & members for members in families)]
    if not off:
        return []
    try:
        meta = ng_metadata(tctx, ng)
    except (NgError, Refusal):
        meta = None
    return [AlsoPlatform(platform=one, name=meta.name_of(one) if meta is not None else one) for one in off]


def _every_member_has_a_grain(selection: Selection) -> bool:
    """Whether the platform and kind of every member are known, so a set can be split by kind."""
    return sum(one.count for one in selection.grains) == len(_unique(selection.item_ids))


def _listed_scopes(tctx: ToolCtx, store: RefStore, selection: Selection) -> list[dict[str, Any]] | None:
    """The scope a set was listed from, only if listing it whole was all the tool did (no other argument used)."""
    args = selection.recipe.args
    if any(_given(value) for key, value in args.items() if key != "scope"):
        return None
    scope = _scope_words(args.get("scope"))
    if scope is None or _rows_kind(tctx, store, selection) != "object":
        return None
    # a listing of a name's whole list holds kinds its scope does not name, so only its ids name the set
    if any(not _in_scope(scope, _key(one.platform), _key(one.kind)) for one in selection.grains):
        return None
    return [scope]


def _in_scope(scope: dict[str, Any], platform: str, kind: str) -> bool:
    """Whether a platform and kind pair is one a scope in ScopeArg words names."""
    platforms = scope.get("platforms")
    return kind == scope["kind"] and (not platforms or platform in platforms)


def _named_by_call(selection: Selection, platform: str, kind: str) -> bool | None:
    """Whether a listing's own call named a platform and kind pair; None for a set no listing made."""
    args = selection.recipe.args
    if selection.recipe.tool == "devices":
        return platform == _key(args.get("platform")) if _key(args.get("platform")) else None
    scope = _scope_words(args.get("scope")) if selection.recipe.tool == "list_objects" else None
    return _in_scope(scope, platform, kind) if scope is not None else None


def _widened_to_a_name(selection: Selection) -> bool:
    """Whether a listing holds platform and kind pairs its own call did not name, as a name's whole list does."""
    if not selection.grains or not all(_key(one.platform) and _key(one.kind) for one in selection.grains):
        return False
    named = [_named_by_call(selection, _key(one.platform), _key(one.kind)) for one in selection.grains]
    return False in named and None not in named


def _listing_of_a_name(tctx: ToolCtx, store: RefStore, selection: Selection) -> Selection | None:
    """The listing read as a name's whole list that a set is, or has the same members as among the sets it came from."""
    if _widened_to_a_name(selection):
        return selection
    for ref in selection.origin.derived_from:
        try:
            source = store.get_selection(tctx.call, ref)
        except Refusal:
            continue
        found = _listing_of_a_name(tctx, store, source)
        if found is not None and set(found.item_ids) == set(selection.item_ids):
            return found
    return None


def _part_meant(tctx: ToolCtx, store: RefStore, listing: Selection, members: _Members) -> set[str] | None:
    """The members a name's whole list holds of what its call named, when that call named less than the name reads."""
    grains = _unique((_key(one.platform), _key(one.kind)) for one in listing.grains)
    named = [grain for grain in grains if _named_by_call(listing, *grain)]
    if not family_own_unnamed(grains, named, AskedScope(tctx, store).ask):
        return None
    members.learn_selection(listing)
    rows = {one: members.row(one) for one in listing.item_ids}
    return {one for one, row in rows.items() if (_key(row.get("platform")), _key(row.get("kind"))) in named}


def _combined(op: str, a_ids: list[str], b_ids: list[str]) -> list[str]:
    """The members of a set operation; a union keeps a's order, then b's new members in theirs."""
    in_a, in_b = set(a_ids), set(b_ids)
    if op == "intersect":
        return [one for one in a_ids if one in in_b]
    if op == "subtract":
        return [one for one in a_ids if one not in in_b]
    return a_ids + [one for one in b_ids if one not in in_a]


def _measured_scopes(tctx: ToolCtx, store: RefStore, selection: Selection) -> list[dict[str, Any]] | None:
    """The scope a measuring read took whole, only if nothing was ranked/filtered out or derived since."""
    args = selection.recipe.args
    if any(_given(args.get(one)) for one in _CUTTING_ARGS):
        return None
    subject = args.get("subject")
    scope = _scope_words(subject.get("scope")) if isinstance(subject, dict) else None
    if (scope is None or selection.filters or selection.narrowed is not None
            or selection.origin.derived_from):
        return None
    return [scope] if _rows_kind(tctx, store, selection) in _MEASURED_ROWS else None


def _children_scopes(tctx: ToolCtx, store: RefStore, selection: Selection) -> list[dict[str, Any]] | None:
    """Children of one kind under a container map to NG's own scope; parents/ancestors/all-kinds don't, and stay ids."""
    args = selection.recipe.args
    kind = _key(args.get("kind"))
    container = args.get("object_ref")
    if args.get("direction") != "children" or not kind or not container:
        return None
    if _rows_kind(tctx, store, selection) != "related_object":
        return None
    if any(_key(one.kind) != kind for one in selection.grains):
        return None
    return [{"kind": kind, "container_ref": container}]


def _tag_scopes(tctx: ToolCtx, store: RefStore, selection: Selection) -> list[dict[str, Any]] | None:
    """A tag's objects as one NG scope per kind (NG's scope names one kind, so several kinds = several scopes)."""
    if selection.recipe.args.get("op") != "items":
        return None
    carried = _carried(tctx, store, selection)
    if carried is None or rows_kept_from(carried.summary).get("row_kind") != "tag_item":
        return None
    card = carried.summary.get("tag")
    tag_id = str(card.get("tag_id") or "").strip() if isinstance(card, dict) else ""
    if not tag_id or not _every_member_has_a_grain(selection):
        return None
    kinds = _unique(_key(one.kind) for one in selection.grains if _key(one.kind))
    return [{"kind": kind, "tags": [tag_id]} for kind in kinds] or None


def _narrowed_scopes(tctx: ToolCtx, store: RefStore, scopes: list[dict[str, Any]] | None,
                     selection: Selection) -> list[dict[str, Any]] | None:
    """Each parent scope narrowed the same way; a platform filter over several kinds drops to ids (unclear which
    kinds record that platform)."""
    args = selection.recipe.args
    if not scopes:
        return None
    if len(scopes) > 1 and _given(args.get("platforms")):
        return None
    out: list[dict[str, Any]] = []
    for scope in scopes:
        narrowed = _narrowed_scope(tctx, store, scope, args)
        if narrowed is None:
            return None
        out.append(narrowed)
    if len(out) > 1 and _every_member_has_a_grain(selection):
        kinds = {_key(one.kind) for one in selection.grains}
        out = [one for one in out if one["kind"] in kinds]
    return out or None


def _narrowed_scope(tctx: ToolCtx, store: RefStore, scope: dict[str, Any] | None,
                    args: dict[str, Any]) -> dict[str, Any] | None:
    """One scope narrowed by container/platforms; NG's scope takes only one container, so a second drops to ids."""
    if scope is None or any(_given(args.get(key)) for key in _NARROWED_BEYOND_SCOPE):
        return None
    out = dict(scope)
    asked = _unique(_key(one) for one in args.get("platforms") or [] if _key(one))
    if asked:
        held = scope.get("platforms")
        platforms = [one for one in asked if held is None or one in held]
        if not platforms:
            return None
        out["platforms"] = platforms
    container = args.get("container_ref")
    if container and scope.get("container_ref") is None:
        out["container_ref"] = container
    elif container:
        before, now = _held_item(tctx, store, scope["container_ref"]), _held_item(tctx, store, container)
        if before is None or before != now:
            return None
    return out


def _set_scopes(tctx: ToolCtx, store: RefStore, selection: Selection) -> list[dict[str, Any]] | None:
    """Every scope NG knows a set by, one per kind; None if only its ids name it (e.g. a custom group's members)."""
    members = _unique(selection.item_ids)
    if not selection.complete or not members or selection.total_count != len(members):
        return None
    tool_name = selection.recipe.tool
    if tool_name == "narrow_selection":
        parents = selection.origin.derived_from
        parent = _held_selection(store, tctx, parents[0]) if parents else None
        if parent is None:
            return None
        return _narrowed_scopes(tctx, store, _set_scopes(tctx, store, parent), selection)
    if tool_name == "relations":
        return _children_scopes(tctx, store, selection)
    if tool_name == "tags":
        return _tag_scopes(tctx, store, selection)
    if tool_name in _MEASURING_TOOLS:
        return _measured_scopes(tctx, store, selection)
    return _listed_scopes(tctx, store, selection)


def selection_scope(tctx: ToolCtx, store: RefStore, selection: Selection) -> dict[str, Any] | None:
    """The set's one subject.scope, so a read over it all can be one NG call instead of a list of ids; None if it
    spans several scopes/kinds or is tag-based (ng_scopes covers those)."""
    scopes = _set_scopes(tctx, store, selection)
    if not scopes or len(scopes) != 1 or scopes[0].get("tags"):
        return None
    return scopes[0]


def relisted_scope(tctx: ToolCtx, store: RefStore, selection: Selection) -> dict[str, Any] | None:
    """The one scope a set holding only the first rows of its listing was listed by; None for any other set."""
    scopes = _cut_listing_scopes(tctx, store, selection)
    if not scopes or len(scopes) != 1 or scopes[0].get("tags"):
        return None
    return scopes[0]


def _cut_listing_scopes(tctx: ToolCtx, store: RefStore, selection: Selection) -> list[dict[str, Any]] | None:
    if selection.complete:
        return None
    if selection.recipe.tool == "narrow_selection":
        parents = selection.origin.derived_from
        parent = _held_selection(store, tctx, parents[0]) if parents else None
        if parent is None:
            return None
        return _narrowed_scopes(tctx, store, _cut_listing_scopes(tctx, store, parent), selection)
    # only a listing that stopped before NG's count; a set short of members for another reason stays its ids
    if selection.total_count <= len(_unique(selection.item_ids)):
        return None
    scopes = _listed_scopes(tctx, store, selection)
    # a listing leaves NG's own bookkeeping rows out, a read by the scope would take them in
    if scopes and any(ng_bookkeeping(one, scopes[0]["kind"])
                      for one in scopes[0].get("platforms") or [NG_BOOKKEEPING_PLATFORM]):
        return None
    return scopes


def one_call_note(selection_ref: str) -> str:
    """What an answer that made a set known by one scope tells the model beside that scope (extras.scope)."""
    return (f"{selection_ref} is exactly the objects of one scope (extras.scope): a read over the whole of it can send "
            "that as subject.scope, which NG answers in one call.")


def ng_scopes(tctx: ToolCtx, store: RefStore, selection: Selection) -> list[dict[str, Any]] | None:
    """Every scope NG knows a set by, in NG's own words (PublicAggregateScopeDTO), one per kind, tags included."""
    scopes = _set_scopes(tctx, store, selection)
    if not scopes:
        return None
    out: list[dict[str, Any]] = []
    for words in scopes:
        scope: dict[str, Any] = {"kind": words["kind"]}
        if words.get("class"):
            scope["class"] = words["class"]
        if words.get("platforms"):
            scope["platforms"] = list(words["platforms"])
        if words.get("container_ref"):
            item_id = _held_item(tctx, store, words["container_ref"])
            if item_id is None:
                return None
            scope["container"] = {"item_id": item_id}
        if words.get("tags"):
            scope["tags"] = list(words["tags"])
        out.append(scope)
    return out


#: What an empty-result operation says; told word for word, so sets are named in words, never by ref.
_COMBINE_EMPTY = {
    "intersect": ("No object is in both sets.", ["the objects are unknown", "none exist"]),
    "subtract": ("Every member of the first set is also in the second; nothing is left.", ["none exist"]),
    "union": ("Both sets are empty.", ["none exist"]),
}
#: What a combine refused over a set that holds a name's whole list tells the model to do instead.
_READ_THE_PART = ("Read the part the sentence names as its own kind or platform (list_objects with a scope that names "
                  "only that part) and combine that set in place of the one meant as the part; if that listing again "
                  "holds the whole name, the part cannot be told apart here, so say that.")


def _union_evidence(tctx: ToolCtx, store: RefStore, selections: tuple[Selection, Selection]) -> tuple[Coverage | None, str | None]:
    """Preserve complete inventory scopes, including parts with no rows, without adding any member."""
    covered: dict[tuple[str, str], CoveragePlatform] = {}
    notes: list[str] = []
    for selection in selections:
        if not selection.result_ref:
            continue
        try:
            result = store.get_result(tctx.call, selection.result_ref)
        except Refusal:
            continue
        note = result.summary.get(SET_NOTE)
        if isinstance(note, str) and note and note not in notes:
            notes.append(note)
        if not selection.complete or not result.complete:
            continue
        if result.tool == "combine_selections" and result.recipe.args.get("op") == "union":
            for one in result.coverage.platforms if result.coverage else []:
                if one.status == "covered" and one.kind:
                    covered[(one.platform, one.kind)] = one
        if (selection.total_count != len(selection.item_ids)
                or result.tool not in ("list_objects", "find_by_address", "devices")):
            continue
        scope = result.subject.scope or result.recipe.args.get("scope") or {}
        kind = scope.get("kind")
        platforms = [scope["platform"]] if scope.get("platform") else scope.get("platforms") or []
        if not isinstance(kind, str) or not kind:
            continue
        for platform in platforms:
            if isinstance(platform, str) and platform:
                covered[(platform, kind)] = CoveragePlatform(platform=platform, kind=kind, status="covered")
    return (Coverage(platforms=list(covered.values())) if covered else None, " ".join(notes) or None)


@tool("combine_selections")
@reads_ng
def combine_selections(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    """Set algebra over two stored selections; a union keeps a's order, then b's new members in theirs."""
    ctx = tctx.call
    op, a_ref, b_ref = args["op"], args["a"], args["b"]
    a = store.get_selection(ctx, a_ref)
    b = store.get_selection(ctx, b_ref)
    a_ids, b_ids = _unique(a.item_ids), _unique(b.item_ids)
    wholes = [_listing_of_a_name(tctx, store, one) for one in (a, b)]
    # a set that holds a name's whole list, taken from or kept in the same members, says nothing about a part of it
    if op != "union" and set(a_ids) == set(b_ids) and any(wholes):
        raise Refusal(
            "malformed_request",
            f"Both sets are the same {len(a_ids)} objects, each read as the whole of the name in the question, so "
            f"their {OP_WORDS[op]} says nothing about the part of that name the question asks about.",
            detail={"a": a_ref, "b": b_ref, "size": len(a_ids)}, next_step=_READ_THE_PART)
    ids = _combined(op, a_ids, b_ids)

    complete = a.complete and b.complete
    reasons = [_not_complete(one) for one in (a, b) if not one.complete]
    note = (f"{'; '.join(reasons)}; so this {OP_WORDS[op]} may miss or keep members it would not with the whole "
            "sets.") if reasons else None

    members = _Members(tctx, store)
    members.learn_selection(a)
    members.learn_selection(b)
    for place, whole in enumerate(wholes):
        part = _part_meant(tctx, store, whole, members) if whole is not None else None
        if part is None:
            continue
        as_part = [a_ids, b_ids]
        as_part[place] = [one for one in as_part[place] if one in part]
        other = _combined(op, *as_part)
        # a call that named only part of the name may have meant that part, so a result that differs is never said
        if set(other) != set(ids):
            raise Refusal(
                "malformed_request",
                f"One set holds the whole of the name in the question although its call named only part of what "
                f"that name reads; their {OP_WORDS[op]} is {len(ids)} objects for the whole name but {len(other)} "
                f"for that part, so it cannot say which the question asks about.",
                detail={"a": a_ref, "b": b_ref, "read_as_the_name": (a_ref, b_ref)[place], "size": len(ids),
                        "size_as_the_part": len(other)}, next_step=_READ_THE_PART)
    checked_at, seen = _read_access(tctx, ng, ids, what=f"the {OP_WORDS[op]} of {a_ref} and {b_ref}")
    members.learn(seen.values())  # names NG gave with the check fill members whose rows are gone
    rows = [members.row(one) for one in ids]

    # the person reads an order label under the table: the parents' own order words, never their refs
    if op == "union":
        order = Order(by=None, direction=None, label=f"{a.order.label}, then the members only the other set holds, "
                                                     f"{b.order.label}")
        narrowed = None
        filters: list[Filter] = []
        related_to = None
    else:
        order = Order(by=a.order.by, direction=a.order.direction, label=a.order.label)
        kept_words = "also in" if op == "intersect" else "not in"
        narrowed = Narrowed(by=f"members {kept_words} the other set", asked=len(a_ids),
                            outside=len(a_ids) - len(ids))
        # members of an intersection passed the filters of both sets; a difference keeps the first set's only
        filters = list(a.filters) + (list(b.filters) if op == "intersect" else [])
        related_to = RelatedTo(ref=a_ref, relation="intersection_of" if op == "intersect" else "narrowed_from")
    empty = None
    if not ids:
        statement, does_not_mean = _COMBINE_EMPTY[op]
        empty = EmptyMeaning(statement=statement.format(a=a_ref, b=b_ref), does_not_mean=does_not_mean)
    summary = {"op": op, "size_a": len(a_ids), "size_b": len(b_ids), "size": len(ids), "complete": complete,
               "derived": {"operation": op, "from_result": None}, "from_selections": [a_ref, b_ref],
               **rows_are("object", f"members of the {OP_WORDS[op]} of {a_ref} and {b_ref}")}

    coverage, source_note = _union_evidence(tctx, store, (a, b)) if op == "union" else (None, None)
    if source_note:
        summary[SET_NOTE] = source_note
    grains = _grains(rows, members)
    also = _siblings_combined(tctx, store, op, a, b, grains)
    selection, result = _save_set(
        tctx, store, tool_name="combine_selections", args=args, item_ids=ids, rows=rows,
        columns=list(IDENTITY_COLUMNS), order=order, filters=filters, complete=complete, note=note,
        narrowed=narrowed, empty=empty, operation=op, derived_from=[a_ref, b_ref], related_to=related_to,
        summary=summary, grains=grains, also=also, coverage=coverage)
    answer = ToolAnswer(tool="combine_selections",
                        refs_out=RefsOut(selection_ref=selection.ref, result_ref=result.ref),
                        summary={**summary, "access_checked_at": checked_at}, narrowed=narrowed, empty=empty, coverage=coverage,
                        also_platforms=also, extras={"size_a": len(a_ids), "size_b": len(b_ids), "size": len(ids)},
                        notes=[note] if note else [])
    return paged(answer, [_page_row(row) for row in rows], complete=complete, note=note, order=order.label)


NUMERIC_OPS = ("gt", "ge", "lt", "le")
#: Operators decided only by values NG actually records for compared members, never by a synonym word.
WORD_OPS = ("eq", "neq", "ne", "in")
#: How an operator is said in the narrowing's words, which the person may read.
OP_SAID = {"eq": "is", "neq": "is not", "ne": "is not", "gt": "above", "ge": "at least", "lt": "below",
           "le": "at most", "contains": "contains", "in": "is one of", "older_than": "older than",
           "newer_than": "newer than"}
#: One unit of an age condition in milliseconds, spelled as NG's own window units.
AGE_UNIT_MS = {"d": 86_400_000, "day": 86_400_000, "days": 86_400_000, "h": 3_600_000, "hour": 3_600_000,
               "hours": 3_600_000}
#: What an age condition takes, told to the model when a call compares a date some other way.
AGE_STEP = ("A stored date is judged by its age: op older_than or newer_than, value the number of days or hours the "
            "person said, unit days or hours (a week is 7 days); code reads each stored date and the time now.")
#: How collectors print a date NG keeps as text, beside ISO 8601.
DATE_PRINTS = ("%Y-%m-%d %H:%M:%S", "%d.%m.%Y %H:%M:%S", "%d.%m.%Y %H:%M", "%d.%m.%Y", "%a %b %d %H:%M:%S %Y")
#: A plain number is a date only as epoch seconds or milliseconds of a time after September 2001, told by size.
EPOCH_SECONDS, EPOCH_MS = (1e9, 1e11), (1e12, 1e14)
#: Where a condition reads a member's value: a configuration property NG keeps for it (no axis, or "property"), or
#: a column of the rows the set was read with ("column"). A set's rows always have the identity NG gives with the
#: access check - its name, platform and kind - and whatever the read that made the set gave, such as the change
#: of a value between two periods.
PROPERTY_AXES = (None, "property")
COLUMN_AXIS = "column"
#: The identity columns of every member, and where NG's configuration row keeps them.
IDENTITY_FIELDS = {"name": "label", "platform": "hw_type", "kind": "subsystem"}
#: How many values a refusal names when a word is not among the values NG records.
MAX_VALUES_SAID = 8


def _check_conditions(conditions: list[dict[str, Any]]) -> None:
    for cond in conditions:
        axis = cond.get("axis")
        if axis not in PROPERTY_AXES and axis != COLUMN_AXIS:
            raise Refusal("unsupported", "A set is narrowed by configuration properties or by the columns of the rows "
                                         "it was read with, not by a value read anew.", detail={"condition": cond},
                          next_step=f"axis {axis!r} is not narrowed here: a threshold on a measured value is a "
                                    "filter of read_metrics; a column the set's own read gave (a change, a "
                                    "direction) is axis 'column'.")
        value = cond["value"]
        # a refusal of a condition's form: the same set with the condition put right is another call
        if cond["op"] in AGE_OPS and age_span(cond) is None:
            asked = f"{value!r} {cond['unit']}" if cond.get("unit") else f"{value!r} without a unit"
            raise Refusal("malformed_request", f"The condition on {cond['key']} with op {cond['op']} takes a number "
                                               f"of days or hours back from now, not {asked}.",
                          detail={"condition": cond, AT_ARGS: ["conditions"]}, next_step=AGE_STEP)
        if cond["op"] in NUMERIC_OPS and _as_number(value) is None:
            # a date compared by order is the model computing an age; code computes it from the stored date
            raise Refusal("malformed_request", f"The condition on {cond['key']} compares with {cond['op']}, so its "
                                               f"value is a number, not {value!r}.",
                          detail={"condition": cond, AT_ARGS: ["conditions"]},
                          next_step=AGE_STEP if stored_instant(value, "UTC") is not None else None)
        if cond["op"] == "in" and not isinstance(value, list):
            raise Refusal("malformed_request", f"The condition on {cond['key']} with op 'in' takes a list of values.",
                          detail={"condition": cond})
        if cond["op"] != "in" and isinstance(value, (list, dict)):
            raise Refusal("malformed_request", f"The condition on {cond['key']} with op {cond['op']!r} takes one "
                                               "value.", detail={"condition": cond})


def _typed_parts(typed: Any) -> tuple[Any, str | None, list[Any]]:
    """(value, unit, the spellings an equality may match) of a typed configuration value or a plain one."""
    if isinstance(typed, dict):
        value = typed.get("value")
        spellings = [value] + [typed.get("raw")] if typed.get("raw") not in (None, value) else [value]
        return value, typed.get("unit"), spellings
    return typed, None, [typed]


def age_span(cond: dict[str, Any]) -> float | None:
    """How far back from now an age condition reaches, in milliseconds; None when its value or unit is not one."""
    number = _as_number(cond.get("value")) if not isinstance(cond.get("value"), bool) else None
    unit = AGE_UNIT_MS.get(str(cond.get("unit") or "").strip().casefold())
    return number * unit if number is not None and number >= 0 and unit is not None else None


def _instant(value: Any, zone: str) -> int | None:
    """Epoch ms of one spelling of a date: epoch seconds or milliseconds by size, ISO 8601 or a collector's print,
    a print that names no zone read in `zone`."""
    if value is None or isinstance(value, bool):
        return None
    number = _as_number(value)
    if number is not None:
        if EPOCH_SECONDS[0] <= number < EPOCH_SECONDS[1]:
            return int(number * 1000)
        return int(number) if EPOCH_MS[0] <= number < EPOCH_MS[1] else None
    text = " ".join(str(value).split())
    held = None
    try:
        held = datetime.fromisoformat(text.replace("Z", "+00:00"))
    except ValueError:
        for pattern in DATE_PRINTS:
            try:
                held = datetime.strptime(text, pattern)
                break
            except ValueError:
                continue
    if held is None:
        return None
    return int((held if held.tzinfo else held.replace(tzinfo=zone_of(zone))).timestamp() * 1000)


def stored_instant(typed: Any, zone: str) -> int | None:
    """Epoch ms of a stored date as NG returns it - its ISO value of a time, a date it keeps as text or a number -
    or None when the value is no date: a number NG gives a unit other than time is a quantity, not a date."""
    _value, unit, spellings = _typed_parts(typed)
    kind = typed.get("type") if isinstance(typed, dict) else None
    if unit and "timestamp" not in (str(unit).casefold(), kind):
        return None
    return next((ms for ms in (_instant(one, zone) for one in spellings) if ms is not None), None)


def _same(spellings: list[Any], wanted: Any) -> bool:
    target = _as_number(wanted) if not isinstance(wanted, bool) else None
    for one in spellings:
        if one is None:
            continue
        if target is not None and _is_number(one) and float(one) == target:
            return True
        if str(one).strip().casefold() == str(wanted).strip().casefold():
            return True
    return False


def names_family(value: Any, wanted: Any) -> bool:
    """True when a text said without what follows it names the value: 'Oracle Linux' of 'Oracle Linux 9 (64-bit)',
    'CentOS 8' of 'CentOS 8 (64-bit)' but never of 'CentOS 80'. The value begins with the asked text, case aside,
    and goes on after a space; never for a number. NG's listing door reads eq the same way."""
    if not isinstance(wanted, str) or isinstance(value, bool) or value is None:
        return False
    said, own = wanted.strip(), str(value).strip()
    if not said or _as_number(said) is not None or len(own) <= len(said):
        return False
    return own[:len(said)].casefold() == said.casefold() and own[len(said)].isspace()


def _is_or_names(spellings: list[Any], wanted: Any) -> bool:
    """The equality of a word condition: the value itself, or a value of its family (names_family)."""
    return _same(spellings, wanted) or any(names_family(one, wanted) for one in spellings)


def _passes(cond: dict[str, Any], typed: Any, at: tuple[int, str] | None = None) -> bool | None:
    """Whether the value passes the condition; None if it can't be told (no value, wrong type/unit, no date). An
    age is told only with `at`, the turn's (now in epoch ms, the person's time zone)."""
    value, unit, spellings = _typed_parts(typed)
    if value is None:
        return None
    op, wanted = cond["op"], cond["value"]
    if op in AGE_OPS:
        span = age_span(cond)
        instant = stored_instant(typed, at[1]) if at is not None else None
        if at is None or span is None or instant is None:
            return None
        cutoff = at[0] - span
        return instant < cutoff if op == "older_than" else instant > cutoff
    if op in NUMERIC_OPS:
        asked_unit = cond.get("unit")
        if asked_unit:
            # the threshold in the value's own unit by the one unit table: "B" is NG's "bytes", 2 TB is 2 x 1024^4 B
            wanted = _in_values_unit(wanted, str(asked_unit), str(unit)) if unit else None
        number, target = _as_number(value), _as_number(wanted)
        if number is None or target is None:
            return None
        return {"gt": number > target, "ge": number >= target, "lt": number < target, "le": number <= target}[op]
    if op == "contains":
        return str(wanted).casefold() in str(value).casefold()
    if op == "in":
        return any(_is_or_names(spellings, one) for one in wanted)
    same = _is_or_names(spellings, wanted)
    return same if op == "eq" else not same


def _property_column(key: str) -> str:
    """Where a property's value stands in a row: under its own key, unless that key is one of the identity's."""
    return f"property_{key}" if key in {one.key for one in IDENTITY_COLUMNS} | {"parent"} else key


def _is_column(cond: dict[str, Any]) -> bool:
    return cond.get("axis") == COLUMN_AXIS


def _cond_key(cond: dict[str, Any]) -> tuple[str, str]:
    """(axis, key): a column and a property sharing a key are two distinct values, not one."""
    return (COLUMN_AXIS if _is_column(cond) else "property", cond["key"])


@dataclass
class _Values:
    """Where a narrowing reads member values: NG's config rows plus the set's own carried rows/columns."""

    config: dict[str, dict[str, Any]]
    carried: dict[str, dict[str, Any]]
    columns: dict[str, Column]
    #: NG's label and unit of a property its configuration rows name only by the key.
    named: dict[str, tuple[str, str | None]]

    def of(self, cond: dict[str, Any], item_id: str) -> Any:
        """One member's value for a condition, typed where NG types it; None when it has none."""
        key = cond["key"]
        if not _is_column(cond):
            return ((self.config.get(item_id) or {}).get("configuration") or {}).get(key)
        if key in IDENTITY_FIELDS:
            return (self.config.get(item_id) or {}).get(IDENTITY_FIELDS[key])
        value = (self.carried.get(item_id) or {}).get(key)
        column = self.columns.get(key)
        if isinstance(value, dict) and "value" in value:
            return value
        if value is not None and column is not None and column.unit:
            return {"value": value, "unit": column.unit}
        return value

    def label(self, cond: dict[str, Any]) -> str:
        """NG's label for a property or column, else the key with underscores turned to spaces."""
        key = cond["key"]
        if _is_column(cond):
            column = self.columns.get(key)
            if column is not None and key not in IDENTITY_FIELDS and column.label.strip():
                return column.label.strip()
            return key.replace("_", " ")
        typed = _typed_label(self.config, key)
        if typed is not None:
            return typed
        if key in self.named:
            return self.named[key][0]
        return key.replace("_", " ")


def _typed_label(config: dict[str, dict[str, Any]], key: str) -> str | None:
    """The label NG's typed rows give a property; None when they give none but the key itself."""
    for row in config.values():
        typed = (row.get("configuration") or {}).get(key)
        said = str(typed.get("label") or "").strip() if isinstance(typed, dict) else ""
        if said and said != key:
            return said
    return None


def _defined_elsewhere(tctx: ToolCtx, store: RefStore, config: dict[str, dict[str, Any]],
                      keys: Iterable[str]) -> dict[str, tuple[str, str | None]]:
    """NG's label and unit of each property its typed rows name only by the key, from what the cache or thread holds."""
    named: dict[str, tuple[str, str | None]] = {}
    for key in keys:
        if _typed_label(config, key) is not None:
            continue
        grains = _unique((str(row.get("hw_type") or ""), str(row.get("subsystem") or "")) for row in config.values()
                         if key in (row.get("configuration") or {}))
        found: list[tuple[str, str | None]] = []
        for what, named_by in (("properties", "property_name"), ("metrics", "metric")):
            for platform, kind in grains:
                found += [(str(row.get("label") or "").strip(), str(row.get("unit") or "").strip() or None)
                          for row in held_definitions(tctx, what, platform, kind)
                          if (row.get(named_by) or row.get("key")) == key]
        platforms = {platform for platform, _kind in grains}
        held = sorted((one for one in store.list_measure_refs(tctx.call) if one.key == key),
                      key=lambda one: one.grain.platform not in platforms)
        found += [((one.label or "").strip(), one.unit) for one in held]
        said = next((one for one in found if one[0] and one[0] != key), None)
        if said is not None:
            named[key] = said
    return named


@dataclass
class _CarriedRows:
    """The rows a set was read with, for column conditions: the result, its rows by member id, its columns."""

    result: Result | None = None
    by_id: dict[str, dict[str, Any]] | None = None
    columns: dict[str, Column] | None = None


def _carried_values(tctx: ToolCtx, store: RefStore, selection: Selection,
                    conditions: list[dict[str, Any]]) -> _CarriedRows:
    """The set's own rows, for column conditions; a column they don't carry is refused with the ones they do."""
    wanted = _unique(cond["key"] for cond in conditions if _is_column(cond) and cond["key"] not in IDENTITY_FIELDS)
    if not wanted:
        return _CarriedRows()
    carried = _carried(tctx, store, selection)
    if carried is None:
        raise Refusal("unsupported", "The rows this set was read with are no longer held, so it cannot be narrowed by "
                                     "their columns.", detail={"selection_ref": selection.ref, "columns": wanted},
                      next_step=f"{selection.ref} keeps no result of its own; read the value for it again.")
    data, _access, _identity_held = _present_data(tctx, store, carried)
    rows = [row for row in rows_of(data) if isinstance(row, dict) and isinstance(row.get("item_id"), str)]
    by_id: dict[str, dict[str, Any]] = {}
    for row in rows:
        by_id.setdefault(row["item_id"], row)
    present = _unique(key for row in rows for key in row if key not in ("item_id", "object_ref"))
    for key in wanted:
        if key not in present:
            raise Refusal("malformed_request", f"The rows this set was read with have no column {key!r}.",
                          detail={"selection_ref": selection.ref, "result_ref": carried.ref, "columns": present},
                          next_step=f"The rows of {carried.ref} ({carried.tool}) have the columns "
                                    f"{', '.join(present) or 'none'}; a column another read gave is narrowed on the "
                                    "set that read made.")
    return _CarriedRows(result=carried, by_id=by_id, columns={one.key: one for one in carried.columns})


def _values_seen(values: Iterable[Any]) -> list[dict[str, Any]]:
    """Distinct values seen, with member counts, most-common first; a member without a value isn't counted."""
    counts: dict[str, dict[str, Any]] = {}
    for typed in values:
        value, _unit, _spellings = _typed_parts(typed)
        if value is None or value == "":
            continue
        key = str(value).strip().casefold()
        seen = counts.setdefault(key, {"value": value, "members": 0})
        seen["members"] += 1
    return sorted(counts.values(), key=lambda one: -one["members"])


def _values_said(seen: list[dict[str, Any]]) -> str:
    said = ", ".join(f"{one['value']} ({one['members']})" for one in seen[:MAX_VALUES_SAID])
    more = len(seen) - MAX_VALUES_SAID
    return said + (f" and {more} more" if more > 0 else "")


def unrecorded_words(cond: dict[str, Any], values: list[Any]) -> list[str]:
    """Words in a word condition (eq/neq/in) that no compared member carries - judged as-is (a real "none passed"),
    never swapped for another word, since code can't tell a wrong spelling from a value nobody has right now."""
    if cond["op"] not in WORD_OPS:
        return []
    wanted = cond["value"] if isinstance(cond["value"], list) else [cond["value"]]
    words = [one for one in wanted if isinstance(one, str) and _as_number(one) is None and one.strip()]
    if not words or not _values_seen(values):
        return []
    return [one for one in words if not any(_is_or_names(_typed_parts(typed)[2], one) for typed in values)]


def family_read(cond: dict[str, Any], values: list[Any], label: str) -> str | None:
    """The sentence that says an equality was read as a family, with the values that met it only so; None when
    every value that met it is the word itself."""
    if cond["op"] not in ("eq", "in"):
        return None
    wanted = cond["value"] if isinstance(cond["value"], list) else [cond["value"]]
    met: dict[str, Any] = {}
    for typed in values:
        spellings = _typed_parts(typed)[2]
        for one in wanted:
            if not _same(spellings, one) and any(names_family(spelled, one) for spelled in spellings):
                shown = _typed_parts(typed)[0]
                met.setdefault(str(shown).strip().casefold(), shown)
    if not met:
        return None
    asked = " or ".join(repr(one) for one in wanted)
    shown = list(met.values())
    listed = ", ".join(str(one) for one in shown[:MAX_VALUES_SAID])
    more = len(shown) - MAX_VALUES_SAID
    return (f"{label[:1].upper() + label[1:]} {asked} was read as every value that begins with it: {listed}"
            + (f" and {more} more" if more > 0 else "") + ".")


def _state_fold(word: Any) -> str:
    return " ".join(str(word).replace("-", " ").replace("_", " ").casefold().split())


def _words_of_cond(cond: dict[str, Any]) -> list[Any]:
    return cond["value"] if isinstance(cond["value"], list) else [cond["value"]]


@dataclass(frozen=True, eq=False)
class StateWords:
    """The catalog's state words of one platform and kind under its state property, over the values NG records."""

    key: str
    #: A state word, folded -> the folded values NG records for it.
    meant: dict[str, frozenset[str]]
    #: A value the state words read, folded -> as NG writes it.
    written: dict[str, str]
    #: Words the catalogue adds from its concepts: a value they do not know is judged as written, never undecided.
    adds_only: bool = False

    def values_of(self, word: Any) -> frozenset[str] | None:
        """The values a word stands for as a state word or as a value NG writes; None for any other word."""
        if not isinstance(word, str):
            return None
        said = _state_fold(word)
        if said in self.meant:
            return self.meant[said]
        if said in self.written:
            return frozenset(value for values in self.meant.values() if said in values for value in values)
        return None

    def writes(self, word: Any) -> bool:
        """The word is a value NG writes for one of the state words."""
        return isinstance(word, str) and _state_fold(word) in self.written

    def reads(self, cond: dict[str, Any]) -> bool:
        """A word condition on this key whose every word is a state word or a value the state words read."""
        if _is_column(cond) or cond["op"] not in WORD_OPS or cond["key"] != self.key:
            return False
        words = _words_of_cond(cond)
        return bool(words) and all(self.values_of(one) is not None for one in words)

    def wanted(self, cond: dict[str, Any]) -> frozenset[str]:
        return frozenset(value for one in _words_of_cond(cond) for value in self.values_of(one) or ())

    def verdict(self, cond: dict[str, Any], typed: Any) -> bool | None:
        """Whether a member's value meets the condition; None for no value or one the state words do not read."""
        value = _typed_parts(typed)[0]
        if value is not None and self.adds_only and _state_fold(value) not in self.written:
            met = _state_fold(value) in {_state_fold(one) for one in _words_of_cond(cond)}
            return not met if cond["op"] in ("neq", "ne") else met
        if value is None or _state_fold(value) not in self.written:
            return None
        met = _state_fold(value) in self.wanted(cond)
        return not met if cond["op"] in ("neq", "ne") else met

    def phrases_of(self, word: Any) -> list[str]:
        """The state words a value NG writes stands for."""
        said = _state_fold(word) if isinstance(word, str) else None
        return [phrase for phrase, values in self.meant.items() if said in values]

    def read_as(self, cond: dict[str, Any], others: Iterable[StateWords]) -> dict[str, Any] | None:
        """The condition as these state words read it: another kind's value for a state stands for that state."""
        if self.reads(cond):
            return cond
        if _is_column(cond) or cond["op"] not in WORD_OPS or cond["key"] != self.key:
            return None
        meant: list[Any] = []
        for one in _words_of_cond(cond):
            phrases = [one] if self.values_of(one) is not None else [
                phrase for other in others if other.key == self.key for phrase in other.phrases_of(one)
                if self.values_of(phrase) is not None]
            if not phrases:
                return None
            meant += phrases
        return {**cond, "value": _unique(meant)}


def state_words_of(catalog: Any, platform: str, kind: str) -> dict[str, StateWords]:
    """The catalog's state words of one platform and kind, by state property; empty when it keeps none."""
    read = getattr(catalog, "state_words", None)
    rows = read(platform, kind) if callable(read) and platform and kind else []
    meant: dict[str, dict[str, set[str]]] = {}
    written: dict[str, dict[str, str]] = {}
    curated: set[str] = set()
    for one in rows:
        meant.setdefault(one.property, {}).setdefault(_state_fold(one.phrase), set()).add(_state_fold(one.value))
        written.setdefault(one.property, {}).setdefault(_state_fold(one.value), one.value)
        if not str(getattr(one, "source", "") or "").startswith(GENERATED_STATE_WORDS):
            curated.add(one.property)
    return {key: StateWords(key, {word: frozenset(values) for word, values in meant[key].items()}, written[key],
                            adds_only=key not in curated) for key in meant}


#: Where the catalogue's generated state words come from (tools/import_catalog_concepts.py).
GENERATED_STATE_WORDS = ("pilot ", "values on .40")


def _grain_said(meta: Any, platform: str, kind: str) -> str:
    """'Nutanix VM' by NG's labels as the cache holds them, the keys where it holds none."""
    if meta is None:
        return f"{platform} {kind}"
    try:
        label = next((one["label"] for one in meta.kinds_of(platform) if one["kind"] == kind), kind)
    except (_CachedOnly.NotCached, NgError, Refusal):
        label = kind
    return f"{meta.name_of(platform)} {label}"


def _refuse_unpublished_state(tctx: ToolCtx, ng: NgClient, members: list[str], cond: dict[str, Any], sel_ref: str,
                              state_words: dict[tuple[str, str], dict[str, StateWords]]) -> None:
    """A state no member returned under any state property of their kinds is one NG does not publish for them."""
    every = [words for held in state_words.values() for words in held.values()]
    grains = [grain for grain, held in state_words.items()
              if cond["key"] in held and held[cond["key"]].read_as(cond, every) is not None]
    if not grains:
        return
    others = _unique(key for grain in grains for key, words in state_words[grain].items()
                     if key != cond["key"] and words.read_as({**cond, "key": key}, every) is not None)
    if others:
        _checked_at, config = _read_access(tctx, ng, members, what=sel_ref, properties=others)
        if any(key in (row.get("configuration") or {}) for row in config.values() for key in others):
            return  # NG keeps their state under another of the kind's state properties, which the refusal names
    meta = metadata_in_cache(tctx)
    kinds = " and ".join(_grain_said(meta, platform, kind) for platform, kind in grains)
    said = " ".join(word for group in key_word_groups(cond["key"]) for word in group)
    asked = " or ".join(str(one) for one in _words_of_cond(cond))
    raise Refusal("unknown_measure",
                  f"NG does not publish the {said} of the {kinds} objects, so whether they are {asked} cannot be "
                  "told.",
                  detail={"key": cond["key"], "selection_ref": sel_ref,
                          "not_covered": [{"platform": platform, "kind": kind} for platform, kind in grains]},
                  next_step="NG keeps no such value for these objects. Say it with an unavailable draft "
                            "(unavailable_reason unknown_measure) beside the count of the whole set, which then counts "
                            "every one, whatever its state.", for_person=True)


def _state_key_hint(cond: dict[str, Any], state_words: dict[tuple[str, str], dict[str, StateWords]]) -> str:
    """Where the members' platforms keep their state, for a word condition on a key the members do not return."""
    if _is_column(cond) or cond["op"] not in WORD_OPS:
        return ""
    keys = _unique(key for held in state_words.values() for key in held if key != cond["key"])
    return f" Their state is kept under {', '.join(keys)}." if keys else ""


def _state_read_note(label: str, cond: dict[str, Any], held: dict[StateWords, dict[str, Any]]) -> str | None:
    """'Power State 'running' was read as poweredOn.': how a state word was read, unless it is the value itself."""
    values = _unique(words.written[value] for words, read in held.items() for value in sorted(words.wanted(read)))
    if not values or {_state_fold(one) for one in values} == {_state_fold(one) for one in _words_of_cond(cond)}:
        return None
    asked = " or ".join(repr(one) for one in _words_of_cond(cond))
    return f"{label[:1].upper() + label[1:]} {asked} was read as {', '.join(str(one) for one in values)}."


def _unread_state_note(label: str, cond: dict[str, Any], unread: dict[str, int]) -> str:
    """Members whose state the state words do not read, said with that state: neither kept nor counted as failing."""
    count = sum(unread.values())
    one = count == 1
    listed = ", ".join(f"{value} ({members})" if len(unread) > 1 else value for value, members in unread.items())
    asked = " or ".join(str(word) for word in _words_of_cond(cond))
    return (f"{_objects_word(count)} {'has' if one else 'have'} {label} {listed}, which does not tell whether "
            f"{'it is' if one else 'they are'} {asked}, so {'it is' if one else 'they are'} neither kept nor counted "
            "as failing")


def _undated_note(label: str, undated: dict[str, int]) -> str:
    """Members whose value of an age condition's key is no date, said with that value: never taken as old."""
    count = sum(undated.values())
    one = count == 1
    seen = sorted(({"value": value, "members": members} for value, members in undated.items()),
                  key=lambda held: -held["members"])
    listed = seen[0]["value"] if len(seen) == 1 else _values_said(seen)
    return (f"{_objects_word(count)} {'has' if one else 'have'} {label} {listed}, which code does not read as a "
            f"date, so {'its' if one else 'their'} age is not known and {'it is' if one else 'they are'} neither "
            "kept nor counted as failing")


def _refuse_a_number_for_dates(cond: dict[str, Any], seen: list[Any], label: str, zone: str) -> None:
    """A number set against values that are all dates is an age the model worked out; code works it out instead."""
    held = [one for one in seen if _typed_parts(one)[0] not in (None, "")]
    if not held or any(_as_number(_typed_parts(one)[0]) is not None or stored_instant(one, zone) is None
                       for one in held):
        return
    raise Refusal("malformed_request", f"{label[:1].upper() + label[1:]} holds dates, such as "
                                       f"{_typed_parts(held[0])[0]}, which are not compared with the number "
                                       f"{cond['value']}.",
                  detail={"condition": cond, "dates": [str(_typed_parts(one)[0]) for one in held[:3]],
                          AT_ARGS: ["conditions"]}, next_step=AGE_STEP)


def _in_values_unit(value: Any, asked: str, unit: str) -> Any:
    """A threshold in the unit NG keeps the values in, by the one unit table; a spelling only its case tells apart
    from NG's (gb, cores) is NG's own unit when the table reads it as no unit for sure. None: it does not convert."""
    output = output_unit_of(asked)
    if asked.casefold() == unit.casefold() and (output is None or output.assumed):
        return value
    return _in_metric_unit(value, asked, unit)


def _refuse_an_unconverted_threshold(cond: dict[str, Any], seen: list[Any], label: str) -> None:
    """A threshold whose unit converts to no unit NG keeps the values in would leave every member undecided."""
    asked = str(cond.get("unit") or "").strip()
    if not asked or cond["op"] not in NUMERIC_OPS:
        return
    units = sorted({str(unit) for value, unit, _ in map(_typed_parts, seen) if value is not None and unit})
    if not units or any(_in_values_unit(cond["value"], asked, unit) is not None for unit in units):
        return
    held = ", ".join(dict.fromkeys(printable_unit(unit) or unit for unit in units))
    raise Refusal("malformed_request", f"The threshold on {label} is in {asked!r}, which is not read as a unit "
                                       f"that converts to {held}, the unit NG keeps {label} in.",
                  detail={"condition": cond, "units": units, AT_ARGS: ["conditions"]},
                  next_step=f"Send the threshold with the unit the person said, written as NG writes units ({held} "
                            "or a unit of the same kind), or without a unit when it is already in that unit.")


#: Summary key holding the closed value set of a tool-written column, e.g. {"direction": ["down", "up", "same"]}.
COLUMN_VALUES = "column_values"


def _vocabulary(tctx: ToolCtx, ng: NgClient, cond: dict[str, Any], config: dict[str, dict[str, Any]],
                carried: Result | None) -> list[str] | None:
    """The closed list of values a condition's key can hold, if known; None if NG leaves it open or unstated."""
    if not _is_column(cond):
        return _allowed_values(tctx, str(cond["key"]), config)
    key = cond["key"]
    if key in ("platform", "kind"):
        from .identity import ng_metadata  # read only for a condition on the identity
        try:
            view = ng_metadata(tctx, ng).view
            if key == "platform":
                return list(view.platform_keys())
            platforms = sorted({str(row.get("hw_type") or "") for row in config.values()} - {""})
            return [kind for platform in platforms for kind in view.kind_keys(platform)] or None
        except (NgError, Refusal, KeyError, ValueError):
            return None
    held = (carried.summary if carried is not None and isinstance(carried.summary, dict) else {}).get(COLUMN_VALUES)
    values = held.get(key) if isinstance(held, dict) else None
    return [str(one) for one in values] if isinstance(values, list) and values else None


def _allowed_values(tctx: ToolCtx, key: str, config: dict[str, dict[str, Any]]) -> list[str] | None:
    """The closed value list for a property from cached metadata; None if any kind leaves it open or isn't cached."""
    from .identity import _CachedOnly, metadata_in_cache  # deferred: this module loads after identity

    meta = metadata_in_cache(tctx)
    grains = sorted({(str(row.get("hw_type") or ""), str(row.get("subsystem") or "")) for row in config.values()}
                    - {("", "")})
    if meta is None or not grains:
        return None
    found: list[str] = []
    for platform, kind in grains:
        try:
            rows = meta.view.properties(platform, kind)
        except (_CachedOnly.NotCached, NgError, Refusal):
            return None  # definitions not held leave the list open; nothing is read for them
        row = next((one for one in rows if str(one.get("property_name") or one.get("key") or "") == key), None)
        allowed = row.get("allowed_values") if row is not None else None
        if not isinstance(allowed, list) or not allowed:
            return None
        for one in allowed:
            if isinstance(one, dict):
                found += [str(one[field]) for field in ("value", "meaning")
                          if isinstance(one.get(field), (str, int)) and str(one[field]).strip()]
    return list(dict.fromkeys(found)) or None


def refuse_outside_vocabulary(cond: dict[str, Any], words: list[str], vocabulary: list[str] | None, label: str,
                              seen: list[dict[str, Any]]) -> None:
    """Refuses a word only when the key's full value list is known and the word isn't in it at all."""
    if not vocabulary:
        return
    outside = [one for one in words if not any(str(one).strip().casefold() == str(value).casefold()
                                               for value in vocabulary)]
    if not outside:
        return
    asked = " or ".join(repr(one) for one in outside)
    raise Refusal(
        "unknown_scope_value",
        f"{label[:1].upper() + label[1:]} is never {asked}; its values are {', '.join(vocabulary[:MAX_VALUES_SAID * 2])}."
        + (f" The members have {_values_said(seen)}." if seen else ""),
        detail={"key": cond["key"], "axis": cond.get("axis"), "op": cond["op"], "not_a_value": outside,
                "vocabulary": vocabulary[:100], "values_recorded": seen[:50]},
        next_step="The word is not a value of this key at all. Send the condition with the value of detail."
                  "vocabulary that the person's own words name; when none does, say to the person which values "
                  "there are.")


def _letters(value: Any) -> str:
    return "".join(one for one in str(value).casefold() if one.isalnum())


def refuse_a_word_written_otherwise(conditions: list[Any], cond: dict[str, Any], words: list[str], label: str,
                                    seen: list[dict[str, Any]], *, whose: str = "member") -> None:
    """An equality on a word no compared object carries, whose letters are those of exactly one value they do carry,
    case, spaces and signs aside ('powered on' of poweredOn): refused with the values recorded and the call put right
    with NG's spelling. A word with no such value, or with several, stays a plain verdict."""
    if cond["op"] not in ("eq", "in") or not words or not seen:
        return
    spelled: dict[str, Any] = {}
    for word in words:
        same = [one["value"] for one in seen if _letters(word) and _letters(one["value"]) == _letters(word)]
        if len(same) != 1:
            return
        spelled[word] = same[0]
    value = cond["value"]
    put = {**cond, "value": [spelled.get(one, one) for one in value] if isinstance(value, list)
           else spelled.get(value, value)}
    asked = " or ".join(repr(one) for one in words)
    written = " or ".join(repr(one) for one in spelled.values())
    raise Refusal(
        "unknown_scope_value",
        f"No {whose} has {label} {asked}; NG writes it {written}: the values they have are {_values_said(seen)}.",
        detail={"key": cond["key"], "axis": cond.get("axis"), "op": cond["op"], "not_a_value": words,
                "values_recorded": seen[:50],
                PUT_RIGHT: {"conditions": [put if one == cond else one for one in conditions]}},
        next_step="detail.retry_with is the same call with the value as NG writes it.")


#: The ops that keep the objects whose value is not the word.
NEGATED_OPS = ("neq", "ne")


def refuse_a_not_on_an_unheld_word(cond: dict[str, Any], words: list[str], label: str, seen: list[dict[str, Any]],
                                   *, whose: str = "member") -> None:
    """A 'not' condition on a word no compared object carries keeps every one of them, so it answers nothing of what
    was asked: refused with the values they do carry, never judged as 'all passed' and never swapped for another
    word (code can't tell which value the word stands for)."""
    if cond["op"] not in NEGATED_OPS or not words or not seen:
        return
    asked = " or ".join(repr(one) for one in words)
    raise Refusal(
        "unknown_scope_value",
        f"No {whose} has {label} {asked}, so a condition that {label} is not {asked} would keep every one of them; "
        f"the values they have are {_values_said(seen)}.",
        detail={"key": cond["key"], "axis": cond.get("axis"), "op": cond["op"], "not_a_value": words,
                "values_recorded": seen[:50]},
        next_step="Send the condition again with the value of detail.values_recorded that the person's own words name, "
                  "as NG writes it (op eq for the value meant, op neq for the value left out); when the person "
                  "really leaves out a value no object has, every object passes: say that with the values there are.")


def not_carried_sentence(label: str, words: list[str], seen: list[dict[str, Any]], *, whose: str = "member") -> str:
    """Renders as 'No member has <label> <word>; the values they have are ...'."""
    asked = " or ".join(repr(one) for one in words)
    return f"No {whose} has {label} {asked}; the values they have are {_values_said(seen)}."


def _narrow_words(args: dict[str, Any], named: dict[str, ObjectRef], labels: dict[tuple[str, str], str]) -> str:
    """The narrowing in words for the person to read: objects by kind+name, never by ref."""

    def said(ref: str) -> str:
        obj = named.get(ref)
        return f"{obj.kind} {obj.name}" if obj is not None else "an object no longer held"

    parts: list[str] = []
    if args.get("name_contains"):
        parts.append(f"name contains {args['name_contains']!r}")
    if args.get("platforms"):
        parts.append("platform in " + ", ".join(args["platforms"]))
    if args.get("object_refs"):
        parts.append("one of " + ", ".join(said(ref) for ref in args["object_refs"]))
    for cond in args.get("conditions") or []:
        value = cond["value"]
        spoken = ", ".join(str(one) for one in value) if isinstance(value, list) else str(value)
        unit = cond.get("unit")
        if cond["op"] in AGE_OPS and age_span(cond) is not None:
            # an age is said in whole words whichever of NG's spellings of its unit was sent
            unit = ("hour" if AGE_UNIT_MS[str(unit).strip().casefold()] == AGE_UNIT_MS["h"] else "day") + (
                "" if _as_number(value) == 1 else "s")
        label = labels.get(_cond_key(cond), cond["key"])
        parts.append(f"{label} {OP_SAID.get(cond['op'], cond['op'])} {spoken}{' ' + unit if unit else ''}")
    if args.get("container_ref"):
        parts.append(f"directly under {said(args['container_ref'])}")
    return "; ".join(parts)


#: NG's largest page, so a whole-name match isn't lost among partial-name matches.
CONTAINER_SEARCH_READ = 1_000
#: How many objects wearing the word as their whole name are asked for their children.
MAX_CONTAINER_CHECKS = 5


def _same_words(left: str, right: str) -> bool:
    """Two spellings of one name: case and runs of spaces aside."""
    return " ".join(left.casefold().split()) == " ".join(right.casefold().split())


@dataclass
class _Holder:
    """An object of the estate that wears the narrowing word as its whole name and holds objects of the set's kind."""

    hit: Hit
    members_under: int


@dataclass
class _NamedObjects:
    """The narrowing-word search result: names asked for, exact matches, which hold the set's kind, and what's unchecked."""

    word: str
    read: SearchRead
    written: list[str]
    exact: list[Hit]
    holders: list[_Holder]
    unchecked: int

    @property
    def shortened(self) -> list[str]:
        """The whole names the user wrote that the model sent only a part of; empty when the word is as written."""
        return [name for name in self.written if not _same_words(name, self.word)]

    def name_of(self, hit: Hit) -> str:
        """The asked name an object wears whole."""
        return next((name for name in self.written if _same_words(hit.name, name)), self.word)


def _objects_named(tctx: ToolCtx, ng: NgClient, word: str, members: list[str],
                   config: dict[str, dict[str, Any]]) -> _NamedObjects:
    """Objects wearing the searched name whole, and which of those are containers of this set (proven via NG
    relations, not by kind name). Uses the whole name the user wrote, even if the model searched a shortened part."""
    try:
        read = read_search(ng, {"search": word, "limit": CONTAINER_SEARCH_READ})
    except NgError as exc:
        raise exc.refusal() from exc
    written = names_written(tctx, word, read.hits)
    exact = [hit for hit in read.hits if any(_same_words(hit.name, name) for name in written)]
    member_ids = set(members)
    grains = {(str(row.get("hw_type") or ""), str(row.get("subsystem") or "")) for row in config.values()}
    others = [hit for hit in exact if hit.item_id not in member_ids]
    holders: list[_Holder] = []
    for hit in others[:MAX_CONTAINER_CHECKS]:
        path = f"{RELATIONS_PATH}/{urllib.parse.quote(hit.item_id, safe='')}"
        try:
            related = ng.get(path, {"direction": "children"})
        except NgError as exc:
            raise exc.refusal(asked_ids=[hit.item_id]) from exc
        items = related.get("items") if isinstance(related, dict) else related
        children = [row for row in items if isinstance(row, dict)] if isinstance(items, list) else []
        under = sum(1 for row in children if row.get("item_id") in member_ids)
        same_kind = any((str(row.get("hw_type") or ""), str(row.get("subsystem") or "")) in grains
                        for row in children)
        if under or same_kind:
            holders.append(_Holder(hit=hit, members_under=under))
    return _NamedObjects(word=word, read=read, written=written, exact=exact, holders=holders,
                         unchecked=max(len(others) - MAX_CONTAINER_CHECKS, 0))


def _container_statuses(tctx: ToolCtx, ng: NgClient,
                        found: _NamedObjects) -> dict[str, tuple[str, list[str] | None, int]]:
    """Per-name search status (determined only if alone or singled out, and no second door names another wearer) for
    each whole-name wearer found."""
    out: dict[str, tuple[str, list[str] | None, int]] = {}
    for name in found.written:
        wearers = [hit for hit in found.exact if _same_words(hit.name, name)]
        if not wearers:
            continue
        statuses, missed = settle_name(tctx, ng, wearers, name, len(wearers), found.read.whole)
        count = count_objects(len(wearers) + len(missed), view_owners([*wearers, *missed]))
        for hit, (status, words) in zip(wearers, statuses):
            if status == "determined" and name in found.shortened:
                words = list(dict.fromkeys([name, *(words or [])]))
            out[hit.item_id] = (status, words, count)
    return out


def _refuse_container_word(tctx: ToolCtx, store: RefStore, ng: NgClient, sel_ref: str, member_count: int,
                           found: _NamedObjects) -> None:
    """If the word is a container's whole name, refuse name_contains and offer the container(s) as candidates."""
    if not found.holders:
        return
    word = found.word
    statuses = _container_statuses(tctx, ng, found)
    singled = [one for one in found.holders if statuses[one.hit.item_id][0] == "determined"]
    offered = singled if len(singled) == 1 else found.holders
    kept: list[tuple[ObjectRef, _Holder, str]] = []
    for holder in offered:
        status, words, count = statuses[holder.hit.item_id]
        name = found.name_of(holder.hit)
        origin = Origin(turn_seq=_turn_seq(tctx), how="named", phrase=name if says(tctx.sentence, name) else None,
                        matched_words=words or None)
        kept.append((keep_object_ref(tctx, store, holder.hit, status=status, candidates_found=count, origin=origin,
                                     verified_by="search"), holder, name))
    cards = [{**summary_of(obj, holder.hit).to_json(), "members_under": holder.members_under}
             for obj, holder, _name in kept]
    detail: dict[str, Any] = {"name_contains": word}
    if found.shortened:
        detail["names_written"] = list(found.shortened)

    def written_part(name: str) -> str:
        # the model searched a part of the name; the person reads the name they wrote
        return (f" The user's sentence names {name!r}; the searched {word!r} is only a part of that name."
                if not _same_words(name, word) else "")

    if len(kept) == 1:
        obj, holder, name = kept[0]
        raise Refusal(
            "malformed_request",
            f"{name!r} is the whole name of {obj.kind} {obj.name} ({obj.ref}), which holds objects of this set's kind "
            f"({holder.members_under} of the {member_count} members of {sel_ref} are directly under it)."
            f"{written_part(name)} A container is not a part of names: send container_ref {obj.ref} instead of "
            "name_contains to keep the members under it.",
            detail={**detail, "container": cards[0]})
    listed = ", ".join(f"{obj.kind} {obj.name} ({obj.ref}, {holder.members_under} members under it)"
                       for obj, holder, _name in kept)
    names = list(dict.fromkeys(name for _obj, _holder, name in kept))
    said = " or ".join(repr(name) for name in names)
    kinds = _unique(obj.kind for obj, _holder, _name in kept)
    raise Refusal(
        "ambiguous_subject",
        f"{len(kept)} objects that hold objects of this set wear the name {said} ({', '.join(kinds)}), so it is not "
        "clear which one is meant.",
        detail={**detail, "candidates": cards},
        next_step=f"{listed}.{written_part(names[0]) if len(names) == 1 else ''} A container is not a part of names: "
                  "ask which one is meant (a question with these refs as options), then send it as container_ref.")


def _container_check_note(found: _NamedObjects) -> str | None:
    """Gaps in the container-word check, plus a note if the model narrowed by a shortened part of the name."""
    word = found.word
    notes: list[str] = []
    if found.shortened:
        one = len(found.shortened) == 1
        names = ", ".join(repr(name) for name in found.shortened)
        notes.append(f"The user's sentence names {names}, and {word!r} is only a part of "
                     f"{'that name' if one else 'those names'}: no object wearing {'it' if one else 'one of them'} "
                     f"whole was found to hold members of this set directly, and an object wearing just {word!r} "
                     f"was not taken for a container. The members were narrowed by the name part {word!r} as sent; "
                     "narrow by a name the way the user wrote it, whole.")
    gaps: list[str] = []
    if not found.read.whole:
        gaps.append(f"NG counts {found.read.total} objects whose name contains {word!r} and {len(found.read.hits)} "
                    "were read")
    if found.unchecked:
        gaps.append(f"{_objects_word(found.unchecked)} more wearing it as a whole name "
                    f"{'was' if found.unchecked == 1 else 'were'} not asked for their children")
    if gaps:
        asked = " or ".join(repr(name) for name in found.written)
        notes.append(f"Whether {asked} is the whole name of a container of this set was checked only in part ("
                     + "; ".join(gaps) + ").")
    return " ".join(notes) if notes else None


def _refuse_platforms_of_other_kinds(tctx: ToolCtx, store: RefStore, selection: Selection,
                                     platforms: list[str]) -> None:
    """Refuses a narrowing to platforms that record none of the set's kinds, which keeps nothing by construction."""
    meta = metadata_in_cache(tctx)
    if not platforms or meta is None or not selection.item_ids or not _every_member_has_a_grain(selection):
        return
    kinds = _unique(one.kind for one in selection.grains)
    try:
        if any(set(kinds) & set(meta.kind_keys(one)) for one in platforms if one in meta.platforms):
            return
    except _CachedOnly.NotCached:
        return
    if not all(one in meta.platforms for one in platforms):
        return
    asked = ", ".join(meta.name_of(one) for one in platforms)
    held = ", ".join(meta.name_of(one) for one in _unique(one.platform for one in selection.grains))
    next_step = (f"Read {asked} itself: list_objects with scope platform {', '.join(platforms)} and the kind of "
                 "detail.platform_kinds the question asks for, or ask which is meant; none_passed is said only over "
                 "that read.")
    grains = [(one.platform.lower(), one.kind) for one in selection.grains]
    left = [scopes for word, scopes in family_left_unread(grains, AskedScope(tctx, store).ask)
            if set(platforms) & set(word.platforms)]
    if left:
        # the set is one reading of the name the person said: the rest of it is read beside it, not filtered out
        reads = "; ".join(f"scope {reads_said(one)}" for one in left[0])
        next_step = (f"The set is one reading of the name the question used. Read the rest of it with list_objects "
                     f"({reads}) and combine it with {selection.ref} by combine_selections op union, then draft over "
                     "the union.")
    raise Refusal("unknown_scope_value",
                  f"{asked} records none of the kinds of the objects in this set (they are on {held}), so narrowing "
                  f"it to {asked} keeps none of them by construction; that says nothing about {asked}.",
                  detail={"selection_ref": selection.ref, "platforms": platforms, "set_kinds": kinds,
                          "platform_kinds": {one: meta.kind_keys(one) for one in platforms}},
                  next_step=next_step)


def _in_metric_unit(value: Any, asked: str | None, unit: str | None) -> Any:
    """The threshold restated in the metric's own unit (the one unit table, so "2 TB" is 2 x 1024^4 bytes as in NG);
    None when the unit it was asked in does not convert to it."""
    said = str(asked or "").strip()
    if not said or said in (str(unit or ""), str(printable_unit(unit) or "")):
        return value
    output = output_unit_of(said)
    if output is not None and output.assumed and not (output.prefix or "").endswith("i"):
        output = None  # "2 tb" says no unit for sure, so it is put right as before; "gib" was always read as GiB
    conversion = conversion_from(unit, output) if output is not None else None
    number = in_ng_unit(_as_number(value), conversion) if conversion is not None else None
    if number is None:
        return None
    return int(number) if number.is_integer() else number


def _judged_over_the_metric(tctx: ToolCtx, store: RefStore, sel_ref: str, members: list[str],
                            config: dict[str, dict[str, Any]], conditions: list[dict[str, Any]]) -> None:
    """A threshold on a key some member's kind also keeps as a metric is the metric's filter, never the property's."""
    grains = {one: (str(config[one].get("hw_type") or ""), str(config[one].get("subsystem") or ""))
              for one in members if one in config}
    for cond in conditions:
        if _is_column(cond) or cond["op"] not in NUMERIC_OPS:
            continue
        key = cond["key"]
        kept = kept_as_metric(tctx, store, grains.values(), [key])
        measured = {(one.platform, one.kind) for one in kept}
        by_metric = [one for one in members if grains.get(one) in measured]
        if not by_metric:
            continue
        filled = [one for one in members if one in config
                  and _typed_parts((config[one].get("configuration") or {}).get(key))[0] is not None]
        typed = next(((config[one].get("configuration") or {}).get(key) for one in filled), None)
        label = (str(typed.get("label") or "").strip() if isinstance(typed, dict) else "") or next(
            (one.label for one in kept if one.label), None) or key.replace("_", " ")
        named = next((one for one in kept if one.ref), None)
        ref = named.ref if named is not None else None
        unit = (named.unit if named is not None else None) or next((one.unit for one in kept if one.unit), None)
        # a threshold asked without a unit is in the unit of the property values it would have been compared with
        asked = str(cond.get("unit") or _typed_parts(typed)[1] or "").strip() or None
        value = _in_metric_unit(cond["value"], asked, unit)
        only_property = len([one for one in filled if one not in by_metric])
        measure = (f"measure_ref {ref}" if ref else
                   f"measure_ref of the metric {key} (capabilities offers it for this set with kind_of metrics and "
                   f"query {label!r})")
        in_own_unit = f"the metric's own unit ({printable_unit(unit) or 'as NG records it'})"
        if value is None:
            threshold = (f"filter op {cond['op']} with {cond['value']} {asked} put into {in_own_unit}: read_metrics "
                         "takes the threshold in no other unit")
        elif value != cond["value"]:
            threshold = (f"filter {{op: {cond['op']}, value: {cond['value']}, unit: {asked}}}, as said (read_metrics "
                         f"puts it into {in_own_unit})")
        else:
            threshold = f"filter {{op: {cond['op']}, value: {value}}}"
        # the threshold as the person said it: read_metrics converts a unit of the metric's family
        said_filter = ({"op": cond["op"], "value": cond["value"], "unit": asked}
                       if value is not None and value != cond["value"] else
                       {"op": cond["op"], "value": value} if value is not None else None)
        raise Refusal(
            "unsupported",
            f"{label[:1].upper() + label[1:]} is kept by NG both as a configuration property, filled in for "
            f"{len(filled)} of the {len(members)} objects, and as a metric, kept for {len(by_metric)} of them; a "
            "threshold on it is judged over the metric's newest sample.",
            detail={"key": key, "selection_ref": sel_ref, "members": len(members), "property_filled": len(filled),
                    "metric_kept": len(by_metric), "only_as_property": only_property,
                    "threshold": {"op": cond["op"], "value": cond["value"], **({"unit": asked} if asked else {})},
                    **({"filter": said_filter} if said_filter else {}),
                    **({"metric_unit": unit} if unit else {}), **({"measure_ref": ref} if ref else {})},
            next_step=f"Send read_metrics with subject selection_ref {sel_ref}, {measure}, period latest and "
                      f"{threshold}: NG judges every object keeping the metric and says how many it judged, and the "
                      "answer says the condition and that count."
                      + (f" {_objects_word(only_property)} of the set keep{'s' if only_property == 1 else ''} it "
                         "only as the property; say so." if only_property else ""))


@tool("narrow_selection")
@reads_ng
def narrow_selection(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    """The exact members of a selection that pass every criterion; failed/undecided members are kept beside the
    rows (not_passed, undecided), never among them."""
    ctx = tctx.call
    sel_ref = args["selection_ref"]
    name_contains = (args.get("name_contains") or "").strip()
    platforms = [one.casefold() for one in (args.get("platforms") or [])]
    explicit = args.get("object_refs") or []
    conditions = args.get("conditions") or []
    container_ref = args.get("container_ref")
    if not (name_contains or platforms or explicit or conditions or container_ref):
        raise Refusal("malformed_request", "Say how to narrow: name_contains, platforms, object_refs, conditions or "
                                           "container_ref.")
    _check_conditions(conditions)
    selection = store.get_selection(ctx, sel_ref)
    members = _unique(selection.item_ids)
    _refuse_platforms_of_other_kinds(tctx, store, selection, platforms)

    explicit_ids: set[str] = set()
    not_members: list[str] = []
    named: dict[str, ObjectRef] = {}  # the objects the narrowing names, to say them by name
    for ref in explicit:
        named[ref] = store.get_object_ref(ctx, ref)
        item_id = named[ref].item_id
        explicit_ids.add(item_id)
        if item_id not in members:
            not_members.append(ref)
    if container_ref:
        # an unsettled container (several candidates) is asked about before narrowing picks one for the person
        named[container_ref] = settled_container(tctx, store, container_ref, ng)
    container_id = named[container_ref].item_id if container_ref else None

    property_conds = [cond for cond in conditions if not _is_column(cond)]
    column_conds = [cond for cond in conditions if _is_column(cond)]
    keys = _unique(cond["key"] for cond in property_conds)
    under: set[str] | None = None
    container_dropped = 0
    # one read of the whole selection: the access check, every member's identity and the properties asked
    checked_at, config = _read_access(tctx, ng, members, what=sel_ref, properties=keys)
    refused = fix_config_rows(tctx, config.values(), keys)
    if refused is not None:
        raise refusal_for(tctx, ng, refused, None)
    check_note = None
    if name_contains and members:
        # a word that's the whole name of a container means the container, not a name-part filter (see _refuse_container_word)
        found = _objects_named(tctx, ng, name_contains, members, config)
        _refuse_container_word(tctx, store, ng, sel_ref, len(members), found)
        check_note = _container_check_note(found)
    if members:
        if container_id is not None:
            path = f"{RELATIONS_PATH}/{urllib.parse.quote(container_id, safe='')}"
            try:
                related = ng.get(path, {"direction": "children"})
            except NgError as exc:
                raise exc.refusal(asked_ids=[container_id]) from exc
            items = related.get("items") if isinstance(related, dict) else related
            under = set(_item_ids_of_rows(items if isinstance(items, list) else []))
            dropped = related.get("items_dropped") if isinstance(related, dict) else None
            container_dropped = dropped if _is_number(dropped) else 0

    _judged_over_the_metric(tctx, store, sel_ref, members, config, property_conds)
    state_words = {grain: state_words_of(tctx.catalog, *grain) for grain in _unique(
        (str(row.get("hw_type") or ""), str(row.get("subsystem") or "")) for row in config.values())}
    for key in keys:
        if config and not any(key in (row.get("configuration") or {}) for row in config.values()):
            words = [cond for cond in property_conds if cond["key"] == key]
            for cond in words:
                _refuse_unpublished_state(tctx, ng, members, cond, sel_ref, state_words)
            raise Refusal("unknown_measure", f"No member of the set returned the property {key!r}, so nothing was "
                                             "narrowed by it.",
                          detail={"key": key, "selection_ref": sel_ref},
                          next_step="The properties of a kind come from capabilities."
                                    + "".join(dict.fromkeys(_state_key_hint(cond, state_words) for cond in words)))
    source_rows = _carried_values(tctx, store, selection, column_conds) if members else _CarriedRows()
    carried, carried_columns = source_rows.by_id or {}, source_rows.columns or {}
    values = _Values(config=config, carried=carried, columns=carried_columns,
                     named=_defined_elsewhere(tctx, store, config, keys))
    labels = {_cond_key(cond): values.label(cond) for cond in conditions}

    every_state_words = [words for held in state_words.values() for words in held.values()]

    def state_of(cond: dict[str, Any], item_id: str) -> tuple[StateWords, dict[str, Any]] | None:
        """The member's state words with the condition as they read it; None when they do not read it."""
        row = config.get(item_id) or {}
        words = state_words.get((str(row.get("hw_type") or ""), str(row.get("subsystem") or "")), {}).get(cond["key"])
        read = None if words is None else words.read_as(cond, every_state_words)
        return None if read is None else (words, read)

    # a word is decided only by the words NG records: over every member NG answered for, before any is judged
    compared = [one for one in members if one in config]
    recorded: dict[str, list[dict[str, Any]]] = {}
    not_carried: list[str] = []
    read_as_family: list[str] = []
    at = (tctx.now_ms(), tctx.call.timezone)
    for cond in conditions:
        seen = [values.of(cond, one) for one in compared]
        if cond["op"] in NUMERIC_OPS:
            _refuse_a_number_for_dates(cond, seen, labels[_cond_key(cond)], at[1])
            _refuse_an_unconverted_threshold(cond, seen, labels[_cond_key(cond)])
        if _is_column(cond) and cond["key"] == "name":
            continue  # a name is no vocabulary: a name no member wears is a plain verdict
        if cond["op"] in WORD_OPS:
            recorded[labels[_cond_key(cond)]] = _values_seen(seen)[:MAX_VALUES_SAID]
        read_by = dict(got for got in (state_of(cond, one) for one in compared) if got is not None)
        if read_by:
            # a state word is read through the catalog's state words of each member's platform and kind
            said = _state_read_note(labels[_cond_key(cond)], cond, read_by)
            if said:
                read_as_family.append(said)
            continue
        family = family_read(cond, seen, labels[_cond_key(cond)])
        if family:
            read_as_family.append(family)
        unseen = unrecorded_words(cond, seen)
        if unseen:
            refuse_outside_vocabulary(cond, unseen, _vocabulary(tctx, ng, cond, config, source_rows.result),
                                      labels[_cond_key(cond)], _values_seen(seen))
            refuse_a_not_on_an_unheld_word(cond, unseen, labels[_cond_key(cond)], _values_seen(seen))
            refuse_a_word_written_otherwise(list(args.get("conditions") or []), cond, unseen,
                                            labels[_cond_key(cond)], _values_seen(seen))
            not_carried.append(not_carried_sentence(labels[_cond_key(cond)], unseen, _values_seen(seen)))

    kept: list[str] = []
    failed: list[str] = []
    undecided: list[str] = []
    not_returned: list[str] = []
    # undecided members whose state the state words do not read, by condition: their value -> how many have it
    unread: dict[int, dict[str, int]] = {}
    unread_ids: set[str] = set()
    # undecided members whose value of an age condition's key is no date, the same way
    undated: dict[int, dict[str, int]] = {}
    undated_ids: set[str] = set()

    def judged(cond: dict[str, Any], item_id: str) -> bool | None:
        got, typed = state_of(cond, item_id), values.of(cond, item_id)
        return _passes(cond, typed, at) if got is None else got[0].verdict(got[1], typed)

    def note_unread(item_id: str, verdicts: list[bool | None]) -> None:
        for index, (cond, verdict) in enumerate(zip(conditions, verdicts)):
            typed = values.of(cond, item_id)
            value = _typed_parts(typed)[0]
            if verdict is not None or value is None:
                continue
            if cond["op"] in AGE_OPS:
                # a value that is no date is said as NG stores it
                held, ids = undated, undated_ids
                value = typed.get("raw") or value if isinstance(typed, dict) else value
            elif state_of(cond, item_id) is not None:
                held, ids = unread, unread_ids
            else:
                continue
            counts = held.setdefault(index, {})
            counts[str(value)] = counts.get(str(value), 0) + 1
            ids.add(item_id)

    for item_id in members:
        row = config.get(item_id)
        if row is None:
            not_returned.append(item_id)
            continue
        if name_contains and name_contains.casefold() not in str(row.get("label") or "").casefold():
            failed.append(item_id)
            continue
        if platforms and str(row.get("hw_type") or "").casefold() not in platforms:
            failed.append(item_id)
            continue
        if explicit and item_id not in explicit_ids:
            failed.append(item_id)
            continue
        if under is not None and item_id not in under:
            failed.append(item_id)
            continue
        verdicts = [judged(cond, item_id) for cond in conditions]
        if any(verdict is False for verdict in verdicts):
            failed.append(item_id)
            continue
        if any(verdict is None for verdict in verdicts):
            undecided.append(item_id)
            note_unread(item_id, verdicts)
            continue
        kept.append(item_id)

    reasons: list[str] = []
    if not selection.complete:
        reasons.append(_not_complete(selection) + "; members it did not read were not narrowed")
    without_value = len(undecided) - len(unread_ids | undated_ids)
    if without_value:
        reasons.append(f"{_objects_word(without_value)} had no value that could be compared, so they are neither "
                       "kept nor counted as failing")
    reasons += [_unread_state_note(labels[_cond_key(conditions[index])], conditions[index], counts)
                for index, counts in unread.items()]
    reasons += [_undated_note(labels[_cond_key(conditions[index])], counts) for index, counts in undated.items()]
    if not_returned:
        reasons.append(f"{_objects_word(len(not_returned))} did not come back from the configuration read "
                       "(missing_ids)")
    complete = not reasons
    note = "; ".join(reasons) + "." if reasons else None
    # hidden children of the container can't be members (they'd have failed the access check), so this doesn't mark incomplete
    hidden_children = None
    if container_dropped:
        hidden_children = (f"{_objects_word(int(container_dropped))} under {container_ref} "
                           f"{'is' if int(container_dropped) == 1 else 'are'} not visible to you; none of them is a "
                           f"member of {sel_ref}.")
    # "outside" only counts compared-and-failed; undecided/not-returned are neither kept nor failing
    unjudged = len(undecided) + len(not_returned)
    outside = len(failed)

    held = _Members(tctx, store)
    # the rows the set was read with carry NG's labels of its members: the narrowed rows keep them
    held.learn_shown(selection)
    units: dict[str, str | None] = {}
    numeric: dict[str, bool] = {}
    property_keys = set(keys)
    # a column condition's source values (e.g. a period's change) stay shown on the member that passed it
    identity_keys = {one.key for one in IDENTITY_COLUMNS} | set(IDENTITY_FIELDS) | {"parent"}
    column_keys = _unique([cond["key"] for cond in column_conds if cond["key"] not in IDENTITY_FIELDS]
                          + ([key for key, one in carried_columns.items()
                              if key not in identity_keys and one.kind in ("number", "text", "status", "time")]
                             if source_rows.result is not None else []))

    def column_of(key: str) -> str:
        # a column the set's own read gave stands under its key, unless the identity or a property has that key
        taken = {one.key for one in IDENTITY_COLUMNS} | {"parent"} | property_keys
        return f"column_{key}" if key in taken else key

    def member_row(item_id: str, *, measured: bool) -> dict[str, Any]:
        source = config[item_id]
        row = held.row(item_id)
        row["name"] = row["name"] or source.get("label")
        row["platform"] = row["platform"] or source.get("hw_type")
        row["kind"] = row["kind"] or source.get("subsystem")
        row["parent"] = source.get("parent")
        for key in keys:
            value, unit, _spellings = _typed_parts((source.get("configuration") or {}).get(key))
            row[_property_column(key)] = value
            if measured:
                if unit:
                    units.setdefault(key, unit)
                numeric[key] = numeric.get(key, True) and _is_number(value)
        for key in column_keys:
            row[column_of(key)] = (carried.get(item_id) or {}).get(key)
        return row

    rows = [member_row(one, measured=True) for one in kept]
    not_passed = [member_row(one, measured=False) for one in failed]
    unsure = [member_row(one, measured=False) for one in undecided]
    columns = list(IDENTITY_COLUMNS) + [Column(key="parent", label="Parent", unit=None, kind="text")]
    # a number NG's rows give no unit for takes the unit of the definition its label came from
    columns += [Column(key=_property_column(key), label=labels.get(("property", key), key.replace("_", " ")),
                       unit=units.get(key) or (values.named.get(key, ("", None))[1] if numeric.get(key) else None),
                       kind="number" if rows and numeric.get(key) else "text") for key in keys]
    for key in column_keys:
        declared = carried_columns.get(key)
        columns.append(Column(key=column_of(key), label=declared.label if declared is not None
                              else labels.get((COLUMN_AXIS, key), key.replace("_", " ")),
                              unit=declared.unit if declared is not None else None,
                              kind=declared.kind if declared is not None else "text"))

    by = _narrow_words(args, named, labels)
    narrowed = Narrowed(by=by, asked=len(members), outside=outside)
    empty = None
    if not kept:
        does_not_mean = ["the members are unknown", "none exist"]
        # said to the person word for word: the set is named in words, never by its ref
        if not members:
            statement = "The list holds no object, so nothing could match."
        elif not unjudged:
            statement = f'No member of the list matched "{by}".'
        else:
            parts = []
            if without_value:
                parts.append(f"{_objects_word(without_value)} had no value that could be compared")
            if unread_ids:
                parts.append(f"{_objects_word(len(unread_ids))} had a state that does not tell")
            if undated_ids:
                parts.append(f"{_objects_word(len(undated_ids))} had a value that is not a date")
            if not_returned:
                parts.append(f"{_objects_word(len(not_returned))} did not come back from the configuration read")
            if outside:
                statement = f'Of the {_objects_word(outside)} of the list that could be compared, none matched "{by}"; '
            else:
                statement = f'No member of the list could be compared with "{by}"; '
            statement += " and ".join(parts) + ", so they are neither kept nor counted as failing."
            does_not_mean.append("no member passed")
        empty = EmptyMeaning(statement=statement, does_not_mean=does_not_mean)
    filters = list(selection.filters)
    if name_contains:
        filters.append(Filter(key="name", op="contains", value=name_contains, source="narrow"))
    if platforms:
        filters.append(Filter(key="platform", op="in", value=list(args["platforms"]), source="narrow"))
    if explicit:
        filters.append(Filter(key="object_ref", op="in", value=list(explicit), source="narrow"))
    for cond in conditions:
        filters.append(Filter(axis=cond.get("axis"), key=cond["key"], op=cond["op"], value=cond["value"],
                              unit=cond.get("unit"), source="narrow"))
    if container_ref:
        filters.append(Filter(key="container", op="eq", value=container_ref, source="narrow"))
    from_rows = source_rows.result
    summary = {"kept": len(kept), "dropped": outside, "undecided": len(undecided), "not_returned": len(not_returned),
               "complete": complete,
               "derived": {"operation": "narrow", "from_result": from_rows.ref if from_rows is not None else None},
               "from_selections": [sel_ref], **rows_are("object", f"members of {sel_ref} that passed ({by})"),
               "judged": {"passed": len(kept), "not_passed": outside, "undecided": len(undecided),
                          "not_returned": len(not_returned),
                          "kept_beside_rows": "the members that did not pass or could not be compared are stored "
                                              "with the result under not_passed and undecided, never as its rows"}}
    if recorded:
        summary["values_recorded"] = recorded
    if not_carried:
        summary[VALUES_NOT_CARRIED] = " ".join(not_carried)
    if read_as_family:
        summary[SET_NOTE] = " ".join(read_as_family)
    if from_rows is not None:
        # columns came from the read that made the set; keep its window/reading/compare context with them
        summary["columns_from"] = {"tool": from_rows.tool, "result_ref": from_rows.ref,
                                   "window": from_rows.window.label if from_rows.window is not None else None,
                                   **({"reading": from_rows.summary["reading"]} if from_rows.summary.get("reading")
                                      else {}),
                                   **({"compare": from_rows.summary["compare"]} if from_rows.summary.get("compare")
                                      else {})}
    also = list({one.platform: one for one in set_siblings(tctx, store, selection)
                 + _siblings_narrowed_off(tctx, ng, platforms, config)}.values())
    new_selection, result = _save_set(
        tctx, store, tool_name="narrow_selection", args=args, item_ids=kept, rows=rows, columns=columns,
        order=Order(by=selection.order.by, direction=selection.order.direction, label=selection.order.label),
        filters=filters, complete=complete, note=note, narrowed=narrowed, empty=empty, operation="narrow",
        derived_from=[sel_ref], related_to=RelatedTo(ref=sel_ref, relation="narrowed_from"), summary=summary,
        grains=_grains(rows, held), beside={"not_passed": not_passed, "undecided": unsure},
        window=from_rows.window if from_rows is not None else None, also=also)
    notes = [note] if note else []
    if not_members:
        notes.append(f"{', '.join(not_members)} {'is' if len(not_members) == 1 else 'are'} not a member of "
                     f"{sel_ref}; narrowing never adds objects.")
    if hidden_children:
        notes.append(hidden_children)
    if check_note:
        notes.append(check_note)
    # a container/platforms narrowing keeps the parent's NG scope, so the result is still one read, not per-id
    scope = selection_scope(tctx, store, new_selection)
    if scope is not None:
        notes.append(one_call_note(new_selection.ref))
    answer = ToolAnswer(tool="narrow_selection",
                        refs_out=RefsOut(selection_ref=new_selection.ref, result_ref=result.ref),
                        summary={**summary, "access_checked_at": checked_at},
                        narrowed=narrowed, empty=empty, also_platforms=also, missing_ids=not_returned, notes=notes,
                        extras={"kept": len(kept), "dropped": outside, "undecided": len(undecided),
                                "not_returned": len(not_returned), "not_members": not_members,
                                "container_hidden_children": int(container_dropped), "scope": scope})
    return paged(answer, [_page_row(row) for row in rows], complete=complete, note=note,
                 order=new_selection.order.label)


@dataclass
class _Identity:
    """The objects a result was read for, as the thread still holds them, and how a rerun names them."""

    subject: dict[str, Any]
    item_ids: list[str]
    selection_ref: str | None


def _held_objects(store: RefStore, tctx: ToolCtx, refs: list[str]) -> list[ObjectRef] | None:
    out: list[ObjectRef] = []
    for ref in refs:
        try:
            out.append(store.get_object_ref(tctx.call, ref))
        except Refusal as exc:
            if exc.code == "unknown_ref":
                return None
            raise
    return out


def _held_selection(store: RefStore, tctx: ToolCtx, ref: str | None) -> Selection | None:
    if not ref:
        return None
    try:
        return store.get_selection(tctx.call, ref)
    except Refusal as exc:
        if exc.code == "unknown_ref":
            return None
        raise


def _carried_selection(store: RefStore, tctx: ToolCtx, result_ref: str) -> Selection | None:
    """The newest selection whose members this result's rows carried when it was made."""
    carried = [one for one in store.list_selections(tctx.call) if one.result_ref == result_ref]
    return carried[-1] if carried else None


def _identity(tctx: ToolCtx, store: RefStore, result: Result) -> _Identity | None:
    """The objects behind a result, if still held: recipe's named objects, else its carried/read selection."""
    asked = result.recipe.args.get("subject") if isinstance(result.recipe.args, dict) else None
    asked = asked if isinstance(asked, dict) else {}
    named = [asked["object_ref"]] if "object_ref" in asked else list(asked.get("object_refs") or [])
    if named:
        held = _held_objects(store, tctx, named)
        return _Identity(dict(asked), [one.item_id for one in held], None) if held is not None else None
    carried = _carried_selection(store, tctx, result.ref)
    for selection in (carried, _held_selection(store, tctx, asked.get("selection_ref")),
                      _held_selection(store, tctx, result.subject.selection_ref)):
        if selection is not None:
            return _Identity({"selection_ref": selection.ref}, list(selection.item_ids), selection.ref)
    if result.subject.object_refs:
        held = _held_objects(store, tctx, list(result.subject.object_refs))
        if held is not None:
            subject = ({"object_ref": held[0].ref} if len(held) == 1
                       else {"object_refs": [one.ref for one in held]})
            return _Identity(subject, [one.item_id for one in held], None)
    return None


def _reload_blocker(result: Result) -> str | None:
    """Why a result cannot be read again for the same objects, or None when it can."""
    if result.tool in SET_TOOLS:
        return (f"{result.tool} computes over stored sets; its members stay readable with read_selection, and it is "
                "run again on the reloaded source rather than reloaded")
    signature = schemas.tool_signatures().get(result.tool)
    if signature is None or "subject" not in signature["properties"]["input"].get("properties", {}):
        return (f"{result.tool} does not read a given set of objects, so it cannot be read again for the same "
                "ones; running it again makes a new selection, which the answer must say")
    return None


def result_access(tctx: ToolCtx, store: RefStore, result: Result) -> tuple[ResultAccess, _Identity | None]:
    """How a stored result can be read now: present, expired-but-reloadable, or gone with its objects."""
    identity = _identity(tctx, store, result)
    reloadable = _reload_blocker(result) is None
    selection_ref = identity.selection_ref if identity is not None else None
    if result.data.state == "present":
        outcome, possible = "data_present", reloadable and identity is not None
    elif result.data.state == "expired" and (identity is not None or not reloadable):
        # a tool that never read a given set (a search) has no set to lose: its data expired, nothing more
        outcome, possible = "data_expired_identity_present", reloadable and identity is not None
    else:
        outcome, possible = "identity_expired", False
    return ResultAccess(ref=result.ref, outcome=outcome, reload_possible=possible,
                        selection_ref=selection_ref), identity


def _gone(result: Result, access: ResultAccess, identity: _Identity | None) -> Refusal:
    """The refusal for a result whose data cannot be shown: which of the two cases it is, and what may be done."""
    detail = {"access": access.to_json()}
    if access.outcome == "data_expired_identity_present":
        count = len(identity.item_ids) if identity is not None else 0
        if access.reload_possible:
            said = (f"The data read before has expired; the {_objects_word(count)} it was read for are still held "
                    "and can be read again")
            said += (", with the same bounds" if result.window is not None and result.window.kind in
                     ("calendar", "explicit") else ", with a new window ending now" if result.window else "")
            return Refusal("result_expired", said + ".", detail=detail,
                           next_step=f"reload_result({result.ref}) reads them again; the answer must say it was read "
                                     "again.")
        return Refusal("result_expired", "The data read before has expired, and it cannot be read again for the "
                                         "same objects.", detail=detail,
                       next_step=f"{result.ref} ({result.tool}): {_reload_blocker(result)}.")
    detail["ask"] = "confirm_new_selection"
    return Refusal("selection_expired", "The data read before and the set it was read for are no longer held; a new "
                                        "selection is made only when the person asks for one.", detail=detail,
                   next_step=f"{result.ref} ({result.tool}) is gone with its set: ask before running it again.")


def _present_data(tctx: ToolCtx, store: RefStore, result: Result) -> tuple[Any, ResultAccess, _Identity | None]:
    access, identity = result_access(tctx, store, result)
    if access.outcome != "data_present":
        raise _gone(result, access, identity)
    try:
        data = store.read_result_data(tctx.call, result.ref)
    except Refusal as exc:
        if exc.code != "result_expired":
            raise
        # expired between the two reads: tell it the way an expired result is told
        access, identity = result_access(tctx, store, store.get_result(tctx.call, result.ref))
        if access.outcome == "data_present":
            raise
        raise _gone(result, access, identity) from exc
    return data, access, identity


#: A column is summarized only up to this many distinct values; a wider-ranging one stays in the rows.
MAX_TOLD_VALUES = 5
#: At most this many columns are told, those with one value in every row first.
MAX_TOLD_COLUMNS = 16
#: A text longer than this is not told here; it stays in the rows.
MAX_TOLD_CHARS = 120
#: All that is told stays within this many bytes, so it never crowds the page out of one answer.
MAX_TOLD_BYTES = 4_000


def _told_column(key: str, declared: dict[str, str]) -> bool:
    """Whether a column is worth summarizing; raw ids/times differ per row and say nothing shared."""
    if key in ("object_ref", "ref"):
        return True
    if key == "item_id" or declared.get(key) in ("id", "time", "json"):
        return False
    return not (key in ("id", "uuid") or key.endswith("_id") or key.endswith("_ids"))


def _told_value(value: Any) -> tuple[bool, Any] | None:
    """A value as it is counted (True and 1 kept apart), or None when it is not a short scalar."""
    if value is None or value == "":
        return (False, None)
    if isinstance(value, bool):
        return (True, value)
    if _is_number(value) or (isinstance(value, str) and len(value) <= MAX_TOLD_CHARS):
        return (False, value)
    return None


def values_over_rows(rows: Iterable[Any], *, columns: Iterable[Column] = (),
                     complete: bool = True) -> dict[str, Any] | None:
    """What all the rows say together (shared values, few-valued columns), so a follow-up like "which host" can be
    answered from these rows instead of a fresh listing. None below 2 rows or with nothing shared."""
    table = [row for row in rows if isinstance(row, dict)]
    if len(table) < 2:
        return None
    declared = {one.key: one.kind for one in columns}
    counts: dict[str, dict[tuple[bool, Any], int]] = {}
    dropped: set[str] = set()
    for row in table:
        for key, raw in row.items():
            if key in dropped or not _told_column(key, declared):
                continue
            value = _told_value(raw)
            seen = counts.setdefault(key, {})
            if value is not None:
                seen[value] = seen.get(value, 0) + 1
            if value is None or len(seen) > MAX_TOLD_VALUES:
                dropped.add(key)
                counts.pop(key, None)
    same: dict[str, Any] = {}
    few: dict[str, list[dict[str, Any]]] = {}
    for key, seen in counts.items():
        absent = len(table) - sum(seen.values())  # a row without the column has no value in it
        if absent:
            seen[(False, None)] = seen.get((False, None), 0) + absent
        if len(seen) > MAX_TOLD_VALUES or set(seen) == {(False, None)}:
            continue
        if len(seen) == 1:
            same[key] = next(iter(seen))[1]
        else:
            ranked = sorted(seen.items(), key=lambda one: -one[1])  # the most rows first, then as the rows gave them
            few[key] = [{"value": value, "rows": count} for (_flag, value), count in ranked]
    if not same and not few:
        return None
    out: dict[str, Any] = {"rows": len(table), "complete": complete, "same_in_every_row": {}, "few_values": {}}
    if not complete:
        out["note"] = f"over the {len(table)} stored rows only: the source read part of the set"
    told = 0
    for part, columns_told in (("same_in_every_row", same), ("few_values", few)):
        for key, value in columns_told.items():
            if told >= MAX_TOLD_COLUMNS:
                break
            out[part][key] = value
            if json_bytes(out) > MAX_TOLD_BYTES:
                del out[part][key]  # a column too long for the room left stays in the rows
                continue
            told += 1
    return out if told else None


@tool("read_result")
@reads_ng
def read_result(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    """A page of a stored result's rows; for a series, series_index instead pages one series' points."""
    ctx = tctx.call
    result = store.get_result(ctx, args["result_ref"])
    data, access, _identity_held = _present_data(tctx, store, result)
    rows = rows_of(data)
    checked_at = _check_result(tctx, store, ng, result, data, access.selection_ref)
    offset, page_size = _paging(args)
    series_index = args.get("series_index")
    points_offset = args.get("points_offset")
    series = _is_series(result, rows)
    carried = _carried_selection(store, tctx, result.ref)
    order = carried.order.label if carried is not None else None
    notes: list[str] = []
    if result.reloaded_from:
        notes.append(f"read again after the data of {result.reloaded_from} expired, for the same objects")
    if (series_index is not None or points_offset is not None) and not series:
        raise Refusal("malformed_request", f"{result.ref} holds rows, not series; send paging only.")
    if points_offset is not None and series_index is None:
        raise Refusal("malformed_request", "points_offset pages the points of one series; send series_index too.")
    if series_index is not None and series_index >= len(rows):
        raise Refusal("malformed_request", f"{result.ref} has {len(rows)} series; series_index counts from 0.",
                      detail={"series_count": len(rows)})

    summary = {**result.summary, "access": access.to_json(), "access_checked_at": checked_at,
               "result_tool": result.tool, "result_shape": result.shape}
    # a page is one page; what every stored row says is told beside it, so "that" / "those" is answered from them
    together = values_over_rows((_page_row(row) for row in rows), columns=result.columns, complete=result.complete)
    if together is not None:
        summary["values_over_all_rows"] = together
    answer = ToolAnswer(tool="read_result", refs_out=RefsOut(result_ref=result.ref,
                                                             selection_ref=access.selection_ref),
                        summary=summary, window=result.window, empty=result.empty, narrowed=result.narrowed,
                        coverage=result.coverage, also_platforms=list(result.also_platforms),
                        missing_ids=list(result.missing_ids), notes=notes)
    note = None if result.complete else f"{result.ref} is not complete: the source answered only part of the set."
    if series and series_index is not None:
        answer.summary.update(rows_are("sample", f"the samples of series {series_index} of {result.ref}"))
        answer.notes.append("rows here count series: the row offset in the page's words is series_index")
        return paged(answer, [_page_row(row) for row in rows], offset=series_index, page_size=1,
                     complete=result.complete, note=note, order=order, inner="points",
                     inner_offset=points_offset or 0)
    if series:
        answer.notes.append("each row tells one series in numbers; its points stay stored (send series_index to "
                            "page them)")
        rows = [_series_summary(row) for row in rows]
    else:
        # a draft over this result should continue past what the person's already been shown
        shown = shown_of(tctx, store, result.ref)
        answer.summary["page_read"] = {"result_ref": result.ref, "offset": offset, "size": page_size,
                                       **({"shown": min(shown, len(rows))} if shown is not None else {})}
        if rows and offset == len(rows) and shown is not None and shown >= len(rows):
            return _nothing_left(answer, result, len(rows), page_size=page_size, note=note, order=order)
        if rows and offset >= len(rows) and shown is not None and shown < len(rows):
            raise Refusal("malformed_request", f"offset {offset} is past the end of {result.ref}, which holds "
                                               f"{len(rows)} rows, and the person has rows 1-{shown} of it.",
                          detail={"rows_in_result": len(rows), "shown": shown},
                          next_step=f"Page {result.ref} from offset {shown}, the first row the person does not "
                                    "have yet.")
    return paged(answer, [_page_row(row) for row in rows], offset=offset, page_size=page_size,
                 complete=result.complete, note=note, order=order)


def shown_of(tctx: ToolCtx, store: RefStore, result_ref: str) -> int | None:
    """How many rows from the start the person already has in front of them; None if unknown."""
    messages = getattr(store, "thread_messages", None)
    if not callable(messages):
        return None
    ctx = tctx.call
    noted = getattr(store, "rows_read", None)
    try:
        loaded = noted(ctx) if callable(noted) else None
        state = working_state(messages(ctx), turn_seq=_turn_seq(tctx), selections=store.list_selections(ctx),
                              results=store.list_results(ctx), loaded=loaded)
    except Refusal:
        return None
    return next((one.shown for one in state.shown if one.result_ref == result_ref), None)


def _nothing_left(answer: ToolAnswer, result: Result, total: int, *, page_size: int, note: str | None,
                  order: str | None) -> ToolAnswer:
    """The page past a result's end when the person already has it all: says so instead of drawing it again."""
    answer.summary["rows_already_shown"] = total
    answer.notes.append(f"all {total} rows of {result.ref} are shown to the person already (by the last answer or "
                        f"read by the chat window); nothing is left to show. Draft one count over {result.ref}: the "
                        "composer says that every row is shown above.")
    answer.page = page_facts(total, 0, total, page_size, complete=result.complete, note=note, order=order)
    answer.rows = []
    return finish(answer)


@tool("read_selection")
@reads_ng
def read_selection(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    """A page of a selection's members, from its stored rows if kept, else from the thread's held identities."""
    ctx = tctx.call
    selection = store.get_selection(ctx, args["selection_ref"])
    members = _unique(selection.item_ids)
    offset, page_size = _paging(args)

    stored: dict[str, Any] = {}
    result_ref = None
    notes: list[str] = []
    stored_are: dict[str, str] = {}
    if selection.result_ref is not None:
        try:
            stored = {row["item_id"]: row for row in rows_of(store.read_result_data(ctx, selection.result_ref))
                      if isinstance(row, dict) and isinstance(row.get("item_id"), str)}
            result_ref = selection.result_ref
            stored_are = rows_kept_from(store.get_result(ctx, selection.result_ref).summary)
        except Refusal as exc:
            if exc.code not in ("result_expired", "unknown_ref"):
                raise
            notes.append(f"the rows read with this selection ({selection.result_ref}) are no longer stored; this "
                         "page lists its members as the thread holds them")
    # the one check, over what this page can show: the members, and every NG object their stored rows keep
    shown = [stored[one] for one in members if one in stored]
    checked_at, seen = _read_access(tctx, ng, members + item_ids_in(shown), what=selection.ref)
    held = _Members(tctx, store)
    held.learn(seen.values())  # names NG gave with the check stand in for rows that are gone
    rows = [_page_row(_series_summary(stored[one]) if one in stored else held.row(one)) for one in members]
    empty = None
    if not members:
        # an empty page passes on the empty-meaning of the read that made the set, never a statement of its own
        source = None
        if selection.result_ref is not None:
            try:
                source = store.get_result(ctx, selection.result_ref)
            except Refusal as exc:
                if exc.code != "unknown_ref":
                    raise
        if source is not None and source.empty is not None:
            empty, result_ref = source.empty, source.ref
        else:
            notes.append(f"{selection.ref} holds no member; the read that made it stated no meaning of that.")
    summary = {"size": len(members), "total_count": selection.total_count, "complete": selection.complete,
               "grains": [one.to_json() for one in selection.grains],
               "filters": [one.to_json() for one in selection.filters], "made_by": selection.origin.operation,
               "derived_from": list(selection.origin.derived_from), "access_checked_at": checked_at,
               # the rows it was read with are what their tool said they are; members without them are objects
               **((stored_are if stored else {}) or rows_are("object", f"members of {selection.ref}"))}
    together = values_over_rows(rows, complete=selection.complete)
    if together is not None:
        summary["values_over_all_rows"] = together
    answer = ToolAnswer(tool="read_selection", refs_out=RefsOut(selection_ref=selection.ref, result_ref=result_ref),
                        summary=summary, window=selection.recipe.window, narrowed=selection.narrowed,
                        coverage=selection.coverage, empty=empty, notes=notes)
    return paged(answer, rows, offset=offset, page_size=page_size, complete=selection.complete, note=selection.note,
                 order=selection.order.label)


def _number_columns(result: Result, rows: list[Any]) -> list[str]:
    declared = [one.key for one in result.columns if one.kind == "number"]
    if declared:
        return [key for key in declared if any(isinstance(row, dict) and key in row for row in rows)]
    seen: dict[str, None] = {}
    for row in rows:
        if isinstance(row, dict):
            for key, value in row.items():
                if _cell_number(value) is not None and key not in ("position",):
                    seen.setdefault(key, None)
    return list(seen)


def _cell_number(value: Any) -> float | int | None:
    """The number of a cell: a bare one, or the value of a typed cell a table keeps with its text and unit."""
    if isinstance(value, dict):
        value = value.get("value")
    return value if _is_number(value) else None


def _column_for(result: Result, rows: list[Any], column: str | None, *, kind: str) -> str:
    """The column a rule reads: the one asked, else the only one of its kind the result has."""
    if kind == "number":
        options = _number_columns(result, rows)
    else:
        options = [one.key for one in result.columns if one.kind == "time"]
    if column:
        if not any(isinstance(row, dict) and column in row for row in rows):
            raise Refusal("malformed_request", f"{result.ref} has no column {column!r}.",
                          detail={"columns": options})
        return column
    if len(options) == 1:
        return options[0]
    raise Refusal("malformed_request", f"Say which {'number' if kind == 'number' else 'time'} column of "
                                       f"{result.ref} to read: send column.", detail={"columns": options})


def _pick_rows(result: Result, rows: list[Any], args: dict[str, Any]) -> dict[str, Any] | None:
    rule = args["rule"]
    if not rows:
        return None
    if rule in ("first", "last", "position"):
        index = {"first": 0, "last": len(rows) - 1}.get(rule, args.get("position"))
        if index is None:
            raise Refusal("malformed_request", "rule 'position' needs position (0 is the first row).")
        if index >= len(rows):
            raise Refusal("malformed_request", f"{result.ref} has {len(rows)} rows; position counts from 0.",
                          detail={"row_count": len(rows)})
        row = rows[index]
        return {"position": index, "row": _series_summary(row)}
    if rule in ("max", "min"):
        column = _column_for(result, rows, args.get("column"), kind="number")
        best: tuple[int, float] | None = None
        units = {str(cell["unit"]) for row in rows if isinstance(row, dict)
                 and isinstance(cell := row.get(column), dict) and cell.get("unit") and _cell_number(cell) is not None}
        if len(units) > 1:
            raise Refusal("malformed_request", f"The cells of {column} in {result.ref} are in {len(units)} units "
                                               f"({', '.join(sorted(units))}), so no one of them is the "
                                               f"{'highest' if rule == 'max' else 'lowest'} by its number.",
                          detail={"column": column, "units": sorted(units)},
                          next_step="read_table orders a column over every row in one unit (order_by).")
        for index, row in enumerate(rows):
            value = _cell_number(row.get(column)) if isinstance(row, dict) else None
            if value is None:
                continue  # a missing value is not zero and is never picked
            if best is None or (value > best[1] if rule == "max" else value < best[1]):
                best = (index, value)
        if best is None:
            return None
        tied = [index for index, row in enumerate(rows) if index != best[0] and isinstance(row, dict)
                and _cell_number(row.get(column)) == best[1]]
        if tied:
            raise Refusal("malformed_request", f"{len(tied) + 1} rows of {result.ref} share the "
                                               f"{'highest' if rule == 'max' else 'lowest'} {column}, so no one row "
                                               "is it.",
                          detail={"column": column, "rows": [best[0], *tied], "value": best[1]},
                          next_step="a ranking (order_by on the read's column) names every row that shares it.")
        cell = rows[best[0]].get(column)
        unit = {"unit": cell["unit"]} if isinstance(cell, dict) and cell.get("unit") else {}
        return {"position": best[0], "column": column, "value": best[1], **unit, "row": rows[best[0]]}
    if rule in ("newest", "oldest", "at_time"):
        column = _column_for(result, rows, args.get("column"), kind="time")
        timed = [(index, row.get(column)) for index, row in enumerate(rows)
                 if isinstance(row, dict) and _is_number(row.get(column))]
        if rule == "at_time":
            at = args.get("at")
            if at is None:
                raise Refusal("malformed_request", "rule 'at_time' needs at (epoch milliseconds).")
            timed = [one for one in timed if one[1] <= at]
            if not timed:
                return None
            index = max(timed, key=lambda one: one[1])[0]
        else:
            if not timed:
                return None
            chosen = max(timed, key=lambda one: one[1]) if rule == "newest" else min(timed, key=lambda one: one[1])
            index = chosen[0]
        return {"position": index, "column": column, "time": rows[index][column], "row": rows[index]}
    raise Refusal("malformed_request", f"rule {rule!r} does not apply to the rows of {result.ref}.")


def _pick_points(result: Result, rows: list[Any], args: dict[str, Any]) -> dict[str, Any] | None:
    rule = args["rule"]
    series_index = args.get("series_index")
    if series_index is not None and series_index >= len(rows):
        raise Refusal("malformed_request", f"{result.ref} has {len(rows)} series; series_index counts from 0.",
                      detail={"series_count": len(rows)})
    if rule in ("first", "last", "position") and series_index is None:
        return _pick_rows(result, rows, args)  # a row rule over the series themselves, in the stored order
    if rule in ("at_time", "avg") and series_index is None and len(rows) > 1:
        raise Refusal("malformed_request", f"{result.ref} has {len(rows)} series; say which one with series_index.",
                      detail={"series_count": len(rows)})
    chosen = range(len(rows)) if series_index is None else [series_index]
    points: list[tuple[int, int, Any, Any]] = []
    for index in chosen:
        row = rows[index]
        for number, raw in enumerate(row.get("points") or [] if isinstance(row, dict) else []):
            point = _point(raw)
            if point is not None:
                points.append((index, number, point[0], point[1]))
    if not points:
        return None
    if rule == "avg":
        # the mean of the whole series: an aggregate, so it carries no sample time
        mean = mean_of(one[3] for one in points)
        if mean is None:
            return None
        index = points[0][0]
        head = {key: part for key, part in rows[index].items() if key != "points"}
        return {"series_index": index, "value": mean, "samples": sum(1 for one in points if _is_number(one[3])),
                "row": head}
    if rule in ("first", "last", "position"):
        position = {"first": 0, "last": len(points) - 1}.get(rule, args.get("position"))
        if position is None:
            raise Refusal("malformed_request", "rule 'position' needs position (0 is the first point).")
        if position >= len(points):
            raise Refusal("malformed_request", f"series {series_index} of {result.ref} has {len(points)} points; "
                                               "position counts from 0.", detail={"points": len(points)})
        found = points[position]
    else:
        valued = [one for one in points if _is_number(one[3])]  # a null sample is missing, not a value
        if rule == "at_time":
            at = args.get("at")
            if at is None:
                raise Refusal("malformed_request", "rule 'at_time' needs at (epoch milliseconds).")
            if not all(_is_number(one[2]) for one in points):
                raise Refusal("unsupported", "The points read carry no time to look up.",
                              detail={"result_ref": result.ref})
            before = [one for one in points if one[2] <= at]
            if not before:
                return None
            found = max(before, key=lambda one: one[2])  # the bucket that holds the moment
        elif not valued:
            return None
        elif rule in ("max", "min"):
            found = valued[0]
            for one in valued[1:]:
                if (one[3] > found[3]) if rule == "max" else (one[3] < found[3]):
                    found = one
        elif rule in ("newest", "oldest"):
            if not all(_is_number(one[2]) for one in valued):
                found = valued[-1] if rule == "newest" else valued[0]  # the stored points run oldest first
            else:
                found = (max if rule == "newest" else min)(valued, key=lambda one: one[2])
        else:
            raise Refusal("malformed_request", f"rule {rule!r} does not apply to the series of {result.ref}.")
    index, number, time, value = found
    row = rows[index]
    head = {key: part for key, part in row.items() if key != "points"} if isinstance(row, dict) else {}
    return {"series_index": index, "point_index": number, "time": time, "value": value, "row": head}


def _pick_bin(result: Result, rows: list[Any], column: str | None) -> dict[str, Any] | None:
    field = column or "count"
    bins: list[tuple[int, int | None, dict[str, Any], dict[str, Any]]] = []
    for index, row in enumerate(rows):
        if not isinstance(row, dict):
            continue
        if isinstance(row.get("bins"), list):
            group = {key: part for key, part in row.items() if key != "bins"}
            bins += [(index, number, one, group) for number, one in enumerate(row["bins"]) if isinstance(one, dict)]
        else:
            bins.append((index, None, row, {}))
    counted = [one for one in bins if _is_number(one[2].get(field))]
    if not bins or not counted:
        if bins:
            raise Refusal("malformed_request", f"The bins of {result.ref} carry no number {field!r}; send column.")
        return None
    best = counted[0]
    for one in counted[1:]:
        if one[2][field] > best[2][field]:
            best = one  # an equal count keeps the first bin in the stored order
    index, number, found, group = best
    return {"position": index, "bin_index": number, "column": field, "value": found[field], "bin": found,
            "group": group}


def _what_is_picked(source: Result, rows: list[Any], args: dict[str, Any]) -> dict[str, str]:
    """What the picked row is, keeping the source's own row_kind (a picked event stays an event, never a value)."""
    rule = args["rule"]
    if rule == "bin_with_most":
        return rows_are("bin", f"the fullest bin of {source.ref}")
    if rule == "avg":
        return rows_are("measurement", f"one object of {source.ref} with the average of its series over the window")
    if _is_series(source, rows) and (args.get("series_index") is not None
                                     or rule not in ("first", "last", "position")):
        return rows_are("sample", f"one sample of a series of {source.ref}, with its time")
    kept = rows_kept_from(source.summary)
    if not kept:
        return {"rows_are": f"one row of {source.ref}, which {source.tool} read without saying what its rows are"}
    return {**kept, "rows_are": f"one row of {source.ref}: {kept['rows_are']}"}


def _picked_object(tctx: ToolCtx, store: RefStore, source: Result, row: dict[str, Any],
                   rows: list[Any]) -> ObjectRef | None:
    """The ref of a picked row's object: the one held for its item, else one made from the row as a listing does."""
    from .identity import metadata_in_cache  # deferred: this module loads after identity

    item_id, name, platform, kind = (row.get(key) for key in ("item_id", "name", "platform", "kind"))
    if not all(isinstance(one, str) and one for one in (item_id, name, platform, kind)):
        return None
    parent = row.get("parent_cell") if isinstance(row.get("parent_cell"), dict) else {}
    parent_id = parent.get("item_id") if isinstance(parent.get("item_id"), str) else None
    hit = Hit(item_id=item_id, name=name, platform=platform, kind=kind,
              class_=row.get("class") if isinstance(row.get("class"), str) else None, parent_id=parent_id,
              parent_name=row.get("parent") if parent_id and isinstance(row.get("parent"), str) else None)
    # other rows of the read wearing the same name make the answer say where this one is
    same = {one.get("item_id") for one in rows if isinstance(one, dict) and one.get("name") == name}
    origin = Origin(turn_seq=_turn_seq(tctx), how="listed", from_ref=source.ref)
    try:
        return keep_object_ref(tctx, store, hit, status="determined", candidates_found=max(1, len(same)),
                               origin=origin, verified_by="listing", keep_status=True, meta=metadata_in_cache(tctx))
    except ValueError:
        return None  # a platform or kind key NG spelled in a way a ref cannot hold


@tool("pick_from_result")
@reads_ng
def pick_from_result(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    """One row or point of a stored result, picked over the whole data, saved as a new derived result."""
    ctx = tctx.call
    source = store.get_result(ctx, args["result_ref"])
    data, access, _identity_held = _present_data(tctx, store, source)
    rows = rows_of(data)
    checked_at = _check_result(tctx, store, ng, source, data, access.selection_ref)
    rule = args["rule"]
    if rule == "bin_with_most":
        # a distribution keeps its bins per platform x kind x key x unit under histograms, its values per object as rows
        grouped = data.get("histograms") if isinstance(data, dict) else None
        picked = _pick_bin(source, grouped if isinstance(grouped, list) else rows, args.get("column"))
    elif _is_series(source, rows):
        picked = _pick_points(source, rows, args)
    else:
        picked = _pick_rows(source, rows, args)
    derived = {"operation": DERIVED_OPERATION[rule], "from_result": source.ref}
    # the pick keeps the source's subject/measures, so a draft over it can reuse them instead of guessing
    measures = list(source.subject.measure_refs)
    empty = None
    shown: dict[str, Any] = {}
    named: list[ObjectRef] = []
    if picked is None:
        # said to the person word for word, so the data is named in words, never by its ref
        empty = EmptyMeaning(statement=f"The data read before holds no value to pick {_PICK_WORDS.get(rule, rule)}.",
                             does_not_mean=["zero", "the objects are unknown"])
    else:
        row = picked.get("row") if isinstance(picked.get("row"), dict) else {}
        # a read that gave its rows no refs still names each row's object, and a value over the pick is about it
        held = _picked_object(tctx, store, source, row, rows) if not row.get("object_ref") else None
        if held is not None:
            named.append(held)
            row = {**row, "object_ref": held.ref}
            picked = {**picked, "row": row}
        picked = {"rule": rule, "item_id": row.get("item_id"), "object_ref": row.get("object_ref"),
                  "unit": _first_of(row or picked.get("group"), "unit"), **picked}
        # the stored pick keeps the item id (the composer finds the row by it); the model reads it without
        shown = _page_row({key: _page_row(part) if key in ("row", "group") else part for key, part in picked.items()})

    now = tctx.now_ms()
    ref = store.allocate_ref(ctx, "r")
    recipe = Recipe(tool="pick_from_result", args=copy.deepcopy(args), window=source.window,
                    period_asked=source.recipe.period_asked, catalog_version=tctx.catalog.catalog_version())
    if (asked := asked_unit(source)) is not None:
        recipe.args[OUTPUT_UNIT] = asked[1]  # the pick is shown in the unit its read was asked in
    measure_ref = measures[0] if len(measures) == 1 else None
    subject = source.subject.model_copy(deep=True)
    if isinstance(picked, dict) and picked.get("column") not in (None, "value"):
        # a cell of a table's column is the measure that column was read for, and a computed column is none
        measure_ref = _column_measure(source, picked)
        measures = [measure_ref] if measure_ref else []
        subject.measure_refs = measures
    summary = {"derived": derived, "rule": rule, "picked": shown or None, "measure_ref": measure_ref,
               "measure_refs": measures, **_what_is_picked(source, rows, args)}
    kept = store.put_result(ctx, Result(
        ref=ref, tool="pick_from_result", recipe=recipe, subject=subject, shape="value",
        row_count=1 if picked else 0, summary=summary, window=source.window,
        values_mode="avg" if rule == "avg" else source.values_mode,
        empty=empty, narrowed=source.narrowed, coverage=source.coverage, also_platforms=list(source.also_platforms),
        missing_ids=list(source.missing_ids), complete=source.complete, freshness=source.freshness.model_copy(),
        data=pending_data(now), created_at=now),
        {"rows": [picked] if picked else []})
    notes = [] if source.complete else [f"{source.ref} is not complete, so the pick covers only what it holds"]
    if picked is not None and not measures:
        notes.append(f"{source.ref} was read by {source.tool} for no measure, so {kept.ref} holds a picked row, not a "
                     f"measured value: a value draft over {kept.ref} has no measure_ref to name.")
    elif picked is not None and measure_ref is None:
        notes.append(f"{source.ref} was read for {', '.join(measures)}; a draft over {kept.ref} names the one the "
                     "picked value belongs to.")
    return ToolAnswer(tool="pick_from_result",
                      refs_out=RefsOut(object_refs=[one.summary() for one in named], result_ref=kept.ref),
                      summary={**summary, "access_checked_at": checked_at}, window=source.window, empty=empty,
                      narrowed=source.narrowed, coverage=source.coverage, also_platforms=list(source.also_platforms),
                      missing_ids=list(source.missing_ids), rows=[shown] if shown else [], notes=notes,
                      extras={"picked": shown, "derived": derived, "measure_ref": measure_ref})


def _column_measure(source: Result, picked: dict[str, Any] | None) -> str | None:
    """The measure of the column a pick read, as the table's read named it for the picked row's platform."""
    if not isinstance(picked, dict) or not picked.get("column"):
        return None
    platform = (picked.get("row") or {}).get("platform") if isinstance(picked.get("row"), dict) else None
    summary = source.summary if isinstance(source.summary, dict) else {}
    refs = {one["measure_ref"] for one in summary.get("sources") or [] if isinstance(one, dict)
            and one.get("column") == picked["column"]
            and (is_ref(one.get("measure_ref"), "m") or is_ref(one.get("measure_ref"), "p"))
            and one.get("platform") in (None, platform)}
    return refs.pop() if len(refs) == 1 else None


class _MarkedReload:
    """The store as a rerun sees it: every result the rerun keeps says which result it reads again."""

    def __init__(self, store: RefStore, reloaded_from: str) -> None:
        self._store = store
        self._from = reloaded_from

    def put_result(self, ctx: Any, result: Result, data: Any) -> Result:
        if result.reloaded_from is None:
            result = result.model_copy(update={"reloaded_from": self._from})
        return self._store.put_result(ctx, result, data)

    def __getattr__(self, name: str) -> Any:
        return getattr(self._store, name)


def _keeps_bounds(recipe: Recipe) -> bool:
    """A calendar, date or explicit period is read again with its first bounds; a rolling one (or right now) moves."""
    asked = recipe.period_asked
    if asked is None and isinstance(recipe.args.get("period"), dict):
        try:
            asked = parse_period(recipe.args["period"])
        except Refusal:
            return False
    return asked is not None and asked.kind in ("calendar", "date", "explicit")


def _same_bounds(before: Window | None, after: Window | None) -> bool:
    if before is None or after is None:
        return before is None and after is None
    return before.from_ == after.from_ and before.to == after.to


@tool("reload_result")
@reads_ng
def reload_result(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    """Re-reads the same objects and measure with the tool that made the result; never makes a new set of objects."""
    ctx = tctx.call
    result = store.get_result(ctx, args["result_ref"])
    blocker = _reload_blocker(result)
    if blocker is not None:
        raise Refusal("unsupported", "This data cannot be read again for the same objects.",
                      next_step=f"{result.ref}: {blocker}.")
    access, identity = result_access(tctx, store, result)
    if identity is None:
        raise _gone(result, access, identity)
    spec = _tools_registry().get(result.tool)
    if spec is None:
        raise Refusal("unsupported", "The data read before cannot be read again: what read it is not part of "
                                     "this service any more.",
                      next_step=f"{result.tool} is not a tool of this service now, so {result.ref} cannot be read "
                                "again.")
    rerun = copy.deepcopy(result.recipe.args)
    rerun["subject"] = identity.subject
    same_bounds = _keeps_bounds(result.recipe) and result.window is not None
    if "period" in rerun and same_bounds:
        rerun["period"] = {"kind": "explicit", "start": result.window.from_, "end": result.window.to}
    problems = schemas.errors(rerun, spec.input_ref)
    if problems:
        raise Refusal("unsupported", "The data read before cannot be read again the way it was read.",
                      detail={"errors": problems},
                      next_step=f"The recipe of {result.ref} no longer fits the signature of {result.tool}: "
                                f"{problems[0]}")
    if result.tool == "read_properties" and result.summary.get("exact_selection"):
        from .measure import read_property_values
        _read_access(tctx, ng, identity.item_ids, what=result.ref)
        answer = read_property_values(tctx, _MarkedReload(store, result.ref), ng, rerun, exact_selection=True)
        if result.summary.get("task"):
            fresh = store.get_result(ctx, answer.refs_out.result_ref)
            task_summary = {key: copy.deepcopy(result.summary[key]) for key in ("task", "selection_ref", "property")}
            task_summary["task_complete"] = bool(answer.summary.get("set", {}).get("complete", False))
            fresh.summary.update(task_summary)
            store.put_result(ctx, fresh, store.read_result_data(ctx, fresh.ref))
            answer.summary.update(task_summary)
    else:
        answer = spec.fn(tctx, _MarkedReload(store, result.ref), ng, rerun)
    if not isinstance(answer, ToolAnswer) or answer.refs_out.result_ref is None:
        raise Refusal("internal_error", "Reading the data again kept no result.",
                      detail={"result_ref": result.ref, "tool": result.tool})
    window = answer.window or store.get_result(ctx, answer.refs_out.result_ref).window
    same_window = _same_bounds(result.window, window)
    said = f"re-read now for the same {_objects_word(len(identity.item_ids))} as {result.ref}"
    if same_window and result.window is not None:
        said += f"; same window as before: {result.window.label}"
    elif window is not None:
        said += f"; new window: {window.label}"
    compare = rerun.get("compare_period")
    if isinstance(compare, dict) and compare.get("kind") != "explicit":
        # the recipe keeps the bounds of the main window only, so a second window is read as it was asked
        said += "; the comparison period was read as asked, so its bounds are those it has now"
    if result.data.state == "present":
        said += "; the earlier data was still stored, this is a new reading"
    out = answer.model_copy(deep=True)
    out.tool = "reload_result"
    out.extras = {**answer.extras, "reloaded_from": result.ref, "same_window": same_window, "rerun_tool": result.tool}
    out.notes = [said] + list(answer.notes)
    return out
