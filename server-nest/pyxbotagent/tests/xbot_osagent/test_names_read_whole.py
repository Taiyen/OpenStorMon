"""A qualified sibling's full name is that platform alone, and a name said beside a kind's own platform is that kind."""

from __future__ import annotations

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.tools import identity

from .test_xbot_001_replays import badges, compose_over_last, every_os_agent, listed, send_again, told, tool_steps

IBM_I = "list OS Agent (IBM i) servers"
SOLARIS = "list all Solaris OS Agents"
held_or_not = pytest.mark.parametrize("warm", [False, True], ids=["cold_metadata", "warm_metadata"])


def platform_words(meta, at, sentence: str):
    return [one for one in identity.asked_scope(at(sentence), meta) if one.as_ == "platform"]


def test_the_full_name_of_a_qualified_sibling_is_read_whole(meta, at):
    [one] = platform_words(meta, at, IBM_I)
    assert one.platforms == ("as400",)
    assert one.named_kinds == ()


@held_or_not
def test_a_read_of_the_qualified_sibling_alone_passes_with_no_family_note_and_no_gap(real_turn, estate, request, warm):
    every_os_agent(estate)
    if warm:
        request.getfixturevalue("meta")
    message, model = real_turn(IBM_I, [
        tool_calls(("list_objects", {"scope": {"platform": "as400", "kind": "server"}})),
        compose_over_last(),
        send_again(),
    ])
    assert [step["refusal_code"] for step in tool_steps(message, "list_objects")] == [None]
    assert not any("The name" in note for note in told(model.requests[1]).get("notes") or [])
    # no put-right round: the answer check found nothing left out
    assert len(model.requests) == 2
    assert sorted(set(listed(message))) == [("as400", "server")]
    # the catalog's sibling line stays as it was; no line says the answer misses a reading of the name
    assert [text for text in badges(message) if "not in this answer" in text] == [
        "Servers on OS Agent (another platform of the same family) are not in this answer."]


def test_counterexample_the_head_of_the_family_still_reads_as_every_reading(meta, at):
    [one] = platform_words(meta, at, "list all OS Agent Servers")
    assert one.platforms == ("linux", "as400")
    assert one.named_kinds == (("solaris", "osagent"),)


def test_a_name_said_beside_the_platform_of_its_kind_reads_as_that_kind(meta, at):
    said = identity.asked_scope(at(SOLARIS), meta)
    assert [(one.as_, one.platforms, one.kind) for one in said] == [("platform", ("solaris",), None),
                                                                    ("kind", ("solaris",), "osagent")]


@held_or_not
def test_solaris_os_agents_are_answered_as_solaris_s_kind_alone(real_turn, estate, request, warm):
    every_os_agent(estate)
    if warm:
        request.getfixturevalue("meta")
    message, model = real_turn(SOLARIS, [
        tool_calls(("list_objects", {"scope": {"platform": "solaris", "kind": "osagent"}})),
        compose_over_last(),
        send_again(),
    ])
    assert [step["refusal_code"] for step in tool_steps(message, "list_objects")] == [None]
    assert told(model.requests[1])["notes"] == []
    assert len(model.requests) == 2
    assert sorted(set(listed(message))) == [("solaris", "osagent")]
    assert not any("not in this answer" in text for text in badges(message))
