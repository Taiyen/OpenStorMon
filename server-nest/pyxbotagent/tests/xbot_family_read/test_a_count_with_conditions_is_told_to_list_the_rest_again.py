"""A count of part of the name a listing does not widen is told to list it again without count_only and combine."""

from __future__ import annotations

from pyxbotagent.adapters.scripted import tool_calls

from . import conftest
from .conftest import badges, compose_over_last, counted, send_again, told

SERVERS = {"platforms": ["linux", "as400", "windows"], "kind": "server"}
VERSION = {"key": "agent_version", "op": "eq", "value": "4.7.2"}
SENTENCE = "how many OS Agent Servers run agent version 4.7.2?"


def version_counts(estate) -> None:
    """NG's count of each platform's servers that run the agent version, two each."""
    estate.agent_list().every_kind()
    for platform in SERVERS["platforms"]:
        estate.ng.add("POST", conftest.ITEMS, body={"subject": {"subsystem": "server", "hw_type": platform},
                                                    "conditions": [VERSION], "count": True}, response={"count": 2})


def test_a_count_with_a_condition_is_told_to_list_the_rest_of_the_name_without_count_only(real_turn, estate):
    version_counts(estate)
    message, model = real_turn(SENTENCE, [
        tool_calls(("list_objects", {"scope": SERVERS, "conditions": [VERSION], "count_only": True})),
        compose_over_last(),
        send_again,
    ])
    read = told(model.requests[1])
    # a condition is a property of one kind, so the listing reads only the scope sent
    assert read["summary"]["count"] == 6 and read["summary"]["count_only"] is True
    assert estate.items_read() == []
    [note] = [one for one in read["notes"] if one.startswith("The name OS Agent")]
    assert "scope platform solaris, kind cdom; scope platform solaris, kind osagent" in note
    assert "list this read's objects and those without count_only" in note
    [gap] = told(model.requests[2])["error"]["detail"]["errors"]
    assert "scope platform solaris, kind cdom; scope platform solaris, kind osagent" in gap
    assert "list it again without count_only" in gap
    assert "The CDOM objects of Solaris and the OS Agent objects of Solaris are not in this answer." in badges(message)
    assert len(model.requests) == 3


def test_counterexample_the_same_count_with_no_condition_reads_the_whole_name(real_turn, estate):
    version_counts(estate)
    message, model = real_turn("how many OS Agent Servers are there?", [
        tool_calls(("list_objects", {"scope": SERVERS, "count_only": True})),
        compose_over_last(),
    ])
    read = told(model.requests[1])
    assert read["summary"]["count"] == conftest.EVERY_AGENT
    assert any("nothing else to read or combine" in one for one in read["notes"])
    [text] = counted(message)
    assert text.startswith(f"{conftest.EVERY_AGENT} ")
    assert not any("not in this answer" in one for one in badges(message))
    assert len(model.requests) == 2
