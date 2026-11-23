"""Bind a restated request to the kind of evidence its answer actually used.

A table shape, an object name or a shared word in a metric label does not change
its provenance. The model declares the requested family; stored tool results
supply the actual family. Without the optional declaration only one thing is read
from the results: events said from NG's alert rules alone, which found nothing.
"""

from __future__ import annotations

import json
import re
from dataclasses import replace
from typing import Any, Callable

from ..core.errors import Refusal
from ..core.ids import is_ref, refs_in
from ..core.period import OTHER_TIME_WORDS, STATISTIC_WORDS, periods_said
from ..core.refs import MeasureRef, Result
from ..core.words import measure_covers, names_measure, same_word, words_of
from .base import ComposeEnv, Part, checked_read, own_selection, selection_of
from .concept_check import (DIRECTION_WORDS, HEADLINE_ROLES, _bound_here, _concept_lacks, _of_direction, _shown_roles,
                            _usable, concepts_unshown, sentence_mentions)
from .tables import rows_of, value_at


EVIDENCE_TYPES = ("inventory", "metric", "property", "health", "rule_events", "rule_config", "logs",
                  "device_events", "config_changes", "events")
#: What a request for events, alerts or errors that does not say whose may be answered from.
_ANY_EVENTS = frozenset({"rule_events", "device_events", "logs"})

# These are evidence-producing tools, not vocabulary inferred from a question or a label.
_TOOL_EVIDENCE = {
    **dict.fromkeys(("list_objects", "search_objects", "find_by_address", "narrow_selection",
                     "combine_selections", "relations", "custom_groups", "tags", "reports", "devices"), "inventory"),
    **dict.fromkeys(("read_metrics", "read_series", "distribution", "capacity_forecast"), "metric"),
    "read_properties": "property",
    "health": "health",
    "alert_rules": "rule_config",
    "alert_events": "rule_events",
    "alerts_active": "rule_events",
    "logs": "logs",
    "platform_events": "device_events",
    "configuration_changes": "config_changes",
}
_LABELS = {
    "inventory": "object inventory",
    "metric": "metric samples",
    "property": "configuration properties",
    "health": "NG health status",
    "rule_events": "NG alert-rule events",
    "rule_config": "NG alert-rule configuration",
    "logs": "OS-agent log lines",
    "device_events": "device-reported events",
    "config_changes": "recorded configuration changes",
    "events": "events",
}
_READS = {
    "inventory": "list_objects or aggregate_objects operation count over the requested inventory",
    "metric": "the matching metric reader",
    "property": "read_properties or aggregate_objects operation sum",
    "health": "health",
    "rule_events": "alert_events or alerts_active, according to the requested time",
    "rule_config": "alert_rules for the requested configuration",
    "logs": "logs for the requested subject, period and severity",
    "device_events": "platform_events for the requested subject, period and severity",
    "config_changes": "configuration_changes for the requested set and period",
    "events": ("alert_events or alerts_active (NG's rules), platform_events (the device's own) or logs (OS agents) "
               "for the requested subject and period"),
}


#: A device's or product's own events and alerts: what an answer about events may stand on beside NG's rules.
_OWN_EVENTS = frozenset({"device_events", "logs"})
#: An ask declared about NG's rules themselves is answered by them alone.
_RULES_ASKED = frozenset({"rule_events", "rule_config"})
RULES_ALONE_TOLD = ("{reads} {hold} only NG's alert rules, which found nothing here, and that is not the absence of "
                    "the events and alerts a device or product reports itself: read platform_events with {calls} "
                    "and draft over that read beside these drafts (if it names kinds whose objects are the events, "
                    "read again with record_kind; if it refuses otherwise, draft unavailable with its reason)")
RULES_ALONE_SAID = "The events and alerts the devices report themselves are not shown in this answer."


def _accepted(wanted: str) -> frozenset[str]:
    """The families that give the declared evidence."""
    return _ANY_EVENTS if wanted == "events" else frozenset({wanted})


def complete_selection_table(env: ComposeEnv, result: Result, data: Any, part: Part,
                             about: list[str]) -> bool:
    """The primary table's complete rows are exactly the held population asked about.

    Matching names, ancestor selections and auxiliary reads cannot establish this.
    Stored rows may be paginated by the UI, but every member must have been read.
    """
    if (part.claim["kind"] != "count" or part.block != "table" or not result.complete
            or not result.subject.selection_ref):
        return False
    try:
        selection = env.store.get_selection(env.ctx, result.subject.selection_ref)
        wanted = [env.store.get_selection(env.ctx, ref) for ref in about if is_ref(ref, "s")]
    except Refusal:
        return False
    if (len(wanted) != len(about) or not selection.complete or selection.result_ref != result.ref
            or any(not one.complete or set(one.item_ids) != set(selection.item_ids) for one in wanted)):
        return False
    rows = rows_of(data)
    ids = [one.get("item_id") for one in rows]
    return (bool(ids) and len(ids) == len(set(ids)) == selection.total_count == result.row_count
            and set(ids) == set(selection.item_ids))


def _narrowed_properties(env: ComposeEnv, result: Result, data: Any, part: Part,
                         item: dict[str, Any]) -> bool:
    """A narrowing reads its property conditions anew and records their values beside passing members."""
    about = item.get("about") or []
    if not complete_selection_table(env, result, data, part, [result.subject.selection_ref]):
        return False
    # A filter answers about its original population as well as the selected members.
    # Do not replace the original asked subject merely to make the answer pass.
    allowed = {result.subject.selection_ref, result.recipe.args.get("selection_ref")}
    if any(ref not in allowed for ref in about):
        return False
    try:
        if any(not env.store.get_selection(env.ctx, ref).complete for ref in about):
            return False
    except Refusal:
        return False
    # Use the tool's own mapping when a property shares an identity column's key.
    from ..tools.sets import _property_column
    shown = {one.get("key") for one in (part.config or {}).get("columns", []) if one.get("show") != "export"}
    recorded = {one.key: one for one in result.columns}
    words = words_of(item.get("quantity"))
    matched = False
    for condition in result.recipe.args.get("conditions") or []:
        if condition.get("axis") not in (None, "property") or not condition.get("key"):
            continue
        key = condition["key"]
        column = _property_column(key)
        if column not in shown or column not in recorded:
            return False
        if not all(value_at(row, column) not in (None, "") for row in rows_of(data)):
            return False
        # 'which workers in SIMPLE recovery' names a condition, not a scalar quantity.
        # Its property words must come from this recorded column, never a claim's label.
        matched |= not words or bool(measure_covers(key, recorded[column].label, None, words))
    return matched


def _inventory_property_predicate(env: ComposeEnv, result: Result, item: dict[str, Any]) -> bool:
    """Recognize a literal equality predicate, with subject words grounded in this read.

    This is a source check, not a parser for arbitrary predicates. Unknown words,
    negations, other values and comparison requests remain a gap rather than
    being accepted because they share one word with a property key.
    """
    from ..tools.aggregate import value_in_quantity

    words = set(words_of(item.get("quantity")))
    scope = result.subject.scope or result.recipe.args.get("scope") or {}
    platform, kind = scope.get("platform"), scope.get("kind")
    class_ = scope.get("class") or (env.names.class_of(platform) if platform else None)
    subject = set()
    for key, label in ((platform, env.names.platform_label(platform)),
                       (kind, env.names.kind_label(platform, kind)),
                       (class_, env.names.class_label(class_))):
        subject.update(measure_covers(key, label, None, words))
    quantity = words - subject - {"in", "with", "where", "whose", "is", "are", "the", "of", "for"}
    if not quantity:
        return False
    for condition in result.recipe.args.get("conditions") or []:
        if (condition.get("axis") not in (None, "property") or not condition.get("key")
                or condition.get("op") != "eq" or "value" not in condition
                or not isinstance(condition["value"], (str, int, float, bool))):
            continue
        key_words = measure_covers(condition["key"], None, None, quantity)
        value_words = set(words_of(str(condition["value"])))
        unit_words = set(words_of(condition.get("unit")))
        if (key_words and value_words and value_words <= quantity
                and value_in_quantity(item.get("quantity") or "", condition["value"])
                and quantity <= key_words | value_words | unit_words):
            return True
    return False


#: Words that start what a quantity says of the order, never a measure ("sorted by write latency").
_ORDER_LEADS = frozenset({"sorted", "sort", "ordered", "order", "ranked", "rank"})
#: Words of a quantity that name no measure: links, the statistic and the period.
_NOT_MEASURE = (frozenset({"of", "the", "a", "an", "for", "value", "values", "over", "during", "within", "last", "past",
                           "previous", "this"}) | OTHER_TIME_WORDS | frozenset(STATISTIC_WORDS))


#: Words that join a window to what it is of ("in the last 7 days"), and the words such a window starts with.
_WINDOW_JOINS = frozenset({"in", "from", "during", "over", "within", "for"})
_WINDOW_STARTS = frozenset({"last", "past", "previous", "this"}) | OTHER_TIME_WORDS
#: Words that join a measure to what it was read of ("of volumes", "per volume"), and words beside that subject.
_SUBJECT_JOINS = frozenset({"of", "for", "per"})
_SUBJECT_ARTICLES = frozenset({"the", "a", "an", "all", "each", "every"})


def _window_joins_cut(words: list[str]) -> list[str]:
    starts = [next((one for one in words[at + 1:] if one != "the"), None) for at in range(len(words))]
    return [one for one, start in zip(words, starts) if not (one in _WINDOW_JOINS and start in _WINDOW_STARTS)]


def _says_kind(words: list[str], kind: tuple[str, ...]) -> bool:
    """The words are the kind's whole name; only its last word may be said in the plural ('host groups')."""
    last = words[-1] if len(words) == len(kind) else ""
    return words[:-1] == list(kind[:-1]) and (last in (kind[-1] + "s", kind[-1] + "es") or same_word(last, kind[-1]))


def _subject_cut(words: list[str], kinds: frozenset[tuple[str, ...]]) -> list[str]:
    """The words without a trailing 'of/for/per <the kind read>': what was read, never a measure."""
    for at, word in enumerate(words):
        if word not in _SUBJECT_JOINS:
            continue
        start = next((one for one in range(at + 1, len(words)) if words[one] not in _SUBJECT_ARTICLES), len(words))
        for kind in kinds:
            end = start + len(kind)
            if _says_kind(words[start:end], kind) and all(one in _NOT_MEASURE or one.isdigit() for one in words[end:]):
                return words[:at] + words[end:]
    return words


#: Two directions written as one ('read/write latency'): each is a measure of its own.
_DIRECTION_PAIR = re.compile(rf"\b({'|'.join(DIRECTION_WORDS)})\s*/\s*({'|'.join(DIRECTION_WORDS)})\b")


#: Words a lead may start with before the kind it names ('all storage volumes of X with ...').
_LEAD_OPENERS = frozenset({"the", "all", "storage"})


def _lead_is_the_rows(words: list[str], kinds: frozenset[tuple[str, ...]], other_kind: Callable[[list[str]], bool]
                      ) -> bool:
    """The lead is the kind read, alone or 'of/from <names>' that name no other kind ('volumes of X and Y')."""
    at = next((one for one in range(len(words)) if words[one] not in _LEAD_OPENERS), len(words))
    for kind in kinds:
        rest = words[at + len(kind):]
        if _says_kind(words[at:at + len(kind)], kind) and (
                not rest or (rest[0] in ("of", "from") and len(rest) > 1 and not other_kind(rest[1:]))):
            return True
    return False


def _listed_measures(quantity: str, kinds: frozenset[tuple[str, ...]] = frozenset(),
                     other_kind: Callable[[list[str]], bool] = lambda words: True) -> list[list[str]]:
    """The measures a quantity lists, each as its words, split at commas and 'and'; a direction alone takes the
    measure beside it ('read and write latency', 'IOPS read and write'); none when one still names no measure.
    A lead that is the kind read ('volumes of X and Y with ...') names what was listed, not a measure."""
    text = quantity.casefold()
    lead, said_with, rest = text.partition(" with ")
    if said_with and _lead_is_the_rows(words_of(lead), kinds, other_kind):
        text = rest
    listed = []
    for piece in re.split(r"[,;&]|\band\b", _DIRECTION_PAIR.sub(r"\1 and \2", text)):
        words = words_of(piece)
        cut = next((at for at in range(len(words) - 1) if words[at] in _ORDER_LEADS and words[at + 1] == "by"), None)
        words = _subject_cut(_window_joins_cut(words[:cut]), kinds)
        words = [one for one in words if one not in _NOT_MEASURE and not one.isdigit()]
        if words:
            listed.append(words)
    for at in range(len(listed) - 2, -1, -1):
        if all(one in DIRECTION_WORDS for one in listed[at]):
            listed[at] = listed[at] + [one for one in listed[at + 1] if one not in DIRECTION_WORDS]
    if len(listed) > 1 and all(one in DIRECTION_WORDS for one in listed[-1]):
        listed[-1] = listed[-1] + [one for one in listed[-2] if one not in DIRECTION_WORDS]
    return [] if any(all(one in DIRECTION_WORDS for one in words) for words in listed) else listed


#: Minutes a rolling period spans: a counted one ("last 7 days") is the same window as the span it adds up to.
_ROLLING_MINUTES = {"lastMinute": 1, "lastHour": 60, "lastDay": 1440, "lastWeek": 10080, "lastMonth": 43200}


def _read_as_said(result: Result, quantity: str) -> bool:
    """The one statistic and the one window a quantity says, when it says them, are the ones the read took."""
    said = periods_said(quantity)
    if said.statistics and set(said.statistics) != {result.values_mode}:
        return False
    spans = ({_ROLLING_MINUTES.get(one) for one in said.rolling}
             | {_ROLLING_MINUTES.get(unit, 0) * count for unit, count in said.counted})
    windows = len(spans) + len(set(said.calendar))
    if windows > 1 or (windows and (said.latest or said.days or said.steps or said.open_end)):
        return False
    period = result.recipe.args.get("period") if isinstance(result.recipe.args, dict) else None
    period = period if isinstance(period, dict) else {}
    if spans:
        minutes = _ROLLING_MINUTES.get(period.get("rolling")) if period.get("kind") == "rolling" else None
        return minutes is not None and minutes * (period.get("count") or 1) in spans
    if said.calendar:
        return period.get("kind") == "calendar" and period.get("calendar") in said.calendar
    return not (said.latest or said.other_time_words or said.steps or said.days or said.open_end)


def _read_kinds(env: ComposeEnv, result: Result, data: Any) -> frozenset[tuple[str, ...]]:
    """The kinds a read's rows and its set are of, each as its whole key and its whole label, in words."""
    grains = {(str(row.get("platform") or row.get("hw_type") or ""), str(row.get("kind") or row.get("subsystem") or ""))
              for row in rows_of(data)}
    selection = selection_of(env, result)
    grains |= {(one.platform, one.kind) for one in selection.grains} if selection is not None else set()
    return frozenset(name for platform, kind in grains
                     for name in (tuple(words_of(kind)), tuple(words_of(env.names.kind_label(platform, kind)))) if name)


def _names_a_kind(env: ComposeEnv, words: list[str]) -> bool:
    """A word or two of the words is a kind's key or label to the catalogue or to XorMon, singular or plural."""
    labels = {" ".join(words_of(name)) for (_platform, kind), label in (getattr(env.names, "kinds", None) or {}).items()
              for name in (kind, label)}
    for at in range(len(words)):
        for said in (" ".join(words[at:at + 2]), words[at]):
            for one in {said, said[:-1] if said.endswith("s") else said, said[:-2] if said.endswith("es") else said}:
                if one and (one in labels or env.catalog.kinds_by_word(one)):
                    return True
    return False


def _bound_to(catalog: Any, measure: MeasureRef, source: dict[str, Any], words: list[str]) -> bool:
    """The catalogue binds the column's key on its platform and kind to the concept the words name ('read IOPS'),
    in the one direction they say, else as the total."""
    named = getattr(catalog, "concepts_named", None)
    bound = getattr(catalog, "bindings_of", None)
    directions = {DIRECTION_WORDS[one] for one in words if one in DIRECTION_WORDS}
    rest = [one for one in words if one not in DIRECTION_WORDS]
    if named is None or bound is None or len(directions) > 1:
        return False
    concepts = set(named(" ".join(words))) | (set(named(" ".join(rest))) if rest else set())
    role = next(iter(directions), "total")
    return bool(concepts) and any(
        one.concept in concepts and one.role == role and one.proven and not one.do_not_use and not one.not_offered
        for one in bound(source.get("platform") or measure.grain.platform,
                         source.get("object_kind") or measure.grain.kind, source.get("key") or measure.key,
                         measure.measure_kind))


def _listed_columns(result: Result, quantity: str, columns: list[tuple[MeasureRef, dict[str, Any]]],
                    kinds: frozenset[tuple[str, ...]] = frozenset(),
                    other_kind: Callable[[list[str]], bool] = lambda words: True, catalog: Any = None) -> set[str]:
    """The families every measure the quantity lists is shown in, each by a column of its own (by its label, key or
    the concept the catalogue binds it to), read as it says."""
    listed = _listed_measures(quantity, kinds, other_kind)
    if not listed or not _read_as_said(result, quantity):
        return set()
    found: set[str] | None = None
    for words in listed:
        covering = {one.measure_kind for one, source in columns
                    if measure_covers(one.key or one.family, one.label, one.shortcut, words) == frozenset(words)
                    or _bound_to(catalog, one, source, words)}
        found = covering if found is None else found & covering
    return found or set()


#: The readers whose sets are objects as NG lists them, whole or kept to some of them.
_LISTING_SETS = frozenset({"list_objects", "combine_selections", "narrow_selection"})


def _lists_inventory(env: ComposeEnv, result: Result) -> bool:
    """The table's rows are every member of the set it was read over, and that set was listed (list_objects,
    combined or narrowed): the table shows that inventory."""
    own = own_selection(env, result)
    if own is None or not own.complete or len(own.origin.derived_from) != 1:
        return False
    todo, seen, first = list(own.origin.derived_from), set(), True
    while todo:
        ref = todo.pop()
        if ref in seen:
            continue
        seen.add(ref)
        try:
            held = env.store.get_selection(env.ctx, ref)
        except Refusal:
            return False
        if first and (not held.complete or held.total_count != own.total_count
                      or set(held.item_ids) != set(own.item_ids)):
            return False
        first = False
        if held.recipe.tool not in _LISTING_SETS or (held.recipe.tool != "list_objects"
                                                       and not held.origin.derived_from):
            return False
        todo += held.origin.derived_from
    return True


def _shown_columns(env: ComposeEnv, result: Result, part: Part) -> list[tuple[MeasureRef, dict[str, Any]]]:
    """The measures of a table's columns the answer shows, each with the source NG read it from."""
    shown = {one.get("key") for one in (part.config or {}).get("columns", []) if one.get("show") != "export"}
    out = []
    for source in result.summary.get("sources") or []:
        if (not isinstance(source, dict) or source.get("column") not in shown
                or not is_ref(source.get("measure_ref"), "m", "p")):
            continue
        try:
            measure = env.store.get_measure_ref(env.ctx, source.get("measure_ref"))
        except Refusal:
            continue
        if measure.measure_kind in ("metric", "property"):
            out.append((measure, source))
    return out


def _read_grains(env: ComposeEnv, result: Result, data: Any) -> list[tuple[str, str]]:
    """The platforms and kinds a read's rows and its set are of."""
    grains = [(str(row.get("platform") or row.get("hw_type") or ""), str(row.get("kind") or row.get("subsystem") or ""))
              for row in rows_of(data)]
    selection = selection_of(env, result)
    grains += [(one.platform, one.kind) for one in selection.grains] if selection is not None else []
    return [one for one in dict.fromkeys(grains) if all(one)]


def _held_names(env: ComposeEnv, grains: list[tuple[str, str]], words: list[str]) -> bool:
    """A measure XorMon offered on one of the grains is named by every one of the words."""
    return any(names_measure(one.key or one.family, one.label, one.shortcut, words)
               for one in env.store.list_measure_refs(env.ctx)
               if (one.grain.platform, one.grain.kind) in grains and one.measure_kind in ("metric", "property"))


def _held_object_names(env: ComposeEnv) -> list[str]:
    """The names of the objects the thread holds: a server called 'Paging' asks no paging."""
    try:
        return [one.name for one in env.store.list_object_refs(env.ctx) if one.name]
    except Refusal:
        return []


def capacity_read(catalog: Any, result: Result) -> set[str]:
    """The capacity concepts a capacity table read: one per role column it was asked (total, used, free)."""
    if result.tool != "read_capacity_table" or not isinstance(result.recipe.args, dict) or catalog is None:
        return set()
    known = getattr(catalog, "concept", lambda name: None)
    return {f"capacity_{one}" for one in result.recipe.args.get("columns") or [] if known(f"capacity_{one}")}


def _capacity_asked(env: ComposeEnv, quantity: str) -> bool:
    """Every measure the ask's quantity (else the sentence) lists says a capacity concept, in any word the catalogue
    has for it ('capacity', 'used', 'free'); a capacity table answers no other measure ('capacity and firmware')."""
    named = getattr(env.catalog, "concepts_named", None)
    if named is None:
        return False

    def capacity(words: list[str]) -> bool:
        return any(one.startswith("capacity_") for size in (1, 2, 3) for at in range(len(words) - size + 1)
                   for one in named(" ".join(words[at:at + size])))

    listed = _listed_measures(quantity or str(env.sentence or ""))
    return bool(listed) and all(capacity(words) for words in listed)


def _sentence_families(env: ComposeEnv, result: Result, data: Any, part: Part, quantity: str
                       ) -> tuple[set[str], list[str]] | None:
    """The families of a table's shown columns when they show every concept the person's sentence says that the
    catalogue binds on what the table was read over, read as the quantity says; with what is lacking. A concept
    the quantity of another ask names is asked of that one only. A measure the quantity lists that names no concept
    but a measure XorMon offered there must be a column too. None when the sentence cannot decide."""
    catalog = env.catalog
    if catalog is None or not getattr(catalog, "concepts", None) or not getattr(catalog, "bindings_of", None):
        return None
    names = _held_object_names(env)
    said = _spoken(env, env.sentence)
    restated = _spoken(env, quantity)
    named = {name for one in restated for name in one.concepts}
    # only an ask of measures takes a concept off this one ('volumes with latency' listed is no latency shown)
    elsewhere = {name for item in env.asked or [] if isinstance(item, dict) and item.get("quantity") != quantity
                 and item.get("evidence") in ("metric", "property")
                 for one in sentence_mentions(catalog, item.get("quantity"), names) for name in one.concepts} - named
    # a concept the restatement names that the sentence says only in a bare word ('and memory') is asked too
    spoken = {name for one in said for name in one.concepts}
    mentions = [one for one in said + [one for one in restated if not one.concepts & spoken]
                if not one.concepts <= elsewhere]
    columns = _shown_columns(env, result, part)
    grains = _read_grains(env, result, data)
    lacking = concepts_unshown(catalog, mentions, grains, columns) if mentions else None
    if lacking is None:
        return None
    for words in _listed_measures(quantity, _read_kinds(env, result, data), lambda said: _names_a_kind(env, said)):
        if (not sentence_mentions(catalog, " ".join(words)) and _held_names(env, grains, words)
                and not any(names_measure(source.get("key") or one.key, one.label, one.shortcut, words)
                            for one, source in columns)):
            lacking.append(" ".join(words))
    if lacking or not _read_as_said(result, quantity):
        return set(), lacking
    return {measure.measure_kind for measure, _source in columns}, []


def table_lists(env: ComposeEnv, result: Result, data: Any, part: Part, quantity: str) -> set[str]:
    """The families of a table's shown columns when every concept the sentence says is one of them (when it says
    one the catalogue binds there), else when every measure the quantity lists is one of them, read as it says;
    empty otherwise."""
    by_sentence = _sentence_families(env, result, data, part, quantity)
    if by_sentence is not None:
        return by_sentence[0]
    return _listed_columns(result, quantity, _shown_columns(env, result, part), _read_kinds(env, result, data),
                           lambda words: _names_a_kind(env, words), env.catalog)


def _families(env: ComposeEnv, result: Result, data: Any, part: Part, item: dict[str, Any]) -> set[str]:
    quantity = item.get("quantity")
    if result.tool == "narrow_selection":
        return {"inventory", "property"} if _narrowed_properties(env, result, data, part, item) else {"inventory"}
    if (result.tool == "list_objects" and result.complete and part.claim["kind"] in ("count", "none_passed")
            and item.get("form") in ("which", "count")):
        # A successful server-side property predicate proves membership; the count
        # explicitly states that predicate even when no property column was requested.
        if _inventory_property_predicate(env, result, item):
            return {"inventory", "property"}
    if (result.tool == "capabilities" and part.claim["kind"] == "absence"
            and result.summary.get("withheld")):
        # NG explicitly withholds this metric; its supported absence needs no forbidden read.
        return {"metric"}
    if result.tool == "aggregate_objects":
        # A zero-member sum also uses aggregate_objects; it is still a property request.
        operation = result.recipe.args.get("operation")
        family = {"count": "inventory", "sum": "property"}.get(operation)
        if operation == "count" and result.complete and result.summary.get("task_complete") is True:
            from ..tools.aggregate import (AggregateTask, count_scope_of, executed_task, matches_ask,
                                           property_count)
            task = executed_task(result)
            if (task and property_count(task) and task == AggregateTask.of(result.recipe.args).to_json()
                    and part.claim["kind"] in ("count", "none_passed")
                    and matches_ask(item, task, kind_labels=env.names.kinds,
                                    count_scope=count_scope_of(env.ctx, env.store, task))):
                return {"inventory", "property"}
        return {family} if family else set()
    if result.tool in ("read_table", "read_capacity_table"):
        # The requested quantity and source must belong to the same displayed column.
        words = words_of(quantity)
        # These readers start from exact inventory members, then attach columns.
        # Their object count remains inventory evidence beside those measures.
        families = ({"inventory"} if (part.claim["kind"] == "count" and part.block == "table"
                                      and result.summary.get("row_kind") == "object") or _lists_inventory(env, result)
                    else set())
        if result.tool == "read_capacity_table" and _capacity_asked(env, str(quantity or "")):
            # the capacity XorMon declares by role (total, used, free) is what a capacity ask is answered from
            return families | {"property", "metric"}
        by_sentence = _sentence_families(env, result, data, part, str(quantity or ""))
        if by_sentence is not None:
            # the sentence's concepts decide which columns the table must show, never the quantity's words
            return families | by_sentence[0]
        columns = _shown_columns(env, result, part)
        families |= {measure.measure_kind for measure, _source in columns
                     if not words or measure_covers(measure.key or measure.family, measure.label, measure.shortcut,
                                                    words) == frozenset(words)}
        # the column a ranking is ordered by is what it ranks (live 11 Oct: uptime, a property, ranked by read_table)
        families |= _ordered_by_kind(env, result) if part.claim["kind"] == "ranking" else set()
        if words and not families & {"metric", "property"}:
            families |= table_lists(env, result, data, part, str(quantity))
        return families
    if result.tool == "aggregate_related":
        # The parents and their children are inventory; a figure over the children is of the measure it read.
        related = result.summary.get("related") if isinstance(result.summary, dict) else None
        held = [related.get("measure"), related.get("ratio_to")] if isinstance(related, dict) else []
        return {"inventory"} | {one["kind"] for one in held if isinstance(one, dict)
                                and one.get("kind") in ("metric", "property")}
    family = _TOOL_EVIDENCE.get(result.tool)
    return {family} if family else set()


def evidence_parts(env: ComposeEnv, item: dict[str, Any], parts: list[Part]) -> list[Part]:
    """Parts whose primary read gives the requested evidence, or explains its unavailability.

    Supporting refs cannot turn a metric ranking into a log or inventory answer.
    Result refs have already been bound by the composer; no model-authored label
    or claim text is consulted here.
    """
    wanted = item.get("evidence")
    if wanted not in EVIDENCE_TYPES:
        return parts
    accepted = _accepted(wanted)
    kept = []
    for part in parts:
        source = part.claim.get("source") or {}
        if part.claim["kind"] == "unavailable":
            # The composer binds a refusal to its tool. An unrelated refusal is
            # no limitation of the requested source, even with auxiliary refs.
            refused_tool = part.claim.get("tool") or source.get("tool")
            if refused_tool:
                if _TOOL_EVIDENCE.get(refused_tool) in accepted:
                    kept.append(part)
                continue
        refs = source.get("result_refs") or []
        if not refs:
            continue
        read = checked_read(env, refs[0])
        if not isinstance(read, Refusal) and accepted & _families(env, read[0], read[1], part, item):
            kept.append(part)
    return kept


#: Reads whose rows are objects an answer lists, and reads of one measure of objects.
_OBJECT_READS = frozenset({"list_objects", "combine_selections", "narrow_selection", "relations", "search_objects",
                           "devices", "read_selection", "read_table", "read_capacity_table"})
_MEASURE_READS = frozenset({"read_metrics", "read_series", "distribution"})
#: Claims that list objects of a set; those that say nothing of data.
_LISTING_CLAIMS = frozenset({"count", "ranking", "distribution", "comparison", "relation", "none_passed"})
_NO_DATA_CLAIMS = frozenset({"question", "unavailable", "about", "doc_answer", "absence"})
SENTENCE_UNSHOWN_TOLD = ("the sentence asks {what} of {where}, and no part of this answer shows it there (a list "
                         "of the objects is not their measures): read_table over the set of those objects (the union "
                         "of the platforms' sets when there are several) with columns of {keys} for the period and "
                         "statistic asked, and draft over that table")
SENTENCE_UNSHOWN_SAID = "The {what} of the {where} {verb} not shown in this answer."


def _part_reads(env: ComposeEnv, part: Part) -> list[tuple[Result, Any]]:
    out = []
    for ref in dict.fromkeys((part.claim.get("source") or {}).get("result_refs") or []):
        read = checked_read(env, ref)
        if not isinstance(read, Refusal):
            out.append(read)
    return out


def _measures_shown(env: ComposeEnv, result: Result, part: Part, data: Any = None
                    ) -> list[tuple[MeasureRef, dict[str, Any]]]:
    """The measures a part shows of a read: a table's shown columns, or the one measure a reading of it is of, also
    on each platform and kind its rows were read on, by the key each row names (one ref reads a scope of several)."""
    if result.tool in ("read_table", "read_capacity_table"):
        return _shown_columns(env, result, part)
    out = []
    for ref in dict.fromkeys(list(result.subject.measure_refs) + [str(part.claim.get("measure_ref") or "")]):
        try:
            measure = env.store.get_measure_ref(env.ctx, ref) if is_ref(ref, "m", "p") else None
        except Refusal:
            measure = None
        if measure is None:
            continue
        out.append((measure, {"platform": measure.grain.platform, "object_kind": measure.grain.kind,
                              "key": measure.key}))
        if list(result.subject.measure_refs) == [ref]:
            rows = {(str(row.get("platform") or ""), str(row.get("kind") or ""), row["key"]) for row in rows_of(data)
                    if isinstance(row.get("key"), str) and row["key"]}
            out += [(measure, {"platform": platform, "object_kind": kind, "key": key})
                    for platform, kind, key in sorted(rows) if platform and kind]
    return out


#: What a ranking that lacks measures the sentence names is told: a table of every one over the objects it ranked.
SENTENCE_UNSHOWN_RANKED = ("the sentence asks {what} of {where}, and the ranking shows {measure} only: read_table over "
                           "the objects it ranked ({ranked}) with columns of {keys} for the period asked and {values}, "
                           "order_by column_1 ({key}) {direction} with limit {limit}, and draft the ranking (top_n "
                           "{limit}) over that table")


def table_values_said(sentence: str | None) -> str:
    """The one statistic of a table the sentence says ('highest' is the peak), as read_table takes it."""
    said = periods_said(sentence).statistics
    return f"values {said[0]}" if len(said) == 1 and said[0] in ("avg", "max") else "the statistic asked"


def ranked_order(result: Result) -> tuple[str, str, str, int] | None:
    """The measure a ranking read was ordered by (its label and key), the direction and how many it kept."""
    args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
    order = args.get("ordering") or args.get("order_by")
    if not isinstance(order, dict) or not isinstance(order.get("limit"), int):
        return None
    measure = result.summary.get("measure") if isinstance(result.summary.get("measure"), dict) else {}
    label, key = measure.get("label"), measure.get("key")
    if result.tool == "read_table":
        label = next((one.label for one in result.columns if one.key == order.get("column")), None)
        key = next((one.get("key") for one in result.summary.get("sources") or [] if isinstance(one, dict)
                    and one.get("column") == order.get("column")), None)
    if not isinstance(label, str) or not isinstance(key, str) or not label or not key:
        return None
    return label, key, str(order.get("direction") or "desc"), order["limit"]


def _of_a_ranking(part: Part, result: Result) -> bool:
    """A ranking, or a value of one row picked out of a ranking read: either lists what the read ranked."""
    return part.claim["kind"] == "ranking" or (part.claim["kind"] == "value" and result.tool in _MEASURE_READS
                                               and ranked_order(result) is not None)


def _ranked_by(env: ComposeEnv, parts: list[Part]
               ) -> tuple[tuple[str, str, str, int], str, list[tuple[str, str]]] | None:
    """The order of the answer's ranking, the set of the objects it ranked and their platforms and kinds."""
    for part in parts:
        for result, held in _part_reads(env, part):
            if not _of_a_ranking(part, result):
                continue
            ranked, own = ranked_order(result), own_selection(env, result)
            if ranked is not None and own is not None:
                return ranked, own.ref, _read_grains(env, result, held)
    return None


def sentence_concepts_unshown(env: ComposeEnv, parts: list[Part]) -> list[tuple[str, str]]:
    """(told, said) for each platform and kind of objects the answer lists (or, when it lists none, this turn
    listed) where the catalogue binds a concept the person's sentence says and no part of the answer shows it:
    whatever the asks the model declared, a list of objects never stands for their measures."""
    catalog = env.catalog
    if catalog is None or not getattr(catalog, "concepts", None) or not getattr(catalog, "bindings_of", None):
        return []
    mentions = _spoken(env, env.sentence)
    if not mentions:
        return []
    listed: list[tuple[str, str]] = []
    shown: list[tuple[Any, dict[str, Any]]] = []
    capacity: dict[tuple[str, str], set[str]] = {}
    data = [part for part in parts if part.claim["kind"] not in _NO_DATA_CLAIMS]
    if not data and any(part.claim["kind"] in ("about", "absence", "doc_answer") for part in parts):
        return []  # what XorMon records is answered, not its values
    for part in data:
        for result, held in _part_reads(env, part):
            # a ranking of one measure lists the objects it ranks as a table does: the sentence's measures are theirs
            if (part.claim["kind"] in _LISTING_CLAIMS and result.tool in _OBJECT_READS | _MEASURE_READS) or (
                    part.claim["kind"] == "value" and _of_a_ranking(part, result)):
                listed += _read_grains(env, result, held)
            for grain in _read_grains(env, result, held) if result.tool == "read_capacity_table" else []:
                capacity.setdefault(grain, set()).update(capacity_read(catalog, result))
            if result.tool in _MEASURE_READS or result.tool in ("read_table", "read_capacity_table"):
                shown += _measures_shown(env, result, part, held)
            shown += _conditions_shown(env, result)
    if not data:
        # nothing answered: what this turn listed is what the sentence asked the measures of
        for ref in sorted(env.fresh_results):
            read = checked_read(env, ref)
            if not isinstance(read, Refusal) and read[0].tool in _OBJECT_READS:
                listed += _read_grains(env, *read)
    out: list[tuple[str, str]] = []
    ranked = _ranked_by(env, data)
    for platform, kind in dict.fromkeys(listed):
        lacking = [_sides_lacking(catalog, one, platform, kind, shown)
                   for one in _lacking_here(catalog, mentions, platform, kind, shown, capacity)]
        if not lacking:
            continue
        phrases = list(dict.fromkeys(said for one in lacking for said in _mention_said(catalog, one)))
        what = _said_list(phrases)
        keys = sentence_keys(catalog, lacking, platform, kind)
        from .sentences import plural_of  # the sentences load after the checks

        label = plural_of(env.names.kind_label(platform, kind) or kind)
        where = f"{env.names.platform_label(platform) or platform} {label}"
        verb = "is" if len(phrases) == 1 else "are"
        if ranked is not None and (platform, kind) in ranked[2]:
            (measure, key, direction, limit), held, _grains = ranked
            told = SENTENCE_UNSHOWN_RANKED.format(what=what, where=f"{platform} {kind}", measure=measure, ranked=held,
                                                  keys=", ".join([key, *(one for one in keys[:12] if one != key)]),
                                                  values=table_values_said(env.sentence), key=key,
                                                  direction=direction, limit=limit)
        else:
            told = SENTENCE_UNSHOWN_TOLD.format(what=what, where=f"{platform} {kind}",
                                                keys=", ".join(keys[:12]) or "the measures it names")
        out.append((told, SENTENCE_UNSHOWN_SAID.format(what=what, where=where, verb=verb)))
    return out


def _sides_lacking(catalog: Any, mention: Any, platform: str, kind: str, shown: list[tuple[Any, dict[str, Any]]]
                   ) -> Any:
    """A concept said without a side ('both latencies') of which some side is shown: the sides it lacks."""
    if mention.directions or len(mention.concepts) != 1:
        return mention
    here = [(measure, source) for measure, source in shown
            if (source.get("platform") or measure.grain.platform) == platform
            and (source.get("object_kind") or measure.grain.kind) == kind]
    name = next(iter(mention.concepts))
    sides = frozenset(DIRECTION_WORDS.values())
    lacks = set(_concept_lacks(catalog, name, frozenset(), platform, kind, here, mention.words))
    if not lacks or not lacks <= sides or not _shown_roles(catalog, name, platform, kind, here):
        return mention
    return replace(mention, directions=frozenset(lacks))


def sentence_keys(catalog: Any, mentions: list[Any], platform: str, kind: str) -> list[str]:
    """The keys the catalogue binds on one platform and kind to the concepts said: of each side said; of a concept
    said without a side, every side it has there, else its headline, else every key of it."""
    out: set[str] = set()
    for one in mentions:
        for name in one.concepts:
            held = _usable(catalog, platform, kind, name)
            sides = [bound for bound in held if any(_of_direction(bound.role, side)
                                                    for side in one.directions or set(DIRECTION_WORDS.values()))]
            out |= {bound.key for bound in (sides if sides or one.directions else
                                            [bound for bound in held if bound.role in HEADLINE_ROLES] or held)}
    return sorted(out)


def _lacking_here(catalog: Any, mentions: list[Any], platform: str, kind: str, shown: list[tuple[Any, dict[str, Any]]],
                  capacity: dict[tuple[str, str], set[str]]) -> list[Any]:
    """The sentence's mentions the catalogue binds on one platform and kind that the shown measures there lack."""
    here = [(measure, source) for measure, source in shown
            if (source.get("platform") or measure.grain.platform) == platform
            and (source.get("object_kind") or measure.grain.kind) == kind]
    return [one for one in mentions if any(_bound_here(catalog, platform, kind, name) for name in one.concepts)
            and not one.concepts & capacity.get((platform, kind), set())
            and concepts_unshown(catalog, [one], [(platform, kind)], here)
            # shown of another kind ('the VMs of esx01 and the CPU of the host'): asked of that one
            and not _shown_elsewhere(catalog, one, kind, shown)]


def _measures_of_read(env: ComposeEnv, result: Result, data: Any) -> list[tuple[Any, dict[str, Any]]]:
    """Every measure a read of this turn read, whatever its tool: its columns, the measures it was read for or named,
    and the keys it names in words (a sum's or a grouping's property) on the platforms and kinds it read."""
    from types import SimpleNamespace

    sources = [one for one in result.summary.get("sources") or [] if isinstance(one, dict)]
    args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
    refs = [str(one.get("measure_ref")) for one in sources] + list(result.subject.measure_refs) + [
        ref for ref in refs_in(args) if is_ref(ref, "m", "p")]
    out: list[tuple[Any, dict[str, Any]]] = []
    for ref in dict.fromkeys(refs):
        try:
            measure = env.store.get_measure_ref(env.ctx, ref) if is_ref(ref, "m", "p") else None
        except Refusal:
            measure = None
        if measure is not None:
            out.append((measure, {"platform": measure.grain.platform, "object_kind": measure.grain.kind,
                                  "key": measure.key}))
    group = args.get("group_by") if isinstance(args.get("group_by"), dict) else {}
    keys = [result.summary.get("property"), group.get("key"), *(args.get("properties") or [])]
    for key in dict.fromkeys(one for one in keys if isinstance(one, str) and one):
        for platform, kind in _read_grains(env, result, data):
            for measure_kind in ("property", "metric"):
                measure = SimpleNamespace(measure_kind=measure_kind, key=key, label=None, shortcut=None,
                                          grain=SimpleNamespace(platform=platform, kind=kind))
                out.append((measure, {"platform": platform, "object_kind": kind, "key": key}))
    return out


def sentence_concepts_unread(env: ComposeEnv, grains: list[tuple[str, str]]) -> dict[tuple[str, str], list[str]]:
    """For each platform and kind, the sentence's concepts the catalogue binds there that no read of this turn read,
    said as F1 says them ('read IOPS', 'latency'); empty when the catalogue cannot tell."""
    catalog = env.catalog
    if catalog is None or not getattr(catalog, "concepts", None) or not getattr(catalog, "bindings_of", None):
        return {}
    mentions = _spoken(env, env.sentence)
    if not mentions:
        return {}
    shown: list[tuple[Any, dict[str, Any]]] = []
    capacity: dict[tuple[str, str], set[str]] = {}
    for ref in sorted(env.fresh_results):
        read = checked_read(env, ref)
        if isinstance(read, Refusal):
            continue
        result = read[0]
        shown += _measures_of_read(env, *read)
        for grain in _read_grains(env, *read) if result.tool == "read_capacity_table" else []:
            capacity.setdefault(grain, set()).update(capacity_read(catalog, result))
        shown += _conditions_shown(env, result)
    out: dict[tuple[str, str], list[str]] = {}
    for platform, kind in dict.fromkeys(grains):
        lacking = _lacking_here(catalog, mentions, platform, kind, shown, capacity)
        # 'both latencies' says every side: 'write latency' beside it is not said again
        bare = {name for one in lacking if not one.directions for name in one.concepts}
        out[(platform, kind)] = list(dict.fromkeys(said for one in lacking if not one.directions
                                                   or not one.concepts & bare for said in _mention_said(catalog, one)))
    return out


def sentence_mentions_of(env: ComposeEnv) -> list[Any]:
    """The concepts the person's sentence says (none without a catalogue)."""
    if env.catalog is None or not getattr(env.catalog, "concepts", None):
        return []
    return _spoken(env, env.sentence)


def _spoken(env: ComposeEnv, text: str | None) -> list[Any]:
    """The concepts a text says, less those inside a held object's name or a run the sentence's scope words read as
    a kind, platform or class ('the shared processor pool DefaultPool' names the pool, not its size)."""
    catalog = env.catalog
    scoped = [tuple(words_of(getattr(one, "word", ""))) for one in env.named or []]

    def inside(words: tuple[str, ...]) -> bool:
        return any(len(run) >= len(words) and any(run[at:at + len(words)] == words
                                                  for at in range(len(run) - len(words) + 1)) for run in scoped)

    return [one for one in sentence_mentions(catalog, text, _held_object_names(env)) if not inside(one.words)]


def _conditions_shown(env: ComposeEnv, result: Result) -> list[tuple[Any, dict[str, Any]]]:
    """The keys a read's set was kept to (a narrowing's or a listing's conditions): the answer shows them by which
    objects it lists ('datastores with less than 10 GB free')."""
    from types import SimpleNamespace

    held = own_selection(env, result)
    out: list[tuple[Any, dict[str, Any]]] = []
    for one in held.filters if held is not None else []:
        for grain in held.grains:
            for measure_kind in (("metric",) if one.axis == "metric" else ("property", "metric")):
                measure = SimpleNamespace(measure_kind=measure_kind, key=one.key, label=None, shortcut=None,
                                          grain=SimpleNamespace(platform=grain.platform, kind=grain.kind))
                out.append((measure, {"platform": grain.platform, "object_kind": grain.kind, "key": one.key}))
    return out


def _shown_elsewhere(catalog: Any, mention: Any, kind: str, shown: list[tuple[Any, dict[str, Any]]]) -> bool:
    """Some part shows the concept on another kind of object than this one."""
    grains = {((source.get("platform") or measure.grain.platform), (source.get("object_kind") or measure.grain.kind))
              for measure, source in shown}
    for platform, other in grains:
        if other == kind:
            continue
        here = [(measure, source) for measure, source in shown
                if (source.get("platform") or measure.grain.platform) == platform
                and (source.get("object_kind") or measure.grain.kind) == other]
        if any(_bound_here(catalog, platform, other, name) for name in mention.concepts) and not concepts_unshown(
                catalog, [mention], [(platform, other)], here):
            return True
    return False


def _ordered_by_kind(env: ComposeEnv, result: Result) -> set[str]:
    """The kind of measure (metric, property) of the column a table read is ordered by; none for a computed one."""
    args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
    order = args.get("order_by") if isinstance(args.get("order_by"), dict) else {}
    column = str(order.get("column") or "")
    columns = args.get("columns") if isinstance(args.get("columns"), list) else []
    if not column.startswith("column_") or not column[len("column_"):].isdigit():
        return set()
    at = int(column[len("column_"):]) - 1
    refs = columns[at] if 0 <= at < len(columns) and isinstance(columns[at], list) else []
    out: set[str] = set()
    for ref in refs:
        try:
            out.add(env.store.get_measure_ref(env.ctx, str(ref)).measure_kind)
        except Refusal:
            continue
    return out


def _mention_said(catalog: Any, mention: Any) -> list[str]:
    """A concept said as the catalogue names it, once per direction said ('read IOPS', 'network traffic in')."""
    name = " or ".join(catalog.concept(one).name for one in sorted(mention.concepts))
    return [f"{one} {name}" if one in ("read", "write") else f"{name} {one}"
            for one in sorted(mention.directions)] or [name]


def _said_list(items: list[str]) -> str:
    items = list(dict.fromkeys(items))
    return items[0] if len(items) == 1 else ", ".join(items[:-1]) + " and " + items[-1]


def _lacking_columns(env: ComposeEnv, item: dict[str, Any], parts: list[Part]) -> list[str]:
    """What of the sentence's concepts the tables the parts stand on lack."""
    out: list[str] = []
    for part in parts:
        refs = (part.claim.get("source") or {}).get("result_refs") or []
        read = checked_read(env, refs[0]) if refs else None
        if read is None or isinstance(read, Refusal) or read[0].tool not in ("read_table", "read_capacity_table"):
            continue
        found = _sentence_families(env, read[0], read[1], part, str(item.get("quantity") or ""))
        out += found[1] if found is not None else []
    return list(dict.fromkeys(out))


def evidence_unmet(env: ComposeEnv, item: dict[str, Any], parts: list[Part]) -> tuple[str, str] | None:
    """A coverage correction and a plain statement when the requested source is absent."""
    wanted = item.get("evidence")
    if wanted not in EVIDENCE_TYPES or evidence_parts(env, item, parts):
        return None if wanted in _RULES_ASKED else rule_reads_alone(env, parts)
    label = _LABELS[wanted]
    lacking = _lacking_columns(env, item, parts) if wanted in ("metric", "property") else []
    return (f"the request needs {label}, but no answer part uses that evidence: read {_READS[wanted]} "
            "and draft over that read, or explain why the requested evidence cannot be provided; "
            "a different evidence source does not answer this request"
            + (f"; the table shows no column of what the sentence asks: {'; '.join(lacking)}" if lacking else ""),
            f"The requested {label} is not shown in this answer." if wanted in ("inventory", "health", "rule_config")
            else f"The requested {label} are not shown in this answer.")


def _own_events_call(result: Result) -> dict[str, Any]:
    """The platform_events arguments over the subject, period, level and count of one NG-rule read."""
    args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
    call: dict[str, Any] = {"subject": args.get("subject")}
    if result.tool == "alert_events" and args.get("period"):
        call["period"] = args["period"]  # alerts_active reads now: every event NG keeps is its period
    if args.get("level") and args["level"] != "undefined":
        call["severity"] = [args["level"]]
    if args.get("count_only"):
        call["count_only"] = True
    return call


def rule_reads_alone(env: ComposeEnv, parts: list[Part]) -> tuple[str, str] | None:
    """A correction and a plain statement when the answer's events are only NG-rule reads that found nothing.

    Decided from the reads the parts stand on, never from the sentence: a device's own events or logs, read or
    refused, answer beside them; a rule read that found something, or an ask declared about NG's rules, needs no more.
    """
    if any(isinstance(one, dict) and one.get("evidence") in _RULES_ASKED for one in env.asked or []):
        return None
    empty: list[Result] = []
    for part in parts:
        source = part.claim.get("source") or {}
        if part.claim["kind"] == "unavailable":
            if _TOOL_EVIDENCE.get(part.claim.get("tool") or source.get("tool")) in _OWN_EVENTS:
                return None
            continue
        refs = source.get("result_refs") or []
        read = checked_read(env, refs[0]) if refs else None
        if read is None or isinstance(read, Refusal):
            continue
        family = _TOOL_EVIDENCE.get(read[0].tool)
        if family in _OWN_EVENTS or (family == "rule_events" and read[0].empty is None):
            return None
        if family == "rule_events" and all(one.ref != read[0].ref for one in empty):
            empty.append(read[0])
    if not empty:
        return None
    reads = " and ".join(f"{one.ref} ({one.tool})" for one in empty)
    calls = list(dict.fromkeys(json.dumps(_own_events_call(one), separators=(",", ":")) for one in empty))
    told = RULES_ALONE_TOLD.format(reads=reads, hold="holds" if len(empty) == 1 else "hold", calls="; ".join(calls))
    return told, RULES_ALONE_SAID
