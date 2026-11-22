"""Following a turn: events arrive in order, the turn keeps one message id throughout, and an unfollowed caller
still gets its answer."""

from __future__ import annotations

import threading
from typing import Any

import pytest

from pyxbotagent.agent.turns import (UNDERSTANDING, TurnBook, TurnOutput, TurnWatch, following, turn_progress)
from pyxbotagent.core import schemas
from pyxbotagent.core.ids import new_uuid
from pyxbotagent.core.model import MESSAGE_CONTRACT
from pyxbotagent.testing import ask_request

# Upper bound for waits between threads; a green run never gets near it.
WAIT_S = 5.0


def ready(handle, text: str = "Done.") -> dict[str, Any]:
    """The smallest ready Message of the handle's turn, with an id of its own (not the turn's)."""
    block = {"id": "b_1", "type": "text", "state": "ready", "title": None, "fallback_text": text, "claim_ids": [],
             "badges": [], "error": None, "config": {"markdown": text, "citations": []}}
    return {"schema_version": MESSAGE_CONTRACT, "id": new_uuid(), "thread_id": handle.ctx.thread_id,
            "turn_seq": handle.seq, "role": "assistant", "state": "ready", "handler": "agent",
            "created_at": handle.clock(), "blocks": [block], "claims": [], "trace": [], "usage": None,
            "standing": None, "error": None, "turn_ms": handle.elapsed_ms()}


@pytest.fixture
def book(store, clock) -> TurnBook:
    return TurnBook(store, clock=clock, turn_timeout_s=WAIT_S, replace_wait_s=0.3)


class Heard:
    def __init__(self) -> None:
        self.events: list[dict[str, Any]] = []
        self.lock = threading.Lock()
        self.watch = TurnWatch(self.add)

    def add(self, event: dict[str, Any]) -> None:
        with self.lock:
            self.events.append(event)

    def names(self) -> list[str]:
        with self.lock:
            return [one["event"] for one in self.events]

    def notes(self) -> list[str | None]:
        with self.lock:
            return [one.get("note") for one in self.events if one["event"] == "status"]


def run_followed(book: TurnBook, request, work, heard: Heard) -> dict[str, Any]:
    with following(heard.watch):
        return book.run(request, work)


def in_background(call) -> tuple[threading.Thread, dict[str, Any]]:
    box: dict[str, Any] = {}

    def go() -> None:
        try:
            box["message"] = call()
        except BaseException as exc:  # noqa: BLE001 - the test reads it
            box["error"] = exc

    thread = threading.Thread(target=go, daemon=True)
    thread.start()
    return thread, box


def test_a_followed_turn_is_heard_from_accepted_through_every_step_it_reports(book, store, ctx):
    heard = Heard()

    def work(handle):
        progress = turn_progress()
        progress.step("calling_tool", "Finding app01…", tool="search_objects")
        progress.step("composing", "Composing the answer…", tool="compose_answer")
        return TurnOutput(message=ready(handle))

    message = run_followed(book, ask_request("Where is app01?"), work, heard)

    assert heard.names() == ["accepted", "status", "status", "status"]
    assert heard.notes() == [UNDERSTANDING, "Finding app01…", "Composing the answer…"]
    assert [one["seq"] for one in heard.events] == [1, 2, 3, 4]
    for event in heard.events:
        assert schemas.errors(event, "stream-event") == [], event
        assert (event["thread_id"], event["turn_seq"], event["turn_token"]) == (ctx.thread_id, 1, "turn-1")
    # the accepted event names the same message id the store keeps
    assert heard.events[0]["message_id"] == message["id"]
    assert store.get_turn(ctx, 1).message_id == message["id"]
    assert store.list_messages(ctx)[1].message["id"] == message["id"]


def test_a_caller_that_does_not_follow_the_turn_gets_the_same_answer_and_hears_nothing(book, store, ctx):
    # the counterpart: without a watch nothing is told to anybody, and the answer is the work's answer
    def work(handle):
        turn_progress().step("calling_tool", "Finding app01…", tool="search_objects")
        return TurnOutput(message=ready(handle, "Plain."))

    message = book.run(ask_request("Where is app01?"), work)

    assert message["state"] == "ready" and message["blocks"][0]["fallback_text"] == "Plain."
    assert store.get_turn(ctx, 1).state == "done"


def test_outside_a_turn_the_progress_says_nothing():
    turn_progress().step("calling_tool", "Finding app01…", tool="search_objects")  # no turn, no error, no event


def test_every_turn_has_a_message_id_of_its_own(book):
    heard_one, heard_two = Heard(), Heard()
    first = run_followed(book, ask_request("One?", turn_token="t-1"), lambda h: TurnOutput(message=ready(h)),
                         heard_one)
    second = run_followed(book, ask_request("Two?", turn_token="t-2"), lambda h: TurnOutput(message=ready(h)),
                          heard_two)
    assert first["id"] != second["id"]
    assert heard_one.events[0]["message_id"] == first["id"] and heard_two.events[0]["message_id"] == second["id"]


def test_a_turn_whose_caller_went_away_is_stopped_as_closed_and_keeps_nothing(book, store, ctx):
    heard = Heard()
    started, release = threading.Event(), threading.Event()

    def work(handle):
        started.set()
        release.wait(WAIT_S)
        handle.raise_if_stopped()
        return TurnOutput(message=ready(handle))

    thread, box = in_background(lambda: run_followed(book, ask_request("Slow?"), work, heard))
    assert started.wait(WAIT_S)
    heard.watch.leave()
    thread.join(WAIT_S)
    release.set()

    message = box["message"]
    assert message["state"] == "cancelled" and message["error"]["detail"]["reason"] == "closed"
    # the cancelled message is the turn's own: the id its accepted event named
    assert message["id"] == heard.events[0]["message_id"]
    turn = store.get_turn(ctx, 1)
    assert (turn.state, turn.cancel_reason) == ("cancelled", "closed")
    assert store.list_messages(ctx) == []


def test_leaving_after_the_answer_stops_nothing(book, store, ctx):
    heard = Heard()
    message = run_followed(book, ask_request("Quick?"), lambda h: TurnOutput(message=ready(h)), heard)
    heard.watch.leave()
    assert message["state"] == "ready" and store.get_turn(ctx, 1).state == "done"


def test_the_same_request_again_follows_the_running_turn_from_its_first_event(book, store, ctx):
    first, second = Heard(), Heard()
    started, release = threading.Event(), threading.Event()

    def work(handle):
        turn_progress().step("calling_tool", "Finding app01…", tool="search_objects")
        started.set()
        release.wait(WAIT_S)
        return TurnOutput(message=ready(handle))

    request = ask_request("Where is app01?", turn_token="same")
    one, box_one = in_background(lambda: run_followed(book, request, work, first))
    assert started.wait(WAIT_S)
    two, box_two = in_background(lambda: run_followed(book, request, work, second))

    # the second caller left; the first still follows the turn, so it runs on
    for _ in range(100):
        if len(second.events) >= 3:
            break
        threading.Event().wait(0.02)
    assert second.names()[:3] == ["accepted", "status", "status"]
    assert second.notes()[:2] == [UNDERSTANDING, "Finding app01…"]
    second.watch.leave()
    release.set()
    one.join(WAIT_S)
    two.join(WAIT_S)
    assert box_one["message"]["state"] == "ready"
    assert box_one["message"]["id"] == first.events[0]["message_id"] == second.events[0]["message_id"]
    assert store.get_turn(ctx, 1).state == "done"


def test_duplicate_disconnect_before_original_starts_following_cannot_cancel_it(book, store, ctx, monkeypatch):
    first, second = Heard(), Heard()
    paused, resume, release, duplicate_listening = (threading.Event() for _ in range(4))
    follow = book._followed
    await_result = book._await

    def delayed(call, live, watch, *args):
        if watch is first.watch:
            paused.set()
            assert resume.wait(WAIT_S)
        return follow(call, live, watch, *args)

    monkeypatch.setattr(book, "_followed", delayed)
    def listening(call, live):
        # Only the duplicate can arrive here while the original is paused; _tie is already attached.
        if not resume.is_set():
            duplicate_listening.set()
        return await_result(call, live)
    monkeypatch.setattr(book, "_await", listening)

    def work(handle):
        assert release.wait(WAIT_S)
        return TurnOutput(message=ready(handle))

    request = ask_request("Same request?", turn_token="same")
    one, box_one = in_background(lambda: run_followed(book, request, work, first))
    two = None
    try:
        assert paused.wait(WAIT_S)
        two, box_two = in_background(lambda: run_followed(book, request, work, second))
        assert duplicate_listening.wait(WAIT_S)
        second.watch.leave()
        assert store.get_turn(ctx, 1).state == "running"
    finally:
        resume.set()
        release.set()
        one.join(WAIT_S)
        if two is not None:
            two.join(WAIT_S)
    assert box_one["message"]["state"] == box_two["message"]["state"] == "ready"
    assert store.get_turn(ctx, 1).state == "done"


def test_a_turn_already_answered_is_answered_again_without_events(book):
    # the counterpart of joining: the same request after its turn ended gets the stored answer and no events
    request = ask_request("Where is app01?", turn_token="again")
    answered = book.run(request, lambda h: TurnOutput(message=ready(h)))
    heard = Heard()
    again = run_followed(book, request, lambda h: pytest.fail("no second turn runs"), heard)
    assert again == answered and heard.events == []


def test_a_listener_that_fails_never_fails_the_turn(book):
    def broken(event):
        raise RuntimeError("the listener broke")

    with following(TurnWatch(broken)):
        message = book.run(ask_request("Where is app01?"), lambda h: TurnOutput(message=ready(h)))
    assert message["state"] == "ready"


def test_a_step_note_is_one_line_of_at_most_two_hundred_characters(book):
    heard = Heard()

    def work(handle):
        turn_progress().step("calling_tool", "Finding\n" + "x" * 400, tool="search_objects")
        return TurnOutput(message=ready(handle))

    run_followed(book, ask_request("Long?"), work, heard)
    note = heard.notes()[1]
    assert "\n" not in note and len(note) <= 200 and note.endswith("…")
    assert schemas.errors(heard.events[2], "stream-event") == []
