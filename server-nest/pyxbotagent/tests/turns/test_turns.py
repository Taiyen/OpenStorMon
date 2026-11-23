"""TurnBook: turn numbering, cancellation, one commit per turn, timeouts, and idempotent turn tokens."""

from __future__ import annotations

import threading
from typing import Any

import pytest

from pyxbotagent.agent.turns import TurnBook, TurnBuffer, TurnOutput, book_for
from pyxbotagent.core import schemas
from pyxbotagent.core.errors import Refusal
from pyxbotagent.core.ids import new_uuid
from pyxbotagent.core.model import MESSAGE_CONTRACT
from pyxbotagent.core.protocols import RefStore
from pyxbotagent.core.refs import Freshness, ObjectRef, Origin, Recipe, Result, Subject, pending_data
from pyxbotagent.core.threads import ToolCall
from pyxbotagent.testing import MemoryStore, ask_request, chat_context

# Upper bound for waits between threads; a green run never gets near it.
WAIT_S = 5.0


def ready(handle, text: str = "Done.") -> dict[str, Any]:
    """The smallest ready Message of the handle's turn."""
    block = {"id": "b_1", "type": "text", "state": "ready", "title": None, "fallback_text": text, "claim_ids": [],
             "badges": [], "error": None, "config": {"markdown": text, "citations": []}}
    return {"schema_version": MESSAGE_CONTRACT, "id": new_uuid(), "thread_id": handle.ctx.thread_id,
            "turn_seq": handle.seq, "role": "assistant", "state": "ready", "handler": "agent",
            "created_at": handle.clock(), "blocks": [block], "claims": [], "trace": [], "usage": None,
            "standing": None, "error": None, "turn_ms": handle.elapsed_ms()}


def object_ref(ref: str, seq: int, item_id: str = "vm-1") -> ObjectRef:
    return ObjectRef(ref=ref, item_id=item_id, platform="vmware", kind="vm", name="app01", verified_by="search",
                     verified_at=1, status="determined", candidates_found=1, origin=Origin(turn_seq=seq, how="named"))


def refusal_code(call) -> str | None:
    try:
        call()
    except Refusal as exc:
        return exc.code
    return None


def in_background(book: TurnBook, request, work) -> tuple[threading.Thread, dict[str, Any]]:
    box: dict[str, Any] = {}

    def go() -> None:
        try:
            box["message"] = book.run(request, work)
        except BaseException as exc:  # noqa: BLE001 - the test reads it
            box["error"] = exc

    runner = threading.Thread(target=go, daemon=True)
    runner.start()
    return runner, box


@pytest.fixture
def book(store, clock) -> TurnBook:
    return TurnBook(store, clock=clock, turn_timeout_s=WAIT_S, replace_wait_s=0.3)


def test_a_turn_writes_everything_in_one_commit_at_its_end(book, store, ctx):
    seen: dict[str, Any] = {}

    def work(handle):
        assert isinstance(handle.store, RefStore) and handle.ctx.turn_seq == handle.seq == 1
        ref = handle.store.allocate_ref(handle.ctx, "o")
        handle.store.put_object_ref(handle.ctx, object_ref(ref, handle.seq))
        seen["in the turn"] = handle.store.get_object_ref(handle.ctx, ref).name
        seen["in the store"] = refusal_code(lambda: store.get_object_ref(ctx, ref))
        handle.store.record_tool_call(handle.ctx, ToolCall(step=1, tool="search_objects", args={"query": "app01"},
                                                           ok=True, refs_out=[ref], at=handle.clock()))
        return TurnOutput(message=ready(handle), model_profile_id="P-TEST")

    message = book.run(ask_request("Where is app01?"), work)

    assert message["state"] == "ready" and message["turn_seq"] == 1
    assert seen == {"in the turn": "app01", "in the store": "unknown_ref"}
    assert [one.ref for one in store.list_object_refs(ctx)] == ["o_1"]
    thread = store.get_thread(ctx)
    assert (thread.last_seq, thread.running_seq, thread.next_seq) == (1, None, 1)
    turn = store.get_turn(ctx, 1)
    assert (turn.state, turn.message_id, turn.tool_calls, turn.model_profile_id) == ("done", message["id"], 1,
                                                                                     "P-TEST")
    rows = store.list_messages(ctx)
    assert [(one.seq, one.role, one.text) for one in rows] == [(1, "user", "Where is app01?"), (1, "assistant", None)]
    assert rows[1].message == message
    assert [(one.turn_seq, one.call_seq) for one in store.list_tool_calls(ctx)] == [(1, 1)]


def test_a_new_turn_cancels_the_running_one_which_writes_nothing(book, store, ctx):
    started, release = threading.Event(), threading.Event()

    def slow(handle):
        handle.store.put_object_ref(handle.ctx, object_ref(handle.store.allocate_ref(handle.ctx, "o"), handle.seq))
        started.set()
        release.wait(WAIT_S)
        handle.raise_if_stopped()
        return ready(handle)

    def quick(handle):
        ref = handle.store.allocate_ref(handle.ctx, "o")  # o_1 went with the cancelled turn and is never reused
        handle.store.put_object_ref(handle.ctx, object_ref(ref, handle.seq, item_id="vm-2"))
        return ready(handle)

    first, box = in_background(book, ask_request("first", turn_token="t-1"), slow)
    assert started.wait(WAIT_S)
    second = book.run(ask_request("second", turn_token="t-2"), quick)
    first.join(WAIT_S)
    release.set()

    cancelled = box["message"]
    assert cancelled["state"] == "cancelled" and cancelled["turn_seq"] == 1
    assert cancelled["error"]["code"] == "cancelled"
    assert cancelled["error"]["detail"] == {"reason": "replaced", "by_turn_seq": 2}
    assert schemas.errors(cancelled, "message") == []
    assert second["state"] == "ready" and second["turn_seq"] == 2
    assert [(one.ref, one.item_id) for one in store.list_object_refs(ctx)] == [("o_2", "vm-2")]
    old = store.get_turn(ctx, 1)
    assert (old.state, old.cancelled_by_seq, old.cancel_reason) == ("cancelled", 2, "replaced")
    thread = store.get_thread(ctx)
    assert (thread.last_seq, thread.running_seq, thread.next_seq) == (2, None, 2)
    assert {one.seq for one in store.list_messages(ctx)} == {2}


def _raises(handle):
    handle.store.put_object_ref(handle.ctx, object_ref(handle.store.allocate_ref(handle.ctx, "o"), handle.seq))
    raise RuntimeError("the loop broke")


def _refuses(handle):
    raise Refusal("budget_exceeded", "The turn used up its model calls.")


def _breaks_the_contract(handle):
    message = ready(handle)
    message["blocks"][0]["type"] = "poem"
    return message


def _answers_another_turn(handle):
    message = ready(handle)
    message["turn_seq"] = handle.seq + 1
    return message


@pytest.mark.parametrize("work, code", [(_raises, "internal_error"), (_refuses, "budget_exceeded"),
                                        (_breaks_the_contract, "internal_error"),
                                        (_answers_another_turn, "internal_error")])
def test_a_failed_turn_writes_nothing_and_does_not_block_the_next(book, store, ctx, work, code):
    failed = book.run(ask_request("first", turn_token="t-1"), work)

    assert failed["state"] == "error" and failed["error"]["code"] == code and failed["turn_seq"] == 1
    assert schemas.errors(failed, "message") == []
    assert store.get_turn(ctx, 1).state == "error"
    assert store.list_object_refs(ctx) == [] and store.list_messages(ctx) == []
    thread = store.get_thread(ctx)
    assert (thread.last_seq, thread.running_seq) == (0, None)

    after = book.run(ask_request("second", turn_token="t-2"), ready)
    assert after["state"] == "ready" and after["turn_seq"] == 2
    assert store.get_thread(ctx).last_seq == 2


def test_a_turn_past_its_time_limit_is_stopped_and_its_late_work_is_thrown_away(store, ctx, clock):
    book = TurnBook(store, clock=clock, turn_timeout_s=0.3, replace_wait_s=0.1)
    release, finished = threading.Event(), threading.Event()
    late: dict[str, Any] = {}

    def stuck(handle):
        release.wait(WAIT_S)
        late["write"] = refusal_code(lambda: handle.store.allocate_ref(handle.ctx, "o"))
        finished.set()
        return ready(handle)

    message = book.run(ask_request("slow one", turn_token="t-1"), stuck)

    assert message["state"] == "cancelled" and message["error"]["code"] == "timeout"
    assert message["error"]["detail"] == {"reason": "timeout", "by_turn_seq": None}
    assert schemas.errors(message, "message") == []
    turn = store.get_turn(ctx, 1)
    assert (turn.state, turn.cancel_reason) == ("cancelled", "timeout")
    release.set()
    assert finished.wait(WAIT_S)
    assert late == {"write": "cancelled"}

    after = book.run(ask_request("next", turn_token="t-2"), ready)
    assert after["state"] == "ready" and after["turn_seq"] == 2
    assert {one.seq for one in store.list_messages(ctx)} == {2}
    assert store.list_object_refs(ctx) == []


def test_the_same_token_answers_the_same_turn_and_another_request_under_it_is_refused(book, store, ctx):
    ran: list[int] = []

    def work(handle):
        ran.append(handle.seq)
        return ready(handle, "Answer.")

    first = book.run(ask_request("Where is app01?", turn_token="t-1"), work)
    again = book.run(ask_request("Where is app01?", turn_token="t-1"), work)

    assert again == first and ran == [1]
    assert store.get_thread(ctx).next_seq == 1
    with pytest.raises(Refusal) as refused:
        book.run(ask_request("Where is db01?", turn_token="t-1"), work)
    assert refused.value.code == "malformed_request"


def test_a_repeated_request_joins_the_running_turn(book, store, ctx):
    started, release = threading.Event(), threading.Event()
    ran: list[int] = []

    def slow(handle):
        ran.append(handle.seq)
        started.set()
        release.wait(WAIT_S)
        return ready(handle)

    first, box1 = in_background(book, ask_request("q", turn_token="t-1"), slow)
    assert started.wait(WAIT_S)
    second, box2 = in_background(book, ask_request("q", turn_token="t-1"), slow)
    second.join(0.2)  # the repeat is waiting on the running turn, not starting its own
    assert second.is_alive()
    release.set()
    first.join(WAIT_S)
    second.join(WAIT_S)

    assert box1["message"]["state"] == "ready" and box2["message"] == box1["message"]
    assert ran == [1] and store.get_thread(ctx).next_seq == 1


def test_repeating_a_cancelled_request_does_not_cancel_the_newer_turn(book, store, ctx):
    started1, started2, release = threading.Event(), threading.Event(), threading.Event()

    def slow(started):
        def work(handle):
            started.set()
            release.wait(WAIT_S)
            handle.raise_if_stopped()
            return ready(handle)
        return work

    def must_not_run(handle):
        raise AssertionError("a repeated request never starts a turn")

    first, box1 = in_background(book, ask_request("first", turn_token="t-1"), slow(started1))
    assert started1.wait(WAIT_S)
    second, box2 = in_background(book, ask_request("second", turn_token="t-2"), slow(started2))
    assert started2.wait(WAIT_S)
    first.join(WAIT_S)
    assert box1["message"]["state"] == "cancelled"

    repeat = book.run(ask_request("first", turn_token="t-1"), must_not_run)
    assert repeat["state"] == "cancelled" and repeat["error"]["detail"]["by_turn_seq"] == 2
    assert store.get_turn(ctx, 2).state == "running"

    release.set()
    second.join(WAIT_S)
    assert box2["message"]["state"] == "ready" and store.get_turn(ctx, 2).state == "done"


def test_a_guard_that_no_longer_holds_ends_the_turn_as_stale_write(book, store, ctx):
    def overtaken(handle):
        # a turn started behind this book's back (another worker) - the case the commit guard exists for
        store.begin_turn(ctx, turn_token=None, request_sha256="0" * 64)
        handle.store.put_object_ref(handle.ctx, object_ref(handle.store.allocate_ref(handle.ctx, "o"), handle.seq))
        return ready(handle)

    message = book.run(ask_request(), overtaken)

    assert message["state"] == "error" and message["error"]["code"] == "stale_write"
    assert store.get_turn(ctx, 1).state == "error"
    assert store.list_messages(ctx) == [] and store.list_object_refs(ctx) == []


def test_closing_the_conversation_stops_its_running_turn(book, store, ctx):
    started, release = threading.Event(), threading.Event()

    def slow(handle):
        started.set()
        release.wait(WAIT_S)
        return ready(handle)

    runner, box = in_background(book, ask_request(), slow)
    assert started.wait(WAIT_S)
    assert book.cancel_running(ctx) == [1]
    runner.join(WAIT_S)
    release.set()

    assert box["message"]["state"] == "cancelled"
    assert box["message"]["error"]["detail"] == {"reason": "closed", "by_turn_seq": None}
    assert store.get_turn(ctx, 1).cancel_reason == "closed"


def test_the_buffer_reads_its_own_writes_first_and_keeps_them_from_the_store(store, ctx, clock):
    older = store.allocate_ref(ctx, "o")
    store.put_object_ref(ctx, object_ref(older, 1))
    buffer = TurnBuffer(store, ctx.with_turn(2), seq=2, clock=clock, result_data_hours=24)

    newer = buffer.allocate_ref(ctx, "o")
    buffer.put_object_ref(ctx, object_ref(newer, 2))
    confirmed = buffer.get_object_ref(ctx, older)
    confirmed.status = "confirmed"
    buffer.put_object_ref(ctx, confirmed)
    result_ref = buffer.allocate_ref(ctx, "r")
    result = Result(ref=result_ref, tool="read_metrics", recipe=Recipe(tool="read_metrics", args={}),
                    subject=Subject(object_refs=[newer]), shape="rows", complete=True,
                    freshness=Freshness(read_at=clock()), created_at=clock(), data=pending_data(clock()))
    saved = buffer.put_result(ctx, result, [{"item_id": "vm-1", "value": 1.5}])

    assert [(one.ref, one.status) for one in buffer.object_refs_for_item(ctx, "vm-1")] == [
        ("o_1", "confirmed"), ("o_2", "determined")]
    assert store.get_object_ref(ctx, older).status == "determined"
    assert refusal_code(lambda: store.get_object_ref(ctx, newer)) == "unknown_ref"
    assert saved.data.state == "present" and saved.data.bytes > 0
    assert buffer.read_result_data(ctx, result_ref) == [{"item_id": "vm-1", "value": 1.5}]
    assert refusal_code(lambda: store.get_result(ctx, result_ref)) == "unknown_ref"
    assert refusal_code(lambda: buffer.get_object_ref(ctx, "s_1")) == "wrong_ref_kind"
    assert refusal_code(lambda: buffer.get_object_ref(chat_context(user_id=8), newer)) == "ref_not_in_context"

    buffer.seal()
    with pytest.raises(RuntimeError):
        buffer.put_object_ref(ctx, object_ref(newer, 2))


def test_one_book_per_store(clock):
    first, second = MemoryStore(clock=clock), MemoryStore(clock=clock)
    assert book_for(first) is book_for(first)
    assert book_for(first) is not book_for(second)
