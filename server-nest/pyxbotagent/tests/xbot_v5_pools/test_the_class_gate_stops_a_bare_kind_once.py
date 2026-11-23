"""The class gate stops a kind sent alone once per turn; the same call sent again reads the kind alone, and the
answer check no longer sends a wider count back."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls

from .conftest import LAB_CLASS_OF, answers, compose

EVERY_PLATFORM = sorted(LAB_CLASS_OF)
PUT_RIGHT_SAYS = "The kind also exists outside the class named in the question."
#: Totals, exclusions and globals that say the kind once, right after the class word: the model knows better.
WIDER = ["How many storage pools are there, and how many in total?",
         "How many storage pools do we have out of how many overall?",
         "Excluding storage pools, what is left?",
         "How many storage pools are there across all classes?",
         "Kolik je storage pools a kolik celkem?",
         "Kolik je poolů kromě storage pools?",
         "Které pooly nejsou storage pools?"]
BARE = {"scope": {"kind": "pool"}, "count_only": True}


def _last(request: dict[str, Any], tool: str, nth: int = 1) -> dict[str, Any]:
    return [one for one in reversed(answers(request)) if one.get("tool") == tool and "refs_out" in one][nth - 1]


def _count_of_last(request: dict[str, Any]) -> dict[str, Any]:
    found = [one for one in reversed(answers(request)) if one.get("tool") == "list_objects" and "refs_out" in one]
    if not found:
        return compose([{"kind": "unavailable", "result_refs": [], "unavailable_reason": "unknown_scope_value"}])
    return compose([{"kind": "count", "result_refs": [found[0]["refs_out"]["result_ref"]]}])


def _both(request: dict[str, Any]) -> dict[str, Any]:
    return compose([{"kind": "count", "result_refs": [_last(request, "list_objects", 2)["refs_out"]["result_ref"]]},
                    {"kind": "count", "result_refs": [_last(request, "list_objects", 1)["refs_out"]["result_ref"]]}])


def _badges(message: dict[str, Any]) -> list[str]:
    return [badge["text"] for block in message["blocks"] for badge in block.get("badges") or []]


@pytest.mark.parametrize("sentence", WIDER)
def test_the_kind_alone_is_stopped_once_and_read_when_sent_again(turn, sentence):
    message, _adapter = turn(sentence, [tool_calls(("list_objects", BARE)), tool_calls(("list_objects", BARE)),
                                        _count_of_last, tool_calls()])
    steps = [step for step in message["trace"] if step.get("tool") == "list_objects"]
    assert steps[0].get("refusal_code") == "unknown_scope_value" and PUT_RIGHT_SAYS in steps[0]["summary"], steps
    assert steps[1].get("refusal_code") is None, steps
    assert [claim.get("count") for claim in message["claims"] if claim["kind"] == "count"] == [10], message["claims"]
    assert not [badge for badge in _badges(message) if "not only of" in badge], _badges(message)


def test_a_third_identical_call_is_not_run_again(turn):
    message, _adapter = turn("Excluding storage pools, what is left?", [
        tool_calls(("list_objects", BARE)), tool_calls(("list_objects", BARE)), tool_calls(("list_objects", BARE)),
        _count_of_last, tool_calls()])
    steps = [step for step in message["trace"] if step.get("tool") == "list_objects"]
    assert [step.get("refusal_code") for step in steps[:2]] == ["unknown_scope_value", None], steps
    assert "not run again" in steps[2]["summary"], steps


def test_the_class_said_and_the_total_asked_beside_it_are_one_answer(turn):
    message, _adapter = turn("How many storage pools are there, and how many in total?", [
        tool_calls(("list_objects", {"scope": {"class": "storage", "kind": "pool"}, "count_only": True})),
        tool_calls(("list_objects", {"scope": {"kind": "pool", "platforms": EVERY_PLATFORM}, "count_only": True})),
        _both, tool_calls()])
    assert [claim.get("count") for claim in message["claims"]] == [7, 10], message["claims"]
    assert not [badge for badge in _badges(message) if "not only of" in badge], _badges(message)
