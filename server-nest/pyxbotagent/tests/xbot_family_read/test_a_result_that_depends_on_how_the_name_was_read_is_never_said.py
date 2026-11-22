"""A combine whose result depends on whether a set read as the whole name meant that name or a part is refused."""

from __future__ import annotations

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.testing.fake_ng import normalize_path

from .conftest import EVERY_AGENT, compose_over_last, counted, send_again, tool_answers

SERVERS = {"platforms": ["linux", "as400", "windows"], "kind": "server"}
CDOM = {"platform": "solaris", "kind": "cdom"}
LINUX = {"platform": "linux", "kind": "server"}
WINDOWS = {"platform": "windows", "kind": "server"}
POWER = {"platform": "power", "kind": "server"}
SAME_NAME = f"Both sets are the same {EVERY_AGENT} objects, each read as the whole of the name in the question"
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


def _cannot_answer(request):
    return tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "result_refs": [],
                                                      "unavailable_reason": "malformed_request"}]}))


def _passed(message, kind: str) -> list[str]:
    return [claim["text"] for claim in message["claims"] if claim["kind"] == kind and claim["verification"]["passed"]]


def _no_false_claim(message) -> None:
    assert [claim["kind"] for claim in message["claims"]] == ["unavailable"], counted(message)
    assert not _passed(message, "none_passed") and not _passed(message, "count"), counted(message)


def _is_refused(answer, whole: int, part: int, read_as_the_name: str) -> None:
    assert "summary" not in answer, answer["summary"]
    error = answer["error"]
    assert error["code"] == "malformed_request", error
    assert f"is {whole} objects for the whole name but {part} for that part" in error["message"], error["message"]
    assert error["detail"]["read_as_the_name"] == read_as_the_name
    assert READ_THE_PART in error["detail"]["next_step"]


@pytest.mark.parametrize("sentence, op, whole", [
    ("které OS Agent servery nejsou CDOMy?", "subtract", 0),
    ("které OS Agent servery jsou CDOMy?", "intersect", EVERY_AGENT),
])
def test_the_union_the_names_check_asks_for_is_a_read_of_the_name(real_turn, estate, sentence, op, whole):
    """The union of two reads of the name, then the part read again taken from it or kept in it."""
    estate.agent_list().every_kind()
    message, model = real_turn(sentence, [
        tool_calls(("list_objects", {"scope": SERVERS})), tool_calls(("list_objects", {"scope": CDOM})),
        tool_calls(("combine_selections", {"op": "union", "a": "s_1", "b": "s_2"})),
        tool_calls(("combine_selections", {"op": op, "a": "s_3", "b": "s_2"})),
        tool_calls(("list_objects", {"scope": CDOM})),
        tool_calls(("combine_selections", {"op": op, "a": "s_3", "b": "s_4"})),
        _cannot_answer, send_again, send_again])
    union, *refused = tool_answers(model, "combine_selections")
    assert union["summary"]["size"] == EVERY_AGENT
    assert len(refused) == 2
    for answer in refused:
        assert answer["error"]["code"] == "malformed_request", answer
        assert SAME_NAME in answer["error"]["message"]
    _no_false_claim(message)
    assert not any(text.startswith(f"{EVERY_AGENT} ") for text in counted(message)), counted(message)


@pytest.mark.parametrize("sentence, first, part, op, whole, truth", [
    ("kolik Windows OS Agent serverů nejsou CDOMy?", ("list_objects", {"scope": WINDOWS}),
     ("list_objects", {"scope": CDOM}), "subtract", 0, 3),
    ("kolik Linux OS Agent serverů nejsou CDOMy?", ("list_objects", {"scope": LINUX}),
     ("list_objects", {"scope": CDOM}), "subtract", 0, 36),
    ("kolik Linux OS Agent serverů není na Windowsu?", ("list_objects", {"scope": LINUX}),
     ("list_objects", {"scope": WINDOWS}), "subtract", 0, 36),
    ("kolik Linux OS Agent serverů není na Windowsu?", ("list_objects", {"scope": LINUX}),
     ("devices", {"platform": "windows"}), "subtract", 0, 36),
    ("které Linux OS Agent servery jsou CDOMy?", ("list_objects", {"scope": LINUX}),
     ("list_objects", {"scope": CDOM}), "intersect", 36, 0),
    ("kolik je Linux OS Agent serverů nebo CDOMy?", ("list_objects", {"scope": LINUX}),
     ("list_objects", {"scope": CDOM}), "union", EVERY_AGENT, 38),
])
def test_a_part_read_as_the_whole_name_beside_another_set_is_refused(real_turn, estate, sentence, first, part, op,
                                                                    whole, truth):
    estate.agent_list().every_kind().devices("windows", "server")
    message, model = real_turn(sentence, [
        tool_calls(first), tool_calls(part),
        tool_calls(("combine_selections", {"op": op, "a": "s_1", "b": "s_2"})),
        tool_calls(part),
        tool_calls(("combine_selections", {"op": op, "a": "s_1", "b": "s_3"})),
        _cannot_answer, send_again, send_again])
    assert [one["summary"]["count"] for one in tool_answers(model, part[0])[-2:]] == [EVERY_AGENT, EVERY_AGENT]
    refused = tool_answers(model, "combine_selections")
    assert len(refused) == 2
    for answer, ref in zip(refused, ("s_2", "s_3")):
        _is_refused(answer, whole, truth, ref)
    _no_false_claim(message)


@pytest.mark.parametrize("sentence, first, second, op, size", [
    ("Which Linux servers are not OS Agent servers?", LINUX, SERVERS, "subtract", 0),
    ("Which Windows servers are not OS Agent servers?", WINDOWS, SERVERS, "subtract", 0),
    ("how many OS Agent servers are not Windows servers?", SERVERS, WINDOWS, "subtract", EVERY_AGENT - 3),
    ("Which CDOMs are OS Agent servers?", CDOM, SERVERS, "intersect", 2),
    ("kolik je OS Agent serverů?", SERVERS, CDOM, "union", EVERY_AGENT),
    ("kolik Power serverů není mezi OS Agent servery na Windowsu?", POWER, WINDOWS, "subtract", 2),
])
def test_counterexample_a_result_the_same_for_the_name_and_its_part_is_answered(real_turn, estate, sentence, first,
                                                                               second, op, size):
    estate.agent_list().every_kind()
    _message, model = real_turn(sentence, [
        tool_calls(("list_objects", {"scope": first})), tool_calls(("list_objects", {"scope": second})),
        tool_calls(("combine_selections", {"op": op, "a": "s_1", "b": "s_2"})),
        compose_over_last(), send_again, send_again])
    [combined] = tool_answers(model, "combine_selections")
    assert combined["summary"]["size"] == size, combined["summary"]
