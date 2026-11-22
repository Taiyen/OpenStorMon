"""MemoryStore: the whole Store interface in memory (used by both the service and the tests); everything copied
in/out, a turn commits atomically, nothing survives a restart.

Numbering floors (from run_floor/mcp_run_floor) and remembered ended threads/contexts keep an old window's or MCP
client's refs from ever colliding with a new one after a restart.
"""

from __future__ import annotations

import copy
import logging
import threading
from dataclasses import dataclass
from typing import Any, Iterable

from ..core.clock import Clock, system_clock
from ..core.config import Config, Retention
from ..core.context import CallContext, Owner, owner_of
from ..core.errors import Refusal
from ..core.ids import (CLIENT_HELD_KINDS, DATA_REF_KINDS, REF_KIND_NAMES, RefCounters, is_from_earlier_run,
                        mcp_run_floor, parse_ref, run_floor)
from ..core.model import ErrorBody
from ..core.refs import HOUR_MS, MeasureRef, ObjectRef, Result, Selection, data_state_of
from ..core.threads import (MessageRecord, ModelCall, ModelCallRecord, QuestionRecord, Thread, ToolCall,
                            ToolCallRecord, ToolContext, Turn, TurnCommit, TurnStart)
from .rows_read import RowsRead
from .sweeper import SWEEP_EVERY_S, Sweeper

LOG = logging.getLogger("pyxbotagent.store.memory")

DAY_MS = 24 * HOUR_MS
#: When over the data limit, expire down to this share of it, so the next few stores don't retrigger expiry immediately.
_DATA_LOW_WATER = 0.9
#: Ended threads remembered per thread the store may hold (a record is tiny); tool contexts get the same ratio, separately.
ENDED_PER_HELD_THREAD = 20
#: Tool contexts one user may hold per installation; a caller opening context after context only drops their own.
MCP_CONTEXTS_PER_CALLER = 20
#: The MCP floor is in milliseconds, the chat's in seconds.
_MS_PER_S = 1000
_COUNTER_KINDS = tuple(RefCounters.model_fields)


@dataclass(frozen=True, slots=True)
class _Ended:
    """What stays of a thread or tool context the store no longer holds: whose it was and how far its numbers
    went."""

    installation_id: str
    user_id: int
    counters: tuple[int, ...]
    next_seq: int = 0
    last_seq: int = 0

    def ref_counters(self) -> RefCounters:
        return RefCounters(**dict(zip(_COUNTER_KINDS, self.counters)))


def _ref_number(ref: str) -> int:
    parsed = parse_ref(ref)
    return parsed[1] if parsed else 0


def _copy(value: Any) -> Any:
    return value.model_copy(deep=True) if hasattr(value, "model_copy") else copy.deepcopy(value)


class MemoryStore:
    def __init__(self, *, clock: Clock = system_clock, retention: Retention | None = None,
                 max_threads: int | None = None, max_data_bytes: int | None = None,
                 max_ended: int | None = None, floor: int = 0, max_mcp_contexts: int | None = None,
                 max_mcp_contexts_per_caller: int | None = None, mcp_floor: int | None = None) -> None:
        if max_threads is not None and max_threads < 1:
            raise ValueError("a thread limit is at least 1")
        if max_mcp_contexts is not None and max_mcp_contexts < 1:
            raise ValueError("a tool context limit is at least 1")
        if max_mcp_contexts_per_caller is not None and max_mcp_contexts_per_caller < 1:
            raise ValueError("a tool context limit per caller is at least 1")
        if max_data_bytes is not None and max_data_bytes < 1:
            raise ValueError("a data limit is at least 1 byte")
        if max_ended is not None and max_ended < 1:
            raise ValueError("an ended-thread limit is at least 1")
        if isinstance(floor, bool) or not isinstance(floor, int) or floor < 0:
            raise ValueError("the floor of the numbers is a whole number from 0")
        if mcp_floor is None:
            mcp_floor = floor * _MS_PER_S
        if isinstance(mcp_floor, bool) or not isinstance(mcp_floor, int) or mcp_floor < 0:
            raise ValueError("the floor of the MCP numbers is a whole number from 0")
        self.clock = clock
        #: Results and questions of a thread first opened here are numbered above this (0: from 1).
        self.floor = floor
        #: Every ref of every tool context of this store is numbered above this (0: from 1).
        self.mcp_floor = mcp_floor
        self.retention = retention or Retention()
        #: None means no limit (the tests); the service always sets all of them.
        self.max_threads = max_threads
        self.max_data_bytes = max_data_bytes
        self.max_mcp_contexts = max_mcp_contexts
        self.max_mcp_contexts_per_caller = max_mcp_contexts_per_caller
        self._mcp_dropped = 0
        self.max_ended = max_ended if max_ended is not None else (
            max_threads * ENDED_PER_HELD_THREAD if max_threads is not None else None)
        self.max_mcp_ended = (max_mcp_contexts * ENDED_PER_HELD_THREAD if max_mcp_contexts is not None else None)
        self._lock = threading.RLock()
        self._threads: dict[str, Thread] = {}
        self._mcp: dict[str, ToolContext] = {}
        #: The one counter per kind every tool context takes its numbers from: a number goes to one context, ever.
        self._mcp_counters = RefCounters(**{kind: mcp_floor for kind in DATA_REF_KINDS})
        #: Tool contexts with a call running in them, and how many: never dropped for room while they run.
        self._mcp_busy: dict[str, int] = {}
        self._turns: dict[str, dict[int, Turn]] = {}
        self._messages: dict[str, list[MessageRecord]] = {}
        self._objects: dict[str, dict[str, ObjectRef]] = {}
        self._measures: dict[str, dict[str, MeasureRef]] = {}
        self._selections: dict[str, dict[str, Selection]] = {}
        self._results: dict[str, dict[str, Result]] = {}
        self._data: dict[tuple[str, str], Any] = {}
        self._questions: dict[str, dict[str, QuestionRecord]] = {}
        self._tool_calls: dict[str, list[ToolCallRecord]] = {}
        self._model_calls: dict[str, list[ModelCallRecord]] = {}
        #: Threads no longer held, oldest first: thread id -> whose it was, how far its numbers went.
        self._ended: dict[str, _Ended] = {}
        #: The same for tool contexts, apart, so MCP clients never push out what the threads left behind.
        self._mcp_ended: dict[str, _Ended] = {}
        #: Bytes of all result data that is present, kept up to date on every store, expiry and drop.
        self._data_bytes = 0
        self._threads_dropped = 0
        self._sweeper: Sweeper | None = None
        #: How far the chat window read each result of a thread on its own (see store.rows_read).
        self._rows_read = RowsRead()

    def __repr__(self) -> str:
        return f"MemoryStore(threads={len(self._threads)}, max_threads={self.max_threads})"

    def start_sweeper(self, every_s: float = SWEEP_EVERY_S) -> Sweeper:
        """Sweep in the background every `every_s` seconds until close()."""
        if self._sweeper is None:
            self._sweeper = Sweeper(self, every_s=every_s).start()
        return self._sweeper

    def close(self) -> None:
        if self._sweeper is not None:
            self._sweeper.stop()
            self._sweeper = None

    def describe(self) -> dict[str, Any]:
        """What the health page shows: the mode, how much is held and the limits. Nothing about any user."""
        with self._lock:
            return {"mode": "memory", "threads": len(self._threads), "max_threads": self.max_threads,
                    "mcp_contexts": len(self._mcp), "max_mcp_contexts": self.max_mcp_contexts,
                    "max_mcp_contexts_per_caller": self.max_mcp_contexts_per_caller,
                    "mcp_contexts_dropped_for_room": self._mcp_dropped, "data_bytes": self._data_bytes,
                    "max_data_bytes": self.max_data_bytes, "threads_dropped_for_room": self._threads_dropped,
                    "ended_remembered": len(self._ended), "mcp_ended_remembered": len(self._mcp_ended),
                    "numbers_from": self.floor + 1, "mcp_numbers_from": self.mcp_floor + 1}

    def _owner_row(self, ctx: CallContext) -> tuple[Owner, Thread | ToolContext]:
        owner = owner_of(ctx)
        row: Thread | ToolContext | None
        if owner.kind == "thread":
            row = self._threads.get(owner.id)
            missing = f"No thread {owner.id} is open; a turn opens it first."
        else:
            row = self._mcp.get(owner.id)
            missing = f"No tool context {owner.id} exists; begin_context makes it first."
        if row is None or getattr(row, "state", "open") == "deleted":
            raise Refusal("context_invalid", missing)
        if row.installation_id != owner.installation_id or row.user_id != owner.user_id:
            raise Refusal("ref_not_in_context", "That belongs to another user or installation.")
        return owner, row

    def _thread_row(self, ctx: CallContext) -> Thread:
        owner, row = self._owner_row(ctx)
        if not isinstance(row, Thread):
            raise Refusal("context_invalid", "Turns belong to a chat thread; this context names a tool context.")
        return row

    @staticmethod
    def _counters(row: Thread | ToolContext) -> RefCounters:
        return row.ref_counters

    def _check_allocated(self, row: Thread | ToolContext, ref: str) -> None:
        parsed = parse_ref(ref)
        if parsed is None or parsed[1] > getattr(self._counters(row), parsed[0]):
            raise ValueError(f"{ref} was not handed out by allocate_ref for this owner")

    def allocate_ref(self, ctx: CallContext, kind: str) -> str:
        with self._lock:
            _owner, row = self._owner_row(ctx)
            if isinstance(row, ToolContext):
                # the store's one counter hands the number out; the context remembers the last one it was given
                ref = self._mcp_counters.take(kind)
                setattr(row.ref_counters, kind, _ref_number(ref))
                return ref
            return self._counters(row).take(kind)

    def _get(self, table: dict[str, dict[str, Any]], ctx: CallContext, ref: str, kinds: Iterable[str],
             name: str) -> Any:
        with self._lock:
            owner, _row = self._owner_row(ctx)
            parsed = parse_ref(ref)
            if parsed is None:
                raise Refusal("unknown_ref", f"{ref!r} is not a ref.")
            if parsed[0] not in kinds:
                raise Refusal("wrong_ref_kind", f"{ref} is a {REF_KIND_NAMES[parsed[0]]}, not {name}.")
            found = table.get(owner.id, {}).get(ref)
            if found is None:
                raise Refusal("unknown_ref", f"{ref} is not held in this thread or tool context.")
            return _copy(found)

    def _put(self, table: dict[str, dict[str, Any]], ctx: CallContext, ref: str, record: Any) -> None:
        with self._lock:
            owner, row = self._owner_row(ctx)
            self._check_allocated(row, ref)
            table.setdefault(owner.id, {})[ref] = _copy(record)

    def _list(self, table: dict[str, dict[str, Any]], ctx: CallContext) -> list[Any]:
        with self._lock:
            owner, _row = self._owner_row(ctx)
            held = table.get(owner.id, {})
            return [_copy(held[key]) for key in sorted(held, key=_ref_number)]

    def put_object_ref(self, ctx: CallContext, ref: ObjectRef) -> None:
        self._put(self._objects, ctx, ref.ref, ref)

    def get_object_ref(self, ctx: CallContext, ref: str) -> ObjectRef:
        return self._get(self._objects, ctx, ref, ("o",), "an object ref")

    def object_refs_for_item(self, ctx: CallContext, item_id: str) -> list[ObjectRef]:
        return [one for one in self._list(self._objects, ctx) if one.item_id == item_id]

    def list_object_refs(self, ctx: CallContext) -> list[ObjectRef]:
        return self._list(self._objects, ctx)

    def put_measure_ref(self, ctx: CallContext, ref: MeasureRef) -> None:
        self._put(self._measures, ctx, ref.ref, ref)

    def get_measure_ref(self, ctx: CallContext, ref: str) -> MeasureRef:
        return self._get(self._measures, ctx, ref, ("m", "p"), "a measure ref")

    def list_measure_refs(self, ctx: CallContext) -> list[MeasureRef]:
        return self._list(self._measures, ctx)

    def put_selection(self, ctx: CallContext, selection: Selection) -> None:
        self._put(self._selections, ctx, selection.ref, selection)

    def get_selection(self, ctx: CallContext, ref: str) -> Selection:
        return self._get(self._selections, ctx, ref, ("s",), "a selection ref")

    def list_selections(self, ctx: CallContext) -> list[Selection]:
        return self._list(self._selections, ctx)

    def _stamp(self, owner_id: str, result: Result, data: Any) -> Result:
        now = self.clock()
        stamped = _copy(result)
        stamped.data = data_state_of(data, now_ms=now, hours=self.retention.result_data_hours)
        held = self._results.setdefault(owner_id, {})
        replaced = held.get(stamped.ref)
        if replaced is not None and replaced.data.state == "present":
            self._data_bytes -= replaced.data.bytes
        held[stamped.ref] = stamped
        self._data[(owner_id, stamped.ref)] = copy.deepcopy(data)
        self._data_bytes += stamped.data.bytes
        self._hold_limit(owner_id, keep=stamped.ref)
        self._hold_memory(keep=(owner_id, stamped.ref))
        return stamped

    def _hold_limit(self, owner_id: str, *, keep: str) -> None:
        """Past the per-thread limit the oldest-read data expires first; the identity always stays."""
        present = [one for one in self._results.get(owner_id, {}).values() if one.data.state == "present"]
        excess = len(present) - self.retention.results_max_per_thread
        if excess <= 0:
            return
        present.sort(key=lambda one: one.data.last_read_at or one.data.stored_at)
        for result in [one for one in present if one.ref != keep][:excess]:
            self._expire(owner_id, result)

    def _hold_memory(self, *, keep: tuple[str, str]) -> None:
        """Past the store-wide data limit, expires the longest-unread data first (whoever holds it) until back under the low-water target; the result just stored is kept."""
        if self.max_data_bytes is None or self._data_bytes <= self.max_data_bytes:
            return
        target = int(self.max_data_bytes * _DATA_LOW_WATER)
        present = [(owner_id, result) for owner_id, results in self._results.items() for result in results.values()
                   if result.data.state == "present" and (owner_id, result.ref) != keep]
        present.sort(key=lambda pair: pair[1].data.last_read_at or pair[1].data.stored_at)
        touched: dict[str, int] = {}
        for owner_id, result in present:
            if self._data_bytes <= target:
                break
            self._expire(owner_id, result)
            touched[owner_id] = touched.get(owner_id, 0) + 1
        if touched:
            LOG.info("memory store: %d results expired early to stay under %d bytes of data",
                     sum(touched.values()), self.max_data_bytes)
        for owner_id in touched:
            if owner_id in self._threads:
                self._threads[owner_id].bytes_stored = self._bytes_stored(owner_id)

    def _expire(self, owner_id: str, result: Result) -> None:
        if result.data.state == "present":
            self._data_bytes -= result.data.bytes
        result.data.state = "expired"
        self._data.pop((owner_id, result.ref), None)

    def _bytes_stored(self, owner_id: str) -> int:
        return sum(one.data.bytes for one in self._results.get(owner_id, {}).values() if one.data.state == "present")

    def put_result(self, ctx: CallContext, result: Result, data: Any) -> Result:
        with self._lock:
            owner, row = self._owner_row(ctx)
            self._check_allocated(row, result.ref)
            stamped = self._stamp(owner.id, result, data)
            if isinstance(row, Thread):
                row.bytes_stored = self._bytes_stored(owner.id)
            return _copy(stamped)

    def get_result(self, ctx: CallContext, ref: str) -> Result:
        with self._lock:
            self._get(self._results, ctx, ref, ("r",), "a result ref")  # owner, kind and existence
            owner, _row = self._owner_row(ctx)
            self._expire_if_due(owner.id, self._results[owner.id][ref])
            return _copy(self._results[owner.id][ref])

    def _expire_if_due(self, owner_id: str, result: Result) -> None:
        expires = result.data.expires_at
        if result.data.state == "present" and expires is not None and self.clock() >= expires:
            self._expire(owner_id, result)

    def read_result_data(self, ctx: CallContext, ref: str) -> Any:
        with self._lock:
            self._get(self._results, ctx, ref, ("r",), "a result ref")  # owner, kind and existence
            owner, _row = self._owner_row(ctx)
            result = self._results[owner.id][ref]
            self._expire_if_due(owner.id, result)
            if result.data.state != "present":
                raise Refusal("result_expired", f"The data read before is {result.data.state}; what it was read "
                                                "for is still known.",
                              detail={"state": result.data.state})
            now = self.clock()
            result.data.last_read_at = now
            result.data.expires_at = now + self.retention.result_data_hours * HOUR_MS
            return copy.deepcopy(self._data[(owner.id, ref)])

    def list_results(self, ctx: CallContext) -> list[Result]:
        return self._list(self._results, ctx)

    def note_rows_read(self, ctx: CallContext, ref: str, upto: int) -> int:
        """Records that the chat window read `ref` up to row `upto`; answers how far it's read now."""
        with self._lock:
            self._get(self._results, ctx, ref, ("r",), "a result ref")  # owner, kind and existence
            owner, _row = self._owner_row(ctx)
            return self._rows_read.note(owner.id, ref, upto)

    def rows_read(self, ctx: CallContext) -> dict[str, int]:
        """Result ref -> rows the window has read on its own, for this owner; empty if none (or owner not held)."""
        with self._lock:
            try:
                owner, _row = self._owner_row(ctx)
            except Refusal:
                return {}
            return self._rows_read.of(owner.id)

    def put_question(self, ctx: CallContext, question: QuestionRecord) -> None:
        with self._lock:
            owner, row = self._owner_row(ctx)
            if question.owner_id != owner.id:
                raise ValueError(f"question {question.question_id} names owner {question.owner_id}, not {owner.id}")
            self._check_allocated(row, question.question_id)
            self._questions.setdefault(owner.id, {})[question.question_id] = _copy(question)

    def get_question(self, ctx: CallContext, question_id: str) -> QuestionRecord:
        return self._get(self._questions, ctx, question_id, ("q",), "a question id")

    def open_questions(self, ctx: CallContext) -> list[QuestionRecord]:
        return [one for one in self._list(self._questions, ctx) if one.state == "open"]

    def record_tool_call(self, ctx: CallContext, call: ToolCall) -> ToolCallRecord:
        with self._lock:
            owner, _row = self._owner_row(ctx)
            return _copy(self._append_tool_call(owner.id, call))

    def _append_tool_call(self, owner_id: str, call: ToolCall) -> ToolCallRecord:
        calls = self._tool_calls.setdefault(owner_id, [])
        record = ToolCallRecord(**call.model_dump(), owner_id=owner_id, call_seq=len(calls) + 1)
        calls.append(record)
        return record

    def record_model_call(self, ctx: CallContext, call: ModelCall) -> ModelCallRecord:
        with self._lock:
            owner, _row = self._owner_row(ctx)
            return _copy(self._append_model_call(owner.id, call))

    def _append_model_call(self, owner_id: str, call: ModelCall) -> ModelCallRecord:
        calls = self._model_calls.setdefault(owner_id, [])
        record = ModelCallRecord(**call.model_dump(), owner_id=owner_id, call_seq=len(calls) + 1)
        calls.append(record)
        return record

    def list_tool_calls(self, ctx: CallContext) -> list[ToolCallRecord]:
        with self._lock:
            owner, _row = self._owner_row(ctx)
            return [_copy(one) for one in self._tool_calls.get(owner.id, [])]

    def list_model_calls(self, ctx: CallContext) -> list[ModelCallRecord]:
        with self._lock:
            owner, _row = self._owner_row(ctx)
            return [_copy(one) for one in self._model_calls.get(owner.id, [])]

    def open_thread(self, ctx: CallContext) -> Thread:
        with self._lock:
            owner = owner_of(ctx)
            if owner.kind != "thread":
                raise Refusal("context_invalid", "A thread is opened from a chat context.")
            existing = self._threads.get(owner.id)
            if existing is not None and existing.state != "deleted":
                if existing.installation_id != owner.installation_id or existing.user_id != owner.user_id:
                    raise Refusal("ref_not_in_context", "That thread belongs to another user or installation.")
                return _copy(existing)
            ended = self._ended.get(owner.id)
            if ended is not None and (ended.installation_id, ended.user_id) != (owner.installation_id,
                                                                                 owner.user_id):
                raise Refusal("ref_not_in_context", "That thread belongs to another user or installation.")
            self._ended.pop(owner.id, None)
            self._make_room_for_a_thread()
            now = self.clock()
            thread = Thread(thread_id=owner.id, installation_id=owner.installation_id, user_id=owner.user_id,
                            created_at=now, last_activity_at=now)
            if ended is not None:
                # same id again: numbers go on, so no ref/turn number an old answer holds gets handed out again
                thread.ref_counters = ended.ref_counters()
                thread.next_seq = ended.next_seq
                thread.last_seq = ended.last_seq
            elif self.floor:
                # may be a thread a window kept from before a restart: start above the floor so numbers never collide
                thread.ref_counters = RefCounters(**{kind: self.floor for kind in CLIENT_HELD_KINDS})
            self._threads[owner.id] = thread
            return _copy(thread)

    def thread_ended(self, ctx: CallContext) -> bool:
        """True when this run once held this thread and has since let it go - a request in it is continuing a conversation no longer held."""
        with self._lock:
            owner = owner_of(ctx)
            if owner.kind != "thread" or owner.id in self._threads:
                return False
            ended = self._ended.get(owner.id)
            return ended is not None and (ended.installation_id, ended.user_id) == (owner.installation_id,
                                                                                    owner.user_id)

    def issued_before_start(self, ctx: CallContext, ref: str) -> bool:
        """True when this ref/number was handed out before this run began, so nothing this store holds is what it named."""
        if owner_of(ctx).kind == "thread":
            return is_from_earlier_run(ref, self.floor)
        parsed = parse_ref(ref)
        return (self.mcp_floor > 0 and parsed is not None and parsed[0] in DATA_REF_KINDS
                and parsed[1] <= self.mcp_floor)

    def _remember_ended(self, owner_id: str, row: Thread | ToolContext) -> None:
        """Remembers whose an owner was and how far its numbers went before dropping it; oldest goes first past the limit."""
        records, limit = ((self._mcp_ended, self.max_mcp_ended) if isinstance(row, ToolContext)
                          else (self._ended, self.max_ended))
        counters = tuple(getattr(row.ref_counters, kind) for kind in _COUNTER_KINDS)
        records.pop(owner_id, None)
        records[owner_id] = _Ended(installation_id=row.installation_id, user_id=row.user_id, counters=counters,
                                   next_seq=getattr(row, "next_seq", 0), last_seq=getattr(row, "last_seq", 0))
        if limit is not None:
            while len(records) > limit:
                del records[next(iter(records))]

    def _end_thread(self, thread_id: str) -> None:
        """Drop a thread with everything under it, remembering how far its numbers went."""
        self._remember_ended(thread_id, self._threads[thread_id])
        self._drop_owner(thread_id)
        del self._threads[thread_id]

    def _make_room_for_a_thread(self) -> None:
        """Keeps thread count under the limit, dropping the longest-idle ones first; a thread with a running turn is never dropped, even over limit."""
        if self.max_threads is None or len(self._threads) < self.max_threads:
            return
        idle = sorted((thread for thread in self._threads.values() if thread.running_seq is None),
                      key=lambda thread: thread.last_activity_at)
        excess = len(self._threads) - self.max_threads + 1
        for thread in idle[:excess]:
            self._end_thread(thread.thread_id)
            self._threads_dropped += 1
        if len(self._threads) >= self.max_threads:
            LOG.warning("memory store: %d threads held, limit %d; every one has a running turn", len(self._threads),
                        self.max_threads)
        elif excess:
            LOG.info("memory store: dropped %d idle threads to stay within %d", min(excess, len(idle)),
                     self.max_threads)

    def get_thread(self, ctx: CallContext) -> Thread | None:
        with self._lock:
            try:
                return _copy(self._thread_row(ctx))
            except Refusal as exc:
                if exc.code == "context_invalid":
                    return None
                raise

    def _drop_owner(self, owner_id: str) -> None:
        self._rows_read.drop(owner_id)
        for result in self._results.get(owner_id, {}).values():
            if result.data.state == "present":
                self._data_bytes -= result.data.bytes
        for table in (self._objects, self._measures, self._selections, self._results, self._questions,
                      self._tool_calls, self._model_calls, self._turns, self._messages):
            table.pop(owner_id, None)
        for key in [key for key in self._data if key[0] == owner_id]:
            del self._data[key]

    def delete_thread(self, ctx: CallContext) -> bool:
        with self._lock:
            try:
                thread = self._thread_row(ctx)
            except Refusal as exc:
                if exc.code == "context_invalid":
                    return False
                raise
            self._end_thread(thread.thread_id)
            return True

    def set_thread_summary(self, ctx: CallContext, *, summary: str | None, upto_seq: int | None) -> None:
        with self._lock:
            thread = self._thread_row(ctx)
            thread.condensed_summary = summary
            thread.condensed_upto_seq = upto_seq

    def begin_turn(self, ctx: CallContext, *, turn_token: str | None, request_sha256: str) -> TurnStart:
        with self._lock:
            thread = self._thread_row(ctx)
            now = self.clock()
            running_before = thread.running_seq
            thread.next_seq += 1
            seq = thread.next_seq
            thread.running_seq = seq
            thread.last_activity_at = now
            self._turns.setdefault(thread.thread_id, {})[seq] = Turn(
                thread_id=thread.thread_id, seq=seq, state="running", turn_token=turn_token,
                request_sha256=request_sha256, channel=ctx.channel, started_at=now, heartbeat_at=now,
                last_seq_at_start=thread.last_seq)
            return TurnStart(seq=seq, last_seq_at_start=thread.last_seq, running_before=running_before)

    def get_turn(self, ctx: CallContext, seq: int) -> Turn | None:
        with self._lock:
            thread = self._thread_row(ctx)
            found = self._turns.get(thread.thread_id, {}).get(seq)
            return _copy(found) if found is not None else None

    def find_turn(self, ctx: CallContext, turn_token: str) -> Turn | None:
        with self._lock:
            thread = self._thread_row(ctx)
            turns = self._turns.get(thread.thread_id, {})
            matching = [turns[seq] for seq in sorted(turns) if turns[seq].turn_token == turn_token]
            return _copy(matching[-1]) if matching else None

    def cancel_turn(self, ctx: CallContext, seq: int, *, by_seq: int | None, reason: str) -> bool:
        with self._lock:
            thread = self._thread_row(ctx)
            turn = self._turns.get(thread.thread_id, {}).get(seq)
            if turn is None or turn.state != "running":
                return False
            turn.state = "cancelled"
            turn.cancelled_by_seq = by_seq
            turn.cancel_reason = reason  # type: ignore[assignment]
            turn.ended_at = self.clock()
            if thread.running_seq == seq:
                thread.running_seq = None
            return True

    def end_turn(self, ctx: CallContext, seq: int, *, state: str, error: ErrorBody | None = None) -> None:
        if state not in ("error", "cancelled"):
            raise ValueError("a turn ends without a commit only in error or cancelled")
        with self._lock:
            thread = self._thread_row(ctx)
            turn = self._turns.get(thread.thread_id, {}).get(seq)
            if turn is None:
                raise ValueError(f"no turn {seq} in thread {thread.thread_id}")
            if turn.state == "running":
                turn.state = state  # type: ignore[assignment]
                turn.error = error
                turn.ended_at = self.clock()
            if thread.running_seq == seq:
                thread.running_seq = None

    def commit_turn(self, ctx: CallContext, commit: TurnCommit) -> bool:
        with self._lock:
            thread = self._thread_row(ctx)
            owner_id = thread.thread_id
            turn = self._turns.get(owner_id, {}).get(commit.seq)
            if (turn is None or turn.state != "running" or thread.running_seq != commit.seq
                    or thread.last_seq != commit.last_seq_at_start):
                return False
            # everything is checked before anything is written: a commit lands whole or not at all
            refs = ([one.ref for one in commit.object_refs] + [one.ref for one in commit.measure_refs]
                    + [one.ref for one in commit.selections] + [one.result.ref for one in commit.results]
                    + [one.question_id for one in commit.questions])
            for ref in refs:
                self._check_allocated(thread, ref)
            for question in commit.questions:
                if question.owner_id != owner_id:
                    raise ValueError(f"question {question.question_id} names another owner")
            for message in (commit.user_message, commit.assistant_message):
                if message.thread_id != owner_id or message.seq != commit.seq:
                    raise ValueError("the messages of a commit belong to its thread and its turn")
            if commit.user_message.role != "user" or commit.assistant_message.role != "assistant":
                raise ValueError("a commit carries the user's message and the assistant's")

            for object_ref in commit.object_refs:
                self._objects.setdefault(owner_id, {})[object_ref.ref] = _copy(object_ref)
            for measure_ref in commit.measure_refs:
                self._measures.setdefault(owner_id, {})[measure_ref.ref] = _copy(measure_ref)
            for selection in commit.selections:
                self._selections.setdefault(owner_id, {})[selection.ref] = _copy(selection)
            for stored in commit.results:
                self._stamp(owner_id, stored.result, stored.data)
            for question in commit.questions:
                self._questions.setdefault(owner_id, {})[question.question_id] = _copy(question)
            self._messages.setdefault(owner_id, []).extend([_copy(commit.user_message),
                                                            _copy(commit.assistant_message)])
            for tool_call in commit.tool_calls:
                self._append_tool_call(owner_id, tool_call)
            for model_call in commit.model_calls:
                self._append_model_call(owner_id, model_call)
            now = self.clock()
            turn.state = "done"
            turn.message_id = commit.assistant_message.message_id
            turn.ended_at = now
            turn.usage = _copy(commit.usage) if commit.usage is not None else None
            turn.model_profile_id = commit.model_profile_id
            turn.tool_calls = len(commit.tool_calls)
            turn.model_calls = len(commit.model_calls)
            thread.last_seq = commit.seq
            thread.running_seq = None
            thread.last_activity_at = now
            thread.bytes_stored = self._bytes_stored(owner_id)
            return True

    def list_messages(self, ctx: CallContext, *, after_seq: int = 0) -> list[MessageRecord]:
        with self._lock:
            thread = self._thread_row(ctx)
            rows = [one for one in self._messages.get(thread.thread_id, []) if one.seq > after_seq]
            rows.sort(key=lambda one: (one.seq, 0 if one.role == "user" else 1))
            return [_copy(one) for one in rows]

    def put_mcp_context(self, ctx: CallContext, record: ToolContext) -> None:
        with self._lock:
            owner = owner_of(ctx)
            if owner.kind != "mcp_context" or record.context_id != owner.id:
                raise ValueError("a tool context is saved from its own MCP call context")
            if record.installation_id != owner.installation_id or record.user_id != owner.user_id:
                raise ValueError("a tool context belongs to the user and installation of its call context")
            existing = self._mcp.get(owner.id)
            if existing is not None and (existing.installation_id, existing.user_id) != (owner.installation_id,
                                                                                         owner.user_id):
                raise Refusal("ref_not_in_context", "That tool context belongs to another user or installation.")
            kept = _copy(record)
            ended = self._mcp_ended.get(owner.id) if existing is None else None
            if ended is not None and (ended.installation_id, ended.user_id) != (owner.installation_id, owner.user_id):
                raise Refusal("ref_not_in_context", "That tool context belongs to another user or installation.")
            # never winds back a context's numbers, even if saved from a stale read or re-saved after being forgotten
            before = existing.ref_counters if existing is not None else (
                ended.ref_counters() if ended is not None else None)
            if before is not None:
                for kind in _COUNTER_KINDS:
                    setattr(kept.ref_counters, kind, max(getattr(before, kind), getattr(kept.ref_counters, kind)))
            if existing is None:
                self._mcp_ended.pop(owner.id, None)
                self._make_room_for_a_context(owner, implicit=kept.implicit)
            self._mcp[owner.id] = kept

    def _make_room_for_a_context(self, owner: Owner, *, implicit: bool = False) -> None:
        """Makes room for one more tool context: first the caller's own under their per-caller limit, then everyone
        under the store's limit. An implicit context doesn't count here, so a contextless call never evicts a
        client's real conversation."""
        if not implicit:
            whose = (owner.installation_id, owner.user_id)
            self._drop_idle_contexts([record for record in self._mcp.values()
                                      if (record.installation_id, record.user_id) == whose and not record.implicit],
                                     self.max_mcp_contexts_per_caller, "of one caller")
        self._drop_idle_contexts(list(self._mcp.values()), self.max_mcp_contexts, "in all")

    def _drop_idle_contexts(self, held: list[ToolContext], limit: int | None, counted: str) -> None:
        """Drops the longest-idle contexts to get `held` under `limit`; one with a call running is never dropped, even over limit."""
        if limit is None or len(held) < limit:
            return
        idle = sorted((record for record in held if not self._mcp_busy.get(record.context_id)),
                      key=lambda record: record.last_activity_at)
        excess = len(held) - limit + 1
        dropped = idle[:excess]
        for record in dropped:
            self._forget_context(record.context_id)
            self._mcp_dropped += 1
        if len(dropped) < excess:
            LOG.warning("memory store: %d tool contexts held %s, limit %d; the rest have a call running", len(held),
                        counted, limit)
        elif dropped:
            LOG.info("memory store: dropped %d idle tool contexts to stay within %d %s", len(dropped), limit, counted)

    def _forget_context(self, context_id: str) -> None:
        """Drop a tool context with everything under it, remembering whose it was and how far its numbers went."""
        self._remember_ended(context_id, self._mcp[context_id])
        self._drop_owner(context_id)
        del self._mcp[context_id]
        self._mcp_busy.pop(context_id, None)

    def _enter(self, context_id: str) -> None:
        self._mcp_busy[context_id] = self._mcp_busy.get(context_id, 0) + 1

    def enter_mcp_context(self, ctx: CallContext, *, now_ms: int, idle_ms: int) -> ToolContext | None:
        """This caller's open tool context for one call: extends it to `idle_ms` after `now_ms` and marks it busy
        until leave_mcp_context. None if there is no open one for this caller (never made, dropped, another
        user's, or expired)."""
        with self._lock:
            owner = owner_of(ctx)
            if owner.kind != "mcp_context":
                return None
            record = self._mcp.get(owner.id)
            if record is None or (record.installation_id, record.user_id) != (owner.installation_id, owner.user_id):
                return None
            if record.state == "open" and record.expires_at <= now_ms:
                record.state = "expired"
            if record.state != "open":
                return None
            record.last_activity_at = max(record.last_activity_at, now_ms)
            record.expires_at = max(record.expires_at, now_ms + idle_ms)
            self._enter(owner.id)
            return _copy(record)

    def open_implicit_mcp_context(self, ctx: CallContext, record: ToolContext, *, now_ms: int,
                                  idle_ms: int) -> ToolContext:
        """The implicit tool context of one API key: reopens the held one (extending it) or saves `record` as new;
        busy until leave_mcp_context either way. Two calls of one key arriving together share it, never two."""
        with self._lock:
            owner = owner_of(ctx)
            if owner.kind != "mcp_context" or record.context_id != owner.id or not record.implicit:
                raise ValueError("an implicit tool context is opened from its own MCP call context")
            held = self._mcp.get(owner.id)
            if held is None:
                self.put_mcp_context(ctx, record)
                held = self._mcp[owner.id]
            elif (held.installation_id, held.user_id) != (owner.installation_id, owner.user_id):
                raise Refusal("ref_not_in_context", "That tool context belongs to another user or installation.")
            held.state = "open"
            held.last_activity_at = max(held.last_activity_at, now_ms)
            held.expires_at = max(held.expires_at, now_ms + idle_ms)
            self._enter(owner.id)
            return _copy(held)

    def leave_mcp_context(self, ctx: CallContext) -> None:
        """Marks a call (entered via enter_/open_implicit_mcp_context) as done; once nothing is running, the context can be dropped for room again."""
        with self._lock:
            owner = owner_of(ctx)
            running = self._mcp_busy.get(owner.id, 0) - 1
            if running > 0:
                self._mcp_busy[owner.id] = running
            else:
                self._mcp_busy.pop(owner.id, None)

    def mcp_contexts_holding(self, ctx: CallContext, ref: str) -> list[str]:
        """This user's other open tool contexts that hold `ref` - i.e. where a ref sent to the wrong context probably came from."""
        tables = {"o": self._objects, "s": self._selections, "r": self._results, "m": self._measures,
                  "p": self._measures}
        parsed = parse_ref(ref)
        if parsed is None or parsed[0] not in tables:
            return []
        with self._lock:
            owner = owner_of(ctx)
            return [cid for cid, record in self._mcp.items()
                    if cid != owner.id and record.state == "open"
                    and (record.installation_id, record.user_id) == (owner.installation_id, owner.user_id)
                    and ref in tables[parsed[0]].get(cid, {})]

    def get_mcp_context(self, ctx: CallContext) -> ToolContext | None:
        with self._lock:
            owner = owner_of(ctx)
            if owner.kind != "mcp_context":
                return None
            found = self._mcp.get(owner.id)
            if found is None:
                return None
            if (found.installation_id, found.user_id) != (owner.installation_id, owner.user_id):
                raise Refusal("ref_not_in_context", "That tool context belongs to another user or installation.")
            return _copy(found)

    def sweep(self) -> dict[str, int]:
        """Background upkeep: expires stale result data, drops threads idle past retention, marks expired tool contexts, and forgets closed contexts idle as long as a thread would be."""
        with self._lock:
            now = self.clock()
            expired = 0
            for owner_id, results in self._results.items():
                for result in results.values():
                    before = result.data.state
                    self._expire_if_due(owner_id, result)
                    expired += before != result.data.state
            idle = now - self.retention.thread_inactivity_days * DAY_MS
            gone = [tid for tid, thread in self._threads.items() if thread.last_activity_at <= idle]
            for tid in gone:
                self._end_thread(tid)
            closed = 0
            for record in self._mcp.values():
                if record.state == "open" and record.expires_at <= now:
                    record.state = "expired"
                    closed += 1
            forgotten = [cid for cid, record in self._mcp.items()
                         if record.state != "open" and record.last_activity_at <= idle]
            for cid in forgotten:
                self._forget_context(cid)
            for owner_id in list(self._threads):
                self._threads[owner_id].bytes_stored = self._bytes_stored(owner_id)
            return {"result_data_expired": expired, "threads_deleted": len(gone), "mcp_contexts_expired": closed}


def open_memory_store(config: Config, clock: Clock = system_clock, *,
                      sweep_every_s: float | None = SWEEP_EVERY_S) -> MemoryStore:
    """Builds the service's store: limits from Config, both numbering floors from one clock read, and a sweeper unless `sweep_every_s` is None."""
    # tool contexts share the threads' limit, counted apart, and each caller has one of their own too
    started = clock()
    store = MemoryStore(clock=clock, retention=config.retention, max_threads=config.memory_max_threads,
                        max_data_bytes=config.memory_max_data_mb * 1024 * 1024,
                        max_ended=config.memory_max_threads * ENDED_PER_HELD_THREAD, floor=run_floor(started),
                        max_mcp_contexts=config.memory_max_threads,
                        max_mcp_contexts_per_caller=MCP_CONTEXTS_PER_CALLER, mcp_floor=mcp_run_floor(started))
    if sweep_every_s:
        store.start_sweeper(sweep_every_s)
    LOG.info("The agent keeps its threads in memory: at most %d threads and %d MB of result data; nothing survives a "
             "restart, results and questions of new threads are numbered from %d and MCP refs from %d",
             config.memory_max_threads, config.memory_max_data_mb, store.floor + 1, store.mcp_floor + 1)
    return store


__all__ = ["DAY_MS", "ENDED_PER_HELD_THREAD", "MCP_CONTEXTS_PER_CALLER", "MemoryStore", "open_memory_store"]
