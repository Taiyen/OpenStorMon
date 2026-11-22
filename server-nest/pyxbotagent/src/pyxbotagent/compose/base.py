"""What every claim kind shares: the composer's environment, composed parts, the claim shell, and the checks that
verify a draft's refs against the stored result (R-SUBJECT, R-SOURCE, R-MEASURE, R-ROW-FOR-TARGET, R-WINDOW,
R-CARDINALITY) - a failed check becomes an unavailable claim, a candidate subject raises AskInstead instead. A
draft may only hint at what the result already says (a disagreeing hint fails, never triggers a re-read), and
refusals are said to the person in plain words, never exposing an internal ref, rule or tool name."""

from __future__ import annotations

import json
import logging
import re
from dataclasses import dataclass, field, replace
from types import SimpleNamespace
from typing import Any, Callable, Iterable

from ..core import schemas
from ..core.asked_unit import UNIT_TOOLS, asked_unit, converted_note, converted_units, kept_notes
from ..core.catalog_api import Catalog
from ..core.clock import Clock
from ..core.context import CallContext
from ..core.errors import FOR_PERSON, NOT_THE_SUBJECT, REFUSAL_CODES, NgError, Refusal
from ..core.ids import is_ref, parse_ref, refs_in
from ..core.parts import ASSUMED_BESIDE, SAID_BESIDE, AlsoPlatform, Cover, judged_of
from ..core.period import Said
from ..core.protocols import NgClient, RefStore
from ..core.refs import MeasureRef, ObjectRef, Origin, Parent, Result, Selection
from ..core.threads import QuestionRecord
from ..core.units import printable_unit
from ..store.access import NOT_CONFIRMED_SENTENCE, read_checked
from .display import (NO_NAMES, DisplayNames, label_only, measure_label, objects_words, ref_label,  # noqa: F401
                      row_label)
from .names import kind_words_of, measure_name, merge_views, place_words, shown_names
from .pairs import Side
from .plain import program_words
from .sentences import (ASK_AGAIN, ASK_INSTEAD, ENDED_NO_ANSWER, ENDED_READ, ENDED_TIMEOUT, NAMES_SAID, TimesSaid,
                        UnitAsked, VerdictSaid, all_shown_sentence, end_sentence, listed_names, one_line, plural_of, say_in_unit,
                        span_phrase, unavailable_sentence, window_phrase)
from .tables import epoch_ms, is_number, rows_of

LOG = logging.getLogger("pyxbotagent.compose")

__all__ = [
    "AskInstead", "ComposeEnv", "Composed", "Failed", "Part", "SeenRefusal", "all_shown_part", "already_shown_whole",
    "answered_before", "leave_out_earlier",
    "NG_TOTAL_TOOLS", "asked_selection", "checked_read", "cover_of", "ended_part", "page_read_of", "page_shown",
    "pages_on",
    "claim_kinds", "draft_source", "epoch_ms", "failed_part", "first_field", "is_number", "known_names",
    "label_only", "measure_label", "period_pair_value",
    "containers_of", "held_object_of", "implied_object", "measure_of", "measures_read", "new_claim", "offer_words",
    "one_of", "read_above_once", "rows_told_apart", "told_apart", "told_label", "told_parent_cells",
    "owners_of", "own_selection",
    "ref_label", "result_badges", "row_for", "rows_of",
    "read_covers", "read_for", "reads_platform", "said_reason", "seen_said", "selection_hint", "selection_of",
    "siblings_words", "source_of",
    "subject_of", "tools_for_kind", "unavailable_part",
    "window_label", "window_of",
]

#: The closed list of what a person reads when a check of the composer failed and nothing was read that the answer
#: could be said to rest on. These say what is missing from the answer, never what the check found wrong with the
#: assistant's draft.
RULE_WORDS: dict[str, str] = {
    "R-SUBJECT": "I could not tell which object the answer is about",
    "R-SOURCE": "the data this answer needs was not read",
    "R-MEASURE": "the measure this answer needs was not read",
    "R-WINDOW": "the period of the data read is not known",
    "R-ROW-FOR-TARGET": "I could not put the answer together",
    "R-PRESENT": "NG returned no value; a missing sample is not zero",
    "R-COMPLETE": "only part of that list was read, so it cannot be counted or said to be empty",
    "R-COUNT-ONLY": "NG gave no count",
    # these rules reject what a draft said, so the person only hears that no answer was made
    "R-COUNT-ZERO": "I could not put the answer together",
    "R-EMPTY-STATEMENT": "I could not put the answer together",
    "R-KIND-VALID": "the data read is not for a platform and kind NG knows",
    "R-ORDER": "the data was not read as a ranking",
    "R-COMPLETE-OR-NARROWED": "only part of that list was read, and it does not say what was left out",
    "R-NARROWED": "I could not put the answer together",
    "R-COMPARABLE": "the two sides of the comparison were not both read",
    "R-PROPERTY-ASKED": "that property was not read",
    "R-DERIVED": "it is not known how the value was picked",
    "R-DOC-ACCEPT": "I have no passage in the manual for that",
    "R-OPTIONS-FROM-RESULTS": "the choice I needed to ask about had nothing to choose from",
    "R-DRAFT": "I could not put the answer together",
    "R-KIND": "I could not put the answer together",
    # the composer itself failed on a draft: a fault of this service, never a statement about the data read
    "R-COMPOSE": "a fault in this service stopped this part of the answer",
    "R-END": "I could not make an answer from what NG gave me",
    "R-REASON-CODE": "I could not put the answer together",
    "R-TOPIC": "what was read does not answer what was asked",
}
#: Rules about how the turn ended (not draft checks); their reason is used only when it names nothing internal.
TURN_RULES = frozenset({"R-END", "R-MODEL"})
#: The same, said after what was read ("I read CPU usage of app01 today, but ..."): what the answer lacks.
MISSING_WORDS: dict[str, str] = {
    # which row or object a draft means is the draft's slip, never a gap in the data read
    "R-SUBJECT": "could not put an answer together from it",
    "R-SOURCE": "that read does not answer this question as it was asked",
    "R-MEASURE": "not for the measure this answer needs",
    "R-WINDOW": "without the period it covers",
    "R-ROW-FOR-TARGET": "could not put an answer together from it",
    "R-PRESENT": "NG returned no value in it; a missing sample is not zero",
    "R-COMPLETE": "only part of that list, so it cannot be counted or said to be empty",
    "R-COUNT-ONLY": "NG gave no count",
    # these rules reject what a draft said, so the person only hears that no answer was made
    "R-COUNT-ZERO": "could not put an answer together from it",
    "R-EMPTY-STATEMENT": "could not put an answer together from it",
    "R-ORDER": "not as a ranking",
    "R-COMPLETE-OR-NARROWED": "only part of that list, and it does not say what was left out",
    "R-NARROWED": "could not put an answer together from it",
    "R-COMPARABLE": "only one side of the comparison",
    "R-PROPERTY-ASKED": "not that property",
    "R-DERIVED": "not how the value was picked from it",
    "R-DOC-ACCEPT": "found no passage for that",
    "R-TOPIC": "that read does not answer what was asked",
}
#: Rules that reject what a draft made of data its read does hold: the person can still ask to be shown that read.
OFFER_AFTER = frozenset({"R-COUNT-ZERO", "R-EMPTY-STATEMENT", "R-NARROWED", "R-SOURCE", "R-SUBJECT", "R-ORDER",
                         "R-COMPARABLE", "R-DERIVED", "R-COMPLETE-OR-NARROWED"})
#: Shown when every refusal of the turn was about the assistant's own calls.
READS_NOT_MADE = "I could not make the reads this question needs"
#: Codes about the assistant's own call; their sentences quote what the model sent, so they're always said that way.
MODEL_CALL_CODES = frozenset({"malformed_request", "unknown_tool", "unknown_ref", "wrong_ref_kind",
                              "ref_not_in_context", "budget_exceeded"})
#: Refusals of a call's own words; once a later call of the same tool succeeds, that read answers instead.
CALL_WORD_CODES = frozenset({"unknown_scope_value", "malformed_request", "wrong_ref_kind"})
#: NG failing on a read; the person hears just that, and NG's own detail (status, path) goes to the log.
NG_FAILURE_CODES = frozenset({"ng_error", "timeout"})
#: Codes whose own sentence is never shown (only CODE_WORDS is): the assistant's own call, an internal failure, NG
#: failing, and no_access - details go to the log. A sentence the tool wrote for the person is said as it stands.
UNSAID_CODES = MODEL_CALL_CODES | {"internal_error", "no_access"} | NG_FAILURE_CODES
CODE_WORDS: dict[str, str] = {
    "malformed_request": "a read was asked for in a form that could not be made",
    "unknown_tool": "a read was asked for that is not available here",
    "unknown_ref": "something asked about is not kept in this conversation",
    "wrong_ref_kind": "what was asked about cannot be read that way",
    "ref_not_in_context": "something from another conversation was asked about",
    "budget_exceeded": "the question needed more reads than one answer may make",
    # a platform, a kind, a map type or the word of a condition: whatever was asked that NG does not record here
    "unknown_scope_value": "a value was asked for that NG does not record here",
    "unknown_item": "an asked object is not in this installation",
    "unknown_selection": "the set asked about is not kept in this conversation",
    "unknown_family": "the measure asked for is not recorded for these objects",
    "unknown_measure": "the measure asked for is not recorded for these objects",
    "ng_error": "NG did not answer this read",
    "ng_not_configured": "no NG connection is configured",
    "no_access": NOT_CONFIRMED_SENTENCE,  # no guess at why - always the access check's one sentence
    "timeout": "the read did not finish in time",
    "internal_error": "a fault in this service stopped the answer",
    "result_expired": "the data read earlier is no longer kept",
    "selection_expired": "the set read earlier is no longer kept",
    "context_invalid": "the conversation could not be read",
    "context_expired": "the conversation is no longer kept",
    "cancelled": "the answer was cancelled",
    "unsupported": "this is outside what I can answer from NG's monitoring data and configuration",
    "ambiguous_subject": "it is not clear which object was meant",
    "period_required": "the period was not said",
    "period_mismatch": "the period read is not the period said",
}
#: NG failing on a read, by what it answered: a 4xx turned down the read as the assistant asked it (its own slip),
#: a 5xx is an error inside NG; with no answer at all CODE_WORDS["ng_error"] stands.
NG_STATUS_WORDS = {4: "I asked NG for it in a form NG does not accept",
                   5: "NG ran into an error of its own while answering"}


def ng_failure_words(code: str, status: int | None) -> str | None:
    """How NG failing on a read is said, by the status it answered; None when the code is not NG failing."""
    if code != "ng_error":
        return None
    return NG_STATUS_WORDS.get(status // 100 if isinstance(status, int) else 0) or CODE_WORDS["ng_error"]


@dataclass(frozen=True)
class SeenRefusal:
    """A refusal a tool answered this turn - the only source of an unavailable reason. `object_refs` are the
    refused call's objects (never one NOT_THE_SUBJECT excludes); `not_covered` are kinds the tool never answers
    for; `for_person` means its sentence is written for the person and said as-is."""

    tool: str
    code: str
    message: str
    object_refs: tuple[str, ...] = ()
    not_covered: tuple[tuple[str | None, str], ...] = ()
    for_person: bool = False
    #: Non-overlapping comparisons a period-mismatch refusal offers: (option value, how it's said).
    offers: tuple[tuple[str, str], ...] = ()
    #: Map types a refusal of a map read offers for "which map": (type key, NG's label).
    map_types: tuple[tuple[str, str], ...] = ()
    #: A later call of the same tool this turn that re-read what this refusal refused, once fixed; None if none did.
    put_right_by: str | None = None
    #: The model's own words refused (no object named), and a later call of the same tool answered.
    words_put_right: bool = False
    #: The HTTP status NG answered a failed read with (ng_error); None when it did not answer.
    status: int | None = None
    #: Things of one name to choose from, or names like one nothing wears: id, name, what, and what tells them apart.
    candidates: tuple[tuple[str, str, str, tuple[tuple[str, str], ...]], ...] = ()
    #: The name a look-up asked for when the tool found nothing of that name.
    asked: str | None = None
    #: Reads of NG this turn made after this 'not recorded' refusal, of the platform and kind it named.
    read_after: tuple[str, ...] = ()

    @classmethod
    def of(cls, tool: str, code: str, message: str, *, refs: Iterable[str] = (), detail: Any = None,
           put_right_by: str | None = None, words_put_right: bool = False,
           read_after: Iterable[str] = ()) -> "SeenRefusal":
        detail = detail if isinstance(detail, dict) else {}
        not_about = {str(ref) for ref in detail.get(NOT_THE_SUBJECT) or []}
        named = [ref for ref in detail.get("object_refs") or [] if is_ref(ref, "o")]
        objects = [ref for ref in named or [ref for ref in refs if is_ref(ref, "o")] if ref not in not_about]
        kinds = [(one.get("platform") or None, str(one["kind"])) for one in detail.get("not_covered") or []
                 if isinstance(one, dict) and one.get("kind")]
        offers = []
        if code == "period_mismatch" and detail.get("why") == "overlap":
            for one in detail.get("offer") or []:
                if isinstance(one, dict) and isinstance(one.get("said"), str) and one.get("period"):
                    offers.append((period_pair_value(one.get("period"), one.get("compare_period")), one["said"]))
        map_types = [(str(one["type"]), str(one.get("label") or one["type"]).strip())
                     for one in detail.get("types") or [] if isinstance(one, dict) and one.get("type")]
        status = detail.get("status") if code == "ng_error" and isinstance(detail.get("status"), int) else None
        asked = detail.get("asked") if code == "unknown_item" else None
        candidates = (_candidates(detail) if code == "ambiguous_subject"
                      else _candidates({"candidates": detail.get("like") or []}) if code == "unknown_item" else ())
        return cls(tool=tool, code=code, message=message, object_refs=tuple(dict.fromkeys(objects)),
                   not_covered=tuple(dict.fromkeys(kinds)), for_person=detail.get(FOR_PERSON) is True,
                   offers=tuple(dict.fromkeys(offers)), map_types=tuple(dict.fromkeys(map_types)),
                   put_right_by=put_right_by, words_put_right=words_put_right, status=status, candidates=candidates,
                   asked=asked.strip() if isinstance(asked, str) and asked.strip() else None,
                   read_after=tuple(read_after))

    def refuses_kind_of(self, obj: ObjectRef) -> bool:
        """True when this refusal says the tool does not answer for the kind of this object at all."""
        return any(kind == obj.kind and platform in (None, obj.platform) for platform, kind in self.not_covered)


#: What tells apart things of one name a refusal lists, in the order a label says it.
CANDIDATE_FIELDS = ("platform", "kind", "category", "class")


def _candidates(detail: dict[str, Any]) -> tuple[tuple[str, str, str, tuple[tuple[str, str], ...]], ...]:
    """The things of one name a refusal lists by their own id (custom_group_id, tag_id, ...); objects (item_id) are
    chosen by their refs instead."""
    out: list[tuple[str, str, str, tuple[tuple[str, str], ...]]] = []
    for key in ("candidates", "groups"):
        for one in detail.get(key) or []:
            if not isinstance(one, dict) or "item_id" in one:
                continue  # an object is chosen by its ref, never by an id a refusal listed
            ids = [name for name in one if name.endswith("_id") and one.get(name)]
            label = one.get("name") or one.get("label")
            if len(ids) != 1 or not isinstance(label, str) or not label.strip():
                continue
            what = ids[0][:-3].replace("_", " ")
            if key == "groups" and what == "group":
                what = "alert group"
            extras = tuple((name, str(one[name])) for name in CANDIDATE_FIELDS
                           if isinstance(one.get(name), str) and one[name].strip())
            extras += tuple((f"{name}_label", " ".join(str(one[f"{name}_label"]).split())) for name in CANDIDATE_FIELDS
                            if isinstance(one.get(f"{name}_label"), str) and one[f"{name}_label"].strip())
            out.append((str(one[ids[0]]), " ".join(label.split()), what, extras))
    return tuple(dict.fromkeys(out))


def period_pair_value(period: Any, compare: Any) -> str:
    """The value an option carries for a period comparison: its two arguments, serialized one way so the model
    resends exactly them."""
    return json.dumps({"period": period, "compare_period": compare}, sort_keys=True, separators=(",", ":"),
                      ensure_ascii=False)


@dataclass
class ComposeEnv:
    """What the composer reads: the turn's context and store, the NG client for live access checks, and what this
    turn's tools did."""

    ctx: CallContext
    store: RefStore
    ng: NgClient | None
    clock: Clock
    turn_seq: int
    catalog: Catalog | None = None
    state_freshness_s: int = 900
    #: NG's labels for this turn's classes/platforms/kinds, read once before composing; never fetched from here.
    names: DisplayNames = NO_NAMES
    refusals: list[SeenRefusal] = field(default_factory=list)
    #: What this turn's tools answered beside their stored results, as (tool, summary), in order.
    answered: list[tuple[str, dict[str, Any]]] = field(default_factory=list)
    #: Results made by this turn's tools: their data was read with the caller's key moments ago.
    fresh_results: set[str] = field(default_factory=set)
    #: Every draft of the answer being composed, so one draft can see what the others say.
    drafts: list[Any] = field(default_factory=list)
    #: Time words of this turn (core.period.periods_said), deciding what a course answers with; None outside chat.
    said: Said | None = None
    #: The person's sentence of this turn, None outside chat; only NG's names are looked for in it.
    sentence: str | None = None
    #: What each stored result said beside its data in this answer; said once per read (claims.once_per_read).
    beside_reads: set[tuple[str, str, str]] = field(default_factory=set, repr=False)
    #: Names from stored rows a title of this answer says (a parent, a group): the plain-words gate knows them.
    title_names: set[str] = field(default_factory=set, repr=False)
    #: The model's statement of what was asked (compose_answer's asked), checked by compose.asked.
    asked: list[Any] | None = None
    #: The question card declared before reading (compose.declared.Declared), checked by compose.declared; None
    #: when the turn has none.
    declared: Any = None
    #: Classes and platforms the sentence names, read through NG's vocabulary before composing (asked.ScopeWord).
    named: list[Any] = field(default_factory=list)
    #: What the sentence's vendor or model words name that this installation monitors nowhere, said beside the answer.
    unmonitored: list[str] = field(default_factory=list)
    #: What code could not list for a put-right (an object ref, or 'platform/kind'), with XorMon's refusal.
    unlisted: dict[str, str] = field(default_factory=dict)
    #: What reading each stored result gave in this answer: (result, data) or the refusal.
    _access: dict[str, Any] = field(default_factory=dict, repr=False)
    #: What NG lists above an object, by item id, read in this turn to tell objects of one name apart.
    _above: dict[str, list[Parent] | None] = field(default_factory=dict, repr=False)
    #: The held refs by folded name, listed once per answer to find the objects that share a name.
    _named: dict[str, list[ObjectRef]] | None = field(default=None, repr=False)
    _question_made: bool = field(default=False, repr=False)

    @property
    def timezone(self) -> str:
        return self.ctx.timezone

    def again(self) -> "ComposeEnv":
        """View for composing another answer of the same turn (the model's drafts put right): what one answer
        said/asked is dropped, everything else the turn knows is carried over."""
        return replace(self, drafts=[], beside_reads=set(), title_names=set(), _question_made=False, _named=None)


@dataclass(frozen=True)
class OnPage:
    """The chart on NG's page a part's measure was offered under: NG's title, the key the part shows, every key of
    that chart the thread holds on the same kind, and whether NG draws it over children (as their total)."""

    title: str
    key: str
    keys: frozenset[str]
    children: bool = False
    total: bool | None = None
    #: The set of the children NG says the chart counts, when NG says so.
    members_ref: str | None = None


#: Marks the concept among a gap claim's limits.
CONCEPT_LIMIT = "concept:"


@dataclass
class Part:
    """One composed claim and the block it is shown in. `merge` names what consecutive parts of one block type
    must share to be drawn as one block; None keeps the part on its own."""

    claim: dict[str, Any]
    #: value, table, comparison, timeseries, distribution, relations, text or question.
    block: str
    config: dict[str, Any] | None = None
    title: str | None = None
    badges: list[dict[str, str]] = field(default_factory=list)
    #: The object refs the claim answers (what R-PARTIAL counts as covered).
    covers: list[str] = field(default_factory=list)
    #: What the thread carries on from this claim: (subject label, measure label, window label, refs).
    carries: tuple[str, str, str, list[str]] | None = None
    merge: tuple[Any, ...] | None = None
    #: Plain text for the block when it isn't the claim's sentence (e.g. a question's options).
    fallback: str | None = None
    #: One row of an object's card (a property claim); two or more such parts about one object draw as one table.
    card: dict[str, Any] | None = None
    #: Also show the claim's sentence as text above the block (a chart has no sentence of its own).
    said_above: bool = False
    #: The side of an in/out (read/write) pair a one-object chart is; the other side's chart joins it.
    pair: Side | None = None
    #: The claim's sentence without its window, said in place of it once the answer has said that window.
    short: str | None = None
    #: The claim's sentence in pieces (a health verdict), laid out in the bubble while the claim still says them.
    layout: VerdictSaid | None = None
    #: The chart on NG's page the part's measure was offered under; a chart showing all its keys takes NG's title.
    page_chart: OnPage | None = None
    #: What an empty read's sentence says (facts._nothing_of), so the block says repeats of it once.
    nothing: dict[str, Any] | None = None
    #: The measures a value code computed from a table row was computed of (measures._table_value), so the asked
    #: check weighs the quantity by its inputs.
    computed_of: tuple[str, ...] = ()
    #: What a catalogue gap says NG does not collect (its words, and CONCEPT_LIMIT + the concept); such a claim
    #: covers only an ask of that quantity.
    limits: tuple[str, ...] = ()
    #: The conversation's objects by name with the page NG gave each, as composing knew them (compose.pages); the
    #: names its words say are linked from them. None until the answer is composed.
    pages: tuple[Any, ...] | None = field(default=None, compare=False, repr=False)


@dataclass
class Composed:
    parts: list[Part] = field(default_factory=list)
    questions: list[QuestionRecord] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)
    #: Names of NG's things the answer's titles say from stored rows (ComposeEnv.title_names).
    known: list[str] = field(default_factory=list)
    #: When the answer is said and whether its times named their zone (sentences.times_of); None outside composing.
    times: TimesSaid | None = None

    @property
    def verified(self) -> int:
        return sum(1 for part in self.parts if part.claim["verification"]["passed"])

    @property
    def failed(self) -> int:
        return sum(1 for part in self.parts if not part.claim["verification"]["passed"])


class Failed(Exception):
    """A draft failed one rule. `reason` is the check's detail, for the assistant/log only - the person reads
    failed_part's version instead. `missing` overrides MISSING_WORDS when it doesn't fit this failure."""

    def __init__(self, rule: str, code: str, reason: str, *, check: str | None = None,
                 said: str | None = None, missing: str | None = None, then: str | None = None) -> None:
        super().__init__(reason)
        self.rule = rule
        self.code = code if code in REFUSAL_CODES else "internal_error"
        self.reason = reason
        self.check = check or f"{rule}: {reason}"
        #: The whole sentence the person reads, in place of the one failed_part would make.
        self.said = said
        #: What the answer lacks, said after "I read ..., but".
        self.missing = missing
        #: What the person can ask instead, said after the sentence.
        self.then = then


def names_internal(text: str, known: Iterable[str] = ()) -> bool:
    """True when the text names something only the assistant sees (program_words), excluding known object names."""
    return bool(program_words(text, known))


def known_names(env: "ComposeEnv") -> list[str]:
    """The names of the objects this conversation holds, and of what is above them."""
    names: list[str] = []
    for obj in env.store.list_object_refs(env.ctx):
        names.append(obj.name)
        names += [one.name for one in ([obj.parent] if obj.parent else []) + list(obj.containers or [])]
    return names


def said_reason(reason: str, *, rule: str | None = None, code: str | None = None, known: Iterable[str] = (),
                for_person: bool = False) -> str:
    """The reason a person reads: the given sentence if it names nothing internal, else the rule's or code's plain
    words. Codes in UNSAID_CODES are always said in their own words (unless `for_person`), since their sentence
    quotes the model or is meant for the log."""
    if rule is None and code in UNSAID_CODES and not for_person:
        if code in NG_FAILURE_CODES or code == "internal_error":
            LOG.info("a refusal said to the person as '%s'; the tool said: %s", CODE_WORDS[code], reason)
        return CODE_WORDS[code]
    if reason and not names_internal(reason, known):
        return reason
    return RULE_WORDS.get(rule or "") or CODE_WORDS.get(code or "") or "I could not put the answer together"


def seen_said(env: "ComposeEnv", seen: SeenRefusal) -> str:
    """How a refusal of this turn is said to the person, via said_reason; NG failing is said by what it answered."""
    if not seen.for_person and seen.status is not None:
        return ng_failure_words(seen.code, seen.status) or CODE_WORDS[seen.code]
    return said_reason(seen.message, code=seen.code, known=known_names(env), for_person=seen.for_person)


#: Reads that list objects, and reads of their measures, for saying what a turn read.
_LISTED_BY = frozenset({"list_objects", "relations", "devices"})
_MEASURED_BY = frozenset({"read_metrics", "read_series", "read_table", "read_capacity_table", "read_properties",
                          "distribution", "aggregate_objects"})


def _listed_under(env: "ComposeEnv", result: Result) -> str | None:
    """The name of the object a listing was made under: its container, or the object whose children it lists."""
    args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
    scope = args.get("scope") if isinstance(args.get("scope"), dict) else {}
    ref = (scope.get("container_ref") if result.tool == "list_objects" else
           args.get("object_ref") if result.tool == "relations" and args.get("direction") == "children" else None)
    if not is_ref(ref, "o"):
        return None
    try:
        return env.store.get_object_ref(env.ctx, ref).name or None
    except Refusal:
        return None


def _and_list(items: list[str]) -> str:
    return items[0] if len(items) == 1 else ", ".join(items[:-1]) + " and " + items[-1]


def what_was_read(env: "ComposeEnv", *, unread_only: bool = False) -> str | None:
    """What this turn read, said plainly ('this turn listed 16 E-series Volumes and 56 Dell Compellent Volumes and
    read none of their measures'), or what of the sentence's measures no read of it read ('I listed 16 <kind> on
    <object> and 56 <kind>, but did not read their read IOPS and write IOPS'); None when it listed nothing, and with
    `unread_only` when nothing of the sentence's measures is left unread."""
    from .evidence import sentence_concepts_unread  # the checks load after the base
    from .sentences import plural_of  # the sentences load after the base

    listed: dict[tuple[str, str], dict[str | None, int]] = {}
    measured = False
    for ref in sorted(env.fresh_results, key=lambda one: (len(one), one)):
        try:
            result = env.store.get_result(env.ctx, ref)
        except Refusal:
            continue
        measured |= result.tool in _MEASURED_BY
        held = own_selection(env, result) if result.tool in _LISTED_BY else None
        under = _listed_under(env, result) if held is not None else None
        for grain in held.grains if held is not None else []:
            counts = listed.setdefault((grain.platform, grain.kind), {})
            counts[under] = max(counts.get(under, 0), grain.count)
    if not listed:
        return None

    def objects(key: tuple[str, str], count: int) -> str:
        label = env.names.kind_label(*key) or key[1]
        return f"{env.names.platform_label(key[0]) or key[0]} {plural_of(label) if count != 1 else label}"

    unread = {key: said for key, said in sentence_concepts_unread(env, list(listed)).items() if said}
    if not unread:
        if unread_only:
            return None
        said = [f"{max(counts.values())} {objects(key, max(counts.values()))}" for key, counts in listed.items()]
        return f"this turn listed {_and_list(said)}" + ("" if measured else " and read none of their measures")
    # a listing of the whole kind says all of it; else each object it was listed under is named
    named = [f"{count} {objects(key, count)}" + (f" on {under}" if under else "")
             for key, counts in listed.items()
             for under, count in ([(None, counts[None])] if None in counts else counts.items())]
    if len(unread) == len(listed) and len({tuple(one) for one in unread.values()}) == 1:
        what = f"their {_and_list(next(iter(unread.values())))}"
    else:
        what = " and ".join(f"the {_and_list(said)} of the {objects(key, 2)}" for key, said in unread.items())
    return f"I listed {_and_list(named)}, but did not read {what}"


#: Refusals about the turn itself, never about what was read.
_TURN_CODES = ("context_invalid", "context_expired", "cancelled")


def refusals_standing(env: "ComposeEnv") -> list[SeenRefusal]:
    """The refusals of this turn that still say why the answer is missing, in order: not put right by a later call,
    and not about the assistant's own call or period."""
    return [one for one in env.refusals if one.code not in _TURN_CODES and one.put_right_by is None
            and not one.words_put_right and (one.for_person or (one.code not in MODEL_CALL_CODES
                                                                and one.code not in ("period_mismatch",
                                                                                     "period_required")))]


def what_happened(env: "ComposeEnv", *, given_up: bool = False) -> str | None:
    """What stopped this turn's reads: the newest refusal not about the assistant's own call and not put right by a
    later call, via seen_said; if every refusal was about the assistant's own calls, READS_NOT_MADE; if every one was
    put right, what the turn read. With nothing refused, what the turn read when the assistant gave up for a reason
    of its own (`given_up`), else None."""
    held = [one for one in env.refusals if one.code not in _TURN_CODES]
    if not held:
        return what_was_read(env) if given_up else None
    if all(one.put_right_by is not None or one.words_put_right for one in held):
        # a call put right later says nothing of why the answer is missing: what was read is said instead
        return what_was_read(env) or READS_NOT_MADE
    standing = refusals_standing(env)
    return seen_said(env, standing[-1]) if standing else READS_NOT_MADE


class AskInstead(Exception):
    """A draft's subject is a candidate: a question takes the claim's place."""

    def __init__(self, subject: ObjectRef) -> None:
        super().__init__(subject.ref)
        self.subject = subject


def claim_kinds() -> tuple[str, ...]:
    return tuple(schemas.documents()[schemas.full_ref("claim")]["$defs"]["ClaimKind"]["enum"])


def new_claim(env: ComposeEnv, kind: str, *, text: str, rule: str, checks: list[str], failed: list[str],
              passed: bool, object_refs: list[str] | None = None, selection_ref: str | None = None,
              count_found: int | None = None, result_refs: list[str] | None = None, tool: str | None = None,
              rows_used: int | None = None, reloaded: bool = False, derived: dict[str, Any] | None = None,
              measure_ref: str | None = None, window: dict[str, Any] | None = None,
              values_mode: str | None = None) -> dict[str, Any]:
    """The part every claim has (claim.json ClaimBase); the caller adds its kind's own fields. A claim's sentence
    is flattened to one line - except a doc_answer, which keeps its paragraphs."""
    if kind != "doc_answer":
        text = one_line(text)
    return {
        "id": env.store.allocate_ref(env.ctx, "c"),
        "kind": kind,
        "turn_seq": env.turn_seq,
        "subject": {"object_refs": list(dict.fromkeys(object_refs or [])), "selection_ref": selection_ref,
                    "subject_count_found": count_found},
        "source": {"result_refs": [ref for ref in result_refs or [] if is_ref(ref, "r")], "tool": tool,
                   "rows_used": rows_used, "reloaded": reloaded, "derived": derived},
        "measure_ref": measure_ref,
        "window": window,
        "values_mode": values_mode,
        "text": text,
        "verification": {"rule": rule, "checks": list(checks), "failed": list(failed), "passed": passed},
    }


def unavailable_part(env: ComposeEnv, code: str, reason: str, *, rule: str = "R-REASON-CODE",
                     checks: list[str] | None = None, failed: list[str] | None = None, tool: str | None = None,
                     failed_kind: str | None = None, about: ObjectRef | None = None,
                     result_refs: list[str] | None = None, covers: Iterable[str] = (),
                     said: str | None = None, then: str | None = None, plain: bool = False) -> Part:
    """An unavailable claim and its text block. `covers` are the objects the refusal answers besides `about`.
    `said` is the person's sentence if the caller already composed one; otherwise it's derived from the rule/code.
    `then` is said after it (what the person can ask instead); the claim's reason stays the reason alone. `plain`
    says the sentence alone, without 'I could not answer this': a fact the catalogue gives, not a failure."""
    code = code if code in REFUSAL_CODES else "internal_error"
    failed = list(failed or [])
    if said is None:
        if failed and rule not in TURN_RULES:
            said = RULE_WORDS.get(rule) or said_reason(reason, rule=rule, code=code, known=known_names(env))
        else:
            said = said_reason(reason, rule=rule if failed else None, code=code, known=known_names(env))
    text = end_sentence(said) if plain else unavailable_sentence(said, about.name if about else None)
    if then:
        text = f"{text} {end_sentence(then)}"
    answered = list(dict.fromkeys(([about.ref] if about else []) + list(covers)))
    claim = new_claim(env, "unavailable", text=text, rule=rule, checks=checks or [], failed=failed,
                      passed=not failed, object_refs=answered, result_refs=result_refs)
    claim.update({"reason_code": code, "reason": end_sentence(said), "tool": tool,
                  "failed_claim_kind": failed_kind if failed_kind in claim_kinds() else None})
    return Part(claim=claim, block="text", covers=answered, merge=("text",))


#: What each tool reads, as a person says it after "I read": {measure} is the measure's name, {query} what a search
#: looked for.
READ_WORDS: dict[str, str] = {
    "read_metrics": "{measure}", "read_series": "the samples of {measure}", "distribution": "the spread of {measure}",
    "pick_from_result": "a value picked from an earlier read", "read_properties": "the configuration",
    "relations": "the related objects", "topology": "the topology map", "list_topology_types": "the topology maps",
    "health": "the health", "alerts_active": "the active alerts", "alert_events": "the alert history",
    "data_status": "whether NG collects the data", "health_history": "the health history",
    "alert_rules": "the alert rules", "advisor": "the sizing advice",
    "capacity_forecast": "the capacity forecast", "logs": "the log lines", "custom_groups": "the custom groups",
    "tags": "the tags", "reports": "the scheduled reports", "devices": "the monitored devices",
    "list_objects": "the list of objects", "narrow_selection": "the narrowed list",
    "combine_selections": "the combined list", "search_objects": "the objects whose name matches {query}",
    "find_by_address": "the objects with the address {query}", "search_docs": "the manual",
    "about": "what this installation monitors",
}
#: Tools whose read is said by what it looked for ({query}), never by whom it found.
QUERY_READS = {"search_objects": ("query",), "find_by_address": ("value", "address", "query")}


def _subject_words(env: ComposeEnv, result: Result) -> str | None:
    """Whom a read was for, as said after what was read: 'of' its objects (a few by name), else 'of' the set it was
    read for, else 'of' the objects of its scope by NG's labels."""
    if result.tool in QUERY_READS:
        return None
    names = []
    for ref in result.subject.object_refs:
        try:
            names.append(env.store.get_object_ref(env.ctx, ref).name)
        except Refusal:
            continue
    if names:
        return f"of {listed_names(list(dict.fromkeys(names)))}"
    held = asked_selection(env, result)
    if held is not None:
        return f"of {held.total_count} object{'s' if held.total_count != 1 else ''}"
    scope = result.subject.scope if isinstance(result.subject.scope, dict) else {}
    said = objects_words(env.names, scope, env.store.list_object_refs(env.ctx))
    return f"of {said}" if said else None


def _what_read(env: ComposeEnv, result: Result, template: str) -> str | None:
    """READ_WORDS filled from the read: its measure's name, what a search looked for; None when a field is not held."""
    measure = None
    if "{measure}" in template:
        for held in measures_read(result)[:1]:
            try:
                measure = measure_name(env.store.get_measure_ref(env.ctx, held))
            except Refusal:
                measure = None
        if not measure:
            return None
    args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
    query = next((one_line(args[key]) for key in QUERY_READS.get(result.tool, ())
                  if isinstance(args.get(key), str) and args[key].strip()), None)
    if "{query}" in template and not query:
        return None
    what = template.format(measure=measure or "", query=f'"{query}"' if query else "")
    subject = _subject_words(env, result)
    if result.tool == "list_objects" and subject:
        what = "the list"  # 'the list of the Commvault MediaAgents'
    return " ".join(part for part in (what, subject or "") if part)


def offer_words(env: ComposeEnv, refs: Iterable[Any]) -> str | None:
    """What a draft's first stored result read, said as something the person can ask to be shown: 'the capacity
    forecast of Dell Compellent Pools' (the window by its label only). None when nothing is held for it."""
    ref = next((one for one in refs if is_ref(one, "r")), None)
    if ref is None:
        return None
    try:
        result = env.store.get_result(env.ctx, ref)
    except Refusal:
        return None
    template = READ_WORDS.get(result.tool)
    what = _what_read(env, result, template) if template is not None else None
    if what is None:
        return None
    window = result.window.label if result.window is not None else ""
    if window[:4].casefold() == "the ":
        window = f"in {window}"  # 'the alert history of app01 in the last 7 days, ending now'
    return " ".join(part for part in (what, window) if part)


#: How a title says whose the rows of a listing are, by the thing its read was scoped to.
OWNER_WORDS = {"custom_group": "in custom group {name}", "tag": "carrying the tag {name}"}


def owners_of(env: ComposeEnv, result: Result) -> list[str]:
    """Whose the rows of a result are, as a title says it after them ('in custom group SOR', 'on compellent01'),
    from the result's own scope and summary; each name is known to the plain-words gate."""
    scope = result.subject.scope if isinstance(result.subject.scope, dict) else {}
    owners: list[str] = []
    for key, words in OWNER_WORDS.items():
        held = scope.get(key)
        if isinstance(held, dict) and isinstance(held.get("name"), str) and held["name"].strip():
            owners.append(words.format(name=one_line(held["name"])))
            env.title_names.add(one_line(held["name"]))
    container = scope.get("container_ref")
    if is_ref(container, "o"):
        try:
            name = env.store.get_object_ref(env.ctx, str(container)).name
        except Refusal:
            name = None
        if name:
            owners.append(f"on {name}")
            env.title_names.add(name)
    summary = result.summary if isinstance(result.summary, dict) else {}
    of = summary.get("of") if result.tool == "relations" else None
    if isinstance(of, dict) and isinstance(of.get("name"), str) and of["name"].strip():
        name = one_line(of["name"])
        owners.append(f"under {name}" if summary.get("rows_are") == "child" else f"related to {name}")
        env.title_names.add(name)
    return owners


def read_words(env: ComposeEnv, refs: Iterable[Any]) -> str | None:
    """What a draft's first stored result read, as a person says it: 'power usage of esxi-04 this week (...)'.
    None when the draft names no result this conversation holds."""
    ref = next((one for one in refs if is_ref(one, "r")), None)
    if ref is None:
        return None
    try:
        result = env.store.get_result(env.ctx, ref)
    except Refusal:
        return None
    what = _what_read(env, result, READ_WORDS.get(result.tool, "the data")) or " ".join(
        part for part in ("the data", _subject_words(env, result) or "") if part)
    # only a measure's newest sample is 'right now'; events and log lines were read over a span
    said = window_phrase if measures_read(result) else span_phrase
    window = said(result.window.to_json()) if result.window is not None else ""
    return " ".join(part for part in (what, window) if part)


def ended_part(env: ComposeEnv, code: str, reason: str, *, failed: list[str]) -> Part:
    """A turn that ended without an answer, said by what it tried: the reads it made (or what stopped them) and what
    the person can ask instead - never that no answer 'could be put together'."""
    standing = [one for one in refusals_standing(env) if not _measured_since(env, one)] if code != "timeout" else []
    unread = what_was_read(env, unread_only=True) if code != "timeout" and not standing else None
    if unread:
        # what the sentence asks of the listed objects was not read: a bare list of them is no offer
        return unavailable_part(env, code, reason, rule="R-END", failed=failed, said=unread, then=ASK_AGAIN)
    stopped = _stopped_by(env, standing[-1]) if standing else None
    if stopped:
        # a refusal that stands (XorMon failing on a read) is why, not what was read before it
        failing = standing[-1].code in NG_FAILURE_CODES or standing[-1].code == "no_access"
        return unavailable_part(env, code, reason, rule="R-END", failed=failed, said=stopped,
                                then=None if failing else ASK_AGAIN)
    reads = sorted((ref for ref in env.fresh_results if _answered_read(env, ref)),
                   key=lambda ref: (parse_ref(ref) or ("", 0))[1])
    said = [one for one in (offer_words(env, [ref]) or read_words(env, [ref]) for ref in reads[:NAMES_SAID]) if one]
    why = ENDED_TIMEOUT if code == "timeout" else ENDED_NO_ANSWER.format(it="it" if len(said) == 1 else "them")
    if said:
        stop = ENDED_READ.format(read=listed_names(said), why=why)
    elif code == "timeout":
        stop = ENDED_TIMEOUT
    else:
        stop = _what_stopped(env) or said_reason(reason, rule="R-END", code=code, known=known_names(env))
    # measures were asked: a bare list of the objects is no offer
    offer = None if _asks_measures(env) else next((one for one in (offer_words(env, [ref]) for ref in reads) if one),
                                                  None)
    then = ASK_INSTEAD.format(what=offer) if offer else ASK_AGAIN
    return unavailable_part(env, code, reason, rule="R-END", failed=failed, said=stop, then=then)


def _measured_since(env: ComposeEnv, seen: SeenRefusal) -> bool:
    """A later read of the objects a 'not recorded' refusal named measured them, so it is no longer why the answer
    is missing (runner.reads_after keeps only such reads)."""
    if seen.code not in ("unknown_measure", "unknown_family"):
        return False
    for ref in seen.read_after:
        try:
            result = env.store.get_result(env.ctx, ref)
        except Refusal:
            continue
        if ref in env.fresh_results and result.tool not in _NOT_READS and measures_read(result):
            return True
    return False


def _asks_measures(env: ComposeEnv) -> bool:
    """The sentence names a measure the catalogue knows, or the turn looked measures up for it."""
    from .evidence import sentence_mentions_of  # the checks load after the parts

    return bool(sentence_mentions_of(env)) or any(tool == "capabilities" for tool, _summary in env.answered or ())


def _what_stopped(env: ComposeEnv) -> str | None:
    """What stopped a turn's reads, in the code's own words unless the tool wrote them for the person: a refused
    call may quote words the assistant made up."""
    seen = next((one for one in reversed(env.refusals) if one.code not in ("context_invalid", "context_expired",
                                                                          "cancelled")), None)
    if seen is None:
        return None
    return _stopped_by(env, seen)


def _stopped_by(env: ComposeEnv, seen: SeenRefusal, own_words: frozenset[str] = MODEL_CALL_CODES) -> str | None:
    """How a refusal is said: as written only when it was written for the person or NG failed."""
    if seen.for_person or seen.status is not None:
        return seen_said(env, seen)
    return READS_NOT_MADE if seen.code in own_words else CODE_WORDS.get(seen.code)


#: Tools whose results are not reads of NG's data a person can be shown (the answer itself, a page of a read).
_NOT_READS = frozenset({"compose_answer", "read_result"})


def _answered_read(env: ComposeEnv, ref: str) -> bool:
    try:
        return env.store.get_result(env.ctx, ref).tool not in _NOT_READS
    except Refusal:
        return False


def failed_part(env: ComposeEnv, draft: dict[str, Any], exc: Failed, checks: list[str], *,
                about: ObjectRef | None = None) -> Part:
    """A draft that failed a check, said to the person as what was read and what the answer lacks; the check itself
    stays in the claim's verification for the assistant and the log."""
    refs = [ref for ref in draft.get("result_refs") or [] if isinstance(ref, str)]
    read = read_words(env, refs)
    missing = exc.missing or MISSING_WORDS.get(exc.rule)
    if exc.said:
        said = exc.said
    elif read and missing:
        said = f"I read {read}, but {missing}"
    else:
        said = RULE_WORDS.get(exc.rule) or "I could not put the answer together"
    # a draft that does not fit the data it names is this service's slip, not a malformed question
    slip = exc.code == "malformed_request"
    code = "internal_error" if slip else exc.code
    offer = offer_words(env, refs) if read and slip and exc.rule in OFFER_AFTER else None
    return unavailable_part(env, code, exc.reason, rule=exc.rule, checks=checks, failed=[exc.check],
                            failed_kind=draft.get("kind"), about=about, result_refs=refs, said=said,
                            then=exc.then or (ASK_INSTEAD.format(what=offer) if offer else None))


def tools_for_kind(kind: str) -> set[str]:
    """The tools whose results a claim of this kind may rest on (x-claims in tools.json)."""
    return {name for name, sig in schemas.tool_signatures().items() if kind in (sig.get("x-claims") or [])}


def subject_of(env: ComposeEnv, ref: str, checks: list[str]) -> ObjectRef:
    """R-SUBJECT: an object ref of this conversation that is determined or confirmed; a candidate is asked about."""
    try:
        obj = env.store.get_object_ref(env.ctx, ref)
    except Refusal as exc:
        raise Failed("R-SUBJECT", exc.code, exc.message) from None
    if obj.status == "candidate":
        raise AskInstead(obj)
    checks.append(f"R-SUBJECT: {obj.ref} is {obj.status}")
    return obj


def checked_read(env: ComposeEnv, ref: str) -> tuple[Result, Any] | Refusal:
    """The result and its data, or the refusal that says why they can't be shown. A fresh result from this turn is
    trusted as-is; an older one goes through a live access check. Cached for this answer, so one NG call serves
    several claims on the same result."""
    if ref in env._access:
        return env._access[ref]
    outcome: tuple[Result, Any] | Refusal
    if ref in env.fresh_results:
        try:
            outcome = (env.store.get_result(env.ctx, ref), env.store.read_result_data(env.ctx, ref))
        except Refusal as exc:
            outcome = exc
    elif env.ng is None:
        outcome = Refusal("ng_not_configured", "the stored data cannot be shown before access is checked, and no NG "
                                               "client is configured")
    else:
        try:
            read = read_checked(env.store, env.ctx, env.ng, ref, now_ms=env.clock())
            outcome = (read.result, read.data)
        except Refusal as exc:
            outcome = exc
    env._access[ref] = outcome
    return outcome


def source_of(env: ComposeEnv, ref: str, kind: str, checks: list[str], *,
              tools: Iterable[str] | None = None) -> tuple[Result, Any]:
    """R-SOURCE: a result of this conversation, read by a tool that gives this kind of claim, with its data present
    and visible to the caller now. R-SOURCE reads the data, never only the identity."""
    try:
        result = env.store.get_result(env.ctx, ref)
    except Refusal as exc:
        raise Failed("R-SOURCE", exc.code, exc.message) from None
    allowed = set(tools) if tools is not None else tools_for_kind(kind)
    if result.tool not in allowed:
        said = kind.replace("_", " ")
        article = "an" if said[:1] in "aeiou" else "a"
        # the assistant is told what the read does give, so its next draft over the same read can be right
        gives = (schemas.tool_signatures().get(result.tool) or {}).get("x-claims") or []
        gives_words = f"; it gives {', '.join(str(one) for one in gives)} drafts" if gives else ""
        if kind == "count" and result.tool == "read_properties":
            gives_words += (". For a requested property condition, call narrow_selection on the same held "
                            "selection_ref using conditions with the returned property key, operator and requested "
                            "value; then draft count or none_passed over its new result. For an unfiltered property "
                            "listing, use a property draft")
        if result.tool == "read_series" and not isinstance((result.recipe.args or {}).get("detect"), dict):
            # a chart read is drafted as a value (an events read is not a chart)
            gives_words += (". A read_series result is drawn as its chart by a value draft over it, with the subject "
                            "it was read for (its selection_ref or object_refs; none for a scope); absence is only for "
                            "a read that holds no samples")
        raise Failed("R-SOURCE", "malformed_request", f"{ref} was read by {result.tool}, which does not give "
                                                      f"{article} {said} answer{gives_words}",
                     missing="that read does not answer this question as it was asked")
    read = checked_read(env, ref)
    if isinstance(read, Refusal):
        # the data was read before; what stops it now (access, expiry, NG) is what the person reads
        raise Failed("R-SOURCE", read.code, read.message,
                     missing=said_reason(read.message, code=read.code, known=known_names(env)))
    result, data = read
    how = "read in this turn" if ref in env.fresh_results else "access checked now"
    checks.append(f"R-SOURCE: {ref} from {result.tool}, data present, {how}")
    return result, data


def draft_source(env: ComposeEnv, draft: dict[str, Any], kind: str, checks: list[str], *, index: int = 0,
                 tools: Iterable[str] | None = None) -> tuple[Result, Any]:
    """The result a draft rests on, by R-SOURCE."""
    refs = draft.get("result_refs") or []
    if len(refs) <= index:
        refused = _reads_refused(env) if index == 0 else None
        if refused is not None:
            raise refused
        raise Failed("R-SOURCE", "malformed_request", "the draft names no stored result it rests on"
                     if index == 0 else "the draft names no second result")
    return source_of(env, refs[index], kind, checks, tools=tools)


def _reads_refused(env: ComposeEnv) -> Failed | None:
    """Why a draft rests on no read, when every read of this turn was refused; None when some read answered."""
    held = [one for one in env.refusals if one.put_right_by is None
            and one.code not in ("context_invalid", "context_expired", "cancelled")]
    if not held or any(_answered_read(env, ref) for ref in env.fresh_results):
        return None
    seen = next((one for one in reversed(held) if one.for_person or one.status is not None), held[-1])
    # a refused call's own words may be ones the model made up, so they are never said as a fact
    said = _stopped_by(env, seen, MODEL_CALL_CODES | CALL_WORD_CODES) or READS_NOT_MADE
    return Failed("R-SOURCE", seen.code, f"the draft names no stored result it rests on, and {seen.tool} refused its "
                                         f"call ({seen.code}) in this turn: call it again put right as the refusal "
                                         "says and draft over what it reads",
                  said=said, then=None if seen.code in NG_FAILURE_CODES or seen.code == "no_access" else ASK_AGAIN)


def measures_read(result: Result) -> list[str]:
    """The measures a result was read for: its subject's, and the one its arguments name."""
    read = list(result.subject.measure_refs)
    recipe_measure = result.recipe.args.get("measure_ref") if isinstance(result.recipe.args, dict) else None
    if isinstance(recipe_measure, str) and recipe_measure not in read:
        read.append(recipe_measure)
    return read


def measure_of(env: ComposeEnv, asked: Any, result: Result, checks: list[str]) -> MeasureRef:
    """R-MEASURE: the measure is the one the result was read for. A draft need not name it when the result was read
    for one measure; a measure the draft names is a hint that must be that one."""
    read = measures_read(result)
    if not asked:
        if len(read) != 1:
            raise Failed("R-MEASURE", "malformed_request",
                         f"{result.ref} was read for no measure; it holds no measured value" if not read else
                         f"{result.ref} was read for {', '.join(read)}; the draft must name which")
        asked = read[0]
    elif asked not in read:
        raise Failed("R-MEASURE", "malformed_request", f"{result.ref} was read for {', '.join(read) or 'no measure'}"
                                                       f", not for {asked}")
    try:
        measure = env.store.get_measure_ref(env.ctx, asked)
    except Refusal as exc:
        raise Failed("R-MEASURE", exc.code, exc.message) from None
    checks.append(f"R-MEASURE: {asked} is the measure {result.ref} was read for")
    return measure


def window_of(result: Result, checks: list[str], *, required: bool = True) -> dict[str, Any] | None:
    """R-WINDOW: the window is copied from the result, never made up."""
    if result.window is None:
        if required:
            raise Failed("R-WINDOW", "malformed_request", f"{result.ref} carries no window")
        return None
    checks.append(f"R-WINDOW: copied from {result.ref}")
    return result.window.to_json()


def own_selection(env: ComposeEnv, result: Result) -> Selection | None:
    """The set the result itself made (the selection whose result is this one): the only set whose size may stand
    for what the result answered."""
    for held in env.store.list_selections(env.ctx):
        if held.result_ref == result.ref:
            return held
    return None


def asked_selection(env: ComposeEnv, result: Result) -> Selection | None:
    """The set the result was read for (its subject), when it was read for one: context of an answer, never its
    count."""
    ref = result.subject.selection_ref
    if not is_ref(ref, "s"):
        return None
    try:
        return env.store.get_selection(env.ctx, ref)
    except Refusal:
        return None


def selection_of(env: ComposeEnv, result: Result, draft: dict[str, Any] | None = None) -> Selection | None:
    """The set a claim on this result is about: the one the result made, else the one it was read for. A draft's
    set is never taken in their place (selection_hint checks that it agrees)."""
    return own_selection(env, result) or asked_selection(env, result)


def _made_from_whole(env: ComposeEnv, result: Result, ref: str) -> bool:
    """The set the result's own set was made from, every member kept (a table read over it, not filtered or cut)."""
    own = own_selection(env, result)
    if own is None or ref not in own.origin.derived_from:
        return False
    try:
        source = env.store.get_selection(env.ctx, ref)
    except Refusal:
        return False
    return (own.complete and source.complete and own.total_count == source.total_count
            and set(own.item_ids) == set(source.item_ids))


def selection_hint(env: ComposeEnv, draft: dict[str, Any], result: Result, checks: list[str]) -> None:
    """For a set-based claim, a set named by the draft must be the one the result made or was read for; any other
    is a failed check. Not checked for a claim about one object."""
    hint = (draft.get("subject") or {}).get("selection_ref")
    if not hint:
        return
    held = {one.ref for one in (own_selection(env, result), asked_selection(env, result)) if one is not None}
    if hint not in held and not _made_from_whole(env, result, hint):
        raise Failed("R-SUBJECT", "malformed_request",
                     f"the draft names {hint}, but {result.ref} was read for "
                     f"{', '.join(sorted(held)) if held else 'no stored set'}",
                     missing="not for the set the answer is about")
    checks.append(f"R-SUBJECT: {hint} is the set of {result.ref}")


def held_object_of(env: ComposeEnv, row: dict[str, Any]) -> ObjectRef | None:
    """The object ref this conversation holds for a stored row: its object_ref, else the ref held for its item id."""
    ref = row.get("object_ref")
    if is_ref(ref, "o"):
        try:
            return env.store.get_object_ref(env.ctx, ref)
        except Refusal:
            return None
    item_id = row.get("item_id")
    if isinstance(item_id, str) and item_id:
        held = env.store.object_refs_for_item(env.ctx, item_id)
        return held[0] if held else None
    return None


def _hold_row_object(env: ComposeEnv, result: Result, rows: list[dict[str, Any]], at: int) -> ObjectRef | None:
    """A ref for the object of a row a draft points at, when this turn read it and the conversation holds none yet:
    NG named it exactly in the row, as a ranking's rows get theirs. The read's other rows of its name get theirs too,
    so the answer tells them apart by the parent their rows name."""
    if result.ref not in env.fresh_results:
        return None
    name = rows[at].get("name")
    made = None
    for index, row in enumerate(rows):
        if index != at and (not isinstance(name, str) or _folded(str(row.get("name") or "")) != _folded(name)
                            or held_object_of(env, row) is not None):
            continue
        obj = _listed_row(env, result, row)
        made = obj if index == at else made
    env._named = None  # the names held changed
    return made


def _listed_row(env: ComposeEnv, result: Result, row: dict[str, Any]) -> ObjectRef | None:
    item_id, name, platform, kind = (row.get(key) for key in ("item_id", "name", "platform", "kind"))
    if not all(isinstance(one, str) and one for one in (item_id, name, platform, kind)):
        return None
    class_ = row.get("class") or next((one.grain.class_ for one in _measures_of(env, result)
                                       if one.grain.platform == platform), None)
    now = env.clock()
    try:
        obj = ObjectRef(ref=env.store.allocate_ref(env.ctx, "o"), item_id=item_id, class_=class_, platform=platform,
                        kind=kind, name=name, parent=None, verified_by="listing", verified_at=now,
                        status="determined", candidates_found=1,
                        origin=Origin(turn_seq=env.turn_seq, how="listed", phrase=None,
                                      from_ref=result.subject.selection_ref, matched_words=None),
                        access_checked_at=now)
    except ValueError:
        return None  # a platform or kind key NG spelled in a way a ref cannot hold
    env.store.put_object_ref(env.ctx, obj)
    return obj


def _measures_of(env: ComposeEnv, result: Result) -> list[MeasureRef]:
    out = []
    for ref in getattr(result.subject, "measure_refs", None) or []:
        try:
            out.append(env.store.get_measure_ref(env.ctx, ref))
        except Refusal:
            continue
    return out


def implied_object(env: ComposeEnv, result: Result, data: Any, row: dict[str, Any] | None) -> str | None:
    """The object a draft that names none is about: the row it points at, else the one object read for, else the
    object of its only row. None if the result doesn't tell (the draft must then name it)."""
    row = row or {}
    position = row.get("position")
    rows = rows_of(data, "rows") or rows_of(data, "series") or rows_of(data)
    if position is not None:
        if isinstance(position, int) and 0 <= position < len(rows):
            held = held_object_of(env, rows[position]) or _hold_row_object(env, result, rows, position)
            return held.ref if held is not None else None
        return None
    if len(result.subject.object_refs) == 1:
        return result.subject.object_refs[0]
    objects = {one.get("item_id") for one in rows if one.get("item_id")}
    if len(objects) == 1:
        held = held_object_of(env, rows[0])
        return held.ref if held is not None else None
    return None


def first_field(row: dict[str, Any], *names: str) -> Any:
    """The first of these fields a row carries with a value."""
    for name in names:
        value = row.get(name)
        if value is not None and value != "":
            return value
    return None


def _rank_key(pick: str, rows: list[dict[str, Any]], value_of: Callable[[dict[str, Any]], Any]
              ) -> dict[str, Any] | None:
    valued = [row for row in rows if is_number(value_of(row))]
    if not valued:
        return None
    if pick == "max":
        return max(valued, key=value_of)
    if pick == "min":
        return min(valued, key=value_of)
    return None


def row_for(result: Result, rows: list[dict[str, Any]], obj: ObjectRef | None, selector: dict[str, Any] | None,
            checks: list[str], *, value_of: Callable[[dict[str, Any]], Any] | None = None) -> tuple[int, dict]:
    """R-ROW-FOR-TARGET: the row the selector points at, and it is the subject's row. Without an object the row
    is found by its position, its object ref or a pick over the whole result."""
    selector = selector or {}
    position = selector.get("position")
    if position is not None:
        if not 0 <= position < len(rows):
            raise Failed("R-ROW-FOR-TARGET", "malformed_request", f"{result.ref} has no row {position}")
        index, row = position, rows[position]
        if obj is not None and row.get("item_id") != obj.item_id:
            raise Failed("R-ROW-FOR-TARGET", "malformed_request",
                         f"row {position} of {result.ref} is not the row of {obj.name}")
    elif obj is not None:
        found = [(at, one) for at, one in enumerate(rows) if one.get("item_id") == obj.item_id]
        if not found:
            raise Failed("R-ROW-FOR-TARGET", "malformed_request", f"{result.ref} holds no row for {obj.name}",
                         missing=f"it holds nothing for {obj.name}")
        index, row = found[0]
    elif selector.get("object_ref"):
        wanted = selector["object_ref"]
        # stored rows of a search keep the object's ref as ref, other reads as object_ref
        found = [(at, one) for at, one in enumerate(rows) if wanted in (one.get("object_ref"), one.get("ref"))]
        if not found:
            raise Failed("R-ROW-FOR-TARGET", "malformed_request", f"{result.ref} holds no row for {wanted}")
        index, row = found[0]
    elif selector.get("pick") in ("max", "min") and value_of is not None:
        chosen = _rank_key(selector["pick"], rows, value_of)
        if chosen is None:
            raise Failed("R-PRESENT", "malformed_request", f"{result.ref} holds no value to pick")
        index, row = rows.index(chosen), chosen
    elif selector.get("pick") in ("first", "oldest") and rows:
        index, row = 0, rows[0]
    elif selector.get("pick") in ("last", "newest") and rows:
        index, row = len(rows) - 1, rows[-1]
    else:
        raise Failed("R-ROW-FOR-TARGET", "malformed_request", "the draft does not say which row of "
                                                              f"{result.ref} it means")
    checks.append(f"R-ROW-FOR-TARGET: row {index} of {result.ref}"
                  + (f", the row of {obj.name}" if obj is not None else ""))
    return index, row


def one_of(env: ComposeEnv, obj: ObjectRef) -> int | None:
    """R-CARDINALITY: how many objects the user's words found, when the claim covers one of several they did not
    single out; None once the words or the person decided which one it is."""
    if obj.status != "candidate" or obj.candidates_found <= 1:
        return None
    return obj.candidates_found


#: The most reads of what is above objects one turn makes to tell objects of one name apart in its answers.
MAX_PLACE_READS = 8


def read_above_once(env: ComposeEnv, item_id: str, parent_id: str | None = None, *, budget: bool = True
                    ) -> list[Parent] | None:
    """What NG lists above an object, read at most once per turn; None when NG did not answer, or the turn's reads
    for telling names apart are spent."""
    if item_id in env._above:
        return env._above[item_id]
    if env.ng is None or (budget and len(env._above) >= MAX_PLACE_READS):
        return None
    from ..tools.identity import read_above  # the tools load with the registry, not with the composer
    try:
        found: list[Parent] | None = read_above(env.ng, item_id, parent_id)
    except (NgError, Refusal):
        found = None
    env._above[item_id] = found
    return found


def containers_of(env: ComposeEnv, obj: ObjectRef, checks: list[str] | None = None, *,
                  budget: bool = True) -> list[Parent] | None:
    """What NG lists above an object besides its parent: kept on its ref once read, else read from NG once and
    kept there; None when NG did not answer or no read is left."""
    try:
        held = env.store.get_object_ref(env.ctx, obj.ref)
    except Refusal:
        return None
    if held.containers is not None:
        return list(held.containers)
    known = held.item_id in env._above
    found = read_above_once(env, held.item_id, held.parent.item_id if held.parent else None, budget=budget)
    if found is None:
        if checks is not None and not known and env.ng is not None:
            checks.append(f"what is above {held.ref} could not be read")
        return None
    env.store.put_object_ref(env.ctx, held.model_copy(update={"containers": found}))
    if checks is not None and not known:
        checks.append(f"read what is above {held.ref}: {len(found)} object(s)")
    return list(found)


def _folded(text: str) -> str:
    return " ".join(str(text).casefold().split())


def _same_named(env: ComposeEnv, obj: ObjectRef, among: Iterable[ObjectRef]) -> list[Any]:
    """obj's object and the other objects wearing its name that this conversation holds, or that `among` adds, each
    with its second views (names.Merged); obj's own comes first."""
    if env._named is None:
        env._named = {}
        for held in env.store.list_object_refs(env.ctx):
            env._named.setdefault(_folded(held.name), []).append(held)
    name = _folded(obj.name)
    pool = {obj.ref: obj}
    for one in [*env._named.get(name, []), *among]:
        if _folded(one.name) == name and one.ref not in pool:
            pool[one.ref] = one
    merged = merge_views(list(pool.values()))
    mine = next(group for group in merged if obj.ref in group.refs)
    return [mine, *(group for group in merged if group is not mine and group.kept.item_id != obj.item_id)]


def _host_of(group: Any, obj: ObjectRef | None = None) -> str | None:
    """The host a second view of an object names (the ESXi host of a VM's ESXi VM row), when it is not its parent."""
    own = group.kept.parent.name if group.kept.parent else None
    views = [obj] if obj is not None and obj is not group.kept else []
    for view in [*views, *group.views]:
        if view.parent is not None and _folded(view.parent.name) != _folded(own or ""):
            return view.parent.name
    return None


def _alone(words: list[str]) -> bool:
    return bool(words[0]) and not any(_folded(one) == _folded(words[0]) for one in words[1:])


def told_apart(env: ComposeEnv, obj: ObjectRef, among: Iterable[ObjectRef] = (), checks: list[str] | None = None,
               parents: dict[str, str] | None = None, avoid: Iterable[str | None] = ()) -> str:
    """How an answer names an object: its name, with where it is when other objects wear that name here - the
    held refs of the conversation and `among` - or the person's words found several: 'Switch01 on FgT1x', 'port2 on
    Switch01 under FgT1x'. The nearest place NG records that differs is said: the parent (a read's own, `parents` by
    ref, before the ref's), the host a second view of it names, else - between objects of its own kind - what NG
    lists above it (read once and kept on the ref); an id never. Objects nothing tells apart keep the bare name.
    A place named in `avoid` - what the claim itself states, such as the parent a relation answers - is skipped
    for the next place that differs."""
    gone = {_folded(one) for one in avoid if one}
    groups = _same_named(env, obj, among)
    own = (parents or {}).get(obj.ref) or (obj.parent.name if obj.parent else None)
    stated = bool(own) and _folded(own or "") in gone
    if len(groups) == 1:
        return _placed(env, obj, f"on {own}") if obj.candidates_found > 1 and own and not stated else obj.name
    members = [obj, *(group.kept for group in groups[1:])]
    places = [(parents or {}).get(one.ref) or (one.parent.name if one.parent else None) for one in members]
    if stated:
        places = [None] * len(members)
    words = place_words(places, [None] * len(members))
    if _alone(words):
        return _placed(env, obj, words[0])
    hosts = place_words([_host_of(group, obj if at == 0 else None) for at, group in enumerate(groups)],
                        [None] * len(members))
    if _alone(hosts) and _folded(_host_of(groups[0], obj) or "") not in gone:
        return _placed(env, obj, hosts[0])
    # objects of its own kind the parents leave looking alike: what is above them is read
    alike = [at for at, one in enumerate(members) if _folded(words[at]) == _folded(words[0])
             and (one.platform, one.kind) == (obj.platform, obj.kind)]
    if len(alike) < 2:
        return _placed(env, obj, words[0])
    above = [containers_of(env, members[at], checks) for at in alike]
    # the level of a place the claim states is left out for all of them, so the next level tells them apart
    skipped = {one.kind for one in above[0] or [] if _folded(one.name) in gone}
    above = [[one for one in held if one.kind not in skipped] if held is not None else None for held in above]
    return _placed(env, obj, place_words([places[at] for at in alike], above)[0])


def _placed(env: ComposeEnv, obj: ObjectRef, words: str) -> str:
    if not words:
        return obj.name
    # the places said are NG's names, known to the plain-words gate
    env.title_names.add(words)
    return f"{obj.name} {words}"


def _row_parent(row: dict[str, Any]) -> tuple[str | None, str | None]:
    """A stored row's parent: its name, and its id when NG named it by id (the row's parent cell)."""
    cell = row.get("parent_cell") if isinstance(row.get("parent_cell"), dict) else {}
    name = row.get("parent") if isinstance(row.get("parent"), str) else cell.get("text")
    item_id = cell.get("item_id")
    name = " ".join(name.split()) if isinstance(name, str) else ""
    return name or None, item_id if isinstance(item_id, str) and item_id else None


def _above_parents(env: ComposeEnv, places: list[tuple[str | None, str | None]]) -> dict[str, list[Parent] | None]:
    """What NG lists above each parent that shares its name with another parent here, by the parent's id."""
    ids: dict[str, dict[str, None]] = {}
    for name, item_id in places:
        if name and item_id:
            ids.setdefault(_folded(name), {})[item_id] = None
    out: dict[str, list[Parent] | None] = {}
    for held in ids.values():
        if len(held) > 1:
            for item_id in held:
                out[item_id] = read_above_once(env, item_id)
                env.title_names.update(one.name for one in out[item_id] or [])
    return out


def rows_told_apart(env: ComposeEnv, rows: list[dict[str, Any]], shown: Iterable[int] | None = None) -> list[str]:
    """How each stored row is named: told apart from every other row of the read wearing its name by where it is -
    its parent, and what NG lists above parents that share a name - then by kind or platform; never by an id.
    Reads are made only for names among the `shown` rows (all by default)."""
    names = [str(row.get("name") or row.get("label") or "unnamed") for row in rows]
    groups: dict[str, list[int]] = {}
    for index, name in enumerate(names):
        groups.setdefault(_folded(name), []).append(index)
    wanted = set(range(len(rows)) if shown is None else shown)
    stand_ins, parents, above = [], {}, {}
    for index, row in enumerate(rows):
        key = f"row-{index}"
        stand_ins.append(SimpleNamespace(ref=key, name=names[index], kind=str(row.get("kind") or ""),
                                         kind_label=row_label(row, "kind", env.names), platform=row.get("platform"),
                                         parent=None, containers=None))
    for group in groups.values():
        if len(group) < 2 or not wanted.intersection(group):
            continue
        places = [_row_parent(rows[index]) for index in group]
        lifted = _above_parents(env, places)
        for index, (name, item_id) in zip(group, places):
            if name:
                parents[f"row-{index}"] = name
                env.title_names.add(name)
            if item_id in lifted:
                above[f"row-{index}"] = lifted[item_id]
    told = shown_names(stand_ins, env.names, parents, above)
    return [told[one.ref] for one in stand_ins]


def told_parent_cells(env: ComposeEnv, rows: list[dict[str, Any]], shown: list[dict[str, Any]],
                      columns: list[dict[str, Any]], inline: list[list[Any]]) -> list[list[Any]]:
    """Table rows whose parent cell reads like another row's while it is another object: the cell says what NG lists
    above it that tells them apart ('Switch01 under FgT1x'); its link stays."""
    at = next((index for index, one in enumerate(columns) if one.get("key") == "parent"), None)
    if at is None:
        return inline
    places = [_row_parent(row) for row in rows]
    names = {_folded(name) for name, _item in (_row_parent(row) for row in shown) if name}
    lifted = _above_parents(env, [(name, item) for name, item in places if name and _folded(name) in names])
    if not lifted:
        return inline
    by_name: dict[str, list[str]] = {}
    for name, item_id in places:
        if name and item_id in lifted and item_id not in by_name.get(_folded(name), []):
            by_name.setdefault(_folded(name), []).append(item_id)
    said: dict[str, str] = {}
    for ids in by_name.values():
        for item_id, words in zip(ids, place_words([None] * len(ids), [lifted[one] for one in ids])):
            said[item_id] = words
    out = []
    for cells_ in inline:
        cell = cells_[at] if at < len(cells_) else None
        if isinstance(cell, dict) and said.get(str(cell.get("item_id"))):
            cells_ = [*cells_[:at], {**cell, "text": f"{cell.get('text')} {said[str(cell['item_id'])]}"},
                      *cells_[at + 1:]]
        out.append(cells_)
    return out


def told_label(env: ComposeEnv, obj: ObjectRef, told: str | None = None) -> dict[str, Any]:
    """The subject of a card or a series: the object's RefLabel, named as told_apart says it."""
    return {**ref_label(obj, env.names), "label": told if told is not None else told_apart(env, obj)}


def page_read_of(env: ComposeEnv, result: Result) -> dict[str, Any] | None:
    """The newest page of this result this turn read (read_result's page_read), or None when it read none."""
    for tool, summary in reversed(env.answered):
        page = summary.get("page_read") if tool == "read_result" and isinstance(summary, dict) else None
        if isinstance(page, dict) and page.get("result_ref") == result.ref and _whole(page.get("offset")) is not None:
            return page
    return None


def _whole(value: Any) -> int | None:
    return value if isinstance(value, int) and not isinstance(value, bool) and value >= 0 else None


def page_shown(env: ComposeEnv, result: Result, total: int) -> int:
    """The row a table of this result starts at: past what the person already has in front of them if this turn
    read a page of it, so "show more" never repeats a row; the first row otherwise."""
    page = page_read_of(env, result)
    if page is None:
        return 0
    offset = _whole(page.get("offset")) or 0
    shown = _whole(page.get("shown"))
    if shown is not None and shown > offset:
        offset = shown
    return offset if 0 <= offset < total else 0


def already_shown_whole(env: ComposeEnv, result: Result, total: int) -> bool:
    """True when this turn read a page of the result and the person already has every row of it in front of them;
    then nothing is shown again, and the answer just says so."""
    page = page_read_of(env, result)
    if page is None or total <= 0:
        return False
    shown = _whole(page.get("shown"))
    return (shown is not None and shown >= total) or (_whole(page.get("offset")) or 0) >= total


def answered_before(env: ComposeEnv) -> list[Part]:
    """The verified claims the thread's earlier answers gave, each in the block it was drawn in; none outside a
    thread."""
    messages = getattr(env.store, "thread_messages", None)
    if not callable(messages):
        return []
    try:
        records = messages(env.ctx)
    except Refusal:
        return []
    out: list[Part] = []
    for record in records:
        message = record.message if record.role == "assistant" and record.seq < env.turn_seq else None
        if not isinstance(message, dict):
            continue
        drawn = {str(one): str(block.get("type") or "text") for block in message.get("blocks") or []
                 if isinstance(block, dict) for one in block.get("claim_ids") or []}
        for claim in message.get("claims") or []:
            if (isinstance(claim, dict) and (claim.get("verification") or {}).get("passed")
                    and isinstance(claim.get("source"), dict) and isinstance(claim.get("subject"), dict)):
                out.append(Part(claim=claim, block=drawn.get(str(claim.get("id")), "text")))
    return out


def _rests_on_earlier(env: ComposeEnv, part: Part, shown: set[str]) -> bool:
    refs = part.claim["source"]["result_refs"]
    return bool(refs) and all(ref in shown and ref not in env.fresh_results for ref in refs)


def leave_out_earlier(env: ComposeEnv, composed: Composed, before: list[Part],
                      answers: Callable[[Part], bool]) -> None:
    """A follow-up says what this message asks, so what an earlier answer already showed is not shown again."""
    shown = {ref for one in before for ref in one.claim["source"]["result_refs"]}
    data = [part for part in composed.parts if part.claim["verification"]["passed"]
            and part.claim["kind"] not in ("question", "unavailable")]
    gone = [part for part in data if _rests_on_earlier(env, part, shown) and not answers(part)]
    if not gone or len(gone) == len(data):
        return
    left = {ref for part in gone for ref in part.claim["source"]["result_refs"]}
    failed = [part for part in composed.parts if not part.claim["verification"]["passed"]
              and part.claim["source"]["result_refs"] and set(part.claim["source"]["result_refs"]) <= left]
    composed.parts = [part for part in composed.parts if all(part is not one for one in gone + failed)]
    composed.notes.append(f"{len(gone)} claim(s) over what an earlier answer already showed were left out: they "
                          "answer nothing this message asks")
    composed.notes += ["a failed draft over only those results was left out with them "
                       f"({'; '.join(part.claim['verification']['failed'])})" for part in failed]


def all_shown_part(env: ComposeEnv, result: Result, total: int, *, selection_ref: str | None = None) -> Part:
    """The answer to "show more" over a result the person already has whole: one sentence ("All 80 rows are already
    shown above."), a count of the rows the result holds, and no table drawn again."""
    checks = [f"R-SOURCE: {result.ref} holds {total} rows", "R-SHOWN-WHOLE: every row of it is in front of the "
                                                            "person already (drawn by an earlier answer or read by "
                                                            "the chat window)"]
    claim = new_claim(env, "count", text=all_shown_sentence(total), rule="R-SOURCE R-SHOWN-WHOLE", checks=checks,
                      failed=[], passed=True, selection_ref=selection_ref, result_refs=[result.ref],
                      tool=result.tool, rows_used=0, reloaded=result.reloaded_from is not None)
    claim.update({"count": total, "counted": "rows", "count_only": False, "complete": bool(result.complete)})
    return Part(claim=claim, block="text", merge=("text",))


def window_label(window: dict[str, Any] | None) -> dict[str, Any] | None:
    if not window:
        return None
    return {"label": window["label"], "from": window["from"], "to": window["to"], "timezone": window["timezone"],
            "assumed": window.get("note") is not None}


#: What a badge says when an answer does not cover the whole set it was asked for and nothing structured says why.
NOT_WHOLE = "the answer does not cover the whole set"
#: Why platforms of a scope were not measured, as a person reads it after "Objects on Windows were not measured".
COVERAGE_WORDS = {"no_metric": "they do not record this measure",
                  "no_family": "they have no metric of this kind",
                  "ambiguous": "several of their metrics fit it and none was chosen for them",
                  "unit": "their metric of this kind is in another unit and was not read",
                  "other_key": "they record other metrics of this kind but not this one, and those were not read"}


def coverage_words(result: Result, names: DisplayNames = NO_NAMES) -> str | None:
    """What a scope read left out, from its coverage: platforms not measured (grouped by why), and objects NG
    didn't show the caller. None if nothing's missing."""
    coverage = result.coverage
    if coverage is None:
        return None
    groups: dict[str | None, list[str]] = {}
    for one in coverage.platforms:
        if one.status == "covered":
            continue
        code: str | None = "ambiguous" if one.status == "ambiguous" else one.reason_code
        label = names.platform_label(one.platform) or one.platform
        held = groups.setdefault(code, [])
        if label not in held:
            held.append(label)
    sentences = []
    for code, labels in groups.items():
        head = f"Objects on {listed_names(labels)} were not measured"
        reason = COVERAGE_WORDS.get(code or "")
        sentences.append(f"{head}: {reason}." if reason else f"{head}.")
    hidden = coverage.items_dropped.acl
    if hidden:
        sentences.append(f"{hidden} object{'s' if hidden != 1 else ''} of the set {'are' if hidden != 1 else 'is'} "
                         f"not visible to you and {'were' if hidden != 1 else 'was'} left out.")
    return " ".join(sentences) or None


#: Tools whose count field is the total NG counted, however many rows were kept. Other tools write the rows they
#: kept there (cut at their row limit, or only what the key can see), a count only when the result is complete.
NG_TOTAL_TOOLS = frozenset({"list_objects", "devices", "find_by_address"})


def _cut_at_rows(result: Result, judged: dict[str, Any]) -> bool:
    """Only the rows kept were cut short: NG counted every match itself and left none undecided."""
    summary = result.summary if isinstance(result.summary, dict) else {}
    coverage = result.coverage
    gapless = coverage is None or (not coverage.items_dropped.acl
                                   and all(one.status == "covered" for one in coverage.platforms))
    return result.tool in NG_TOTAL_TOOLS and is_number(summary.get("count")) and not judged.get("undecided") \
        and gapless


def cover_of(result: Result, *held: Selection | None) -> Cover:
    """What may be said over a result (contract 3): complete (a count, none, all), partial (only 'at least' what
    passed, beside what was not decided) or unknown (only why it cannot be said)."""
    judged = judged_of(result.summary) or {}
    coverage = result.coverage
    if coverage is not None and coverage.platforms and all(one.status != "covered" for one in coverage.platforms):
        return "unknown"
    left = judged.get("undecided", 0) + judged.get("ignored", 0) + judged.get("no_state", 0)
    if judged and judged.get("passed", 0) == 0 and judged.get("not_passed", 0) == 0 and left > 0:
        return "unknown"
    cut = _cut_at_rows(result, judged)
    # the set this read made shares its row cap, so it is no more partial than the read
    whole = (result.complete or cut) and all(one is None or one.complete or (cut and one.result_ref == result.ref)
                                             for one in held)
    return "complete" if whole and not judged.get("undecided") else "partial"


def reads_platform(result: Result, platform: str, kind: str | None, names: DisplayNames = NO_NAMES) -> bool:
    """Whether a read over a scope covered this platform for this kind (a scope naming no platform covers them all)."""
    scope = result.subject.scope if isinstance(result.subject.scope, dict) else None
    if scope is None or scope.get("kind") != kind:
        return False
    named = {scope["platform"]} if isinstance(scope.get("platform"), str) else set()
    named |= {one for one in scope.get("platforms") or [] if isinstance(one, str)}
    if result.coverage is not None:
        named |= {one.platform for one in result.coverage.platforms if one.status == "covered"}
    if named:
        return platform in named
    class_ = scope.get("class")
    return not class_ or names.class_of(platform) in (None, class_)


def _held(get: Callable[[CallContext, str], Any], ctx: CallContext, ref: str | None) -> Any:
    if not ref:
        return None
    try:
        return get(ctx, ref)
    except Refusal:
        return None


def _parents(store: RefStore, ctx: CallContext, result: Result) -> tuple[Selection | None, list[Result]]:
    """The set a result holds, and the results of the sets it was made from (a narrowing, a union)."""
    selection = _held(store.get_selection, ctx, result.subject.selection_ref)
    if selection is None:
        return None, []
    parents = [_held(store.get_selection, ctx, ref) for ref in selection.origin.derived_from]
    found = [_held(store.get_result, ctx, one.result_ref) for one in parents if one is not None]
    return selection, [one for one in found if one is not None and one.ref != result.ref]


def read_for(store: RefStore, ctx: CallContext, result: Result) -> tuple[str | None, str | None]:
    """The platform and kind a result read: its scope's, else those of the set it holds or the set that came from."""
    seen: set[str] = set()
    while result.ref not in seen:
        seen.add(result.ref)
        scope = result.subject.scope if isinstance(result.subject.scope, dict) else None
        if scope is not None:
            platforms = ([scope["platform"]] if isinstance(scope.get("platform"), str)
                         else [one for one in scope.get("platforms") or [] if isinstance(one, str)])
            kind = scope.get("kind")
            return (platforms[0] if platforms else None), (kind if isinstance(kind, str) else None)
        selection, parents = _parents(store, ctx, result)
        if selection is not None and selection.grains:
            platforms = list(dict.fromkeys(one.platform for one in selection.grains))
            kinds = list(dict.fromkeys(one.kind for one in selection.grains))
            return (platforms[0] if len(platforms) == 1 else None), (kinds[0] if len(kinds) == 1 else None)
        if not parents:
            break
        result = parents[0]
    return None, None


def read_covers(store: RefStore, ctx: CallContext, result: Result, platform: str, kind: str | None,
                names: DisplayNames = NO_NAMES) -> bool:
    """Whether a result's read covered this platform for this kind: its scope did, or its set was made from sets
    whose reads did and the platform was not left out on the way."""
    todo, seen = [result], set()
    while todo:
        one = todo.pop()
        if one.ref in seen or any(also.platform == platform for also in one.also_platforms):
            continue
        seen.add(one.ref)
        if isinstance(one.subject.scope, dict):
            if reads_platform(one, platform, kind, names):
                return True
            continue
        selection, parents = _parents(store, ctx, one)
        if selection is not None and any(grain.platform == platform and kind in (None, grain.kind)
                                         for grain in selection.grains):
            return True
        todo.extend(parents)
    return False


def siblings_words(env: ComposeEnv, result: Result, left_out: list[AlsoPlatform]) -> str | None:
    """E.g. "Jobs on Veeam (another platform of the same family) are not in this answer."; None if none left out."""
    if not left_out:
        return None
    platform, kind = read_for(env.store, env.ctx, result)
    label =(env.names.kind_label(platform, kind) or kind_words_of(platform, kind, env.store.list_object_refs(env.ctx))
             if kind else None)
    noun = plural_of(label) if label and label != kind else "objects"
    names = list(dict.fromkeys(env.names.platform_label(one.platform) or one.name or one.platform for one in left_out))
    which = "another platform" if len(names) == 1 else "other platforms"
    noun = noun[:1].upper() + noun[1:]
    return f"{noun} on {listed_names(names)} ({which} of the same family) are not in this answer."


def pages_on(env: ComposeEnv | None, result: Result) -> bool:
    """True when this turn shows a later page of a result an earlier answer already showed."""
    page = page_read_of(env, result) if env is not None else None
    if page is None:
        return False
    return (_whole(page.get("offset")) or 0) > 0 or (_whole(page.get("shown")) or 0) > 0


def result_badges(result: Result, window: dict[str, Any] | None = None, *, selection: Selection | None = None,
                  objects: int | None = None, env: ComposeEnv | None = None,
                  whole_set: bool = True) -> list[dict[str, str]]:
    """Badges a claim takes from its result: a default window, data read again, a set not read whole, a set made
    anew by the same request. `whole_set` False skips the "not read whole" badge (a claim about one empty object
    says that itself)."""
    badges = []
    if window and window.get("note"):
        badges.append({"kind": "assumed", "text": str(window["note"])})
    if result.reloaded_from is not None:
        count = f" {objects} " if objects else " "
        text = f"re-read now for the same{count}objects".replace("  ", " ")
        if window and window.get("kind") == "rolling":
            text += " (a new window)"
        badges.append({"kind": "reloaded", "text": text})
    related = selection.related_to if selection is not None else None
    if related is not None and related.relation in ("explicit_new_selection", "rerun_of_same_recipe"):
        badges.append({"kind": "note", "text": "a new selection made by the same request; the earlier set is still "
                                               "held and unchanged"})
    incomplete = selection is not None and not selection.complete
    if whole_set and (not result.complete or incomplete):
        said = coverage_words(result, env.names if env is not None else NO_NAMES)
        if said is not None:
            badges.append({"kind": "note", "text": said})
        else:
            badges.append({"kind": "note", "text": NOT_WHOLE
                           + (f": {selection.note}" if incomplete and selection and selection.note else "")})
    # said with the answer that first shows this result, not repeated on later pages
    summary = result.summary if isinstance(result.summary, dict) else {}
    for key in SAID_BESIDE if not pages_on(env, result) else ():
        if isinstance(summary.get(key), str) and summary[key]:
            badges.append({"kind": "note", "text": summary[key]})
    # a default the read took because nobody named it (the statistic of a window) is shown as assumed
    for key in ASSUMED_BESIDE:
        if isinstance(summary.get(key), str) and summary[key]:
            badges.append({"kind": "assumed", "text": summary[key]})
    if env is not None:
        # what the read says of itself is said once per answer (claims.once_per_read keeps the first)
        env.beside_reads.update((result.ref, str(one["kind"]), str(one["text"])) for one in badges)
    return badges


def _read_behind(env: ComposeEnv, ref: Any, depth: int = 0) -> Result | None:
    """The read a draft's ref shows: itself, or the read a pick or a page of it was made from."""
    if not is_ref(ref, "r"):
        return None
    try:
        result = env.store.get_result(env.ctx, ref)
    except Refusal:
        return None
    if result.tool in UNIT_TOOLS or depth >= 3:
        return result
    return next((one for one in (_read_behind(env, inner, depth + 1) for inner in refs_in(result.recipe.args))
                 if one is not None and one.tool in UNIT_TOOLS), None)


def _reads_of(env: ComposeEnv, draft: Any) -> list[Result]:
    refs = draft.get("result_refs") if isinstance(draft, dict) else None
    reads = [_read_behind(env, ref) for ref in (refs if isinstance(refs, list) else [])]
    return [one for one in reads if one is not None]


def unit_asked_of(env: ComposeEnv, draft: Any) -> UnitAsked | None:
    """The unit the person asked the draft's reads in (core.asked_unit); the numbers the draft says go in it only
    when every read it shows asked that unit, so no read's number is said in another read's unit."""
    asked = {asked_unit(one) for one in _reads_of(env, draft) if one.tool in UNIT_TOOLS}
    found = next(iter(asked)) if len(asked) == 1 else None
    held = UnitAsked(*found) if found is not None else None
    say_in_unit(held)
    return held


def _number_at(text: str, said: str, names: Iterable[str]) -> int | None:
    """Where a number said in the asked unit ends in a sentence: never inside an object's name or a longer number."""
    inside = [(at.start(), at.end()) for name in names if name and said in name
              for at in re.finditer(re.escape(name), text)]
    for at in re.finditer(re.escape(said), text):
        start, end = at.span()
        glued = (start and (text[start - 1].isalnum() or text[start - 1] in "._")) or (
            end < len(text) and text[end].isalnum())
        if not glued and not any(low <= start and end <= high for low, high in inside):
            return end
    return None


def said_in_unit(env: ComposeEnv, draft: Any, asked: UnitAsked | None, parts: list[Part], before: list[Part]) -> None:
    """Once per answer, beside the first number said in the asked unit (else as a note when only the table shows
    the asked unit): that it was converted and from what XorMon records. A graph or an unconfirmed unit asked in
    another unit, and a read's numbers in units the asked one does not convert, are said once."""
    said = [str(badge.get("text")) for part in before for badge in part.badges]
    parts = [part for part in parts if part.claim["verification"]["passed"]]
    if not parts:
        return
    converted_said: list[tuple[str, bool]] = []
    others: list[str] = []
    graph = any(part.block in ("timeseries", "distribution") for part in parts)
    for read in _reads_of(env, draft):
        found = asked_unit(read)
        others += kept_notes(read, graph_shown=graph, fresh=read.ref in env.fresh_results)
        if found is None:
            continue
        held = checked_read(env, read.ref)
        rows = rows_of(held[1]) if isinstance(held, tuple) else []
        converted, other = converted_units(found[0], read.columns or [], rows)
        recorded = list(asked.recorded) if asked is not None and asked.shown == found[1] else []
        recorded += [unit for unit in converted if unit not in recorded]
        if recorded:
            converted_said.append((converted_note(found[1], found[0], recorded), found[0].assumed))
        if converted and other:
            label = next((one.label for one in read.columns or [] if one.kind == "number"), None) or "it"
            others.append(MIXED_UNITS.format(label=label, units=", ".join(converted + other), unit=found[1],
                                             other=", ".join(printable_unit(one) or one for one in other)))
    names = known_names(env)
    for note, assumed in dict.fromkeys(converted_said):
        if note in said or any(note in part.claim["text"] for part in before):
            continue
        said.append(note)
        if asked is not None and asked.first is not None and _note_beside(parts, asked.first, note, names):
            continue
        # a lowercase spelling stays as written ("mb taken as megabytes")
        parts[0].badges.append({"kind": "note", "text": (note if assumed else note[0].upper() + note[1:]) + "."})
    for note in dict.fromkeys(others):
        if note not in said:
            said.append(note)
            parts[0].badges.append({"kind": "note", "text": note})
    if asked is not None and asked.recorded:
        for part in parts:
            part.claim["verification"]["checks"].append(f"R-UNIT: said in {asked.shown} as asked, converted from "
                                                        f"{', '.join(asked.recorded)} by the unit table")


#: What the answer says when only some of a read's numbers are in a unit the asked one converts.
MIXED_UNITS = "XorMon gives {label} in different units ({units}); the values in {other} are not converted to {unit}."


def _note_beside(parts: list[Part], first: str, note: str, names: Iterable[str]) -> bool:
    """Puts the note right after the first number said in the asked unit; False when no sentence says it."""
    for part in parts:
        at = _number_at(part.claim["text"], first, names)
        if at is None:
            continue
        part.claim["text"] = f"{part.claim['text'][:at]} ({note}){part.claim['text'][at:]}"
        short = _number_at(part.short, first, names) if part.short else None
        if short is not None:
            part.short = f"{part.short[:short]} ({note}){part.short[short:]}"
        return True
    return False
