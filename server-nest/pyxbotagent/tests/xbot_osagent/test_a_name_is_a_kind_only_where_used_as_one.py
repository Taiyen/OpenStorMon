"""A name reads as another platform's kind of that name only where it is used as a kind, not where it qualifies one."""

from __future__ import annotations

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.tools import identity

from . import conftest
from .test_xbot_001_replays import PLATFORMS_PART, badges, every_os_agent, follow, listed, send_again, told, tool_steps

BOTH_NAMED = "how many OS Agent servers and Solaris LDOMs are there?"
FAMILY = ("linux", "as400")


def said(meta, at, sentence: str) -> list[tuple[str, tuple[str, ...], str | None]]:
    return [(one.as_, one.platforms, one.kind) for one in identity.asked_scope(at(sentence), meta)]


@pytest.mark.parametrize("sentence", [BOTH_NAMED, "compare OS Agent servers with Solaris",
                                      "list Solaris zones and OS Agent jobs"])
def test_a_name_qualifying_a_kind_of_its_own_platforms_keeps_the_family_reading(meta, at, sentence):
    words = said(meta, at, sentence)
    assert ("platform", FAMILY, None) in words
    assert ("kind", ("solaris",), "osagent") not in words


@pytest.mark.parametrize("sentence", ["list all Solaris OS Agents", "list OS Agents on Solaris"])
def test_counterexample_a_name_used_as_a_kind_next_to_its_owner_is_that_kind(meta, at, sentence):
    words = said(meta, at, sentence)
    assert ("kind", ("solaris",), "osagent") in words
    assert not any(one[0] == "platform" and set(one[1]) & set(FAMILY) for one in words)


def test_counterexample_an_owner_said_away_from_the_name_leaves_it_the_family(meta, at):
    words = said(meta, at, "how many Solaris LDOMs and OS Agents are there?")
    assert ("platform", FAMILY, None) in words
    assert ("kind", ("solaris",), "osagent") not in words


def test_both_named_replayed_the_refusal_keeps_the_os_agent_platforms_and_counts_no_other_server(
        real_turn, estate, monkeypatch):
    monkeypatch.setitem(conftest.HELD, ("solaris", "ldom"), 2)
    every_os_agent(estate)
    estate.items("solaris", "ldom").items(None, "server")
    for platform in ("power", "windows"):
        estate.items(platform, "server")
    message, model = real_turn(BOTH_NAMED, [
        tool_calls(("list_objects", {"scope": {"kind": "osagentserver"}})),
        follow("list_objects"),
        tool_calls(("list_objects", {"scope": {"platform": "solaris", "kind": "ldom"}})),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_1"]},
                                                  {"kind": "count", "result_refs": ["r_2"]}],
                                       "asked": [{"form": "which", "about": []}]})),
        send_again(),
    ])
    refused = told(model.requests[1])["error"]["detail"]
    assert refused["retry_with"] == {"scope": PLATFORMS_PART}
    assert not any(one.get("outside_asked") for one in refused["kinds_like"])
    assert [step["refusal_code"] for step in tool_steps(message, "list_objects")] == ["unknown_scope_value", None,
                                                                                         None]
    assert sorted(set(listed(message))) == [("as400", "server"), ("linux", "server"), ("solaris", "ldom"),
                                            ("solaris", "osagent")]
    counted = " ".join(claim["text"] for claim in message["claims"])
    assert "Windows" not in counted and "Power" not in counted
    # the one listing of the name reads every reading of it, so nothing of it stays unread
    assert [text for text in badges(message) if "not in this answer" in text] == []
