"""The agent loop of one turn: model call, tool calls, model call ... until compose_answer, bound by the profile's
call/time limits, TurnWindow (which period a call may use) and TurnBinding (what a call may be about)."""

from __future__ import annotations

import json
import copy
import logging
import time
from dataclasses import dataclass, field, replace
from typing import Any, Callable, NamedTuple, Sequence

from ..core import schemas, turnlog
from ..core.asked_unit import OUTPUT_UNIT, UNIT_REFUSED, TurnUnit, standing_unit
from ..core.bounds import cut_text, sha256_of
from ..core.clock import Clock
from ..core.deadline import MIN_NG_CALL_S, TimedNg
from ..core.envelope import ToolError
from ..core.errors import AT_ARGS, NOT_THE_SUBJECT, RETRY_WITH, NgError, Refusal, bounded_refusal, door_of
from ..core.ids import is_ref, parse_ref, refs_in
from ..core.language import ENGLISH, language_code
from ..core.model import check_tool_name
from ..core.period import (LatestPeriod, TurnWindow, compares_two_windows, is_window, parse_period, period_has_data,
                           period_label, reading_as_sent, stop_reading_as_sent)
from ..core.protocols import NgClient, RefStore, ToolCtx
from ..core.refs import Result
from ..core.scope_ask import ScopeAsk, dropped_words, family_left_out, family_left_unread
from ..core.threads import (FINDING_TOOLS, PAGE_READERS, Connections, MessageRecord, ModelCall, NgCall, ShownResult,
                            ToolCall, Usage, WorkingState, working_state)
from ..core.words import key_word_groups, matched_words, names_measure, says, words_of
from ..tools.identity import (AskedScope, _CachedOnly, also_platforms, kinds_read_for_names, metadata_in_cache,
                              name_readings_said, ng_metadata, reads_said, scope_said, sentence_names_platform,
                              waiting_said)
from ..core.parts import CONDITION_READ, MEASURE_CARRIED
from ..tools.registry import CARRIED, Registry, ToolOutcome, say_read_as_sent
from ..tools.state import ADVISOR_KINDS
from ..adapters.arguments import ReadAsObject, objects_from_json_text
from ..adapters.base import AdapterError, ChatAdapter
from ..compose.asked import FORMS, _named_by_person, _picked_in_editor, about_refs
from ..compose.evidence import EVIDENCE_TYPES
from ..compose.names import measure_name
from ..compose.plain import program_words
from .prompt import COMPOSE_TOOL, chat_message
from .turns import TurnProgress, turn_progress
from .aggregate_plan import AggregatePlanner
from .declared import ASKED_FIRST, DECLARE_TOOL, Declaration, held_to, kept_answer

#: A model call is not started with less time than this left in the turn.
MIN_SECONDS_FOR_A_CALL = 3.0
#: What is kept back of the turn's time for composing the answer after the last model call.
COMPOSE_RESERVE_S = 2.0
#: How many times the model may send arguments that are not valid before the turn ends.
MAX_INVALID_ARGUMENTS = 1
#: What the model reads when compose_answer names no language (refused once per turn).
LANGUAGE_MISSING = ("compose_answer names no language: send the same drafts again with language, the code of the "
                    "language of the person's sentence (en for English).")
#: How many schema problems a refusal of claim drafts names per draft, and in all.
PROBLEMS_PER_DRAFT = 3
PROBLEMS_IN_ALL = 20
#: Refusals meaning the period itself couldn't be read; any other outcome fixes the turn's window for good.
PERIOD_REFUSALS = frozenset({"period_mismatch", "period_required", "malformed_request"})
#: Time reserved for one more model call (compose_answer) plus composing; below MIN_NG_CALL_S above it, no more tools run.
ANSWER_RESERVE_S = 15.0
#: Share of a model call's time limit reserved for the last call, scaled to each model's own limit.
ANSWER_SHARE = 0.5

#: Tools that refuse by kind alone, so they may run even before the person picks between candidates.
KIND_BOUND_TOOLS: dict[str, tuple[str, ...]] = {"advisor": tuple(ADVISOR_KINDS)}
#: Words meaning "show more of the last list"; only counts with nothing but CONTINUE_FILLER alongside them.
CONTINUE_WORDS = frozenset({"more", "all", "rest", "remaining", "remainder", "next", "everything", "other", "others",
                            "continue", "further", "whole", "entire", "full"})
#: The words around them that say nothing of their own: showing, politeness, the list itself, pointing back.
CONTINUE_FILLER = frozenset({
    "show", "showing", "shown", "list", "display", "view", "print", "give", "see", "go", "on", "let", "me", "us",
    "i", "i'd", "want", "like", "to", "can", "could", "would", "you", "please", "ok", "okay", "yes", "and", "then",
    "now", "too", "also", "the", "a", "an", "of", "it", "them", "those", "these", "ones", "one", "some", "rows", "row",
    "items", "item", "lines", "line", "results", "result", "entries", "page", "pages", "table",
})


#: The shapes of stored results that hold rows a person reads as a list (a table, a map, a listing).
TABLE_SHAPES = frozenset({"rows", "relations", "hits"})
#: Tools that show again what an earlier read found; their answers offer no measure to the turn.
REREADS = PAGE_READERS | {"reload_result"}


def asks_only_to_continue(sentence: str | None) -> bool:
    """True when the sentence asks for nothing but more of what was shown (only CONTINUE_WORDS/CONTINUE_FILLER)."""
    words = words_of(sentence)
    return (bool(words) and any(word in CONTINUE_WORDS for word in words)
            and all(word in CONTINUE_WORDS or word in CONTINUE_FILLER for word in words))


def asks_only_to_list_subject(sentence: str | None) -> bool:
    """A bare pronoun listing binds the last subject, without implying pagination or a new scope."""
    words = set(words_of(sentence))
    return (bool(words & {"list", "show", "display", "print", "give"})
            and bool(words & {"them", "those", "these", "it"})
            and words <= CONTINUE_FILLER | CONTINUE_WORDS | {"again"})


#: Arguments that say only how much of a read is shown, never what it reads.
HOW_MUCH_ARGS = frozenset({"count_only", "paging"})


def _what_it_reads(args: dict[str, Any]) -> dict[str, Any]:
    return {key: value for key, value in args.items() if key not in HOW_MUCH_ARGS}


def _read_key(tool: str, args: dict[str, Any]) -> str:
    """A read as compared with another: its tool and what it reads, keys in any case, empty values left out."""

    def plain(value: Any) -> Any:
        if isinstance(value, dict):
            return {key: plain(one) for key, one in value.items() if one not in (None, "", [], {})}
        if isinstance(value, list):
            return [plain(one) for one in value]
        return value.strip().lower() if isinstance(value, str) else value

    return json.dumps([tool, plain(_what_it_reads(args))], sort_keys=True)


def last_answer_results(records: Sequence[MessageRecord], results: Sequence[Result]) -> tuple[Result, ...]:
    """The stored results the newest committed answer rests on (what its claims were read from)."""
    newest = max((one for one in records if one.role == "assistant" and one.message), key=lambda one: one.seq,
                 default=None)
    if newest is None:
        return ()
    refs = {ref for claim in newest.message.get("claims") or [] if isinstance(claim, dict)
            for ref in ((claim.get("source") or {}) if isinstance(claim.get("source"), dict) else {})
            .get("result_refs") or []}
    return tuple(one for one in results if one.ref in refs)


#: Tools that read no measure of their own: lookups, pages, reloads and the answer itself.
NO_MEASURE_READ = FINDING_TOOLS | REREADS | {"find_concepts", COMPOSE_TOOL}


def answer_measures(message: dict[str, Any] | None) -> list[str]:
    """The measures an answer read: its passed claims' measures and what its reads named, a property read by its key
    included; a read NG failed counts (retry), one the turn refused does not."""
    if not isinstance(message, dict):
        return []
    found = [claim.get("measure_ref") for claim in message.get("claims") or [] if isinstance(claim, dict)
             and (claim.get("verification") or {}).get("passed")]
    found += [ref for step in message.get("trace") or [] if isinstance(step, dict) and step.get("kind") == "tool"
              and (step.get("ok") or step.get("refusal_code") in TRANSIENT_CODES)
              and step.get("tool") not in NO_MEASURE_READ
              for ref in [*(step.get("refs_in") or []), *(step.get("refs_out") or [])]]
    return [ref for ref in dict.fromkeys(found) if is_ref(ref, "m", "p")]


def _said(names: Sequence[str]) -> str:
    unique = list(dict.fromkeys(names))
    return unique[0] if len(unique) == 1 else ", ".join(unique[:-1]) + " and " + unique[-1]


#: What the assistant is told when it reads objects the person has not chosen between yet.
CHOICE_FIRST_STEP = ("Ask which one is meant: compose_answer with a question (why ambiguous_object) whose options "
                     "are these refs, and read only the ref the person picks. A tool bound to kinds (advisor) may "
                     "be sent all of them when none is of its kinds: it refuses them by kind and reads nothing.")
#: What the person reads when the question points back at something while no earlier turn confirmed anything.
NOTHING_CONFIRMED = "Nothing earlier was confirmed that this could point at. Which object do you mean?"
#: What the person reads when "more" or "all" has no list, no subject and no earlier read to go on.
NOTHING_TO_CONTINUE = ("The question asks for more or all of something, but no earlier answer showed a list or "
                       "settled what it is about, so nothing was read. What should be shown?")
#: What the assistant is told then.
ASK_WHAT_STEP = ("Ask what should be shown: compose_answer with a question (why missing_scope); read nothing "
                 "before the person says.")
#: What the assistant is told when it reads something the person never named, picked or was shown.
UNSEEN_STEP = ("Take the subject from the working state. When it has none confirmed, the question points at "
               "nothing earlier: say that no earlier answer confirmed an object (unavailable, ambiguous_subject) or "
               "ask which object is meant. When the sentence names an object, search that name in this turn.")


class TurnBinding:
    """What the tool calls of one turn may be about, decided once at the start: choice between candidates first,
    then only objects the person can point at, then paging what was already shown rather than re-reading it, and
    "more"/"all" with no list to page stays on what the last answer was about."""

    def __init__(self, sentence: str | None, state: WorkingState | None, *, turn_seq: int,
                 tables: frozenset[str] | None = None, rested_on: Sequence[Result] = (),
                 answered_subjects: Sequence[str] = (), answering: int | None = None,
                 asked_measures: Sequence[str] = (), read_last: Sequence[str] = (), asked_in: int | None = None,
                 asked_over: Sequence[str] = (), answered_in: int | None = None) -> None:
        self.sentence = sentence
        self.state = state
        self.turn_seq = turn_seq
        #: The turn whose question the person answers in this one: what it made is this work's own, not found along
        #: the way (4 Oct: the ESXi hosts listed before asking which fabric were refused after the pick).
        self.answering = answering
        asks_more = state is not None and asks_only_to_continue(sentence)
        self.lists_subject = state is not None and asks_only_to_list_subject(sentence)
        self.continued: tuple[ShownResult, ...] = state.more_to_show() if asks_more else ()
        #: Lists the last answer showed that are already fully read; `tables` excludes charts, which aren't paged.
        self.shown_whole: tuple[ShownResult, ...] = (
            tuple(one for one in state.shown if tables is None or one.result_ref in tables)
            if asks_more and not self.continued else ())
        #: "More" or "all" with no list to page: every call stays on what the last answer was about.
        self.nothing_to_page = asks_more and not self.continued and not self.shown_whole
        focus = state.focus if state is not None else None
        subject = ([*focus.object_refs, *([focus.selection_ref] if focus.selection_ref else [])]
                   if focus is not None and focus.state == "confirmed" else [])
        read = [ref for one in rested_on for ref in refs_in(one.recipe.args) if is_ref(ref, "o", "s", "r")]
        if focus is not None and focus.selection_ref:
            # A filtered answer names the resulting set, not the larger input it was derived from.
            read = list(answered_subjects)
        #: The objects and sets the last answer was about, in order (the subject first).
        self.subject_refs: tuple[str, ...] = tuple(dict.fromkeys(ref for ref in subject + read
                                                                 if is_ref(ref, "o", "s")))
        #: Every ref a call may name to stay on it: those, what its reads were made from, and its results.
        self.about: frozenset[str] = frozenset(subject + read + [one.ref for one in rested_on])
        #: Its reads that named no object or set (a count of a whole kind): made again, they stay on it.
        self.reads: dict[str, Result] = {
            _read_key(one.recipe.tool, one.recipe.args): one for one in rested_on
            if not any(is_ref(ref, "o", "s") for ref in refs_in(one.recipe.args))}
        #: Measures this turn may read as its own, beside those made in it: what its tools found by a word beyond
        #: their own call, and the options of the question the person answers.
        self.offered: set[str] = {ref for ref in asked_measures if is_ref(ref, "m", "p")}
        if self.nothing_to_page or self.lists_subject:
            # such a sentence stays on the last answer's reads, measures included
            self.offered.update(ref for one in rested_on for ref in [*refs_in(one.recipe.args),
                                                                     *one.subject.measure_refs]
                                if is_ref(ref, "m", "p"))
        #: The measures the last answer read: the only ones a read may carry (carried: true).
        measured = [*read_last, *(ref for one in rested_on for ref in one.subject.measure_refs)]
        self.previous: frozenset[str] = frozenset(ref for ref in measured if is_ref(ref, "m", "p"))
        #: The turn whose question this one follows (a click, or a reply typed to it); its measures, and those the
        #: answer before it read, are read without a refusal but said as taken from the question before.
        self.asked_in = asked_in
        self.asked_over: frozenset[str] = frozenset(ref for ref in asked_over if is_ref(ref, "m", "p"))
        #: The question a click or a typed reply naming one of its options answers: what it found is this work's own.
        self.answered_in = answered_in if answered_in is not None else answering
        #: Measures of an earlier question refused once in this turn, and those this turn carries.
        self.measures_refused: set[str] = set()
        self.carried: set[str] = set()

    @classmethod
    def of_store(cls, sentence: str | None, store: RefStore, tctx: ToolCtx, turn_seq: int, *,
                 answering: int | None = None) -> "TurnBinding":
        """Builds the binding from what the turn's store holds: committed messages, refs, and rows read so far."""
        messages = getattr(store, "thread_messages", None)
        if not callable(messages):
            return cls(sentence, None, turn_seq=turn_seq, answering=answering)
        ctx = tctx.call
        results = store.list_results(ctx)
        records = messages(ctx)
        state = working_state(records, turn_seq=turn_seq, objects=store.list_object_refs(ctx),
                              selections=store.list_selections(ctx), results=results,
                              loaded=rows_read_of(store, ctx))
        tables = frozenset(one.ref for one in results if one.shape in TABLE_SHAPES)
        newest = max((one for one in records if one.role == "assistant" and one.message),
                     key=lambda one: one.seq, default=None)
        subjects = [ref for claim in (newest.message.get("claims") or []) if isinstance(claim, dict)
                    and (claim.get("verification") or {}).get("passed")
                    for ref in refs_in(claim.get("subject") or {})] if newest else []
        # a click answers the question it names; a sentence typed after a question follows it as well
        asked_in = answering if answering is not None else (
            newest.seq if newest is not None and any(isinstance(claim, dict) and claim.get("kind") == "question"
                                                     for claim in newest.message.get("claims") or []) else None)
        asking = next((one.message for one in records if one.role == "assistant" and one.seq == asked_in
                       and isinstance(one.message, dict)), None)
        before = max((one for one in records if one.role == "assistant" and isinstance(one.message, dict)
                      and asked_in is not None and one.seq < asked_in), key=lambda one: one.seq, default=None)
        options = [one for claim in (asking or {}).get("claims") or [] if isinstance(claim, dict)
                   and claim.get("kind") == "question" for one in claim.get("options") or [] if isinstance(one, dict)]
        # a typed reply answers the question when it names an option, as a typed answer to it is read
        named = options if answering is not None else [one for one in options if _names_option(sentence, one, store,
                                                                                                ctx)]
        left = [ref for ref in refs_in(options) if ref not in refs_in(named)]
        return cls(sentence, state, turn_seq=turn_seq, tables=tables, rested_on=last_answer_results(records, results),
                   answered_subjects=subjects, answering=answering, asked_in=asked_in,
                   answered_in=answering if answering is not None else (asked_in if named else None),
                   asked_measures=refs_in(named), read_last=answer_measures(newest.message if newest else None),
                   asked_over=[*answer_measures(before.message if before else None), *left])

    def said(self) -> str | None:
        """Trace line for the binding, if any; names lists by title (the trace is shown to the person, never by ref)."""
        if self.nothing_to_page:
            if self.state.focus.state == "choosing":
                return ("the sentence asks only for more, and which of the objects wearing one name is meant has not "
                        "been chosen yet; which one is asked first")
            if not self.about and not self.reads:
                return ("the sentence asks only for more, but no earlier answer showed a list or settled what it is "
                        "about; what is meant is asked first")
            return ("the sentence asks only for more, and the last answer showed no list to continue; its reads "
                    "stay on what that answer was about")
        if self.shown_whole:
            lists = "; ".join(f"{one.title or 'a list'}, all {one.total} shown" for one in self.shown_whole)
            return cut_text(f"the sentence asks only for more of what the last answer showed ({lists}), and every "
                            "row of it is shown already; nothing new is read for it", 300)
        if not self.continued:
            return None
        lists = "; ".join(f"{one.title or 'a list'}, {one.shown} of {one.total} shown" for one in self.continued)
        return cut_text(f"the sentence asks only for the rest of what the last answer showed ({lists}); nothing new "
                        "is read for it", 300)

    def counted_listing(self) -> dict[str, Any] | None:
        """The one verified count's listing recipe, never reconstructed from model arguments."""
        if not self.lists_subject or self.state is None:
            return None
        focus, last = self.state.focus, self.state.last
        if (focus.state != "confirmed" or focus.selection_ref or focus.object_refs or len(focus.reads) != 1
                or last is None or last.seq != focus.turn_seq or last.outcome != "answered"):
            return None
        read = focus.reads[0]
        if read.tool != "list_objects" or read.rows_read:
            return None
        return copy.deepcopy(read.reads)

    def check(self, name: str, args: dict[str, Any], *, store: RefStore, tctx: ToolCtx,
              made_now: set[str], carries: bool = False) -> None:
        """Refuse a tool call this turn may not make, before it runs. `made_now` are refs already made this turn;
        `carries` is the read's carried: true, taken out of `args` before (or here) so no comparison sees it."""
        carries = carries or args.get(CARRIED) is True
        args = {key: value for key, value in args.items() if key != CARRIED}
        refs = refs_in(args)
        kept = getattr(store, "refs_kept", None)
        made = made_now | (kept(tctx.call) if callable(kept) else set())
        if name == "aggregate_objects" and (self.lists_subject or self.nothing_to_page):
            raise Refusal("malformed_request", "This follow-up asks for a listing, not another aggregate.",
                          detail={"subject_refs": list(self.subject_refs)},
                          next_step="Use read_selection for the current subject, or list_objects without count_only.")
        if self.nothing_to_page or self.lists_subject:
            self._stays(name, args, refs, store, tctx, made)
        self._continuing(name, refs)
        if name in FINDING_TOOLS:
            return
        self._choice_first(name, refs, store, tctx)
        self._seen(refs, store, tctx, made)
        self._measures_looked_up(carries, refs, store, tctx)

    def _measures_looked_up(self, carries: bool, refs: list[str], store: RefStore, tctx: ToolCtx) -> None:
        """A measure this turn did not offer is the last answer's: read, and said as assumed (dbcc6a03: CPU Cores
        Available read for "show all totals under eu-central-1"); or an older one: refused once, then read and said
        as not looked up again. `carries` (carried: true) only declares what the code marks either way."""
        if self.state is None:
            return
        own_from = min(self.answered_in, self.turn_seq) if self.answered_in is not None else self.turn_seq
        older = [held for held in (_held_measure(store, tctx, ref) for ref in refs if is_ref(ref, "m", "p")
                                   and ref not in self.offered and ref not in self.carried)
                 if held is not None and held.origin.turn_seq < own_from]
        # what the question this turn follows was found or asked for is no new question's, and is said so
        followed = {held.ref for held in older if held.ref in self.asked_over
                    or (self.asked_in is not None and held.origin.turn_seq >= self.asked_in)}
        self.previous = self.previous | followed
        refused = [held for held in older if held.ref not in self.measures_refused and held.ref not in self.previous]
        if not refused:
            self.carried.update(held.ref for held in older)
            return
        self.measures_refused.update(held.ref for held in refused)
        named = _said([measure_name(held) for held in refused])
        one = len(refused) == 1
        said = (f"{named} {'was' if one else 'were'} found for an earlier question, not read by the last answer, "
                f"and this turn has not looked {'it' if one else 'them'} up, so {'it is' if one else 'they are'} "
                "not taken for this question.")
        step = ("Look the sentence's words up (find_concepts, or capabilities with query) and read what that finds; "
                "when nothing matches, say so. carried: true keeps only a measure the last answer read.")
        raise Refusal("malformed_request", said, detail={"measure_refs": [held.ref for held in refused]},
                      next_step=step)

    def saw(self, args: dict[str, Any], outcome: ToolOutcome, store: RefStore, tctx: ToolCtx) -> None:
        """What a tool of this turn found beyond its own call is this turn's own: the measures a word of capabilities
        covered (kept under that word), find_concepts' matches, a call put right by a refusal or suggested by an
        answer. A whole offer, an offer whose word found nothing, a page or a reload of an earlier result offers
        nothing (dbcc6a03 replayed: 'totals' matched nothing, the old measure came back in the list)."""
        answer = outcome.answer
        if outcome.tool in REREADS:
            return
        if answer is None:
            detail = outcome.refusal.detail if outcome.refusal is not None else None
            named = refs_in([detail.get(RETRY_WITH), detail.get("suggested_call")]) if isinstance(detail, dict) else []
        elif outcome.tool == "capabilities":
            # capabilities keeps every measure its word covered under that word, as sent
            word = str(args.get("query") or "").strip()[:200]
            held = [_held_measure(store, tctx, ref) for ref in refs_in(answer.to_json()) if is_ref(ref, "m", "p")]
            named = [one.ref for one in held if word and one is not None and one.origin.offered_under == word]
            named += refs_in(answer.extras.get("concepts"))
            words = [word]
        elif outcome.tool == "find_concepts":
            named = (refs_in([answer.extras.get("candidates"), answer.extras.get("concepts")])
                     if answer.summary.get("matched") else [])
            words = [str(one) for one in answer.summary.get("words") or []]
        else:
            named = refs_in(answer.extras.get("next_reads"))
        sent = set(refs_in(args))
        # the last answer's measure looked up by words the person did not say is still kept from before (a smoke
        # turn looked up 'cpu cores available' for "show all totals under eu-central-1")
        own = answer is None or outcome.tool not in ("capabilities", "find_concepts") or any(
            says(self.sentence, one) for one in words if one)
        self.offered.update(ref for ref in named if is_ref(ref, "m", "p") and ref not in sent
                            and (own or ref not in self.previous))

    def carried_in(self, args: dict[str, Any]) -> list[str]:
        """The measures of a call this turn carries from an earlier question and has not looked up since."""
        return [ref for ref in refs_in(args) if ref in self.carried and ref not in self.offered]

    def _on_it(self, ref: str, store: RefStore, tctx: ToolCtx, made: set[str]) -> bool:
        """Whether a ref stays on what the last answer was about; a result counts when its own read did."""
        if ref in self.about or ref in made:
            return True
        for subject in self.subject_refs:
            selected = _held_selection(store, tctx, subject) if is_ref(subject, "s") else None
            if selected is not None and selected.result_ref == ref:
                return True
        held = _held_result(store, tctx, ref) if is_ref(ref, "r") else None
        if held is None:
            return False
        inner = [one for one in refs_in(held.recipe.args) if is_ref(one, "o", "s", "r")]
        return (all(one in self.about or one in made for one in inner) if inner
                else _read_key(held.recipe.tool, held.recipe.args) in self.reads)

    def check_drafts(self, drafts: list[dict[str, Any]], *, store: RefStore, tctx: ToolCtx,
                     made_now: set[str]) -> None:
        """A verified old result is not evidence about a different conversational subject."""
        if not (self.lists_subject or self.nothing_to_page or self.continued or self.shown_whole):
            return
        for draft in drafts:
            if draft.get("kind") in ("unavailable", "question"):
                continue
            self._stays(COMPOSE_TOOL, draft, refs_in(draft), store, tctx, made_now)
            if self.lists_subject or self.nothing_to_page:
                for ref in (draft.get("result_refs") or [])[:1]:
                    result = _held_result(store, tctx, ref)
                    if result is not None and (result.summary.get("presentation") == "number"
                                               or result.summary.get("count_only")):
                        raise Refusal("malformed_request", "The question asks to list the counted objects, not "
                                      "repeat their count.", detail={"subject_refs": list(self.subject_refs)},
                                      next_step="Read the subject with read_selection, or repeat its list_objects "
                                                "read without count_only, and compose from the listing result.")

    def _stays(self, name: str, args: dict[str, Any], refs: list[str], store: RefStore, tctx: ToolCtx,
               made: set[str]) -> None:
        """A "more" or "all" with no list to page is about what the last answer was about, never everything."""
        focus = self.state.focus
        if focus.state == "choosing":
            held = [obj for obj in (_held_object(store, tctx, ref) for ref in focus.object_refs) if obj]
            said = (waiting_said(held, "nothing was read about {them}") if held else
                    "More than one object wears one name, and which one is meant has not been chosen yet, so nothing "
                    "was read about any of them.")
            raise Refusal("ambiguous_subject", said,
                          detail={"object_refs": list(focus.object_refs), "subject": focus.state},
                          next_step=CHOICE_FIRST_STEP, for_person=True)
        if not self.about and not self.reads:
            raise Refusal("ambiguous_subject", NOTHING_TO_CONTINUE, detail={"subject": focus.state},
                          next_step=ASK_WHAT_STEP, for_person=True)
        named = [ref for ref in refs if is_ref(ref, "o", "s", "r")]
        if named and all(self._on_it(ref, store, tctx, made) for ref in named):
            return
        if not named and _read_key(name, args) in self.reads:
            return
        objects = [obj.name for obj in (_held_object(store, tctx, ref) for ref in self.subject_refs
                                        if is_ref(ref, "o")) if obj is not None]
        what = _said(objects) if objects else "what that answer read"
        steps = []
        if self.subject_refs:
            steps.append(f"Read what belongs to {', '.join(self.subject_refs)}: send it as the object, container or "
                         "set of the call (relations children, list_objects with container_ref, read_selection).")
        steps += [f"Make the read the last answer rested on again, as a list: {one.recipe.tool} "
                  f"{json.dumps(_what_it_reads(one.recipe.args), ensure_ascii=False)}." for one in self.reads.values()]
        steps.append("When it is unclear what should be shown, ask (why missing_scope).")
        outside = [ref for ref in named if is_ref(ref, "o") and not self._on_it(ref, store, tctx, made)]
        raise Refusal("malformed_request",
                      f"The question names nothing new and the last answer showed no list to continue, so it is "
                      f"taken to be about {what}; nothing else is read for it.",
                      detail={"subject": focus.state, "subject_refs": list(self.subject_refs),
                              NOT_THE_SUBJECT: outside},
                      next_step=cut_text(" ".join(steps), 600), for_person=True)

    def _continuing(self, name: str, refs: list[str]) -> None:
        if self.shown_whole:
            self._all_shown(name, refs)
            return
        if not self.continued:
            return
        if len(self.continued) == 1:
            shown = self.continued[0]
            own = {shown.result_ref} | ({shown.selection_ref} if shown.selection_ref else set())
            if name in PAGE_READERS and own & set(refs):
                return
            what = f"{shown.title} " if shown.title else ""
            raise Refusal("malformed_request",
                          f"The question asks for the rest of what the last answer showed ({what}{shown.shown} of "
                          f"{shown.total}), which is already read and kept, so nothing new is read for it.",
                          detail={"continues": shown.result_ref, "selection_ref": shown.selection_ref,
                                  "shown": shown.shown, "total": shown.total},
                          next_step=f"Page {shown.result_ref} with read_result (offset {shown.shown}) and compose "
                                    f"from {shown.result_ref}: every row of it, not only the ones shown.",
                          for_person=True)
        sets = [one.selection_ref for one in self.continued if one.selection_ref]
        raise Refusal("ambiguous_subject",
                      "The question asks for the rest of what the last answer showed, and it showed several lists "
                      "with more to them, so which one is meant is asked first and nothing is read before.",
                      detail={"lists": [{"result_ref": one.result_ref, "selection_ref": one.selection_ref,
                                         "title": one.title, "shown": one.shown, "total": one.total}
                                        for one in self.continued]},
                      next_step="Ask which list is meant: compose_answer with a question (why other) whose options "
                                f"are the sets of those lists ({', '.join(sets) or 'none held'}) and, for a list "
                                "without a set, its result ref as the option's value; read nothing before the "
                                "person picks.", for_person=True)

    def _all_shown(self, name: str, refs: list[str]) -> None:
        """More of a fully-shown list: reads only its end (to confirm nothing changed), draws nothing new."""
        if name == "read_result" and any(shown.result_ref in refs for shown in self.shown_whole):
            return
        first = self.shown_whole[0]
        what = f"{first.title} " if first.title else ""
        steps = "; ".join(f"read_result {one.result_ref} offset {one.total}" for one in self.shown_whole)
        raise Refusal("malformed_request",
                      f"The question asks for more of what the last answer showed ({what}all {first.total} rows), "
                      "and every row of it is shown above already, so nothing new is read for it.",
                      detail={"shown_whole": [{"result_ref": one.result_ref, "selection_ref": one.selection_ref,
                                               "title": one.title, "total": one.total} for one in self.shown_whole]},
                      next_step=f"Call {steps}, then draft one count over that result: the composer says that every "
                                "row is already shown above and draws nothing again.",
                      for_person=True)

    def _choice_first(self, name: str, refs: list[str], store: RefStore, tctx: ToolCtx) -> None:
        waiting = [obj for obj in (_held_object(store, tctx, ref) for ref in refs if is_ref(ref, "o"))
                   if obj is not None and obj.status == "candidate"]
        if not waiting:
            return
        kinds = KIND_BOUND_TOOLS.get(name)
        if kinds is not None and all(obj.kind not in kinds for obj in waiting):
            return  # the tool refuses every one of them by kind and reads nothing
        raise Refusal("ambiguous_subject", waiting_said(waiting, "nothing was read about {them}"),
                      detail={"object_refs": list(dict.fromkeys(obj.ref for obj in waiting))},
                      next_step=CHOICE_FIRST_STEP, for_person=True)

    def _found_under_what_was_seen(self, held: Any, store: RefStore, tctx: ToolCtx) -> bool:
        """An object or a set the thread made along the way from something the person did see: an object found as a
        relation of a shown object, or a set whose recipe names only shown objects and sets (4 Oct: the nodes listed
        under SIM - kubernetes, named by the person, were refused in the next turn). A set listed by a scope alone
        names nothing shown and stays refused."""
        state = self.state
        if state is None:
            return False
        if is_ref(getattr(held, "ref", None), "o"):
            origin = held.origin
            return bool(origin.from_ref) and origin.how == "relation_of" and origin.from_ref in state.visible
        named = [ref for ref in refs_in(held.recipe.args) if is_ref(ref, "o", "s")]
        return bool(named) and all(ref in state.visible for ref in named)

    def _seen(self, refs: list[str], store: RefStore, tctx: ToolCtx, made_now: set[str]) -> None:
        state = self.state
        if state is None:
            return
        objects, sets = [], []
        for ref in refs:
            if not is_ref(ref, "o", "s") or ref in made_now or ref in state.visible:
                continue
            held = _held_object(store, tctx, ref) if is_ref(ref, "o") else _held_selection(store, tctx, ref)
            # a set the asked turn built is this work's own; an object found along the way is still not picked
            made_from = (min(self.answering, self.turn_seq) if self.answering is not None and is_ref(ref, "s")
                         else self.turn_seq)
            if held is None or held.origin.turn_seq >= made_from:
                continue  # unknown (the tool says so), or made for this turn or the question it answers
            if self._found_under_what_was_seen(held, store, tctx):
                continue
            (objects if is_ref(ref, "o") else sets).append(held)
        if not objects and not sets:
            return
        if state.focus.state == "none":
            # no turn confirmed anything, so "it" points at nothing; what a tool came across is not taken in its place
            said = NOTHING_CONFIRMED
        elif objects:
            names = [obj.name for obj in objects]
            one = len(set(names)) == 1
            it, was = ("it", "it was") if one else ("them", "they were")
            said = (f"No earlier answer showed {_said(names)}, and {was} not named or picked by you - {was} only "
                    f"found along the way - so this question is not taken to be about {it}.")
        else:
            said = ("No earlier answer showed the set this would read - it was only made along the way - so this "
                    "question is not taken to be about it.")
        refused = [obj.ref for obj in objects]
        # the question is not about these objects: the refusal names them for the assistant, never as its subject
        raise Refusal("ambiguous_subject", said,
                      detail={"object_refs": refused, "selection_refs": [one.ref for one in sets],
                              "subject": state.focus.state, NOT_THE_SUBJECT: refused},
                      next_step=UNSEEN_STEP, for_person=True)


def rows_read_of(store: Any, ctx: Any) -> dict[str, int]:
    """How far the chat window read each result on its own, as the store noted it (or {} if it notes nothing)."""
    noted = getattr(store, "rows_read", None)
    if not callable(noted):
        return {}
    try:
        held = noted(ctx)
    except Refusal:
        return {}
    return dict(held) if isinstance(held, dict) else {}


def _held_object(store: RefStore, tctx: ToolCtx, ref: str) -> Any:
    try:
        return store.get_object_ref(tctx.call, ref)
    except Refusal:
        return None


def _held_selection(store: RefStore, tctx: ToolCtx, ref: str) -> Any:
    try:
        return store.get_selection(tctx.call, ref)
    except Refusal:
        return None


def _held_result(store: RefStore, tctx: ToolCtx, ref: str) -> Result | None:
    try:
        return store.get_result(tctx.call, ref)
    except Refusal:
        return None


def _held_measure(store: RefStore, tctx: ToolCtx, ref: str) -> Any:
    try:
        return store.get_measure_ref(tctx.call, ref)
    except Refusal:
        return None


def _names_option(sentence: str | None, option: dict[str, Any], store: RefStore, ctx: Any) -> bool:
    """Whether a typed reply names an option of the chat's question: its words or value (as compose.answers reads a
    typed answer), or the label of the measure it offers."""
    words = [str(option[key]) for key in ("value", "label") if option.get(key)]
    held = None
    if is_ref(option.get("value"), "m", "p"):
        try:
            held = store.get_measure_ref(ctx, option["value"])
        except Refusal:
            held = None
    label = measure_name(held) if held is not None else None
    return bool(matched_words(sentence or "", words)) or bool(label and says(sentence, label))


def _answering_hint(turn: "_Turn", out: "LoopResult", covered: set[int]) -> str:
    """The reads of this turn that already answer a pending declared task, said beside its refusal (virt-other-2597,
    5 Oct: a set total read with read_properties was drafted as total, property and count, and refused five times).
    One read is named with the draft it takes; with no property found for the words, only if its property is the
    quantity asked; several are only listed, so a wrong one is never picked for the model."""
    from ..tools.aggregate import quantity_left_open, result_answers_task  # the tools load with the registry

    for slot, task in out.task_constraints.items():
        if slot in covered:
            continue
        kind = "count" if task["operation"] == "count" else "value"
        found = [(ref, result) for ref in out.refs_made if is_ref(ref, "r")
                 if (result := _held_result(turn.store, turn.tctx, ref)) is not None
                 and (slot not in out.task_plans or result.summary.get("task") == out.task_plans[slot])
                 and result_answers_task(turn.tctx, turn.store, result, task, kind=kind)]
        if not found:
            continue
        said = [(ref, (result.summary.get("set") or {}).get("property")) for ref, result in found]
        if len(said) == 1 and not quantity_left_open(task):
            return f" {said[0][0]} answers it: draft one {kind} claim over {said[0][0]}."
        named = ", ".join(f"{ref} (the {kind} of {key})" if key else ref for ref, key in said)
        return (f" {named} {'answers' if len(said) == 1 else 'each answer'} it only if that property is the "
                f"quantity asked: draft one {kind} claim over the one that is, or explain the limitation.")
    for slot, task in out.task_constraints.items():
        metric = _metric_named(turn, task) if slot not in covered and task["operation"] == "sum" else None
        if metric is not None:
            return (f" {metric.key} is a metric of these objects ({metric.ref}), not a property: read_metrics over "
                    f"the same subject with measure_ref {metric.ref}, values last and set_aggregate sum answers it; "
                    "draft one value claim over that read.")
    return ""


def _metric_named(turn: "_Turn", task: dict[str, Any]) -> Any:
    """The metric ref this conversation holds whose key is the quantity of a held sum, on its platform and kind."""
    scope = task.get("scope") or {}
    for one in turn.store.list_measure_refs(turn.tctx.call):
        if (one.measure_kind == "metric" and one.key == task.get("quantity")
                and all(not scope.get(field) or getattr(one.grain, field) == scope[field]
                        for field in ("platform", "kind"))):
            return one
    return None


class ToolRefusal(NamedTuple):
    """A refusal a tool (or the loop) answered this turn: tool, code, message, its refs, and detail."""

    tool: str
    code: str
    message: str
    refs: tuple[str, ...] = ()
    detail: Any = None
    #: The trace step it was recorded at; None for one made outside a loop.
    step: int | None = None


@dataclass(frozen=True)
class LoopLimits:
    max_model_calls: int = 8
    max_tool_calls: int = 12
    request_timeout_s: float = 30.0
    max_output_tokens: int = 2000

    @classmethod
    def of_profile(cls, profile: dict[str, Any]) -> "LoopLimits":
        limits = profile["limits"]
        return cls(max_model_calls=int(limits["max_model_calls_per_turn"]),
                   max_tool_calls=int(limits["max_tool_calls_per_turn"]),
                   request_timeout_s=float(limits["request_timeout_s"]),
                   max_output_tokens=int(limits["max_output_tokens"]))

    @property
    def answer_reserve_s(self) -> float:
        """What the tools leave of the turn's time for the last model call and the composing (ANSWER_SHARE)."""
        return self.request_timeout_s * ANSWER_SHARE


@dataclass
class LoopResult:
    """How the loop ended. `end` is composed (drafts hold the claim drafts), no_compose (the model stopped without
    compose_answer), invalid (arguments not valid twice), timeout, or model_error (the provider failed)."""

    end: str
    drafts: list[dict[str, Any]] | None = None
    #: What the model said the person asked (compose_answer's asked), for the check of the answer.
    asked: list[Any] | None = None
    #: The language of the person's sentence as compose_answer named it; None when it named none.
    language: str | None = None
    #: Whole request declared before a task executes, kept even if the model later composes manually.
    task_asked: list[Any] | None = None
    #: Original obligations survive refusals; only numeric results commit execution plans.
    task_constraints: dict[int, dict[str, Any]] = field(default_factory=dict)
    task_plans: dict[int, dict[str, Any]] = field(default_factory=dict)
    aggregate_attempted: bool = False
    #: Calls refused for a window nobody named, carried into the turn's put-right round.
    unnamed_refused: dict[str, Any] = field(default_factory=dict)
    programmatic: bool = False
    end_code: str | None = None
    end_reason: str | None = None
    trace: list[dict[str, Any]] = field(default_factory=list)
    usage: Usage = field(default_factory=Usage)
    #: Refusals the tools answered in this turn, in order.
    refusals: list[ToolRefusal] = field(default_factory=list)
    #: What the tools answered, as (tool, summary), for facts beside stored results the composer may say.
    answered: list[tuple[str, dict[str, Any]]] = field(default_factory=list)
    #: Refs the tools of this turn made or confirmed, in order.
    refs_made: list[str] = field(default_factory=list)
    model_calls: int = 0
    tool_calls: int = 0
    #: The number of the loop's first trace step (steps before it belong to the turn around the loop).
    first_step: int = 1
    #: What the tool calls of the turn may be about; a second round of the same turn is given it again.
    binding: "TurnBinding | None" = None

    def next_step(self) -> int:
        return self.first_step + len(self.trace)


def _requests_of(part: dict[str, Any]) -> int:
    """Requests sent for one loop call, including any reminder retries the adapter reports; 1 if it reports none."""
    sent = part.get("model_calls")
    return sent if isinstance(sent, int) and not isinstance(sent, bool) and sent >= 1 else 1


def _add_usage(total: Usage, part: dict[str, Any]) -> None:
    total.input_tokens += int(part.get("input_tokens") or 0)
    total.cached_input_tokens += int(part.get("cached_input_tokens") or 0)
    total.output_tokens += int(part.get("output_tokens") or 0)
    reasoning = part.get("reasoning_tokens")
    if isinstance(reasoning, int):
        total.reasoning_tokens = (total.reasoning_tokens or 0) + reasoning
    total.model_calls += _requests_of(part)
    for model in part.get("models_seen") or []:
        if model not in total.models_seen:
            total.models_seen = total.models_seen + [model]


def _call_usage(part: dict[str, Any], model: str) -> Usage:
    usage = Usage(input_tokens=int(part.get("input_tokens") or 0),
                  cached_input_tokens=int(part.get("cached_input_tokens") or 0),
                  output_tokens=int(part.get("output_tokens") or 0),
                  reasoning_tokens=part.get("reasoning_tokens") if isinstance(part.get("reasoning_tokens"), int)
                  else None, model_calls=_requests_of(part), models_seen=[model] if model else [])
    return usage


def _connections(said: Any) -> Connections | None:
    """How the call's requests reached the provider, as the adapter said it; None when it said nothing usable."""
    if not isinstance(said, dict):
        return None
    counts = {name: said.get(name) for name in ("new", "reused", "retried")}
    if not all(isinstance(one, int) and not isinstance(one, bool) and one >= 0 for one in counts.values()):
        return None
    return Connections(**counts)


#: How much of one check a trace line in the log says.
CHECK_LOG_CHARS = 1_600
#: The trace's own logger for checks: its lines sit beside the tool calls of the turn in the same log.
CHECK_LOG = logging.getLogger(f"{turnlog.LOG.name}.check")


def check_logged(summary: str, *, ok: bool, code: str | None = None) -> None:
    """One line of the turn's trace in the log for a check of the turn, so a diagnosis reads it, never infers it."""
    trace = turnlog.current()
    tag = f"turn {trace.tag}" if trace is not None else "call"
    said = f"{'ok' if ok else 'not ok'}{f' ({code})' if code else ''}"
    CHECK_LOG.info("%s", f"{tag} check {said}: {turnlog.said(summary, CHECK_LOG_CHARS)}")


def _valid_tool_name(name: str) -> bool:
    try:
        check_tool_name(name)
    except ValueError:
        return False
    return True


def _outcome_summary(outcome: ToolOutcome) -> str:
    if outcome.answer is None:
        assert outcome.refusal is not None
        return cut_text(f"{outcome.tool} refused ({outcome.refusal.code}): {outcome.refusal.message}", 300)
    answer = outcome.answer
    said = answer.page.shows if answer.page is not None else (answer.empty.statement if answer.empty else "")
    if not said and answer.notes:
        said = answer.notes[0]
    if not said:
        said = f"{len(answer.refs_out.ids())} ref(s) out"
    return cut_text(f"{outcome.tool}: {said}", 300)


def standing_period(results: Sequence[Any]) -> Any:
    """The period of the newest read that had one (by result number, which only grows in a thread), or None."""
    best: tuple[int, Any] | None = None
    for result in results:
        if (getattr(result, "summary", None) or {}).get("period_binding") is False:
            continue
        recipe = getattr(result, "recipe", None)
        if recipe is None:
            continue
        period = recipe.period_asked if recipe.period_asked is not None else (recipe.args or {}).get("period")
        parsed = parse_ref(str(getattr(result, "ref", "")))
        if period is None or parsed is None:
            continue
        if best is None or parsed[1] > best[0]:
            best = (parsed[1], period)
    return best[1] if best is not None else None


#: Claim kinds that rest on no stored result: when every read was refused, there is none to name.
NO_RESULT_KINDS = frozenset({"unavailable"})


def _no_result_named(args: dict[str, Any]) -> dict[str, Any]:
    """compose_answer with a missing result_refs of an unavailable draft read as none named; the drafts sent as the
    text of a JSON list read as that list, and each draft's shape read as the composer reads it (shaped_as_meant)."""
    from ..compose.claims import shaped_as_meant

    drafts = args.get("claims")
    if isinstance(drafts, str):
        try:
            parsed = json.loads(drafts)
        except ValueError:
            parsed = None
        if isinstance(parsed, list) and parsed and all(isinstance(one, dict) for one in parsed):
            drafts = parsed
    if not isinstance(drafts, list):
        return args
    return {**args, "claims": [shaped_as_meant({**one, "result_refs": []} if one.get("kind") in NO_RESULT_KINDS
                                               and one.get("result_refs") is None else one)
                               if isinstance(one, dict) else one for one in drafts]}


def _ranking_asked_as_which(args: dict[str, Any]) -> dict[str, Any]:
    """A ranking is a claim kind; declared as the form of an ask it means which ones rank first, so it is read as
    which rather than sent back, where models reached for priority and the check then asked for health."""
    def which(declared: Any) -> Any:
        if not isinstance(declared, list):
            return declared
        return [{**one, "form": "which"} if isinstance(one, dict) and one.get("form") == "ranking" else one
                for one in declared]
    fixed = {**args, "asked": which(args["asked"])} if "asked" in args else dict(args)
    drafts = fixed.get("claims")
    if isinstance(drafts, list):
        fixed["claims"] = [{**one, "asked": which(one["asked"])} if isinstance(one, dict) and "asked" in one else one
                           for one in drafts]
    return fixed


def _lift_asked(args: dict[str, Any]) -> tuple[dict[str, Any], str | None]:
    """Lift valid, independent draft obligations; an explicit whole declaration remains authoritative."""
    drafts = args.get("claims")
    if not isinstance(drafts, list):
        return args, None
    nested = [one["asked"] for one in drafts if isinstance(one, dict) and "asked" in one]
    if not nested:
        return args, None
    declarations = ([args["asked"]] if "asked" in args else []) + nested
    ref = f"{schemas.tool_input_ref(COMPOSE_TOOL)}/properties/asked"
    if any(not schemas.is_valid(one, ref) for one in declarations):
        return args, "asked: a nested declaration does not match the request schema"
    conflict = "asked: conflicting declarations; restate the complete request once at the top level"
    if "asked" in args:
        merged = args["asked"]
        if any(one != merged and (not isinstance(merged, list) or not isinstance(one, list)
                                  or any(item not in merged for item in one)) for one in nested):
            return args, conflict
    elif all(one == nested[0] for one in nested):
        merged = nested[0]
    else:
        if any(not isinstance(one, list) for one in nested):
            return args, conflict
        merged = []
        for declaration in nested:
            added = []
            for item in declaration:
                if item in merged or item in added:
                    continue
                # Different declarations can be combined only when their explicit subjects do not overlap.
                # Multiple obligations deliberately stated together in one declaration remain together.
                if any(not item["about"] or not previous["about"]
                       or set(item["about"]) & set(previous["about"]) for previous in merged):
                    return args, conflict
                added.append(item)
            merged.extend(added)
    if not schemas.is_valid(merged, ref):
        return args, "asked: the merged declaration exceeds the request schema limits"
    return {**args, "asked": copy.deepcopy(merged),
            "claims": [{key: value for key, value in one.items() if key != "asked"}
                       if isinstance(one, dict) else one for one in drafts]}, None


#: The list form of the declaration of the ask, so a refusal can say which item and field are wrong.
ASKED_LIST_REF = f"{schemas.TOOLS_ID}#/$defs/Asked/anyOf/0"
RANKING_OVER_SEVERAL = (
    "A ranking draft ranks the rows of one read by one measure, and its result_refs are reads of different measures "
    "({labels}); only the first would be ranked. To rank by how they relate (a share, a ratio, a difference), read "
    "them in one read_table call over the same selection: columns one per measure, derived columns (for a share of "
    "a in a + b: {{\"op\": \"sum\", \"a\": \"column_1\", \"b\": \"column_2\"}}, then {{\"op\": \"percent_of\", "
    "\"a\": \"column_2\", \"b\": \"derived_1\"}}) and order_by the derived column; then draft the ranking over that "
    "table alone.")


def _ranking_over_several_measures(turn: _Turn, drafts: list[dict[str, Any]]) -> tuple[str, dict[str, Any]] | None:
    """What to tell when a ranking draft rests on reads of two or more measures: the composer ranks by one."""
    for draft in drafts:
        refs = draft.get("result_refs") or []
        if draft.get("kind") != "ranking" or len(refs) < 2:
            continue
        measures: list[str] = []
        reads = []
        for ref in refs:
            result = _held_result(turn.store, turn.tctx, ref) if isinstance(ref, str) else None
            if result is not None and result.subject.measure_refs:
                reads.append(result)
            for measure in (result.subject.measure_refs if result is not None else []):
                if measure not in measures:
                    measures.append(measure)
        if len(measures) < 2:
            continue
        labels = []
        for measure in measures:
            try:
                held = turn.store.get_measure_ref(turn.tctx.call, measure)
                labels.append(held.label or held.key or measure)
            except Refusal:
                labels.append(measure)
        return RANKING_OVER_SEVERAL.format(labels=", ".join(labels)), _table_of_reads(turn, reads)
    return None


def _table_of_reads(turn: _Turn, reads: list[Any]) -> dict[str, Any]:
    """The read_table call over the same selection and period with one column per read, for the model to complete."""
    first = reads[0].recipe.args if reads[0].recipe is not None else {}
    subject = first.get("subject") if isinstance(first.get("subject"), dict) else {}
    # a read over a scope holds its rows as the selection it made
    made = next((one.ref for one in turn.store.list_selections(turn.tctx.call) if one.result_ref == reads[0].ref), None)
    selection = subject.get("selection_ref") or reads[0].subject.selection_ref or made
    period = first.get("period") or {"kind": "latest"}
    values = first.get("values") or ("last" if period.get("kind") == "latest" else "avg")
    arguments = {"selection_ref": selection, "columns": [list(one.subject.measure_refs) for one in reads],
                 "period": period, "values": values}
    return {"suggested_call": {"tool": "read_table", "arguments": arguments},
            "next_step": "Call read_table with suggested_call.arguments plus derived columns for the relation asked "
                         "and order_by on the last derived column with the direction asked; then draft the ranking "
                         "over that table's result alone."}


def _draft_problems(args: dict[str, Any]) -> tuple[list[str], dict[int, list[str]]]:
    """Problems with a compose_answer call: the call itself, plus each draft's own problems by position (from 0)."""
    ref = schemas.tool_input_ref(COMPOSE_TOOL)
    call_problems = []
    # the language has a check of its own (_compose), told to the model in its own words
    for problem in schemas.errors({**args, "language": ENGLISH}, ref, limit=500):
        where = problem.split(":", 1)[0].split("/")
        if len(where) >= 2 and where[0] == "claims" and where[1].isdigit():
            continue
        call_problems.append(problem)
    by_draft: dict[int, list[str]] = {}
    drafts = args.get("claims")
    if isinstance(drafts, list):
        for position, draft in enumerate(drafts):
            problems = schemas.errors(draft, f"{ref}/properties/claims/items", limit=PROBLEMS_PER_DRAFT)
            if problems:
                by_draft[position] = problems
    return call_problems, by_draft


def _note_window(store: RefStore, ctx: Any, ref: str, note: str | None, *,
                 period_binding: bool | None = None) -> None:
    """Note on a result this turn made that its period wasn't named by the person (if the store supports it)."""
    note_window = getattr(store, "note_window", None)
    if callable(note_window):
        note_window(ctx, ref, note, period_binding=period_binding)


def _say_carried(turn: "_Turn", answer: Any, refs: list[str]) -> None:
    """A read that kept measures of an earlier question says which beside its answer and its stored result."""
    previous = turn.binding.previous
    said = {key: value for key, value in (("previous", [ref for ref in refs if ref in previous]),
                                          ("earlier", [ref for ref in refs if ref not in previous])) if value}
    answer.summary[MEASURE_CARRIED] = said
    ref = answer.refs_out.result_ref
    result = _held_result(turn.store, turn.tctx, ref) if ref else None
    if result is None:
        return
    result.summary[MEASURE_CARRIED] = said
    try:
        turn.store.put_result(turn.tctx.call, result, turn.store.read_result_data(turn.tctx.call, ref))
    except Refusal:
        return

#: Before the model is asked again after a step of the turn (the turn's first step is said by the book of turns).
NEXT_STEP_NOTE = "Working out the next step…"
#: When the model sends its answer to be composed.
COMPOSING_NOTE = "Composing the answer…"
#: A tool without a sentence of its own.
GENERIC_STEP_NOTE = "Looking it up…"
#: What a person reads while a tool runs, with placeholders filled from names the thread holds ({query}/{address}
#: are the search words, {object}/{subject} the object(s), {measure} its label); falls back to the plain form otherwise.
STEP_NOTES: dict[str, tuple[str | None, str]] = {
    "search_objects": ("Finding {query}…", "Finding the objects…"),
    "find_by_address": ("Finding what is at {address}…", "Finding the address…"),
    "list_objects": (None, "Listing the objects from XorMon…"),
    "capabilities": ("Checking what can be read for {object}…", "Checking what can be read…"),
    "relations": ("Finding what {object} is connected to…", "Finding the connections…"),
    "topology": (None, "Reading the topology from XorMon…"),
    "list_topology_types": (None, "Checking which topology views there are…"),
    "read_metrics": ("Reading {measure} for {subject} from XorMon…", "Reading the data from XorMon…"),
    "read_series": ("Reading {measure} over time for {subject} from XorMon…", "Reading the data over time from XorMon…"),
    "distribution": ("Reading how {measure} is spread across {subject} from XorMon…",
                     "Reading how the values are spread from XorMon…"),
    "read_properties": ("Reading the properties of {subject} from XorMon…", "Reading the properties from XorMon…"),
    "alerts_active": (None, "Reading the active alerts from XorMon…"),
    "alert_events": (None, "Reading the alert history from XorMon…"),
    "alert_rules": (None, "Reading the alert rules from XorMon…"),
    "health": (None, "Reading the health status from XorMon…"),
    "data_status": (None, "Checking whether XorMon collects the data…"),
    "health_history": (None, "Reading the health history from XorMon…"),
    "advisor": ("Reading the advisor's findings for {subject} from XorMon…", "Reading the advisor's findings from XorMon…"),
    "capacity_forecast": (None, "Reading the capacity forecast from XorMon…"),
    "logs": (None, "Reading the logs from XorMon…"),
    "custom_groups": (None, "Reading the custom groups from XorMon…"),
    "tags": (None, "Reading the tags from XorMon…"),
    "reports": (None, "Reading the reports from XorMon…"),
    "devices": (None, "Reading the devices from XorMon…"),
    "platforms": (None, "Checking which platforms are monitored…"),
    "find_concepts": (None, "Looking up what XorMon calls it…"),
    "combine_selections": (None, "Combining the lists…"),
    "narrow_selection": (None, "Narrowing the list down…"),
    "pick_from_result": (None, "Picking from what was read…"),
    "reload_result": (None, "Reading the data again from XorMon…"),
    "read_selection": (None, "Reading more of the list…"),
    "read_result": (None, "Reading more of the result…"),
    "search_docs": (None, "Searching the documentation…"),
    "about": (None, "Checking what I can help with…"),
}
#: The longest name or searched words a step says whole.
STEP_WORDS_MAX = 60


def _one_line(text: Any) -> str:
    said = " ".join(str(text or "").split())
    if len(said) > STEP_WORDS_MAX:
        said = said[:STEP_WORDS_MAX - 1].rstrip() + "…"
    return said


class _StepWords(dict):
    """Names a step sentence is filled with; a name that can't be found drops it via KeyError (no names shown)."""

    def __init__(self, args: dict[str, Any], store: RefStore, tctx: ToolCtx) -> None:
        super().__init__()
        self._args = args
        self._store = store
        self._tctx = tctx
        #: Names of objects the sentence says: said as they are, whatever they look like.
        self.names: list[str] = []

    def __missing__(self, key: str) -> str:
        args, ctx = self._args, self._tctx.call
        try:
            if key in ("query", "address"):
                said = _one_line(args.get("query" if key == "query" else "value"))
            elif key == "object":
                said = self._name(args.get("object_ref"))
            elif key == "subject":
                said = self._subject(args.get("subject"))
            elif key == "measure":
                said = _one_line(measure_name(self._store.get_measure_ref(ctx, str(args.get("measure_ref")))))
            else:
                said = ""
        except Refusal:
            said = ""
        if not said:
            raise KeyError(key)
        return said

    def _name(self, ref: Any) -> str:
        name = _one_line(self._store.get_object_ref(self._tctx.call, str(ref)).name) if ref else ""
        if name:
            self.names.append(name)
        return name

    def _subject(self, subject: Any) -> str:
        if not isinstance(subject, dict):
            return ""
        if subject.get("object_ref"):
            return self._name(subject["object_ref"])
        refs = subject.get("object_refs")
        if isinstance(refs, list) and refs:
            return self._name(refs[0]) if len(refs) == 1 else f"{len(refs)} objects"
        if subject.get("selection_ref"):
            count = self._store.get_selection(self._tctx.call, str(subject["selection_ref"])).total_count
            return "1 object" if count == 1 else f"{count} objects"
        if subject.get("scope"):
            return "all matching objects"
        return ""


def step_note(name: str, args: dict[str, Any], store: RefStore, tctx: ToolCtx) -> str:
    """What a person reads while the tool `name` runs with `args` (see STEP_NOTES)."""
    named, bare = STEP_NOTES.get(name, (None, GENERIC_STEP_NOTE))
    if named is None:
        return bare
    words = _StepWords(args if isinstance(args, dict) else {}, store, tctx)
    try:
        said = named.format_map(words)
    except (KeyError, ValueError, IndexError):
        return bare
    # the same gate every text for the person passes: a ref, a key or an id is never said
    return bare if program_words(said, words.names) else said


class _Turn:
    """The running state of one loop."""

    def __init__(self, *, tctx: ToolCtx, store: RefStore, ng: NgClient | None, clock: Clock, turn_seq: int,
                 first_step: int, window: TurnWindow, binding: TurnBinding,
                 progress: TurnProgress | None = None, ask_language: bool = True) -> None:
        self.tctx = tctx
        self.store = store
        self.ng = ng
        self.clock = clock
        self.turn_seq = turn_seq
        self.window = window
        #: A local model's refused call is sent put right by the loop when only NG's names or the period changed.
        self.put_right_itself = False
        #: The unit the turn may show numbers in: the sentence's, else the one the conversation already reads.
        self.unit = TurnUnit(tctx.sentence, standing=standing_unit(store.list_results(tctx.call)))
        #: Units refused for their family this turn, by (tool, measure): said beside the same read without them.
        self.unit_refused: dict[tuple[str, str], str] = {}
        self.binding = binding
        #: The step a person following the turn reads; says nothing when nobody can follow it.
        self.progress = progress or turn_progress()
        self.result = LoopResult(end="no_compose", first_step=first_step)
        self.strikes = 0
        #: A rejected declaration must be replaced with a complete declaration, never silently erased.
        self.asked_repair_required = False
        #: The model was told in this model call that its call was not valid, and the turn goes on.
        self.told_to_fix = False
        #: Calls of this turn that answered nothing, by tool and arguments: the same call again gets the same
        #: answer, so it is not run again (see _tried_before).
        self.tried: dict[str, TriedCall] = {}
        #: Calls of this turn that were refused, by the road they took (see Road).
        self.failed: dict[Road, list[TriedCall]] = {}
        #: NG did not answer the same read twice: from now on the model is asked only for compose_answer.
        self.steer_to_compose = False
        #: Calls of the current model round that were not run again; rounds in a row of only such calls.
        self.not_run = 0
        self.rounds_not_run = 0
        #: A compose_answer without a language is refused once, and only while another model call fits the turn.
        self.ask_language = ask_language
        self.room_for_another_call = False
        #: A read sent again and then compose_answer still fit the turn.
        self.room_for_a_read_again = False
        #: The tools whose offered period takes the person's own words.
        self.words_taken: frozenset[str] = frozenset()
        #: Calls refused for a window nobody named, by their whole key: sent again, they are not run again.
        self.unnamed_refused: dict[str, Refusal] = {}
        #: Scopes of the calls refused in this turn, each with the scope its refusal put right (see _scope_dropped).
        self.refused_scopes: list[tuple[dict[str, Any], dict[str, Any]]] = []
        #: What the scope check already stopped once; the same call again passes (the answer's check takes over).
        self.scope_stopped: set[str] = set()
        #: The gates this turn's reads passed as sent, and the scope words a read left out after being stopped once:
        #: the composer asks for the declared request once when the answer comes without one.
        self.read_as_sent: set[str] = set()
        self.asked_after_read_as_sent = False
        #: an aggregate sum sent with no asked and no filter: it holds the turn to nothing, compose declares the ask
        self.sum_undeclared = False
        self.asked_after_sum_undeclared = False
        #: Calls a tool's class gate put right once; the same call again runs with the gate open (D4: warn once).
        self.put_right_stopped: set[str] = set()
        #: Calls the loop itself sent put right as a refusal gave them (_put_right_by_the_loop), once each.
        self.put_right_by_loop: set[str] = set()
        #: Calls with a period that ran in this turn, keyed without the period's words (_period_key).
        self.ran_with_period: set[str] = set()
        self.listing_recovery_attempted = False
        self.pending_listing: dict[str, Any] | None = None
        #: The question card of the turn (agent.declared), when the switch offers declare_question; None otherwise.
        self.declaration: Declaration | None = None

    def recover_listing(self) -> None:
        if not self.listing_recovery_attempted:
            self.pending_listing = self.binding.counted_listing()

    @property
    def stuck(self) -> bool:
        """The model's last rounds made only calls that were not run again: the answer is due."""
        return self.rounds_not_run >= ROUNDS_NOT_RUN

    def step(self, kind: str, summary: str, *, tool: str | None = None, refs_in_: Sequence[str] = (),
             refs_out: Sequence[str] = (), ms: int = 0, ok: bool = True, code: str | None = None) -> int:
        number = self.result.next_step()
        self.result.trace.append({"step": number, "kind": kind, "tool": tool if tool and _valid_tool_name(tool)
                                  else None, "summary": cut_text(summary, 300), "refs_in": list(refs_in_),
                                  "refs_out": list(refs_out), "ms": max(0, int(ms)), "ok": ok,
                                  "refusal_code": code})
        if kind == "check":
            check_logged(summary, ok=ok, code=code)
        return number

    def record_tool(self, step: int, name: str, args: dict[str, Any], *, ok: bool, code: str | None,
                    refs_out: Sequence[str] = (), ng_calls: Sequence[NgCall] = (), answer_bytes: int = 0,
                    ms: int = 0) -> None:
        if not _valid_tool_name(name):
            return
        self.store.record_tool_call(self.tctx.call, ToolCall(
            turn_seq=self.turn_seq, step=step, tool=name, args=args if isinstance(args, dict) else {}, ok=ok,
            refusal_code=code, refs_out=list(refs_out), ng_calls=list(ng_calls), answer_bytes=answer_bytes,
            ms=max(0, int(ms)), at=self.clock()))


#: Refusals that say NG or the service stumbled, not what the call asked: the very same call may be tried once more.
TRANSIENT_CODES = frozenset({"timeout", "ng_error", "internal_error"})
#: Refusals that say NG did not answer a read. They are one kind of failure, whichever of them came.
NG_DID_NOT_ANSWER = frozenset({"timeout", "ng_error"})
#: The kind of failure that NG_DID_NOT_ANSWER is counted as.
NG_FAILED = "ng_did_not_answer"
#: How often one road may fail in a turn: the second failure of one kind on one subject closes it.
TRIES_PER_ROAD = 2
#: Model rounds in a row whose every call was not run again, after which only compose_answer is asked.
ROUNDS_NOT_RUN = 2
#: The refs that say what a call is about: objects and sets. A measure, a period or an order is how the call asks,
#: not what about - changing it after the same failure is the same road again.
TARGET_KINDS = ("o", "s")
#: Arguments that name what a call is about in words: a call that changes one of them is another road.
SUBJECT_ARGS = ("scope", "subject", "class", "platform", "platforms", "kind", "kind_of", "query", "names", "value",
                "cidr", "ip_from", "ip_to", "type", "group", "tag", "category", "report", "record_kind", "child_kind")
#: Refusals that are about the measure a call names: a call that names another held measure ref is another road
#: (4 Oct: the right vCPU property was "not run again" after two other measures of the same call were refused).
#: Property names written out stay one road: guessing one name after another is the loop this law stops.
MEASURE_CODES = frozenset({"malformed_request", "wrong_ref_kind", "unknown_measure"})
MEASURE_ARGS = ("measure_ref", "property_refs")


#: Refusals of a ref the store does not hold: what the turn holds grows as it goes, so they hold only until then.
NOT_HELD_CODES = frozenset({"unknown_ref"})


class Road(NamedTuple):
    """What a failed call tried: tool, failure kind (NG not answering counts as one kind), its objects/sets, (for NG
    not answering) the door it was asked on, and (for a refusal of the call's own words) the words it was about."""

    tool: str
    kind: str
    targets: frozenset[str]
    door: str | None
    words: str = ""
    #: Arguments the refusal said were wrong: a call that changes them is another road.
    at: tuple[str, ...] = ()


@dataclass
class TriedCall:
    """A call that brought no answer: refused, or empty. `not_held` are refs from a not-yet-held refusal, which
    counts only until the turn holds one of them."""

    code: str | None
    message: str
    detail: Any = None
    result_ref: str | None = None
    not_held: frozenset[str] = frozenset()
    key: str = ""
    condition_repair_used: bool = False
    property_discovery_used: bool = False


def _holds(store: RefStore, tctx: ToolCtx, ref: str) -> bool:
    """True when the turn's store holds this ref now."""
    getters = {"o": "get_object_ref", "s": "get_selection", "r": "get_result", "m": "get_measure_ref",
               "p": "get_measure_ref"}
    getter = getattr(store, getters.get(ref[:1], ""), None)
    if getter is None:
        return False
    try:
        getter(tctx.call, ref)
    except Refusal:
        return False
    return True


def call_key(name: str, args: Any) -> str:
    """The same tool with the same arguments, whatever order the model wrote them in."""
    try:
        said = json.dumps(args, sort_keys=True, ensure_ascii=False, default=str)
    except (TypeError, ValueError):
        said = repr(args)
    return f"{name}\u0000{said}"


def targets_of(args: Any) -> frozenset[str]:
    """The objects and sets a call names: what it is about."""
    return frozenset(ref for ref in refs_in(args) if is_ref(ref, *TARGET_KINDS))


def words_of_call(args: Any, at: Sequence[str] = ()) -> str:
    """What a call names in words (SUBJECT_ARGS plus the arguments `at`), keys in any order."""
    if not isinstance(args, dict):
        return ""

    def kept(value: Any) -> Any:
        # an empty value says nothing: adding one is not another call
        if isinstance(value, dict):
            return {key: kept(one) for key, one in value.items() if one not in (None, "", [], {})}
        return [kept(one) for one in value] if isinstance(value, list) else value

    return call_key("", {key: kept(args[key]) for key in (*SUBJECT_ARGS, *at)
                         if args.get(key) not in (None, "", [], {})})


def road_of(tool: str, args: Any, code: str, detail: Any) -> Road:
    """The road a call that failed with `code` took (the door, for NG not answering, is the NG path minus ids)."""
    if code not in NG_DID_NOT_ANSWER or (isinstance(detail, dict) and detail.get("retryable") is False):
        said = detail.get(AT_ARGS) if isinstance(detail, dict) else None
        at = tuple(sorted(str(one) for one in said)) if isinstance(said, list) else ()
        if code in MEASURE_CODES:
            at = tuple(sorted({*at, *MEASURE_ARGS}))
        return Road(tool, code, targets_of(args), None, words_of_call(args, at), at)
    path = detail.get("path") if isinstance(detail, dict) else None
    door = door_of(path) if isinstance(path, str) and path.strip("/ ") else None
    return Road(tool, NG_FAILED, targets_of(args), door)


def _args_of_key(key: str) -> dict[str, Any]:
    try:
        value = json.loads(key.partition("\u0000")[2])
    except (ValueError, TypeError):
        return {}
    return value if isinstance(value, dict) else {}


def _overlaps_refused_subject(road: Road, args: Any) -> bool:
    """A scope is its population; its container ref is an anchor, not an explicitly requested target object."""
    if not isinstance(args, dict):
        return False
    before = scope_of_call(_args_of_key(road.words))
    after = scope_of_call(args)
    if before is None:
        # A denied named object cannot be replaced by an unanchored population to guess around the denial.
        return bool(road.targets) and (after is not None or not targets_of(args))
    if after is None:
        return not targets_of(args)
    # A different container alone may still be a subset of the refused population; no hierarchy is read here.
    for key in ("class", "kind"):
        if before.get(key) and after.get(key) and before[key] != after[key]:
            return False
    def platforms(scope: dict[str, Any]) -> set[str]:
        one, several = scope.get("platform"), scope.get("platforms")
        if isinstance(one, str) and one:
            return {one}
        return {value for value in several if isinstance(value, str)} if isinstance(several, list) else set()
    was, now = platforms(before), platforms(after)
    if was and now and not was & now:
        return False
    return True


def _on_road(road: Road, name: str, args: Any) -> bool:
    """NG failures bind their subjects; removing a refused scope is not a fresh independent request."""
    if road.tool != name:
        return False
    if road.kind in ("no_access", "ng_error"):
        before_scope = scope_of_call(_args_of_key(road.words))
        after_scope = scope_of_call(args)
        if (before_scope is None and after_scope is None and road.targets & targets_of(args)):
            return True
        if _overlaps_refused_subject(road, args):
            return True
    if road.targets != targets_of(args):
        return False
    return road.kind == NG_FAILED or road.words == words_of_call(args, road.at)


def _condition_repair_hint(turn: "_Turn", name: str, args: Any, outcome: ToolOutcome) -> None:
    """One property spelling correction on this exact population, proved by NG keys and its kind dictionary."""
    refused = outcome.refusal
    detail = refused.detail if refused is not None and isinstance(refused.detail, dict) else {}
    error = detail.get("property_error")
    scope = scope_of_call(args)
    if (name != "list_objects" or refused is None or refused.code != "ng_error"
            or detail.get("status") not in (400, 422) or detail.get("path", "").strip("/") != "architecture/items"
            or not isinstance(error, dict) or scope is None or turn.ng is None):
        return
    if not error.get("available"):
        container = scope.get("container_ref")
        if error.get("available") == [] and error.get("available_total") == 0 and is_ref(container, "o"):
            detail = {**detail, "inspect_children": {"tool": "relations", "arguments": {
                "object_ref": container, "direction": "children"}},
                "next_step": "NG reports no property keys on this kind. Inspect the same container's children "
                             "with relations, without a kind filter, to learn its available_kinds. Read a different "
                             "kind only when those relations support it; preserve the original container and every "
                             "condition (key, operator, value and unit). Do not drop filters or substitute child IDs."}
            outcome.refusal = bounded_refusal(refused.code, refused.message, detail, tool=name)
        return
    platforms = [scope["platform"]] if scope.get("platform") else scope.get("platforms", [])
    kind, conditions = scope.get("kind"), args.get("conditions")
    if (not isinstance(platforms, list) or len(platforms) != 1 or not isinstance(platforms[0], str)
            or not isinstance(kind, str) or not kind or not isinstance(conditions, list)):
        return
    key = error.get("property")
    indices = [index for index, one in enumerate(conditions) if isinstance(one, dict)
               and one.get("key") == key and one.get("axis", "property") == "property"]
    if len(indices) != 1 or not isinstance(key, str):
        return
    if any(one.condition_repair_used for road, tries in turn.failed.items() if _on_road(road, name, args)
           for one in tries):
        return
    try:
        definitions = ng_metadata(turn.tctx, turn.ng, include_listed=False).view.properties(platforms[0], kind)
    except (NgError, Refusal):
        return
    finally:
        outcome.ng_calls.extend(_checks_ng_calls(turn))
    if any(row.get("property_name") == key for row in definitions):
        return  # A published key absent on these items is not a spelling error.
    words = [word for group in key_word_groups(key) for word in group]
    if not any(not names_measure(None, None, kind, [word]) for word in words):
        return  # A kind word alone names no property, even when its dictionary has just one entry.
    # The already fixed kind supplies only its own context word: tape_pool can name Volume Pool on tapes.
    matches = {row["property_name"] for row in definitions if isinstance(row.get("property_name"), str)
               and names_measure(row["property_name"], row.get("label"), kind, words)}
    if len(matches) != 1:
        return
    replacement = next(iter(matches))
    if replacement not in error["available"]:
        return
    fixed = copy.deepcopy(args)
    fixed["conditions"][indices[0]]["key"] = replacement
    if not schemas.is_valid(fixed, schemas.tool_input_ref(name)):
        return
    detail = {**detail, RETRY_WITH: fixed,
              "condition_key_repair": {"index": indices[0], "before": key, "after": replacement},
              "next_step": "Retry once with exactly retry_with: only the metadata-confirmed property key changes; "
                           "keep the subject, every predicate and all other arguments."}
    outcome.refusal = bounded_refusal(refused.code, refused.message, detail, tool=name)


#: At most this many keys are offered in place of a property NG does not keep; more says nothing.
MAX_KEY_OFFERS = 6


def _condition_key_offers(name: str, args: Any, outcome: ToolOutcome) -> None:
    """After NG refuses a condition key and lists the keys its items carry, offer those that hold every word of it."""
    refused = outcome.refusal
    detail = refused.detail if refused is not None and isinstance(refused.detail, dict) else {}
    error = detail.get("property_error")
    if (name != "list_objects" or refused is None or refused.code != "ng_error" or RETRY_WITH in detail
            or detail.get("status") not in (400, 422) or detail.get("path", "").strip("/") != "architecture/items"
            or not isinstance(error, dict) or not isinstance(error.get("available"), list)
            or not isinstance(error.get("property"), str) or not isinstance(args, dict)):
        return
    key = error["property"]
    conditions = args.get("conditions") or []
    indices = [index for index, one in enumerate(conditions) if isinstance(one, dict) and one.get("key") == key
               and one.get("axis", "property") == "property"]
    words = {word for group in key_word_groups(key) for word in group}
    offers = [one for one in error["available"] if isinstance(one, str) and one != key and words
              and words <= {word for group in key_word_groups(one) for word in group}]
    if len(indices) != 1 or not 0 < len(offers) <= MAX_KEY_OFFERS:
        return
    detail = {**detail, "condition_key_offers": {"index": indices[0], "before": key, "keys": offers},
              "next_step": f"NG keeps no '{key}' on these items; the keys it lists that hold its words are "
                           f"{', '.join(offers)}. If one of them is what the question means, send the same call "
                           f"again with that key in place of '{key}', keeping the operator, the value and every other "
                           f"argument; otherwise say that NG keeps no such property."}
    outcome.refusal = bounded_refusal(refused.code, refused.message, detail, tool=name)


def _verified_offer(tried: TriedCall, name: str, key: str) -> bool:
    """The call is the refused one with only the condition key swapped for one of the offered keys."""
    detail = tried.detail if isinstance(tried.detail, dict) else {}
    offer = detail.get("condition_key_offers")
    if name != "list_objects" or tried.condition_repair_used or not isinstance(offer, dict) or key == tried.key:
        return False
    before, fixed = _args_of_key(tried.key), _args_of_key(key)
    return any(_same_condition_repair(before, fixed, {"index": offer.get("index"), "before": offer.get("before"),
                                                      "after": one})
               for one in offer.get("keys") or [] if isinstance(one, str))


def _property_discovery_hint(turn: "_Turn", name: str, args: Any, outcome: ToolOutcome) -> None:
    """Offer one exact inspection after a structured unknown-property refusal, never after denied access."""
    refused = outcome.refusal
    detail = refused.detail if refused is not None and isinstance(refused.detail, dict) else {}
    error, scope = detail.get("property_error"), scope_of_call(args)
    if (name != "list_objects" or refused is None or refused.code != "ng_error" or RETRY_WITH in detail
            or "condition_key_offers" in detail
            or detail.get("status") not in (400, 422) or detail.get("path", "").strip("/") != "architecture/items"
            or not isinstance(error, dict) or not error.get("available") or scope is None
            or not schemas.is_valid(args, schemas.tool_input_ref(name))):
        return
    conditions = args.get("conditions") or []
    indices = [index for index, one in enumerate(conditions) if one.get("key") == error.get("property")
               and one.get("axis", "property") == "property"]
    if (len(indices) != 1 or any(one.property_discovery_used for road, tries in turn.failed.items()
                               if _on_road(road, name, args) for one in tries)):
        return
    discovery = copy.deepcopy(args)
    discovery["conditions"] = [one for index, one in enumerate(conditions) if index != indices[0]]
    if not discovery["conditions"]:
        del discovery["conditions"]
    discovery["count_only"] = False
    if not schemas.is_valid(discovery, schemas.tool_input_ref(name)):
        return
    detail = {**detail, "property_discovery": {"arguments": discovery, "condition_index": indices[0]},
              "next_step": "The unknown property may be a hypothesis, not a recorded key. Run list_objects "
              "once with property_discovery.arguments to inspect this same population, then read_properties on its selection with properties omitted. "
              "This discovery count is not the answer. Choose only a key actually read there; execute the original "
              "operator, value, unit and other conditions with narrow_selection or aggregate_objects on that "
              "selection, then compose over that filtered result. If the user explicitly named the unavailable "
              "key, explain the limitation or ask instead of substituting it."}
    outcome.refusal = bounded_refusal(refused.code, refused.message, detail, tool=name)


def _verified_property_discovery(tried: TriedCall, name: str, key: str) -> bool:
    detail = tried.detail if isinstance(tried.detail, dict) else {}
    hint, before = detail.get("property_discovery"), _args_of_key(tried.key)
    if (name != "list_objects" or tried.property_discovery_used or tried.code != "ng_error"
            or detail.get("status") not in (400, 422) or not isinstance(hint, dict)):
        return False
    index = hint.get("condition_index")
    conditions = before.get("conditions") or []
    if (type(index) is not int or not 0 <= index < len(conditions)
            or conditions[index].get("key") != (detail.get("property_error") or {}).get("property")):
        return False
    expected = {**before, "count_only": False, "conditions": [one for at, one in enumerate(conditions) if at != index]}
    if not expected["conditions"]:
        del expected["conditions"]
    # count_only false is the schema's default: the same call without it is the same inspection
    plain = {one: value for one, value in expected.items() if one != "count_only"}
    return (hint.get("arguments") == expected and key in (call_key(name, expected), call_key(name, plain))
            and schemas.is_valid(expected, schemas.tool_input_ref(name)))


def _consume_property_discovery(turn: "_Turn", name: str, key: str) -> dict[str, Any] | None:
    for road, tries in turn.failed.items():
        if not _on_road(road, name, _args_of_key(key)):
            continue
        for tried in tries:
            if _verified_property_discovery(tried, name, key):
                tried.property_discovery_used = True
                detail, before = tried.detail, _args_of_key(tried.key)
                index = detail["property_discovery"]["condition_index"]
                key_words = [word for group in key_word_groups(before["conditions"][index]["key"]) for word in group]
                spoken = words_of(turn.tctx.sentence)
                explicit = any(spoken[at:at + len(key_words)] == key_words for at in range(len(spoken)))
                return {"turn_seq": turn.turn_seq, "conditions": copy.deepcopy(before["conditions"]),
                        "condition_index": index, "available": detail["property_error"]["available"],
                        "explicit_key": explicit, "arguments": _args_of_key(key)}
    return None


def _mark_property_discovery(turn: "_Turn", proof: dict[str, Any] | None, outcome: ToolOutcome) -> None:
    if proof is None or outcome.answer is None or not outcome.answer.refs_out.selection_ref:
        return
    answer = outcome.answer
    proof = {**proof, "selection_ref": answer.refs_out.selection_ref}
    result = turn.store.get_result(turn.tctx.call, answer.refs_out.result_ref)
    result.summary["property_discovery"] = proof
    answer.summary["property_discovery"] = proof
    turn.store.put_result(turn.tctx.call, result, turn.store.read_result_data(turn.tctx.call, result.ref))
    answer.extras["next_reads"] = [{"tool": "read_properties", "arguments": {
        "subject": {"selection_ref": proof["selection_ref"]}}}]
    answer.notes.append("Property discovery only: this unfiltered population is not the requested count. Read its "
                        "properties, then execute the original predicates with the actual property key on this "
                        "selection before composing the count; otherwise explain the limitation.")


def _property_discoveries(turn: "_Turn") -> list[dict[str, Any]]:
    if not hasattr(turn, "store"):
        return []
    return [result.summary["property_discovery"] for result in turn.store.list_results(turn.tctx.call)
            if isinstance(result.summary.get("property_discovery"), dict)
            and result.summary["property_discovery"].get("turn_seq") == turn.turn_seq]


def _discovered_property_keys(turn: "_Turn", proof: dict[str, Any]) -> set[str]:
    selected = turn.store.get_selection(turn.tctx.call, proof["selection_ref"])
    if not selected.complete:
        return set()
    keys = set()
    for read in turn.store.list_results(turn.tctx.call):
        if (read.tool != "read_properties" or not read.complete
                or read.subject.selection_ref != selected.ref):
            continue
        try:
            data = turn.store.read_result_data(turn.tctx.call, read.ref)
        except Refusal:
            continue
        rows = data.get("rows", []) if isinstance(data, dict) else []
        ids = [row.get("item_id") for row in rows]
        if (len(ids) != len(set(ids)) or set(ids) != set(selected.item_ids)
                or len(ids) != selected.total_count):
            continue
        keys.update(key for row in rows for key in (row.get("properties") or {})
                    if key in read.summary.get("properties", []))
    return keys & set(proof["available"])


def _answers_property_discovery(turn: "_Turn", proof: dict[str, Any], result: Result | None, kind: str) -> bool:
    from ..tools.aggregate import result_answers_task, executed_task
    if result is None or not result.complete or kind not in ("count", "none_passed"):
        return False
    task = executed_task(result)
    if task is None and result.tool == "narrow_selection":
        task = {"operation": "count", "selection_ref": result.recipe.args.get("selection_ref"),
                "conditions": result.recipe.args.get("conditions") or []}
    if not task or task.get("selection_ref") != proof["selection_ref"] or task.get("operation") != "count":
        return False
    original, conditions, index = proof["conditions"], task.get("conditions") or [], proof["condition_index"]
    if len(conditions) != len(original):
        return False
    replacement = conditions[index].get("key")
    if ((proof["explicit_key"] and replacement != original[index]["key"])
            or replacement not in _discovered_property_keys(turn, proof)):
        return False
    expected = copy.deepcopy(original)
    expected[index]["key"] = replacement
    if call_key("", expected) != call_key("", conditions):
        return False
    return result_answers_task(turn.tctx, turn.store, result, task, kind=kind)


def _reads_discovery_population(turn: "_Turn", proof: dict[str, Any], result: Result | None) -> bool:
    if result is None:
        return False
    if (result.summary.get("property_discovery") or {}).get("selection_ref") == proof["selection_ref"]:
        return True
    pending = [ref for ref in refs_in(result.recipe.args) if is_ref(ref, "s")]
    if result.subject.selection_ref:
        pending.append(result.subject.selection_ref)
    seen = set()
    while pending and len(seen) < 16:
        ref = pending.pop()
        if ref == proof["selection_ref"]:
            return True
        if ref in seen:
            continue
        seen.add(ref)
        try:
            selected = turn.store.get_selection(turn.tctx.call, ref)
        except Refusal:
            continue
        pending.extend(selected.origin.derived_from)
        pending.extend(one for one in refs_in(selected.recipe.args) if is_ref(one, "s"))
    selected = turn.store.get_selection(turn.tctx.call, proof["selection_ref"])
    try:
        data = turn.store.read_result_data(turn.tctx.call, result.ref)
        rows = data.get("rows", []) if isinstance(data, dict) else data if isinstance(data, list) else []
        ids = {one.get("item_id") for one in rows if isinstance(one, dict) and one.get("item_id")}
        if ids:
            return bool(ids & set(selected.item_ids))
    except Refusal:
        pass
    from ..tools.aggregate import _same_scope
    scope = result.subject.scope or scope_of_call(result.recipe.args)
    return bool(scope and _same_scope(turn.tctx, scope, proof["arguments"]["scope"]))


def _the_call_put_right(name: str, args: dict[str, Any], fixed: dict[str, Any], previous: dict[str, Any]) -> bool:
    """The call sent is the refused call of the held task exactly as its refusal put it right (a value written as NG
    writes it): only the conditions differ from the held task, and they are the refusal's own."""
    from ..tools.aggregate import AggregateTask

    def bare(call: dict[str, Any]) -> dict[str, Any]:
        return {key: value for key, value in call.items() if key != "asked"}

    return (call_key(name, bare(args)) == call_key(name, bare(fixed))
            and AggregateTask.of({**fixed, "conditions": previous["conditions"]}).to_json() == previous)


def _property_discovery_unmet(turn: "_Turn", drafts: list[dict[str, Any]]) -> dict[str, Any] | None:
    """The discovery a count drafted over its unfiltered population leaves unanswered, else None."""
    for proof in _property_discoveries(turn):
        answered = False
        for draft in drafts:
            if draft.get("kind") in ("unavailable", "question"):
                continue
            result = _held_result(turn.store, turn.tctx, (draft.get("result_refs") or [None])[0])
            if not _reads_discovery_population(turn, proof, result):
                continue
            if not (_answers_property_discovery(turn, proof, result, draft.get("kind"))
                    or _narrowed_by_the_predicate(turn, proof, result, draft.get("kind"))):
                return proof
            answered = True
        if not answered and not any(one.get("kind") in ("unavailable", "question") for one in drafts):
            return proof
    return None


def _narrowed_by_the_predicate(turn: "_Turn", proof: dict[str, Any], result: Result | None, kind: Any) -> bool:
    """A count over a complete narrowing of the discovery population by its original conditions, the refused one keyed
    by a property the members carry (the narrowing judged values of it) and with its own op, value and unit: the
    filtered answer, its condition said in the count's words. Any other change of the predicate is no such answer."""
    if result is None or result.tool != "narrow_selection" or kind not in ("count", "none_passed"):
        return False
    if not result.complete:
        return False
    args = result.recipe.args if isinstance(result.recipe.args, dict) else {}
    original, index = proof["conditions"], proof["condition_index"]
    conditions = args.get("conditions") or []
    if args.get("selection_ref") != proof["selection_ref"] or len(conditions) != len(original):
        return False
    if any(call_key("", [one]) != call_key("", [other])
           for at, (one, other) in enumerate(zip(original, conditions)) if at != index):
        return False
    sent, put = original[index], conditions[index]
    if not isinstance(put, dict) or (proof["explicit_key"] and put.get("key") != sent.get("key")):
        return False
    expected = {**sent, "key": put.get("key")}
    if call_key("", [expected]) != call_key("", [put]):
        return False  # only the key is put in place of the refused one
    judged = result.summary.get("judged") if isinstance(result.summary.get("judged"), dict) else {}
    if int(judged.get("passed") or 0) + int(judged.get("not_passed") or 0) <= 0:
        return False
    if not result.summary.get(CONDITION_READ):
        from ..tools.sets import _narrow_words  # the set tools load after the loop

        try:
            data = turn.store.read_result_data(turn.tctx.call, result.ref)
        except Refusal:
            return False  # the count could not say the condition it rests on
        result.summary[CONDITION_READ] = " ".join(_narrow_words({"conditions": conditions}, {}, {}).split())
        turn.store.put_result(turn.tctx.call, result, data)
    return True


def _discovery_next_call(turn: "_Turn", proof: dict[str, Any]) -> dict[str, Any]:
    """The call that executes the refused predicate on the discovery population: a narrowing by the one property read
    from it whose key shares a word with the refused key, else the read of its properties."""
    original, index = proof["conditions"], proof["condition_index"]
    wanted = set(words_of(str(original[index].get("key"))))
    near = sorted(key for key in _discovered_property_keys(turn, proof) if wanted & set(words_of(key)))
    if len(near) == 1 and not proof["explicit_key"]:
        conditions = copy.deepcopy(original)
        conditions[index]["key"] = near[0]
        return {"tool": "narrow_selection", "arguments": {"selection_ref": proof["selection_ref"],
                                                          "conditions": conditions}}
    return {"tool": "read_properties", "arguments": {"subject": {"selection_ref": proof["selection_ref"]}}}


def _same_condition_repair(before: dict[str, Any], fixed: dict[str, Any], proof: Any) -> bool:
    if not isinstance(proof, dict) or type(proof.get("index")) is not int:
        return False
    index = proof["index"]
    conditions = before.get("conditions")
    if (not isinstance(conditions, list) or not 0 <= index < len(conditions)
            or not isinstance(conditions[index], dict) or conditions[index].get("key") != proof.get("before")
            or not isinstance(proof.get("after"), str) or not proof["after"] or proof["before"] == proof["after"]):
        return False
    expected = copy.deepcopy(before)
    expected["conditions"][index]["key"] = proof["after"]
    return expected == fixed


def _verified_repair(tried: TriedCall, name: str, key: str) -> bool:
    detail = tried.detail if isinstance(tried.detail, dict) else {}
    fixed = detail.get(RETRY_WITH)
    if not isinstance(fixed, dict) or key == tried.key or call_key(name, fixed) != key:
        return False
    before = _args_of_key(tried.key)
    if "condition_key_repair" in detail:
        return (not tried.condition_repair_used
                and _same_condition_repair(before, fixed, detail["condition_key_repair"])
                and schemas.is_valid(fixed, schemas.tool_input_ref(name)))
    protected = (*SUBJECT_ARGS, "period", "compare_period", "filter", "filters", "where", "conditions", "condition",
                 "op", "values", "unit", "measure_ref", "resource", "set_aggregate", "ordering", "limit")
    return (all(before.get(one) == fixed.get(one) for one in protected)
            and schemas.is_valid(fixed, schemas.tool_input_ref(name)))


def _consume_condition_repair(turn: "_Turn", name: str, key: str) -> None:
    """Consume the one proved retry only when it is about to execute, not when validation inspects it."""
    for road, tries in turn.failed.items():
        if not _on_road(road, name, _args_of_key(key)):
            continue
        for tried in tries:
            if (isinstance(tried.detail, dict) and "condition_key_repair" in tried.detail
                    and _verified_repair(tried, name, key)) or _verified_offer(tried, name, key):
                tried.condition_repair_used = True


def _still_counts(turn: "_Turn", tried: TriedCall) -> bool:
    """False for a refusal of a ref the turn did not hold, once it holds one of them: it was another call."""
    return not (tried.not_held and any(_holds(turn.store, turn.tctx, ref) for ref in tried.not_held))


class Before(NamedTuple):
    """Why a call is not run: the earlier try it repeats, the closed road (if that's why), and whether it's a repeat."""

    tried: TriedCall
    road: Road | None = None
    repeat: bool = True
    immediate: bool = False


def _tried_before(turn: "_Turn", name: str, args: Any, key: str) -> Before | None:
    """Why running this call again would bring nothing new, or None: its road failed twice, it's the exact call
    already refused (barring a transient stumble), or it's the exact call that answered nothing."""
    for proof in _property_discoveries(turn):
        if name == "list_objects" and key == call_key(name, proof["arguments"]):
            return Before(TriedCall(code="malformed_request", message="Property discovery already ran in this turn; "
                                    "read its properties and execute the filter before answering.", key=key))
    roads = [(road, [one for one in tries if _still_counts(turn, one)]) for road, tries in turn.failed.items()
             if _on_road(road, name, args)]
    for road, counted in roads:
        for tried in counted:
            detail = tried.detail if isinstance(tried.detail, dict) else {}
            invalid = detail.get("status") in (400, 422)
            if tried.code != "no_access" and not invalid:
                continue
            # A schema-valid correction must also preserve the original subject, filters and interval.
            if invalid and tried.code != "no_access" and (_verified_repair(tried, name, key)
                    or _verified_property_discovery(tried, name, key) or _verified_offer(tried, name, key)):
                continue
            return Before(tried, road, repeat=tried.key == key, immediate=True)
        if len(counted) >= TRIES_PER_ROAD:
            return Before(counted[-1], road, repeat=any(one.key == key for one in counted))
    for _road, counted in roads:
        same = next((one for one in counted if one.key == key and one.code not in TRANSIENT_CODES), None)
        if same is not None:
            return Before(same)
    empty = turn.tried.get(key)
    return Before(empty) if empty is not None else None


def _remember_try(turn: "_Turn", name: str, args: Any, key: str, outcome: ToolOutcome) -> None:
    """Remember a refused or empty call; NG failing the same read twice steers the rest of the turn to compose_answer."""
    if outcome.refusal is not None:
        _condition_repair_hint(turn, name, args, outcome)
        _condition_key_offers(name, args, outcome)
        _property_discovery_hint(turn, name, args, outcome)
        code = outcome.refusal.code
        not_held = frozenset(ref for ref in outcome.refs_in if not _holds(turn.store, turn.tctx, ref)) \
            if code in NOT_HELD_CODES else frozenset()
        road = road_of(name, args, code, outcome.refusal.detail)
        tries = turn.failed.setdefault(road, [])
        tries.append(TriedCall(code=code, message=outcome.refusal.message, detail=outcome.refusal.detail,
                               not_held=not_held, key=key))
        if road.kind == NG_FAILED and sum(1 for one in tries if _still_counts(turn, one)) >= TRIES_PER_ROAD:
            turn.steer_to_compose = True
        return
    answer = outcome.answer
    if answer is not None and answer.empty is not None:
        result = next((ref for ref in outcome.refs_out() if ref.startswith("r_")), None)
        turn.tried[key] = TriedCall(code=None, message=answer.empty.statement, result_ref=result, key=key)


#: What the model is told when it makes a call it already made in this turn and that brought no answer.
ALREADY_TRIED = "Already tried in this turn with exactly these arguments; the same call gets the same answer"
#: What the model is told when a road failed twice in this turn and it takes it a third time.
CLOSED_ROAD = ("This failed twice in this turn for this subject, so this road is closed in this turn: compose with "
               "what was read, or find another way (capabilities, search)")


def ng_closed(door: str | None) -> str:
    """What the model is told when NG did not answer the same read twice: the answer is due now."""
    where = f"on {door} " if door else ""
    return (f"NG did not answer twice {where}for this subject; compose now with what was read - the failure will be "
            "said in the answer")


def refusal_message(tool: str, code: str, message: str, detail: Any = None) -> str:
    """A refusal the loop answers the model itself, in the shape a tool's refusal travels."""
    body = bounded_refusal(code, message, detail, tool=tool)
    name = tool if _valid_tool_name(tool) else "unknown_tool"
    return json.dumps(ToolError(tool=name, error=body).to_json(), ensure_ascii=False)


def run_loop(*, adapter: ChatAdapter, profile_id: str, messages: list[dict[str, Any]], tools: list[dict[str, Any]],
             registry: Registry, tctx: ToolCtx, store: RefStore, ng: NgClient | None, limits: LoopLimits,
             checkpoint: Callable[[], None], remaining_s: Callable[[], float], clock: Clock, turn_seq: int,
             thread_id: str | None, model_note: str | None = None, first_step: int = 1,
             window: TurnWindow | None = None, binding: TurnBinding | None = None,
             first_call_no: int = 1, waiting_note: str | None = None, ask_language: bool = True,
             task_asked: list[Any] | None = None,
             task_plans: dict[int, dict[str, Any]] | None = None,
             task_constraints: dict[int, dict[str, Any]] | None = None,
             unnamed_refused: dict[str, Any] | None = None,
             aggregate_attempted: bool = False, planner: AggregatePlanner | None = None,
             allow_listing_recovery: bool = False, declaration: Declaration | None = None,
             put_right_itself: bool = False) -> LoopResult:
    """Run the model and the tools until compose_answer, a limit, or a failure; `window`/`binding` are read from the
    store when not given. `first_call_no` lets a second round (fixing drafts) keep model-call numbers unique;
    `ask_language` False takes a compose_answer without a language as it is (a round that already had its chance).
    With a `declaration` (the question card is on), the turn's first request names declare_question, and that call
    is given on top of the profile's calls: after it the loop goes on as without one. With `put_right_itself` (a
    local model) the loop sends a refused call put right itself when only NG's names or the period changed."""
    tool_ng = TimedNg(ng, remaining_s, reserve_s=limits.answer_reserve_s) if ng is not None else None
    if window is None:
        window = TurnWindow(tctx.sentence, standing=standing_period(store.list_results(tctx.call)))
    said = None
    if binding is None:
        binding = TurnBinding.of_store(tctx.sentence, store, tctx, turn_seq)
        said = binding.said()
    turn = _Turn(tctx=tctx, store=store, ng=tool_ng, clock=clock, turn_seq=turn_seq, first_step=first_step,
                 window=window, binding=binding, ask_language=ask_language)
    turn.put_right_itself = put_right_itself
    turn.declaration = declaration
    turn.unnamed_refused = dict(unnamed_refused or {})
    # the card is asked for by name once, on the turn's very first request, before anything is read
    card_first = declaration is not None and declaration.card is None and first_call_no == 1
    out = turn.result
    out.binding = binding
    out.unnamed_refused = turn.unnamed_refused
    out.task_asked = copy.deepcopy(task_asked)
    out.task_plans = copy.deepcopy(task_plans or {})
    out.task_constraints = copy.deepcopy(task_constraints if task_constraints is not None else task_plans or {})
    out.aggregate_attempted = aggregate_attempted
    if said:
        turn.step("check", said)
    offered = {one["name"] for one in tools}
    parameters = {one["name"]: one.get("parameters") for one in tools}
    turn.words_taken = frozenset(name for name, schema in parameters.items()
                                 if isinstance(schema, dict) and _takes_words((schema.get("properties") or {}).get("period")))
    first_call_no = max(1, int(first_call_no))
    # the calls of this run are numbered on from the first one; the limit counts only them
    allowed = first_call_no - 1 + limits.max_model_calls
    one_more_given = False
    call_no = first_call_no - 1
    while call_no < allowed:
        call_no += 1
        turn.told_to_fix = False
        checkpoint()
        left = remaining_s() - COMPOSE_RESERVE_S
        if left < MIN_SECONDS_FOR_A_CALL:
            out.end, out.end_code = "timeout", "timeout"
            out.end_reason = "the turn ran out of time before a verified answer"
            return out
        out_of_tool_time = remaining_s() - limits.answer_reserve_s < MIN_NG_CALL_S
        last = call_no == allowed or out.tool_calls >= limits.max_tool_calls or out_of_tool_time
        if waiting_note:
            turn.progress.step("reading", waiting_note)
        elif call_no > 1:
            turn.progress.step("reading", NEXT_STEP_NOTE)
        choice: Any = {"name": COMPOSE_TOOL} if last or turn.steer_to_compose or turn.stuck else "required"
        card_asked = card_first and call_no == first_call_no and choice == "required"
        request = {
            "profile_id": profile_id, "messages": messages, "tools": tools,
            "tool_choice": {"name": DECLARE_TOOL} if card_asked else choice,
            "max_output_tokens": limits.max_output_tokens, "stream": False,
            "metadata": {"thread_id": thread_id, "turn_seq": turn_seq, "call_no": call_no},
        }
        planning = planner if call_no == first_call_no and not last and not card_asked else None
        if planning is not None:
            request = planning.request(request)
        started = time.monotonic()
        try:
            response = adapter.complete(request, timeout_s=min(limits.request_timeout_s, left))
        except AdapterError as exc:
            turn.step("model", f"model call {call_no} failed: {exc.message}", ok=False,
                      ms=int((time.monotonic() - started) * 1000))
            out.end, out.end_code, out.end_reason = "model_error", exc.code, exc.message
            return out
        checkpoint()
        out.model_calls += 1
        reported = str(response.get("model") or "")
        _add_usage(out.usage, response.get("usage") or {})
        calls = list(response.get("tool_calls") or [])
        said = (", ".join(str(one.get("name")) for one in calls)
                or f"no tool call (finish {response.get('finish_reason')})")
        note = f" [{model_note}]" if model_note and call_no == first_call_no else ""
        if card_asked:
            note += f" [{ASKED_FIRST}]"
            if any(one.get("name") == DECLARE_TOOL for one in calls):
                allowed += 1  # the card reads nothing: the calls that read stay as many as without it
        if out_of_tool_time:
            note += " [too little time left for another tool: compose_answer asked by name]"
        elif turn.steer_to_compose and not last:
            note += " [NG failed the same read twice: compose_answer asked by name]"
        elif turn.stuck and not last:
            note += " [two rounds of calls not run again: compose_answer asked by name]"
        turn.step("model", f"model call {call_no}: {reported or 'model'} -> {said}{note}",
                  ms=int(response.get("latency_ms") or 0), ok=bool(calls))
        store.record_model_call(tctx.call, ModelCall(
            turn_seq=turn_seq, call_no=call_no, profile_id=profile_id, model_reported=reported or "unknown",
            usage=_call_usage(response.get("usage") or {}, reported), finish_reason=str(response.get("finish_reason")),
            latency_ms=max(0, int(response.get("latency_ms") or 0)), request_sha256=sha256_of(request),
            at=clock(), connection=_connections(response.get("connection"))))
        if planning is not None:
            calls, disposition = planning.compile(response, max_tasks=limits.max_tool_calls - out.tool_calls)
            turn.step("check", f"Aggregation route: {disposition}; " + (
                "code bound the complete plan before execution." if calls else
                "the original question and context continue through the standard tools."))
            if not calls:
                continue
            # These are program-compiled calls, not signed provider reasoning or user-visible model prose.
            response = {**response, "content": None, "provider_extra": None}
        if not calls:
            out.end = "no_compose"
            return out
        messages.append(chat_message("assistant", response.get("content"),
                                     provider_extra=response.get("provider_extra"),
                                     tool_calls=[{"id": one["id"], "name": one["name"],
                                                  "arguments": one.get("arguments") or {}} for one in calls]))
        turn.not_run = 0
        aggregate_drafts = []
        round_calls = []
        # a refusal must never cost the answer: the model is asked again only when one more call fits
        turn.room_for_another_call = ((call_no < allowed or not one_more_given)
                                      and remaining_s() - COMPOSE_RESERVE_S >= limits.answer_reserve_s)
        turn.room_for_a_read_again = (turn.room_for_another_call and call_no + 1 < allowed
                                      and out.tool_calls + 2 <= limits.max_tool_calls
                                      and remaining_s() - COMPOSE_RESERVE_S >= 2 * limits.answer_reserve_s)
        for call in calls:
            checkpoint()
            call = _as_objects(turn, call, parameters)
            round_calls.append(call)
            before_results = set(out.refs_made)
            ended = _one_call(turn, call, registry=registry, offered=offered, messages=messages, limits=limits)
            if ended:
                return out
            if call.get("name") == "aggregate_objects":
                for ref in set(out.refs_made) - before_results:
                    if not ref.startswith("r_"):
                        continue
                    result = store.get_result(tctx.call, ref)
                    from ..tools.aggregate import executed_task
                    task = executed_task(result)
                    if not task or task not in out.task_plans.values():
                        continue
                    if task["operation"] == "count":
                        aggregate_drafts.append({"kind": "count", "result_refs": [ref]})
                    elif result.summary.get("set", {}).get("value") is not None:
                        aggregate_drafts.append({"kind": "value", "result_refs": [ref]})
        if _aggregate_round(turn, round_calls, aggregate_drafts):
            return out
        # Complete the provider's tool batch before adding a program-issued call. It uses the same
        # registry, subject/ACL checks and budgets as a model-issued call, and can happen only once.
        if turn.pending_listing is not None:
            pending_key = _read_key("list_objects", turn.pending_listing)
            if any(result.tool == "list_objects" and not result.summary.get("count_only")
                   and _read_key(result.recipe.tool, result.recipe.args) == pending_key
                   for ref in out.refs_made if ref.startswith("r_")
                   for result in [store.get_result(tctx.call, ref)]):
                turn.pending_listing = None
                turn.listing_recovery_attempted = True
        if (allow_listing_recovery and first_call_no == 1 and call_no < allowed
                and not out.aggregate_attempted and not out.task_asked and not out.task_plans
                and turn.pending_listing is not None and not turn.listing_recovery_attempted
                and "list_objects" in offered and out.tool_calls < limits.max_tool_calls
                and remaining_s() - limits.answer_reserve_s >= MIN_NG_CALL_S):
            checkpoint()
            turn.listing_recovery_attempted = True
            recovery = {"id": f"count_listing_{turn_seq}", "name": "list_objects",
                        "arguments": turn.pending_listing}
            turn.pending_listing = None
            turn.step("check", "The listing follows one verified count; code repeats its stored recipe as rows.")
            messages.append(chat_message("assistant", None, tool_calls=[recovery]))
            _one_call(turn, recovery, registry=registry, offered=offered, messages=messages, limits=limits)
        turn.rounds_not_run = turn.rounds_not_run + 1 if turn.not_run == len(calls) else 0
        if turn.told_to_fix and call_no == allowed and not one_more_given:
            # the model was just told what to fix: it gets that one chance even past the profile's last call
            allowed += 1
            one_more_given = True
    out.end = "no_compose"
    return out


class CodeCalls:
    """Calls code makes itself once the model's rounds are over (agent.code_read): each goes through _one_call, so
    the turn's binding, window and the registry check it as they check a call of the model, and the trace and the
    store keep it as any read; nothing is sent to the model. `result` is folded into the turn like a loop round."""

    def __init__(self, *, registry: Registry, tools: list[dict[str, Any]], tctx: ToolCtx, store: RefStore,
                 ng: NgClient | None, clock: Clock, turn_seq: int, first_step: int, window: TurnWindow,
                 binding: TurnBinding, remaining_s: Callable[[], float], max_calls: int, end: str | None,
                 task_constraints: dict[int, dict[str, Any]], task_plans: dict[int, dict[str, Any]],
                 aggregate_attempted: bool) -> None:
        tool_ng = TimedNg(ng, remaining_s, reserve_s=COMPOSE_RESERVE_S) if ng is not None else None
        self.turn = _Turn(tctx=tctx, store=store, ng=tool_ng, clock=clock, turn_seq=turn_seq, first_step=first_step,
                          window=window, binding=binding, ask_language=False)
        out = self.turn.result
        out.end, out.binding, out.aggregate_attempted = end or "composed", binding, aggregate_attempted
        # the round folds into the turn as a loop round does: what the model's rounds held stays held
        out.task_constraints = copy.deepcopy(task_constraints)
        out.task_plans = copy.deepcopy(task_plans)
        self.registry = registry
        self.offered = {one["name"] for one in tools}
        self.limits = LoopLimits(max_model_calls=0, max_tool_calls=max_calls)
        self.messages: list[dict[str, Any]] = []

    @property
    def result(self) -> LoopResult:
        return self.turn.result

    def note(self, summary: str) -> None:
        self.turn.step("check", summary)

    def call(self, name: str, args: dict[str, Any]) -> dict[str, Any] | None:
        """Runs one call; its answer as a model would read it, or None when it was refused."""
        out = self.turn.result
        refused = len(out.refusals)
        call = {"id": f"code_{self.turn.turn_seq}_{out.tool_calls + 1}", "name": name, "arguments": args}
        _one_call(self.turn, call, registry=self.registry, offered=self.offered, messages=self.messages,
                  limits=self.limits)
        if len(out.refusals) > refused or not self.messages:
            return None
        answer = json.loads(self.messages[-1].get("content") or "null")
        return answer if isinstance(answer, dict) and "error" not in answer else None


def _restated(args: dict[str, Any]) -> dict[str, Any]:
    """The call with each declared about cut to its o_/s_ refs, as compose_answer reads it; all else goes on as sent."""
    asked = args.get("asked")
    if not isinstance(asked, list):
        return args
    return {**args, "asked": [{**one, "about": about_refs(one)} if isinstance(one, dict) else one for one in asked]}


#: The fields of one declared part, in the order a refusal names the ones a call does not carry.
DECLARED_FIELDS = ("form", "quantity", "evidence", "in_state", "about")


def _mismatch_told(declared: list[dict[str, Any]], args: dict[str, Any], *, labels: Any,
                   scope: dict[str, Any]) -> tuple[str, list[str]]:
    """Each field of the closest declared part that admission refuses on its own, beside what the call carries."""
    from ..tools.aggregate import group_of, matches_ask, subject_refs

    def fits(part: dict[str, Any]) -> bool:
        return matches_ask(part, args, kind_labels=labels, count_scope=scope)

    said = "This aggregate does not match the request declared before reading"
    plain = {"about": [], "quantity": args.get("quantity")}
    form = next((one for one in FORMS if fits({**plain, "form": one})), None)
    if form is None or not declared:
        return f"{said}.", []
    carried = {**plain, "form": form}
    part, fields = min(((one, [field for field in DECLARED_FIELDS if not fits({**carried, field: one.get(field)})])
                        for one in declared), key=lambda judged: len(judged[1]))
    if not fields:
        return f"{said}.", []
    operation = str(args.get("operation"))
    group = group_of(args)
    counted = (f"kind {json.dumps(scope['kind'])}" if scope.get("kind") else "the objects of its selection") + (
        f" by {json.dumps(group['key'])}" if group else "")
    states = [cond.get("value") for cond in args.get("conditions") or [] if cond.get("op") == "eq"]
    own = sorted(subject_refs(args))
    carries = {
        "form": f"this {operation} answers form {json.dumps(form)}",
        "quantity": (f"this sum is of {json.dumps(args.get('quantity'), ensure_ascii=False)}"
                     if operation == "sum" else f"this count is of {counted}"),
        "evidence": "this call reads " + " or ".join(one for one in EVIDENCE_TYPES
                                                     if fits({**carried, "evidence": one})),
        "in_state": (f"its eq conditions keep {json.dumps(states, ensure_ascii=False)}" if states
                     else "it has no eq condition"),
        "about": (f"this call is about {', '.join(own)}" if own
                  else "this call names no held object or set, so its about is []"),
    }
    clauses = [f"{field} {json.dumps(part.get(field), ensure_ascii=False)} is declared, and {carries[field]}"
               for field in fields]
    tail = (" Use the actual object kind and complete literal property predicate in the declaration; do not "
            "substitute a different property or omit its conditions." if "quantity" in fields else "")
    return f"{said}: {'; '.join(clauses)}.{tail}", fields


def _aggregate_round(turn: _Turn, calls: list[dict[str, Any]], drafts: list[dict[str, Any]]) -> bool:
    """Finish only a wholly successful batch covering every part declared before execution."""
    out = turn.result
    if (not calls or out.refusals or len(drafts) != len(calls)
            or any(call.get("name") != "aggregate_objects" for call in calls) or not out.task_asked):
        return False
    from ..tools.aggregate import count_scope_of, known_kind_labels, matching_asks, pin_asked_selection
    asks = list(out.task_asked)
    languages = set()
    for call in calls:
        args = pin_asked_selection(turn.tctx, turn.store, _restated(call["arguments"]), asked=out.task_asked)
        if args.get("asked") != out.task_asked:
            return False
        scope = count_scope_of(turn.tctx.call, turn.store, args)
        matched = matching_asks(asks, args, count_scope=scope,
                                kind_labels=known_kind_labels(turn.tctx, args, count_scope=scope))
        if len(matched) != 1:
            return False
        asks.pop(matched[0])
        languages.add(language_code(args.get("language")))
    if asks or len(languages) != 1 or None in languages or _property_discovery_unmet(turn, drafts):
        return False
    out.end, out.drafts, out.asked = "composed", drafts, copy.deepcopy(out.task_asked)
    out.language = next(iter(languages))
    out.programmatic = True
    turn.step("check", "All declared aggregate tasks were executed; code supplies the answer drafts.")
    return True


def _read_as_said(tool: str, one: ReadAsObject) -> str:
    """The trace line for one string read as the object it holds: both forms, as JSON."""
    return (f"{tool}: {one.path} was sent as the string {json.dumps(one.sent, ensure_ascii=False)} and was read as "
            f"the object {json.dumps(one.read, ensure_ascii=False)}")


def _as_objects(turn: _Turn, call: dict[str, Any], parameters: dict[str, Any]) -> dict[str, Any]:
    """The call with every string holding a JSON object read as that object where the tool's schema expects one;
    the model's own message keeps the call as sent."""
    name = str(call.get("name") or "")
    schema = parameters.get(name)
    args = call.get("arguments")
    if not isinstance(schema, dict) or not isinstance(args, dict) or not call.get("arguments_valid", True):
        return call
    read_args, read = objects_from_json_text(args, schema)
    if not read:
        return call
    for one in read:
        turn.step("check", _read_as_said(name, one))
    return {**call, "arguments": read_args}


def _only_open_quantities_restated(old: Any, new: Any, constraints: dict[int, dict[str, Any]],
                                   known: Callable[[int, str | None], bool]) -> bool:
    """A declaration may change only the quantity of a part whose sum the tool could not bind, to an offered
    property or, without offers, to a property NG holds for the grain."""
    if not isinstance(old, list) or not isinstance(new, list) or len(old) != len(new):
        return False
    for index, (before, after) in enumerate(zip(old, new)):
        if before == after:
            continue
        held = constraints.get(index) or {}
        if not isinstance(before, dict) or not isinstance(after, dict) or not held.get("quantity_open"):
            return False
        if {k: v for k, v in before.items() if k != "quantity"} != {k: v for k, v in after.items() if k != "quantity"}:
            return False
        offers = held.get("quantity_offers") or []
        if (after.get("quantity") not in offers) if offers else not known(index, after.get("quantity")):
            return False
    return True


def _one_call(turn: _Turn, call: dict[str, Any], *, registry: Registry, offered: set[str],
              messages: list[dict[str, Any]], limits: LoopLimits) -> bool:
    """Run one tool call and answer it to the model; True when the turn ended here."""
    out = turn.result
    name = str(call.get("name") or "")
    args = call.get("arguments") if isinstance(call.get("arguments"), dict) else {}
    valid = bool(call.get("arguments_valid", True))

    def refuse(code: str, message: str, detail: Any = None, *, count: bool = False, told: str | None = None,
               again: bool = False, ng_calls: Sequence[NgCall] = ()) -> None:
        # refused before any tool ran, so the registry never saw it; `told` is what the model reads when the
        # person's sentence would not fit the call made
        how = "not run again" if again else "refused by the turn"
        turnlog.tool_called(name or "unnamed", args if valid else call.get("arguments"), f"{how} {code}: {message}")
        step = turn.step("tool", f"{name or 'unnamed'} {'not run again' if again else 'refused'} ({code}): "
                                 f"{message}", tool=name, refs_in_=refs_in(args), ok=False, code=code)
        turn.record_tool(step, name, args, ok=False, code=code, ng_calls=ng_calls)
        out.refusals.append(ToolRefusal(name, code, message, tuple(refs_in(args)), detail, step))
        messages.append(chat_message("tool", refusal_message(name, code, told or message, detail),
                                     tool_call_id=call.get("id")))

    if not valid:
        turn.strikes += 1
        if turn.strikes > MAX_INVALID_ARGUMENTS:
            refuse("malformed_request", "The arguments were not a JSON object again; the turn ends.")
            out.end, out.end_code = "invalid", "malformed_request"
            out.end_reason = "the model sent tool arguments that were not valid twice"
            return True
        refuse("malformed_request", f"The arguments of {name} were not a JSON object; send them again as one.")
        turn.told_to_fix = True
        return False

    if name == COMPOSE_TOOL:
        return _compose(turn, args, refuse)
    if name == DECLARE_TOOL and turn.declaration is not None:
        return _declare(turn, turn.declaration, call, args, messages)

    if name not in offered:
        refuse("unknown_tool", f"{name!r} is not a tool of this turn.", {"tools": sorted(offered)})
        return False
    # what the read carries is the turn's to know, never part of the call
    carries = args.get(CARRIED) is True
    args = {key: value for key, value in args.items() if key != CARRIED}
    try:
        turn.binding.check(name, args, store=turn.store, tctx=turn.tctx, made_now=set(out.refs_made),
                           carries=carries)
    except Refusal as exc:
        refuse(exc.code, exc.message, exc.detail)
        turn.recover_listing()
        return False
    carried = turn.binding.carried_in(args)
    aggregate_plan = None
    if name == "aggregate_objects":
        from ..tools.aggregate import (AggregateTask, count_scope_of, known_kind_labels, matches_ask,
                                       matching_asks, pin_asked_selection, restates_open_quantity, known_property)
        spec = registry.get(name)
        if spec is not None and schemas.is_valid(args, spec.input_ref):
            restated = _restated(args)
            words = [word for sent, kept in zip(args.get("asked") or [], restated.get("asked") or [])
                     for word in sent.get("about") or [] if word not in kept["about"]]
            if words:
                turn.step("check", f"aggregate_objects: {json.dumps(words, ensure_ascii=False)} in asked.about "
                                   "names no held object or set and is left out")
            args = restated
            try:
                args = pin_asked_selection(turn.tctx, turn.store, args, asked=out.task_asked)
            except Refusal as exc:
                refuse(exc.code, exc.message, exc.detail)
                return False
        if spec is not None and ((out.task_asked is None and not args.get("asked"))
                                 or not schemas.is_valid(args, spec.input_ref)):
            core = {key: value for key, value in args.items() if key != "asked"}
            if (schemas.is_valid(core, spec.input_ref) and -1 not in out.task_constraints
                    and (core.get("conditions") or (core.get("operation") == "sum" and "asked" in args))):
                # Missing or structurally invalid declarations must not erase their original filters.
                # A valid declaration that fails semantic admission has not declared this task.
                out.task_constraints[-1] = AggregateTask.of(core).to_json()
                out.aggregate_attempted = True
            elif schemas.is_valid(core, spec.input_ref) and core.get("operation") == "sum":
                turn.sum_undeclared = True
        if spec is not None and schemas.is_valid(args, spec.input_ref):
            if out.task_asked is None and not args.get("asked"):
                refuse("malformed_request", "A chat aggregate requires asked restating the whole request.")
                return False
            restated = None
            if out.task_asked is not None and args.get("asked") is not None and out.task_asked != args["asked"]:
                known = lambda index, quantity: known_property(turn.store, turn.tctx.call,  # noqa: E731
                                                                out.task_constraints.get(index) or {}, quantity)
                if not _only_open_quantities_restated(out.task_asked, args["asked"], out.task_constraints, known):
                    refuse("malformed_request", "Keep the complete request declared before the aggregate unchanged.")
                    return False
                restated = args["asked"]
            declared = restated if restated is not None else (
                out.task_asked if out.task_asked is not None else args.get("asked"))
            scope = count_scope_of(turn.tctx.call, turn.store, args)
            if turn.ng is not None:
                # NG's kinds of the counted platforms are read now, as the tool reads them next: a declared quantity
                # is judged by their labels from the first question after a restart on
                try:
                    held = ng_metadata(turn.tctx, turn.ng)
                    for platform in [scope["platform"]] if scope.get("platform") else scope.get("platforms") or []:
                        held.kinds_of(platform)
                except (NgError, Refusal):
                    pass
            labels = known_kind_labels(turn.tctx, args, count_scope=scope)
            if declared is not None and not any(matches_ask(one, args, kind_labels=labels, count_scope=scope)
                                                for one in declared):
                said, fields = _mismatch_told(declared, args, labels=labels, scope=scope)
                refuse("malformed_request", said, {"task_admitted": False, "not_carried": fields,
                                                   "count_scope": scope, "task": AggregateTask.of(args).to_json()})
                return False
            if declared is not None:
                slots = matching_asks(declared, args, kind_labels=labels, count_scope=scope)
                if len(slots) != 1:
                    refuse("malformed_request", "Distinguish the aggregate tasks by their selection or state.")
                    return False
                plan = AggregateTask.of(args).to_json()
                slot = slots[0]
                # A tool may repair an unexecuted scope or an invalid filter key from metadata, and the loop may add
                # the family a name stands for. Its proof must name this exact original task and the complete
                # corrected task.
                corrected = False
                held = out.task_constraints.get(slot) or out.task_constraints.get(-1)
                previous = AggregateTask.of(held).to_json() if held else None
                same_task = previous is not None and all(previous[key] == plan[key]
                                                         for key in ("operation", "quantity", "conditions"))
                if slot not in out.task_plans and previous:
                    for refused in reversed(out.refusals):
                        fixed = (refused.detail or {}).get(RETRY_WITH) if isinstance(refused.detail, dict) else None
                        family = isinstance(refused.detail, dict) and refused.detail.get("why") == "family_left_out"
                        if (refused.tool == name and (refused.code == "unknown_scope_value" or family)
                                and isinstance(fixed, dict) and schemas.is_valid(fixed, spec.input_ref)
                                and AggregateTask.of(fixed).to_json() == plan
                                and (same_task or _the_call_put_right(name, args, fixed, previous))):
                            corrected = True
                            break
                if slot not in out.task_plans and previous and previous != plan and not corrected:
                    for refused in reversed(out.refusals):
                        proof = ((refused.detail or {}).get("aggregate_filter")
                                 if isinstance(refused.detail, dict) else None)
                        if (refused.tool == name and refused.code == "unknown_measure"
                                and isinstance(proof, dict) and proof.get("task") == previous
                                and proof.get("corrected") == plan):
                            corrected = True
                            break
                if -1 in out.task_constraints:
                    if AggregateTask.of(out.task_constraints[-1]).to_json() != plan and not corrected:
                        refuse("malformed_request", "Correct the declaration without changing the aggregate task "
                               "or its conditions; otherwise ask for clarification.")
                        return False
                    del out.task_constraints[-1]
                if (not corrected and held and previous is not None and previous != plan
                        and restates_open_quantity(held, previous, plan, known=lambda quantity: known_property(
                            turn.store, turn.tctx.call, held, quantity))):
                    corrected = True
                if slot in out.task_constraints and previous != plan and not corrected:
                    refuse("malformed_request", "Keep the aggregate subject, quantity and conditions unchanged; "
                           "if they cannot be executed, explain the limitation or ask for clarification.")
                    return False
                out.task_constraints[slot] = {**plan, **({"quantity_key": held["quantity_key"]}
                    if previous == plan and held.get("quantity_key") else {})}
                aggregate_plan = (slot, plan)
                out.task_asked = copy.deepcopy(declared)
                out.aggregate_attempted = True
    if out.tool_calls >= limits.max_tool_calls:
        refuse("budget_exceeded", f"This turn has used its {limits.max_tool_calls} tool calls; end it with "
                                  "compose_answer.")
        return False
    key = call_key(name, args)
    insisting = key in turn.put_right_stopped
    before = None if insisting else _tried_before(turn, name, args, key)
    if before is not None:
        _refuse_again(before, refuse, name)
        turn.not_run += 1
        return False
    period_put_right: str | None = None
    as_sent: list[tuple[str, str]] = []
    # the same call sent again is refused again, even once the turn has no room left to read anything else
    again = turn.unnamed_refused.get(key) if "period" in args else None
    try:
        unnamed = again or (_period_not_named(turn, name, args) if "period" in args else None)
    except (Refusal, ValueError, TypeError):
        unnamed = None  # arguments the guard cannot read are the tool's to refuse; the turn goes on
    if unnamed is not None:
        turn.unnamed_refused[key] = unnamed
        refuse(unnamed.code, unnamed.message, unnamed.detail, again=again is not None)
        if again is not None:
            turn.not_run += 1
        return False
    if "period" in args:
        as_sent, sent_token = reading_as_sent()
        try:
            _check_window(turn, name, args)
        except Refusal as exc:
            offered = None  # measured 4 Oct: substituting the offered period gave no gain - kept off
            if offered is not None and _period_key(name, {**args, "period": offered}) in turn.ran_with_period:
                offered = None  # that read already ran in this turn: the refusal says why, nothing is read twice
            if offered is None:
                refuse(exc.code, exc.message, exc.detail)
                return False
            # the window the turn reads, offered as the only one: read with it, and the answer says which it was
            args = {**args, "period": offered}
            key = call_key(name, args)
            period_put_right = exc.message
            turn.step("check", f"{name}: its period was put right to the one this turn reads ({exc.message})")
            try:
                _check_window(turn, name, args)
            except Refusal as again:
                refuse(again.code, again.message, again.detail)
                return False
        finally:
            stop_reading_as_sent(sent_token)
    carried_unit = False
    if args.get(OUTPUT_UNIT) is not None:
        try:
            # the answer writes the unit as the sentence names it
            args = {**args, OUTPUT_UNIT: turn.unit.check(args[OUTPUT_UNIT])}
        except Refusal as exc:
            refuse(exc.code, exc.message, exc.detail)
            return False
        carried_unit = turn.unit.carried
    dropped = None if insisting else (_scope_dropped(turn, name, args, registry)
                                      or _family_left_out(turn, name, args, registry))
    checked = _checks_ng_calls(turn)
    if dropped is not None:
        refuse("malformed_request", *dropped, ng_calls=checked)
        return False

    turn.progress.step("calling_tool", step_note(name, args, turn.store, turn.tctx), tool=name)
    _consume_condition_repair(turn, name, key)
    discovery = _consume_property_discovery(turn, name, key)
    # what the tool itself passes as sent is collected with the turn's own checks of this call, and nothing else
    call_sent, call_token = reading_as_sent()
    try:
        outcome = registry.call(name, replace(turn.tctx, insisted=True) if insisting else turn.tctx, turn.store,
                                turn.ng, args)
        if carried_unit and _unit_family_refused(outcome):
            # a unit carried from an earlier question that this measure is not in is dropped, not refused
            args = {key: value for key, value in args.items() if key != OUTPUT_UNIT}
            outcome = registry.call(name, replace(turn.tctx, insisted=True) if insisting else turn.tctx, turn.store,
                                    turn.ng, args)
    finally:
        stop_reading_as_sent(call_token)
    _note_unit_refused(turn, name, args, outcome)
    passed = as_sent + call_sent
    if outcome.ok and outcome.answer is not None and passed:
        say_read_as_sent(turn.store, turn.tctx, outcome.answer, passed)
        turn.read_as_sent.update(why for why, _said in passed if why in ASKED_AFTER)
    turn.binding.saw(args, outcome, turn.store, turn.tctx)
    if carried and outcome.ok and outcome.answer is not None:
        _say_carried(turn, outcome.answer, carried)
    if period_put_right is not None and outcome.ok and outcome.answer is not None:
        outcome.answer.notes = [*(outcome.answer.notes or []),
                                f"The period you sent was put right before it ran ({period_put_right}); it was sent "
                                "again put right with the period this turn reads, and this is what that read answered."]
    if "period" in args:
        turn.ran_with_period.add(_period_key(name, args))
    _supply_period(turn, name, args, outcome)
    # a local model gets NG's names for a scope and the period the turn names read at once; for a hosted one every
    # put-right stays the model's (measured 4 Oct, 100 dev sentences: the loop sending them gave no gain)
    put_right = (_put_right_by_the_loop(turn, registry, name, args, outcome)
                 if turn.put_right_itself and _names_or_period_only(args, _retry_of(outcome)) else None)
    if put_right is not None:
        refused = outcome.refusal
        turn.step("check", f"{name} refused ({refused.code}); the loop sent the call put right as the refusal gave it")
        _remember_try(turn, name, args, key, outcome)
        args, outcome = put_right
        key = call_key(name, args)
        if "period" in args:
            turn.ran_with_period.add(_period_key(name, args))
    if turn.declaration is not None:
        turn.declaration.locked = True  # read: the question card stays as declared
    turn.put_right_stopped.discard(key)
    if outcome.refusal is not None and not insisting:
        from ..tools.identity import CLASS_SAID_PUT_RIGHT
        if outcome.refusal.code == "unknown_scope_value" and outcome.refusal.message == CLASS_SAID_PUT_RIGHT:
            turn.put_right_stopped.add(key)
    _mark_property_discovery(turn, discovery, outcome)
    if aggregate_plan is not None:
        from ..tools.aggregate import executed_task
        slot, plan = aggregate_plan
        proof = {}
        if outcome.ok:
            ref = outcome.answer.refs_out.result_ref
            result = _held_result(turn.store, turn.tctx, ref) if ref else None
            if result is not None and result.summary.get("task") == plan:
                proof = result.summary
                if executed_task(result) == plan and outcome.answer.summary.get("task") == plan:
                    out.task_plans[slot] = copy.deepcopy(plan)
        elif outcome.refusal is not None and isinstance(outcome.refusal.detail, dict):
            detail = outcome.refusal.detail
            proof = detail.get("aggregate_quantity") or {}
            if (outcome.refusal.code == "unknown_measure" and "key" not in detail
                    and detail.get("quantity") == plan.get("quantity") and slot in out.task_constraints):
                # Words the tool could not bind are not locked; the model may restate them.
                out.task_constraints[slot]["quantity_open"] = True
                out.task_constraints[slot]["quantity_offers"] = list(detail.get("matches") or [])
        if isinstance(proof, dict) and proof.get("task") == plan and isinstance(proof.get("property"), str):
            out.task_constraints[slot]["quantity_key"] = proof["property"]
    outcome.ng_calls[:0] = checked
    _remember_try(turn, name, args, key, outcome)
    if outcome.refusal is not None and scope_of_call(args) is not None:
        detail = outcome.refusal.detail if isinstance(outcome.refusal.detail, dict) else {}
        turn.refused_scopes.append((scope_of_call(args) or {}, scope_of_call(detail.get(RETRY_WITH)) or {}))
    out.tool_calls += 1
    if "period" in args and outcome.refusal_code not in PERIOD_REFUSALS:
        ref = outcome.answer.refs_out.result_ref if outcome.answer is not None else None
        result = _held_result(turn.store, turn.tctx, ref) if ref else None
        successful = outcome.ok and period_has_data(outcome.answer, result)
        note = turn.window.accepted(args["period"], successful=successful)
        # a window or step read past the turn's own as sent never becomes the window the conversation reads
        past_the_window = any(why in WINDOW_AS_SENT for why, _said in as_sent)
        if outcome.ok:
            for ref in outcome.refs_out():
                if ref.startswith("r_"):
                    _note_window(turn.store, turn.tctx.call, ref, note,
                                 period_binding=False if past_the_window
                                 else successful or turn.window.binds(args["period"]))

    _family_note(turn, args, outcome)
    code = outcome.refusal_code
    step = turn.step("tool", _outcome_summary(outcome), tool=name, refs_in_=outcome.refs_in,
                     refs_out=outcome.refs_out(), ms=outcome.ms, ok=outcome.ok, code=code)
    turn.record_tool(step, name, args, ok=outcome.ok, code=code, refs_out=outcome.refs_out(),
                     ng_calls=outcome.ng_calls, answer_bytes=outcome.answer_bytes, ms=outcome.ms)
    if outcome.refusal is not None:
        out.refusals.append(ToolRefusal(name, outcome.refusal.code, outcome.refusal.message,
                                        tuple(outcome.refs_in), outcome.refusal.detail, step))
    elif outcome.answer is not None and isinstance(outcome.answer.summary, dict):
        out.answered.append((name, outcome.answer.summary))
    out.refs_made += [ref for ref in outcome.refs_out() if ref not in out.refs_made]
    messages.append(chat_message("tool", json.dumps(outcome.to_json(), ensure_ascii=False),
                                 tool_call_id=call.get("id")))
    return False


def _series_rate(series: dict[str, Any]) -> str | None:
    """The unit a table's series analysis is said per (tools.tabular._series_rate): a trend's per, the profile's day."""
    from ..tools.tabular import _series_rate as rate
    return rate(series)


def _unit_family_refused(outcome: ToolOutcome) -> bool:
    detail = outcome.refusal.detail if outcome.refusal is not None else None
    return isinstance(detail, dict) and detail.get("why") == "unit_family"


def _note_unit_refused(turn: _Turn, name: str, args: dict[str, Any], outcome: ToolOutcome) -> None:
    """A unit refused for its family is said beside the read of the same measure made again without it."""
    key = (name, str(args.get("measure_ref") or ""))
    if _unit_family_refused(outcome):
        turn.unit_refused[key] = outcome.refusal.message
        return
    said = turn.unit_refused.pop(key, None) if outcome.ok and args.get(OUTPUT_UNIT) is None else None
    ref = outcome.answer.refs_out.result_ref if said and outcome.answer is not None else None
    result = _held_result(turn.store, turn.tctx, ref) if ref else None
    if result is None:
        return
    result.summary[UNIT_REFUSED] = said
    try:
        turn.store.put_result(turn.tctx.call, result, turn.store.read_result_data(turn.tctx.call, ref))
    except Refusal:
        return


def _check_window(turn: _Turn, name: str, args: dict[str, Any]) -> None:
    series = args.get("series") if name == "read_table" and isinstance(args.get("series"), dict) else {}
    turn.window.check(args["period"], rate_per_day=name == "read_metrics" and bool(args.get("compare_period"))
                      and (args.get("ordering") if isinstance(args.get("ordering"), dict) else {}).get("by")
                      == "change_per_day",
                      timezone=turn.tctx.call.timezone, now_ms=turn.tctx.now_ms(),
                      rate_per=_series_rate(series), paired=compares_two_windows(args.get("compare_period")))


def _period_key(name: str, args: dict[str, Any]) -> str:
    """The call's key with its period's words and empty fields left out: the same read whatever words the period was
    sent with, and whether an offer spelled its unset fields out."""
    period = args.get("period")
    if isinstance(period, dict):
        args = {**args, "period": {key: value for key, value in period.items()
                                   if key != "words" and value not in (None, "", [], {})}}
    return call_key(name, args)


def _one_period_offered(refused: Refusal) -> dict[str, Any] | None:
    """The one period a period refusal offers in place of the one sent (the window this turn or conversation reads,
    or the day the sentence names), when it offers exactly one: the loop reads with it instead of asking the model
    to (4 Oct: such refusals ended turns in "cannot"). None for no offer, several, or one asking for words."""
    detail = refused.detail if isinstance(refused.detail, dict) else {}
    offers = detail.get("offer")
    if refused.code != "period_mismatch" or detail.get("why") == "words_missing":
        return None
    if not isinstance(offers, list) or len(offers) != 1 or not isinstance(offers[0], dict) or not offers[0]:
        return None
    return dict(offers[0])


#: Refusals of a call's own words that may carry the call put right (detail.retry_with).
AUTO_PUT_RIGHT_CODES = frozenset({"unknown_scope_value", "malformed_request", "wrong_ref_kind", "unknown_measure",
                                  "period_mismatch"})


def _retry_of(outcome: ToolOutcome) -> Any:
    refused = outcome.refusal
    return refused.detail.get(RETRY_WITH) if refused is not None and isinstance(refused.detail, dict) else None


def _passes_the_checks(turn: _Turn, registry: Registry, name: str, args: dict[str, Any],
                       fixed: dict[str, Any]) -> dict[str, Any] | None:
    """The put-right the loop may send itself after the checks a model's call goes through: as it is, or with the
    names a check adds (the family a name stands for); None leaves it to the model, with those checks untouched."""
    stopped, as_sent = set(turn.scope_stopped), set(turn.read_as_sent)
    held = _scope_dropped(turn, name, fixed, registry) or _family_left_out(turn, name, fixed, registry)
    if held is not None:
        wider = held[1].get(RETRY_WITH)
        if not _names_or_period_only(args, wider):
            turn.scope_stopped, turn.read_as_sent = stopped, as_sent
            return None
        fixed = wider
    if "period" in fixed:
        try:
            _check_window(turn, name, fixed)
        except Refusal:
            turn.scope_stopped, turn.read_as_sent = stopped, as_sent
            return None
    return fixed


def _put_right_by_the_loop(turn: _Turn, registry: Registry, name: str, args: dict[str, Any],
                           outcome: ToolOutcome) -> tuple[dict[str, Any], ToolOutcome] | None:
    """A refusal that carries the call put right (detail.retry_with, which the model is told to send as it stands) is
    sent by the loop itself, once: the model reads what that call answered, with the refusal said beside it (4 Oct:
    Haiku left such corrections unused and ended the turn in "cannot"). A class gate's put-right keeps its own law
    (the same call again, insisting); a put-right that fails again leaves the first refusal as it was. None when
    nothing was sent."""
    refusal = outcome.refusal
    if refusal is None or refusal.code not in AUTO_PUT_RIGHT_CODES:
        return None
    detail = refusal.detail if isinstance(refusal.detail, dict) else {}
    fixed = detail.get(RETRY_WITH)
    if not isinstance(fixed, dict) or not fixed or fixed == args:
        return None
    from ..tools.identity import CLASS_SAID_PUT_RIGHT
    if refusal.message == CLASS_SAID_PUT_RIGHT:
        return None
    fixed = _passes_the_checks(turn, registry, name, args, fixed)
    if fixed is None:
        return None
    key = call_key(name, fixed)
    if key in turn.put_right_by_loop or _period_key(name, fixed) in turn.ran_with_period:
        return None  # sent once already, or that very read ran in this turn: nothing is read twice
    turn.put_right_by_loop.add(key)
    again = registry.call(name, turn.tctx, turn.store, turn.ng, fixed)
    if not again.ok or again.answer is None:
        return None
    again.answer.notes = [*(again.answer.notes or []),
                          f"Your call was refused ({refusal.code}: {refusal.message}) and was sent again put right as "
                          f"its refusal gave it: {json.dumps(fixed, ensure_ascii=False, sort_keys=True)[:400]}. "
                          "This is what that call answered."]
    again.ng_calls[:0] = outcome.ng_calls
    return fixed, again


#: What a read sent without its period is told when neither the sentence nor the conversation names one.
MISSING_PERIOD_STEP = ("No period was read from the sentence. When the person named one in their own words, send "
                       "period with words: their words for it, exactly as written. When they named none and the "
                       "conversation reads none, ask which period with compose_answer (a question draft, why "
                       "missing_period); never choose one yourself.")
#: Told for a read that could take the newest values: read now, unless a statistic over a period was asked.
MISSING_PERIOD_NOW_STEP = ("No period was read from the sentence. When the person named one in their own words, send "
                           "period with words: their words for it, exactly as written. When they named none, send "
                           "period {kind: latest}: newest values are read right now. Only a statistic over a period "
                           "(an average, a peak, a total or a change) asks which period with compose_answer (a "
                           "question draft, why missing_period).")
#: Said in place of the signature error when the period is all the read lacks.
MISSING_PERIOD_ASK = ("{tool} reads over a period, and none was read from the sentence. If the person named one in "
                      "their own words, send period with words: their words, exactly as written. If they named none, "
                      "ask which period: call compose_answer with detail.suggested_call.arguments and the language "
                      "of their sentence. Never choose one yourself.")
#: Said beside the periods the turn or the conversation holds: the model reads whether the person's words mean one.
HELD_PERIOD_SAID = (" Before asking: detail.held_periods lists what this turn or this conversation already reads; when "
                    "the person's words mean one of them (a follow-up, the size of something now), send that period.")
#: How a held period is said beside it, by where it came from.
HELD_PERIOD_WORDS = {"turn": "the period this turn already reads", "newest": "the newest value, as a size is now",
                     "conversation": "the period this conversation reads"}
#: Said in place of the signature error for a read that could take the newest values: the model reads the sentence.
MISSING_PERIOD_NOW = ("{tool} reads over a period, and none was read from the sentence. A period the person named is "
                      "sent with words (their words, exactly as written). With none named, send period "
                      "{{kind: latest}} and values last: a question naming no period is read right now (a top N, a "
                      "size). Only when the person asked for an average, a peak, a total or a change over a period, "
                      "send that statistic in values and ask which period (a question draft, why missing_period).")
#: Said in place of the signature error for a statistic of a size (live 11 Oct: "top 5 databases by size" sent avg):
#: the model reads whether the person asked the statistic; the question is handed for when they did.
MISSING_PERIOD_SIZE = ("{tool} reads over a period, none was read from the sentence, and the call sends a statistic "
                       "of a size. A period the person named is sent with words (their words, exactly as written). A "
                       "size the person asked no statistic of (the largest, a top N by size) is read right now: send "
                       "period {{kind: latest}} and values last. Only when they asked for an average, a peak or a "
                       "total of it over a period, ask which period: call compose_answer with "
                       "detail.suggested_call.arguments and the language of their sentence.")
#: The question a read without a period asks; the person may also answer in words.
PERIOD_QUESTION = {"kind": "question", "result_refs": [], "question": {
    "text": "", "why": "missing_period", "allow_free_text": True,
    "options": [{"value": "today"}, {"value": "yesterday"}, {"value": "lastDay"}, {"value": "lastWeek"}]}}
#: Reads of what is there now (sizes, configuration), whose period is the newest value when none is said.
_CURRENT_READS = frozenset({"read_capacity_table"})


def _reads_newest(args: dict[str, Any]) -> bool:
    """True for a call that may read each object's newest value; an average, a peak, a change or a chart the call
    asks for needs a window."""
    ordering = args.get("ordering") if isinstance(args.get("ordering"), dict) else {}
    return not (args.get("values") not in (None, "last") or args.get("series") or args.get("compare_period")
                or ordering.get("by") not in (None, "value"))


#: NG's families of sizes (its metric-families table): what one of them holds is there now, as a capacity is.
_SIZE_FAMILIES = frozenset({"capacity", "capacity_total", "capacity_used", "capacity_free"})


def _reads_current(turn: _Turn, name: str, args: dict[str, Any]) -> bool:
    """True for the newest value of capacities and configuration only ('which one is the largest'); a size is a
    capacity NG's door keeps or a metric NG puts in a family of sizes (PostgreSQL's Size is in capacity)."""
    from ..tools.companions import is_size
    from ..tools.measure import _held_capacity

    if not _reads_newest(args):
        return False
    if name in _CURRENT_READS:
        return True
    if name == "read_table":
        columns = args.get("columns") if isinstance(args.get("columns"), list) else []
        refs = [ref for column in columns if isinstance(column, list) for ref in column]
    elif name == "read_metrics":
        refs = [args.get("measure_ref")]
    else:
        return False
    if not refs:
        return False
    for ref in refs:
        if is_ref(str(ref), "p"):
            continue
        try:
            measure = turn.store.get_measure_ref(turn.tctx.call, str(ref))
        except Refusal:
            return False
        if not (_held_capacity(measure) or (measure.family in _SIZE_FAMILIES and is_size(measure.unit))):
            return False
    return True


def _held_periods(turn: _Turn, name: str, args: dict[str, Any]) -> list[tuple[str, dict[str, Any]]]:
    """(where from, period) a silent sentence's read may take, first fit first: a window this turn named, the newest
    value of a size, the conversation's period."""
    window = turn.window
    held: list[tuple[str, dict[str, Any]]] = []
    named = next((one for one in window.named if is_window(one)), None)
    if named is not None:
        held.append(("turn", named.to_json()))
    if _reads_current(turn, name, args):
        held.append(("newest", {"kind": "latest"}))
    standing = window.standing
    if standing is not None:
        period = standing.to_json()
        if name != "read_series":
            period.pop("step", None)  # a step is a chart's; one value per object reads the whole window
        held.append(("conversation", period))
    return held


def _supply_period(turn: _Turn, name: str, args: dict[str, Any], outcome: ToolOutcome) -> None:
    """A read refused for lacking the period its tool requires gets the call put right with the one window the
    sentence names when it says nothing else of time (no day, part of a day, step, 'now', 'since' or loose phrase);
    for a sentence naming none the model is told its ways (the person's words, now, a period held, or asking) and
    picks one: the code never chooses a period for it."""
    refused = outcome.refusal
    if refused is None or refused.code != "malformed_request" or args.get("period") is not None:
        return
    ref = schemas.tool_input_ref(name)
    if "period" not in (schemas.inline(ref).get("required") or []):
        return
    window = turn.window
    detail = refused.detail if isinstance(refused.detail, dict) else {}
    said = window.said if window is not None else None
    named = said.windows if said is not None else []
    alone = said is not None and not (said.days or said.stated or said.steps or said.open_end or said.loose)
    silent = said is None or said.silent
    period: dict[str, Any] | None = None
    if alone and len(named) == 1 and not said.latest:
        period = named[0]
    elif alone and not named and said.latest:
        period = {"kind": "latest"}
    fixed = {**args, "period": period} if period is not None else None
    if fixed is not None and schemas.is_valid(fixed, ref):
        detail[RETRY_WITH] = fixed
    elif silent:
        # a read of newest values is told now, whatever else the call lacks; any other read is told to ask
        reads_now = name in ("read_metrics", "read_table") and _reads_newest(args)
        # a statistic of a size may be one the person asked none of: told both ways, the model reads which
        size = (name in ("read_metrics", "read_table") and not reads_now
                and _reads_current(turn, name, {**args, "values": None}))
        detail["next_step"] = MISSING_PERIOD_NOW_STEP if reads_now or size else MISSING_PERIOD_STEP
        holds = _held_periods(turn, name, args) if window is not None else []
        held = [{"from": HELD_PERIOD_WORDS[source], "period": one} for source, one in holds
                if schemas.is_valid({**args, "period": one}, ref)]
        if held:
            detail["held_periods"] = held
        if schemas.is_valid({**args, "period": {"kind": "calendar", "calendar": "today"}}, ref):
            # only the period lacks: no signature error (Lukáš 10 Oct: a top N naming no period is read now)
            now = reads_now and schemas.is_valid({**args, "period": {"kind": "latest"}}, ref)
            said = MISSING_PERIOD_NOW if now else MISSING_PERIOD_SIZE if size else MISSING_PERIOD_ASK
            refused.message = said.format(tool=name) + (HELD_PERIOD_SAID if held else "")
            if not now:
                # the question is handed only where now cannot be read
                detail["suggested_call"] = {"tool": COMPOSE_TOOL,
                                            "arguments": {"claims": [copy.deepcopy(PERIOD_QUESTION)]}}
    refused.detail = detail


#: The reads of measures a period the person never named is not read for (Lukáš 11 Oct).
_PERIOD_GUARDED = frozenset({"read_metrics", "read_table", "read_series", "read_capacity_table", "distribution"})
#: Told for a window sent though neither the sentence nor the conversation names one, by what the read can do.
PERIOD_NOT_NAMED = ("No period was read from the sentence and this conversation reads none, and {label} was sent "
                    "without the person's words for it, so it is not read. When the person named it, send it again "
                    "with words: their own words for it, exactly as written in the sentence. ")
PERIOD_NOT_NAMED_NOW = ("When they named none: if they asked for an average, a peak, a total or a change over a "
                        "period, ask which period (compose_answer with one question draft, why missing_period, in the "
                        "language of their sentence); otherwise read the newest values right now (period "
                        "{{kind: latest}}{values}). Never choose a window yourself.")
PERIOD_NOT_NAMED_ASK = ("When they named none: a chart, a distribution, a comparison of two periods or a change "
                        "reads over a period, so ask which one (compose_answer with one question draft, why "
                        "missing_period, in the language of their sentence). Never choose a window yourself.")
#: The guarded reads that can read the newest values instead of a window.
_NOW_READS = frozenset({"read_metrics", "read_table", "read_capacity_table"})


def _properties_only(name: str, args: dict[str, Any]) -> bool:
    """A read of configuration properties alone: what they are now, whatever window it is sent with."""
    if name == "read_table":
        columns = args.get("columns") if isinstance(args.get("columns"), list) else []
        refs = [ref for column in columns if isinstance(column, list) for ref in column]
    else:
        refs = [args.get("measure_ref")]
    return bool(refs) and all(is_ref(ref, "p") for ref in refs)


def _takes_words(schema: Any) -> bool:
    """Whether an offered period schema has a words field anywhere in it (the trained-v1 form has none)."""
    if isinstance(schema, dict):
        if isinstance(schema.get("properties"), dict) and "words" in schema["properties"]:
            return True
        return any(_takes_words(one) for one in schema.values())
    if isinstance(schema, list):
        return any(_takes_words(one) for one in schema)
    return False


def _could_read_now(name: str, args: dict[str, Any]) -> bool:
    """A read whose newest values answer it as well: no chart, no second window, no change ranked."""
    ordering = args.get("ordering") if isinstance(args.get("ordering"), dict) else {}
    return (name in _NOW_READS and not args.get("series") and not args.get("compare_period")
            and ordering.get("by") in (None, "value"))


def _period_not_named(turn: _Turn, name: str, args: dict[str, Any]) -> Refusal | None:
    """A window sent with no words of the person's (or words the sentence does not say) while the sentence says
    nothing of time and neither this turn nor the conversation reads a window: the model chose it, and no read is
    made for a period nobody named. Now is read as sent; a window beside one held is judged by the turn's window. A
    model whose tools take no words, a read of properties alone and a turn with no room to read again are let be."""
    period = args.get("period")
    window = turn.window
    if (name not in _PERIOD_GUARDED or name not in turn.words_taken or not isinstance(period, dict)
            or window is None or not (window.sentence or "").strip() or not window.said.silent
            or not turn.room_for_a_read_again):  # a refusal must never cost the answer
        return None
    try:
        parsed = parse_period(period)
        if period.get("words") and window.says_its_words(period):
            return None
    except (ValueError, TypeError, Refusal):
        return None  # a malformed period is the tool's to refuse
    if isinstance(parsed, LatestPeriod) or not is_window(parsed) or _properties_only(name, args):
        return None
    for source, held in _held_periods(turn, name, args):
        try:
            if source != "newest" and is_window(parse_period(held)):
                return None  # a window this turn or the conversation reads: the turn's window judges the one sent
        except (ValueError, TypeError, Refusal):
            continue
    now = _could_read_now(name, args)
    message = PERIOD_NOT_NAMED.format(label=period_label(parsed)) + (
        PERIOD_NOT_NAMED_NOW.format(values=", values last" if args.get("values") not in (None, "last") else "")
        if now else PERIOD_NOT_NAMED_ASK)
    return Refusal("malformed_request", message, detail={"sent": parsed.to_json(), "why": "period_not_named"},
                   next_step=MISSING_PERIOD_NOW_STEP if now else MISSING_PERIOD_STEP)


#: The words of a scope a put-right may name in NG's keys without changing what is read.
_SCOPE_NAMES = frozenset({"class", "platform", "platforms", "kind"})


def _names_or_period_only(args: dict[str, Any], fixed: Any) -> bool:
    """True for a put-right that only names the scope in NG's keys or adds the period the turn names."""
    if not isinstance(fixed, dict) or fixed == args:
        return False
    if args.get("period") is None and fixed.get("period") is not None and {**args, "period": fixed["period"]} == fixed:
        return True
    held, put = scope_of_call(args), scope_of_call(fixed)
    if held is None or put is None or _with_scope(args, {}) != _with_scope(fixed, {}):
        return False
    changed = {key for key in set(held) | set(put) if held.get(key) != put.get(key)}
    return bool(changed) and changed <= _SCOPE_NAMES


def scope_of_call(args: Any) -> dict[str, Any] | None:
    """The scope a call reads (its own or its subject's), or None."""
    if not isinstance(args, dict):
        return None
    subject = args.get("subject")
    held = args.get("scope") if isinstance(args.get("scope"), dict) else \
        subject.get("scope") if isinstance(subject, dict) else None
    return held if isinstance(held, dict) else None


def _with_scope(args: dict[str, Any], scope: dict[str, Any]) -> dict[str, Any]:
    if isinstance(args.get("scope"), dict):
        return {**args, "scope": scope}
    return {**args, "subject": {**args["subject"], "scope": scope}}


def _asked(turn: _Turn) -> ScopeAsk:
    """What the person said about the scope, read now (the names found so far are names, not scope words)."""
    words = AskedScope(turn.tctx, turn.store).ask.words
    try:
        held = turn.store.list_object_refs(turn.tctx.call)
    except Refusal:
        held = []
    anchors = tuple(one.ref for one in held if _named_by_person(one, turn.turn_seq))
    return ScopeAsk(words=words, anchors=anchors, source="sentence" if words or anchors else "none")


def _scope_dropped(turn: _Turn, name: str, args: dict[str, Any], registry: Registry) -> tuple[str, dict] | None:
    """(message, detail) when a call after a refusal leaves out a class, platform or container the person named
    and the refused call carried (contract 1, D4): said once per tool and words left out, then the call passes."""
    sent = scope_of_call(args)
    if sent is None or not turn.refused_scopes:
        return None
    ask = _asked(turn)
    if not ask:
        return None
    meta = metadata_in_cache(turn.tctx)
    class_of = {one: meta.class_of(one) or "" for one in ask.platforms()} if meta is not None else {}
    back: dict[str, Any] = {}
    right: dict[str, Any] = {}
    for refused, right in turn.refused_scopes:
        back = dropped_words(refused, sent, ask, put_right=right, class_of=class_of)
        if back:
            break
    if back and _reads_one_part(turn, name, args, sent, ask):
        return None  # one part of what was named; the answer's checks say a part no read covers
    stop = call_key(name, back)
    if back and stop in turn.scope_stopped:
        turn.read_as_sent.add("scope_left_out")  # sent again as it was: read, and the answer says what it left out
    if not back or stop in turn.scope_stopped:
        return None
    turn.scope_stopped.add(stop)
    # a platform given back takes the place of the platforms the call sent
    swapped = {"platform", "platforms"} if {"platform", "platforms"} & set(back) else set()
    scope = {key: value for key, value in sent.items() if key not in swapped}
    if not _records(meta, {**scope, **back}) and right.get("kind") and _records(meta, {**back, "kind": right["kind"]}):
        # the platforms given back do not record the kind sent, so the refusal's own kind goes with them
        scope["kind"] = right["kind"]
    fixed = _with_scope(args, {**scope, **back})
    said = _said_scope(turn, ask, back)
    detail: dict[str, Any] = {"why": "scope_dropped", "kept": back}
    spec = registry.get(name)
    if (spec is not None and schemas.is_valid(fixed, spec.input_ref) and _records(meta, {**scope, **back})
            and _tried_before(turn, name, fixed, call_key(name, fixed)) is None):
        detail[RETRY_WITH] = fixed
    elif back.get("container_ref"):
        detail["next_step"] = (f"Read what is linked to {said} with relations or topology, or compose unavailable: "
                               f"NG gives no such link. {LEFT_OUT_AS_SENT.format(said=said)}")
    else:
        detail["next_step"] = (f"Keep {said} in the call, or compose unavailable saying why it cannot be read. "
                               f"{LEFT_OUT_AS_SENT.format(said=said)}")
    return f"This read would leave out {said}, which the question named.", detail


def _reads_one_part(turn: _Turn, name: str, args: dict[str, Any], sent: dict[str, Any], ask: ScopeAsk) -> bool:
    """Whether a call keeps to one part of what the question names, which the person named apart from the words it
    left out: a read under an object named or picked in this turn, a look-up of such an object's platform, or a
    search of a name the sentence writes. Such a call is a building block of the answer, never wider than asked."""
    try:
        held = turn.store.list_object_refs(turn.tctx.call)
    except Refusal:
        held = []
    named = [one for one in held if _named_by_person(one, turn.turn_seq) or _picked_in_editor(one, turn.turn_seq)]
    if sent.get("container_ref") in {one.ref for one in named}:
        return True
    if name not in FINDING_TOOLS:
        return False
    now = [sent["platform"]] if sent.get("platform") else list(sent.get("platforms") or [])
    if now and set(now) <= {one.platform for one in named} | ask.platforms():
        return True
    query = args.get("query")
    return name == "search_objects" and isinstance(query, str) and says(turn.tctx.sentence, query)


#: How a read stopped for leaving out a scope the person said is told it may still be read as it was.
LEFT_OUT_AS_SENT = ("When NG keeps nothing of the question under {said}, send this call again as it was: it is read, "
                    "and the answer says what it left out.")


def _family_left_out(turn: _Turn, name: str, args: dict[str, Any], registry: Registry) -> tuple[str, dict] | None:
    """The refusal of a read that leaves out siblings of a name the person said, once per tool and siblings."""
    sent = scope_of_call(args)
    if sent is None or not sent.get("kind") or sent.get("container_ref") or turn.ng is None:
        return None
    now = [sent["platform"]] if sent.get("platform") else list(sent.get("platforms") or [])
    family = {one for members in turn.tctx.catalog.platform_families().values() if set(now) & set(members)
              for one in members}
    # a first call is checked too; NG is read ahead of the tool only when the sentence names the family
    if not family or (metadata_in_cache(turn.tctx) is None and not sentence_names_platform(turn.tctx, family)):
        return None
    try:
        meta = ng_metadata(turn.tctx, turn.ng)
    except (NgError, Refusal):
        return None
    ask = _asked(turn)
    if ask.anchors or not any(word.several() and set(now) & set(word.platforms) for word in ask.settled()):
        return None
    try:
        counted = also_platforms(turn.tctx, meta, now, str(sent["kind"]), ng=turn.ng)
    except (NgError, Refusal):
        return None
    left = family_left_out(sent, ask, {one.platform for one in counted})
    stop = call_key(name, {"family_left_out": left})
    if left and stop in turn.scope_stopped:
        turn.read_as_sent.add("scope_left_out")
    if not left or stop in turn.scope_stopped:
        return None
    turn.scope_stopped.add(stop)
    scope = {key: value for key, value in sent.items() if key not in ("platform", "platforms")}
    fixed = _with_scope(args, {**scope, "platforms": now + left})
    said = " and ".join(meta.name_of(one) for one in left)
    detail: dict[str, Any] = {"why": "family_left_out", "kept": {"platforms": now + left}}
    spec = registry.get(name)
    if spec is not None and schemas.is_valid(fixed, spec.input_ref):
        detail[RETRY_WITH] = fixed
    else:
        detail["next_step"] = f"Read {said} too, or compose unavailable saying why it cannot be read."
    return f"This read would leave out {said}, which the name the question used stands for as well.", detail


def _checks_ng_calls(turn: _Turn) -> list[NgCall]:
    # what the turn's own checks asked NG goes with the call they checked, never lost
    return list(turn.ng.take_calls()) if turn.ng is not None else []


def _grains_read(turn: _Turn, args: dict[str, Any], outcome: ToolOutcome) -> list[tuple[str, str]]:
    """The platform and kind pairs a call read, by its scope or else by the sets it made, and every pair its answer
    says it covered: a listing of a name's whole list covers more than its scope."""
    coverage = outcome.answer.coverage if outcome.answer is not None else None
    covered = [(one.platform.lower(), one.kind) for one in (coverage.platforms if coverage is not None else [])
               if one.kind and one.status == "covered"]
    return list(dict.fromkeys(_grains_sent(turn, args, outcome) + covered))


def _grains_sent(turn: _Turn, args: dict[str, Any], outcome: ToolOutcome) -> list[tuple[str, str]]:
    """The platform and kind pairs a call read, by its scope or else by the sets it made."""
    sent = scope_of_call(args)
    if sent is not None and sent.get("kind"):
        platforms = [sent["platform"]] if sent.get("platform") else list(sent.get("platforms") or [])
        meta = metadata_in_cache(turn.tctx)
        if not platforms and meta is not None:
            try:
                by = meta.all_kinds(class_=sent.get("class") or None)
            except (_CachedOnly.NotCached, NgError, Refusal):
                by = {}
            platforms = [one for one, kinds in by.items() if sent["kind"] in kinds]
        return [(str(one), str(sent["kind"])) for one in platforms]
    out: list[tuple[str, str]] = []
    for ref in (one for one in outcome.refs_out() if is_ref(one, "s")):
        try:
            held = turn.store.get_selection(turn.tctx.call, ref)
        except Refusal:
            continue
        out += [(one.platform.lower(), one.kind) for one in held.grains]
    return out


def _family_note(turn: _Turn, args: dict[str, Any], outcome: ToolOutcome) -> None:
    """Notes beside a read what of a name with several readings it left out, and how to read the rest."""
    if outcome.answer is None:
        return
    read: list[NgCall] = []
    if turn.ng is not None:
        kinds_read_for_names(turn.tctx, turn.ng)
        read = _checks_ng_calls(turn)
        outcome.ng_calls.extend(read)
    notes = _family_notes(turn, args, outcome)
    outcome.answer.notes.extend(notes)
    if notes or read:
        # the tool's own trace line is written before this check runs, so what it adds is a line of its own
        check_logged(f"{outcome.tool} names check, {len(read)} NG call(s): {' '.join(notes) or 'nothing left out'}",
                     ok=not notes)


def _address_family_calls(args: dict[str, Any], missing: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """The same scoped address search over each metadata-proved missing part; preserve its full predicate."""
    scope = scope_of_call(args)
    if scope is None:
        return []
    calls = []
    for part in missing:
        fixed = copy.deepcopy(args)
        fixed["scope"] = {**{key: value for key, value in scope.items()
                             if key not in ("platform", "platforms", "kind")}, **part}
        if schemas.is_valid(fixed, schemas.tool_input_ref("find_by_address")):
            calls.append({"tool": "find_by_address", "arguments": fixed})
    return calls


def _family_notes(turn: _Turn, args: dict[str, Any], outcome: ToolOutcome) -> list[str]:
    meta = metadata_in_cache(turn.tctx)
    subject = args.get("subject") if isinstance(args.get("subject"), dict) else {}
    # a read of named objects answers about them, not about every object of the name
    if meta is None or outcome.answer is None or "object_ref" in subject or "object_refs" in subject:
        return []
    # a difference or an intersection is arithmetic over reads the question asked for, not a part to read again
    if outcome.tool == "combine_selections" and args.get("op") in ("subtract", "intersect"):
        return []
    ask = _asked(turn)
    grains = _grains_read(turn, args, outcome) if not ask.anchors else []
    siblings = {one.platform for one in outcome.answer.also_platforms}
    made = next((ref for ref in outcome.refs_out() if is_ref(ref, "s")), None)
    notes: list[str] = []
    for word, missing in family_left_unread(grains, ask, siblings):
        reads = "; ".join(f"scope {reads_said(one)}" for one in missing)
        union = "combine the sets with combine_selections op union" + (f" ({made} is this read's set)" if made else "")
        if args.get("count_only"):
            # a count makes no set to combine
            union = "list this read's objects and those without count_only, " + union
        notes.append(
            f"The name {word.label} in the question stands for {name_readings_said(meta, word)}, and this read "
            f"leaves out {' and '.join(scope_said(meta, one) for one in missing)}: read "
            f"{'it' if len(missing) == 1 else 'them'} as well ({reads}), {union}, then draft or read the measure "
            "over the union.")
        if outcome.tool == "find_by_address":
            calls = _address_family_calls(args, missing)
            if calls:
                notes.append("Continue the same address search with these calls: " +
                             json.dumps(calls, ensure_ascii=False))
    return notes


def _records(meta: Any, scope: dict[str, Any]) -> bool:
    """Whether the metadata held says every platform of the scope records its kind (no metadata, or kinds not held
    yet: not known)."""
    platforms = [scope["platform"]] if scope.get("platform") else list(scope.get("platforms") or [])
    if not platforms or not scope.get("kind"):
        return True
    try:
        return meta is not None and all(scope["kind"] in meta.kind_keys(one) for one in platforms)
    except (_CachedOnly.NotCached, NgError, Refusal):
        return False


def _said_scope(turn: _Turn, ask: ScopeAsk, back: dict[str, Any]) -> str:
    """What was left out, in the person's terms: NG's labels of the platforms and class, the name of the object."""
    platforms = [back["platform"]] if back.get("platform") else list(back.get("platforms") or [])
    meta = metadata_in_cache(turn.tctx)
    labels = [meta.name_of(platform) if meta is not None and platform in meta.platforms else
              next((one.label for one in ask.settled() if one.as_ == "platform" and platform in one.platforms),
                   platform) for platform in platforms]
    if back.get("class"):
        labels.append(next((one.label for one in ask.settled() if one.as_ == "class" and one.class_ == back["class"]),
                           back["class"]))
    if back.get("container_ref"):
        held = _held_object(turn.store, turn.tctx, back["container_ref"])
        labels.append(getattr(held, "name", None) or "the object named")
    return " and ".join(labels)


def _refuse_again(before: Before, refuse: Callable[..., None], name: str) -> None:
    """Refuse a call that isn't run again (see _tried_before); the tool's own message is kept, the note for the
    model goes into detail. A call that is not the one refused is told so, since that message was of another call."""
    tried = before.tried
    if tried.code is None:
        where = f" (result {tried.result_ref})" if tried.result_ref else ""
        refuse("malformed_request", tried.message,
               {"already_tried": True, "result_ref": tried.result_ref,
                "next_step": f"{ALREADY_TRIED}{where}. Answer from that result (its empty statement is the "
                             "answer), or change what the call asks: another name operation, scope or words."},
               again=True)
        return
    detail = dict(tried.detail) if isinstance(tried.detail, dict) else {}
    road = before.road
    if road is None:
        then = detail.get("next_step") if isinstance(detail.get("next_step"), str) else \
            "Put the call right, or answer from what was read."
        refuse(tried.code, tried.message, {**detail, "already_tried": True, "next_step": f"{ALREADY_TRIED}. {then}"},
               again=True)
        return
    if before.immediate:
        why = ("NG refused this subject with your access rights; changing other arguments does not grant access. "
               "Compose the unavailable result, or read an independent subject."
               if tried.code == "no_access" else
               "NG rejected this request. Use only a verified complete correction that keeps its subject and "
               "filters, or compose unavailable; do not repeat it or guess other arguments.")
        refuse(tried.code, tried.message, {**detail, "already_tried": True, "road_closed": True,
                                           "next_step": why}, again=True)
        return
    said = ng_closed(road.door) if road.kind == NG_FAILED else CLOSED_ROAD
    # the very call made again is said as such first, whatever else holds for its road
    same = f"{ALREADY_TRIED}. " if before.repeat else ""
    told = None if before.repeat or road.kind == NG_FAILED else (
        f"Not run: two calls of {name} with these same subject words were refused in this turn ({tried.code}); "
        f"the last one was told: {tried.message}")
    refuse(tried.code, tried.message, {**detail, "already_tried": True, "road_closed": True,
                                       "next_step": f"{same}{said}."}, told=told, again=True)


def _declare(turn: _Turn, declaration: Declaration, call: dict[str, Any], args: dict[str, Any],
             messages: list[dict[str, Any]]) -> bool:
    """declare_question: keep the question card, or tell the model why it is not kept. It reads nothing, so it is
    no tool call of the turn's budget, and its refusal refuses no read: the composer never hears of it."""
    refused = declaration.declare(args)
    if refused is None and declaration.card is not None:
        said, ok, code = kept_answer(declaration.card), True, None
        summary = f"{DECLARE_TOOL}: the question card is kept ({'; '.join(held_to(declaration.card))})"
    else:
        message, problems = refused or ("", [])
        said = refusal_message(DECLARE_TOOL, "malformed_request", message, {"errors": problems} if problems else None)
        ok, code = False, "malformed_request"
        summary = f"{DECLARE_TOOL} refused (malformed_request): {message}" + (
            f" First: {_where(problems[0])}" if problems else "")
    turnlog.tool_called(DECLARE_TOOL, args, "ok: card kept" if ok else f"refused by the turn {code}: {summary}")
    step = turn.step("tool", summary, tool=DECLARE_TOOL, ok=ok, code=code)
    turn.record_tool(step, DECLARE_TOOL, args, ok=ok, code=code)
    messages.append(chat_message("tool", said, tool_call_id=call.get("id")))
    return False


def _where(problem: str) -> str:
    """Where a schema problem sits, without what the model typed there."""
    return problem.split(":", 1)[0]


#: The gates passed as sent after which the answer is checked against the declared request: a step or a window the
#: question did not name (an unnamed statistic is said by the read itself), and a scope said that a read left out.
ASKED_AFTER = frozenset({"step_not_asked", "other_step", "this_turn", "scope_left_out"})
#: The gates of the turn's window a read passed as sent: what it read never binds the conversation's window.
WINDOW_AS_SENT = frozenset({"this_turn", "step_not_asked", "other_step"})
#: Said once to a compose_answer without asked in a turn whose reads passed a gate as sent or left out a scope said.
ASKED_AFTER_READ_AS_SENT = ("This turn read a step, a window or a scope the question did not name as sent; restate the "
                            "whole request in asked and call compose_answer again with the same drafts, so the "
                            "answer is checked against what was asked.")
#: Said once to a compose_answer without asked in a turn that sent a sum with no asked and no filter.
ASKED_AFTER_UNDECLARED_SUM = ("This turn sent a sum without declaring the request; restate the whole request in asked "
                              "and call compose_answer again, so the answer is checked against what was asked.")


def _compose(turn: _Turn, args: dict[str, Any], refuse: Callable[..., None]) -> bool:
    """compose_answer: hands every draft to the composer as long as at least one matches its schema; refuses (once)
    only when no draft is usable. True when the turn ended here."""
    out = turn.result
    covers: list[frozenset[str]] = []
    if turn.declaration is not None:
        # covers belong to the question card, not to a draft: taken off before anything checks the drafts
        args, covers, said_of_covers = turn.declaration.lift(args)
        for line in said_of_covers:
            turn.step("check", line)
    args, asked_problem = _lift_asked(_ranking_asked_as_which(_no_result_named(args)))
    call_problems, by_draft = _draft_problems(args)
    if not asked_problem and any(_where(problem).split("/")[0] == "asked" for problem in call_problems):
        # a declaration the composer would drop leaves the answer unchecked against what was asked
        asked_problem = ("asked: restate every item with a form from the closed list; a form says what was asked, "
                         "a claim kind such as ranking says what an answer is")
        told = schemas.errors(args["asked"], ASKED_LIST_REF) if isinstance(args.get("asked"), list) else []
        if told:
            call_problems = [one for one in call_problems if _where(one).split("/")[0] != "asked"]
            call_problems[:0] = [f"asked/{one}" for one in told]
    if asked_problem and turn.asked_after_read_as_sent and not turn.asked_repair_required:
        # asked for only because a read passed as sent: an unreadable request is left out, never a strike
        turn.step("check", f"compose_answer: the request it restated could not be read ({asked_problem}); the "
                           "drafts are composed without it")
        args = {key: value for key, value in args.items() if key != "asked"}
        args["claims"] = [{key: value for key, value in one.items() if key != "asked"} if isinstance(one, dict)
                          else one for one in args.get("claims") or []] if isinstance(args.get("claims"), list) \
            else args.get("claims")
        asked_problem = None
        call_problems = [one for one in call_problems if _where(one).split("/")[0] != "asked"]
        by_draft = {position: [one for one in found if _where(one).split("/")[0] != "asked"]
                    for position, found in by_draft.items()}
        by_draft = {position: found for position, found in by_draft.items() if found}
    if turn.asked_repair_required and not asked_problem:
        ref = f"{schemas.tool_input_ref(COMPOSE_TOOL)}/properties/asked"
        if not args.get("asked") or not schemas.is_valid(args["asked"], ref):
            asked_problem = "asked: restate the complete request; omitting or emptying it does not repair the declaration"
    if asked_problem:
        turn.asked_repair_required = True
        call_problems.insert(0, asked_problem)
    drafts = args.get("claims") if isinstance(args.get("claims"), list) else []
    # a ranking over two measures is said with the declaration, so one round mends both
    beside = _ranking_over_several_measures(
        turn, [one for index, one in enumerate(drafts) if index not in by_draft and isinstance(one, dict)]
    ) if asked_problem else None
    if beside:
        call_problems.append(f"claims: {beside[0]}")
    if asked_problem or len(by_draft) == len(drafts):
        # A top-level declaration can also be rejected by ordinary call validation.
        # Only a refusal carrying that problem creates the repair obligation.
        if any(_where(problem).split("/")[0] == "asked" for problem in call_problems):
            turn.asked_repair_required = True
        problems = call_problems + [f"draft {position + 1}: {problem}"
                                    for position, found in sorted(by_draft.items()) for problem in found]
        problems = problems or ["claims: the call carries no claim draft"]
        turn.strikes += 1
        if turn.strikes > MAX_INVALID_ARGUMENTS:
            refuse("malformed_request", f"The claim drafts do not match compose_answer again: {problems[0]}",
                   {"errors": problems[:PROBLEMS_IN_ALL]})
            out.end, out.end_code = "invalid", "malformed_request"
            out.end_reason = "the model's claim drafts did not match compose_answer twice"
            return True
        what = ("The request declaration is invalid or conflicting" if asked_problem else
                f"None of the {len(drafts)} claim draft(s) matches its schema" if drafts
                else "The call carries no claim draft")
        refuse("malformed_request", f"{what}; fix every problem listed in detail.errors and call compose_answer "
                                    f"again. First: {problems[0]}",
               {"errors": problems[:PROBLEMS_IN_ALL], **(beside[1] if beside else {})})
        turn.told_to_fix = True
        return False
    # only where something went wrong: a schema message may quote what the model typed, and the trace is shown
    said = f"compose_answer: {len(drafts)} claim draft(s)"
    if by_draft:
        position, found = min(by_draft.items())
        said += f", {len(by_draft)} not in the shape of a draft (draft {position + 1} at {_where(found[0])})"
    if call_problems:
        said += f"; the call itself broke compose_answer at {', '.join(sorted({_where(one) for one in call_problems}))}"
    language = language_code(args.get("language"))
    if language is None and turn.ask_language and turn.room_for_another_call:
        turn.ask_language = False
        refuse("malformed_request", LANGUAGE_MISSING)
        turn.told_to_fix = True
        return False
    usable = [draft for index, draft in enumerate(drafts) if index not in by_draft and isinstance(draft, dict)]
    split = _ranking_over_several_measures(turn, usable)
    if split:
        refuse("malformed_request", *split)
        turn.told_to_fix = True
        return False
    if (turn.read_as_sent and not turn.asked_after_read_as_sent and not args.get("asked") and not out.task_asked
            and turn.room_for_another_call
            and any(draft.get("kind") not in ("unavailable", "question") for draft in usable)):
        # what was read as sent is checked against the request only when the request is declared
        turn.asked_after_read_as_sent = True
        refuse("malformed_request", ASKED_AFTER_READ_AS_SENT, {"read_as_sent": sorted(turn.read_as_sent)})
        turn.told_to_fix = True
        return False
    if (turn.sum_undeclared and not turn.asked_after_sum_undeclared and not args.get("asked") and not out.task_asked
            and turn.room_for_another_call
            and any(draft.get("kind") not in ("unavailable", "question") for draft in usable)):
        turn.asked_after_sum_undeclared = True
        refuse("malformed_request", ASKED_AFTER_UNDECLARED_SUM)
        turn.told_to_fix = True
        return False
    unmet = _property_discovery_unmet(turn, usable)
    if unmet is not None:
        refuse("malformed_request", "Property discovery is not the filtered answer. Read properties of that "
               "selection and execute its original predicates with the actually read key, or explain the "
               "limitation; do not answer with the unfiltered population count.",
               {"suggested_call": _discovery_next_call(turn, unmet)})
        turn.told_to_fix = True
        return False
    if out.task_constraints:
        from ..tools.aggregate import result_answers_task
        usable = [draft for index, draft in enumerate(drafts) if index not in by_draft and isinstance(draft, dict)]
        covered: set[int] = set()
        unrelated_number = False
        for draft in usable:
            if draft.get("kind") not in ("count", "value", "none_passed"):
                continue
            refs = draft.get("result_refs") or []
            result = _held_result(turn.store, turn.tctx, refs[0]) if refs else None
            matches = {slot for slot, task in out.task_constraints.items()
                       if result is not None
                       and (slot not in out.task_plans or result.summary.get("task") == out.task_plans[slot])
                       and result_answers_task(turn.tctx, turn.store, result, task, kind=draft["kind"])}
            covered.update(matches)
            unrelated_number |= not matches
        pending = any(slot not in covered for slot in out.task_constraints)
        limited = any(one.get("kind") in ("unavailable", "question") for one in usable)
        if pending and (unrelated_number or not limited):
            refuse("malformed_request", "A declared aggregate task was not executed with its original conditions. "
                   "Use a result that preserves its subject, quantity and conditions, or explain the limitation."
                   + _answering_hint(turn, out, covered))
            turn.told_to_fix = True
            return False
    try:
        turn.binding.check_drafts([draft for index, draft in enumerate(drafts)
                                   if index not in by_draft and isinstance(draft, dict)],
                                  store=turn.store, tctx=turn.tctx, made_now=set(out.refs_made))
    except Refusal as exc:
        refuse(exc.code, exc.message, exc.detail)
        turn.recover_listing()
        turn.told_to_fix = True
        return False
    step = turn.step("tool", said, tool=COMPOSE_TOOL, refs_in_=refs_in(args))
    turn.record_tool(step, COMPOSE_TOOL, args, ok=True, code=None)
    kinds = [str(one.get("kind")) for one in drafts if isinstance(one, dict)]
    turnlog.tool_called(COMPOSE_TOOL, args, f"ok: {said}; draft kinds {', '.join(kinds) or 'none'}")
    out.end, out.drafts = "composed", list(drafts)
    if turn.declaration is not None:
        turn.declaration.composed(drafts, covers)
    out.asked = copy.deepcopy(out.task_asked) if out.task_asked is not None else (
        args.get("asked") if isinstance(args.get("asked"), list) else None)
    out.language = language
    turn.progress.step("composing", COMPOSING_NOTE, tool=COMPOSE_TOOL)
    return True
