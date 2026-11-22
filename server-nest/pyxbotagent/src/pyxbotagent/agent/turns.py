"""Turn lifecycle on top of the Store interface: one turn per thread runs at a time, a new turn cancels the
running one, and a turn's writes are buffered and committed in one shot at the end under the store's guard."""

from __future__ import annotations

import contextlib
import contextvars
import copy
import logging
import threading
import time
import weakref
from dataclasses import dataclass, field
from typing import Any, Callable, Iterator, Union

from ..compose.plain import UNSAID, plain
from ..core import schemas
from ..core.ask import AskRequest
from ..core.catalog_api import Catalog
from ..core.clock import Clock, system_clock
from ..core.config import Retention
from ..core.context import CallContext, Owner, owner_of, request_digest
from ..core.errors import HarnessError, Refusal
from ..core.ids import new_uuid, parse_ref
from ..core.model import MESSAGE_CONTRACT, ErrorBody, check_uuid
from ..core.protocols import Store, ToolCtx
from ..core.refs import HOUR_MS, MeasureRef, ObjectRef, Result, Selection, data_state_of
from ..core.stop import StopSignal, stop_with
from ..core.threads import (MessageRecord, ModelCall, ModelCallRecord, QuestionRecord, StoredResult, Thread, ToolCall,
                            ToolCallRecord, Turn, TurnCommit, Usage)

#: Said for a failed turn whose error could not be put in plain words; the turn kept no answer to point at.
FAILED_UNSAID = "This turn failed; nothing from it was kept."
LOG = logging.getLogger("pyxbotagent.turns")

#: Default turn time limit when the caller gives none (GPT-4.1's turn length).
TURN_TIMEOUT_S = 90.0
#: Hard cap on any turn's limit; Nest's own wait exceeds this plus COMMIT_GRACE_S, so a turn always ends here first.
LONGEST_TURN_S = 240.0
#: How long a new turn waits for the work of the turn it replaced to stop before it goes on anyway.
REPLACE_WAIT_S = 2.0
#: How long an answer already being written may take past the time limit before the caller stops waiting for it.
COMMIT_GRACE_S = 10.0

STOP_REASONS = ("replaced", "closed", "timeout", "budget")

_STOPPED_CODE = {"replaced": "cancelled", "closed": "cancelled", "timeout": "timeout", "budget": "budget_exceeded"}

#: What a person following the turn reads first: the turn has started and its question is being read.
UNDERSTANDING = "Understanding the question…"
#: The longest step a status event says (stream-event.json).
STATUS_NOTE_MAX = 200


def _stopped_sentence(reason: str | None, by_seq: int | None, limit_s: float | None) -> str:
    if reason == "replaced":
        newer = f" (turn {by_seq})" if by_seq else ""
        return f"A newer question in this conversation{newer} replaced this one before it was answered."
    if reason == "closed":
        return "The conversation was closed before this question was answered."
    if reason == "timeout":
        limit = f" of {limit_s:g} seconds" if limit_s else ""
        return f"This question ran past the time limit{limit} and was stopped."
    if reason == "budget":
        return "This question used up what one turn may spend and was stopped."
    return "This question was stopped before it was answered."


def ended_message(*, thread_id: str, turn_seq: int, state: str, error: ErrorBody, created_at: int,
                  turn_ms: int | None = None, trace: list[dict[str, Any]] | None = None,
                  message_id: str | None = None) -> dict[str, Any]:
    """Message document for a turn that ended with no answer (error or cancelled)."""
    if state not in ("error", "cancelled"):
        raise ValueError("a turn ends without an answer only in error or cancelled")
    return {
        "schema_version": MESSAGE_CONTRACT, "id": message_id or new_uuid(), "thread_id": thread_id,
        "turn_seq": turn_seq, "role": "assistant", "state": state, "handler": "agent", "created_at": created_at,
        "blocks": [], "claims": [], "trace": list(trace or []), "usage": None, "standing": None,
        "error": error.to_json(), "turn_ms": turn_ms,
    }


def cancelled_message(*, thread_id: str, turn_seq: int, reason: str | None, by_seq: int | None, created_at: int,
                      turn_ms: int | None = None, limit_s: float | None = None,
                      message_id: str | None = None) -> dict[str, Any]:
    """The Message of a turn that was stopped: why (replaced, closed, timeout, budget) and by which turn."""
    code = _STOPPED_CODE.get(reason or "", "cancelled")
    said = _stopped_sentence(reason, by_seq, limit_s) + " Nothing from it was kept."
    step = {"step": 1, "kind": "cancel", "tool": None, "summary": said[:300], "refs_in": [], "refs_out": [],
            "ms": turn_ms or 0, "ok": False, "refusal_code": code}
    return ended_message(thread_id=thread_id, turn_seq=turn_seq, state="cancelled", created_at=created_at,
                         turn_ms=turn_ms, trace=[step], message_id=message_id,
                         error=ErrorBody(code=code, message=said, detail={"reason": reason, "by_turn_seq": by_seq}))


def error_message(*, thread_id: str, turn_seq: int, error: ErrorBody, created_at: int,
                  turn_ms: int | None = None, message_id: str | None = None) -> dict[str, Any]:
    return ended_message(thread_id=thread_id, turn_seq=turn_seq, state="error", error=error, created_at=created_at,
                         turn_ms=turn_ms, message_id=message_id)


@dataclass
class TurnOutput:
    """What a turn's work returns: the message plus usage/profile to record (a plain dict is also accepted)."""

    message: dict[str, Any]
    usage: Usage | None = None
    model_profile_id: str | None = None


class TurnStopped(Exception):
    """Raised once a turn is stopped; the caller already has its answer, so the work just leaves."""

    def __init__(self, reason: str) -> None:
        super().__init__(f"the turn was stopped ({reason})")
        self.reason = reason


def _ref_number(ref: str) -> int:
    parsed = parse_ref(ref)
    return parsed[1] if parsed else 0


def _copy(value: Any) -> Any:
    return value.model_copy(deep=True) if hasattr(value, "model_copy") else copy.deepcopy(value)


class TurnBuffer:
    """The store as this turn's tools see it (RefStore). Writes are buffered until commit; ref numbers are still
    allocated immediately, so a cancelled turn's numbers are never reused."""

    def __init__(self, durable: Store, ctx: CallContext, *, seq: int, clock: Clock, result_data_hours: int,
                 stopped: Callable[[], str | None] = lambda: None) -> None:
        self._durable = durable
        self._owner: Owner = owner_of(ctx)
        self._seq = seq
        self._clock = clock
        self._hours = result_data_hours
        self._stopped = stopped
        self._lock = threading.RLock()
        self._sealed = False
        self._objects: dict[str, ObjectRef] = {}
        self._measures: dict[str, MeasureRef] = {}
        self._selections: dict[str, Selection] = {}
        self._results: dict[str, Result] = {}
        self._data: dict[str, Any] = {}
        self._questions: dict[str, QuestionRecord] = {}
        self._tool_calls: list[ToolCall] = []
        self._model_calls: list[ModelCall] = []
        self._tool_base: int | None = None
        self._model_base: int | None = None


    def _mine(self, ctx: CallContext) -> None:
        if owner_of(ctx) != self._owner:
            raise Refusal("ref_not_in_context", "That belongs to another thread, tool context or user than this turn.")

    def _writable(self, ctx: CallContext) -> None:
        self._mine(ctx)
        reason = self._stopped()
        if reason is not None:
            raise Refusal("cancelled", f"This turn was stopped ({reason}); nothing more is kept from it.")
        if self._sealed:
            raise RuntimeError("the turn has ended; its buffer takes no more writes")

    def _held(self, table: dict[str, Any], ctx: CallContext, ref: str) -> Any:
        self._mine(ctx)
        with self._lock:
            found = table.get(ref)
            return _copy(found) if found is not None else None

    def _merged(self, stored: list[Any], table: dict[str, Any]) -> list[Any]:
        by_ref = {one.ref: one for one in stored}
        with self._lock:
            by_ref.update({ref: _copy(one) for ref, one in table.items()})
        return [by_ref[ref] for ref in sorted(by_ref, key=_ref_number)]

    def allocate_ref(self, ctx: CallContext, kind: str) -> str:
        self._writable(ctx)
        return self._durable.allocate_ref(ctx, kind)

    def put_object_ref(self, ctx: CallContext, ref: ObjectRef) -> None:
        self._writable(ctx)
        with self._lock:
            self._objects[ref.ref] = _copy(ref)

    def get_object_ref(self, ctx: CallContext, ref: str) -> ObjectRef:
        held = self._held(self._objects, ctx, ref)
        return held if held is not None else self._durable.get_object_ref(ctx, ref)

    def object_refs_for_item(self, ctx: CallContext, item_id: str) -> list[ObjectRef]:
        return [one for one in self.list_object_refs(ctx) if one.item_id == item_id]

    def list_object_refs(self, ctx: CallContext) -> list[ObjectRef]:
        self._mine(ctx)
        return self._merged(self._durable.list_object_refs(ctx), self._objects)

    def put_measure_ref(self, ctx: CallContext, ref: MeasureRef) -> None:
        self._writable(ctx)
        with self._lock:
            self._measures[ref.ref] = _copy(ref)

    def get_measure_ref(self, ctx: CallContext, ref: str) -> MeasureRef:
        held = self._held(self._measures, ctx, ref)
        return held if held is not None else self._durable.get_measure_ref(ctx, ref)

    def list_measure_refs(self, ctx: CallContext) -> list[MeasureRef]:
        self._mine(ctx)
        return self._merged(self._durable.list_measure_refs(ctx), self._measures)

    def put_selection(self, ctx: CallContext, selection: Selection) -> None:
        self._writable(ctx)
        with self._lock:
            self._selections[selection.ref] = _copy(selection)

    def get_selection(self, ctx: CallContext, ref: str) -> Selection:
        held = self._held(self._selections, ctx, ref)
        return held if held is not None else self._durable.get_selection(ctx, ref)

    def list_selections(self, ctx: CallContext) -> list[Selection]:
        self._mine(ctx)
        return self._merged(self._durable.list_selections(ctx), self._selections)

    def put_result(self, ctx: CallContext, result: Result, data: Any) -> Result:
        """Buffers a result and its data, stamped as the store would; the store re-stamps it at commit."""
        self._writable(ctx)
        stamped = _copy(result)
        stamped.data = data_state_of(data, now_ms=self._clock(), hours=self._hours)
        with self._lock:
            self._results[stamped.ref] = stamped
            self._data[stamped.ref] = copy.deepcopy(data)
            return _copy(stamped)

    def get_result(self, ctx: CallContext, ref: str) -> Result:
        held = self._held(self._results, ctx, ref)
        return held if held is not None else self._durable.get_result(ctx, ref)

    def read_result_data(self, ctx: CallContext, ref: str) -> Any:
        self._mine(ctx)
        with self._lock:
            if ref in self._results:
                now = self._clock()
                state = self._results[ref].data
                state.last_read_at = now
                state.expires_at = now + self._hours * HOUR_MS
                return copy.deepcopy(self._data[ref])
        return self._durable.read_result_data(ctx, ref)

    def list_results(self, ctx: CallContext) -> list[Result]:
        self._mine(ctx)
        return self._merged(self._durable.list_results(ctx), self._results)

    def thread_messages(self, ctx: CallContext) -> list[MessageRecord]:
        """Messages committed by earlier turns of this thread, oldest first."""
        self._mine(ctx)
        return [one for one in self._durable.list_messages(ctx) if one.seq < self._seq]

    def rows_read(self, ctx: CallContext) -> dict[str, int]:
        """How far the chat window has read each result on its own; empty if the store doesn't track it."""
        self._mine(ctx)
        noted = getattr(self._durable, "rows_read", None)
        return dict(noted(ctx)) if callable(noted) else {}

    def refs_kept(self, ctx: CallContext) -> set[str]:
        """Objects and selections written so far this turn."""
        self._mine(ctx)
        with self._lock:
            return set(self._objects) | set(self._selections)

    def note_window(self, ctx: CallContext, ref: str, note: str | None, *,
                    period_binding: bool | None = None) -> bool:
        """Keep a read's assumption note and whether its period may stand for a later turn."""
        self._writable(ctx)
        with self._lock:
            held = self._results.get(ref)
            if held is None:
                return False
            changed = False
            if period_binding is not None:
                changed = held.summary.get("period_binding") is not period_binding
                held.summary["period_binding"] = period_binding
            if note is not None and held.window is not None and held.window.note is None:
                held.window.note = note
                if held.recipe.window is not None and held.recipe.window.note is None:
                    held.recipe.window.note = note
                changed = True
            return changed

    def put_question(self, ctx: CallContext, question: QuestionRecord) -> None:
        self._writable(ctx)
        if question.owner_id != self._owner.id:
            raise ValueError(f"question {question.question_id} names owner {question.owner_id}, not {self._owner.id}")
        with self._lock:
            self._questions[question.question_id] = _copy(question)

    def get_question(self, ctx: CallContext, question_id: str) -> QuestionRecord:
        held = self._held(self._questions, ctx, question_id)
        return held if held is not None else self._durable.get_question(ctx, question_id)

    def _count(self, ctx: CallContext, lister: str) -> int:
        listed = getattr(self._durable, lister, None)
        return len(listed(ctx)) if callable(listed) else 0

    def record_tool_call(self, ctx: CallContext, call: ToolCall) -> ToolCallRecord:
        """Keep a tool call for the commit; its number follows the calls the thread already holds."""
        self._writable(ctx)
        kept = call if call.turn_seq is not None else call.model_copy(update={"turn_seq": self._seq})
        with self._lock:
            if self._tool_base is None:
                self._tool_base = self._count(ctx, "list_tool_calls")
            self._tool_calls.append(_copy(kept))
            number = self._tool_base + len(self._tool_calls)
        return ToolCallRecord(**kept.model_dump(), owner_id=self._owner.id, call_seq=number)

    def record_model_call(self, ctx: CallContext, call: ModelCall) -> ModelCallRecord:
        self._writable(ctx)
        kept = call if call.turn_seq is not None else call.model_copy(update={"turn_seq": self._seq})
        with self._lock:
            if self._model_base is None:
                self._model_base = self._count(ctx, "list_model_calls")
            self._model_calls.append(_copy(kept))
            number = self._model_base + len(self._model_calls)
        return ModelCallRecord(**kept.model_dump(), owner_id=self._owner.id, call_seq=number)

    def to_commit(self, *, last_seq_at_start: int, user_message: MessageRecord, assistant_message: MessageRecord,
                  usage: Usage | None = None, model_profile_id: str | None = None) -> TurnCommit:
        """Everything the turn wrote, as the one commit the store makes of it."""
        with self._lock:
            return TurnCommit(
                seq=self._seq, last_seq_at_start=last_seq_at_start, user_message=user_message,
                assistant_message=assistant_message,
                object_refs=[_copy(one) for one in self._objects.values()],
                measure_refs=[_copy(one) for one in self._measures.values()],
                selections=[_copy(one) for one in self._selections.values()],
                results=[StoredResult(result=_copy(one), data=copy.deepcopy(self._data[ref]))
                         for ref, one in self._results.items()],
                questions=[_copy(one) for one in self._questions.values()],
                tool_calls=[_copy(one) for one in self._tool_calls],
                model_calls=[_copy(one) for one in self._model_calls],
                usage=_copy(usage) if usage is not None else None, model_profile_id=model_profile_id,
            )

    def seal(self) -> None:
        """The turn has ended: forget what was held and take no more writes."""
        with self._lock:
            self._sealed = True
            for table in (self._objects, self._measures, self._selections, self._results, self._data,
                          self._questions):
                table.clear()
            self._tool_calls.clear()
            self._model_calls.clear()


EventListener = Callable[[dict[str, Any]], None]


class TurnEvents:
    """Ordered per-turn events (stream-event.json); a late listener is replayed from the first event."""

    def __init__(self, *, thread_id: str, turn_seq: int, turn_token: str | None, clock: Clock) -> None:
        self._base = {"thread_id": thread_id, "turn_seq": turn_seq, "turn_token": turn_token}
        self._clock = clock
        self._lock = threading.Lock()
        self._sent: list[dict[str, Any]] = []
        self._listeners: list[EventListener] = []

    def emit(self, event: str, **fields: Any) -> dict[str, Any]:
        with self._lock:
            one = {"seq": len(self._sent) + 1, "at": int(self._clock()), **self._base, "event": event, **fields}
            self._sent.append(one)
            for listener in self._listeners:
                _tell(listener, one)
            return one

    def listen(self, listener: EventListener) -> None:
        with self._lock:
            for one in self._sent:
                _tell(listener, one)
            self._listeners.append(listener)

    def unlisten(self, listener: EventListener) -> int:
        """Stop telling `listener`; answers how many listeners are left."""
        with self._lock:
            self._listeners = [one for one in self._listeners if one is not listener]
            return len(self._listeners)

    def sent(self) -> list[dict[str, Any]]:
        with self._lock:
            return [dict(one) for one in self._sent]


def _tell(listener: EventListener, event: dict[str, Any]) -> None:
    try:
        listener(dict(event))
    except Exception:  # noqa: BLE001 - whoever listens cannot break the turn
        LOG.exception("a listener of turn %s failed on its %s event", event.get("turn_seq"), event.get("event"))


class TurnWatch:
    """How a caller follows a running turn: on_event() gets each event, leave() says the caller is gone."""

    def __init__(self, on_event: EventListener) -> None:
        self.on_event = on_event
        self._lock = threading.Lock()
        self._on_leave: Callable[[], None] | None = None
        self._left = False

    def left(self) -> bool:
        with self._lock:
            return self._left

    def leave(self) -> None:
        """Caller is gone; if it was the last follower of a still-running turn, that turn is stopped. Idempotent."""
        with self._lock:
            if self._left:
                return
            self._left = True
            on_leave, self._on_leave = self._on_leave, None
        if on_leave is not None:
            on_leave()

    def _tie(self, on_leave: Callable[[], None] | None) -> None:
        with self._lock:
            gone_already = self._left and on_leave is not None
            self._on_leave = None if self._left else on_leave
        if gone_already:
            on_leave()


class TurnProgress:
    """One status event per step, while a turn's work runs."""

    def __init__(self, live: "_Live | None") -> None:
        self._live = live

    def step(self, phase: str, note: str, *, tool: str | None = None) -> None:
        live = self._live
        if live is None or not live.running():
            return
        said = " ".join(str(note or "").split())
        if len(said) > STATUS_NOTE_MAX:
            said = said[:STATUS_NOTE_MAX - 1].rstrip() + "…"
        live.events.emit("status", phase=phase, tool=tool, note=said or None, ms=live.elapsed_ms())


_NO_PROGRESS = TurnProgress(None)
#: The watch of the caller of TurnBook.run, in the caller's thread.
_WATCH: contextvars.ContextVar[TurnWatch | None] = contextvars.ContextVar("pyxbotagent_turn_watch", default=None)
#: The progress of the turn whose work runs in this thread.
_PROGRESS: contextvars.ContextVar[TurnProgress] = contextvars.ContextVar("pyxbotagent_turn_progress",
                                                                          default=_NO_PROGRESS)


@contextlib.contextmanager
def following(watch: TurnWatch) -> Iterator[TurnWatch]:
    """Follow the turn that TurnBook.run starts or joins inside this block, with `watch`."""
    token = _WATCH.set(watch)
    try:
        yield watch
    finally:
        _WATCH.reset(token)


def turn_progress() -> TurnProgress:
    """Progress of the turn running in this thread (a no-op outside one)."""
    return _PROGRESS.get()


class _Live:
    """One turn running in this process. Phase moves once (running -> stopped or ending); whichever happens first
    decides how the turn ends."""

    def __init__(self, *, thread_id: str, seq: int, timeout_s: float, clock: Clock,
                 turn_token: str | None = None) -> None:
        self.thread_id = thread_id
        self.seq = seq
        self.timeout_s = timeout_s
        self.clock = clock
        self.started = time.monotonic()
        self.deadline = self.started + timeout_s
        self.cond = threading.Condition()
        self.phase = "running"
        self.stop_reason: str | None = None
        self.outcome: dict[str, Any] | None = None
        self.harness_error: BaseException | None = None
        self.worker_done = threading.Event()
        #: The id of the message this turn ends with, whichever way it ends.
        self.message_id = new_uuid()
        self.events = TurnEvents(thread_id=thread_id, turn_seq=seq, turn_token=turn_token, clock=clock)
        #: Callers waiting on this turn's answer; it's abandoned only once this set is empty.
        self.followers: set[object] = set()
        #: Releases whatever the work is waiting on (e.g. a model call) when the turn stops.
        self.signal = StopSignal()

    def elapsed_ms(self) -> int:
        return int((time.monotonic() - self.started) * 1000)

    def running(self) -> bool:
        with self.cond:
            return self.phase == "running"

    def stopped(self) -> str | None:
        with self.cond:
            return self.stop_reason if self.phase == "stopped" else None

    def stop(self, reason: str, by_seq: int | None) -> bool:
        """Stop a running turn (marks it cancelled); False if already stopped/ending. Releases whatever the work
        was waiting on."""
        with self.cond:
            if self.phase != "running":
                return False
            self.phase = "stopped"
            self.stop_reason = reason
            self.outcome = cancelled_message(thread_id=self.thread_id, turn_seq=self.seq, reason=reason,
                                             by_seq=by_seq, created_at=self.clock(), turn_ms=self.elapsed_ms(),
                                             limit_s=self.timeout_s, message_id=self.message_id)
            self.cond.notify_all()
        self.signal.stop()
        return True

    def ending(self) -> bool:
        with self.cond:
            return self.phase == "ending"

    def claim_end(self) -> bool:
        """Claim the right to end the turn (nobody can stop it after); False if it was already stopped."""
        with self.cond:
            if self.phase != "running":
                return False
            self.phase = "ending"
            return True

    def settle(self, message: dict[str, Any]) -> None:
        with self.cond:
            if self.outcome is None:
                self.outcome = message
            self.cond.notify_all()

    def wait(self, timeout_s: float) -> dict[str, Any] | None:
        with self.cond:
            self.cond.wait_for(lambda: self.outcome is not None, timeout=max(0.0, timeout_s))
            return self.outcome


@dataclass
class TurnHandle:
    """One running turn as its work sees it: `store` is the turn's buffer (hand it to tools, not `durable`);
    check `raise_if_stopped()` between steps."""

    request: AskRequest
    ctx: CallContext
    seq: int
    last_seq_at_start: int
    replaced_seq: int | None
    thread: Thread
    store: TurnBuffer
    durable: Store
    clock: Clock
    _live: _Live = field(repr=False)
    #: For a click-only turn: the sentence the question was about, set once the work resolves which question it
    #: answers.
    said_before: str | None = None

    @property
    def sentence(self) -> str | None:
        """Words the tools read: this turn's message, or (for a click) the sentence the question was about - e.g.
        "CPU of db01 today?" still supplies "today" after clicking db01."""
        return self.request.message or self.said_before or None

    @property
    def message_id(self) -> str:
        """Message id this turn ends with (named by its accepted event)."""
        return self._live.message_id

    def stop_reason(self) -> str | None:
        return self._live.stopped()

    def raise_if_stopped(self) -> None:
        reason = self._live.stopped()
        if reason is not None:
            raise TurnStopped(reason)

    def remaining_s(self) -> float:
        """Seconds left before the turn's time limit."""
        return max(0.0, self._live.deadline - time.monotonic())

    def elapsed_ms(self) -> int:
        return self._live.elapsed_ms()

    def tool_ctx(self, catalog: Catalog) -> ToolCtx:
        """What a tool of this turn receives beside its arguments."""
        return ToolCtx(call=self.ctx, sentence=self.sentence, catalog=catalog, now=self.clock)


TurnWork = Callable[[TurnHandle], Union[TurnOutput, dict]]


class TurnBook:
    """Turns of one store in this process; must be one book per store+process (see book_for) so a new turn can
    find the running one to cancel."""

    def __init__(self, store: Store, *, clock: Clock = system_clock, turn_timeout_s: float = TURN_TIMEOUT_S,
                 replace_wait_s: float = REPLACE_WAIT_S, commit_grace_s: float = COMMIT_GRACE_S,
                 result_data_hours: int | None = None) -> None:
        if turn_timeout_s <= 0:
            raise ValueError("a turn needs a time limit above zero")
        self.store = store
        self.clock = clock
        self.turn_timeout_s = float(turn_timeout_s)
        self.replace_wait_s = float(replace_wait_s)
        self.commit_grace_s = float(commit_grace_s)
        if result_data_hours is None:
            retention = getattr(store, "retention", None)
            result_data_hours = (retention.result_data_hours if isinstance(retention, Retention)
                                 else Retention().result_data_hours)
        self.result_data_hours = int(result_data_hours)
        # one lock covers start/stop so a turn is never seen half-started or half-stopped
        self._lock = threading.RLock()
        self._lives: dict[tuple[str, str], dict[int, _Live]] = {}

    def run(self, request: AskRequest, work: TurnWork, *, turn_timeout_s: float | None = None) -> dict[str, Any]:
        """Run one turn and return its Message. `turn_timeout_s` overrides the book's default, capped at
        LONGEST_TURN_S. Raises Refusal only before a turn exists; after that every outcome is a Message."""
        limit_s = self._limit_of(turn_timeout_s)
        ctx = request.context
        owner = owner_of(ctx)
        if owner.kind != "thread":
            raise Refusal("context_invalid", "A turn belongs to a chat thread; this context names a tool context.")
        thread = self.store.open_thread(ctx)
        digest = request_digest(request.message, request.answer_to, request.bindings)
        token = request.turn_token or None
        key = (owner.installation_id, owner.id)
        watch = _WATCH.get()

        joined: _Live | None = None
        follower = object()
        with self._lock:
            prior = self.store.find_turn(ctx, token) if token else None
            if prior is not None and prior.request_sha256 != digest:
                raise Refusal("malformed_request", "This turn token was already used for another question; a new "
                                                   "question needs a new turn token.")
            if prior is not None:
                same = self._same_turn(ctx, key, prior)
                if isinstance(same, dict):
                    return same
                joined = same
            if joined is None:
                start = self.store.begin_turn(ctx, turn_token=token, request_sha256=digest)
                live = _Live(thread_id=owner.id, seq=start.seq, timeout_s=limit_s, clock=self.clock,
                             turn_token=token)
                older = self._register(key, live)
                if start.running_before is not None:
                    # Even if this fails the old turn cannot commit any more: the guard wants running_seq unchanged.
                    self._cancel_in_store(ctx, start.running_before, by_seq=start.seq, reason="replaced")
                replaced = [one for one in older if one.stop("replaced", start.seq)]
            # Register before another caller can join and leave this same turn.
            (joined if joined is not None else live).followers.add(follower)

        if joined is not None:
            # the same request again while its turn runs: it follows the turn from its first event
            return self._followed(ctx, joined, watch, follower)

        live.events.emit("accepted", message_id=live.message_id, cancelled_turn_seq=start.running_before)
        live.events.emit("status", phase="reading", tool=None, note=UNDERSTANDING, ms=live.elapsed_ms())
        turn_ctx = ctx.with_turn(start.seq)
        buffer = TurnBuffer(self.store, turn_ctx, seq=start.seq, clock=self.clock,
                            result_data_hours=self.result_data_hours, stopped=live.stopped)
        handle = TurnHandle(request=request, ctx=turn_ctx, seq=start.seq, last_seq_at_start=start.last_seq_at_start,
                            replaced_seq=start.running_before, thread=thread, store=buffer, durable=self.store,
                            clock=self.clock, _live=live)
        worker = threading.Thread(target=self._work, args=(handle, work, key, replaced), daemon=True,
                                  name=f"pyxbotagent-turn-{owner.id[:8]}-{start.seq}")
        worker.start()
        return self._followed(ctx, live, watch, follower)

    def _limit_of(self, turn_timeout_s: float | None) -> float:
        """Turn's own limit if given (capped to LONGEST_TURN_S), else the book's default."""
        if turn_timeout_s is None:
            return self.turn_timeout_s
        if turn_timeout_s <= 0:
            raise ValueError("a turn needs a time limit above zero")
        if turn_timeout_s > LONGEST_TURN_S:
            LOG.warning("a turn asked for %.0f s; it runs for %.0f s at most", turn_timeout_s, LONGEST_TURN_S)
        return min(float(turn_timeout_s), LONGEST_TURN_S)

    def _followed(self, ctx: CallContext, live: _Live, watch: TurnWatch | None, follower: object) -> dict[str, Any]:
        """Wait for the turn's answer; a watch also streams events meanwhile. Every waiting caller is a follower."""
        if watch is None:
            try:
                return self._await(ctx, live)
            finally:
                with self._lock:
                    live.followers.discard(follower)
        listener = watch.on_event
        live.events.listen(listener)
        watch._tie(lambda: self._left(ctx, live, listener, follower))
        try:
            return self._await(ctx, live)
        finally:
            watch._tie(None)
            live.events.unlisten(listener)
            with self._lock:
                live.followers.discard(follower)

    def _left(self, ctx: CallContext, live: _Live, listener: EventListener, follower: object) -> None:
        """A follower left; if it was the last one and the turn still runs, stop it as closed (store first, so a
        racing commit is refused by the guard)."""
        live.events.unlisten(listener)
        with self._lock:
            live.followers.discard(follower)
            if live.followers:
                return
            if live.running():
                self._cancel_in_store(ctx, live.seq, by_seq=None, reason="closed")
                live.stop("closed", None)

    def cancel_running(self, ctx: CallContext, *, reason: str = "closed") -> list[int]:
        """Stop the turn running in a thread; returns the seqs stopped."""
        if reason not in STOP_REASONS:
            raise ValueError(f"{reason!r} is not a reason to stop a turn")
        owner = owner_of(ctx)
        key = (owner.installation_id, owner.id)
        stopped: list[int] = []
        with self._lock:
            thread = self.store.get_thread(ctx)
            if thread is not None and thread.running_seq is not None:
                if self._cancel_in_store(ctx, thread.running_seq, by_seq=None, reason=reason):
                    stopped.append(thread.running_seq)
            for live in list(self._lives.get(key, {}).values()):
                if live.stop(reason, None) and live.seq not in stopped:
                    stopped.append(live.seq)
        return sorted(stopped)

    def _same_turn(self, ctx: CallContext, key: tuple[str, str], prior: Turn) -> dict[str, Any] | _Live | None:
        """What a repeated request (same turn token) gets: the stored answer, the running turn to join, or None if
        it was lost to a restart (then it runs again as new)."""
        now = self.clock()
        if prior.state == "done":
            return self._stored_answer(ctx, prior)
        if prior.state == "running":
            live = self._lives.get(key, {}).get(prior.seq)
            if live is not None:
                return live
            # nothing in this process runs it (service restarted); end it as an error, request starts over
            self.store.end_turn(ctx, prior.seq, state="error", error=ErrorBody(
                code="internal_error", message="The service stopped while this turn was running; it was asked again."))
            return None
        if prior.state == "cancelled":
            # the limit that turn ran with was its model's and is not kept, so its number is not said
            return cancelled_message(thread_id=prior.thread_id, turn_seq=prior.seq, reason=prior.cancel_reason,
                                     by_seq=prior.cancelled_by_seq, created_at=now)
        error = prior.error or ErrorBody(code="internal_error", message="This turn failed; nothing from it was kept.")
        return error_message(thread_id=prior.thread_id, turn_seq=prior.seq, error=error, created_at=now)

    def _stored_answer(self, ctx: CallContext, prior: Turn) -> dict[str, Any]:
        for record in self.store.list_messages(ctx, after_seq=prior.seq - 1):
            if record.seq == prior.seq and record.role == "assistant" and record.message is not None:
                return copy.deepcopy(record.message)
        return error_message(thread_id=prior.thread_id, turn_seq=prior.seq, created_at=self.clock(),
                             error=ErrorBody(code="internal_error",
                                             message="This turn finished, but its answer is no longer held."))

    def _cancel_in_store(self, ctx: CallContext, seq: int, *, by_seq: int | None, reason: str) -> bool:
        try:
            return self.store.cancel_turn(ctx, seq, by_seq=by_seq, reason=reason)
        except Exception:  # noqa: BLE001 - the in-process stop still happens, and the commit guard still holds
            LOG.exception("turn %s could not be marked cancelled (%s)", seq, reason)
            return False

    def _register(self, key: tuple[str, str], live: _Live) -> list[_Live]:
        lives = self._lives.setdefault(key, {})
        older = [one for seq, one in lives.items() if seq < live.seq]
        lives[live.seq] = live
        return older

    def _unregister(self, key: tuple[str, str], live: _Live) -> None:
        with self._lock:
            lives = self._lives.get(key)
            if lives is not None and lives.get(live.seq) is live:
                del lives[live.seq]
                if not lives:
                    del self._lives[key]

    def _await(self, ctx: CallContext, live: _Live) -> dict[str, Any]:
        outcome = live.wait(live.deadline - time.monotonic())
        if outcome is None:
            with self._lock:
                if live.running():
                    # the store first: if the work gets to its commit meanwhile, the guard refuses it
                    self._cancel_in_store(ctx, live.seq, by_seq=None, reason="timeout")
                    live.stop("timeout", None)
            outcome = live.wait(self.commit_grace_s)
        if live.harness_error is not None:
            raise live.harness_error
        if outcome is None:
            return error_message(thread_id=live.thread_id, turn_seq=live.seq, created_at=self.clock(),
                                 turn_ms=live.elapsed_ms(), message_id=live.message_id,
                                 error=ErrorBody(code="internal_error", message="The answer of this turn was not "
                                                 "written in time; ask again."))
        return copy.deepcopy(outcome)

    def _work(self, handle: TurnHandle, work: TurnWork, key: tuple[str, str], replaced: list[_Live]) -> None:
        live = handle._live
        # only this turn's work reports progress/stops from this thread
        _PROGRESS.set(TurnProgress(live))
        stop_with(live.signal)
        try:
            until = time.monotonic() + self.replace_wait_s
            for old in replaced:
                old.worker_done.wait(max(0.0, until - time.monotonic()))
            try:
                handle.raise_if_stopped()
                output = work(handle)
            except TurnStopped:
                return
            except HarnessError as exc:
                # a hole in a test's setup must fail the test, not pass as an answer
                live.harness_error = exc
                self._end_failed(handle, ErrorBody(code="internal_error", message="A test double failed."))
                return
            except Refusal as exc:
                body = exc.body()
                said = plain(body.message, where=f"error of turn {handle.seq}")
                if said == UNSAID:
                    said = FAILED_UNSAID
                self._end_failed(handle, ErrorBody(code=body.code, message=said, detail=body.detail))
                return
            except Exception as exc:  # noqa: BLE001 - a failing turn answers an error, it never takes the book down
                LOG.exception("the work of turn %s failed", handle.seq)
                self._end_failed(handle, ErrorBody(code="internal_error", message=f"The turn failed inside the "
                                                   f"service ({type(exc).__name__}); nothing from it was kept."))
                return
            self._end_with(handle, output)
        except Exception:  # noqa: BLE001 - the store failed while the turn was ending
            LOG.exception("turn %s could not be ended", handle.seq)
            error = ErrorBody(code="internal_error", message="The turn could not be written; nothing from it was kept.")
            if live.claim_end() or live.ending():
                try:
                    self.store.end_turn(handle.ctx, handle.seq, state="error", error=error)
                except Exception:  # noqa: BLE001 - the next turn cancels the row that stays running
                    LOG.exception("turn %s could not be marked failed", handle.seq)
            live.settle(error_message(thread_id=live.thread_id, turn_seq=handle.seq, error=error,
                                      created_at=self.clock(), turn_ms=live.elapsed_ms(),
                                      message_id=live.message_id))
        finally:
            handle.store.seal()
            live.worker_done.set()
            self._unregister(key, live)

    def _end_failed(self, handle: TurnHandle, error: ErrorBody, message: dict[str, Any] | None = None) -> None:
        """Turn failed: store only records the error; caller gets the error message."""
        live = handle._live
        if not live.claim_end():
            return  # it was stopped first, and the caller already has its answer
        self.store.end_turn(handle.ctx, handle.seq, state="error", error=error)
        live.settle(message or error_message(thread_id=live.thread_id, turn_seq=handle.seq, error=error,
                                             created_at=self.clock(), turn_ms=live.elapsed_ms(),
                                             message_id=live.message_id))

    def _end_with(self, handle: TurnHandle, output: TurnOutput | dict[str, Any]) -> None:
        live = handle._live
        bare = isinstance(output, dict)
        if bare:
            output = TurnOutput(message=output)
        if not isinstance(output, TurnOutput):
            self._end_failed(handle, ErrorBody(code="internal_error", message="The turn answered something other than "
                                               "a message."))
            return
        message = output.message
        if isinstance(message, dict) and message.get("id") != live.message_id:
            # the turn's message is the one its accepted event named, and the one the store keeps under that id
            message = {**message, "id": live.message_id}
            output.message = message
        problem = self._message_problem(handle, message)
        if problem is not None:
            LOG.error("turn %s answered a message that cannot be kept: %s", handle.seq, problem)
            self._end_failed(handle, ErrorBody(code="internal_error", message="The answer of this turn broke its "
                                               "contract and was not kept.", detail={"problem": problem[:300]}))
            return
        if bare and isinstance(message.get("usage"), dict):
            output.usage = Usage.model_validate(message["usage"])  # the message passed message.json already
        if message["state"] == "error":
            # the work composed its own failure: nothing is committed, the caller gets the work's message
            error = message.get("error") or {"code": "internal_error", "message": "The turn failed."}
            self._end_failed(handle, ErrorBody.model_validate(error), message=message)
            return
        if message["state"] != "ready":
            self._end_failed(handle, ErrorBody(code="internal_error", message=f"A turn ends with a ready message, "
                                               f"not one in state {message['state']}."))
            return
        if not live.claim_end():
            return  # stopped while the answer was composed: nothing is written
        now = self.clock()
        request = handle.request
        user = MessageRecord(message_id=new_uuid(), thread_id=live.thread_id, seq=handle.seq, role="user",
                             text=request.message, page_context=request.page_context, answer_to=request.answer_to,
                             bindings=request.bindings or None, created_at=now)
        assistant = MessageRecord(message_id=message["id"], thread_id=live.thread_id, seq=handle.seq,
                                  role="assistant", message=copy.deepcopy(message), created_at=now)
        commit = handle.store.to_commit(last_seq_at_start=handle.last_seq_at_start, user_message=user,
                                        assistant_message=assistant, usage=output.usage,
                                        model_profile_id=output.model_profile_id)
        if self.store.commit_turn(handle.ctx, commit):
            live.settle(message)
            return
        # The guard no longer held: a newer turn took the thread, or the turn was stopped as it wrote.
        turn = self.store.get_turn(handle.ctx, handle.seq)
        if turn is not None and turn.state == "cancelled":
            live.settle(cancelled_message(thread_id=live.thread_id, turn_seq=handle.seq, reason=turn.cancel_reason,
                                          by_seq=turn.cancelled_by_seq, created_at=self.clock(),
                                          turn_ms=live.elapsed_ms(), limit_s=live.timeout_s,
                                          message_id=live.message_id))
            return
        error = ErrorBody(code="stale_write", message="A newer turn of this conversation moved on while this one "
                                                      "was writing its answer, so nothing from it was kept.")
        self.store.end_turn(handle.ctx, handle.seq, state="error", error=error)
        live.settle(error_message(thread_id=live.thread_id, turn_seq=handle.seq, error=error, created_at=self.clock(),
                                  turn_ms=live.elapsed_ms(), message_id=live.message_id))

    @staticmethod
    def _message_problem(handle: TurnHandle, message: Any) -> str | None:
        if not isinstance(message, dict):
            return "the answer is not a Message document"
        if message.get("thread_id") != handle.ctx.thread_id or message.get("turn_seq") != handle.seq:
            return (f"the message names thread {message.get('thread_id')} turn {message.get('turn_seq')}, not "
                    f"{handle.ctx.thread_id} turn {handle.seq}")
        try:
            check_uuid(message.get("id") if isinstance(message.get("id"), str) else "")
        except ValueError:
            return "the message has no uuid id"
        problems = schemas.errors(message, "message")
        return problems[0] if problems else None


_BOOKS: "weakref.WeakKeyDictionary[Any, TurnBook]" = weakref.WeakKeyDictionary()
_BOOKS_BY_ID: dict[int, tuple[Any, TurnBook]] = {}
_BOOKS_LOCK = threading.Lock()


def book_for(store: Store, *, clock: Clock = system_clock, turn_timeout_s: float = TURN_TIMEOUT_S) -> TurnBook:
    """Turn book for a store, created on first use; every turn of a store must share one book so cancellation can
    find the running turn. Clock/default limit stick from the first call."""
    with _BOOKS_LOCK:
        try:
            book = _BOOKS.get(store)
            if book is None:
                book = TurnBook(store, clock=clock, turn_timeout_s=turn_timeout_s)
                _BOOKS[store] = book
            return book
        except TypeError:  # a store that cannot be weakly referenced is kept for the life of the process
            held = _BOOKS_BY_ID.get(id(store))
            if held is None:
                held = (store, TurnBook(store, clock=clock, turn_timeout_s=turn_timeout_s))
                _BOOKS_BY_ID[id(store)] = held
            return held[1]


__all__ = [
    "TURN_TIMEOUT_S", "LONGEST_TURN_S", "REPLACE_WAIT_S", "COMMIT_GRACE_S", "STOP_REASONS", "UNDERSTANDING",
    "TurnBook", "TurnBuffer",
    "TurnEvents", "TurnHandle", "TurnOutput", "TurnProgress", "TurnStopped", "TurnWatch", "TurnWork", "book_for",
    "cancelled_message", "ended_message", "error_message", "following", "turn_progress",
]
