"""A part of the name asked against the whole name is asked against all of it, and a membership is never 'none'."""

from __future__ import annotations

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.testing.fake_ng import normalize_path

from .conftest import EVERY_AGENT, compose_over_last, counted, send_again, tool_answers

SERVERS = {"platforms": ["linux", "as400", "windows"], "kind": "server"}
CDOM = {"platform": "solaris", "kind": "cdom"}
SOLARIS = {"platform": "solaris", "kind": "osagent"}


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


def _combined(real_turn, sentence: str, reads: list, op: str):
    message, model = real_turn(sentence, [*(tool_calls(read) for read in reads),
                                          tool_calls(("combine_selections", {"op": op, "a": "s_1", "b": "s_2"})),
                                          compose_over_last(), send_again, send_again])
    [combined] = tool_answers(model, "combine_selections")
    return message, combined


@pytest.mark.parametrize("sentence, part, op, size", [
    ("Which Solaris OS Agents are OS Agent servers?", SOLARIS, "intersect", 8),
    ("Which CDOMs are OS Agent servers?", CDOM, "intersect", 2),
    ("Are any of the Solaris CDOMs OS Agent servers?", CDOM, "intersect", 2),
    ("Which Solaris OS Agents are not OS Agent servers?", SOLARIS, "subtract", 0),
    ("Which CDOMs are not OS Agent servers?", CDOM, "subtract", 0),
])
def test_a_part_of_the_name_asked_against_the_name_is_asked_against_all_of_it(real_turn, estate, sentence, part, op,
                                                                            size):
    estate.agent_list().every_kind()
    message, combined = _combined(real_turn, sentence, [("list_objects", {"scope": part}),
                                                        ("list_objects", {"scope": SERVERS})], op)
    assert (combined["summary"]["size_b"], combined["summary"]["size"]) == (EVERY_AGENT, size), combined["summary"]
    assert not any("that its own call named" in note for note in combined["notes"]), combined["notes"]
    if size:
        assert not _passed_none(message), counted(message)


def test_a_membership_asked_with_a_part_word_the_words_do_not_read_is_refused_never_none(real_turn, estate):
    estate.agent_list().every_kind()
    message, model = real_turn("jsou CDOMy OS Agent servery?", [
        tool_calls(("list_objects", {"scope": CDOM})), tool_calls(("list_objects", {"scope": SERVERS})),
        tool_calls(("combine_selections", {"op": "intersect", "a": "s_1", "b": "s_2"})),
        tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "result_refs": [],
                                                   "unavailable_reason": "malformed_request"}]})),
        send_again, send_again,
    ])
    [combined] = tool_answers(model, "combine_selections")
    assert combined["error"]["code"] == "malformed_request", combined
    assert not _passed_none(message)


def test_counterexample_a_part_said_in_an_inflected_form_taken_from_another_part_is_that_part(real_turn, estate):
    estate.agent_list().every_kind()
    message, combined = _combined(real_turn, "Kolik Solaris OS Agent serverů nejsou CDOMy?",
                                  [("list_objects", {"scope": SOLARIS}), ("list_objects", {"scope": CDOM})],
                                  "subtract")
    assert (combined["summary"]["size_b"], combined["summary"]["size"]) == (2, 8), combined["summary"]
    assert not _passed_none(message), counted(message)
