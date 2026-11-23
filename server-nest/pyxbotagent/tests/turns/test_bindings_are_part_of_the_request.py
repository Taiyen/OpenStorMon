"""Picked objects are part of what a turn token names; the same token with a different pick is refused.
Names and ids here are placeholders."""

from __future__ import annotations

import threading
from typing import Any

import pytest

from pyxbotagent.agent.turns import TurnBook
from pyxbotagent.core.ask import AnswerToQuestion, Binding
from pyxbotagent.core.context import request_digest
from pyxbotagent.core.errors import Refusal
from pyxbotagent.core.ids import new_uuid
from pyxbotagent.core.model import MESSAGE_CONTRACT
from pyxbotagent.testing import ask_request

WAIT_S = 5.0
MESSAGE = "show cpu app-prod"
# Golden digests; must never change.
DIGEST_OF_A_SENTENCE = "77aa0cd41d30b8b74e382655fcb9553b995b16a99961abc2c3810fd55e1d930a"
DIGEST_OF_A_CLICK = "f0940e3b5ea46bb69f705b09a9fca88bfeb7298343f9eaa81f20c95da741393e"
DIGEST_OF_EMOJI = "a86c854ce8f9d74bc8d89a80653c0392cea81b1868187fc57912f99b8d776417"


def bound(item_id: str, *, platform: str | None = None, kind: str | None = None) -> Binding:
    return Binding.model_validate({"type": "object", "range": {"start": 9, "end": 17}, "text": "app-prod",
                                   "target": {"item_id": item_id, "platform": platform, "kind": kind}})


def ready(handle, text: str = "Done.") -> dict[str, Any]:
    block = {"id": "b_1", "type": "text", "state": "ready", "title": None, "fallback_text": text, "claim_ids": [],
             "badges": [], "error": None, "config": {"markdown": text, "citations": []}}
    return {"schema_version": MESSAGE_CONTRACT, "id": new_uuid(), "thread_id": handle.ctx.thread_id,
            "turn_seq": handle.seq, "role": "assistant", "state": "ready", "handler": "agent",
            "created_at": handle.clock(), "blocks": [block], "claims": [], "trace": [], "usage": None,
            "standing": None, "error": None, "turn_ms": handle.elapsed_ms()}


@pytest.fixture
def book(store, clock) -> TurnBook:
    return TurnBook(store, clock=clock, turn_timeout_s=WAIT_S, replace_wait_s=0.3)


def test_a_sentence_without_picks_keeps_the_digest_it_always_had():
    assert request_digest(MESSAGE, None) == DIGEST_OF_A_SENTENCE
    assert request_digest(MESSAGE, None, None) == DIGEST_OF_A_SENTENCE
    assert request_digest(MESSAGE, None, []) == DIGEST_OF_A_SENTENCE
    click = AnswerToQuestion(question_id="q_1", option_id="opt_2", free_text=None)
    assert request_digest("", click, []) == DIGEST_OF_A_CLICK
    assert request_digest("show 🚀 𝔸pp cpu app-prod", None) == DIGEST_OF_EMOJI


def test_picks_change_the_digest_and_only_the_item_decides():
    plain = request_digest(MESSAGE, None)
    first = request_digest(MESSAGE, None, [bound("k8s-ns-app-prod-c1")])
    second = request_digest(MESSAGE, None, [bound("k8s-ns-app-prod-c2")])
    assert len({plain, first, second}) == 3
    # the platform and the kind are the window's hints, re-read from NG: they do not make another request
    hinted = request_digest(MESSAGE, None, [bound("k8s-ns-app-prod-c1", platform="kubernetes", kind="namespace")])
    assert hinted == first


def test_the_same_token_with_another_pick_is_refused_and_says_nothing_of_the_first_object(book, store, ctx):
    ran: list[int] = []

    def work(handle):
        ran.append(handle.seq)
        return ready(handle, "About the first one.")

    first = book.run(ask_request(MESSAGE, turn_token="t-1", bindings=[bound("k8s-ns-app-prod-c1")]), work)
    assert first["state"] == "ready"
    with pytest.raises(Refusal) as refused:
        book.run(ask_request(MESSAGE, turn_token="t-1", bindings=[bound("k8s-ns-app-prod-c2")]), work)
    assert refused.value.code == "malformed_request" and "already used" in refused.value.message
    assert ran == [1]


def test_counterexample_the_same_token_with_the_same_picks_is_the_same_turn(book, store, ctx):
    ran: list[int] = []

    def work(handle):
        ran.append(handle.seq)
        return ready(handle)

    picks = [bound("k8s-ns-app-prod-c2")]
    first = book.run(ask_request(MESSAGE, turn_token="t-1", bindings=picks), work)
    again = book.run(ask_request(MESSAGE, turn_token="t-1", bindings=[bound("k8s-ns-app-prod-c2")]), work)
    assert again == first and ran == [1] and store.get_thread(ctx).next_seq == 1


def test_a_repeated_request_with_picks_joins_the_running_turn(book, store, ctx):
    started, release = threading.Event(), threading.Event()
    ran: list[int] = []
    box: dict[str, Any] = {}

    def slow(handle):
        ran.append(handle.seq)
        started.set()
        release.wait(WAIT_S)
        return ready(handle)

    def go(name: str) -> None:
        box[name] = book.run(ask_request(MESSAGE, turn_token="t-1", bindings=[bound("k8s-ns-app-prod-c2")]), slow)

    first = threading.Thread(target=go, args=("first",), daemon=True)
    first.start()
    assert started.wait(WAIT_S)
    second = threading.Thread(target=go, args=("second",), daemon=True)
    second.start()
    second.join(0.2)
    assert second.is_alive()
    release.set()
    first.join(WAIT_S)
    second.join(WAIT_S)
    assert box["first"] == box["second"] and ran == [1]


def test_the_users_row_keeps_the_picks_beside_the_sentence(book, store, ctx):
    book.run(ask_request(MESSAGE, turn_token="t-1", bindings=[bound("k8s-ns-app-prod-c2")]), ready)
    book.run(ask_request("and memory?", turn_token="t-2"), ready)
    users = [one for one in store.list_messages(ctx) if one.role == "user"]
    assert [one.bindings for one in users] == [[bound("k8s-ns-app-prod-c2")], None]
    assert users[0].text == MESSAGE
