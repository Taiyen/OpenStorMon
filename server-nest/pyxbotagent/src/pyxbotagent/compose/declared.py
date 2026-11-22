"""The question card the model declared before reading (declare_question), and the check of an answer against it.

The card is the person's question as the model restated it first, before any tool answered. The answer is compared
with it by structure only: which claim ranks and which way, how many rows it shows, the window a value was read in,
whether a condition kept part of a set, whether a value was computed from two measures, whether figures are per
group, the kind of claim the form of the question needs, and which of the card's measures each claim says it answers
(compose_answer's covers, mapped by the model). The person's sentence is never read and no word is matched here.

An item the card marks unclear is not demanded. An unavailable or absence claim whose covers name an item or a
measure says why that cannot be given, which answers it. A gap goes the way of every gap of compose.asked: the model
is sent back once with what the gap names, and what stays open is said to the person in plain words."""

from __future__ import annotations

import json
from dataclasses import dataclass
from typing import Any, Mapping, NamedTuple

from ..core.errors import Refusal
from ..core.ids import is_ref, refs_in
from ..core.refs import Result
from .asked import NOT_DATA, Gap, _reads
from .base import ComposeEnv, Part
from .plain import program_words
from .tables import rows_of

#: The items of a card a claim's covers may name beside the card's measure ids.
CARD_ITEMS = ("form", "subject", "statistic", "window", "compare_window", "derived", "filter", "group_by", "order")
#: Forms answered from the manual or refused as outside the monitored data: the card demands nothing of the data.
NOT_ASKED_OF_DATA = frozenset({"explain", "outside"})
#: Claim kinds that say a part of the card cannot be given, when their covers name it.
SAYS_CANNOT = frozenset({"unavailable", "absence"})
#: Claim kinds that answer no measure by themselves.
NO_MEASURE = frozenset({"question", "about", "doc_answer"})
#: Claim kinds that state values of objects one by one (compared side by side when there are two or more).
SIDE_VALUES = frozenset({"value", "property", "state", "forecast", "recommendation"})
#: Claim kinds that show the rows of one read: a ranking, or a table drawn by a count over an ordered read.
ROW_KINDS = frozenset({"count", "ranking", "distribution"})
#: Reads of measured values: a claim over one carries the window the values were read in.
VALUE_READS = frozenset({"read_metrics", "read_series", "read_table", "read_capacity_table", "distribution",
                         "pick_from_result"})
#: Orders of a read by how a value changed between two periods: a derived growth.
CHANGE_ORDERS = frozenset({"change", "change_percent", "change_per_day"})
#: Arguments of a read that keep part of what it reads by a condition (a forecast's level is the fill it forecasts
#: for, never a condition: see _conditioned).
CONDITION_ARGS = ("filter", "filters", "conditions", "schedule", "severity", "level", "text")
#: Reads that find objects by their names or addresses: what they narrow is a name, not a condition of the card.
SEARCHES = frozenset({"search_objects", "find_by_address"})
#: What a tool writes in its summary when a condition kept part of the set.
CONDITION_SUMMARY = ("judged", "kept_by", "filters_applied", "filter")
#: Arguments of a read that order it (a cut it makes is a ranking, not a condition).
ORDER_ARGS = ("ordering", "order_by")
#: How many sets back a read's set is followed to the condition that made it.
SET_DEPTH = 3
#: At most this many gaps of one card are told.
MAX_CARD_GAPS = 6
#: How a direction of the card is said.
DIRECTION_SAID = {"desc": "highest first", "asc": "lowest first"}
#: How each derived operation is said to the person: {a} and {b} are the words of its operands.
DERIVED_SAID = {"percent_of": "{a} as a percent of {b}", "ratio": "the ratio of {a} to {b}",
                "difference": "the difference of {a} and {b}", "sum": "{a} and {b} added up",
                "growth": "the growth of {a}", "per_day": "{a} per day"}

ORDER_NONE_TOLD = ("the card asks for a ranking ({asked}) and no claim ranks: read it ordered (read_metrics ordering, "
                   "or read_table or read_capacity_table order_by) and draft a ranking over that read{covers}")
ORDER_WAY_TOLD = ("the card asks for the ranking {asked} and the ranking drawn is {shown}: read it ordered {direction} "
                  "and draft the ranking over that read")
ORDER_BY_TOLD = ("the card ranks by {by} and the ranking drawn answers {answers}: read the ranking by {id} and draft "
                 "it with covers [\"{id}\"]; a ranking by another measure answers another question")
ORDER_DERIVED_TOLD = ("the card ranks by the value it derives ({derived}) and the ranking drawn orders a value as "
                      "it was read: compute it (read_table or read_capacity_table derived, order_by that derived "
                      "column; ordering by change or change_per_day for a growth) and draft the ranking over that "
                      "read")
ORDER_LIMIT_TOLD = ("the card asks for the top {limit} and the ranking drawn shows {rows}: send the ranking draft with "
                    "top_n {limit}, or read it ordered with limit {limit}")
ORDER_SAID = "The ranking asked for ({asked}) is not given here."
ORDER_LIMIT_SAID = "More are shown here than the top {limit} asked for."
WINDOW_TOLD = ("the card asks for {words} and {what} the value now (latest): read {it} over the period said and draft "
               "over that read; a configuration property has no history, which its own claim says")
WINDOW_SAID = "What is shown is the value now, not over {words}."
FILTER_TOLD = ("the card keeps only what passes {conditions}, and no claim rests on a read that applied it: apply it "
               "with the tool that can (list_objects conditions, read_metrics filter, read_table or "
               "read_capacity_table filter, narrow_selection) and draft over that result, none_passed when nothing "
               "passes")
FILTER_SAID = "The condition asked for is not applied here."
DERIVED_TOLD = ("the card asks for {derived} and no claim gives a value computed from {operands}: read them in one "
                "read_table (or read_capacity_table) with derived {op} and draft over that table")
CHANGE_TOLD = ("the card asks for {derived} and no claim gives a change: read it with compare_period (start_to_end; "
               "ordering by change_per_day for a rate per day) or step by step with read_series, and draft over that "
               "read")
DERIVED_PERSON = "{derived} is not computed here."
GROUP_TOLD = ("the card asks for figures per {group} and no claim groups: count or sum with aggregate_objects "
              "group_by, or read a distribution, and draft over that result")
GROUP_SAID = "The grouping asked for{by} is not given here."
FORM_TOLD = {
    "count": ("the card asks how many and no count claim gives it: draft a count over the listing or filter that holds "
              "them, none_passed when none passes"),
    "forecast": ("the card asks when it fills or runs out and no claim gives a forecast: read capacity_forecast and "
                 "draft forecast, or a ranking over it"),
    "trend": ("the card asks how it developed and no claim shows a course or a change: read it with read_series, or "
              "with compare_period, and draft over that read"),
    "compare": ("the card asks for a comparison and the drafts give one side: draft a comparison, or the values of "
                "every side"),
    "ranking": "the card asks for a ranking and no claim ranks: read it ordered and draft a ranking over that read",
}
FORM_SAID = {
    "count": "How many there are is not given here.",
    "forecast": "No forecast is given here.",
    "trend": "How it developed over time is not shown here.",
    "compare": "The comparison asked for is not complete here.",
    "ranking": "The ranking asked for is not given here.",
}
MEASURE_TOLD = ("the card's measure {id} ({words}) is answered by no claim: draft the claim that gives it with covers "
                "[\"{id}\"] (read it first when nothing read gives it), or unavailable with covers [\"{id}\"] saying "
                "why it cannot be read")
MEASURE_SAID = "{words} is not given here."
#: What a person reads in place of words of the card that are not plain words.
ASKED_WORDS = "what was asked"


@dataclass(frozen=True)
class Drafted:
    """One composed claim draft as the card check reads it: its kind, the results it named, the card ids it covers."""

    kind: str
    result_refs: tuple[str, ...]
    covers: frozenset[str]


@dataclass(frozen=True)
class Declared:
    """The card of the turn and what each composed draft said it covers, over every round of the turn."""

    card: Mapping[str, Any]
    drafted: tuple[Drafted, ...] = ()
    #: The drafts were made by code (an aggregate batch): they name no covers, so no measure is demanded of them.
    programmatic: bool = False

    @property
    def form(self) -> str:
        return str(self.card.get("form") or "")

    @property
    def measures(self) -> dict[str, str]:
        """The card's measures, id -> the person's words."""
        return {str(one["id"]): str(one["words"]) for one in self.card.get("measures") or []
                if isinstance(one, dict) and one.get("id") and one.get("words")}

    @property
    def order(self) -> dict[str, Any] | None:
        order = self.card.get("order")
        return order if isinstance(order, dict) else None

    @property
    def derived(self) -> dict[str, Any] | None:
        derived = self.card.get("derived")
        return derived if isinstance(derived, dict) else None

    @property
    def filters(self) -> list[dict[str, Any]]:
        return [one for one in self.card.get("filter") or [] if isinstance(one, dict)]

    @property
    def group_by(self) -> str | None:
        group = self.card.get("group_by")
        return group if isinstance(group, str) and group.strip() else None

    @property
    def window_words(self) -> str | None:
        window = self.card.get("window")
        words = window.get("words") if isinstance(window, dict) else None
        return words if isinstance(words, str) and words.strip() else None

    @property
    def unclear(self) -> frozenset[str]:
        return frozenset(str(one["item"]) for one in self.card.get("unclear") or []
                         if isinstance(one, dict) and one.get("item"))

    def demands(self, item: str) -> bool:
        """The answer is held to the item (a card field or a measure id) unless the card marks it unclear."""
        return item not in self.unclear

    def covers_of(self, part: Part) -> frozenset[str]:
        """The card ids the drafts behind a part said it answers: the drafts over the read it rests on, or for a part
        resting on no read, the drafts of its kind that named none."""
        refs = [str(ref) for ref in part.claim["source"]["result_refs"]]
        kind = part.claim["kind"]
        found: set[str] = set()
        for one in self.drafted:
            if (refs and refs[0] in one.result_refs) or (not refs and not one.result_refs and one.kind == kind):
                found |= one.covers
        return frozenset(found)

    def says_cannot(self, passed: list[Part], item: str) -> bool:
        """An unavailable or absence claim of the answer names the item in its covers: it says why it is not given."""
        return any(part.claim["kind"] in SAYS_CANNOT and item in self.covers_of(part) for part in passed)


class Ordered(NamedTuple):
    """How a part ranks: the direction, the rows it shows, and whether the order is of a value derived by code."""

    direction: str | None
    rows: int
    by_derived: bool


# ----------------------------------------------------------------------------- what a part shows, by structure

def _args(result: Result) -> dict[str, Any]:
    return result.recipe.args if isinstance(result.recipe.args, dict) else {}


def _summary(result: Result) -> dict[str, Any]:
    return result.summary if isinstance(result.summary, dict) else {}


def _given(value: Any) -> bool:
    return value not in (None, "", [], {})


def _read_order(result: Result) -> tuple[str, bool] | None:
    """The direction a read is ordered in, and whether by a column code computed or by a change; None if unordered."""
    computed = _summary(result).get("computed")
    computed = computed if isinstance(computed, dict) else {}
    ordered = _summary(result).get("ordered_by")
    if isinstance(ordered, dict) and ordered.get("direction") in DIRECTION_SAID:
        column = ordered.get("column")
        return ordered["direction"], column in computed or str(column or "").startswith("derived_")
    for key in ORDER_ARGS:
        held = _args(result).get(key)
        if isinstance(held, dict) and held.get("direction") in DIRECTION_SAID:
            by = held.get("by") if key == "ordering" else held.get("column")
            return held["direction"], by in CHANGE_ORDERS or by in computed or str(by or "").startswith("derived_")
    return None


def _ordered(env: ComposeEnv, part: Part) -> Ordered | None:
    """How a part ranks: a ranking claim, or a table drawn over an ordered read; None when it ranks nothing."""
    claim = part.claim
    reads = _reads(env, part)
    if claim["kind"] == "ranking":
        order = claim.get("order") if isinstance(claim.get("order"), dict) else {}
        derived = any((_read_order(result) or ("", False))[1] for result, _data in reads)
        return Ordered(order.get("direction"), len(claim.get("top") or []), derived)
    if claim["kind"] not in ROW_KINDS:
        return None
    for result, data in reads[:1]:
        order = _read_order(result)
        if order is not None:
            return Ordered(order[0], len(rows_of(data)), order[1])
    return None


def _latest(window: Any) -> bool:
    kind = window.get("kind") if isinstance(window, dict) else getattr(window, "kind", None)
    return kind == "latest"


def _measured(env: ComposeEnv, result: Result) -> bool:
    """The read holds a metric (a configuration property keeps only its current value, so it has no window)."""
    refs = list(result.subject.measure_refs)
    if not refs:
        return True
    for ref in refs:
        try:
            if env.store.get_measure_ref(env.ctx, ref).measure_kind == "metric":
                return True
        except Refusal:
            return True
    return False


def _values_now(env: ComposeEnv, part: Part) -> bool:
    """A part reading measured values at this moment (latest) rather than over a period."""
    claim = part.claim
    if claim["kind"] == "comparison":
        windows = [side.get("window") for side in claim.get("sides") or [] if isinstance(side, dict)]
        return bool(windows) and all(_latest(one) for one in windows)
    reads = [result for result, _data in _reads(env, part) if result.tool in VALUE_READS and _measured(env, result)]
    if not reads:
        return False
    if isinstance(claim.get("window"), dict):
        return _latest(claim["window"])
    return any(_latest(result.window) for result in reads)


def _conditioned(tool: str, args: Mapping[str, Any]) -> bool:
    """The call kept part of what it read by a condition it was sent."""
    return tool != "capacity_forecast" and any(_given(args.get(key)) for key in CONDITION_ARGS)


def _sets_of(result: Result) -> list[str]:
    refs = [result.subject.selection_ref] + refs_in(_args(result))
    return [str(ref) for ref in dict.fromkeys(refs) if is_ref(ref, "s")]


def _kept_set(env: ComposeEnv, ref: str, depth: int = 0) -> bool:
    """A set a condition made: kept by its filters, narrowed from another, or listed with conditions."""
    try:
        held = env.store.get_selection(env.ctx, ref)
    except Refusal:
        return False
    args = held.recipe.args if isinstance(held.recipe.args, dict) else {}
    if held.filters or held.recipe.tool == "narrow_selection" or _conditioned(held.recipe.tool, args):
        return True
    return depth < SET_DEPTH and any(_kept_set(env, one, depth + 1) for one in held.origin.derived_from)


def _kept_by_condition(env: ComposeEnv, part: Part) -> bool:
    """The part rests on a read a condition kept part of: none passed, judged, kept by, filtered or narrowed."""
    if part.claim["kind"] == "none_passed":
        return True
    for result, _data in _reads(env, part):
        args = _args(result)
        if (any(_summary(result).get(key) for key in CONDITION_SUMMARY)
                or _conditioned(result.tool, args) or result.tool == "narrow_selection"
                or (result.narrowed is not None and result.tool not in SEARCHES
                    and not any(_given(args.get(key)) for key in ORDER_ARGS))
                or any(_kept_set(env, ref) for ref in _sets_of(result))):
            return True
    return False


def _computes(env: ComposeEnv, part: Part) -> bool:
    """The part gives a value code computed from two measures: a derived column, or a figure against another."""
    for result, _data in _reads(env, part):
        args = _args(result)
        if result.tool in ("read_table", "read_capacity_table") and (
                _given(args.get("derived")) or _given(_summary(result).get("computed"))):
            return True
        if result.tool == "aggregate_related" and _given(args.get("ratio_to")):
            return True
    return False


def _changes(env: ComposeEnv, part: Part) -> bool:
    """The part gives how a value changed: two windows side by side, step by step, or a read of the change."""
    claim = part.claim
    if claim["kind"] == "comparison":
        windows = {json.dumps(side.get("window"), sort_keys=True) for side in claim.get("sides") or []
                   if isinstance(side, dict)}
        if len(windows) > 1:
            return True
    if claim.get("steps"):
        return True
    for result, _data in _reads(env, part):
        args = _args(result)
        ordering = args.get("ordering") if isinstance(args.get("ordering"), dict) else {}
        period = args.get("period") if isinstance(args.get("period"), dict) else {}
        if _given(args.get("compare_period")) or ordering.get("by") in CHANGE_ORDERS or _given(period.get("step")):
            return True
    return False


def _develops(env: ComposeEnv, part: Part) -> bool:
    """The part shows how a value developed: a course over the window, or a change."""
    return (part.block == "timeseries" or _changes(env, part)
            or any(result.tool == "read_series" for result, _data in _reads(env, part)))


def _groups(env: ComposeEnv, part: Part) -> bool:
    """The part gives figures per group: a grouped aggregate, a distribution, or one figure per parent."""
    if part.claim["kind"] == "distribution":
        return True
    for result, _data in _reads(env, part):
        if result.tool in ("distribution", "aggregate_related"):
            return True
        if result.tool == "aggregate_objects" and _given(_args(result).get("group_by")):
            return True
    return False


def _forecasts(env: ComposeEnv, part: Part) -> bool:
    return part.claim["kind"] == "forecast" or any(result.tool == "capacity_forecast"
                                                   for result, _data in _reads(env, part))


def _sides_given(env: ComposeEnv, data: list[Part]) -> bool:
    """A comparison, two periods in one read, two or more values of different objects or windows, or one table of
    measured rows holding two or more."""
    sides: set[str] = set()
    for part in data:
        claim = part.claim
        if claim["kind"] == "comparison":
            return True
        reads = _reads(env, part)
        if any(_given(_args(result).get("compare_period")) for result, _data in reads):
            return True
        if claim["kind"] in SIDE_VALUES:
            subject = claim.get("subject") if isinstance(claim.get("subject"), dict) else {}
            sides.add(json.dumps([subject.get("object_refs"), claim.get("window")], sort_keys=True))
        elif claim["kind"] in ROW_KINDS and any(result.tool in VALUE_READS | {"aggregate_related"}
                                                and len(rows_of(read)) > 1 for result, read in reads):
            return True
    return len(sides) > 1


# ----------------------------------------------------------------------------- how the card is said

def _plain(words: Any) -> str | None:
    """The card's words when a person may read them: plain words, never a ref, a key or JSON."""
    said = " ".join(str(words or "").split())
    return said if said and not program_words(said) else None


def _upper(text: str) -> str:
    return text[:1].upper() + text[1:]


def _measure_told(declared: Declared, ident: Any) -> str:
    words = declared.measures.get(str(ident))
    return f"{ident} ({json.dumps(words, ensure_ascii=False)})" if words else json.dumps(ident)


def _measure_said(declared: Declared, ident: Any) -> str:
    if isinstance(ident, (int, float)) and not isinstance(ident, bool):
        return "the number asked"
    return _plain(declared.measures.get(str(ident))) or ASKED_WORDS


def _derived_words(declared: Declared, person: bool) -> str:
    derived = declared.derived or {}
    said = _measure_said if person else _measure_told
    template = DERIVED_SAID.get(str(derived.get("op")), "{a} derived")
    return template.format(a=said(declared, derived.get("a")),
                           b=said(declared, derived.get("b")) if derived.get("b") is not None else "")


def _order_words(declared: Declared, order: Mapping[str, Any], person: bool) -> str:
    by = order.get("by")
    if by == "derived":
        what = _derived_words(declared, person)
    else:
        what = _measure_said(declared, by) if person else _measure_told(declared, by)
    said = f"by {what}, {DIRECTION_SAID.get(str(order.get('direction')), 'in order')}"
    return f"{said}, top {order['limit']}" if order.get("limit") else said


def _condition_told(declared: Declared, condition: Mapping[str, Any]) -> str:
    on = condition.get("on")
    said = _measure_told(declared, on) if on in declared.measures else json.dumps(on, ensure_ascii=False)
    unit = f" {condition['unit']}" if condition.get("unit") else ""
    return f"{said} {condition.get('op')} {json.dumps(condition.get('value'), ensure_ascii=False)}{unit}"


def _conditions_told(declared: Declared) -> str:
    return "; ".join(_condition_told(declared, one) for one in declared.filters)


# ----------------------------------------------------------------------------- the checks

def _order_gap(env: ComposeEnv, declared: Declared, passed: list[Part], data: list[Part]) -> Gap | None:
    """order: a ranking (or a table of an ordered read) the card's way, by the card's measure, at most top N rows."""
    order = declared.order
    if order is None or not declared.demands("order") or declared.says_cannot(passed, "order"):
        return None
    by, direction, limit = order.get("by"), order.get("direction"), order.get("limit")
    said = ORDER_SAID.format(asked=_order_words(declared, order, person=True))
    told_asked = _order_words(declared, order, person=False)
    ranked = [(part, how) for part in data if (how := _ordered(env, part)) is not None]
    if not ranked:
        covers = f" with covers [\"{by}\"]" if by in declared.measures else ""
        return Gap("card_order", ORDER_NONE_TOLD.format(asked=told_asked, covers=covers), said)
    turned = [(part, how) for part, how in ranked if how.direction == direction]
    if not turned:
        shown = DIRECTION_SAID.get(str(ranked[0][1].direction), "in another order")
        return Gap("card_order", ORDER_WAY_TOLD.format(asked=told_asked, shown=shown, direction=direction), said)
    if by == "derived":
        right = [(part, how) for part, how in turned if how.by_derived]
        if not right:
            return Gap("card_order", ORDER_DERIVED_TOLD.format(derived=_derived_words(declared, person=False)), said)
    elif by in declared.measures:
        right = [(part, how) for part, how in turned if by in declared.covers_of(part)]
        if not right:
            answered = sorted({ident for part, _how in turned for ident in declared.covers_of(part)
                               if ident in declared.measures})
            answers = (", ".join(_measure_told(declared, one) for one in answered) if answered
                       else "no measure of the card (its covers name none)")
            return Gap("card_order", ORDER_BY_TOLD.format(by=_measure_told(declared, by), answers=answers, id=by),
                       said)
    else:
        right = turned
    if isinstance(limit, int) and not any(how.rows <= limit for _part, how in right):
        rows = min(how.rows for _part, how in right)
        return Gap("card_order", ORDER_LIMIT_TOLD.format(limit=limit, rows=rows), ORDER_LIMIT_SAID.format(limit=limit))
    return None


def _window_gap(env: ComposeEnv, declared: Declared, passed: list[Part], data: list[Part]) -> Gap | None:
    """window: a card that names a period is not answered with values read at this moment - unless it asks for the
    current value itself (statistic last) or for a forecast, whose period words say a horizon, not a read."""
    words = declared.window_words
    if (words is None or declared.card.get("statistic") == "last" or declared.form == "forecast"
            or not declared.demands("window") or declared.says_cannot(passed, "window")):
        return None
    now = [part for part in data if _values_now(env, part)]
    if not now:
        return None
    refs = [ref for part in now for ref in part.claim["source"]["result_refs"][:1]]
    what = (f"the {now[0].claim['kind']} claim over {refs[0]} reads" if len(now) == 1 and refs
            else f"{len(now)} claims ({', '.join(refs)}) read")
    return Gap("card_window", WINDOW_TOLD.format(words=json.dumps(words, ensure_ascii=False), what=what,
                                                 it="it" if len(now) == 1 else "them"),
               WINDOW_SAID.format(words=_plain(words) or "the period asked for"))


def _filter_gap(env: ComposeEnv, declared: Declared, passed: list[Part], data: list[Part]) -> Gap | None:
    """filter: some claim rests on a read a condition kept part of (or none passed)."""
    if not declared.filters or not declared.demands("filter") or declared.says_cannot(passed, "filter"):
        return None
    if any(_kept_by_condition(env, part) for part in data):
        return None
    return Gap("card_filter", FILTER_TOLD.format(conditions=_conditions_told(declared)), FILTER_SAID)


def _derived_gap(env: ComposeEnv, declared: Declared, passed: list[Part], data: list[Part]) -> Gap | None:
    """derived: a value computed from two measures, or for growth and per_day a change."""
    derived = declared.derived
    if derived is None or not declared.demands("derived") or declared.says_cannot(passed, "derived"):
        return None
    change = derived.get("op") in ("growth", "per_day")
    if any((_changes(env, part) if change else _computes(env, part)) for part in data):
        return None
    told_words = _derived_words(declared, person=False)
    said = DERIVED_PERSON.format(derived=_upper(_derived_words(declared, person=True)))
    if change:
        return Gap("card_derived", CHANGE_TOLD.format(derived=told_words), said)
    operands = " and ".join(_measure_told(declared, derived.get(key)) for key in ("a", "b")
                            if derived.get(key) is not None)
    return Gap("card_derived", DERIVED_TOLD.format(derived=told_words, operands=operands, op=derived.get("op")), said)


def _group_gap(env: ComposeEnv, declared: Declared, passed: list[Part], data: list[Part]) -> Gap | None:
    """group_by (or the form group): figures per group."""
    group = declared.group_by
    asked = (group is not None and declared.demands("group_by")) or (
        group is None and declared.form == "group" and declared.demands("form"))
    if not asked or declared.says_cannot(passed, "group_by") or declared.says_cannot(passed, "form"):
        return None
    if any(_groups(env, part) for part in data):
        return None
    by = _plain(group)
    return Gap("card_group", GROUP_TOLD.format(group=json.dumps(group or "group", ensure_ascii=False)),
               GROUP_SAID.format(by=f" (by {by})" if by else ""))


#: What each form demands of the answer's data claims; forms not named here are answered by the other items.
FORM_GIVEN = {
    "count": lambda env, data: any(part.claim["kind"] in ("count", "none_passed", "absence") for part in data),
    "forecast": lambda env, data: any(_forecasts(env, part) for part in data),
    "trend": lambda env, data: any(_develops(env, part) for part in data),
    "compare": _sides_given,
    "ranking": lambda env, data: any(_ordered(env, part) is not None for part in data),
}


def _form_gap(env: ComposeEnv, declared: Declared, passed: list[Part], data: list[Part]) -> Gap | None:
    """form: the kind of claim the form needs (a ranking is checked by order when the card has one)."""
    form = declared.form
    given = FORM_GIVEN.get(form)
    if (given is None or (form == "ranking" and declared.order is not None) or not declared.demands("form")
            or declared.says_cannot(passed, "form") or given(env, data)):
        return None
    return Gap("card_form", FORM_TOLD[form], FORM_SAID[form])


def _measure_gaps(declared: Declared, passed: list[Part]) -> list[Gap]:
    """Each measure of the card is in the covers of a claim that reads it, or of one saying why it cannot."""
    if declared.programmatic:
        return []
    covered: set[str] = set()
    for part in passed:
        if part.claim["kind"] not in NO_MEASURE:
            covered |= declared.covers_of(part)
    return [Gap("card_measure", MEASURE_TOLD.format(id=ident, words=json.dumps(words, ensure_ascii=False)),
                MEASURE_SAID.format(words=_upper(_plain(words) or "A quantity asked for")))
            for ident, words in declared.measures.items() if ident not in covered and declared.demands(ident)]


def card_gaps(env: ComposeEnv, passed: list[Part]) -> list[Gap]:
    """What an answer of these verified parts leaves out of the card declared before reading, by structure; [] without
    a card, and for a card of a question answered from the manual or outside the monitored data."""
    declared = env.declared
    if not isinstance(declared, Declared) or declared.form in NOT_ASKED_OF_DATA:
        return []
    data = [part for part in passed if part.claim["kind"] not in NOT_DATA]
    checks = (_order_gap, _window_gap, _filter_gap, _derived_gap, _group_gap, _form_gap)
    gaps = [gap for check in checks if (gap := check(env, declared, passed, data)) is not None]
    gaps += _measure_gaps(declared, passed)
    return gaps[:MAX_CARD_GAPS]


def off_card(env: ComposeEnv | None, part: Part) -> bool:
    """A part ranking by another measure than the card's order: it answers another question, so a repair that gives
    the card's ranking need not keep it beside."""
    declared = env.declared if env is not None else None
    if not isinstance(declared, Declared) or declared.order is None or not declared.demands("order"):
        return False
    by = declared.order.get("by")
    return by in declared.measures and _ordered(env, part) is not None and by not in declared.covers_of(part)


__all__ = ["CARD_ITEMS", "Declared", "Drafted", "card_gaps", "off_card"]
