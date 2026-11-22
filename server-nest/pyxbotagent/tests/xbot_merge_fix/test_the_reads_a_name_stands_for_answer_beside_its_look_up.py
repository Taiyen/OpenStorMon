"""A name look-up of words that name a kind stands aside when the turn answered from the reads the name stands for."""

from __future__ import annotations

from typing import Any

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core import schemas

from .conftest import HELD, said, told

COUNT = "how many OS Agent Servers are there?"
#: the part of the words the lab's model looked up as a name once the whole words were read as NG's
LOOK_UP = tool_calls(("search_objects", {"query": "Agent Servers"}))
EVERY_READ = tool_calls(("list_objects", {"scope": {"platforms": ["linux", "as400"], "kind": "server"}}),
                        ("list_objects", {"scope": {"platform": "solaris", "kind": "osagent"}}))
UNION = tool_calls(("combine_selections", {"op": "union", "a": "s_1", "b": "s_2"}))
EVERY_AGENT = HELD[("linux", "server")] + HELD[("as400", "server")] + HELD[("solaris", "osagent")]


def _drafts(count_ref: str) -> dict[str, Any]:
    return {"claims": [{"kind": "count", "result_refs": [count_ref]}, {"kind": "absence", "result_refs": ["r_1"]}]}


def _held(estate, *grains: tuple[str, str]) -> None:
    estate.search("Agent Servers")
    for platform, kind in grains:
        estate.items(platform, kind)


def _topic_failures(message) -> list[dict[str, Any]]:
    return [claim for claim in message["claims"]
            if not claim["verification"]["passed"] and claim["verification"]["rule"] == "R-TOPIC"]


def test_a_count_over_the_union_of_every_read_of_the_name_answers_alone(real_turn, estate):
    _held(estate, ("linux", "server"), ("as400", "server"), ("solaris", "osagent"))
    message, model = real_turn(COUNT, [LOOK_UP, EVERY_READ, UNION, tool_calls(("compose_answer", _drafts("r_4"))),
                                       tool_calls(("compose_answer", _drafts("r_4")))])
    assert told(model.requests[1])["refs_out"]["result_ref"] == "r_1"
    assert told(model.requests[3])["refs_out"]["result_ref"] == "r_4"
    assert not schemas.errors(message, "message")
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["verification"]["passed"], claim["text"]
    assert claim["count"] == EVERY_AGENT
    assert "No object named" not in said(message) and "kind of object" not in said(message)
    # nothing was left for the model to put right
    assert len(model.requests) == 4


def test_a_union_that_takes_one_read_of_the_name_twice_still_answers_alone(real_turn, estate):
    _held(estate, ("linux", "server"), ("as400", "server"), ("solaris", "osagent"))
    again = tool_calls(("combine_selections", {"op": "union", "a": "s_3", "b": "s_1"}))
    message, model = real_turn(COUNT, [LOOK_UP, EVERY_READ, UNION, again,
                                       tool_calls(("compose_answer", _drafts("r_5"))),
                                       tool_calls(("compose_answer", _drafts("r_5")))])
    assert told(model.requests[4])["refs_out"]["result_ref"] == "r_5"
    assert not schemas.errors(message, "message")
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["verification"]["passed"] and claim["count"] == EVERY_AGENT
    assert len(model.requests) == 5


def test_a_count_of_a_kind_ng_labels_with_the_name_answers_beside_the_look_up(real_turn, estate):
    # the count of Solaris's kind reads the whole name, so NG is asked for the name's servers too
    _held(estate, ("solaris", "osagent"), ("linux", "server"), ("as400", "server"))
    osagents = tool_calls(("list_objects", {"scope": {"platform": "solaris", "kind": "osagent"}, "count_only": True}))
    message, model = real_turn(COUNT, [LOOK_UP, osagents, tool_calls(("compose_answer", _drafts("r_2"))),
                                       tool_calls(("compose_answer", _drafts("r_2")))])
    assert not schemas.errors(message, "message")
    assert not _topic_failures(message), said(message)
    [claim] = [one for one in message["claims"] if one["kind"] == "count"]
    assert claim["verification"]["passed"] and claim["count"] == EVERY_AGENT
    assert "No object named" not in said(message)


def _count_kept_beside_the_failed_look_up(message, model) -> dict[str, Any]:
    assert told(model.requests[3])["refs_out"]["result_ref"] == "r_4"
    assert not schemas.errors(message, "message")
    [count] = [one for one in message["claims"] if one["kind"] == "count"]
    assert count["verification"]["passed"], count["text"]
    [claim] = _topic_failures(message)
    assert "No object named" not in said(message)
    return claim


def test_counterexample_a_union_with_a_kind_the_words_do_not_name_leaves_the_look_up_failed(real_turn, estate):
    _held(estate, ("linux", "server"), ("as400", "server"), ("vmware", "vm"), ("solaris", "osagent"))
    other = tool_calls(("list_objects", {"scope": {"platforms": ["linux", "as400"], "kind": "server"}}),
                       ("list_objects", {"scope": {"platform": "vmware", "kind": "vm"}}))
    message, model = real_turn(COUNT, [LOOK_UP, other, UNION, tool_calls(("compose_answer", _drafts("r_4"))),
                                       tool_calls(("compose_answer", _drafts("r_4")))])
    claim = _count_kept_beside_the_failed_look_up(message, model)
    assert "kind of object" in claim["text"]
    assert len(model.requests) == 5


def test_counterexample_a_set_taken_away_from_a_read_of_the_name_is_not_its_reads_combined(real_turn, estate):
    _held(estate, ("linux", "server"), ("as400", "server"), ("solaris", "osagent"))
    subtract = tool_calls(("combine_selections", {"op": "subtract", "a": "s_1", "b": "s_2"}))
    message, model = real_turn(COUNT, [LOOK_UP, EVERY_READ, subtract, tool_calls(("compose_answer", _drafts("r_4"))),
                                       tool_calls(("compose_answer", _drafts("r_4")))])
    # both reads took the whole name, so one taken from the other is refused and nothing is counted
    refused = told(model.requests[3])["error"]
    assert refused["code"] == "malformed_request" and "the whole of the name" in refused["message"]
    assert not schemas.errors(message, "message")
    assert not [one for one in message["claims"] if one["verification"]["passed"]], said(message)
    [_claim] = _topic_failures(message)
    assert "No object named" not in said(message)
    assert len(model.requests) == 5
