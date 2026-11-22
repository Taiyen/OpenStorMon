"""Two listings that each read the whole name are never taken from each other: the part must be read on its own."""

from __future__ import annotations

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.testing.fake_ng import normalize_path

from .conftest import EVERY_AGENT, compose_over_last, counted, send_again, told, tool_answers

SERVERS = {"platforms": ["linux", "as400", "windows"], "kind": "server"}
CDOM = {"platform": "solaris", "kind": "cdom"}
SOLARIS = {"platform": "solaris", "kind": "osagent"}
SAME_NAME = "each read as the whole of the name in the question"
READ_THE_PART = "list_objects with a scope that names only that part"


@pytest.fixture(autouse=True)
def no_configuration(fake_ng):
    """NG's configuration door, which the answer over a combined set asks, holds nothing for these objects."""
    play = fake_ng._play

    def answer(method, path, payload):
        if method == "POST" and normalize_path(path) == "exporter/configuration":
            fake_ng.requests.append((method, normalize_path(path), payload))
            return {}
        return play(method, path, payload)

    fake_ng._play = answer


def _passed_none(message) -> bool:
    return any(claim["kind"] == "none_passed" and claim["verification"]["passed"] for claim in message["claims"])


def _cannot_answer(request):
    return tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "result_refs": [],
                                                      "unavailable_reason": "malformed_request"}]}))


def _refused_twice(real_turn, sentence: str, first, part, op: str):
    """The model follows the refusal: it reads the part again, combines again, then says it could not answer."""
    message, model = real_turn(sentence, [
        tool_calls(first), tool_calls(part),
        tool_calls(("combine_selections", {"op": op, "a": "s_1", "b": "s_2"})),
        tool_calls(part),
        tool_calls(("combine_selections", {"op": op, "a": "s_1", "b": "s_3"})),
        _cannot_answer, send_again, send_again,
    ])
    return message, tool_answers(model, "combine_selections")


def _is_the_guard(answer) -> None:
    assert "summary" not in answer, answer["summary"]
    assert answer["error"]["code"] == "malformed_request"
    assert f"Both sets are the same {EVERY_AGENT} objects, {SAME_NAME}" in answer["error"]["message"]
    assert READ_THE_PART in answer["error"]["detail"]["next_step"]


@pytest.mark.parametrize("sentence, part, op", [
    ("které OS Agent servery nejsou CDOMy?", CDOM, "subtract"),
    ("kolik OS Agent serverů není na Solarisu?", SOLARIS, "subtract"),
    ("které OS Agent servery jsou CDOMy?", CDOM, "intersect"),
])
def test_a_part_read_as_the_whole_name_is_refused_never_said_as_none(real_turn, estate, sentence, part, op):
    estate.agent_list().every_kind()
    message, combined = _refused_twice(real_turn, sentence, ("list_objects", {"scope": SERVERS}),
                                       ("list_objects", {"scope": part}), op)
    assert len(combined) == 2
    for answer in combined:
        _is_the_guard(answer)
    assert not _passed_none(message), counted(message)
    assert [claim["kind"] for claim in message["claims"]] == ["unavailable"]


def test_the_devices_of_a_platform_read_as_the_whole_name_are_refused_beside_the_name(real_turn, estate):
    estate.agent_list().every_kind().devices("solaris", "osagent")
    message, combined = _refused_twice(real_turn, "kolik OS Agent serverů není na Solarisu?",
                                       ("list_objects", {"scope": SERVERS}), ("devices", {"platform": "solaris"}),
                                       "subtract")
    for answer in combined:
        _is_the_guard(answer)
    assert not _passed_none(message)


def test_counterexample_a_part_the_words_read_is_taken_from_the_name(real_turn, estate):
    estate.agent_list().every_kind()
    message, model = real_turn("how many OS Agent servers are not CDOMs?", [
        tool_calls(("list_objects", {"scope": SERVERS})), tool_calls(("list_objects", {"scope": CDOM})),
        tool_calls(("combine_selections", {"op": "subtract", "a": "s_1", "b": "s_2"})),
        compose_over_last(), send_again, send_again,
    ])
    [left] = tool_answers(model, "combine_selections")
    summary = left["summary"]
    assert (summary["size_a"], summary["size_b"], summary["size"]) == (EVERY_AGENT, 2, EVERY_AGENT - 2), summary
    assert counted(message)[0].startswith(f"{EVERY_AGENT - 2} objects")


def test_counterexample_a_first_set_reaching_past_the_name_loses_the_whole_name(real_turn, estate):
    estate.agent_list().every_kind()
    message, model = real_turn("how many Power servers and Solaris OS Agents are not OS Agent servers?", [
        tool_calls(("list_objects", {"scope": {"platform": "power", "kind": "server"}})),
        tool_calls(("list_objects", {"scope": SOLARIS})),
        tool_calls(("combine_selections", {"op": "union", "a": "s_1", "b": "s_2"})),
        tool_calls(("list_objects", {"scope": SERVERS})),
        tool_calls(("combine_selections", {"op": "subtract", "a": "s_3", "b": "s_4"})),
        compose_over_last(), send_again, send_again,
    ])
    union, left = tool_answers(model, "combine_selections")
    assert union["summary"]["size"] == 2 + 8
    # the Power servers are all that is left: the name's Solaris OS Agents go with it
    assert (left["summary"]["size_b"], left["summary"]["size"]) == (EVERY_AGENT, 2), left["summary"]


def test_counterexample_a_union_of_two_reads_of_the_whole_name_is_the_whole_name(real_turn, estate):
    estate.agent_list().every_kind()
    _message, model = real_turn("které OS Agent servery nejsou CDOMy?", [
        tool_calls(("list_objects", {"scope": SERVERS})), tool_calls(("list_objects", {"scope": CDOM})),
        tool_calls(("combine_selections", {"op": "union", "a": "s_1", "b": "s_2"})),
        compose_over_last(), send_again, send_again,
    ])
    [combined] = tool_answers(model, "combine_selections")
    assert combined["summary"]["size"] == EVERY_AGENT


def test_counterexample_a_plain_listing_taken_from_itself_leaves_nothing(real_turn, estate):
    estate.agent_list().every_kind()
    _message, model = real_turn("which Solaris OS Agents are not Solaris OS Agents?", [
        tool_calls(("list_objects", {"scope": SOLARIS})),
        tool_calls(("combine_selections", {"op": "subtract", "a": "s_1", "b": "s_1"})),
        compose_over_last(), send_again, send_again,
    ])
    [left] = tool_answers(model, "combine_selections")
    assert (left["summary"]["size_a"], left["summary"]["size"]) == (8, 0), left["summary"]
    assert told(model.requests[2])["empty"]["statement"].startswith("Every member of the first set")
