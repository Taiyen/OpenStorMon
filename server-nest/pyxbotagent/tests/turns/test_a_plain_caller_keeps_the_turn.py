"""A turn stops as closed only once every caller, streaming or plain, has gone."""

from __future__ import annotations

import threading
from typing import Any

import pytest

from pyxbotagent.agent.turns import TurnBook, TurnOutput, TurnWatch, following
from pyxbotagent.core.ids import new_uuid
from pyxbotagent.core.model import MESSAGE_CONTRACT
from pyxbotagent.testing import ask_request

WAIT_S = 5.0


def _ready(handle) -> dict[str, Any]:
    block = {"id": "b_1", "type": "text", "state": "ready", "title": None, "fallback_text": "Done.", "claim_ids": [],
             "badges": [], "error": None, "config": {"markdown": "Done.", "citations": []}}
    return {"schema_version": MESSAGE_CONTRACT, "id": new_uuid(), "thread_id": handle.ctx.thread_id,
            "turn_seq": handle.seq, "role": "assistant", "state": "ready", "handler": "agent",
            "created_at": handle.clock(), "blocks": [block], "claims": [], "trace": [], "usage": None,
            "standing": None, "error": None, "turn_ms": handle.elapsed_ms()}


@pytest.fixture
def book(store, clock) -> TurnBook:
    return TurnBook(store, clock=clock, turn_timeout_s=WAIT_S, replace_wait_s=0.3)


def _in_background(call) -> tuple[threading.Thread, dict[str, Any]]:
    box: dict[str, Any] = {}

    def go() -> None:
        try:
            box["message"] = call()
        except BaseException as exc:  # noqa: BLE001 - the test reads it
            box["error"] = exc

    thread = threading.Thread(target=go, daemon=True)
    thread.start()
    return thread, box


def _slow_work(started: threading.Event, release: threading.Event):
    def work(handle):
        started.set()
        release.wait(WAIT_S)
        handle.raise_if_stopped()
        return TurnOutput(message=_ready(handle))

    return work


def _wait_until(check) -> bool:
    for _ in range(250):
        if check():
            return True
        threading.Event().wait(0.02)
    return False


def test_a_stream_that_leaves_while_a_plain_caller_waits_stops_nothing(book, store, ctx):
    started, release = threading.Event(), threading.Event()
    work = _slow_work(started, release)
    request = ask_request("Slow?", turn_token="both")
    watch = TurnWatch(lambda event: None)

    def streamed():
        with following(watch):
            return book.run(request, work)

    stream, stream_box = _in_background(streamed)
    assert started.wait(WAIT_S)
    plain, plain_box = _in_background(lambda: book.run(request, work))
    # the plain caller joins the running turn before the stream goes away
    assert _wait_until(lambda: any(len(live.followers) == 2 for lives in book._lives.values()
                                   for live in lives.values()))
    watch.leave()
    release.set()
    stream.join(WAIT_S)
    plain.join(WAIT_S)

    assert plain_box["message"]["state"] == "ready"
    assert store.get_turn(ctx, 1).state == "done"
    assert len(store.list_messages(ctx)) == 2  # the question and its answer are kept


def test_counterexample_the_last_caller_leaving_stops_the_turn_as_closed(book, store, ctx):
    started, release = threading.Event(), threading.Event()
    work = _slow_work(started, release)
    watch = TurnWatch(lambda event: None)

    def streamed():
        with following(watch):
            return book.run(ask_request("Slow?"), work)

    stream, box = _in_background(streamed)
    assert started.wait(WAIT_S)
    watch.leave()
    stream.join(WAIT_S)
    release.set()
    assert box["message"]["state"] == "cancelled" and box["message"]["error"]["detail"]["reason"] == "closed"
    assert (store.get_turn(ctx, 1).state, store.get_turn(ctx, 1).cancel_reason) == ("cancelled", "closed")
    assert store.list_messages(ctx) == []
