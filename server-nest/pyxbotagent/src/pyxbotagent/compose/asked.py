"""Whether an answer gives what was asked, not only whether each claim is true: the ask the model restated
(compose_answer's asked), the objects named this turn and the classes and platforms the sentence names. A gap
sends the model back once; one that stays is said to the person in plain words."""

from __future__ import annotations

from dataclasses import dataclass, replace
import re
from typing import Any, Callable, Iterable

from ..core.context import CallContext
from ..core.errors import Refusal
from ..core.ids import is_ref, refs_in
from ..core.parts import SET_NOTE
from ..core.protocols import RefStore
from ..core.refs import ObjectRef, Result, Selection
from ..core.scope_ask import ScopeAsk, family_left_unread
from ..core.units import printable_unit
from ..core.words import MIN_FOLDED_CHARS, measure_covers, positions, same_word, says, words_of
from .base import (CONCEPT_LIMIT, READ_WORDS, ComposeEnv, Composed, Part, SeenRefusal, answered_before,
                   checked_read, leave_out_earlier, own_selection)
from .names import merge_views
from .evidence import (_TOOL_EVIDENCE, EVIDENCE_TYPES, complete_selection_table, evidence_parts, evidence_unmet,
                       rule_reads_alone, sentence_concepts_unshown, table_lists)
from .review import (STATE_FORMS, STATE_SAID, STATE_VERBS, UNPUBLISHED_SAID, UNPUBLISHED_TOLD, _grains as _set_grains,
                     _kept_to, _state_words, state_unmet)
from .tables import rows_of

#: The forms of an ask the model may state (compose_answer's asked[].form).
FORMS = ("contents", "which", "compare", "yes_no", "forecast", "course", "state", "priority", "total", "count",
         "value", "other")
#: Forms that are an operation over a quantity the model may name.
OPERATIONS = ("total", "count", "value")
#: The longest quantity kept of an ask: a table's list of measures with its window and order fits.
MAX_QUANTITY_CHARS = 200
#: At most this many parts of one ask are checked, and this many gaps told.
MAX_ASKED = 4
MAX_GAPS = 6
#: Claim kinds that answer nothing about the data by themselves.
NOT_DATA = frozenset({"question", "unavailable", "about", "doc_answer"})
#: Claim kinds drawn as a set of rows.
SET_KINDS = frozenset({"count", "ranking", "relation", "existence", "none_passed", "distribution", "absence"})
#: Reads of what one thing holds: tool -> the operations that read it (None: any).
CONTENTS_READS: dict[str, tuple[str, ...] | None] = {
    "reports": ("detail",), "custom_groups": ("detail", "members"), "tags": ("items",), "read_properties": None,
    "relations": None, "list_objects": None,
}
#: Arguments that narrow a read: a count over such a read decides a yes or a no.
NARROWING_ARGS = ("filter", "filters", "conditions", "schedule", "severity", "name_contains", "category", "ordering",
                  "level", "class", "platform", "kind", "name_op", "report", "group", "tag", "query")
SEARCH_TOOLS = frozenset({"search_objects", "find_by_address", "narrow_selection", "combine_selections"})
STATE_READS = frozenset({"health", "alerts_active", "alert_events", "advisor"})
#: Worst first, for "what first".
STATE_RANK = {"error": 0, "critical": 0, "down": 0, "warning": 1, "unknown": 2, "ignored": 3, "ok": 4}
#: A requested extreme is answered only by the matching top/bottom-one ordering.
METRIC_EXTREMES = {"asc": frozenset({"smallest", "minimum", "lowest"}),
                   "desc": frozenset({"largest", "maximum", "highest"})}
#: What to do for each form, as the model reads it.
TOLD = {
    "contents": "no draft shows what {x} holds: read it whole (reports or custom_groups op detail or members, "
                "relations children, list_objects under it) and draft over that read",
    "which": "no draft names which ones: draft a count over the listing or filter that holds them, or none_passed "
             "when none is",
    "compare": "{x} has no value in the drafts: read it the same way as the other side, or say why it cannot be read",
    "yes_no": "no draft decides yes or no: apply the condition with the tool that can (a filter, a schedule, a "
              "state) and draft over that result, or none_passed when nothing passed",
    "forecast": "no draft gives a forecast or the fill now of {x}: read capacity_forecast, or the configuration "
                "properties its note names",
    "course": "no chart is drawn: read the course with read_series (named objects or a held set of up to 50), or "
              "say why it cannot be drawn",
    "state": "no draft gives the state of {x}: read health (and alerts_active) for it and draft state",
    "priority": "nothing says what needs attention first: read health and alerts_active and draft over them",
}
#: Told for a top N declared as priority whose ranking was not judged by the quantity asked.
RANKED_PRIORITY_TOLD = ("a top N is answered by a ranking by {quantity}: if the ranking drafted ranks by it, send the "
                        "same drafts again; if not, rank by that measure and draft the ranking over it. Read no "
                        "health or alerts_active for a top N: they are only for what needs attention first")
#: What the person reads for a gap that stays.
SAID = {
    "contents": "What {x} holds is not shown here.",
    "which": "Which ones are not named here.",
    "compare": "{x} has no value here, so the comparison is not complete.",
    "yes_no": "Nothing read here says yes or no; what was read is shown.",
    "forecast": "Neither a forecast nor the current fill of {x} was read.",
    "course": "No chart could be drawn for this.",
    "state": "The state of {x} was not read.",
    "priority": "What needs attention first was not read.",
}
#: What the person reads when the gap names no object the turn holds.
SAID_UNNAMED = {
    "contents": "The contents asked for are not shown here.",
    "compare": "A side of the comparison has no value here, so it is not complete.",
    "forecast": "Neither a forecast nor the current fill was read.",
    "state": "The state asked for was not read.",
}
NAMED_TOLD = "{x} was named by the person, and no draft answers for it"
NAMED_SAID = "{x} was found but not answered"
#: An object this turn's search found by the whole name the sentence says, though the call kept none of it.
FOUND_TOLD = ("the person named {x}, which XorMon holds as an object of that exact name (this turn's search found it "
              "but kept none), and no draft is about it: a read of every object of its platform or kind is not what "
              "is under it. Find it with search_objects for the name and no scope, read what the sentence asks of it "
              "or under it (list_objects with container_ref), and draft over that read")
#: How a search said it matched a whole name.
_WHOLE_NAME_MATCHES = frozenset({"exact name", "the whole name the user's sentence says"})
PICKED_TOLD = ("{x} was picked in the editor for this sentence, and no draft answers for it: read what the sentence "
               "asks of it and draft over that read, or say why it cannot be read")
PICKED_SAID = "Nothing here was read for {x}."
SCOPE_TOLD = ("the person named {label} ({as_} {key}) and no draft is about it: the drafts hold objects outside "
              "it, so no filter of them can be for it. Read {label} itself (the tool's class or platform "
              "argument, with the kind the question asks for among the ones it records) and draft over that result, "
              "or ask which is meant; none_passed only over that read")
SCOPE_SAID = "None of what is shown here is for {label}."
SCOPE_RELATION_TOLD = ("the person named {label} ({as_} {key}), which records no {kinds}: the {kinds} asked are the "
                       "ones related to the {label} object they named. Find it by its name (search_objects with no "
                       "scope) and read relations from it (direction children, kind {kind}, depth 4; code reads NG's "
                       "maps where its relations do not reach), then draft over that read, or unavailable with the "
                       "reason it refuses; a list of every {kind} is no answer")
FAMILY_TOLD = ("the person named {label}, and NG gives that name to more than the drafts are about: they leave out "
               "{left}. Read {them} too ({reads}) the way the drafts' reads were made: combine sets with "
               "combine_selections op union and draft over the union, or draft a measure read over each beside the "
               "others; else say in the answer why it cannot be read")
FAMILY_COUNTED = "; a read made with count_only has no set to combine, so list it again without count_only"
FAMILY_SAID = "{left} are not in this answer."
# ref origins counted as named or picked this turn
_FOUND_BY_WORDS = ("named", "address")
_PICKED = ("picked", "corrected")


@dataclass(frozen=True)
class Gap:
    """What an answer leaves out: its form, what the model is told, and what the person reads if it stays."""

    form: str
    told: str
    said: str
    #: The object the gap is about, when it is one.
    about: str | None = None


@dataclass(frozen=True)
class ScopeWord:
    """A class or platform the person's sentence names, as NG's vocabulary reads it (never a pattern)."""

    word: str
    as_: str
    label: str
    class_: str | None
    platforms: tuple[str, ...]


def asked_of(value: Any, env: ComposeEnv | None = None) -> list[dict[str, Any]]:
    """The model's statement of the ask, kept to the closed list; anything else in it is dropped, and with `env`
    so is a ref the turn does not hold."""
    if not isinstance(value, list):
        return []
    out = []
    for item in value[:MAX_ASKED]:
        if not isinstance(item, dict) or item.get("form") not in FORMS:
            continue
        about = [ref for ref in about_refs(item) if env is None or _holds(env, ref)]
        kept: dict[str, Any] = {"form": item["form"], "about": about}
        quantity = " ".join(str(item.get("quantity") or "").split())[:MAX_QUANTITY_CHARS]
        if quantity and words_of(quantity):
            kept["quantity"] = quantity
        if item.get("evidence") in EVIDENCE_TYPES:
            kept["evidence"] = item["evidence"]
        state = " ".join(str(item.get("in_state") or "").split())[:MAX_QUANTITY_CHARS]
        if state and words_of(state):
            kept["in_state"] = state
        out.append(kept)
    return out


def about_refs(item: Any) -> list[str]:
    """The o_/s_ refs one restated part is about, each once; any other word in its about is dropped."""
    about = item.get("about") if isinstance(item, dict) else None
    return list(dict.fromkeys(str(ref) for ref in about or [] if is_ref(ref, "o", "s")))


def _holds(env: ComposeEnv, ref: str) -> bool:
    try:
        if is_ref(ref, "o"):
            env.store.get_object_ref(env.ctx, ref)
        else:
            env.store.get_selection(env.ctx, ref)
    except Refusal:
        return False
    return True


# ----------------------------------------------------------------------------- what the parts read and answer

def _passed(composed: Composed) -> list[Part]:
    return [part for part in composed.parts if part.claim["verification"]["passed"]
            and part.claim["kind"] != "question"]


def _reads(env: ComposeEnv, part: Part) -> list[tuple[Result, Any]]:
    out = []
    for ref in part.claim["source"]["result_refs"]:
        read = checked_read(env, ref)
        if not isinstance(read, Refusal):
            out.append(read)
    return out


def _op(result: Result) -> str | None:
    args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
    return str(args["op"]) if isinstance(args.get("op"), str) else None


def _answers(env: ComposeEnv, part: Part) -> set[str]:
    """The objects and sets a part answers for: its subject, what it covers, and the rows of a table it draws."""
    claim = part.claim
    subject = claim.get("subject") or {}
    found = set(subject.get("object_refs") or []) | set(part.covers)
    if subject.get("selection_ref"):
        found.add(str(subject["selection_ref"]))
    if claim["kind"] in ("count", "ranking", "relation", "comparison", "distribution"):
        for result, data in _reads(env, part):
            found |= {str(row["object_ref"]) for row in rows_of(data) if is_ref(row.get("object_ref"), "o")}
            if result.subject.selection_ref:
                found.add(result.subject.selection_ref)
    return found


def _touches(env: ComposeEnv, part: Part) -> set[str]:
    """What a part answers, plus what its reads were about (the host whose children were listed)."""
    found = _answers(env, part)
    for result, _data in _reads(env, part):
        found |= set(result.subject.object_refs)
        found |= {ref for ref in refs_in(result.recipe.args) if is_ref(ref, "o", "s")}
        # An aggregate keeps the pre-filter subject separately from its exact measured selection.
        found |= {ref for ref in refs_in(result.summary.get("task", {})) if is_ref(ref, "o", "s")}
        if result.tool == "narrow_selection":
            found |= _narrowed_from(env, result)
    return found


def _narrowed_from(env: ComposeEnv, result: Result) -> set[str]:
    """What the set a narrowing kept part of was read about: the VMs of a host kept to a state are still the host's."""
    found: set[str] = set()
    todo = [ref for ref in refs_in(result.recipe.args) if is_ref(ref, "s")]
    while todo:
        try:
            source = env.store.get_selection(env.ctx, todo.pop())
        except Refusal:
            continue
        more = {ref for ref in refs_in(source.recipe.args) if is_ref(ref, "o", "s")} - found
        found |= more
        if source.recipe.tool == "narrow_selection":
            todo += [ref for ref in more if is_ref(ref, "s")]
    return found


#: Words a quantity is said with that name nothing of it ("speed of the fans").
_LINK_WORDS = frozenset({"of", "the"})


def _within(some: list[str], other: list[str]) -> bool:
    return all(any(same_word(one, word) for word in other) for one in some)


def _refuses(env: ComposeEnv, part: Part, item: dict[str, Any]) -> bool:
    """An unavailable claim says why the ask cannot be read; a catalogue gap only for the quantity it names: the
    concept the catalogue reads the asked words as, else the gap's own words in any order and number."""
    if part.claim["kind"] != "unavailable":
        return False
    quantity = str(item.get("quantity") or "")
    asked = [word for word in words_of(quantity) if word not in _LINK_WORDS]
    if not part.limits or not asked:
        return True
    concepts = {one.removeprefix(CONCEPT_LIMIT) for one in part.limits if one.startswith(CONCEPT_LIMIT)}
    named = getattr(env.catalog, "concepts_named", None)
    if named is not None and concepts & set(named(quantity)):
        return True
    return any((said := [word for word in words_of(one) if word not in _LINK_WORDS])
               and (_within(said, asked) or _within(asked, said))
               for one in part.limits if not one.startswith(CONCEPT_LIMIT))


def _relevant(env: ComposeEnv, parts: list[Part], about: list[str]) -> list[Part]:
    if not about:
        return parts
    wanted = set(about)
    return [part for part in parts if _touches(env, part) & wanted or _ranked_one_about(env, part, about)]


def _name(env: ComposeEnv, ref: str) -> str | None:
    """The object's own name; None for a set or a ref not held, so no badge says 'it' or 'the set'."""
    if not is_ref(ref, "o"):
        return None
    try:
        return env.store.get_object_ref(env.ctx, ref).name or None
    except Refusal:
        return None


def _said(form: str, name: str | None) -> str:
    return SAID[form].format(x=name) if name or form not in SAID_UNNAMED else SAID_UNNAMED[form]


def _narrowed(result: Result, data: Any) -> bool:
    """A read of only what was asked: filtered, ranked, searched, kept to a scope or a name, or found nothing."""
    summary = result.summary if isinstance(result.summary, dict) else {}
    args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
    scopes = [one for one in _scope_of(args)[1:] if one]
    return (result.narrowed is not None or bool(summary.get("filters_applied")) or result.tool in SEARCH_TOOLS
            or any(args.get(key) not in (None, "", [], {}) for key in NARROWING_ARGS)
            or any(value not in (None, "", [], {}) for scope in scopes for value in scope.values())
            or not rows_of(data))


def _deciding(env: ComposeEnv, part: Part) -> bool:
    kind = part.claim["kind"]
    if kind in ("none_passed", "state", "comparison", "value", "property", "absence", "recommendation",
                "relation", "existence"):
        return True
    if kind == "forecast":
        return _forecast_given(part)
    if kind in ("count", "ranking"):
        # a count of states (health by state, alerts firing now) says whether anything is in trouble
        return any(_narrowed(result, data) or result.tool in STATE_READS for result, data in _reads(env, part))
    return False


def _forecast_ranked(env: ComposeEnv, part: Part) -> bool:
    """A passed ranking of NG's capacity forecast says what fills first and each one's forecast."""
    return (part.claim["kind"] == "ranking" and part.claim["verification"]["passed"]
            and any(result.tool == "capacity_forecast" for result, _data in _reads(env, part)))


def _forecast_given(part: Part) -> bool:
    """A forecast part says when a level is reached - in days, or beyond NG's horizon ('more than 365 days', its
    threshold kept) - or a predicted value, or the capacity now beside why NG forecasts nothing."""
    claim = part.claim
    return (claim.get("days_to_threshold") is not None or claim.get("threshold") is not None
            or claim.get("predicted") is not None or bool(claim.get("capacity_now")))


def _reads_contents(env: ComposeEnv, part: Part) -> bool:
    for result, _data in _reads(env, part)[:1]:
        ops = CONTENTS_READS.get(result.tool, ())
        if result.tool not in CONTENTS_READS or (ops is not None and _op(result) not in ops):
            continue
        args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
        if result.tool == "relations" and args.get("direction") in ("parents", "ancestry"):
            continue
        scope = args.get("scope") if isinstance(args.get("scope"), dict) else {}
        if result.tool == "list_objects" and not scope.get("container_ref"):
            continue
        return True
    return False


# ----------------------------------------------------------------------------- one check per form

def _selection_contents(env: ComposeEnv, part: Part, item: dict[str, Any]) -> bool:
    """A held selection's own full table gives its contents, with all requested recorded columns."""
    about = item["about"]
    reads = _reads(env, part)
    if not about or not reads:
        return False
    result, data = reads[0]
    if not complete_selection_table(env, result, data, part, about):
        return False
    if result.summary.get("task_complete") is False:
        return False
    sources = result.summary.get("sources") or []
    shown = {one.get("key") for one in (part.config or {}).get("columns", []) if one.get("show") != "export"}
    if any(one.get("column") not in shown for one in sources):
        return False
    # Bind quantity words already understood through held metadata to displayed columns.
    # Do not invent property meanings from the person's prose.
    words = words_of(item.get("quantity"))
    known = set().union(*(one.covers(words) for one in _known_measures(env, part)))
    given = set().union(*(measure_covers(one.key, one.label, None, words)
                          for one in result.columns if one.key in shown))
    for source in sources:
        named = _named_measure(env, source.get("measure_ref"))
        if named is not None:
            given.update(named.covers(words))
    return known <= given


def _record_contents(env: ComposeEnv, part: Part, item: dict[str, Any]) -> bool:
    """A complete visible configuration table lists the records it actually read.

    A group's rule count is not its rules, object membership or evaluation history.
    """
    reads = _reads(env, part)
    if (not reads or part.block != "table" or part.claim["kind"] != "count"
            or not part.claim.get("verification", {}).get("passed")):
        return False
    result, data = reads[0]
    if result.tool != "alert_rules" or not result.complete or item.get("about"):
        return False
    row_kind = result.summary.get("row_kind")
    if row_kind not in ("group", "rule") or len(rows_of(data)) != result.row_count or not result.row_count:
        return False
    words = set(words_of(item.get("quantity")))
    if not words or not measure_covers(row_kind, None, None, words):
        return False
    # A configuration listing does not establish a requested filtered subset.
    if words & {"disabled", "enabled", "triggered", "monitoring", "members", "objects", "devices"}:
        return False
    shown = {one.get("key") for one in (part.config or {}).get("columns", []) if one.get("show") != "export"}
    if not {one.key for one in result.columns} <= shown:
        return False
    allowed = {"alert", "alerts", "ng", "configured", "configuration", "the", "and", "their", "what", "show", "list"}
    allowed.update(measure_covers(row_kind, None, None, words))
    # The tool's own coverage explanation is displayed with these records.
    if result.summary.get("rule_coverage") and result.summary.get("set_note"):
        allowed.update({"coverage", "limits", "limit", "explain"})
    return words <= allowed


def _changes_contents(env: ComposeEnv, part: Part, item: dict[str, Any]) -> bool:
    """With recorded changes asked, the Change Tracker's whole read of exactly the held set shows what it holds."""
    about = item["about"]
    reads = _reads(env, part)
    if (item.get("evidence") != "config_changes" or not about or not reads
            or not part.claim.get("verification", {}).get("passed")):
        return False
    result, _data = reads[0]
    if result.tool != "configuration_changes" or not result.complete:
        return False
    subject = result.subject
    read_for = [subject.selection_ref] if subject.selection_ref else list(subject.object_refs)
    held = _items_of(env, read_for) if read_for else frozenset()
    return bool(held) and held == _items_of(env, about)


#: The columns of a capacity table ranked by a role of capacity itself.
_CAPACITY_ROLES = frozenset({"total", "used", "free"})


def _read_measure(result: Result, column: Any) -> str | None:
    """The measure ref a read's ranked column holds: a metric read's own, a table column's source; None for a column
    no one measure fills (a computed column)."""
    if result.tool == "read_metrics":
        ref = result.recipe.args.get("measure_ref")
        return ref if ref else (result.subject.measure_refs[0] if len(result.subject.measure_refs) == 1 else None)
    return next((one.get("measure_ref") for one in result.summary.get("sources") or []
                 if isinstance(one, dict) and one.get("column") == column and one.get("measure_ref")), None)


def _computed_column(result: Result, column: str) -> bool:
    """A column the read computed from its other columns (a share of capacity, a ratio of two measures)."""
    derived = result.recipe.args.get("derived") or []
    at = int(column.split("_")[1]) - 1 if column.startswith("derived_") and column[8:].isdigit() else -1
    return 0 <= at < len(derived) and isinstance(derived[at], dict)


def _metric_priority(env: ComposeEnv, part: Part, item: dict[str, Any]) -> bool:
    """A metric (or property) priority answered by a ranking of that very read: NG ordered it the way the ranking
    says, the ranked column is shown, and it holds the measure the ranking names (or what the read computed). The
    words the model declared are its own reading of the sentence and are never matched here (Lukáš 11 Oct)."""
    if item.get("evidence") not in ("metric", "property") or not part.claim.get("verification", {}).get("passed"):
        return False
    card = _ranked_one_read(env, part)
    if card is not None:
        # the card of a complete top-one read ranked by its value is that ranking's first
        ordering = card[0].recipe.args.get("ordering") or {}
        named = _named_measure(env, _read_measure(card[0], "value"))
        return (ordering.get("by") in (None, "value") and named is not None
                and part.claim.get("measure_ref") == named.ref)
    if part.claim["kind"] != "ranking" or part.block != "table":
        return False
    reads = _reads(env, part)
    if not reads or reads[0][0].tool not in ("read_metrics", "read_table", "read_capacity_table"):
        return False
    result, _data = reads[0]
    ordering = result.recipe.args.get("ordering") or result.recipe.args.get("order_by") or {}
    if (ordering.get("direction") not in ("asc", "desc")
            or (part.claim.get("order") or {}).get("direction") != ordering["direction"]):
        return False
    shown = {one.get("key") for one in (part.config or {}).get("columns", []) if one.get("show") != "export"}
    # a table ranks by one of its columns: that column's measure is the one ranked
    column = "value" if result.tool == "read_metrics" else ordering.get("column")
    if column not in shown:
        return False
    if result.tool == "read_capacity_table":
        return str(column) in _CAPACITY_ROLES or _computed_column(result, str(column))
    if result.tool == "read_table" and _computed_column(result, str(column)):
        return True
    named = _named_measure(env, _read_measure(result, column))
    return (named is not None and named.measure_kind in ("metric", "property")
            and part.claim.get("measure_ref") == named.ref)


def _metric_quantity_matches(env: ComposeEnv, part: Part, item: dict[str, Any],
                             result: Result, data: Any, ref: str | None = None) -> bool:
    """The primary metric, freshness and row-bound subject words must cover the whole requested quantity."""
    if ref is None:
        ref = result.recipe.args.get("measure_ref")
        if not ref and len(result.subject.measure_refs) == 1:
            ref = result.subject.measure_refs[0]
    named = _named_measure(env, ref)
    if (named is None or named.measure_kind not in ("metric", "property")
            or part.claim.get("measure_ref") != named.ref):
        return False
    words = set(words_of(item.get("quantity")))
    metric_words = measure_covers(named.key, named.label, None, words)
    extremes = (words - metric_words) & set().union(*METRIC_EXTREMES.values())
    ordering = result.recipe.args.get("ordering") or result.recipe.args.get("order_by") or {}
    if extremes and (ordering.get("limit") != 1
                     or not extremes <= METRIC_EXTREMES.get(ordering.get("direction"), frozenset())):
        return False
    latest = words & {"current", "latest"}
    if latest and (result.window is None or result.window.kind != "latest" or result.values_mode != "last"):
        return False
    # The model may restate both the quantity and its subject. Only vocabulary
    # actually bound to every row in the primary read can be separated from it.
    rows = rows_of(data)
    grains = {(row.get("platform") or row.get("hw_type"), row.get("kind") or row.get("subsystem"))
              for row in rows}
    subject_words = set()
    if grains and all(platform and kind for platform, kind in grains):
        # Discovery may have hidden a platform word from env.named because an object wears that name.
        # NG's actual row metadata still binds subject vocabulary, but every row must support each word.
        row_words = []
        for platform, kind in grains:
            class_ = env.names.class_of(platform)
            row_words.append(set().union(*(measure_covers(key, label, None, words) for key, label in (
                (platform, env.names.platform_label(platform)), (kind, env.names.kind_label(platform, kind)),
                (class_, env.names.class_label(class_))))))
        stated = set().union(*(measure_covers(word.word, word.label, None, words) for word in env.named))
        subject_words.update(set.intersection(*row_words) - stated)
        for word in env.named:
            if (word.as_ == "platform" and all(platform in word.platforms for platform, _kind in grains)
                    or word.as_ == "kind" and all(kind == word.kind or (platform, kind) in word.named_kinds
                                                  for platform, kind in grains)
                    or word.as_ == "class" and word.class_
                    and all(env.names.class_of(platform) == word.class_ for platform, _kind in grains)):
                subject_words.update(measure_covers(word.word, word.label, None, words))
    quantity = words - latest - extremes - subject_words - {"of", "the", "for", "by"}
    # A documented unit may qualify the metric; its key or label can also be a unit's name.
    unit_words = measure_covers(named.unit, printable_unit(named.unit), None, quantity)
    metric_words = measure_covers(named.key, named.label, None, quantity)
    quantity -= unit_words - metric_words
    return bool(quantity) and quantity <= named.covers(list(quantity))


def _covered(env: ComposeEnv, form: str, parts: list[Part], item: dict[str, Any] | None = None) -> bool:
    data = [part for part in parts if part.claim["kind"] not in NOT_DATA]
    if form == "contents":
        if (item is not None and not item.get("about") and item.get("evidence") in ("metric", "property")
                and any(part.block == "table" for part in data)):
            return True  # the contents of nothing named, over a table of measures: the evidence check judges it
        if (item is not None and not item.get("about") and item.get("evidence") is None
                and any(_measures_of_the_kinds_named(env, part) for part in data)):
            return True  # live 11 Oct: "all storage pools with capacity" declared no evidence over the pools' table
        return any(_reads_contents(env, part)
                   or (item is not None and (_selection_contents(env, part, item) or _record_contents(env, part, item)
                                             or _changes_contents(env, part, item)))
                   for part in data) or (item is not None and _shows_listed_under(env, data, item["about"]))
    if form == "which":
        # a table of a property over a set names every object it holds
        return any(part.claim["kind"] in SET_KINDS - {"existence"} or _state_names_parts(part)
                   or _names_the_one(env, part) or (item is not None and _names_ranked_one(env, part, item))
                   or (part.claim["kind"] == "property" and part.block == "table")
                   for part in data)
    if form == "yes_no":
        return any(_deciding(env, part) for part in data)
    if form == "forecast":
        return any((part.claim["kind"] == "forecast" and _forecast_given(part))
                   or part.claim["kind"] in ("value", "property") or _forecast_ranked(env, part) for part in data)
    if form == "course":
        return any(part.block == "timeseries" for part in data)
    if form == "priority" and item is not None and any(_metric_priority(env, part, item) for part in data):
        return True
    if form == "priority" and any(_forecast_ranked(env, part) for part in data):
        return True
    if form in ("state", "priority"):
        return any(part.claim["kind"] == "state"
                   or (part.claim["kind"] in ("count", "ranking", "none_passed", "absence")
                       and any(result.tool in STATE_READS for result, _data in _reads(env, part)))
                   for part in data)
    return True


def _ranked_one_read(env: ComposeEnv, part: Part) -> tuple[Result, Any] | None:
    """A verified named card for the sole row of a complete top/bottom-one metric read."""
    if (part.claim["kind"] != "value" or part.block != "value"
            or not part.claim.get("verification", {}).get("passed")):
        return None
    reads = _reads(env, part)
    if not reads or reads[0][0].tool != "read_metrics":
        return None
    result, data = reads[0]
    ordering = result.recipe.args.get("ordering") or {}
    rows = rows_of(data)
    shown = (part.config or {}).get("subject") or {}
    if (result.complete and ordering.get("limit") == 1 and ordering.get("direction") in ("asc", "desc")
            and result.row_count == len(rows) == 1 and bool(rows[0].get("item_id"))
            and shown.get("item_id") == rows[0]["item_id"] and bool(shown.get("label"))
            and shown.get("ref") in (part.claim.get("subject") or {}).get("object_refs", [])):
        return result, data
    return None


def _ranked_one_about(env: ComposeEnv, part: Part, about: list[str]) -> bool:
    """A scope ranking's output selection belongs only to its exact result and displayed singleton."""
    read = _ranked_one_read(env, part)
    if read is None:
        return False
    result, data = read
    for ref in about:
        if not is_ref(ref, "s"):
            continue
        try:
            selection = env.store.get_selection(env.ctx, ref)
        except Refusal:
            continue
        if (selection.result_ref == result.ref and selection.complete and selection.total_count == 1
                and selection.item_ids == [rows_of(data)[0]["item_id"]]):
            return True
    return False


def _names_ranked_one(env: ComposeEnv, part: Part, item: dict[str, Any]) -> bool:
    """The sole ranked row names the requested metric, direction and freshness."""
    read = _ranked_one_read(env, part)
    return read is not None and _metric_quantity_matches(env, part, item, *read)


def _names_the_one(env: ComposeEnv, part: Part) -> bool:
    """An existence over a read kept to one thing by its name (a report or a group read whole) names which one."""
    return part.claim["kind"] == "existence" and any(
        _narrowed(result, data) and len(rows_of(data)) == 1 for result, data in _reads(env, part))


def _state_names_parts(part: Part) -> bool:
    claim = part.claim
    return claim["kind"] == "state" and (bool(claim.get("parts")) or str(claim.get("state")).casefold() == "ok")


def _told_about(env: ComposeEnv, form: str, about: list[str]) -> Gap:
    objects = [ref for ref in about if is_ref(ref, "o")] or about
    name = _name(env, objects[0]) if objects else None
    told = TOLD[form].format(x=(f"{objects[0]} ({name})" if name else objects[0]) if objects else "what was asked")
    return Gap(form, told, _said(form, name), about=objects[0] if objects and not is_ref(objects[0], "o") else None)


def _sides_gaps(env: ComposeEnv, parts: list[Part], about: list[str]) -> list[Gap]:
    """compare: every side gets a value, a comparison, a property or a state; an absence alone is not a side."""
    sides = [ref for ref in about if is_ref(ref, "o")] or [one.ref for one in _named_this_turn(env)]
    if len(sides) < 2:
        return []
    answering = [part for part in parts if part.claim["kind"] not in NOT_DATA | {"absence", "none_passed"}]
    refused = {ref for part in parts if part.claim["kind"] == "unavailable" for ref in _answers(env, part)}
    covered = {ref for part in answering for ref in _answers(env, part)} | refused
    gaps = []
    for ref in sides:
        if ref not in covered:
            name = _name(env, ref)
            gaps.append(Gap("compare", TOLD["compare"].format(x=f"{ref} ({name})" if name else ref),
                            _said("compare", name), about=ref))
    return gaps


#: What the model is told when a health read of a set is answered without its verdict, and what the person reads.
VERDICT_TOLD = ("{x} read NG's health status of a set: whether anything is wrong is its verdict, one count draft over "
                "{x} (it names each device of the verdict once, with the states beside it)")
VERDICT_SAID = "Whether any device is in that state is not said here."
#: The asks a health read of a set answers with its verdict.
VERDICT_FORMS = ("yes_no", "priority", "which")


def _verdict_gaps(env: ComposeEnv, form: str, about: list[str], parts: list[Part]) -> list[Gap]:
    """An ask a set's health read answers by its verdict gets it, so a draft without it is sent back once."""
    if form not in VERDICT_FORMS or any(is_ref(ref, "o") for ref in about):
        return []
    reads = {result.ref for part in parts for result, _data in _reads(env, part) if result.tool == "health"
             and isinstance(result.summary, dict) and isinstance(result.summary.get("verdict"), dict)}
    said = {ref for part in parts if part.merge and part.merge[0] == "health_verdict"
            for ref in part.claim["source"]["result_refs"]}
    left = sorted(reads - said)
    return [Gap(form, VERDICT_TOLD.format(x=left[0]), VERDICT_SAID)] if left else []


def _concept_gaps(env: ComposeEnv, item: dict[str, Any], passed: list[Part]) -> list[Gap]:
    """A part answering the declared quantity from a key the catalogue does not read as it there (concept_check)."""
    from .concept_check import concept_gaps

    if not item.get("quantity"):
        return []
    return [Gap(item["form"], told, said) for told, said in concept_gaps(env, item, _relevant(env, passed,
                                                                                            item["about"]))]


def _state_gaps(env: ComposeEnv, item: dict[str, Any], passed: list[Part]) -> list[Gap]:
    if not item.get("in_state"):
        return []
    about = item["about"]
    parts = _about_set(env, passed, about) if item["form"] in OPERATIONS else _relevant(env, passed, about)
    from ..tools.aggregate import count_scope_of, matching_asks
    requests = asked_of(env.asked, env)

    def answers_this_task(part: Part) -> bool:
        for result, _data in _reads(env, part)[:1]:
            task = result.summary.get("task")
            if task and part.claim["kind"] == ("count" if task["operation"] == "count" else "value"):
                matched = matching_asks(requests, task, kind_labels=env.names.kinds,
                                        count_scope=count_scope_of(env.ctx, env.store, task))
                if len(matched) == 1 and requests[matched[0]] != item:
                    return False
        return True

    # A separately requested all-objects total is not an unfiltered substitute for the state count.
    parts = [part for part in parts if answers_this_task(part)]
    unmet = _state_unmet_of(env, item, [part for part in parts if part.claim["kind"] not in NOT_DATA],
                            [part for part in passed if part.claim["kind"] == "unavailable"])
    return [Gap("in_state", *unmet)] if unmet else []


#: Words that put what is asked against a number ('read IOPS above 100'): only what passes it is asked.
THRESHOLD_WORDS = (("above",), ("below",), ("over",), ("under",), ("exceeding",), ("exceeds",), ("exceed",),
                   ("exceeded",), ("more", "than"), ("less", "than"), ("greater", "than"), ("higher", "than"),
                   ("lower", "than"), ("fewer", "than"), ("at", "least"), ("at", "most"))
#: A threshold's number: digits, or digits with a size or rate unit written on ('2tb'), never a name ('3par') or a
#: period written on ('24h').
THRESHOLD_NUMBER = re.compile(r"\d+(?:kb|mb|gb|tb|pb|kib|mib|gib|tib|ms|iops)?")
#: Words after the number that make it a period, not a threshold ('over 7 days').
PERIOD_AFTER = frozenset({"second", "seconds", "minute", "minutes", "hour", "hours", "day", "days", "week", "weeks",
                          "month", "months", "year", "years", "ago"})
#: The forms whose objects are the ones passing a threshold the ask says.
THRESHOLD_FORMS = frozenset({"which", "count"})
CONDITION_TOLD = ("the person asked only for what is {said}, and no claim rests on a read that applied it: apply it "
                  "with the tool that can (read_metrics filter, read_table or read_capacity_table filter, list_objects "
                  "conditions, narrow_selection) and draft over that result, none_passed when nothing passes")
CONDITION_SAID = "The condition asked for ({said}) is not applied here."


def threshold_said(text: str | None) -> str | None:
    """The words of a threshold the text puts what it asks against ('above 100'); None when it says none."""
    words = words_of(text)
    for at in range(len(words)):
        for said in THRESHOLD_WORDS:
            end = at + len(said)
            if (tuple(words[at:end]) == said and end < len(words) and THRESHOLD_NUMBER.fullmatch(words[end])
                    and (end + 1 == len(words) or words[end + 1] not in PERIOD_AFTER)):
                return " ".join(words[at:end + 1])
    return None


def _applies_condition(env: ComposeEnv, part: Part) -> bool:
    """The part rests on a read sent a condition, a narrowing, or a set a condition kept; none passed says so too. A
    relation's own judgement of its rows is no condition."""
    from .declared import _conditioned, _kept_set, _sets_of  # it reads the parts through this module

    if part.claim["kind"] == "none_passed":
        return True
    for result, _data in _reads(env, part):
        args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
        summary = result.summary if isinstance(result.summary, dict) else {}
        if (_conditioned(result.tool, args) or result.tool == "narrow_selection"
                or any(summary.get(key) for key in ("filters_applied", "filter", "kept_by"))
                or any(_kept_set(env, ref) for ref in _sets_of(result))):
            return True
    return False


def _condition_unmet(env: ComposeEnv, said: str, parts: list[Part]) -> Gap | None:
    """A threshold asked and no part resting on a read that applied a condition, a forecast, or a refusal."""
    if getattr(env.declared, "filters", None):
        return None  # the question card states the condition and checks it
    if any(part.claim["kind"] in ("unavailable", "forecast") or _forecast_ranked(env, part)
           or _applies_condition(env, part) for part in parts):
        return None
    return Gap("condition", CONDITION_TOLD.format(said=said), CONDITION_SAID.format(said=said))


def _condition_gaps(env: ComposeEnv, item: dict[str, Any], passed: list[Part]) -> list[Gap]:
    """A which or count ask of the objects passing a threshold: some part applies it."""
    said = threshold_said(item.get("quantity")) or threshold_said(item.get("in_state"))
    if item["form"] not in THRESHOLD_FORMS or not said:
        return []
    parts = _relevant(env, passed, item["about"])
    parts += [part for part in _read_under(env, passed, item["about"]) if part not in parts]
    if not any(part.claim["kind"] not in NOT_DATA for part in parts):
        return []
    gap = _condition_unmet(env, said, parts)
    return [gap] if gap else []


def _sentence_condition_gaps(env: ComposeEnv, passed: list[Part]) -> list[Gap]:
    """No ask declared: a list or count of objects for a sentence asking only those passing a threshold applies it."""
    said = threshold_said(env.sentence)
    if not said or not any(part.claim["kind"] in ("count", "relation") for part in passed):
        return []
    gap = _condition_unmet(env, said, passed)
    return [gap] if gap else []


#: What the assistant is told when figures per parent take every child, whatever the state the person asked for.
PER_PARENT_STATE_TOLD = ("the person asked for the ones {state}, and the drafts {verb} every {kind} of each parent, "
                         "whatever its state: send the same aggregate_related call again with conditions {how} "
                         "(statistic count_where for a count), and draft over that result")
#: Reads whose refusal says NG does not publish the state of the children.
CHILD_STATE_READS = frozenset({"aggregate_related", "narrow_selection", "read_properties"})


def _children_of(env: ComposeEnv, result: Result) -> Selection | None:
    related = result.summary.get("related") if isinstance(result.summary, dict) else None
    ref = related.get("children_ref") if isinstance(related, dict) else None
    if not is_ref(ref, "s"):
        return None
    try:
        return env.store.get_selection(env.ctx, str(ref))
    except Refusal:
        return None


def _children_kept(env: ComposeEnv, result: Result, children: Selection, state: str) -> bool:
    """The children were narrowed, by this very read, with a condition that keeps them to the state."""
    conditions = result.recipe.args.get("conditions") if isinstance(result.recipe.args, dict) else None
    if not conditions:
        return False
    try:
        held = env.store.list_selections(env.ctx)
    except Refusal:
        return False
    return any(one.recipe.tool == "narrow_selection" and one.recipe.args.get("selection_ref") == children.ref
               and one.recipe.args.get("conditions") == conditions and _kept_to(env, one, state) for one in held)


def _child_conditions(env: ComposeEnv, children: Selection, state: str) -> str:
    said = []
    for platform, kind, held in _state_words(env, children, state):
        # one condition per kind, by the first of its state properties the catalog lists
        key, words = next(iter(held.items()))
        label = env.names.kind_label(platform, kind) or kind
        platform_label = env.names.platform_label(platform) or platform
        said.append(f"[{{key: {key!r}, op: 'eq', value: {state!r}}}] for {platform_label} {label} (NG writes it as "
                    f"{', '.join(sorted(words.written.values()))})")
    return "; ".join(dict.fromkeys(said))


def _child_state_unpublished(env: ComposeEnv, children: Selection) -> SeenRefusal | None:
    grains = set(_set_grains(env, children))
    return next((one for one in reversed(env.refusals) if one.tool in CHILD_STATE_READS
                 and one.code == "unknown_measure" and one.for_person
                 and {(str(platform or "").lower(), kind) for platform, kind in one.not_covered} & grains), None)


def _per_parent_state_unmet(env: ComposeEnv, item: dict[str, Any], part: Part, refused: list[Part]
                            ) -> tuple[str, str] | None:
    """Figures per parent over children whose kinds have the asked state, read without keeping them to it."""
    state = item["in_state"]
    verb, verbs = STATE_VERBS[item["form"]]
    for result, _data in _reads(env, part):
        children = _children_of(env, result) if result.tool == "aggregate_related" else None
        if children is None or not _state_words(env, children, state) or _children_kept(env, result, children, state):
            continue
        unpublished = _child_state_unpublished(env, children)
        if unpublished is not None:
            if any(one.claim.get("tool") == unpublished.tool and one.claim.get("reason_code") == unpublished.code
                   for one in refused):
                continue
            what = f"{children.ref} ({len(children.item_ids)} objects)"
            return (UNPUBLISHED_TOLD.format(what=what, verb=verb),
                    UNPUBLISHED_SAID.format(said=unpublished.message, verb=verbs))
        related = result.summary["related"]["children"]
        kind = related.get("label") or related.get("kind") or "child"
        return (PER_PARENT_STATE_TOLD.format(state=state, verb=verb, kind=kind,
                                             how=_child_conditions(env, children, state)),
                STATE_SAID.format(verb=verbs, state=state))
    return None


def _state_kept_by_children(env: ComposeEnv, part: Part, state: str) -> bool:
    """A per-parent part whose children's kinds carry the asked state is judged by its children, not its parents."""
    return _per_parent(env, part) and any(
        children is not None and bool(_state_words(env, children, state))
        for children in (_children_of(env, result) for result, _data in _reads(env, part)
                         if result.tool == "aggregate_related"))


def _state_unmet_of(env: ComposeEnv, item: dict[str, Any], data: list[Part], refused: list[Part]
                    ) -> tuple[str, str] | None:
    state = item.get("in_state")
    if not state or item["form"] not in STATE_FORMS:
        return None
    by_children = [part for part in data if _state_kept_by_children(env, part, state)]
    for part in by_children:
        unmet = _per_parent_state_unmet(env, item, part, refused)
        if unmet is not None:
            return unmet
    return state_unmet(env, item, [part for part in data if part not in by_children], refused)


def _property_subject_read(env: ComposeEnv, offered: Result, read: Result) -> bool:
    """A property read must cover the exact objects or scope whose metadata was empty."""
    wanted = offered.subject
    actual = read.subject
    refs = [*wanted.object_refs, *([wanted.selection_ref] if wanted.selection_ref else [])]
    if refs:
        asked = [_set_items(env, ref) for ref in refs]
        held = [_set_items(env, ref) for ref in [*actual.object_refs,
                *([actual.selection_ref] if actual.selection_ref else [])]]
        return (all(one is not None for one in asked) and bool(held)
                and set().union(*(one for one in asked if one is not None))
                <= set().union(*(one for one in held if one is not None)))
    if not wanted.scope:
        return False
    if actual.scope == wanted.scope:
        return True
    if actual.selection_ref:
        try:
            selected = env.store.get_selection(env.ctx, actual.selection_ref)
        except Refusal:
            return False
        return (selected.complete and selected.recipe.tool == "list_objects"
                and selected.recipe.args.get("scope") == wanted.scope
                and not selected.filters and selected.narrowed is None)
    return False


def _stored_property_gaps(env: ComposeEnv, item: dict[str, Any], parts: list[Part]) -> list[Gap]:
    """An empty metadata dictionary cannot settle an asked property value while stored values remain unread.

    The tool supplies the flag only when its existing read-all-properties fallback applies. Candidates and
    withheld metrics have different next steps. Matching reads must be complete and keep the same population.
    """
    if item["form"] not in ("value", "total", "compare", "which"):
        return []
    if any(_refuses(env, part, item) for part in parts):
        return []
    quantity = item.get("quantity")
    words = set(words_of(quantity))
    offers = {read.ref: read for part in parts for read, _ in _reads(env, part)}
    # A draft that omits the metadata absence (or mislabels it as unavailable) cannot hide an unread value.
    for ref in env.fresh_results:
        read = checked_read(env, ref)
        if not isinstance(read, Refusal) and read[0].tool == "capabilities":
            offers[ref] = read[0]
    for offer in offers.values():
        summary = offer.summary
        if (offer.tool != "capabilities" or not summary.get("stored_properties_unchecked")
                or summary.get("candidate_of") or summary.get("withheld")):
            continue
        refs = set(offer.subject.object_refs) | set(refs_in(offer.recipe.args))
        if offer.subject.selection_ref:
            refs.add(offer.subject.selection_ref)
        if item["about"] and not refs & set(item["about"]):
            continue  # a sibling's dictionary is not evidence about the requested objects
        query = set(words_of(offer.recipe.args.get("query")))
        if words and query and not query <= words:
            continue
        covered = False
        for given in parts:
            for read, _ in _reads(env, given):
                if (read.tool != "read_properties" or not read.complete
                        or not _property_subject_read(env, offer, read)):
                    continue
                args = read.recipe.args
                unfiltered = not args.get("properties") and not args.get("property_refs")
                own = _own_measure(env, given)
                if unfiltered or (words and own is not None and own.covers(list(words)) == frozenset(words)):
                    covered = True
        if not covered:
            what = quantity or "the requested properties"
            target = _what(env, item["about"])
            told = (f"Only metadata was checked for {what} of {target}; stored properties remain unread. "
                    "Call read_properties for the same objects, omitting properties and property_refs. "
                    "For a scope first list that exact scope and read its selection. Draft the returned "
                    "values or the read's scoped absence; do not infer no stored value from metadata.")
            return [Gap(item["form"], told, f"Stored values of {what} were not checked here.")]
    return []


#: The forms whose answer lists or counts objects, which keep the relation to what the ask names.
RELATION_FORMS = STATE_FORMS
RELATION_TOLD = ("the drafts list objects of kind {kinds} that are not read from {x}, so they drop the relation to it "
                 "the person asked about: read them from it (relations from {ref}, direction children, kind {kind}, "
                 "depth 4; code reads NG's maps where its relations do not reach) and draft over that read, or "
                 "unavailable with the reason it refuses")
RELATION_SAID = "What is listed here is not read as related to {name}."


def _listed_kinds(env: ComposeEnv, part: Part) -> set[str]:
    return {kind for _platform, kind in _grains(env, part) if kind}


def _measures_of_the_kinds_named(env: ComposeEnv, part: Part) -> bool:
    """A table of measures whose rows are of a kind each kind word of the sentence reads as, in NG's vocabulary: the
    contents of nothing named that it lists ('volumes in each pool' over the pools' own table is not)."""
    reads = _reads(env, part)[:1]
    if part.block != "table" or not reads or reads[0][0].tool not in _MEASURE_TABLES:
        return False
    read = _listed_kinds(env, part)
    words: dict[str, set[str]] = {}
    for one in env.named:
        if one.as_ == "kind" and one.kind:
            words.setdefault(one.word.casefold(), set()).add(one.kind)
    return bool(read) and all(kinds & read for kinds in words.values())


def _read_from_objects(env: ComposeEnv, part: Part) -> set[str]:
    """The objects a part's reads came from, followed back through the sets, reads and objects that led to them."""
    found: set[str] = set()
    todo: list[Any] = []
    for result, _data in _reads(env, part):
        todo += [*result.subject.object_refs, *refs_in(result.recipe.args), result.subject.selection_ref]
    seen: set[str] = set()
    while todo:
        ref = todo.pop()
        if not isinstance(ref, str) or ref in seen:
            continue
        seen.add(ref)
        try:
            if is_ref(ref, "o"):
                found.add(ref)
                todo.append(env.store.get_object_ref(env.ctx, ref).origin.from_ref)
            elif is_ref(ref, "s"):
                held = env.store.get_selection(env.ctx, ref)
                todo += [*refs_in(held.recipe.args), *held.origin.derived_from]
            elif is_ref(ref, "r"):
                read = env.store.get_result(env.ctx, ref)
                todo += [*read.subject.object_refs, *refs_in(read.recipe.args), read.subject.selection_ref]
        except Refusal:
            continue
    return found


def _aliases(env: ComposeEnv, obj: ObjectRef) -> set[str]:
    """Every ref the turn holds of the object: its views and other refs of the same NG item."""
    return next(({one.ref for one in refs} for refs in _objects(env.store.list_object_refs(env.ctx))
                 if any(one.ref == obj.ref for one in refs)), {obj.ref})


def _anchors(env: ComposeEnv, item: dict[str, Any]) -> list[ObjectRef]:
    """The objects the ask is about: its own refs, and those named this turn whose name its quantity says."""
    out: dict[str, ObjectRef] = {}
    for ref in item["about"]:
        if is_ref(ref, "o"):
            try:
                out[ref] = env.store.get_object_ref(env.ctx, ref)
            except Refusal:
                continue
    quantity = item.get("quantity")
    for obj in _named_this_turn(env) if quantity else []:
        if obj.name and says(quantity, obj.name):
            out.setdefault(obj.ref, obj)
    return list(out.values())


def _drops_object(env: ComposeEnv, item: dict[str, Any], part: Part) -> ObjectRef | None:
    """The object the ask is about that a list of another kind was not read from."""
    if item["form"] not in RELATION_FORMS or part.claim["kind"] not in SET_KINDS:
        return None
    kinds = _listed_kinds(env, part)
    anchors = [obj for obj in _anchors(env, item) if obj.kind not in kinds] if kinds else []
    if not anchors:
        return None
    read_from = _read_from_objects(env, part)
    return next((obj for obj in anchors if not _aliases(env, obj) & read_from), None)


def _drops_platform(env: ComposeEnv, item: dict[str, Any], part: Part) -> Any:
    """A platform the ask names that records none of the kinds a list holds, which the list was not read from."""
    quantity = item.get("quantity")
    if item["form"] not in RELATION_FORMS or part.claim["kind"] not in SET_KINDS or not quantity:
        return None
    kinds = _listed_kinds(env, part)
    platforms, _classes = _facts(env, part)
    for word in (env.named or []) if kinds else []:
        records = getattr(word, "records", ())
        if (word.as_ != "platform" or not records or not says(quantity, word.word) or set(word.platforms) & platforms
                or any(kind in kinds for _platform, kind, _label in records)):
            continue
        held = []
        for ref in _read_from_objects(env, part):
            try:
                held.append(env.store.get_object_ref(env.ctx, ref).platform)
            except Refusal:
                continue
        if not set(held) & set(word.platforms):
            return word
    return None


def _refused_for_anchor(env: ComposeEnv, item: dict[str, Any], passed: list[Part]) -> bool:
    """A refusal about the object the ask is about says why what relates to it cannot be read."""
    aliases = {ref for obj in _anchors(env, item) for ref in _aliases(env, obj)}
    return bool(aliases) and any(part.claim["kind"] == "unavailable" and _touches(env, part) & aliases
                                 for part in passed)


def _relation_gaps(env: ComposeEnv, item: dict[str, Any], passed: list[Part]) -> list[Gap]:
    """A list of a kind that drops the relation to the object the ask is about, when no part keeps it."""
    if item["form"] not in RELATION_FORMS:
        return []
    data = [part for part in passed if part.claim["kind"] not in NOT_DATA]
    for part in data:
        obj = _drops_object(env, item, part)
        if obj is None:
            continue
        if any(_read_from_objects(env, other) & _aliases(env, obj) for other in data):
            continue
        kinds = sorted(_listed_kinds(env, part))
        told = RELATION_TOLD.format(kinds=", ".join(kinds), x=f"{obj.ref} ({obj.name})", ref=obj.ref, kind=kinds[0])
        return [Gap(item["form"], told, RELATION_SAID.format(name=obj.name), about=obj.ref)]
    return []


def _named_listing(env: ComposeEnv, ref: Any) -> bool:
    """A listing of a platform or class the sentence names ('and Compellent'), never under one object."""
    try:
        held = env.store.get_selection(env.ctx, str(ref))
    except Refusal:
        return False
    args = held.recipe.args if isinstance(held.recipe.args, dict) else {}
    scope = args.get("scope") if isinstance(args.get("scope"), dict) else {}
    if held.recipe.tool != "list_objects" or scope.get("container_ref"):
        return False
    platforms = {str(one).lower() for one in ([scope["platform"]] if scope.get("platform") else
                                               scope.get("platforms") or [])}
    named = {one.lower() for word in env.named or [] if word.as_ == "platform" for one in word.platforms}
    classes = {word.class_ for word in env.named or [] if word.as_ == "class"}
    return platforms <= named if platforms else scope.get("class") in classes


def _listed_under(tool: str, args: Any) -> Any:
    """The object a set was read under: the container of its scope, or the object whose children it lists."""
    args = args if isinstance(args, dict) else {}
    subject = args.get("subject") if isinstance(args.get("subject"), dict) else {}
    scope = next((one for one in (args.get("scope"), subject.get("scope")) if isinstance(one, dict)), {})
    if tool == "relations":
        return args.get("object_ref") if args.get("direction") == "children" else None
    return scope.get("container_ref")


def _listed_above(store: RefStore, ctx: CallContext, refs: Iterable[str]) -> set[str]:
    """The objects under which one set holds every one of the objects: a read of them reads what is under it."""
    try:
        items = {store.get_object_ref(ctx, ref).item_id for ref in refs}
    except Refusal:
        return set()
    return {str(above) for held in store.list_selections(ctx) if items and items <= set(held.item_ids)
            and is_ref(above := _listed_under(held.recipe.tool, held.recipe.args), "o")}


#: Arguments of a read that keep part of what it was read over: names, conditions, a count, a ranking, a filter.
_CUT_ARGS = ("names", "conditions", "count_only", "ordering", "order_by", "filter")


def _whole_under(env: ComposeEnv, held: Selection, asked: set[str]) -> bool:
    """Every object of its kind under an asked object, nothing cut: a listing under it, or a read under it whose rows
    are every object NG counted in its scope (a read keeps only the rows it got back)."""
    args = held.recipe.args if isinstance(held.recipe.args, dict) else {}
    if (not held.complete or held.filters or held.narrowed is not None or any(args.get(key) for key in _CUT_ARGS)
            or _listed_under(held.recipe.tool, args) not in asked):
        return False
    if held.recipe.tool in ("list_objects", "relations"):
        return True
    try:
        result = env.store.get_result(env.ctx, held.result_ref) if held.result_ref else None
    except Refusal:
        return False
    objects = result.summary.get("objects") if result is not None and isinstance(result.summary, dict) else None
    return isinstance(objects, dict) and objects.get("asked") == len(set(held.item_ids)) > 0


def _under(env: ComposeEnv, ref: Any, asked: set[str], seen: frozenset[str] = frozenset()) -> bool:
    """The set holds only members listed under the asked objects: such a listing, narrowed, kept to another set,
    less another, read into a table, or joined only with listings of scopes the sentence names."""
    if not is_ref(ref, "s") or ref in seen:
        return False
    seen |= {str(ref)}
    try:
        held = env.store.get_selection(env.ctx, str(ref))
    except Refusal:
        return False
    args = held.recipe.args if isinstance(held.recipe.args, dict) else {}
    tool, sides = held.recipe.tool, [args.get("a"), args.get("b")]
    if (under := _listed_under(tool, args)) is not None:
        return under in asked
    if tool == "narrow_selection":
        # kept to the members under a container: under it, as a listing of its scope is
        return args.get("container_ref") in asked or _under(env, args.get("selection_ref"), asked, seen)
    if tool == "combine_selections" and args.get("op") == "subtract":
        return _under(env, sides[0], asked, seen)
    if tool == "combine_selections" and args.get("op") == "intersect":
        return any(_under(env, one, asked, seen) for one in sides)
    if tool == "combine_selections" and args.get("op") == "union":
        under = [_under(env, one, asked, seen) for one in sides]
        return any(under) and all(one or _named_listing(env, side) for one, side in zip(under, sides))
    derived = held.origin.derived_from
    return tool in ("read_table", "read_capacity_table") and len(derived) == 1 and _under(env, derived[0], asked,
                                                                                         seen)


def _asked_objects(env: ComposeEnv, about: list[str]) -> set[str]:
    """Every ref the turn holds of the objects asked about."""
    asked: set[str] = set()
    for ref in about:
        if is_ref(ref, "o"):
            try:
                asked |= _aliases(env, env.store.get_object_ref(env.ctx, ref))
            except Refusal:
                continue
    return asked


def _read_under(env: ComposeEnv, parts: list[Part], about: list[str]) -> list[Part]:
    """The parts whose rows were all listed under the objects asked about (a union of their volumes with a platform
    the sentence names)."""
    asked = _asked_objects(env, about)
    return [part for part in parts if asked and any(_kept_under(env, result, asked)
                                                    for result, _data in _reads(env, part))]


def _kept_under(env: ComposeEnv, result: Result, asked: set[str]) -> bool:
    """The read holds only what was listed under the asked objects: its scope, its own set, the set it read, or its
    objects."""
    held = own_selection(env, result)
    return (_listed_under(result.tool, result.recipe.args) in asked
            or any(_under(env, ref, asked) for ref in (held.ref if held else None, result.subject.selection_ref) if ref)
            or bool(_listed_above(env.store, env.ctx, result.subject.object_refs) & asked))


def _shows_listed_under(env: ComposeEnv, parts: list[Part], about: list[str]) -> bool:
    """The parts read under the asked object show, of each kind they show there, every object of a whole listing
    under it: the rows of a table of every row of such a read, or one object each."""
    asked, shown = _asked_objects(env, about), {}
    for part in parts:
        reads = _reads(env, part)[:1]
        if not reads or not _kept_under(env, reads[0][0], asked):
            continue
        (result, data), config = reads[0], part.config or {}
        if part.block == "table" and (config.get("data_ref") or {}).get("ref") == result.ref and config.get(
                "total_rows") == result.row_count:
            # the table's own rows: a listing keeps refs of its first page only
            shown.update({str(row["item_id"]): str(row.get("kind") or row.get("subsystem") or "")
                          for row in rows_of(data) if row.get("item_id")})
            continue
        for ref in (part.claim.get("subject") or {}).get("object_refs") or []:
            try:
                obj = env.store.get_object_ref(env.ctx, ref) if is_ref(ref, "o") else None
            except Refusal:
                obj = None
            if obj is not None:
                shown[obj.item_id] = obj.kind
    whole = [held for held in env.store.list_selections(env.ctx)
             if held.item_ids and _whole_under(env, held, asked) and set(held.item_ids) <= set(shown)]
    # each kind shown under the object: all of it, never one kind standing for another
    return bool(shown) and all(any(kind in {one.kind for one in held.grains} for held in whole)
                               for kind in set(shown.values()))


#: Look-ups by name or address and reads from one object: what they hold is never a platform read whole.
_NOT_WHOLE = frozenset({"search_objects", "find_by_address", "relations", "topology"})
#: Reads of measures over a scope or a held set.
_SET_READS = frozenset({"read_metrics", "read_series", "distribution", "read_table", "read_capacity_table"})
#: The reads whose table holds measures of a set: the contents of nothing named, when the ask declares no evidence.
_MEASURE_TABLES = frozenset({"read_metrics", "read_table", "read_capacity_table"})
#: Words shortly before a name that ask for what is not only under it ('not on esxi-04', 'compared to X').
_AGAINST = frozenset({"not", "except", "excluding", "without", "besides", "outside", "other", "apart", "but",
                      "beyond", "exclude", "than", "compared", "versus", "vs", "against", "relative"})
#: Words that ask for every object of a kind ('all volumes'), and words that keep them under a name after it.
_EVERY = frozenset({"all", "every"})
_UNDER_WORDS = frozenset({"of", "on", "in", "under", "from"})


@dataclass(frozen=True)
class WiderThanNamed:
    """A read taken over every object of a kind on a platform while the person named an object of that platform
    holding objects of the kind: the read, the objects named, the platform and kind, the other platforms read whole."""

    ref: str
    named: tuple[ObjectRef, ...]
    platform: str
    kind: str
    listed_under: tuple[str, ...]
    others: tuple[tuple[str, str], ...]
    #: The listing under each named object and the whole listing of each other platform this turn made (None where
    #: there is none), and a set this turn holds of exactly all of them.
    under_sets: tuple[str | None, ...] = ()
    others_listed: tuple[str | None, ...] = ()
    union: str | None = None
    #: The names of the objects on the platform the read went past.
    here: tuple[str, ...] = ()


def _whole(env: ComposeEnv, tool: str, args: Any, seen: frozenset[str] = frozenset(),
           grains: Iterable[tuple[str, str]] = ()) -> set[tuple[str, str]]:
    """The platforms and kinds a read or a set was taken from whole: a scope under no object, of the platforms it
    names or, naming none, of those the read covered (`grains`), followed back through the sets it was read over,
    kept to, joined from or picked out of."""
    args = args if isinstance(args, dict) else {}
    if tool in _NOT_WHOLE:
        return set()
    subject = args.get("subject") if isinstance(args.get("subject"), dict) else {}
    scope = next((one for one in (args.get("scope"), subject.get("scope")) if isinstance(one, dict)), {})
    out: set[tuple[str, str]] = set()
    if scope and not scope.get("container_ref") and not args.get("names") and isinstance(scope.get("kind"), str):
        platforms = [scope["platform"]] if scope.get("platform") else list(scope.get("platforms") or []) or [
            platform for platform, kind in grains if kind == scope["kind"]]
        out |= {(one.lower(), scope["kind"]) for one in platforms if isinstance(one, str)}
    if tool == "combine_selections":
        # what is left once another set is taken out was shaped by that set, never read whole
        sides = [_set_whole(env, args.get(one), seen) for one in ("a", "b")]
        op = args.get("op")
        return out | (sides[0] | sides[1] if op == "union" else sides[0] & sides[1] if op == "intersect" else set())
    for ref in (args.get("selection_ref"), subject.get("selection_ref")):
        out |= _set_whole(env, ref, seen)
    objects = [*(args.get("object_refs") or []), *(subject.get("object_refs") or []), subject.get("object_ref")]
    for ref in objects:
        try:
            obj = env.store.get_object_ref(env.ctx, str(ref)) if is_ref(ref, "o") else None
        except Refusal:
            obj = None
        if obj is not None and is_ref(obj.origin.from_ref, "s"):
            # a member picked out of a ranking of a whole platform comes from that platform
            out |= {one for one in _set_whole(env, obj.origin.from_ref, seen)
                    if one == (obj.platform.lower(), obj.kind)}
    return out


def _set_whole(env: ComposeEnv, ref: Any, seen: frozenset[str]) -> set[tuple[str, str]]:
    if not is_ref(ref, "s") or ref in seen:
        return set()
    try:
        held = env.store.get_selection(env.ctx, str(ref))
    except Refusal:
        return set()
    return _whole(env, held.recipe.tool, held.recipe.args, seen | {str(ref)},
                  [(one.platform.lower(), one.kind) for one in held.grains])


def _whole_of(env: ComposeEnv, result: Result, data: Any) -> set[tuple[str, str]]:
    """_whole of one read, with the platforms and kinds it covered: its rows, its own set and its coverage."""
    pairs = [(str(row.get("platform") or row.get("hw_type") or ""), str(row.get("kind") or row.get("subsystem") or ""))
             for row in rows_of(data)]
    held = own_selection(env, result)
    pairs += [(one.platform, one.kind) for one in held.grains] if held is not None else []
    pairs += [(one.platform, one.kind or "") for one in (result.coverage.platforms if result.coverage else [])
              if one.status == "covered"]
    return _whole(env, result.tool, result.recipe.args,
                  grains=[(platform.lower(), kind) for platform, kind in dict.fromkeys(pairs) if platform and kind])


def _parent_of(row: dict[str, Any]) -> Any:
    cell = row.get("parent_cell") if isinstance(row.get("parent_cell"), dict) else {}
    return row.get("parent_id") or cell.get("item_id")


def _whole_listing(env: ComposeEnv, result: Result) -> Selection | None:
    """A listing's own set when it holds every object of its scope: complete, unfiltered and not cut."""
    held = own_selection(env, result)
    if held is None or not held.complete or held.filters or held.narrowed is not None:
        return None
    return held


def _count_under(env: ComposeEnv, obj: ObjectRef, platform: str, kind: str) -> tuple[int | None, list[str]]:
    """How many objects of the kind on the platform this turn listed under the object (None when no whole listing
    under it says), and the sets of those listings."""
    aliases = _aliases(env, obj)
    counts: list[int] = []
    sets: list[str] = []
    for ref in sorted(env.fresh_results):
        try:
            result = env.store.get_result(env.ctx, ref)
        except Refusal:
            continue
        args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
        scope = args.get("scope") if isinstance(args.get("scope"), dict) else {}
        under = (result.tool == "list_objects" and scope.get("container_ref") in aliases and not args.get("names")
                 and not args.get("conditions")) or (result.tool == "relations" and args.get("direction") == "children"
                                                     and args.get("object_ref") in aliases)
        held = _whole_listing(env, result) if under else None
        grain = next((one for one in held.grains if (one.platform.lower(), one.kind) == (platform, kind)), None) \
            if held is not None else None
        if grain is not None:
            counts.append(grain.count)
            sets.append(held.ref)
    return (max(counts) if counts else None), sets


def _whole_is_under(env: ComposeEnv, platform: str, kind: str, items: set[str], under: int | None) -> bool:
    """The turn shows every object of the kind on the platform is under the named ones: a read of all of them this
    turn (a whole listing, or a read of that platform alone that counted them) holds as many as were listed under
    them, or each of its rows names one of them as its parent."""
    for ref in sorted(env.fresh_results):
        read = checked_read(env, ref)
        if isinstance(read, Refusal):
            continue
        result, data = read
        args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
        whole = _whole_of(env, result, data)
        if (platform, kind) not in whole or args.get("conditions"):
            continue
        objects = result.summary.get("objects") if isinstance(result.summary.get("objects"), dict) else {}
        if (under is not None and result.tool == "read_metrics" and whole == {(platform, kind)}
                and objects.get("asked") == under):
            return True
        if any(args.get(key) for key in ("ordering", "order_by", "filter")):
            continue  # a ranking's or a filter's own set is what it kept, never all it was read over
        held = _whole_listing(env, result)
        grain = next((one for one in held.grains if (one.platform.lower(), one.kind) == (platform, kind)), None) \
            if held is not None else None
        if grain is None:
            continue
        rows = [row for row in rows_of(data) if str(row.get("platform") or row.get("hw_type") or "").lower() == platform
                and (row.get("kind") or row.get("subsystem")) == kind]
        if grain.count == under or (len(rows) == grain.count and all(_parent_of(row) in items for row in rows)):
            return True
    return False


def _holds_kind(env: ComposeEnv, obj: ObjectRef, kind: str) -> bool:
    """The turn shows the object holding objects of the kind: an object it holds lists it as its parent or
    container, or a row this turn read does."""
    for held in env.store.list_object_refs(env.ctx):
        if held.kind == kind and ((held.parent is not None and held.parent.item_id == obj.item_id)
                                  or any(one.item_id == obj.item_id for one in held.containers or [])):
            return True
    for ref in sorted(env.fresh_results):
        read = checked_read(env, ref)
        if not isinstance(read, Refusal) and any(
                (row.get("kind") or row.get("subsystem")) == kind and _parent_of(row) == obj.item_id
                for row in rows_of(read[1])):
            return True
    return False


def _said_under(sentence: str | None, name: str) -> bool:
    """The sentence keeps objects under the name: of, on, in, under or from leads to it ('volumes of X')."""
    words = words_of(sentence)
    return any(_UNDER_WORDS & set(words[max(0, at - 2):at]) for at in positions(words, tuple(words_of(name))))


def _all_of_kind(env: ComposeEnv, platform: str, kind: str) -> bool:
    """The sentence asks for every object of the kind ('rank all volumes'), not 'all volumes of X' of a name it
    says: a read of all of them is what it asks."""
    from .evidence import _says_kind  # the kind's whole name, its last word in the plural

    words = words_of(env.sentence)
    labels = {tuple(words_of(one)) for one in (kind, env.names.kind_label(platform, kind)) if words_of(one)}
    names = [tuple(words_of(one.name)) for one in env.store.list_object_refs(env.ctx) if words_of(one.name)]
    for at in (at for at, word in enumerate(words) if word in _EVERY):
        for start in range(at + 1, min(at + 4, len(words))):
            end = next((start + len(label) for label in labels
                        if _says_kind(words[start:start + len(label)], label)), None)
            if end is None:
                continue
            after = words[end + 1:end + 2] == ["the"]
            if not (words[end:end + 1] and words[end] in _UNDER_WORDS and any(
                    tuple(words[end + 1 + after:end + 1 + after + len(name)]) == name for name in names)):
                return True
            break
    return False


def _said_against(sentence: str | None, name: str) -> bool:
    """The sentence asks for what is not under the name: a word of negation leads to it ('except those of X')."""
    words = words_of(sentence)
    found = positions(words, tuple(words_of(name)))
    return bool(found) and all(_AGAINST & set(words[max(0, at - 4):at]) for at in found)


def _holding(env: ComposeEnv, named: list[ObjectRef], platform: str, kind: str) -> list[ObjectRef]:
    """The objects named on the platform that hold objects of the kind."""
    return [obj for obj in named
            if obj.platform.lower() == platform and obj.kind != kind and _holds_kind(env, obj, kind)]


def _rests_under(env: ComposeEnv, ref: str, obj: ObjectRef) -> bool:
    """A read kept to the objects under the object: listed under it, its children, or a set made of such a listing."""
    read = checked_read(env, ref)
    if isinstance(read, Refusal):
        return False
    result, aliases = read[0], _aliases(env, obj)
    args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
    subject = args.get("subject") if isinstance(args.get("subject"), dict) else {}
    scope = next((one for one in (args.get("scope"), subject.get("scope")) if isinstance(one, dict)), {})
    if scope.get("container_ref") in aliases or (result.tool == "relations" and args.get("object_ref") in aliases):
        return True
    held = own_selection(env, result)
    return any(_under(env, one, aliases) for one in (args.get("selection_ref"), subject.get("selection_ref"),
                                                      result.subject.selection_ref, held.ref if held else None) if one)


#: Words that ask of a whole kind beside a named object in the same clause.
TOTAL_WORDS = (("in", "total"), ("overall",), ("altogether",), ("all", "together"))


def _asked_apart(sentence: str | None, kind_words: list[tuple[str, ...]], name: str) -> bool:
    """A clause of the sentence asks of the kind without the name ('how many volumes in total, and how many of them
    are on X'): the person asks both."""
    from .evidence import _says_kind  # the kind's whole name, its last word in the plural

    for clause in re.split(r"[,;:.!?()\[\]\n]+", str(sentence or "")):
        words = words_of(clause)
        # 'in total and on X' asks the whole beside X within one clause
        if positions(words, tuple(words_of(name))) and not any(positions(words, one) for one in TOTAL_WORDS):
            continue
        if any(_says_kind(words[at:at + len(label)], label) for label in kind_words for at in range(len(words))):
            return True
    return False


def wider_than_named(env: ComposeEnv, refs: Iterable[str], beside: Iterable[str] = ()) -> WiderThanNamed | None:
    """The first read of the refs taken over every object of a kind on a platform no word of the sentence names,
    while an object the person named or picked this turn on that platform holds objects of that kind: a read of
    what the sentence names under it keeps to what is under it, unless the turn shows the two are the same, or a
    read `beside` (another part of the answer) is kept under it while the sentence asks of the kind apart. Its put-right
    covers every platform of the read the sentence asks: under the objects named there, else whole when said."""
    named = [refs_[0] for refs_ in _objects(env.store.list_object_refs(env.ctx))
             if any(_named_by_person(one, env.turn_seq) or _picked_in_editor(one, env.turn_seq) for one in refs_)
             and not _said_against(env.sentence, refs_[0].name)]
    if not named:
        return None
    said = {platform.lower() for word in env.named or [] if word.as_ == "platform" for platform in word.platforms}
    beside = [one for one in dict.fromkeys(beside) if one not in set(refs)]

    def kind_words(platform: str, kind: str) -> list[tuple[str, ...]]:
        return [tuple(words_of(one)) for one in (kind, env.names.kind_label(platform, kind)) if words_of(one)]

    def asked_apart(obj: ObjectRef, platform: str, kind: str) -> bool:
        return (any(_rests_under(env, one, obj) for one in beside)
                and _asked_apart(env.sentence, kind_words(platform, kind), obj.name))

    for ref in dict.fromkeys(refs):
        read = checked_read(env, ref)
        if isinstance(read, Refusal):
            continue
        whole = _whole_of(env, *read)
        for platform, kind in sorted(whole):
            if _all_of_kind(env, platform, kind):
                continue
            holding = [obj for obj in _holding(env, named, platform, kind) if not asked_apart(obj, platform, kind)]
            # a platform word exempts the platform unless the name it says keeps the objects under it
            if not holding or (platform in said and not any(_said_under(env.sentence, obj.name) for obj in holding)):
                continue
            counted = [_count_under(env, obj, platform, kind) for obj in holding]
            under = None if any(count is None for count, _sets in counted) else sum(
                count for count, _sets in counted if count is not None)
            if _whole_is_under(env, platform, kind, {obj.item_id for obj in holding}, under):
                continue
            # the put-right reads every platform of the read the sentence asks
            parts = [(other, other_kind, _holding(env, named, other, other_kind)) for other, other_kind in sorted(whole)
                     if other_kind == kind]
            objects = [obj for other, other_kind, held in parts for obj in held
                       if not (other in said and not any(_said_under(env.sentence, one.name) for one in held))]
            others = tuple((other, other_kind) for other, other_kind, held in parts if other in said
                           and not any(obj in objects for obj in held))
            under_sets = [next(iter(_count_under(env, obj, obj.platform.lower(), kind)[1]), None) for obj in objects]
            others_listed = tuple(next(iter(_whole_listings(env, *one)), None) for one in others)
            # what XorMon refused to list for the put-right is left out of the set it reads
            keys = [obj.ref for obj in objects] + [f"{one}/{other}" for one, other in others]
            sets = [held for key, held in zip(keys, [*under_sets, *others_listed]) if held or key not in env.unlisted]
            return WiderThanNamed(ref=ref, named=tuple(objects), platform=platform, kind=kind,
                                  listed_under=tuple(one for one in under_sets if one), others=others,
                                  under_sets=tuple(under_sets), others_listed=others_listed,
                                  here=tuple(obj.name for obj in holding),
                                  union=_union_held(env, sets) if len(sets) > 1 else None)
    return None


def _whole_listings(env: ComposeEnv, platform: str, kind: str) -> list[str]:
    """The sets of this turn's listings of every object of the kind on that one platform."""
    out = []
    for ref in sorted(env.fresh_results):
        try:
            result = env.store.get_result(env.ctx, ref)
        except Refusal:
            continue
        args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
        held = _whole_listing(env, result) if result.tool == "list_objects" and not args.get("conditions") else None
        read = checked_read(env, ref) if held is not None else None
        if read is not None and not isinstance(read, Refusal) and _whole_of(env, *read) == {(platform, kind)}:
            out.append(held.ref)
    return out


def _union_held(env: ComposeEnv, refs: list[str | None]) -> str | None:
    """A set this turn made holding exactly every member of the sets (their union), when each set is held."""
    try:
        sets = [env.store.get_selection(env.ctx, ref) for ref in refs if ref]
        held = env.store.list_selections(env.ctx)
    except Refusal:
        return None
    if len(sets) != len(refs):
        return None
    members = {item for one in sets for item in one.item_ids}
    return next((one.ref for one in held if one.origin.turn_seq == env.turn_seq and one.complete
                 and one.recipe.tool == "combine_selections" and set(one.item_ids) == members), None)


def _item_gaps(env: ComposeEnv, item: dict[str, Any], passed: list[Part]) -> list[Gap]:
    form, about = item["form"], item["about"]
    if form == "other":
        return []
    stored = _stored_property_gaps(env, item, _about_set(env, passed, about))
    if stored:
        return stored
    relevant = _about_set(env, passed, about)
    evidence = evidence_unmet(env, item, relevant + [part for part in _read_under(env, passed, about)
                                                     if part not in relevant])
    if evidence:
        return [Gap("evidence", *evidence)]
    passed = evidence_parts(env, item, passed)
    relation = _relation_gaps(env, item, passed)
    if relation:
        return relation
    if form in RELATION_FORMS and _refused_for_anchor(env, item, passed):
        return []  # said why what relates to it cannot be read
    if form == "compare":
        return _sides_gaps(env, passed, about)
    if form in OPERATIONS:
        return _operation_gaps(env, item, passed)
    parts = _relevant(env, passed, about)
    if form in ("which", "contents"):
        # what is listed under the object, through the sets made of it, is which of its members there are
        parts += [part for part in _read_under(env, passed, about) if part not in parts]
    if any(_refuses(env, part, item) for part in parts):
        return []  # said why it cannot be read
    verdict = _verdict_gaps(env, form, about, parts)
    if verdict:
        return verdict
    if _covered(env, form, parts, item):
        return []
    if form == "priority" and any(part.claim["kind"] == "ranking" or _ranked_one_read(env, part) is not None
                                  for part in parts):
        # a ranking or a top-one card: the model is nudged, the person reads no note
        return [Gap("priority", RANKED_PRIORITY_TOLD.format(quantity=item.get("quantity") or "the quantity asked"),
                    "")]
    return [_told_about(env, form, about)]


# ----------------------------------------------------------------------------- an operation over a quantity

OPERATION_TOLD = {
    "total": ("no draft gives the total of {q} over {x}: read the measure that counts {q} over that set with "
              "set_aggregate sum (read_properties for a configuration number, read_metrics for a metric) and draft "
              "value over that read"),
    "count": "no draft counts {x}: draft a count over the listing that holds them, or none_passed when none is",
    "value": "no draft gives {q} of {x}: read it and draft value or property over that read",
}
QUANTITY_TOLD = "{given}, and {says}: read {it} over the same set{how} and draft over that read, or ask which is meant"
QUANTITY_SAID = "What is shown is {shown}, not {q}."
AVERAGE_TOLD = ("{named} {verb} not add up over objects, so read {it} over that set with set_aggregate avg and draft "
                "value over that read")
ABSENT_SAID = "NG records {q} as {label}, and it is not shown here."
#: Claims that count the objects of a set.
COUNTING = frozenset({"count", "none_passed"})
#: Claims that say what one object is or where it stands, which no measure's value replaces.
UNMEASURED = frozenset({"relation", "state"})
#: Claims that give a value of a measure.
VALUED = frozenset({"value", "property", "comparison", "forecast"})
#: Claims that give a measure of each object of a set, or count them by its value.
EACH_VALUED = frozenset({"ranking", "distribution", "comparison", "property"})
#: At most this many measures are named as saying the quantity better.
MAX_BETTER_NAMED = 3


@dataclass(frozen=True)
class Named:
    """A measure as NG names it: its key, label and shortcut, and its ref when the turn holds one."""

    key: str
    label: str
    shortcut: str | None = None
    ref: str | None = None
    measure_kind: str = "property"
    unit: str | None = None

    def said(self) -> str:
        return f"{self.label} ({self.key})" if self.label and self.label != self.key else self.key

    def read(self, in_unit: bool = False) -> str:
        """Its name, with its unit when asked, and the call that reads it."""
        if self.measure_kind == "metric":
            how = f"read_metrics measure_ref {self.ref}" if self.ref else "read_metrics"
        else:
            how = f"read_properties properties [{self.key}]"
        unit = printable_unit(self.unit) if in_unit else None
        return f"{self.label or self.key}{f' in {unit}' if unit else ''} ({how})"

    def covers(self, words: list[str]) -> frozenset[str]:
        return measure_covers(self.key, self.label, self.shortcut, words)

    def says(self, words: list[str]) -> frozenset[str]:
        """The words it covers when NG's label says one of them: a word only in its key qualifies what it measures."""
        return self.covers(words) if measure_covers(None, self.label or self.key, None, words) else frozenset()

    def adds_up(self) -> bool:
        from ..tools.measure import adds_up  # the tools load with the registry, not with the composer
        return adds_up(self.unit)


def _one_line(text: Any) -> str:
    return " ".join(str(text or "").split())


def _named_measure(env: ComposeEnv, ref: Any) -> Named | None:
    if not is_ref(ref, "m", "p"):
        return None
    try:
        measure = env.store.get_measure_ref(env.ctx, str(ref))
    except Refusal:
        return None
    key = measure.key or measure.family
    return (Named(key, _one_line(measure.label), measure.shortcut, measure.ref, measure.measure_kind, measure.unit)
            if key else None)


def _labels_read(result: Result) -> dict[str, str]:
    summary = result.summary if isinstance(result.summary, dict) else {}
    return {str(one["key"]): _one_line(one.get("label")) for one in summary.get("property_refs") or []
            if isinstance(one, dict) and one.get("key")}


def _own_measure(env: ComposeEnv, part: Part) -> Named | None:
    """The measure a part gives, judged by NG's unit where the turn read it when its ref carries none."""
    named = _given_measure(env, part)
    return named if named is None or named.unit else _judged(named, _units_read(env, part))


def _given_measure(env: ComposeEnv, part: Part) -> Named | None:
    """The measure a part gives: its measure ref, else the one property its read totalled or it shows."""
    claim = part.claim
    named = _named_measure(env, claim.get("measure_ref"))
    if named is not None:
        return named
    for result, data in _reads(env, part):
        args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
        held = data.get("set") if isinstance(data, dict) else None
        key = held.get("property") if isinstance(held, dict) else None
        keys = [str(key)] if key else [one for one in str(claim.get("property") or "").split(",") if one]
        # a claim naming no measure, such as an absence, gives the one its read asked for
        keys = keys or [str(one) for one in args.get("properties") or [] if one]
        if len(keys) == 1:
            return _named_measure(env, keys[0]) or Named(keys[0], _labels_read(result).get(keys[0]) or keys[0],
                                                         unit=held.get("unit") if key else None)
        named = _named_measure(env, args.get("measure_ref"))
        if named is not None:
            return named
    return None


def _units_read(env: ComposeEnv, part: Part) -> dict[tuple[str, str], str]:
    """NG's unit of each measure the part's or this turn's reads gave in one unit, by property key or metric ref."""
    reads = _reads(env, part) + [read for ref in sorted(env.fresh_results)
                                 if not isinstance(read := checked_read(env, ref), Refusal)]
    given: dict[tuple[str, str], set[Any]] = {}
    for result, data in reads:
        args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
        if is_ref(args.get("measure_ref"), "m"):
            given.setdefault(("metric", str(args["measure_ref"])), set()).update(
                column.unit_key for column in result.columns if column.key == "value")
        held = data.get("set") if isinstance(data, dict) else None
        if isinstance(held, dict) and held.get("property") and held.get("unit"):
            given.setdefault(("property", str(held["property"])), set()).add(held["unit"])
        for row in rows_of(data):
            cells = row.get("properties")
            for key, cell in cells.items() if isinstance(cells, dict) else ():
                if isinstance(cell, dict) and cell.get("value") not in (None, ""):
                    given.setdefault(("property", str(key)), set()).add(cell.get("unit"))
    return {where: str(next(iter(units))) for where, units in given.items() if len(units) == 1 and None not in units}


def _judged(named: Named, units: dict[tuple[str, str], str]) -> Named:
    """A measure without a unit on its ref takes the one NG gave where it was read."""
    unit = units.get(("metric", str(named.ref)) if named.measure_kind == "metric" else ("property", named.key))
    return replace(named, unit=unit) if unit and not named.unit else named


def _read_keys(env: ComposeEnv, part: Part) -> set[str]:
    """The keys of the properties and the metric the part's reads asked for."""
    out: set[str] = set()
    for result, _data in _reads(env, part):
        args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
        out |= {str(one) for one in args.get("properties") or [] if one}
        named = _named_measure(env, args.get("measure_ref"))
        if named is not None:
            out.add(named.key)
    return out


def _known_measures(env: ComposeEnv, part: Part) -> list[Named]:
    """The measures the turn holds for the part's kinds and the properties its reads name beside a total."""
    grains = _grains(env, part)
    out: list[Named] = []
    try:
        held = env.store.list_measure_refs(env.ctx)
    except Refusal:
        held = []
    for measure in held:
        key = measure.key or measure.family
        if key and (measure.grain.platform.lower(), measure.grain.kind) in grains:
            out.append(Named(key, _one_line(measure.label), measure.shortcut, measure.ref, measure.measure_kind,
                             measure.unit))
    for result, _data in _reads(env, part):
        summary = result.summary if isinstance(result.summary, dict) else {}
        others = summary.get("other_properties")
        if isinstance(others, dict):
            out += [Named(str(key), _one_line(label)) for key, label in others.items() if key]
    if all(one.unit for one in out):
        return out
    units = _units_read(env, part)
    return [_judged(one, units) for one in out]


def _set_total(env: ComposeEnv, part: Part, form: str, words: list[str]) -> bool:
    """A value over a whole set naming no object: a sum of what adds up, or for a total the average of the rest."""
    claim = part.claim
    mode = claim.get("values_mode")
    if claim["kind"] != "value" or (claim.get("subject") or {}).get("object_refs") or mode not in ("sum", "avg"):
        return False
    if not any(isinstance(data, dict) and isinstance(data.get("set"), dict) for _result, data in _reads(env, part)):
        return False
    own = _own_measure(env, part)
    if own is None or own.adds_up():
        return mode == "sum"
    return mode == "avg" and form == "total" and _averaged_total(env, part, own, words)


def _averaged_total(env: ComposeEnv, part: Part, own: Named, words: list[str]) -> bool:
    """Its average stands for a total: its label says every word, or its key does and no known measure says them all."""
    every = frozenset(words)
    if not words or own.says(words) == every:
        return True
    return own.covers(words) == every and not any(one.says(words) == every for one in _known_measures(env, part))


def _counts(form: str, part: Part) -> bool:
    return part.claim["kind"] in COUNTING or (form == "count" and part.claim["kind"] == "distribution")


def _table_quantity(env: ComposeEnv, part: Part, words: list[str], *, single: bool = False,
                    quantity: str | None = None) -> bool:
    """A table's count draft also gives its displayed, bound columns, never an unrelated value or a set sum; every
    measure a quantity lists when each is one of them."""
    if part.claim["kind"] != "count" or part.block != "table":
        return False
    # a table part carried from an earlier answer may come without its drawn config (4 Oct: AttributeError ended a turn)
    shown = {one["key"] for one in (part.config or {}).get("columns", []) if isinstance(one, dict) and "key" in one}
    for result, data in _reads(env, part):
        if result.tool not in ("read_table", "read_capacity_table") or (single and result.row_count != 1):
            continue
        for source in result.summary.get("sources", []):
            if source.get("column") not in shown:
                continue
            named = _named_measure(env, source.get("measure_ref"))
            if named is not None and (not words or named.covers(words) == frozenset(words)):
                return True
        if quantity and table_lists(env, result, data, part, quantity) & {"metric", "property"}:
            return True
    return False


def _per_parent(env: ComposeEnv, part: Part) -> bool:
    """A part over one figure per parent that code computed from each parent's related children."""
    return part.claim["kind"] in ("count", "ranking") and any(result.tool == "aggregate_related"
                                                             for result, _data in _reads(env, part))


def _per_parent_quantity(env: ComposeEnv, part: Part, words: list[str], form: str
                         ) -> tuple[bool, Named | None, list[Named]]:
    """Gives the quantity it names, or whose every word it says, unless a measure of the turn says more of it."""
    if not words:
        return True, None, []
    known = _known_measures(env, part)
    said: frozenset[str] = frozenset()
    frame: frozenset[str] = frozenset()
    own: Named | None = None
    names: list[list[str]] = []
    for result, _data in _reads(env, part):
        related = result.summary.get("related") if isinstance(result.summary, dict) else None
        if not isinstance(related, dict):
            continue
        measure, over = (_named_measure(env, held.get("ref")) if isinstance(held, dict) else None
                         for held in (related.get("measure"), related.get("ratio_to")))
        own = own or measure
        said |= measure.covers(words) if measure is not None else frozenset()
        frame |= over.covers(words) if over is not None else frozenset()
        args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
        keys = {str(one["key"]) for one in args.get("conditions") or [] if isinstance(one, dict) and one.get("key")}
        frame |= frozenset().union(*(measure_covers(key, None, None, words) for key in keys),
                                   *(one.covers(words) for one in known if one.key in keys))
        children = related.get("children") if isinstance(related.get("children"), dict) else {}
        kind = children.get("kind")
        labels = [env.names.kind_label(platform, kind) or children.get("label") or kind
                  for platform in children.get("platforms") or []]
        for label in labels:
            frame |= measure_covers(kind, label, None, words)
        if form == "count" or related.get("statistic") in ("count", "count_where") or measure is None:
            # a count is of the children, as the children column of every per-parent table is
            names += [_label_words(label) for label in labels]
        else:
            names.append(_label_words(measure.label or measure.key, measure))
    said |= frame
    # the children's kind, condition and ratio frame any measure alike: one saying more words beside them is better
    better = [one for one in known if one.says(words) | frame > said]
    named = said == frozenset(words) or any(name and all(any(_said_as(word, one) for word in words) for one in name)
                                            for name in names)
    return named and not better, own, better


def _label_words(label: str | None, measure: Named | None = None) -> list[str]:
    """The words of NG's label for what a figure is, its unit's words left out."""
    unit = words_of(measure.shortcut) + words_of(printable_unit(measure.unit)) if measure is not None else []
    return [one for one in words_of(label) if one not in unit]


def _said_as(word: str, written: str) -> bool:
    """A word of the quantity says a word of NG's label as it is or with a short ending ('requested', 'VMs')."""
    room = 2 if len(written) >= MIN_FOLDED_CHARS else 1
    return same_word(word, written) or (word.startswith(written) and len(word) - len(written) <= room)


#: What the assistant is told when per-parent figures do not name the quantity and no measure of the turn does.
PER_PARENT_TOLD = ("{given}, which is not {q!r}: find the measure that says {q!r} with capabilities over the "
                   "children's kind, read it with aggregate_related over the same parents and draft over that read, "
                   "or say that NG gives no such measure")


def _unnamed_gap(form: str, quantity: str | None, shown: Named | None, x: str) -> Gap:
    """Per-parent figures that do not name the quantity, when no measure the turn holds says it either."""
    given = f"the drafts give {shown.said()} of {x}" if shown is not None else f"the drafts give a count of {x}"
    said = (shown.label or shown.key) if shown is not None else "a count of the objects"
    return Gap(form, PER_PARENT_TOLD.format(given=given, q=quantity), QUANTITY_SAID.format(shown=said, q=quantity))


def _answering(env: ComposeEnv, form: str, parts: list[Part], single: bool, words: list[str],
               quantity: str | None = None) -> list[Part]:
    """The parts giving the operation: a total or count, one object's value, each one's value, or that NG has none."""
    if form == "total":
        return [part for part in parts if part.claim["kind"] in COUNTING | {"absence"}
                or _set_total(env, part, form, words) or (single and part.claim["kind"] in VALUED)
                or _per_parent(env, part)]
    if form == "count":
        return [part for part in parts if _counts(form, part) or _set_total(env, part, form, words)
                or part.claim["kind"] == "absence" or _per_parent(env, part)]
    return [part for part in parts if part.claim["kind"] in VALUED | EACH_VALUED | UNMEASURED | {"absence"}
            or _table_quantity(env, part, words, quantity=quantity) or _per_parent(env, part)]


def _single(env: ComposeEnv, about: list[str]) -> bool:
    """The asked objects are one object."""
    items: set[str] = set()
    for ref in about:
        held = _set_items(env, ref)
        if held is None:
            return False
        items |= held
    return len(items) == 1


def _filtered(env: ComposeEnv, part: Part) -> bool:
    for result, _data in _reads(env, part):
        args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
        summary = result.summary if isinstance(result.summary, dict) else {}
        if result.narrowed is not None or summary.get("filters_applied") or any(
                args.get(key) not in (None, "", [], {}) for key in ("filter", "filters", "conditions", "ordering")):
            return True
    return False


def _gives_quantity(env: ComposeEnv, form: str, part: Part, words: list[str], quantity: str | None = None
                    ) -> tuple[bool, Named | None, list[Named]]:
    """Whether a part gives the quantity; else what it gives and the measures saying its words and more of them."""
    claimed = part.claim["kind"]
    if form in ("value", "total") and _table_quantity(env, part, words, single=form == "total", quantity=quantity):
        return True, None, []
    if _per_parent(env, part):
        return _per_parent_quantity(env, part, words, form)
    if claimed in UNMEASURED:
        return True, None, []
    counts = _counts(form, part)
    if counts and (any(measure_covers(kind, env.names.kind_label(platform, kind), None, words)
                       for platform, kind in _grains(env, part)) or (form == "count" and _filtered(env, part))):
        return True, None, []  # the objects counted are the quantity, or the count is of those meeting a condition
    own = None if counts else _own_measure(env, part)
    said = own.covers(words) if own is not None else frozenset()
    if part.computed_of:
        # a value code computed from a row gives what its inputs say of the quantity ('read to write ratio')
        said = said.union(*(one.covers(words) for one in (_named_measure(env, ref) for ref in part.computed_of)
                            if one is not None))
    known = _known_measures(env, part)
    if claimed == "absence" and own is None:
        # no such measure, withheld, or no value of what was read: wrong only where an unread measure says every word
        read = _read_keys(env, part)
        better = [one for one in known if one.says(words) == frozenset(words) and one.key not in read]
    else:
        better = [one for one in known if one.says(words) > said]
    return not better, own, better


def _what(env: ComposeEnv, about: list[str]) -> str:
    if not about:
        return "the objects asked about"
    name = _name(env, about[0])
    return f"{about[0]} ({name})" if name else about[0]


def _set_items(env: ComposeEnv, ref: Any) -> frozenset[str] | None:
    try:
        if is_ref(ref, "s"):
            return frozenset(env.store.get_selection(env.ctx, str(ref)).item_ids)
        if is_ref(ref, "o"):
            return frozenset({env.store.get_object_ref(env.ctx, str(ref)).item_id})
    except Refusal:
        return None
    return None


def _asked_grains(env: ComposeEnv, about: list[str]) -> set[tuple[str, str]]:
    out: set[tuple[str, str]] = set()
    for ref in about:
        try:
            if is_ref(ref, "o"):
                obj = env.store.get_object_ref(env.ctx, ref)
                out.add((obj.platform.lower(), obj.kind))
            elif is_ref(ref, "s"):
                out |= {(one.platform.lower(), one.kind) for one in env.store.get_selection(env.ctx, ref).grains}
        except Refusal:
            continue
    return out


def _about_set(env: ComposeEnv, parts: list[Part], about: list[str]) -> list[Part]:
    """The parts about the asked set: touching it, read over a set of its objects, or an absence over its kinds."""
    if not about:
        return parts
    asked = {one for one in (_set_items(env, ref) for ref in about) if one}
    kinds = _asked_grains(env, about)
    out = []
    for part in parts:
        if _touches(env, part) & set(about) or _ranked_one_about(env, part, about):
            out.append(part)
            continue
        sets = [(part.claim.get("subject") or {}).get("selection_ref")]
        for result, _data in _reads(env, part):
            sets += [result.subject.selection_ref, *refs_in(result.recipe.args)]
        if any(_set_items(env, ref) in asked for ref in sets if is_ref(ref, "s")) or (
                part.claim["kind"] == "absence" and kinds and kinds <= _grains(env, part)):
            out.append(part)
    return out


def _operation_said(form: str, quantity: str | None) -> str:
    if form == "count":
        return "How many there are is not given here."
    what = "total" if form == "total" else "value"
    return f"The {what} of {quantity} is not given here." if quantity else f"The {what} asked for is not given here."


def _operation_gaps(env: ComposeEnv, item: dict[str, Any], passed: list[Part]) -> list[Gap]:
    """total, count, value: the operation over the asked set, of the measure saying the quantity best where one does."""
    form, about, quantity = item["form"], item["about"], item.get("quantity")
    parts = _about_set(env, passed, about)
    if any(_refuses(env, part, item) for part in parts):
        return []  # said why it cannot be read
    data = [part for part in parts if part.claim["kind"] not in NOT_DATA]
    single = _single(env, about)
    words = words_of(quantity)
    answering = _answering(env, form, data, single, words, quantity)
    x = _what(env, about)
    # a total over one object is that object's value
    sums = form == "total" and not single
    if not answering:
        asked = form if sums or form != "total" else "value"
        told = OPERATION_TOLD[asked].format(q=quantity or "what was asked", x=x)
        known = [one for part in data for one in _known_measures(env, part)
                 if words and one.says(words) == frozenset(words)]
        if sums:
            told = _sum_told(env, data, known, words, told, x, quantity)
        elif known:
            told += f"; NG says {quantity!r} as {' or '.join(one.read() for one in _best(known, words))}"
        return [Gap(form, told, _operation_said(asked, quantity))]
    if not words:
        return []
    shown: Named | None = None
    absent = False
    better: list[Named] = []
    for part in answering:
        gives, own, more = _gives_quantity(env, form, part, words, quantity)
        if gives:
            return []
        shown = shown or own
        absent = absent or (own is None and part.claim["kind"] == "absence")
        better += more
    if not better:
        return [_unnamed_gap(form, quantity, shown, x)]
    if sums:
        better = [one for one in better if one.adds_up()] or better
    best = _best(better, words)
    named = " or ".join(one.read() for one in best)
    # 'NG says' names only a measure saying every word; one saying more of them than the shown one is said as that
    says = (f"NG says {quantity!r} as {named}" if best[0].says(words) == frozenset(words)
            else f"{named} say{'s' if len(best) == 1 else ''} more of {quantity!r}")
    given = (f"the drafts give {shown.said()} of {x}" if shown is not None
             else f"the drafts say NG records no such measure for {x}" if absent else f"the drafts give a count of {x}")
    how = "" if not sums else (" with set_aggregate sum" if best[0].adds_up()
                               else " with set_aggregate avg, as it does not add up over objects")
    told = QUANTITY_TOLD.format(given=given, says=says, it="it" if len(best) == 1 else "the one meant", how=how)
    if shown is None and absent:
        return [Gap(form, told, ABSENT_SAID.format(q=quantity, label=best[0].label or best[0].key))]
    said = (shown.label or shown.key) if shown is not None else "a count of the objects"
    return [Gap(form, told, QUANTITY_SAID.format(shown=said, q=quantity))]


def _sum_told(env: ComposeEnv, data: list[Part], known: list[Named], words: list[str], told: str, x: str,
              quantity: str | None) -> str:
    """A set total not given: what adds up is named for the sum, and what does not is steered to its average."""
    added = [one for one in known if one.adds_up()]
    drafted = [own for part in data if (own := _own_measure(env, part)) is not None and not own.adds_up()
               and _averaged_total(env, part, own, words)]
    unadded = drafted or [one for one in known if not one.adds_up()]
    if added:
        told += f"; NG says {quantity!r} as {' or '.join(one.read() for one in _best(added, words))}"
    if not unadded:
        return told
    named = _best(unadded, words) if words else list({one.key: one for one in unadded}.values())[:MAX_BETTER_NAMED]
    one = len(named) == 1
    average = AVERAGE_TOLD.format(named=" or ".join(each.read(in_unit=True) for each in named),
                                  verb="does" if one else "do",
                                  it="it" if one else "the one meant")
    if added:
        return f"{told}; {average}"
    return f"no draft gives the total of {quantity or 'what was asked'} over {x}: {average}"


def _best(named: list[Named], words: list[str]) -> list[Named]:
    """The measures that say most of the words, those whose own label says most of them first."""
    most = max(len(one.says(words)) for one in named)
    best = list({one.key: one for one in named if len(one.says(words)) == most}.values())

    def label_says(one: Named) -> int:
        return len(measure_covers(None, one.label, None, words))

    top = max(label_says(one) for one in best)
    return [one for one in best if label_says(one) == top][:MAX_BETTER_NAMED]


# ----------------------------------------------------------------------------- what an earlier answer gave

def _gives(env: ComposeEnv, item: dict[str, Any], part: Part) -> bool:
    """Whether one part gives one asked item: its operation over the asked set or object of the quantity, or the
    shape its form takes about what it names."""
    form, about = item["form"], item["about"]
    if part.claim["kind"] in NOT_DATA:
        return False
    if not evidence_parts(env, item, [part]) or _stored_property_gaps(env, item, [part]):
        return False
    if item.get("in_state") and form in STATE_FORMS and _state_unmet_of(env, item, [part], []) is not None:
        return False
    if _drops_object(env, item, part) is not None or _drops_platform(env, item, part) is not None:
        return False
    if form in OPERATIONS:
        if not _about_set(env, [part], about):
            return False
        words = words_of(item.get("quantity"))
        if form == "count" and not words:
            # a count naming no quantity is of the objects themselves
            return _counts(form, part) or part.claim["kind"] == "absence"
        return bool(_answering(env, form, [part], _single(env, about), words, item.get("quantity"))) and (
            not words or _gives_quantity(env, form, part, words, item.get("quantity"))[0])
    if form == "compare":
        return not about or bool(_answers(env, part) & set(about))
    return bool(_relevant(env, [part], about)) and (form == "other" or _covered(env, form, [part], item))


def _items_of(env: ComposeEnv, refs: list[str]) -> frozenset[str]:
    found: set[str] = set()
    for ref in refs:
        held = _set_items(env, ref)
        if held is None:
            return frozenset()
        found |= held
    return frozenset(found)


def _same_subject(env: ComposeEnv, claim: dict[str, Any], about: list[str]) -> bool:
    """The claim is about exactly what the item names: the set it was about, else its objects."""
    subject = claim.get("subject") or {}
    refs = ([str(subject["selection_ref"])] if is_ref(subject.get("selection_ref"), "s")
            else [str(ref) for ref in subject.get("object_refs") or [] if is_ref(ref, "o")])
    held = _items_of(env, refs) if refs else frozenset()
    return bool(held) and held == _items_of(env, about)


def _same_time(env: ComposeEnv, window: Any) -> bool:
    """Whether a time this message names, if any, is the earlier claim's window: the newest value, or a period back
    from now as long."""
    said = env.said
    if said is None or said.silent or not isinstance(window, dict):
        return True
    if said.calendar or said.days:
        return False
    if window.get("kind") == "latest":
        return said.latest and not said.lengths_back
    ends = (window.get("from"), window.get("to"))
    return (window.get("kind") == "rolling" and not said.latest and all(isinstance(one, int) for one in ends)
            and said.lengths_back == {ends[1] - ends[0]})


def _carried(env: ComposeEnv, item: dict[str, Any], before: list[Part], *, reading: bool = False) -> bool:
    """The item restates what an earlier answer already gave: its form over the same set or object, of its quantity,
    over the time this message names. Only earlier claims whose results this answer already read are judged, unless
    `reading` allows reading them."""
    return bool(item["about"]) and any(
        _same_subject(env, one.claim, item["about"]) and _same_time(env, one.claim.get("window"))
        and _gives(env, item, one) for one in before
        if reading or all(ref in env._access or ref in env.fresh_results for ref in one.claim["source"]["result_refs"]))


def _data_before(env: ComposeEnv) -> list[Part]:
    """What the thread's earlier answers said about the data; an ask back or a refusal showed none."""
    return [one for one in answered_before(env) if one.claim["kind"] not in NOT_DATA]


def _restated(env: ComposeEnv, items: list[dict[str, Any]], gaps: list[list[Gap]]) -> list[bool]:
    """Which items restate an earlier answer's beside an item this message asks anew; none when it asks only those."""
    if len(items) < 2 or not any(gaps):
        return [False] * len(items)
    before = _data_before(env)
    carried = [_carried(env, item, before, reading=bool(found)) for item, found in zip(items, gaps)]
    return carried if not all(carried) else [False] * len(items)


def leave_out_carried(env: ComposeEnv, composed: Composed) -> None:
    """Parts over an earlier answer's results that give nothing this message asks are left out of the answer; run
    before any note beside the answer is written from its parts."""
    items = asked_of(env.asked, env)
    if not items or asks(composed) or refusal_of_the_question(composed) or all(
            set(part.claim["source"]["result_refs"]) <= env.fresh_results for part in composed.parts):
        return
    before = _data_before(env)
    if not before:
        return
    anew: list[dict[str, Any]] = []

    def answers(part: Part) -> bool:
        if not anew:
            anew.extend([item for item in items if len(items) < 2 or not _carried(env, item, before)] or items)
        return part.claim["kind"] in NOT_DATA or any(_gives(env, item, part) for item in anew)

    leave_out_earlier(env, composed, before, answers)


def leave_out_unneeded_refusals(env: ComposeEnv, composed: Composed) -> None:
    """With every asked item declaring its source, a refusal of a read no item needs is no "I could not answer" beside
    an answer giving every item: left out when another read gave that read's own source, else said as a note. Run
    after every check that fails a part."""
    items = asked_of(env.asked, env)
    data = [part for part in _passed(composed) if part.claim["kind"] not in NOT_DATA]
    if (not items or not data or asks(composed)
            or not all(item.get("evidence") and item["form"] != "other" for item in items)):
        return
    given = {_TOOL_EVIDENCE.get(result.tool) for part in data for result, _data in _reads(env, part)} - {None}
    for part in list(composed.parts):
        claim = part.claim
        if (claim["kind"] != "unavailable" or not claim["verification"]["passed"]
                or not any(one.tool == claim.get("tool") and one.code == claim.get("reason_code")
                           for one in env.refusals)):
            continue
        rest = [one for one in composed.parts if one is not part]
        if coverage_gaps(Composed(parts=rest), env):
            continue
        composed.parts = rest
        if _TOOL_EVIDENCE.get(claim["tool"]) in given:
            composed.notes.append(f"a refusal of {claim['tool']} ({claim['reason_code']}) was left out: another "
                                  "read gave its source")
            continue
        # claims._beside_what_was_answered already named the read where it has words for it
        note = {"kind": "note", "text": claim["text"] if claim["tool"] in READ_WORDS else claim["reason"]}
        if note not in data[0].badges:
            data[0].badges.append(note)
        composed.notes.append(f"a refusal of {claim['tool']} ({claim['reason_code']}) no asked item needs is said "
                              "as a note beside the answer")


# ----------------------------------------------------------------------------- objects the person named

def _read_from(args: Any) -> list[str]:
    """Objects a read's arguments point at as its source (scope/container), excluding its subject - which needs
    its own claim."""
    if not isinstance(args, dict):
        return []
    found = [ref for key, value in args.items() if key != "subject" for ref in refs_in(value)]
    subject = args.get("subject")
    if isinstance(subject, dict):
        found += refs_in(subject.get("scope"))
    return [ref for ref in found if is_ref(ref, "o")]


def _above(obj: ObjectRef) -> set[str]:
    return ({obj.parent.item_id} if obj.parent else set()) | {one.item_id for one in obj.containers or []}


#: Reads of one object's map: what they hold is said about that object.
_MAP_READS = frozenset({"topology"})


def _went_through(composed: Composed, store: RefStore, ctx: CallContext) -> tuple[set[str], set[str]]:
    """What the verified claims went through: the objects their reads and sets were read from, followed back
    through the sets they were narrowed from and the listing an answered object came from; and the NG items above
    the answered objects. The objects a read's subject lists are never taken: each needs its own claim, except the one
    object a map was read for."""
    covered: set[str] = set()
    above: set[str] = set()
    answered: list[Any] = []
    reads: list[Any] = []
    for part in composed.parts:
        claim = part.claim
        if not (claim.get("verification") or {}).get("passed"):
            continue
        subject = claim.get("subject") or {}
        reads += [subject.get("selection_ref"), *((claim.get("source") or {}).get("result_refs") or [])]
        answered += [*(subject.get("object_refs") or []), *part.covers]
    kept_by: dict[str, list[str]] = {}
    for held in store.list_selections(ctx):
        if held.result_ref:
            kept_by.setdefault(held.result_ref, []).append(held.ref)
    seen: set[str] = set()
    while answered or reads:
        ref = answered.pop() if answered else reads.pop()
        if not isinstance(ref, str) or ref in seen:
            continue
        seen.add(ref)
        try:
            if is_ref(ref, "o"):
                obj = store.get_object_ref(ctx, ref)
                above |= _above(obj)
                source = obj.origin.from_ref
                if is_ref(source, "o"):
                    covered.add(str(source))
                    answered.append(source)
                else:
                    reads.append(source)
                continue
            if is_ref(ref, "r"):
                result = store.get_result(ctx, ref)
                args: Any = result.recipe.args
                covered.update(_read_from(args), (one for one in refs_in(result.subject.scope) if is_ref(one, "o")))
                if result.tool in _MAP_READS and len(result.subject.object_refs) == 1:
                    # a count or listing over one object's map answers for that object
                    covered.update(result.subject.object_refs)
                reads += [result.subject.selection_ref, *kept_by.get(ref, [])]
                # objects read by ref, all in one set read under an object: what is under it was read
                under = _listed_above(store, ctx, result.subject.object_refs)
                covered |= under
                answered += sorted(under)
            elif is_ref(ref, "s"):
                selection = store.get_selection(ctx, ref)
                args = selection.recipe.args
                covered.update(_read_from(args))
                reads += selection.origin.derived_from
            else:
                continue
        except Refusal:
            continue
        # a set or result named in the arguments is what was read, never a sibling object
        reads += [one for one in refs_in(args) if is_ref(one, "s", "r")]
    held_objects = store.list_object_refs(ctx)
    while True:
        more = {item for one in held_objects if one.item_id in above for item in _above(one)} - above
        if not more:
            return covered, above
        above |= more


def refusal_of_the_question(composed: Composed) -> bool:
    """True if the whole answer is an honest refusal not scoped to any one object (a gap would just repeat it)."""
    parts = composed.parts
    honest = all(part.claim["kind"] == "unavailable" and part.claim["verification"]["passed"] for part in parts)
    return bool(parts) and honest and any(not part.covers and not part.limits for part in parts)


def asks(composed: Composed) -> bool:
    """True when the answer asks the person something: it is not the final answer of the question yet."""
    return any(part.claim["kind"] == "question" and part.claim["verification"]["passed"] for part in composed.parts)


def _spoken_of(composed: Composed) -> set[str]:
    """Objects named by verified claims' subjects; a failed claim answers nothing regardless of what it names."""
    return {ref for part in composed.parts if (part.claim.get("verification") or {}).get("passed")
            for ref in (part.claim.get("subject") or {}).get("object_refs") or []}


def _named_by_person(obj: ObjectRef, turn_seq: int) -> bool:
    return (obj.origin.turn_seq == turn_seq and obj.status in ("determined", "confirmed")
            and (obj.origin.how in _PICKED or (obj.origin.how in _FOUND_BY_WORDS and bool(obj.origin.phrase))))


def _picked_in_editor(obj: ObjectRef, turn_seq: int) -> bool:
    return obj.origin.turn_seq == turn_seq and obj.status == "confirmed" and obj.origin.how == "composer_pick"


def _shown_for(env: ComposeEnv, parts: list[Part], obj: ObjectRef) -> bool:
    """A row the parts show is the object or names it as its parent: by id, else by a name only it wears there."""
    for part in parts:
        for _result, data in _reads(env, part):
            for row in rows_of(data):
                cell = row.get("parent_cell") if isinstance(row.get("parent_cell"), dict) else {}
                parent_id = row.get("parent_id") or cell.get("item_id")
                if obj.item_id in (row.get("item_id"), parent_id) or (
                        not parent_id and obj.candidates_found == 1 and bool(obj.name) and row.get("parent") == obj.name
                        and str(row.get("platform") or row.get("hw_type") or "").lower() == obj.platform.lower()):
                    return True
    return False


def _objects(held: list[ObjectRef]) -> list[list[ObjectRef]]:
    """The held refs grouped by the object they are: its views, and every ref of the same item of NG."""
    groups: list[list[ObjectRef]] = []
    at: dict[tuple[str, str], int] = {}
    for merged in merge_views(held):
        refs = [merged.kept] + merged.views
        place = next((at[key] for key in ((one.platform, one.item_id) for one in refs) if key in at), None)
        if place is None:
            place = len(groups)
            groups.append([])
        groups[place] += refs
        at.update({(one.platform, one.item_id): place for one in refs})
    return groups


def _named_this_turn(env: ComposeEnv) -> list[ObjectRef]:
    return [refs[0] for refs in _objects(env.store.list_object_refs(env.ctx))
            if any(_named_by_person(one, env.turn_seq) for one in refs)]


def _named_refs(env: ComposeEnv) -> set[str]:
    """Every ref of each object the person named this turn (its views and other refs of the same NG item)."""
    return {one.ref for refs in _objects(env.store.list_object_refs(env.ctx))
            if any(_named_by_person(one, env.turn_seq) for one in refs) for one in refs}


def found_names(answered: Iterable[tuple[str, Any]], sentence: str | None) -> list[str]:
    """The names this turn's searches matched whole and the sentence says: such a run is that object's name, never a
    platform or kind word, whether or not the search kept the object."""
    out: list[str] = []
    for tool, summary in answered or ():
        if tool != "search_objects" or not isinstance(summary, dict) or not summary.get("candidates_found"):
            continue
        if summary.get("matched") == "the whole name the user's sentence says":
            # a part was searched ('esxi-04'): the name found is the one the sentence writes whole
            names = [one for one in summary.get("names_written") or [] if isinstance(one, str)]
        elif summary.get("matched") in _WHOLE_NAME_MATCHES and isinstance(summary.get("query"), str):
            names = [summary["query"]]
        else:
            names = []
        out += [one.strip() for one in names if one.strip() and says(sentence, one)]
    return list(dict.fromkeys(out))


def _found_not_held(env: ComposeEnv, passed: list[Part]) -> list[Gap]:
    """A name the sentence says that this turn's search found whole but kept none of: no part of an answer with data
    is about it, so what was read is not what is under it."""
    if not any(part.claim["kind"] not in NOT_DATA for part in passed):
        return []
    held = {" ".join(words_of(one.name)) for one in env.store.list_object_refs(env.ctx) if one.name}
    return [Gap("named", FOUND_TOLD.format(x=name), NAMED_SAID.format(x=name))
            for name in found_names(env.answered, env.sentence) if " ".join(words_of(name)) not in held]


def unanswered_named(composed: Composed, store: RefStore, ctx: CallContext, turn_seq: int, *,
                     picks: bool = False) -> list[ObjectRef]:
    """Objects named this turn (with `picks`, picked in the editor too) that no claim answers; none when the answer
    asks a question or is a whole-question refusal."""
    if refusal_of_the_question(composed) or asks(composed):
        return []
    # covered = claims' own subjects, plus anything else a part answers or went through, and what they sit under
    through, above = _went_through(composed, store, ctx)
    covered = _spoken_of(composed) | {ref for part in composed.parts for ref in part.covers} | through
    out = []
    for refs in _objects(store.list_object_refs(ctx)):
        if any(one.ref in covered or one.item_id in above for one in refs):
            continue
        if any(_named_by_person(one, turn_seq) or (picks and _picked_in_editor(one, turn_seq)) for one in refs):
            out.append(refs[0])
    return out



def _name_qualifies_scope(sentence: str, phrase: str, nouns: list[str | None]) -> bool:
    """Every whole-name occurrence must directly qualify an NG kind/class noun, without quotes or punctuation."""
    tokens = tuple(words_of(phrase))
    if not tokens:
        return False
    pattern = r"(?<![\w./-])" + r"\s+".join(re.escape(one) for one in phrase.split()) + r"(?![\w./-])"
    mentions = list(re.finditer(pattern, sentence, re.IGNORECASE))
    if not mentions or len(mentions) != len(positions(words_of(sentence), tokens)):
        return False

    def follows(tail: str, noun: str | None) -> bool:
        parts = words_of(noun)
        for token in parts:
            match = re.match(r"\s+(\w+)", tail)
            if match is None or not same_word(match[1].casefold(), token):
                return False
            tail = tail[match.end():]
        return bool(parts)

    return all((mention.start() == 0 or sentence[mention.start() - 1] not in "\"'`‘’“”")
               and any(follows(sentence[mention.end():], noun) for noun in nouns) for mention in mentions)


def _scope_discovery_only(env: ComposeEnv, obj: ObjectRef, parts: list[Part]) -> bool:
    """An incidental search hit is not another task when its whole name only qualifies the answered scope."""
    phrase = obj.origin.phrase
    if (obj.origin.how != "named" or obj.verified_by != "search" or not phrase or not env.sentence
            or words_of(phrase) != words_of(obj.name)):
        return False
    requests = asked_of(env.asked, env)
    aliases = next((group for group in _objects(env.store.list_object_refs(env.ctx))
                    if any(one.ref == obj.ref for one in group)), [obj])
    if (any(one.ref in item["about"] for one in aliases for item in requests)
            or any(_named_by_person(one, env.turn_seq)
                   and (one.origin.how != "named" or words_of(one.origin.phrase) != words_of(phrase))
                   for one in aliases)):
        return False
    for part in parts:
        if not any(item["form"] == "priority" and _metric_priority(env, part, item)
                   and _relevant(env, [part], item["about"]) for item in requests):
            continue
        result, data = _reads(env, part)[0]
        scope = result.subject.scope or {}
        platform, kind = scope.get("platform"), scope.get("kind")
        if (not result.complete or not platform or not kind or set(scope) - {"class", "platform", "kind"}
                or result.recipe.args.get("filter") or (obj.platform, obj.kind) == (platform, kind)):
            continue
        if not any(words_of(phrase) == words_of(label) for label in (platform, env.names.platform_label(platform))):
            continue
        rows = rows_of(data)
        ids = [row.get("item_id") for row in rows]
        config = part.config or {}
        if (not ids or not all(ids) or len(ids) != len(set(ids)) or result.row_count != len(ids)
                or len(part.claim.get("top") or []) != len(ids)
                or config.get("total_rows") != len(ids) or (config.get("data_ref") or {}).get("ref") != result.ref
                or any((row.get("platform"), row.get("kind")) != (platform, kind) for row in rows)):
            continue
        selection_ref = part.claim["subject"].get("selection_ref")
        if not is_ref(selection_ref, "s"):
            continue
        try:
            selection = env.store.get_selection(env.ctx, selection_ref)
        except Refusal:
            continue
        if (not selection.complete or selection.result_ref != result.ref or selection.total_count != len(ids)
                or selection.item_ids != ids):
            continue
        class_ = env.names.class_of(platform)
        if _name_qualifies_scope(env.sentence, phrase, [kind, env.names.kind_label(platform, kind),
                                                       class_, env.names.class_label(class_)]):
            return True
    return False


def partial_badges(composed: Composed, store: RefStore, ctx: CallContext, turn_seq: int) -> list[dict[str, str]]:
    """Badges for objects named this turn that no claim answers ('<name> was found but not answered')."""
    return [{"kind": "partial", "text": NAMED_SAID.format(x=obj.name)}
            for obj in unanswered_named(composed, store, ctx, turn_seq)]


# ----------------------------------------------------------------------------- classes and platforms named

def _scope_of(args: Any) -> list[dict[str, Any]]:
    if not isinstance(args, dict):
        return []
    scopes = [args]
    for key in ("scope", "subject"):
        inner = args.get(key)
        if isinstance(inner, dict):
            scopes.append(inner)
            if isinstance(inner.get("scope"), dict):
                scopes.append(inner["scope"])
    return scopes


def _narrowed_set(env: ComposeEnv, result: Result) -> list[tuple[str, str]] | None:
    """The platform and kind pairs of the set a narrowing narrowed; None for any other read."""
    args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
    if result.tool != "narrow_selection" or not is_ref(args.get("selection_ref"), "s"):
        return None
    try:
        held = env.store.get_selection(env.ctx, str(args["selection_ref"]))
    except Refusal:
        return None
    return [(one.platform.lower(), one.kind) for one in held.grains]


def _facts(env: ComposeEnv, part: Part, records: dict[str, set[str]] | None = None) -> tuple[set[str], set[str]]:
    """The platforms and classes a part is about: its objects, its reads' scopes and filters, and its rows."""
    platforms: set[str] = set()
    classes: set[str] = set()
    for ref in set((part.claim.get("subject") or {}).get("object_refs") or []) | set(part.covers):
        try:
            obj = env.store.get_object_ref(env.ctx, ref)
        except Refusal:
            continue
        platforms.add(obj.platform)
        if obj.class_:
            classes.add(obj.class_)
    for result, data in _reads(env, part):
        scopes = _scope_of(result.recipe.args) + ([result.subject.scope] if result.subject.scope else [])
        narrowed = _narrowed_set(env, result)
        kinds = {kind for _platform, kind in narrowed or []}
        for scope in scopes:
            for key in ("platform", "hw_type"):
                if isinstance(scope.get(key), str) and scope[key]:
                    platforms.add(scope[key].lower())
            listed = {str(one).lower() for one in scope.get("platforms") or [] if isinstance(one, str)}
            if narrowed is not None and records is not None:
                # kept to none by construction: the set's kind does not exist on that platform
                listed = {one for one in listed if one not in records or records[one] & kinds}
            platforms |= listed
            if isinstance(scope.get("class"), str) and scope["class"]:
                classes.add(scope["class"].lower())
        if narrowed is not None and not rows_of(data):
            # what passed nothing is about the set it judged
            platforms |= {platform for platform, _kind in narrowed}
        if result.tool in _SET_READS:
            # a ranking over a set listed per platform is about every platform listed, as one over their scope is
            platforms |= {platform for platform, _kind in _whole_of(env, result, data)}
        summary = result.summary if isinstance(result.summary, dict) else {}
        # Excluding a platform still answers about that platform; it is not an omitted positive request.
        for condition in result.recipe.args.get("conditions") or []:
            if (result.tool == "narrow_selection" and condition.get("axis") == "column"
                    and condition.get("key") == "platform" and condition.get("op") in ("neq", "ne")
                    and isinstance(condition.get("value"), str)):
                platforms.add(condition["value"].lower())
        for one in summary.get("filters_applied") or []:
            if isinstance(one, dict) and isinstance(one.get("value"), str):
                (classes if one.get("key") == "class" else platforms).add(one["value"].lower())
        if part.claim["kind"] in SET_KINDS:
            for row in rows_of(data):
                for key in ("platform", "hw_type"):
                    if isinstance(row.get(key), str) and row[key]:
                        platforms.add(row[key].lower())
                if isinstance(row.get("class"), str) and row["class"]:
                    classes.add(row["class"].lower())
    return platforms, classes


def _grains(env: ComposeEnv, part: Part) -> set[tuple[str, str]]:
    """The platform and kind pairs a part is about: its objects, its reads' scopes, sets and coverage, its rows."""
    out: set[tuple[str, str]] = set()
    subject = part.claim.get("subject") or {}
    sets = [subject.get("selection_ref")]
    for ref in set(subject.get("object_refs") or []) | set(part.covers):
        try:
            obj = env.store.get_object_ref(env.ctx, ref)
        except Refusal:
            continue
        out.add((obj.platform.lower(), obj.kind))
    for result, data in _reads(env, part):
        for scope in _scope_of(result.recipe.args) + ([result.subject.scope] if result.subject.scope else []):
            kind = scope.get("kind") if isinstance(scope.get("kind"), str) else None
            listed = [scope["platform"]] if isinstance(scope.get("platform"), str) and scope["platform"] else \
                [one for one in scope.get("platforms") or [] if isinstance(one, str)]
            out |= {(one.lower(), kind) for one in listed if kind}
        # a kind the read covered that holds no object is in no row, yet the read is about it
        out |= {(one.platform.lower(), one.kind) for one in (result.coverage.platforms if result.coverage else [])
                if one.kind and one.status == "covered"}
        sets += [result.subject.selection_ref] + refs_in(result.recipe.args)
        for row in rows_of(data):
            platform = row.get("platform") or row.get("hw_type")
            kind = row.get("kind") or row.get("subsystem")
            if isinstance(platform, str) and isinstance(kind, str) and platform and kind:
                out.add((platform.lower(), kind))
    for ref in sets:
        if not is_ref(ref, "s"):
            continue
        try:
            out |= {(one.platform.lower(), one.kind) for one in env.store.get_selection(env.ctx, str(ref)).grains}
        except Refusal:
            continue
    return out


def _family_gap(env: ComposeEnv, word: Any, grains: set[tuple[str, str]], counted: bool,
                siblings: set[str], words: list[ScopeWord]) -> Gap | None:
    """The gap of a name with several readings when the answer is about some of them only."""
    # the sentence's other words say which part of the name the answer is about
    others = tuple(one for one in ScopeAsk(words=tuple(words)).settled() if one != word)
    missing = [one for one in family_left_unread(grains, ScopeAsk(words=(word, *others)), siblings) if one[0] == word]
    if not missing:
        return None
    _word, scopes = missing[0]
    reads = "; ".join(f"scope {_scope_written(one)}" for one in scopes) + (FAMILY_COUNTED if counted else "")
    left = " and ".join(_scope_named(env, one, word) for one in scopes)
    # a sibling the answer's reads report already has its own line beside the answer
    unsaid = [one for one in (_without(scope, siblings) for scope in scopes) if one]
    said = " and ".join(_scope_named(env, one, word) for one in unsaid)
    return Gap("scope", FAMILY_TOLD.format(label=word.label, left=left, reads=reads,
                                           them="it" if len(scopes) == 1 else "them"),
               FAMILY_SAID.format(left=said[0].upper() + said[1:]) if said else "")


def _without(scope: dict[str, Any], platforms: set[str]) -> dict[str, Any] | None:
    kept = [one for one in ([scope["platform"]] if scope.get("platform") else scope.get("platforms") or [])
            if one not in platforms]
    if not kept:
        return None
    return {"platform": kept[0], "kind": scope["kind"]} if len(kept) == 1 else {"platforms": kept,
                                                                                "kind": scope["kind"]}


def _scope_written(scope: dict[str, Any]) -> str:
    return ", ".join(f"{key} {', '.join(value) if isinstance(value, list) else value}" for key, value in scope.items())


def _scope_named(env: ComposeEnv, scope: dict[str, Any], word: Any) -> str:
    """One read by NG's labels, from what the sentence was read with when the turn holds none of it."""
    platforms = [scope["platform"]] if scope.get("platform") else list(scope.get("platforms") or [])
    kind = str(scope["kind"])
    label_of = getattr(word, "label_of", None)
    labels = [(label_of(one, kind) if callable(label_of) else None) or env.names.kind_label(one, kind)
              for one in platforms]
    label = next((one for one in labels if one), kind)
    return f"the {label} objects of {' and '.join(env.names.platform_label(one) or one for one in platforms)}"


def _read_about(env: ComposeEnv, part: Part) -> set[str]:
    """The objects a part is about or was read from: its subject, its reads' subjects and the refs in their
    arguments, one held set deep."""
    subject = part.claim.get("subject") or {}
    found = set(subject.get("object_refs") or [])
    sets = [subject.get("selection_ref")]
    for result, _data in _reads(env, part):
        found |= set(result.subject.object_refs) | set(refs_in(result.recipe.args))
        sets += [result.subject.selection_ref] + refs_in(result.recipe.args)
    for ref in sets:
        if not is_ref(ref, "s"):
            continue
        try:
            found |= set(refs_in(env.store.get_selection(env.ctx, str(ref)).recipe.args))
        except Refusal:
            continue
    return {ref for ref in found if is_ref(ref, "o")}


def _explained_kind_alternative(env: ComposeEnv, word: Any, parts: list[Part], words: list[Any]) -> bool:
    """A visibly explained kind reading of the same ambiguous word does not separately request its class."""
    if word.as_ != "class":
        return False
    kinds = [one for one in words if one.word == word.word and one.as_ == "kind"
             and getattr(one, "kind", None) and one.platforms]
    if not kinds:
        return False
    for part in parts:
        refs = part.claim["source"]["result_refs"]
        if not refs or part.claim["kind"] not in SET_KINDS or part.claim.get("complete") is False:
            continue
        read = checked_read(env, refs[0])
        if isinstance(read, Refusal):
            continue
        result, _data = read
        summary = result.summary if isinstance(result.summary, dict) else {}
        note = summary.get(SET_NOTE)
        if (not result.complete or not isinstance(note, str) or not note.strip()
                or {"kind": "note", "text": note} not in part.badges):
            continue
        if not any(isinstance(one, dict) and one.get("word") == word.word
                   and one.get("read_as") == "class" and one.get("class") == word.class_
                   for one in summary.get("also_reads_as") or []):
            continue
        if result.subject.selection_ref:
            try:
                if not env.store.get_selection(env.ctx, result.subject.selection_ref).complete:
                    continue
            except Refusal:
                continue
        # Only the primary source establishes this population; auxiliary reads and claim subjects cannot lend it
        # another kind or platform. Every grain read must fit the explained reading, not merely one matching row.
        primary = replace(part, covers=[], claim={**part.claim, "subject": {},
                          "source": {**part.claim["source"], "result_refs": [result.ref]}})
        grains = _grains(env, primary)
        if grains and any(grains <= {(platform.lower(), one.kind) for platform in one.platforms} for one in kinds):
            return True
    return False


def _apart_from_named(env: ComposeEnv, words: list[ScopeWord], named: set[str], data: list[Part]) -> bool:
    """A platform word that no named object is on and that records a kind the answer lists: a part of its own."""
    on: set[str] = set()
    for ref in named:
        try:
            on.add(env.store.get_object_ref(env.ctx, ref).platform.lower())
        except Refusal:
            continue
    kinds = {kind for part in data for _platform, kind in _grains(env, part)}
    return any(one.as_ == "platform" and not {platform.lower() for platform in one.platforms} & on
               and any(own in kinds for _platform, own, _label in getattr(one, "records", ())) for one in words)


PART_ONLY_TOLD = ("the person named {label} ({key}), and the drafts read only the {kinds} under {under}, while the "
                  "turn shows {label} has {more}: read the {kinds} of the whole platform (list_objects with platform "
                  "{key} and kind {kind}, or under each of its {holders}) and draft over that read")
PART_ONLY_SAID = "Only the {kinds} of {names} are shown; {label} has {more}."


def _platform_part_only(env: ComposeEnv, word: Any, data: list[Part], named: set[str]) -> Gap | None:
    """A platform the sentence names whose parts were all read under some of its objects the person did not name,
    while this turn shows it has more of them, or more of the kind read, than those hold."""
    from .sentences import plural_of  # the sentences load after the checks

    for platform in word.platforms:
        platform = platform.lower()
        covering = [(part, {kind for one, kind in _grains(env, part) if one == platform}) for part in data]
        covering = [(part, kinds) for part, kinds in covering if kinds]
        kinds = {kind for _part, held in covering for kind in held}
        # only objects the model found itself this turn: named, picked or held before, the person chose them
        holders = [obj for obj in env.store.list_object_refs(env.ctx)
                   if obj.platform.lower() == platform and obj.kind not in kinds and obj.ref not in named
                   and obj.origin.turn_seq == env.turn_seq and not _picked_in_editor(obj, env.turn_seq)]
        under: dict[str, ObjectRef] = {}
        rows: int | None = 0
        for part, _kinds in covering:
            reads = _reads(env, part)[:1]
            found = [obj for obj in holders if reads and _kept_under(env, reads[0][0], _aliases(env, obj))]
            if not found:
                return None  # read over the platform, not under one of its objects
            under.update({obj.item_id: obj for obj in found})
            # XorMon's own count of the scope, not the rows with a value
            summary = reads[0][0].summary if isinstance(reads[0][0].summary, dict) else {}
            objects = summary.get("objects") if isinstance(summary.get("objects"), dict) else {}
            asked = objects.get("asked")
            rows = rows + asked if rows is not None and isinstance(asked, int) else None
        if not under or len(kinds) != 1:
            return None
        kind, holder_kind = next(iter(kinds)), next(iter(under.values())).kind
        devices = max((len(set(env.store.get_selection(env.ctx, ref).item_ids))
                       for ref in _whole_listings(env, platform, holder_kind)), default=0)
        listed = max((len(set(env.store.get_selection(env.ctx, ref).item_ids))
                      for ref in _whole_listings(env, platform, kind)), default=0)
        label = env.names.platform_label(platform) or platform
        kinds_said = plural_of(env.names.kind_label(platform, kind) or kind)
        holders_said = plural_of(env.names.kind_label(platform, holder_kind) or holder_kind)
        if devices > len(under):
            more = f"{devices} {holders_said}"
        elif rows is not None and listed > rows:
            more = f"{listed} {kinds_said}"
        else:
            return None
        names = sorted(obj.name or obj.ref for obj in under.values())
        told = PART_ONLY_TOLD.format(label=label, key=platform, kinds=kinds_said, kind=kind, more=more,
                                     holders=holders_said,
                                     under=", ".join(f"{obj.ref} ({obj.name})" for obj in under.values()))
        return Gap("scope", told, PART_ONLY_SAID.format(kinds=kinds_said, names=" and ".join(names), label=label,
                                                        more=more))
    return None


def _labels_of(env: ComposeEnv, result: Result) -> list[str]:
    """NG's own words for what a read read: its measures' labels, the key it grouped by, the map it drew and the
    values its conditions compared."""
    out: list[str] = []
    for ref in result.subject.measure_refs:
        try:
            out.append(env.store.get_measure_ref(env.ctx, ref).label or "")
        except Refusal:
            continue
    summary = result.summary if isinstance(result.summary, dict) else {}
    held = [summary.get("group_by"), summary.get("map"), *(summary.get("maps") or [])]
    out += [str(one.get("label") or "") for one in held if isinstance(one, dict)]
    if result.tool == "topology":
        out.append(str(summary.get("label") or ""))
    args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
    for cond in args.get("conditions") or []:
        value = cond.get("value") if isinstance(cond, dict) else None
        out += [one for one in (value if isinstance(value, list) else [value]) if isinstance(one, str)]
    return [one for one in out if one.strip()]


def _inside_a_label(word: ScopeWord, labels: list[str]) -> bool:
    said = tuple(words_of(getattr(word, "word", "") or ""))
    return bool(said) and any(positions(list(words_of(label)), said) for label in labels)


def _scope_gaps(env: ComposeEnv, passed: list[Part], beside: Iterable[ObjectRef] = ()) -> list[Gap]:
    """A class or platform the sentence names that the answer is not about; checked only for an answer over a set
    whose rows say their platform or class, never for one about or read from an object named this turn."""
    named_now = _named_refs(env)
    # the class or platform of an object a list dropped is a noun of that object, whose own gap sends the model there;
    # an object the model found itself this turn is no noun of the person's words, whose scope stays checked
    beside = [obj for obj in beside if not (obj.origin.turn_seq == env.turn_seq and obj.ref not in named_now
                                            and not _picked_in_editor(obj, env.turn_seq))]
    words: list[ScopeWord] = [one for one in env.named or [] if not any(
        (one.as_ == "class" and one.class_ == obj.class_) or (one.as_ == "platform" and obj.platform in one.platforms)
        for obj in beside)]
    if not words:
        return []
    data = [part for part in passed if part.claim["kind"] not in NOT_DATA]
    # a word said inside NG's own label of what the answer rests on is that label ('power state', a map's name)
    labels = [label for part in data for result, _data in _reads(env, part) for label in _labels_of(env, result)]
    words = [one for one in words if not _inside_a_label(one, labels)]
    if not words:
        return []
    named = _named_refs(env)
    # a word beside a named object is most often a noun about it ('the storage of vm01'), not a scope to apply,
    # unless it is a platform of its own that records what the answer lists ('of SIM - eseries and Compellent')
    if not any(part.claim["kind"] in SET_KINDS and not _read_about(env, part) & named for part in data) and not (
            _apart_from_named(env, words, named, data)):
        return []
    records: dict[str, set[str]] = {}
    for word in words:
        for platform, kind, _label in getattr(word, "records", ()) if word.as_ == "platform" else ():
            records.setdefault(platform, set()).add(kind)
    platforms: set[str] = set()
    classes: set[str] = set()
    grains: set[tuple[str, str]] = set()
    siblings: set[str] = set()
    counted = False
    for part in data:
        more_platforms, more_classes = _facts(env, part, records)
        platforms |= more_platforms
        classes |= more_classes
        grains |= _grains(env, part)
        for result, _data in _reads(env, part):
            siblings |= {one.platform for one in result.also_platforms}
            counted = counted or bool(isinstance(result.recipe.args, dict) and result.recipe.args.get("count_only"))
    if not platforms and not classes:
        return []
    classes |= {env.names.class_of(one) or "" for one in platforms} - {""}
    # a class word beside a platform word is a noun of the sentence ('OS Agent servers'), not a scope of its own
    checked = [one for one in words if one.as_ == "platform"] or [one for one in words if one.as_ == "class"]
    gaps: list[Gap] = []
    seen: set[str] = set()
    for word in checked:
        readings = getattr(word, "several", None)
        if callable(readings) and readings() and (set(word.platforms) & platforms or grains & set(word.named_kinds)):
            gap = _family_gap(env, word, grains, counted, siblings, words)
            if gap is not None and gap.told not in seen:
                seen.add(gap.told)
                gaps.append(gap)
            continue
        if word.as_ == "platform" and set(word.platforms) & platforms:
            part_only = _platform_part_only(env, word, data, named)
            if part_only is not None and part_only.told not in seen:
                seen.add(part_only.told)
                gaps.append(part_only)
            continue
        if word.as_ == "class" and (word.class_ in classes or set(word.platforms) & platforms):
            continue
        if _explained_kind_alternative(env, word, data, words):
            continue
        several = word.as_ == "platform" and len(word.platforms) > 1
        key = (", ".join(word.platforms) if word.as_ == "platform" and word.platforms else (word.class_ or word.word))
        if key in seen:
            continue
        seen.add(key)
        as_ = word.as_ + ("s" if several else "")
        told = SCOPE_TOLD.format(label=word.label, as_=as_, key=key)
        kinds = sorted({kind for _platform, kind in grains if kind})
        recorded = {kind for _platform, kind, _label in getattr(word, "records", ())}
        named_kinds = {one.kind for one in words if one.as_ == "kind" and one.kind}
        if word.as_ == "platform" and recorded and kinds and not recorded & (set(kinds) | named_kinds):
            # what the platform does not record can only be related to its object, never listed apart
            told = SCOPE_RELATION_TOLD.format(label=word.label, as_=as_, key=key, kinds=", ".join(kinds),
                                              kind=kinds[0])
        gaps.append(Gap("scope", told, SCOPE_SAID.format(label=word.label)))
    return gaps


# ----------------------------------------------------------------------------- the check and the order

def coverage_gaps(composed: Composed, env: ComposeEnv) -> list[Gap]:
    """What the answer leaves out of the ask: each form of `env.asked` not given, each object named this turn not
    answered, each class or platform named that no part is about, and each item of the question card declared before
    reading (compose.declared) not given. None for a question or a whole-question
    refusal covering the requested evidence, and none when nothing passed (the failed checks say that). An item an earlier answer already gave is
    not asked again beside a new one."""
    from .declared import card_gaps  # it reads the parts through this module, so it loads after it

    if asks(composed):
        return []
    passed = _passed(composed)
    if refusal_of_the_question(composed):
        # A refusal of a different reader does not establish the requested source's limitation.
        from .concept_check import concept_gaps

        items = asked_of(env.asked, env)
        return ([Gap("evidence", *unmet) for item in items
                 if (unmet := evidence_unmet(env, item, _about_set(env, passed, item["about"])))]
                # the catalogue keeps what the refusals did not read
                + [Gap(item["form"], told, said) for item in items if item.get("quantity")
                   for told, said in concept_gaps(env, item, passed)]
                + [Gap("evidence", told, said) for told, said in sentence_concepts_unshown(env, passed)])
    if not passed:
        return []
    gaps: list[Gap] = []
    items = asked_of(env.asked, env)
    # the catalogue's check speaks only where the others found nothing to send back
    found = [(_item_gaps(env, item, passed) + _state_gaps(env, item, passed) + _condition_gaps(env, item, passed))
             or _concept_gaps(env, item, passed) for item in items]
    for one, restated in zip(found, _restated(env, items, found)):
        gaps += [] if restated else one
    # the person's sentence binds the answer whatever the asks declared: a list never stands for its measures
    gaps += [Gap("evidence", told, said) for told, said in sentence_concepts_unshown(env, passed)]
    if not items and (unmet := rule_reads_alone(env, passed)):
        gaps.append(Gap("evidence", *unmet))  # undeclared: events said only from NG's rules, which found nothing
    if not items:
        gaps += _sentence_condition_gaps(env, passed)
    # a side of a comparison left out is said once, by the comparison
    sides = {gap.about for gap in gaps if gap.about}
    # a pick says who, not what: only an ask restated about no object at all has lost it
    picks = bool(items) and not any(is_ref(ref, "o") for item in items for ref in item["about"])
    left = [obj for obj in unanswered_named(composed, env.store, env.ctx, env.turn_seq, picks=picks)
            if obj.ref not in sides and not _scope_discovery_only(env, obj, passed)]
    named = _named_refs(env) if left else set()
    left = [obj for obj in left if obj.ref in named or not _shown_for(env, passed, obj)]
    gaps += [Gap("named", NAMED_TOLD.format(x=f"{obj.ref} ({obj.name})"), NAMED_SAID.format(x=obj.name), obj.ref)
             if obj.ref in named else
             Gap("picked", PICKED_TOLD.format(x=f"{obj.ref} ({obj.name})"), PICKED_SAID.format(x=obj.name), obj.ref)
             for obj in left]
    gaps += _found_not_held(env, passed)
    gaps += _scope_gaps(env, passed, [obj for item in items for part in passed
                                      if (obj := _drops_object(env, item, part)) is not None])
    unique: dict[tuple[str, str], Gap] = {}
    for gap in gaps:
        unique.setdefault((gap.form, gap.said or gap.told), gap)
    return list(unique.values())[:MAX_GAPS] + card_gaps(env, passed)


def gap_badges(gaps: Iterable[Gap]) -> list[dict[str, str]]:
    gaps = list(gaps)
    if any(gap.form in ("named", "picked") for gap in gaps):
        # the object left out, said by its name, is what an ask about no set left unnamed
        gaps = [gap for gap in gaps if gap.about or gap.said != SAID_UNNAMED["contents"]]
    return [{"kind": "partial", "text": gap.said} for gap in gaps if gap.said]


def order_by_ask(env: ComposeEnv, composed: Composed) -> None:
    """The part that decides a yes or a no goes first; for "what first", states go worst first."""
    forms = {item["form"] for item in asked_of(env.asked, env)}
    if "priority" in forms:
        _first(composed, lambda part: part.claim["kind"] == "state",
               lambda part: STATE_RANK.get(str(part.claim.get("state") or "").casefold(), len(STATE_RANK)))
    if "yes_no" in forms:
        _first(composed, lambda part: part.claim["verification"]["passed"] and _deciding(env, part))


def _first(composed: Composed, leads: Callable[[Part], bool], rank: Callable[[Part], int] | None = None) -> None:
    ahead = [part for part in composed.parts if leads(part)]
    if not ahead:
        return
    if rank is not None:
        ahead.sort(key=rank)
    composed.parts = ahead + [part for part in composed.parts if not leads(part)]


__all__ = ["FORMS", "Gap", "ScopeWord", "asked_of", "asks", "coverage_gaps", "found_names", "gap_badges",
           "leave_out_carried", "leave_out_unneeded_refusals", "order_by_ask", "partial_badges",
           "refusal_of_the_question", "unanswered_named"]
