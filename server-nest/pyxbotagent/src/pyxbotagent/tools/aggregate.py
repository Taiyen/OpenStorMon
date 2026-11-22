"""A configuration aggregate binds its task once; existing readers own filtering, access and arithmetic."""

from __future__ import annotations

from copy import deepcopy
from dataclasses import dataclass
from itertools import groupby
import json
import math
from typing import Callable, Any, Iterable, Mapping

from ..compose.asked import about_refs
from ..compose.links import page_field
from ..core.context import CallContext
from ..core.envelope import RefsOut, ToolAnswer, empty_meaning, paged
from ..core.errors import RETRY_WITH, NgError, Refusal
from ..core.language import language_code
from ..core.parts import SET_NOTE
from ..core.protocols import NgClient, RefStore, ToolCtx
from ..core.refs import (Column, Filter, Freshness, GrainCount, Order, Recipe, Result, Selection, SelectionOrigin,
                         Subject, pending_data)
from ..core.units import YES_NO_TYPE, flag_of
from ..core.words import key_word_groups, measure_covers, names_measure, same_word, words_of
from .identity import (_CachedOnly, check_scope, list_objects, metadata_in_cache, ng_metadata, reads_ng, rows_are,
                       short_label)
from .measure import _definitions, property_definitions_path, read_property_values
from .registry import tool
from .sets import IDENTITY_COLUMNS, _phrase, _read_access, _turn_seq, narrow_selection

#: Group keys the inventory answers itself; any other group key is a configuration property.
INVENTORY_KEYS = ("platform", "kind")
#: The most groups one call lists, and how many it lists when it names no limit.
GROUP_LIMIT = 100
#: Words an English restatement joins a grouping to the counted noun with.
GROUPING_WORDS = frozenset({"by", "per", "each", "every", "grouped", "group"})
#: How the group of members without a value of the key is shown.
NO_VALUE = "no value"


def group_of(args: Mapping[str, Any]) -> dict[str, Any] | None:
    """The grouping a call asks for, with the limit it lists; None for one number."""
    group = args.get("group_by")
    if not isinstance(group, dict) or not isinstance(group.get("key"), str) or not group["key"]:
        return None
    return {"key": group["key"], "limit": GROUP_LIMIT if group.get("limit") is None else group["limit"]}


@dataclass(frozen=True)
class AggregateTask:
    operation: str
    subject_json: str
    quantity: str | None
    conditions_json: str
    group_json: str = "null"

    @classmethod
    def of(cls, args: dict[str, Any]) -> AggregateTask:
        return cls(args["operation"], json.dumps({key: args[key] for key in ("scope", "selection_ref") if key in args}),
                   args.get("quantity"), json.dumps(args.get("conditions") or []), json.dumps(group_of(args)))

    @property
    def subject(self) -> dict[str, Any]:
        return json.loads(self.subject_json)

    @property
    def conditions(self) -> list[dict[str, Any]]:
        return json.loads(self.conditions_json)

    @property
    def group_by(self) -> dict[str, Any] | None:
        return json.loads(self.group_json)

    def to_json(self) -> dict[str, Any]:
        task = {"operation": self.operation, **self.subject, "quantity": self.quantity, "conditions": self.conditions}
        if self.group_by is not None:
            task["group_by"] = self.group_by
        return task


def bind_quantity(ng: NgClient, grains: set[tuple[str, str]], quantity: str) -> str:
    """Only a full, unambiguous NG property match; a partial CPU match is never a substitute for cores."""
    if len(grains) != 1:
        raise Refusal("unsupported", "A configuration sum currently requires one platform and kind.")
    platform, kind = next(iter(grains))
    definitions = ng.get(property_definitions_path(platform, kind))
    if not isinstance(definitions, list):
        raise Refusal("ng_error", "NG did not return property definitions for the requested kind.")
    words = words_of(quantity)

    def matching(wanted: list[str]) -> set[str]:
        return {row["property_name"] for row in definitions if isinstance(row, dict)
                and isinstance(row.get("property_name"), str)
                and names_measure(row["property_name"], row.get("label"), None, wanted)}

    matches = matching(words)
    if not matches:
        # This binder is used only for operation=sum. Its redundant name is not a quantity distinction;
        # keep every other word and prefer any full match, including an ambiguous one, over this fallback.
        amount_words = [word for word in words if word not in {"sum", "total"}]
        if amount_words != words:
            matches = matching(amount_words)
    if len(matches) != 1:
        offered = sorted(matches)
        step = ("Restate the quantity as exactly one of these NG properties, in asked.quantity and quantity alike: "
                + ", ".join(offered) + ".") if offered else (
            "Use capabilities to find the property; then restate the quantity as its label in asked.quantity and "
            "quantity alike, or read it with read_properties set_aggregate sum.")
        raise Refusal("unknown_measure", "The requested quantity does not identify exactly one configuration property.",
                      detail={"quantity": quantity, "matches": offered}, next_step=step)
    return next(iter(matches))


def _bound_on_each(ng: NgClient, grains: set[tuple[str, str]], quantity: str) -> str:
    """The one property a quantity names on every platform and kind of the set; the platforms are added up by one
    read only when each keeps the quantity under the same key (the total then checks that the units agree)."""
    if len(grains) == 1:
        return bind_quantity(ng, grains, quantity)
    keys = {grain: bind_quantity(ng, {grain}, quantity) for grain in sorted(grains)}
    if len(set(keys.values())) == 1:
        return next(iter(keys.values()))
    said = "; ".join(f"{platform} {kind}: {key}" for (platform, kind), key in keys.items())
    raise Refusal("unsupported", f"The objects keep this quantity under a different property on each platform "
                                 f"({said}), so one sum cannot add them up.",
                  detail={"keys": [{"platform": platform, "kind": kind, "property": key}
                                   for (platform, kind), key in keys.items()]},
                  next_step="Sum each platform in a call of its own (its platform in the scope) and give each total.")


def _repair_filter_key(tctx: ToolCtx, ng: NgClient, task: AggregateTask, grains: set[tuple[str, str]],
                       selection_ref: str, refused: Refusal) -> dict[str, Any] | None:
    """A refused property spelling may name exactly one published property, without changing its predicate."""
    detail = refused.detail
    if (refused.code != "unknown_measure" or not isinstance(detail, dict)
            or detail.get("selection_ref") != selection_ref or len(grains) != 1):
        return None
    key = detail.get("key")
    conditions = task.conditions
    indices = [index for index, cond in enumerate(conditions)
               if cond.get("key") == key and cond.get("axis", "property") == "property"]
    if len(indices) != 1 or not isinstance(key, str):
        return None
    platform, kind = next(iter(grains))
    try:
        definitions = ng_metadata(tctx, ng, include_listed=False).view.properties(platform, kind)
    except (NgError, Refusal):
        return None
    # A real but absent property is not a spelling error. Ambiguous labels remain a clarification.
    if any(row.get("property_name") == key for row in definitions):
        return None
    words = [word for group in key_word_groups(key) for word in group]
    matches = {row["property_name"] for row in definitions if isinstance(row.get("property_name"), str)
               and names_measure(row["property_name"], row.get("label"), None, words)}
    if len(matches) != 1:
        return None
    conditions[indices[0]]["key"] = next(iter(matches))
    return {**task.to_json(), "conditions": conditions}


def count_scope_of(ctx: CallContext, store: RefStore, args: dict[str, Any]) -> dict[str, Any]:
    """Ground a count noun in its requested scope or the actual kind of its held members."""
    if isinstance(args.get("scope"), dict):
        return args["scope"]
    if not args.get("selection_ref"):
        return {}
    try:
        selected = store.get_selection(ctx, args["selection_ref"])
        kinds = {grain.kind for grain in selected.grains}
        if len(kinds) == 1:
            return {"kind": next(iter(kinds)), "platforms": sorted({grain.platform for grain in selected.grains})}
        # An empty, complete listing can still prove which population was read.
        if not selected.item_ids and selected.complete and selected.result_ref:
            source = store.get_result(ctx, selected.result_ref)
            if source.complete and source.tool == "list_objects":
                return source.subject.scope or {}
    except Refusal:
        pass
    return {}


class ScopeLabels(dict):
    """NG's labels of each kind by (platform, kind), the labels the grouping key carries on those kinds, and what a
    longer label is also said as on its platform (identity.short_label: 'Port' of a SAN switch's 'SAN Port')."""

    def __init__(self, kinds: Mapping[tuple[str, str], str] | None = None, group: tuple[str, ...] = (),
                 ends: Mapping[tuple[str, str], str] | None = None) -> None:
        super().__init__(kinds or {})
        self.group = group
        self.ends = dict(ends or {})


def known_kind_labels(tctx: ToolCtx, args: dict[str, Any], *,
                      count_scope: dict[str, Any] | None = None) -> ScopeLabels:
    """Only cached metadata for the requested platforms; matching never reads object data."""
    meta = metadata_in_cache(tctx)
    if meta is None:
        return ScopeLabels()
    scope = count_scope if count_scope is not None else args.get("scope") or {}
    platforms = [scope["platform"]] if scope.get("platform") else scope.get("platforms") or []
    key = (group_of(args) or {}).get("key")
    labels = {}
    ends: dict[tuple[str, str], str] = {}
    group: list[str] = []
    for platform in platforms:
        try:
            labels.update({(platform, row["kind"]): row["label"] for row in meta.kinds_of(platform)})
            ends.update({(platform, row["kind"]): short for row in meta.kinds_of(platform)
                         if (short := short_label(meta, platform, row["label"]))})
        except (_CachedOnly.NotCached, NgError, Refusal):
            continue
        if key in (None, *INVENTORY_KEYS) or not scope.get("kind"):
            continue
        try:
            group += [row["label"] for row in meta.view.properties(platform, scope["kind"])
                      if row.get("property_name") == key and isinstance(row.get("label"), str)]
        except (_CachedOnly.NotCached, NgError, Refusal):
            continue
    return ScopeLabels(labels, tuple(dict.fromkeys(group)), ends)


def _count_kind_matches(quantity: str, scope: dict[str, Any],
                        labels: Mapping[tuple[str, str], str]) -> bool:
    said = words_of(quantity)

    def same_phrase(text: str) -> bool:
        written = words_of(text)
        return len(said) == len(written) and all(same_word(a, b) for a, b in zip(said, written))

    # the kind's own key, in either number ('volumes' of kind volume)
    if said and same_phrase(str(scope.get("kind") or "")):
        return True
    platforms = [scope["platform"]] if scope.get("platform") else scope.get("platforms") or []
    if not platforms or not said:
        return False

    # Every named platform must resolve the full label, or what it is also said as there, to just this kind; any
    # other part of a label is no proof.
    ends = getattr(labels, "ends", {})
    return all({kind for (owner, kind), label in labels.items() if owner == platform
                and (same_phrase(kind) or same_phrase(label) or same_phrase(ends.get((owner, kind), "")))}
               == {scope.get("kind")} for platform in platforms)


def property_count(args: dict[str, Any]) -> bool:
    """The count explicitly filters configuration properties; another evidence axis is not equivalent."""
    conditions = args.get("conditions") or []
    return (args.get("operation") == "count" and bool(conditions)
            and all(cond.get("axis") in (None, "property") and bool(cond.get("key")) for cond in conditions))


def _literal_value_words(quantity: str, value: Any) -> list[set[int]]:
    """Word positions of whole raw literals; tokenization must not erase their signs or punctuation."""
    if not isinstance(value, (str, int, float, bool)):
        return []
    written, literal = quantity.lower(), str(value).lower()
    size = len(words_of(literal))
    if not literal or not size:
        return []

    def attached(char: str) -> bool:
        return char.isalnum() or char in "_.+-−'’"

    found = []
    start = written.find(literal)
    while start >= 0:
        end = start + len(literal)
        if ((start == 0 or not attached(written[start - 1]))
                and (end == len(written) or not attached(written[end]))):
            at = len(words_of(written[:start]))
            found.append(set(range(at, at + size)))
        start = written.find(literal, start + 1)
    return found


def value_in_quantity(quantity: str, value: Any) -> bool:
    """An equality value appears literally, without an attached sign, decimal part or word character."""
    return bool(_literal_value_words(quantity, value))


def _grouping_said(group: dict[str, Any] | None, labels: Mapping[tuple[str, str], str],
                   said: list[str]) -> frozenset[str]:
    """The words of a restatement that name the grouping key: its own words or a label NG gives it."""
    if group is None:
        return frozenset()
    named = [None, *getattr(labels, "group", ())]
    return frozenset(word for label in named for word in measure_covers(group["key"], label, None, said))


def _grouping_named(rest: list[str], after: int, grouping: frozenset[str], links: set[str]) -> set[int]:
    """Grouping words, and the key's words only in a phrase a grouping word opens after the counted noun."""
    joined = {at for at, word in enumerate(rest) if word in GROUPING_WORDS}
    opened = False
    for at, word in enumerate(rest[after:], after):
        if word in GROUPING_WORDS:
            opened = True
        elif opened and word in grouping:
            joined.add(at)
        elif word not in links:
            opened = False
    return joined


def _count_quantity_matches(quantity: str, args: dict[str, Any], scope: dict[str, Any],
                            labels: Mapping[tuple[str, str], str]) -> bool:
    if _count_kind_matches(quantity, scope, labels):
        return True
    group = group_of(args)
    if not property_count(args) and group is None:
        return False
    said = words_of(quantity)
    links = {"in", "with", "where", "whose", "is", "are", "the", "of", "for"}
    grouping = _grouping_said(group, labels, said)
    # Cover the whole noun and whole literal predicate phrases, never fragments of keys or values.
    for start in range(len(said)):
        for end in range(start + 1, len(said) + 1):
            if not _count_kind_matches(" ".join(said[start:end]), scope, labels):
                continue
            positions = {at: index for index, at in enumerate([*range(start), *range(end, len(said))])}
            rest = said[:start] + said[end:]
            joined = _grouping_named(rest, start, grouping, links) if group is not None else set()
            if group is not None and all(at in joined or word in links for at, word in enumerate(rest)):
                return True
            if not property_count(args):
                continue
            for cond in args.get("conditions") or []:
                if cond.get("op") != "eq" or not isinstance(cond.get("value"), (str, int, float, bool)):
                    continue
                def spans(phrase: list[str]) -> set[int]:
                    return {index for at in range(len(rest) - len(phrase) + 1)
                            if phrase and rest[at:at + len(phrase)] == phrase
                            for index in range(at, at + len(phrase))}

                # A literal in the kind's label cannot lend its spelling to the modifier.
                covered = {positions[at] for found in _literal_value_words(quantity, cond["value"])
                           if found <= positions.keys() for at in found}
                if not covered:
                    continue
                covered.update(spans([word for group in key_word_groups(cond["key"]) for word in group]))
                covered.update(spans(words_of(cond.get("unit"))))
                covered.update(joined)
                # One predicate must explain the whole modifier; free words from another cannot swap its value.
                if all(at in covered or word in links for at, word in enumerate(rest)):
                    return True
    return False


def _sum_quantity_matches(said: str | None, args: dict[str, Any],
                          labels: Mapping[tuple[str, str], str] | None) -> bool:
    """A sum restates its quantity whole; a grouped sum may also name its grouping, so its refusal says why."""
    asked, quantity = words_of(said), words_of(args.get("quantity"))
    if asked == quantity:
        return True
    group = group_of(args)
    if group is None or not quantity:
        return False
    links = {"the", "of", "for", "in"}
    grouping = _grouping_said(group, labels or {}, asked)
    for start in range(len(asked) - len(quantity) + 1):
        if asked[start:start + len(quantity)] == quantity:
            rest = asked[:start] + asked[start + len(quantity):]
            joined = _grouping_named(rest, start, grouping, links)
            if all(at in joined or word in links for at, word in enumerate(rest)):
                return True
    return False


def subject_refs(args: Mapping[str, Any]) -> set[str]:
    """The held refs an aggregate call is about: its selection, or the object its scope is read under."""
    scope = args.get("scope") if isinstance(args.get("scope"), dict) else {}
    return {ref for ref in (args.get("selection_ref"), scope.get("container_ref")) if isinstance(ref, str) and ref}


def _matches_request_constraints(asked: dict[str, Any], args: dict[str, Any],
                                 labels: Mapping[tuple[str, str], str] | None = None) -> bool:
    """Check every request constraint that does not need an NG kind label."""
    if asked.get("form") != ("count" if args.get("operation") == "count" else "total"):
        return False
    expected_evidence = "inventory" if args.get("operation") == "count" else "property"
    if (asked.get("evidence") not in (None, expected_evidence)
            and not (asked.get("evidence") == "property" and property_count(args))):
        return False
    if args.get("operation") == "sum" and not _sum_quantity_matches(asked.get("quantity"), args, labels):
        return False
    if not set(about_refs(asked)) <= subject_refs(args):
        return False
    state = asked.get("in_state")
    if state and not any(cond.get("op") == "eq" and words_of(str(cond.get("value"))) == words_of(state)
                         and value_in_quantity(state, cond.get("value"))
                         for cond in args.get("conditions") or []):
        return False
    return True


def matches_ask(asked: dict[str, Any], args: dict[str, Any], *,
                kind_labels: Mapping[tuple[str, str], str] | None = None,
                count_scope: dict[str, Any] | None = None) -> bool:
    """Match a planned operation to an independently restated request, not to its eventual data."""
    if not _matches_request_constraints(asked, args, kind_labels):
        return False
    # A full NG kind label may survive a tool-issued correction to its canonical key.
    return (args.get("operation") != "count" or not asked.get("quantity")
            or _count_quantity_matches(asked["quantity"], args,
                count_scope if count_scope is not None else args.get("scope", {}),
                kind_labels if kind_labels is not None else {}))


def matching_asks(asked: list[dict[str, Any]], args: dict[str, Any], *,
                  kind_labels: Mapping[tuple[str, str], str] | None = None,
                  count_scope: dict[str, Any] | None = None) -> list[int]:
    """Prefer an explicit state/identity obligation to the unqualified count in the same request."""
    matches = [(sum(bool(one.get(key)) for key in ("about", "quantity", "in_state")), index)
               for index, one in enumerate(asked) if matches_ask(one, args, kind_labels=kind_labels, count_scope=count_scope)]
    score = max((score for score, _ in matches), default=-1)
    return [index for found, index in matches if found == score]



def _whole_scope_selection(tctx: ToolCtx, store: RefStore, ref: str, scope: dict[str, Any]) -> bool:
    """Only a complete, unfiltered listing proves the held membership of this exact scope."""
    try:
        selected = store.get_selection(tctx.call, ref)
        source = store.get_result(tctx.call, selected.result_ref) if selected.result_ref else None
    except Refusal:
        return False
    recipe = selected.recipe
    if (not selected.complete or selected.filters or selected.narrowed or selected.related_to
            or selected.origin.operation != "tool" or selected.origin.derived_from
            or len(set(selected.item_ids)) != selected.total_count
            or len(selected.item_ids) != selected.total_count
            or recipe.tool != "list_objects" or recipe.window is not None or recipe.period_asked is not None
            or set(recipe.args) - {"scope", "count_only", "conditions", "paging"}
            or recipe.args.get("conditions") or not recipe.args.get("scope")
            or source is None or source.tool != "list_objects" or not source.complete
            or source.recipe != recipe or source.row_count != selected.total_count
            or source.narrowed or source.window is not None):
        return False
    for coverage in (selected.coverage, source.coverage):
        if coverage and (any(one.status != "covered" for one in coverage.platforms)
                         or any(coverage.items_dropped.to_json().values())):
            return False
    return (_same_scope(tctx, recipe.args["scope"], scope)
            and _same_scope(tctx, source.subject.scope or {}, scope))


def pin_asked_selection(tctx: ToolCtx, store: RefStore, args: dict[str, Any], *,
                        asked: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    """Resolve an equivalent scope spelling to the asked held selection; never re-list or widen that set."""
    declared = asked if asked is not None else args.get("asked") or []
    # a declaration about a ref the caller does not hold is refused before anything is read
    for ref in dict.fromkeys(ref for one in declared for ref in about_refs(one)):
        try:
            (store.get_selection if ref.startswith("s_") else store.get_object_ref)(tctx.call, ref)
        except Refusal as refused:
            raise Refusal(refused.code, f"asked.about: {refused.message}", detail={"about": ref},
                          next_step="Name in about only the o_/s_ refs held here, or [] for a whole kind.") from refused
    if not isinstance(args.get("scope"), dict) or args.get("selection_ref"):
        return args
    candidates: dict[str, dict[str, Any]] = {}
    for one in declared:
        about = about_refs(one)
        if len(about) != 1 or not about[0].startswith("s_"):
            continue
        ref = about[0]
        pinned = {key: value for key, value in args.items() if key != "scope"}
        pinned["selection_ref"] = ref
        scope = count_scope_of(tctx.call, store, pinned)
        if (matches_ask(one, pinned, count_scope=scope,
                        kind_labels=known_kind_labels(tctx, pinned, count_scope=scope))
                and _whole_scope_selection(tctx, store, ref, args["scope"])):
            candidates[ref] = pinned
    return next(iter(candidates.values())) if len(candidates) == 1 else args


def _count_scope_explanation(tctx: ToolCtx, store: RefStore, selected: Selection,
                             rows: list[dict[str, Any]]) -> dict[str, Any]:
    """Only the primary listing and its complete property-filter subsets may explain this count's kind."""
    actual = {(row.get("platform"), row.get("kind")) for row in rows}
    visited = set()
    for _ in range(8):
        if (selected.ref in visited or not selected.complete or not selected.result_ref
                or not len(set(selected.item_ids)) == len(selected.item_ids) == selected.total_count):
            return {}
        visited.add(selected.ref)
        try:
            source = store.get_result(tctx.call, selected.result_ref)
            if (not source.complete or source.recipe != selected.recipe
                    or source.row_count != selected.total_count):
                return {}
            if source.tool == "list_objects":
                scope = source.subject.scope or {}
                platforms = [scope["platform"]] if scope.get("platform") else scope.get("platforms") or []
                grains = {(platform, scope.get("kind")) for platform in platforms}
                also, note = source.summary.get("also_reads_as"), source.summary.get(SET_NOTE)
                if (grains and actual <= grains and isinstance(also, list) and also
                        and isinstance(note, str) and note):
                    return {"also_reads_as": deepcopy(also), SET_NOTE: note}
                return {}
            if source.tool != "narrow_selection" or not source.recipe.args.get("selection_ref"):
                return {}
            parent = store.get_selection(tctx.call, source.recipe.args["selection_ref"])
            if not set(selected.item_ids) <= set(parent.item_ids):
                return {}
            selected = parent
        except Refusal:
            return {}
    return {}


def count_members(tctx: ToolCtx, store: RefStore, ng: NgClient, selection_ref: str,
                  args: dict[str, Any]) -> ToolAnswer:
    """A fresh count of precisely the held members; completeness and filtering remain attached to that set."""
    selection = store.get_selection(tctx.call, selection_ref)
    ids = list(dict.fromkeys(selection.item_ids))
    _, seen = _read_access(tctx, ng, ids, what=selection_ref)
    rows = [{"item_id": ident, "name": seen[ident].get("label"), "platform": seen[ident].get("hw_type"),
             "kind": seen[ident].get("subsystem"), "parent": seen[ident].get("parent"),
             # the page NG's access read gave the member
             **page_field(ident)} for ident in ids]
    source = store.get_result(tctx.call, selection.result_ref) if selection.result_ref else None
    empty = (source.empty if source else None) if not ids else None
    if not ids and empty is None and selection.complete:
        empty = empty_meaning("list_objects")
    now = tctx.now_ms()
    ref = store.allocate_ref(tctx.call, "r")
    summary = {"count": len(ids), "presentation": "number", "complete": selection.complete,
               **rows_are("object", "members of the requested selection"),
               **_count_scope_explanation(tctx, store, selection, rows)}
    result = Result(ref=ref, tool="aggregate_objects",
                    recipe=Recipe(tool="aggregate_objects", args={key: value for key, value in args.items()
                                                                  if key != "asked"},
                                  catalog_version=tctx.catalog.catalog_version()),
                    subject=Subject(selection_ref=selection_ref), shape="rows", columns=list(IDENTITY_COLUMNS),
                    row_count=len(rows), summary=summary, complete=selection.complete, empty=empty,
                    coverage=selection.coverage, narrowed=selection.narrowed,
                    freshness=Freshness(read_at=now), created_at=now, data=pending_data(now))
    store.put_result(tctx.call, result, {"rows": rows})
    return ToolAnswer(tool="aggregate_objects", refs_out=RefsOut(result_ref=ref, selection_ref=selection_ref),
                      summary=summary, empty=empty, coverage=selection.coverage, narrowed=selection.narrowed,
                      notes=[selection.note] if selection.note else [])


def _typed_identity(cell: Any) -> tuple[Any, ...] | None:
    """What makes stored values one group: a number by value and unit, a flag by state, else the exact stored text."""
    if not isinstance(cell, dict):
        return None
    value, raw = cell.get("value"), cell.get("raw")
    if cell.get("type") == YES_NO_TYPE:
        flag = flag_of(value) if value is not None else flag_of(raw)
        return None if flag is None else ("flag", flag)
    if _number(value):
        return ("number", float(value), cell.get("unit"))
    held = value if value not in (None, "") else raw
    if held is None or (isinstance(held, str) and not held.strip()):
        return None
    return ("text", held) if isinstance(held, str) else ("structure", json.dumps(held, sort_keys=True, default=str))


def _natural(identity: tuple[Any, ...]) -> tuple[Any, ...]:
    """Numbers by value, text with its digit runs as numbers, so 1.9 comes before 1.10 and 9 before 10."""
    if identity[0] in ("number", "flag"):
        return (0, float(identity[1]), (), "")
    runs = tuple((0, int(run), "") if digits else (1, 0, run)
                 for digits, chars in groupby(identity[1].casefold(), str.isdigit) for run in ["".join(chars)])
    return (1, 0.0, runs, identity[1])


def _group_cell(identity: tuple[Any, ...] | None, cell: dict[str, Any] | None) -> Any:
    """A group as its table cell: stored text exactly as stored, any other value as its typed value says it."""
    if identity is None or cell is None:
        return {"text": NO_VALUE}
    return identity[1] if identity[0] == "text" else cell


def _member_grains(parent: Selection, ids: list[str], seen: Mapping[str, dict[str, Any]]) -> list[GrainCount]:
    classes = {(one.platform, one.kind): one.class_ for one in parent.grains}
    counted: dict[tuple[str, str], int] = {}
    for ident in ids:
        grain = _grain_of(seen, ident)
        if all(isinstance(one, str) and one for one in grain):
            counted[grain] = counted.get(grain, 0) + 1
    return [GrainCount(class_=classes.get(grain), platform=grain[0], kind=grain[1], count=count)
            for grain, count in counted.items()]


def _grain_of(seen: Mapping[str, dict[str, Any]], ident: str) -> tuple[Any, Any]:
    return seen[ident].get("hw_type"), seen[ident].get("subsystem")


def _members_ref(tctx: ToolCtx, store: RefStore, parent: Selection, ids: list[str],
                 seen: Mapping[str, dict[str, Any]], key: str, value: Any) -> str:
    """One group's members as a set of their own, narrowed from the set the call grouped."""
    ref = store.allocate_ref(tctx.call, "s")
    recipe = Recipe(tool="aggregate_objects", args={"selection_ref": parent.ref, "group_by": {"key": key},
                                                    "group": value},
                    catalog_version=tctx.catalog.catalog_version())
    kept = Filter(axis=None if key in INVENTORY_KEYS else "property", key=key, op="eq", value=value, source="tool")
    store.put_selection(tctx.call, Selection(
        ref=ref, recipe=recipe, item_ids=ids, grains=_member_grains(parent, ids, seen),
        order=Order(by=parent.order.by, direction=parent.order.direction, label=parent.order.label),
        filters=[*parent.filters, kept],
        complete=parent.complete, total_count=len(ids), coverage=parent.coverage,
        origin=SelectionOrigin(turn_seq=_turn_seq(tctx), phrase=_phrase(tctx), operation="narrow",
                               derived_from=[parent.ref]),
        created_at=tctx.now_ms()))
    return ref


def _inventory_value(tctx: ToolCtx, key: str, row: dict[str, Any]) -> dict[str, Any] | None:
    """A member's platform or kind key as NG keeps it, with NG's label where the cache holds one."""
    platform, kind = row.get("hw_type"), row.get("subsystem")
    value = platform if key == "platform" else kind
    if not isinstance(value, str) or not value:
        return None
    meta = metadata_in_cache(tctx)
    label = None
    try:
        if meta is not None and key == "platform":
            label = meta.platform_label(platform)
        elif meta is not None and isinstance(platform, str):
            label = next((one["label"] for one in meta.kinds_of(platform) if one.get("kind") == kind), None)
    except (_CachedOnly.NotCached, NgError, Refusal):
        label = None
    return {"value": value, "raw": value, "type": "text", "unit": None, "label": label or value}


def _kinds_recording(ng: NgClient, key: str, grains: Iterable[tuple[Any, Any]]) -> set[tuple[str, str]]:
    """The kinds whose NG definitions declare the key; a member of any other kind cannot hold a value of it."""
    named = [grain for grain in grains if all(isinstance(one, str) and one for one in grain)]
    return {grain for grain, rows in _definitions(ng, named).items()
            if any(row.get("property_name") == key for row in rows)}


def _kept_as(ng: NgClient, label: str, grains: Iterable[tuple[str, str]]) -> dict[tuple[str, str], list[dict[str, str]]]:
    """For kinds that do not declare the grouping key: the properties their NG definitions declare whose label begins
    with the first word of the key's label - the same fact under the kind's own key (IBM TS4500 drives keep
    'Firmware' where the other libraries keep 'Firmware Version'). NG's labels against NG's labels; at most three
    per kind, {} when none."""
    words = words_of(label)
    named = [grain for grain in grains if all(isinstance(one, str) and one for one in grain)]
    if not words or not named:
        return {}
    out: dict[tuple[str, str], list[dict[str, str]]] = {}
    for grain, rows in _definitions(ng, named).items():
        found = []
        for row in rows:
            key = row.get("property_name")
            own = words_of(str(row.get("label") or key or ""))
            if isinstance(key, str) and key and own and same_word(own[0], words[0]):
                found.append({"key": key, "label": str(row.get("label") or key)})
        if found:
            out[grain] = found[:3]
    return out


def group_members(tctx: ToolCtx, store: RefStore, ng: NgClient, selection_ref: str, args: dict[str, Any],
                  group: dict[str, Any]) -> ToolAnswer:
    """The held members per typed value of one key, read for the whole set; members without a value make one group."""
    ctx = tctx.call
    selection = store.get_selection(ctx, selection_ref)
    ids = list(dict.fromkeys(selection.item_ids))
    _, seen = _read_access(tctx, ng, ids, what=selection_ref)
    by_inventory = group["key"] in INVENTORY_KEYS
    key, label, rows = group["key"], group["key"].capitalize(), {}
    if not by_inventory:
        read = read_property_values(tctx, store, ng, {"subject": {"selection_ref": selection_ref},
                                                      "properties": [key]}, exact_selection=True)
        held = store.read_result_data(ctx, read.refs_out.result_ref)
        rows = {row["item_id"]: row for row in held.get("rows", []) if isinstance(row, dict)}
        # NG answers a key asked by its label under its own name
        key = next(iter(read.summary.get("properties") or []), key)
        label = next((str(one["label"]) for one in read.summary.get("property_refs") or []
                      if isinstance(one, dict) and one.get("key") == key and one.get("label")), None) or next(
            (str(cell["label"]) for row in rows.values()
             if isinstance(cell := (row.get("properties") or {}).get(key), dict) and cell.get("label")), key)
    members: dict[tuple[Any, ...], list[str]] = {}
    shown: dict[tuple[Any, ...], dict[str, Any]] = {}
    without: list[str] = []
    for ident in ids:
        cell = (_inventory_value(tctx, key, seen[ident]) if by_inventory
                else (rows.get(ident, {}).get("properties") or {}).get(key))
        identity = _typed_identity(cell)
        if identity is None:
            without.append(ident)
            continue
        members.setdefault(identity, []).append(ident)
        shown.setdefault(identity, cell)
    ordered = sorted(members, key=lambda identity: (-len(members[identity]), _natural(identity)))
    listed, rest = ordered[:group["limit"]], ordered[group["limit"]:]
    table: list[dict[str, Any]] = []
    for identity in [*listed, *([None] if without else [])]:
        held_ids = members[identity] if identity is not None else without
        cell = shown.get(identity) if identity is not None else None
        value = identity[1] if identity is not None and identity[0] == "text" else (cell or {}).get("value")
        row: dict[str, Any] = {"group": _group_cell(identity, cell), "count": len(held_ids),
                               "no_value": identity is None,
                               "members": _members_ref(tctx, store, selection, held_ids, seen, key, value)}
        if by_inventory and cell is not None:
            # a platform or kind is a key beside NG's label of it, as every table shows one
            row["group_label"] = cell["label"]
        table.append(row)
    without_by_kind: dict[tuple[Any, Any], int] = {}
    for ident in without:
        without_by_kind[_grain_of(seen, ident)] = without_by_kind.get(_grain_of(seen, ident), 0) + 1
    recording = set(without_by_kind) if by_inventory else _kinds_recording(ng, key, without_by_kind)
    # a kind that does not declare the key may keep the same fact under its own key: named, never "not recorded"
    kept_as = {} if by_inventory else _kept_as(ng, label, [grain for grain in without_by_kind
                                                           if grain not in recording])
    summary: dict[str, Any] = {
        "count": len(ids), "complete": selection.complete,
        **rows_are("group", f"groups of the members of {selection_ref} by {label}, each with its members' set"),
        "group_by": {"key": key, "label": label, "groups": len(members), "listed": len(listed),
                     "no_value": len(without),
                     "no_value_by_kind": [{"platform": platform, "kind": kind, "count": count,
                                           "records_key": (platform, kind) in recording,
                                           **({"kept_as": kept_as[(platform, kind)]}
                                              if (platform, kind) in kept_as else {})}
                                          for (platform, kind), count in without_by_kind.items()],
                     "not_returned": sum(1 for one in without if not by_inventory and one not in rows
                                         and _grain_of(seen, one) in recording),
                     "not_listed": {"groups": len(rest), "members": sum(len(members[one]) for one in rest)},
                     "order": "most members first"}}
    now = tctx.now_ms()
    ref = store.allocate_ref(ctx, "r")
    result = Result(ref=ref, tool="aggregate_objects",
                    recipe=Recipe(tool="aggregate_objects", args={name: value for name, value in args.items()
                                                                  if name != "asked"},
                                  catalog_version=tctx.catalog.catalog_version()),
                    subject=Subject(selection_ref=selection_ref), shape="rows",
                    columns=[Column(key="group", label=label, kind="text"),
                             Column(key="count", label="Count", kind="number")],
                    row_count=len(table), summary=summary, complete=selection.complete,
                    coverage=selection.coverage, narrowed=selection.narrowed,
                    freshness=Freshness(read_at=now), created_at=now, data=pending_data(now))
    store.put_result(ctx, result, {"rows": table})
    page = [{"group": None if row["no_value"] else row.get("group_label") or (
                 row["group"] if isinstance(row["group"], str) else row["group"].get("value")),
             "count": row["count"], "members": row["members"], **({"no_value": True} if row["no_value"] else {})}
            for row in table]
    notes = [selection.note] if selection.note else []
    for (platform, kind), alike in kept_as.items():
        keys = " or ".join(f"{one['label']} ({one['key']})" for one in alike)
        notes.append(f"The {platform} {kind} members do not declare {label} ({key}) but keep {keys}: group them by that "
                     f"key in a call of their own (group_by over a scope of platform {platform}, kind {kind}) and give "
                     f"both groupings; never say they have no {label}.")
    answer = ToolAnswer(tool="aggregate_objects", refs_out=RefsOut(result_ref=ref, selection_ref=selection_ref),
                        summary=summary, coverage=selection.coverage, narrowed=selection.narrowed, notes=notes)
    return paged(answer, page, complete=selection.complete)


@tool("aggregate_objects")
@reads_ng
def aggregate_objects(tctx: ToolCtx, store: RefStore, ng: NgClient, args: dict[str, Any]) -> ToolAnswer:
    args = pin_asked_selection(tctx, store, args)
    task = AggregateTask.of(args)
    if language_code(args["language"]) is None:
        raise Refusal("malformed_request", "Name the language of the question with a language code.")
    if task.group_by is not None and task.operation != "count":
        # the refusal keeps the declared grouped task, so a bare total cannot stand in for the groups
        raise Refusal("unsupported", "Objects can be counted per value, but a total per value is not offered.",
                      next_step="Count with group_by for the objects per value, or sum without group_by for one total.")
    # Defer only the scope's count label; invalid form, subject and filters fail before any NG read.
    precheck = _matches_request_constraints if task.operation == "count" else matches_ask
    if args.get("asked") and not any(precheck(one, args) for one in args["asked"]):
        raise Refusal("malformed_request", "The aggregate does not match the restated request.")
    if "scope" in task.subject:
        checked = check_scope(tctx, store, ng, task.subject["scope"])
        grains = {(platform, checked.kind) for platform in checked.covered}
    else:
        selected = store.get_selection(tctx.call, task.subject["selection_ref"])
        # Authorize held membership before consulting or disclosing its metadata.
        _read_access(tctx, ng, selected.item_ids, what=selected.ref)
        grains = {(grain.platform, grain.kind) for grain in selected.grains}
    scope = count_scope_of(tctx.call, store, args)
    labels = known_kind_labels(tctx, args, count_scope=scope)
    if args.get("asked") and not any(matches_ask(one, args, kind_labels=labels, count_scope=scope)
                                     for one in args["asked"]):
        raise Refusal("malformed_request", "The aggregate does not match the restated request.")
    # a scope over several platforms is bound on the platforms of the objects it lists (a container decides them)
    late = task.operation == "sum" and "scope" in task.subject and len(grains) > 1
    key = bind_quantity(ng, grains, task.quantity or "") if task.operation == "sum" and not late else None
    try:
        if "scope" in task.subject:
            inventory = list_objects(tctx, store, ng, {**task.subject, "count_only": False})
            selection_ref = inventory.refs_out.selection_ref
        else:
            selection_ref = task.subject["selection_ref"]
        if not selection_ref:
            raise Refusal("unsupported", "This request did not produce an object selection.")
        if late:
            listed = store.get_selection(tctx.call, selection_ref)
            key = _bound_on_each(ng, {(one.platform, one.kind) for one in listed.grains if one.count} or grains,
                                 task.quantity or "")
        if task.conditions:
            try:
                filtered = narrow_selection(tctx, store, ng, {"selection_ref": selection_ref,
                                                             "conditions": task.conditions})
            except Refusal as refused:
                corrected = _repair_filter_key(tctx, ng, task, grains, selection_ref, refused)
                if corrected is not None:
                    refused.detail = {**refused.detail,
                        "aggregate_filter": {"task": task.to_json(), "corrected": corrected},
                        RETRY_WITH: {**args, "conditions": corrected["conditions"]}}
                raise
            selection_ref = filtered.refs_out.selection_ref
        selection = store.get_selection(tctx.call, selection_ref)
        if not selection.item_ids or (task.operation == "count" and task.group_by is None):
            answer = count_members(tctx, store, ng, selection_ref, args)
        elif task.group_by is not None:
            answer = group_members(tctx, store, ng, selection_ref, args, task.group_by)
        else:
            _read_access(tctx, ng, selection.item_ids, what=selection_ref)
            answer = read_property_values(tctx, store, ng, {"subject": {"selection_ref": selection_ref},
                                          "properties": [key], "set_aggregate": "sum"}, exact_selection=True)
            answer.tool = "aggregate_objects"
            answer.refs_out.selection_ref = selection_ref
        result = store.get_result(tctx.call, answer.refs_out.result_ref)
        task_summary = {"task": task.to_json(), "selection_ref": selection_ref, "property": key,
                        "task_complete": bool(selection.complete and (task.operation == "count"
                                               or answer.summary.get("set", {}).get("complete", False)))}
        result.summary.update(task_summary)
        store.put_result(tctx.call, result, store.read_result_data(tctx.call, result.ref))
        answer.summary.update(task_summary)
        return answer
    except (Refusal, NgError) as exc:
        refused = exc.refusal() if isinstance(exc, NgError) else exc
        if key is not None:
            detail = dict(refused.detail) if isinstance(refused.detail, dict) else {"detail": refused.detail}
            refused.detail = {**detail, "aggregate_quantity": {"task": task.to_json(), "property": key}}
        if refused is exc:
            raise
        raise refused from exc


def _number(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) or isinstance(value, float) and math.isfinite(value)


def executed_task(result: Result) -> dict[str, Any] | None:
    """A stored aggregate task is executed only when it actually returned a number, including zero."""
    task = result.summary.get("task")
    if not isinstance(task, dict):
        return None
    value = (result.summary.get("count") if task.get("operation") == "count"
             else (result.summary.get("set") or {}).get("value"))
    return task if _number(value) and (task.get("operation") != "count" or value >= 0) else None


def _same_scope(tctx: ToolCtx, left: dict[str, Any], right: dict[str, Any]) -> bool:
    def normalized(scope: dict[str, Any]) -> dict[str, Any]:
        kept = {key: value for key, value in scope.items() if value not in (None, "", [], {})}
        platforms = kept.pop("platforms", [])
        platform = kept.pop("platform", None)
        if platform:
            platforms = [platform]
        if platforms:
            kept["platforms"] = sorted(set(platforms))
            meta = metadata_in_cache(tctx)
            classes = {meta.class_of(one) for one in platforms} if meta else set()
            if len(classes) == 1 and None not in classes:
                kept.setdefault("class", next(iter(classes)))
        return kept
    return normalized(left) == normalized(right)


def _same_population(tctx: ToolCtx, store: RefStore, subject: dict[str, Any], conditions: list[Any],
                     task: dict[str, Any], seen: frozenset[str] = frozenset()) -> bool:
    """Follow only recorded listings and condition filters; other derivations need their own proof."""
    if (subject.get("selection_ref") == task.get("selection_ref") and task.get("selection_ref")
            and conditions == task.get("conditions", [])):
        return True
    if subject.get("scope") is not None:
        return (bool(task.get("scope")) and conditions == task.get("conditions", [])
                and _same_scope(tctx, subject["scope"], task["scope"]))
    ref = subject.get("selection_ref")
    if not ref or ref in seen or len(seen) >= 8:
        return False
    try:
        selected = store.get_selection(tctx.call, ref)
    except Refusal:
        return False
    recipe, seen = selected.recipe, seen | {ref}
    args = recipe.args
    if (recipe.tool == "list_objects" and not args.get("conditions")
            and set(args) <= {"scope", "conditions", "count_only", "paging"}):
        return _same_population(tctx, store, {"scope": args["scope"]}, conditions, task, seen)
    if recipe.tool == "narrow_selection" and set(args) <= {"selection_ref", "conditions", "paging"}:
        return _same_population(tctx, store, {"selection_ref": args["selection_ref"]},
                                list(args.get("conditions") or []) + conditions, task, seen)
    return False


def quantity_left_open(task: Mapping[str, Any]) -> bool:
    """The tool found no property at all for the declared words, so one property read over the same population
    answers the sum; an ambiguous quantity stays closed until the model restates it as one of the offers."""
    return bool(task.get("quantity_open")) and not task.get("quantity_offers")


def known_property(store: RefStore, ctx: Any, task: Mapping[str, Any], quantity: str | None) -> bool:
    """The restated words name a property NG holds for the task's grain: the key or the label of a held p_ ref."""
    words = words_of(quantity)
    if not words:
        return False
    scope = task.get("scope") or {}
    for one in store.list_measure_refs(ctx):
        if one.measure_kind != "property" or not one.key:
            continue
        if scope.get("platform") and one.grain.platform != scope["platform"]:
            continue
        if scope.get("kind") and one.grain.kind != scope["kind"]:
            continue
        if one.key == quantity or words_of(one.key) == words or words_of(one.label) == words:
            return True
    return False


def restates_open_quantity(held: Mapping[str, Any], previous: Mapping[str, Any], plan: Mapping[str, Any], *,
                           known: Callable[[str | None], bool]) -> bool:
    """A sum whose quantity the tool could not bind may restate that quantity, and nothing else: as one of the
    properties the tool offered, or, when it offered none, as a property NG holds for the grain."""
    if not held.get("quantity_open"):
        return False
    if {k: v for k, v in previous.items() if k != "quantity"} != {k: v for k, v in plan.items() if k != "quantity"}:
        return False
    offers = held.get("quantity_offers") or []
    return plan.get("quantity") in offers if offers else known(plan.get("quantity"))


def result_answers_task(tctx: ToolCtx, store: RefStore, result: Result, task: dict[str, Any], *, kind: str) -> bool:
    """Recognize equivalent configuration readers without letting a failed task lose its constraints."""
    if kind not in (("count", "none_passed") if task["operation"] == "count" else ("value",)):
        return False
    if kind == "none_passed" and (not result.complete or
            result.summary.get("kept" if result.recipe.tool == "narrow_selection" else "count") != 0):
        return False
    if result.summary.get("task"):
        return executed_task(result) == AggregateTask.of(task).to_json()
    if group_of(task) is not None:
        return False  # only the executed grouping holds its groups
    args, tool = result.recipe.args, result.recipe.tool
    if task["operation"] == "count":
        count = result.summary.get("kept" if tool == "narrow_selection" else "count")
        if not _number(count) or count < 0:
            return False
        # NG literal filters do not share narrow_selection's property and state-alias semantics.
        if (tool == "list_objects" and not args.get("conditions")
                and set(args) <= {"scope", "conditions", "count_only", "paging"}):
            return _same_population(tctx, store, {"scope": args["scope"]}, [], task)
        if tool == "narrow_selection" and set(args) <= {"selection_ref", "conditions", "paging"}:
            return _same_population(tctx, store, {"selection_ref": args["selection_ref"]},
                                    list(args.get("conditions") or []), task)
        return False
    total = result.summary.get("set") or {}
    if tool not in ("read_properties", "read_metrics") or total.get("mode") != "sum" or not _number(total.get("value")):
        return False
    if tool == "read_metrics":
        # a quantity NG keeps as a metric, not a property: only the latest sample per object sums a configuration
        key = (result.summary.get("measure") or {}).get("key")
        # the metric's own key is the quantity the task names, or the tool found no property for its words
        if (not key or not (quantity_left_open(task) or task.get("quantity") == key)
                or result.summary.get("values") not in ("last", None)):
            return False
    else:
        key = total.get("property")
        if not key:
            return False
        if task.get("quantity_key"):
            if task["quantity_key"] != key:
                return False
        elif not quantity_left_open(task):
            return False
    subject = args.get("subject") or {}
    if set(subject) not in ({"scope"}, {"selection_ref"}):
        return False
    if task.get("selection_ref") and not result.summary.get("exact_selection"):
        return False
    return _same_population(tctx, store, subject, [], task)
