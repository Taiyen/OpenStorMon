"""The answer check says the platforms of one kind the answer leaves out as one read and one line, in NG's labels."""

from __future__ import annotations

from pyxbotagent.adapters.scripted import tool_calls

from . import conftest
from .conftest import badges, compose_over_last, send_again, told

SOLARIS = {"platform": "solaris", "kind": "osagent"}
VERSION = {"key": "agent_version", "op": "eq", "value": "4.7.2"}


def test_a_count_of_the_solaris_part_with_a_condition_says_the_servers_left_out_in_one_line(real_turn, estate):
    estate.agent_list().every_kind()
    estate.ng.add("POST", conftest.ITEMS, body={"subject": {"subsystem": "osagent", "hw_type": "solaris"},
                                                "conditions": [VERSION], "count": True}, response={"count": 2})
    message, model = real_turn("how many OS Agent Servers run agent version 4.7.2?", [
        tool_calls(("list_objects", {"scope": SOLARIS, "conditions": [VERSION], "count_only": True})),
        compose_over_last(), send_again,
    ])
    assert told(model.requests[1])["summary"]["count"] == 2
    [gap] = told(model.requests[2])["error"]["detail"]["errors"]
    assert ("they leave out the Server objects of OS Agent and OS Agent (IBM i) and Windows / Hyper-V and the CDOM "
            "objects of Solaris. Read them too (scope platforms linux, as400, windows, kind server; scope platform "
            "solaris, kind cdom;") in gap
    assert [text for text in badges(message) if "not in this answer" in text] == [
        "The Server objects of OS Agent and OS Agent (IBM i) and Windows / Hyper-V and the CDOM objects of Solaris "
        "are not in this answer."]
