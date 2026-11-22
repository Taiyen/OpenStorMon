"""The book of turns and the rows kept beside it, and the working state of a thread.

One turn at a time per thread; a new turn cancels the running one, and a cancelled turn's gap in next_seq never
blocks the next one. working_state() derives what the conversation currently stands on (subject, measure, window,
open question, what was last shown) from the committed turns, so the model never rebuilds it from scratch.
"""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import Annotated, Any, Iterable, Literal, Mapping, Sequence

from pydantic import AfterValidator, Field

from .ask import AnswerToQuestion, Binding, PageContext
from .context import Channel, Client
from .errors import RefusalCode
from .ids import AnyRefId, QuestionId, RefCounters, is_ref, parse_ref, refs_in
from .language import english_of
from .model import (Bytes, EpochMs, ErrorBody, McpContextId, NonEmptyStr, NonNegInt, PositiveInt, Sha256Hex,
                    ToolName, Uuid, XbotModel)
from .refs import MeasureRef, ObjectRef, Result, Selection


class Usage(XbotModel):
    """Tokens and cost of the model calls of a turn, as the provider reported them."""

    input_tokens: NonNegInt = 0
    cached_input_tokens: NonNegInt = 0
    output_tokens: NonNegInt = 0
    reasoning_tokens: NonNegInt | None = None
    model_calls: NonNegInt = 0
    cost_usd: Annotated[float, Field(ge=0)] | None = None
    priced_by: str | None = None
    models_seen: list[str] = Field(default_factory=list)


class Thread(XbotModel):
    thread_id: Uuid
    installation_id: NonEmptyStr
    user_id: PositiveInt
    handler: Literal["agent"] = "agent"
    state: Literal["open", "closed", "deleted"] = "open"
    title: Annotated[str, Field(max_length=200)] | None = None
    created_at: EpochMs
    last_activity_at: EpochMs
    last_seq: NonNegInt = 0
    running_seq: PositiveInt | None = None
    ref_counters: RefCounters = Field(default_factory=RefCounters)
    condensed_summary: str | None = None
    condensed_upto_seq: NonNegInt | None = None
    bytes_stored: Bytes = 0
    next_seq: NonNegInt = 0


class Turn(XbotModel):
    thread_id: Uuid
    seq: PositiveInt
    state: Literal["running", "done", "cancelled", "error"]
    turn_token: Annotated[str, Field(max_length=80)] | None = None
    request_sha256: Sha256Hex
    channel: Channel
    started_at: EpochMs
    heartbeat_at: EpochMs
    ended_at: EpochMs | None = None
    cancelled_by_seq: PositiveInt | None = None
    cancel_reason: Literal["replaced", "closed", "timeout", "budget"] | None = None
    message_id: Uuid | None = None
    model_calls: NonNegInt = 0
    tool_calls: NonNegInt = 0
    usage: Usage | None = None
    model_profile_id: str | None = None
    error: ErrorBody | None = None
    last_seq_at_start: NonNegInt


class MessageRecord(XbotModel):
    """One row of the messages table: the user's sentence, or the assistant's Message document as sent."""

    message_id: Uuid
    thread_id: Uuid
    seq: PositiveInt
    role: Literal["user", "assistant"]
    text: str | None = None
    message: dict[str, Any] | None = None
    page_context: PageContext | None = None
    answer_to: AnswerToQuestion | None = None
    bindings: list[Binding] | None = None
    condensed: bool = False
    created_at: EpochMs


class QuestionRecord(XbotModel):
    """An open question the assistant asked, with its options (inside the claim), so a click resolves by code."""

    owner_id: str
    question_id: QuestionId
    turn_seq: PositiveInt
    claim: dict[str, Any]
    state: Literal["open", "answered", "superseded"] = "open"
    answered_turn_seq: PositiveInt | None = None
    answer: AnswerToQuestion | None = None


class NgCall(XbotModel):
    """One call to the public API as the trace keeps it: never a key, never a body."""

    method: str
    path: str
    status: int | None = None
    ms: int = 0
    bytes: int = 0


class ToolCall(XbotModel):
    """One tool call as the trace keeps it, before the store numbers it."""

    turn_seq: PositiveInt | None = None
    step: PositiveInt
    tool: ToolName
    args: dict[str, Any]
    ok: bool
    refusal_code: RefusalCode | None = None
    refs_out: list[AnyRefId] = Field(default_factory=list)
    ng_calls: list[NgCall] = Field(default_factory=list)
    answer_bytes: Bytes = 0
    ms: NonNegInt = 0
    at: EpochMs


class ToolCallRecord(ToolCall):
    owner_id: str
    call_seq: PositiveInt


class Connections(XbotModel):
    """How the requests of one model call reached the provider (model-profile.json Connections): over a connection
    opened for them, over one an earlier request left open, or sent once more after a kept one turned out closed."""

    new: NonNegInt = 0
    reused: NonNegInt = 0
    retried: NonNegInt = 0


class ModelCall(XbotModel):
    """One model request as the trace keeps it, before the store numbers it."""

    turn_seq: PositiveInt | None = None
    call_no: PositiveInt
    profile_id: str
    model_reported: str
    usage: Usage
    finish_reason: str
    latency_ms: NonNegInt = 0
    request_sha256: Sha256Hex
    at: EpochMs
    connection: Connections | None = None


class ModelCallRecord(ModelCall):
    owner_id: str
    call_seq: PositiveInt


def _check_key_digest(value: str) -> str:
    if not (16 <= len(value) <= 64 and all(ch in "0123456789abcdef" for ch in value)):
        raise ValueError("a key digest is 16 to 64 lowercase hex characters")
    return value


class ToolContext(XbotModel):
    """The working context of an external MCP client: what its refs live in, owned by user + installation."""

    context_id: McpContextId
    installation_id: NonEmptyStr
    user_id: PositiveInt
    api_key_digest: Annotated[str, AfterValidator(_check_key_digest)]
    implicit: bool
    label: Annotated[str, Field(max_length=120)] | None = None
    client: Client
    created_at: EpochMs
    last_activity_at: EpochMs
    expires_at: EpochMs
    state: Literal["open", "expired", "closed"] = "open"
    ref_counters: RefCounters = Field(default_factory=RefCounters)


@dataclass(frozen=True)
class TurnStart:
    """A turn number handed out, with last_seq as it stood and the turn that was running before (to cancel), if
    any."""

    seq: int
    last_seq_at_start: int
    running_before: int | None


@dataclass
class StoredResult:
    """A result and its bulk data, written together."""

    result: Result
    data: Any


@dataclass
class TurnCommit:
    """Everything one turn writes, in one transaction, under the guard running_seq = seq and
    last_seq = last_seq_at_start."""

    seq: int
    last_seq_at_start: int
    user_message: MessageRecord
    assistant_message: MessageRecord
    object_refs: list[ObjectRef] = field(default_factory=list)
    measure_refs: list[MeasureRef] = field(default_factory=list)
    selections: list[Selection] = field(default_factory=list)
    results: list[StoredResult] = field(default_factory=list)
    questions: list[QuestionRecord] = field(default_factory=list)
    tool_calls: list[ToolCall] = field(default_factory=list)
    model_calls: list[ModelCall] = field(default_factory=list)
    usage: Usage | None = None
    model_profile_id: str | None = None


#: How many of the newest turns the model reads in full; older ones get one line each.
RECENT_TURNS = 3
#: Tools that only find objects or list capabilities; they read no object data.
FINDING_TOOLS = frozenset({"search_objects", "find_by_address", "capabilities", "platforms", "list_topology_types",
                           "search_docs"})
#: Tools that page or pick from what an earlier read already holds; they read nothing new from NG.
PAGE_READERS = frozenset({"read_result", "read_selection", "pick_from_result"})
#: Tools that read the same objects again; like a page, they keep the subject the conversation has.
_SAME_SUBJECT_TOOLS = PAGE_READERS | {"reload_result"}
#: Ways an object counts as the person's own; an editor pick alone never sets the subject (only an answer about it
#: does).
_PERSONS_OWN = ("page", "picked", "corrected", "composer_pick")
#: Origins found by the person's own words (only when the phrase itself is kept).
_BY_WORDS = ("named", "address")
#: One line of a summary is at most this long.
LINE_CHARS = 140
#: The call a subject read is said by is at most this long.
CALL_CHARS = 300


@dataclass(frozen=True)
class ShownResult:
    """A stored result an answer showed, and how far into it the person has seen (through the last row shown, from
    paging or the client's own scroll-reads, whichever reaches further)."""

    result_ref: str
    turn_seq: int
    title: str | None
    shown: int
    total: int
    selection_ref: str | None = None

    @property
    def more(self) -> bool:
        return self.total > self.shown


@dataclass(frozen=True)
class ReadSubject:
    """A read an answer rested on that holds no object or set the person saw, such as a count of a scope."""

    result_ref: str
    tool: str
    reads: dict[str, Any]
    count: int | None = None
    rows_read: bool = True
    #: One of its rows in words, such as "object row"; the plural only ever adds an "s" to "row".
    row: str = "row"

    @property
    def under(self) -> frozenset[str]:
        """The refs it was made under, such as the object whose VMs it counted."""
        return frozenset(refs_in(self.reads))

    def call(self) -> str:
        return one_line(f"{self.tool} {json.dumps(self.reads, ensure_ascii=False)}", CALL_CHARS)

    def said(self) -> str:
        rows = self.row if self.count == 1 else f"{self.row}s"
        size = f"{self.count} {rows}" if self.count is not None else rows
        if self.rows_read:
            return f"what {self.result_ref} read with {self.call()}" + (f" ({size})" if self.count is not None else "")
        return f"the {size} {self.result_ref} counted with {self.call()}"

    def them(self, *, apart: bool = False) -> str | None:
        if not self.rows_read:
            if self.count == 0:
                return None
            return (f"Their rows were not read: \"them\", \"those\", \"their ...\" mean these {self.row}s; list or "
                    f"read them with {self.call()} without count_only, never from a set held from before.")
        return f"\"them\", \"those\", \"their ...\" mean the {self.row}s of {self.result_ref}." if apart else None

    def part(self) -> str | None:
        """Its share of what "them" means beside other things the subject holds; a zero count has none."""
        if self.count == 0:
            return None
        if not self.rows_read:
            return f"the {self.row}s {self.result_ref} counted (list them with {self.call()} without count_only)"
        if self.count is None:
            # a value keeps no rows of its own
            return f"what {self.result_ref} read (make its read again as a list)"
        return f"the {self.row}s of {self.result_ref}"


@dataclass(frozen=True)
class RankedWhole:
    """The whole a ranking answer ranked and the call that ranks it; the rows it showed are its first places."""

    result_ref: str
    shown: int
    total: int
    order: str
    tool: str
    reads: dict[str, Any]
    #: A held set of the whole; without one, only the stored result or the call reaches it.
    selection_ref: str | None = None
    #: Every object and set its claim put in front of the person as those rows.
    named: frozenset[str] = frozenset()
    #: The ranked result itself keeps every row it ranked, in the ranking's order.
    holds_all: bool = False

    def call(self) -> str:
        return one_line(f"{self.tool} {json.dumps(self.reads, ensure_ascii=False)}", CALL_CHARS)

    def ways(self) -> list[str]:
        """The reads that reach every place of the ranking; empty when none does."""
        held = (f"read {self.selection_ref}, which holds them all" if self.selection_ref else
                f"read_result {self.result_ref}, which holds them all in that order" if self.holds_all else "")
        # only a call that orders and cuts its own rows is made again to reach another place
        again = "make that call again with its direction or limit changed" if _ORDER_ARGS & self.reads.keys() else ""
        return [one for one in (held, again) if one]

    def said(self) -> str:
        return (f"the {self.shown} shown are the first {self.shown} of the {self.total} that {self.result_ref} ranked "
                f"({self.order}) with {self.call()}. Another place of that ranking (its other end, a place past the "
                f"{self.shown}) is taken from all {self.total}: {', or '.join(self.ways())}.")


@dataclass(frozen=True)
class Focus:
    """What the conversation is about right now: confirmed (named/picked/shown), choosing (name matches several,
    none picked), or none (nothing settled yet)."""

    state: Literal["confirmed", "choosing", "none"]
    object_refs: tuple[str, ...] = ()
    selection_ref: str | None = None
    #: For a pick, the turn that asked, so what that question named stays current.
    turn_seq: int | None = None
    why: str = ""
    reads: tuple[ReadSubject, ...] = ()

    @property
    def under(self) -> frozenset[str]:
        """The refs its reads were made under, such as the object whose VMs were counted."""
        return frozenset(ref for read in self.reads for ref in read.under)


@dataclass(frozen=True)
class TurnSummary:
    """One committed turn summarized: what was asked, how it ended, and the refs it touched."""

    seq: int
    asked: str
    outcome: Literal["answered", "asked", "not_answered"]
    reason: str | None = None
    said: str = ""
    about: tuple[str, ...] = ()
    #: the turn ended with no answer of the model's at all (R-END), only the chat saying it could not answer
    ended: bool = False


@dataclass(frozen=True)
class WorkingState:
    """What the conversation stands on when turn `turn_seq` starts (see working_state)."""

    turn_seq: int
    focus: Focus
    measure_refs: tuple[str, ...] = ()
    #: The turn those measures were read in; older than the last turn, they are no offer of the last answer.
    measure_turn: int | None = None
    window: str | None = None
    open_question: QuestionRecord | None = None
    shown: tuple[ShownResult, ...] = ()
    turns: tuple[TurnSummary, ...] = ()
    #: The first of the turns read whole; everything last about an earlier turn is older.
    recent_from: int = 1
    #: Object and set refs the person named, picked or opened, or that an answer showed them or ranked.
    visible: frozenset[str] = frozenset()
    #: The newest turn each object or set was found in, answered about or read.
    last_seen: dict[str, int] = field(default_factory=dict)
    #: The objects and the set the subject is, with the members of that set.
    subject_refs: frozenset[str] = frozenset()
    #: What the rankings of the subject's answer ranked, beyond the rows they showed.
    ranked: tuple[RankedWhole, ...] = ()

    @property
    def last(self) -> TurnSummary | None:
        return self.turns[-1] if self.turns else None

    def more_to_show(self) -> tuple[ShownResult, ...]:
        return tuple(one for one in self.shown if one.more)

    def older(self, ref: str) -> int | None:
        """The turn an object or a set was last about, when older than the turns read whole or than the subject's."""
        seen = self.last_seen.get(ref)
        if seen is None:
            return None
        focus = self.focus
        replaced = (focus.state == "confirmed" and focus.turn_seq is not None and seen < focus.turn_seq
                    and ref not in self.subject_refs)
        return seen if seen < self.recent_from or replaced else None


def one_line(text: Any, limit: int = LINE_CHARS) -> str:
    said = " ".join(str(text or "").split())
    return said if len(said) <= limit else said[:limit - 3].rstrip() + "..."


def _unique(values: Iterable[Any]) -> list[Any]:
    return list(dict.fromkeys(value for value in values if value))


def _number(ref: str) -> int:
    parsed = parse_ref(ref)
    return parsed[1] if parsed else 0


@dataclass
class _Turn:
    """One committed turn as its two messages keep it."""

    seq: int
    user: MessageRecord | None = None
    message: dict[str, Any] | None = None

    def claims(self) -> list[dict[str, Any]]:
        return [one for one in (self.message or {}).get("claims") or [] if isinstance(one, dict)]

    def blocks(self) -> list[dict[str, Any]]:
        return [one for one in (self.message or {}).get("blocks") or [] if isinstance(one, dict)]

    def new_reads(self) -> list[dict[str, Any]]:
        """Tool steps that actually read data, excluding pure finds/pages and compose_answer."""
        return [step for step in (self.message or {}).get("trace") or [] if isinstance(step, dict)
                and step.get("kind") == "tool" and step.get("tool")
                and step["tool"] not in FINDING_TOOLS | _SAME_SUBJECT_TOOLS | {"compose_answer"}]


def _turns_of(records: Iterable[MessageRecord], before_seq: int) -> list[_Turn]:
    turns: dict[int, _Turn] = {}
    for record in records:
        if record.seq >= before_seq:
            continue
        turn = turns.setdefault(record.seq, _Turn(record.seq))
        if record.role == "user":
            turn.user = record
        elif isinstance(record.message, dict):
            turn.message = english_of(record.message)
    return [turns[seq] for seq in sorted(turns)]


def _subject_of(claim: dict[str, Any]) -> tuple[list[str], str | None]:
    """The objects and the set a claim is about (its subject), never the other ends it names."""
    subject = claim.get("subject") if isinstance(claim.get("subject"), dict) else {}
    objects = [ref for ref in subject.get("object_refs") or [] if is_ref(ref, "o")]
    selection = subject.get("selection_ref")
    return objects, selection if is_ref(selection, "s") else None


def _options_of(claim: dict[str, Any]) -> tuple[list[str], list[str]]:
    options = [one for one in claim.get("options") or [] if isinstance(one, dict)]
    return ([one["object_ref"] for one in options if is_ref(one.get("object_ref"), "o")],
            [one["selection_ref"] for one in options if is_ref(one.get("selection_ref"), "s")])


def _named_in(claim: dict[str, Any]) -> list[str]:
    """Every object/set ref a claim put in front of the person (subject, relation ends, ranking rows, comparison
    sides, question options)."""
    objects, selection = _subject_of(claim)
    found = objects + [selection] + [claim.get("from_ref"), claim.get("to_ref")]
    found += [row.get("object_ref") for row in claim.get("top") or [] if isinstance(row, dict)]
    found += [side.get("object_ref") for side in claim.get("sides") or [] if isinstance(side, dict)]
    option_objects, option_sets = _options_of(claim)
    return _unique(ref for ref in found + option_objects + option_sets if is_ref(ref, "o", "s"))


def _outcome(turn: _Turn) -> tuple[str, str | None]:
    claims = turn.claims()
    if any(one.get("kind") == "question" for one in claims):
        return "asked", None
    if any(one.get("kind") != "unavailable" and (one.get("verification") or {}).get("passed") for one in claims):
        return "answered", None
    reason = next((str(one["reason_code"]) for one in claims
                   if one.get("kind") == "unavailable" and one.get("reason_code")), None)
    return "not_answered", reason


def _data_refs(block: dict[str, Any]) -> list[tuple[dict[str, Any], int]]:
    """The stored results a block draws, each with how far into it the block shows."""
    config = block.get("config") if isinstance(block.get("config"), dict) else {}
    found: list[tuple[dict[str, Any], int]] = []
    ref = config.get("data_ref")
    if isinstance(ref, dict):
        if block.get("type") == "relations":
            shown = len(block.get("claim_ids") or [])  # one relation is one row of the result
        else:
            offset = config.get("offset")
            start = offset if isinstance(offset, int) and not isinstance(offset, bool) and offset > 0 else 0
            shown = start + len(config.get("rows_inline") or config.get("nodes") or [])
        found.append((ref, shown))
    if isinstance(config.get("items_data_ref"), dict):
        found.append((config["items_data_ref"], 0))  # a histogram counts its objects, it does not list them
    for series in config.get("series") or []:
        if isinstance(series, dict) and isinstance(series.get("data_ref"), dict):
            found.append((series["data_ref"], len(series.get("points_inline") or [])))
    return found


def _shown_refs(turn: _Turn) -> set[str]:
    """The stored results a turn's answer put in front of the person: those its blocks draw and those its verified
    claims rest on."""
    found = {ref.get("ref") for block in turn.blocks() for ref, _shown in _data_refs(block)}
    for claim in turn.claims():
        if (claim.get("verification") or {}).get("passed"):
            found.update((claim.get("source") or {}).get("result_refs") or [])
    return {ref for ref in found if is_ref(ref, "r")}


def _shown_results(turn: _Turn, selection_of: dict[str, str],
                   loaded: Mapping[str, int] | None = None) -> tuple[ShownResult, ...]:
    """How far the newest answer showed each stored result: whichever reaches further of what its blocks drew and
    what the client read on its own (`loaded`)."""
    shown: dict[str, ShownResult] = {}
    for block in turn.blocks():
        for data_ref, count in _data_refs(block):
            ref, total = data_ref.get("ref"), data_ref.get("total")
            if not is_ref(ref, "r") or not isinstance(total, int):
                continue
            read = (loaded or {}).get(ref)
            if isinstance(read, int) and not isinstance(read, bool) and read > count:
                count = min(read, total)
            held = shown.get(ref)
            count = max(count, held.shown) if held is not None else count
            title = held.title if held is not None else (block.get("title") or None)
            shown[ref] = ShownResult(result_ref=ref, turn_seq=turn.seq, title=title, shown=count, total=total,
                                     selection_ref=selection_of.get(ref))
    return tuple(shown.values())


def _asked(turn: _Turn) -> str:
    user = turn.user
    if user is None:
        return "(no words kept)"
    if user.text:
        return one_line(user.text)
    if user.answer_to is not None:
        answer = user.answer_to
        if getattr(answer, "option_id", None):
            return f"(picked option {answer.option_id} of the question {answer.question_id})"
        return f"(answered the question {answer.question_id} in words)"
    return "(no text)"


#: The rules of a part the chat says when the turn itself ended with no answer (compose.base TURN_RULES).
TURN_END_RULES = frozenset({"R-END", "R-MODEL"})


def _summary(turn: _Turn, visible: set[str]) -> TurnSummary:
    outcome, reason = _outcome(turn)
    claims = turn.claims()
    said = one_line(next((one.get("text") for one in claims if one.get("text")), ""))
    read = [ref for step in turn.new_reads() for ref in step.get("refs_in") or [] if ref in visible]
    about = _unique([ref for claim in claims for ref in _named_in(claim)] + read)
    ended = bool(claims) and all(one.get("kind") == "unavailable"
                                 and (one.get("verification") or {}).get("rule") in TURN_END_RULES
                                 for one in claims)
    return TurnSummary(seq=turn.seq, asked=_asked(turn), outcome=outcome, reason=reason, said=said,
                       about=tuple(about), ended=ended)


def turn_summaries(records: Iterable[MessageRecord], *, before_seq: int) -> tuple[TurnSummary, ...]:
    """One summary per turn committed before `before_seq`, oldest first."""
    return tuple(_summary(turn, set()) for turn in _turns_of(records, before_seq))


#: Arguments that say how much of a read is shown, never what it reads.
_HOW_MUCH_ARGS = frozenset({"count_only", "paging"})
#: The shapes of stored results whose rows are what they count.
_ROW_SHAPES = frozenset({"rows", "relations", "hits"})


def _rested_on(claims: Iterable[dict[str, Any]], results: Mapping[str, Result]) -> list[Result]:
    """The stored results these verified claims of an answer rest on, newest first."""
    refs = _unique(ref for claim in claims if claim.get("kind") != "question"
                   and (claim.get("verification") or {}).get("passed") and isinstance(claim.get("source"), dict)
                   for ref in claim["source"].get("result_refs") or [])
    return sorted((results[ref] for ref in refs if ref in results), key=lambda one: -_number(one.ref))


def _read_key(result: Result) -> tuple[str, str]:
    """What a result read, apart from how much of it was shown, so a count and a listing of one scope match."""
    return result.tool, json.dumps({key: value for key, value in result.recipe.args.items()
                                    if key not in _HOW_MUCH_ARGS}, sort_keys=True, default=str)


def _reads_of(results: Iterable[Result]) -> tuple[ReadSubject, ...]:
    """Each read once, the newest of the same read kept, in the order they were made."""
    kept: dict[tuple[str, str], Result] = {}
    for result in results:
        kept.setdefault(_read_key(result), result)
    return tuple(_read_subject(one) for one in sorted(kept.values(), key=lambda one: _number(one.ref)))


def _read_subject(result: Result) -> ReadSubject:
    summary = result.summary if isinstance(result.summary, dict) else {}
    count = summary.get("count")
    if not isinstance(count, int) or isinstance(count, bool):
        count = result.row_count if result.shape in _ROW_SHAPES else None
    rows_read = not (summary.get("count_only") or result.recipe.args.get("count_only"))
    kind = summary.get("row_kind").replace("_", " ") if isinstance(summary.get("row_kind"), str) else ""
    row = kind if kind.endswith(" row") else f"{kind} row".strip()
    return ReadSubject(result_ref=result.ref, tool=result.tool, count=count, rows_read=rows_read, row=row,
                       reads={key: value for key, value in result.recipe.args.items() if key not in _HOW_MUCH_ARGS})


#: Arguments that say which rows of a read come first and how many are kept, never what it reads.
_ORDER_ARGS = frozenset({"ordering"})
#: Row kinds (identity.ROW_KINDS) whose every row is one object, so a set of objects can hold the rows ranked.
_ONE_OBJECT_ROWS = frozenset({"object", "device", "measurement", "properties", "member", "tag_item", "candidate"})


def _unordered_key(tool: str, args: Mapping[str, Any]) -> tuple[str, str]:
    return tool, json.dumps({key: value for key, value in args.items() if key not in _HOW_MUCH_ARGS | _ORDER_ARGS},
                            sort_keys=True, default=str)


def _whole_set(result: Result, total: int, own: Selection | None, selections: Sequence[Selection],
               turn_seq: int) -> str | None:
    """A set cut by a limit misses places of the ranking, so only one holding every one it ranked is its whole."""
    summary = result.summary if isinstance(result.summary, dict) else {}
    # events, alerts or samples read for a set of objects are not its members
    if summary.get("row_kind") not in _ONE_OBJECT_ROWS:
        return None
    read_over = next((one for one in selections if one.ref == result.subject.selection_ref), None)
    if read_over is not None and len(read_over.item_ids) >= total:
        return read_over.ref
    if own is not None and len(own.item_ids) >= total:
        return own.ref
    key = _unordered_key(result.tool, result.recipe.args)
    same = [one for one in selections if one is not own and one.origin.turn_seq <= turn_seq
            and not _ORDER_ARGS & one.recipe.args.keys() and len(one.item_ids) >= total
            and _unordered_key(one.recipe.tool, one.recipe.args) == key]
    return max(same, key=lambda one: _number(one.ref)).ref if same else None


def _ranked_wholes(turn: _Turn, results: Mapping[str, Result], selections: Sequence[Selection],
                   selection_of: Mapping[str, str]) -> tuple[RankedWhole, ...]:
    """What each verified ranking of a turn's answer ranked, when it showed only the top of it."""
    by_ref = {one.ref: one for one in selections}
    found: list[RankedWhole] = []
    for claim in turn.claims():
        if claim.get("kind") != "ranking" or not (claim.get("verification") or {}).get("passed"):
            continue
        shown = len([row for row in claim.get("top") or [] if isinstance(row, dict)])
        total = claim.get("of_total")
        result = next((results[ref] for ref in (claim.get("source") or {}).get("result_refs") or []
                       if ref in results), None)
        if not isinstance(total, int) or isinstance(total, bool) or total <= shown or result is None:
            continue
        objects, selection = _subject_of(claim)
        own = by_ref.get(selection_of[result.ref]) if result.ref in selection_of else None
        whole = _whole_set(result, total, own, selections, turn.seq)
        order = claim["order"].get("label") if isinstance(claim.get("order"), dict) else None
        rows = [row.get("object_ref") for row in claim.get("top") or [] if isinstance(row, dict)]
        ranked = RankedWhole(
            result_ref=result.ref, shown=shown, total=total, order=str(order or "in its order"), tool=result.tool,
            reads={key: value for key, value in result.recipe.args.items() if key not in _HOW_MUCH_ARGS},
            selection_ref=whole, named=frozenset(_unique([*objects, *rows, selection])),
            holds_all=result.row_count >= total)
        if ranked.ways():
            found.append(ranked)
    return tuple(found)


def _focus(turns: list[_Turn], *, turn_seq: int, by_ref: dict[str, ObjectRef], visible: set[str],
           open_question: QuestionRecord | None, results: Mapping[str, Result] | None = None,
           selection_of: Mapping[str, str] | None = None) -> Focus:
    """The current subject, newest turn first: a pick decides it; otherwise the newest turn whose answer or read
    named something already known wins."""

    def picked_in(seq: int, *, or_later: bool = False) -> list[str]:
        return [one.ref for one in by_ref.values() if one.origin.how in ("picked", "corrected")
                and (one.origin.turn_seq >= seq if or_later else one.origin.turn_seq == seq)]

    def asked_in(picked: list[str], before: int) -> int:
        """The turn of the question a pick answered: the newest turn before it that offered what was picked."""
        return next((turn.seq for turn in reversed(turns) if turn.seq < before and any(
            ref in picked for claim in turn.claims() if claim.get("kind") == "question"
            for ref in _options_of(claim)[0])), before)

    now = picked_in(turn_seq, or_later=True)
    if now:
        return Focus("confirmed", tuple(now), None, asked_in(now, turn_seq), "the person picked it for this question")

    def settled(ref: str) -> bool:
        return ref in by_ref and by_ref[ref].status != "candidate"

    def holds(result: Result) -> tuple[str | None, list[str]]:
        """The set and the objects a result holds that the person saw."""
        own = next((ref for ref in ((selection_of or {}).get(result.ref), result.subject.selection_ref)
                    if ref in visible), None)
        return own, [ref for ref in result.subject.object_refs if settled(ref) and ref in visible]

    def rested_about(said_by: list[dict[str, Any]],
                     answer: list[dict[str, Any]]) -> tuple[list[str], list[str], tuple[ReadSubject, ...]]:
        """What the results these claims rest on held, and each scope read no held set of the answer repeats."""
        objects: list[str] = []
        sets: list[str] = []
        scoped: list[Result] = []
        for result in _rested_on(said_by, results or {}):
            own, held = holds(result)
            if own or held:
                objects.extend(held)
                sets.extend([own] if own else [])
            # a lookup keeps the subject, whether or not it was sent a scope
            elif result.subject.scope and result.tool not in FINDING_TOOLS:
                scoped.append(result)
        made = {_read_key(one) for one in _rested_on(answer, results or {}) if any(holds(one))}
        kept = [one for one in scoped if _read_key(one) not in made]
        # a scope read under a held object or set keeps it as what "it" means
        under = [ref for one in kept for ref in refs_in(one.recipe.args) if ref in visible]
        return (_unique(objects + [ref for ref in under if is_ref(ref, "o") and settled(ref)]),
                _unique(sets + [ref for ref in under if is_ref(ref, "s")]), _reads_of(kept))

    for turn in reversed(turns):
        seq = turn.seq
        claims = turn.claims()
        offered = _unique(ref for claim in claims if claim.get("kind") == "question"
                          for ref in _options_of(claim)[0])
        if offered and open_question is not None and open_question.turn_seq == seq:
            return Focus("choosing", tuple(offered), None, seq,
                         f"turn {seq} asked which one is meant and the person has not picked yet")
        outcome, _reason = _outcome(turn)
        why = (f"the answer of turn {seq} was about it" if outcome in ("answered", "asked")
               else f"turn {seq} asked about it and got no answer; that does not change what it is about")
        picked = picked_in(seq)
        subjects = [_subject_of(claim) for claim in claims]
        objects = _unique(ref for found, _set in subjects for ref in found)
        sets = _unique(selection for _found, selection in subjects)
        named = [ref for ref in objects if settled(ref)]
        if picked or named or sets:
            more, more_sets, reads = rested_about([claim for claim, (found, selection) in zip(claims, subjects)
                                                   if not found and not selection], claims)
            chosen = sets + more_sets
            about = tuple(_unique(picked + named + more))
            if not picked:
                return Focus("confirmed", about, chosen[0] if chosen else None, seq, why, reads=reads)
            # a pick's answer is about the picked object and all it would be about had that object been named
            alone = about == tuple(picked) and not chosen and not reads
            return Focus("confirmed", about, chosen[0] if chosen else None, asked_in(picked, seq),
                         f"the person picked it in turn {seq}" if alone else why, reads=reads)
        if objects:
            return Focus("choosing", tuple(objects), None, seq,
                         f"in turn {seq} several objects wore the name and the person has not picked one")
        held, own, rested = rested_about(claims, claims)
        if held or own or rested:
            return Focus("confirmed", tuple(held), own[0] if own else None, seq, why, reads=rested)
        reads = turn.new_reads()
        read = _unique(ref for step in reads for ref in step.get("refs_in") or []
                       if ref in visible and (is_ref(ref, "s") or settled(ref)))
        if read:
            return Focus("confirmed", tuple(ref for ref in read if is_ref(ref, "o")),
                         next((ref for ref in read if is_ref(ref, "s")), None), seq,
                         f"turn {seq} read it for its answer" if outcome == "answered" else
                         f"turn {seq} read it and got no answer; that does not change what it is about")
        if reads:
            said = (f"the answer of turn {seq} was about no object or set" if outcome == "answered" else
                    f"turn {seq} asked about something it did not answer, so no object or set was confirmed")
            return Focus("none", (), None, seq, said)
    page = [one.ref for one in by_ref.values() if one.origin.how == "page" and one.origin.turn_seq >= turn_seq]
    if page:
        return Focus("confirmed", tuple(page), None, turn_seq, "the page the chat was opened from shows it")
    return Focus("none", why="no turn of this conversation has confirmed an object or a set yet")


#: Refusals that say NG failed a read, not that the turn refused it: such a read still read its measure.
_NG_FAILED = frozenset({"timeout", "ng_error", "internal_error"})


def _measures(turns: list[_Turn]) -> tuple[tuple[str, ...], int | None]:
    """The measures of the newest turn that read one, and that turn: its passed claims', else what its reads named
    that ran or that NG failed; a read the turn refused read nothing (agent.loop.answer_measures alike)."""
    for turn in reversed(turns):
        found = _unique(claim.get("measure_ref") for claim in turn.claims()
                        if is_ref(claim.get("measure_ref"), "m", "p")
                        and (claim.get("verification") or {}).get("passed"))
        if not found:
            found = _unique(ref for step in turn.new_reads()
                            if step.get("ok", True) or step.get("refusal_code") in _NG_FAILED
                            for ref in step.get("refs_in") or [] if is_ref(ref, "m", "p"))
        if found:
            return tuple(found), turn.seq
    return (), None


def _window(results: Sequence[Any]) -> str | None:
    best: tuple[int, str] | None = None
    for result in results:
        if (getattr(result, "summary", None) or {}).get("period_binding") is False:
            continue
        window = getattr(result, "window", None)
        if window is None:
            continue
        number = _number(str(getattr(result, "ref", "")))
        if best is None or number > best[0]:
            best = (number, window.label)
    return best[1] if best is not None else None


def working_state(records: Iterable[MessageRecord], *, turn_seq: int, objects: Sequence[ObjectRef] = (),
                  selections: Sequence[Selection] = (), results: Sequence[Result] = (),
                  open_question: QuestionRecord | None = None, recent: int = RECENT_TURNS,
                  loaded: Mapping[str, int] | None = None) -> WorkingState:
    """The working state of a thread as turn `turn_seq` starts: focus, measures, window, and what's visible/shown,
    derived from the committed turns and the refs the thread holds. `loaded` is how far the chat window read each
    stored result on its own, when that reaches further than what an answer's blocks drew."""
    turns = _turns_of(records, turn_seq)
    by_ref = {one.ref: one for one in objects}
    selection_of: dict[str, str] = {}
    for selection in sorted(selections, key=lambda one: _number(one.ref)):
        if selection.result_ref is not None:
            selection_of[selection.result_ref] = selection.ref

    shown_refs: set[str] = set()
    visible: set[str] = set()
    for turn in turns:
        shown_refs |= _shown_refs(turn)
        for claim in turn.claims():
            visible.update(_named_in(claim))
    for obj in objects:
        if obj.origin.how in _PERSONS_OWN or (obj.origin.how in _BY_WORDS and obj.origin.phrase):
            visible.add(obj.ref)
    members: set[str] = set()
    for selection in selections:
        if selection.ref in visible or (selection.result_ref is not None and selection.result_ref in shown_refs):
            visible.add(selection.ref)
            members.update(selection.item_ids)
    visible.update(obj.ref for obj in objects if obj.item_id in members)
    held_results = {one.ref: one for one in results}
    ranked = {turn.seq: _ranked_wholes(turn, held_results, selections, selection_of) for turn in turns}
    # the whole a ranking was cut from is what it answered about, though only its top was shown by name
    visible.update(one.selection_ref for wholes in ranked.values() for one in wholes if one.selection_ref)

    summaries = tuple(_summary(turn, visible) for turn in turns)
    last_seen: dict[str, int] = {obj.ref: obj.origin.turn_seq for obj in objects}
    last_seen.update({one.ref: one.origin.turn_seq for one in selections})
    for summary in summaries:
        for ref in summary.about:
            last_seen[ref] = max(last_seen.get(ref, 0), summary.seq)
    recent_seqs = [turn.seq for turn in turns][-recent:] if recent > 0 else []
    newest = next((turn for turn in reversed(turns) if turn.message is not None), None)
    focus = _focus(turns, turn_seq=turn_seq, by_ref=by_ref, visible=visible, open_question=open_question,
                   results=held_results, selection_of=selection_of)
    subject = set(focus.object_refs) | ({focus.selection_ref} if focus.selection_ref else set())
    of_subject = next((one for one in selections if one.ref == focus.selection_ref), None)
    if of_subject is not None:
        members = set(of_subject.item_ids)
        subject.update(obj.ref for obj in objects if obj.item_id in members)
    asked_in = focus.turn_seq or 0
    # a pick's focus keeps the turn that asked; its rankings are those of the turn the pick was answered in
    answered_in = max((by_ref[ref].origin.turn_seq for ref in focus.object_refs if ref in by_ref
                       and by_ref[ref].origin.how in ("picked", "corrected")
                       and by_ref[ref].origin.turn_seq >= asked_in), default=asked_in)
    answer = ranked.get(answered_in, ()) if focus.state == "confirmed" else ()
    # the cut rankings of one answer are said together or not at all
    of_focus = answer if any(subject & one.named for one in answer) else ()
    subject.update(one.selection_ref for one in of_focus if one.selection_ref)
    measure_refs, measure_turn = _measures(turns)
    return WorkingState(
        turn_seq=turn_seq, focus=focus, measure_refs=measure_refs, measure_turn=measure_turn, window=_window(results),
        open_question=open_question,
        shown=_shown_results(newest, selection_of, loaded) if newest is not None else (), turns=summaries,
        recent_from=recent_seqs[0] if recent_seqs else turn_seq, visible=frozenset(visible), last_seen=last_seen,
        subject_refs=frozenset(subject), ranked=of_focus)
