"""The message of a turn that ended on a refusal passes the plain-words gate like any answer."""

from __future__ import annotations

import pytest

from pyxbotagent.agent.turns import FAILED_UNSAID, TurnBook
from pyxbotagent.core.errors import Refusal
from pyxbotagent.testing import ask_request


@pytest.fixture
def book(store, clock) -> TurnBook:
    return TurnBook(store, clock=clock)


def test_a_refusal_naming_a_ref_is_not_shown(book):
    def refuses(handle):
        raise Refusal("unknown_selection", "s_3 is not kept in this conversation.")

    failed = book.run(ask_request("first", turn_token="t-1"), refuses)

    assert failed["error"]["code"] == "unknown_selection" and failed["error"]["message"] == FAILED_UNSAID


def test_counterexample_a_plain_refusal_is_said_as_it_is(book):
    def refuses(handle):
        raise Refusal("budget_exceeded", "The turn used up its model calls.")

    failed = book.run(ask_request("first", turn_token="t-1"), refuses)

    assert failed["error"]["message"] == "The turn used up its model calls."
