"""When a draft is put right, the answer lists the results this turn holds ({result_ref, tool}), or says a read comes first when it holds none."""

from __future__ import annotations

import json

from pyxbotagent.agent.prompt import COMPOSE_TOOL
from pyxbotagent.agent.runner import NOTHING_READ_YET, answer_open_calls


def _step(*names: str) -> list[dict]:
    return [{"role": "assistant", "content": None,
             "tool_calls": [{"id": f"call-{index}", "name": name, "arguments": "{}"}
                            for index, name in enumerate(names)]}]


def _answer(messages: list[dict], call_id: str) -> dict:
    said = next(one for one in messages if one.get("role") == "tool" and one.get("tool_call_id") == call_id)
    return json.loads(said["content"])


def test_the_answer_to_failed_drafts_lists_the_results_of_the_turn():
    messages = _step(COMPOSE_TOOL)
    results = [{"result_ref": "r_1", "tool": "search_objects"}, {"result_ref": "r_2", "tool": "read_properties"}]
    answer_open_calls(messages, ["a existence draft failed R-SOURCE: the draft names no stored result"], results)
    error = _answer(messages, "call-0")["error"]
    assert error["detail"]["results_of_this_turn"] == results
    assert NOTHING_READ_YET.strip() not in error["message"]


def test_counterexample_a_turn_that_read_nothing_says_a_read_comes_first():
    messages = _step(COMPOSE_TOOL, "read_metrics")
    answer_open_calls(messages, ["a existence draft failed R-SOURCE: the draft names no stored result"], [])
    error = _answer(messages, "call-0")["error"]
    assert error["detail"]["results_of_this_turn"] == []
    assert NOTHING_READ_YET.strip() in error["message"]
    # a call beside compose_answer did not run, and is answered so
    assert _answer(messages, "call-1")["error"]["code"] == "malformed_request"
