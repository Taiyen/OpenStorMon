"""A look-up by name of words that name a kind stands aside when the same turn read that kind and answered from it."""

from __future__ import annotations

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core import schemas
from pyxbotagent.tools import identity, relations

#: the platform and its kind said apart, so the model's search of them together is a look-up by name
COUNT = "how many ESXi hosts does VMware have?"
LOOK_UP = tool_calls(("search_objects", {"query": "VMware ESXi"}))
TAGS = [{"tag_id": "t-1", "label": "LukasMorphs", "category": None},
        {"tag_id": "t-2", "label": "Test1CG", "category": None}]


def _estate(world, fake_ng, made) -> None:
    world.registry.tool("search_objects")(identity.search_objects)
    world.registry.tool("list_objects")(identity.list_objects)
    fake_ng.add("GET", "architecture/search", params={"search": "VMware ESXi", "limit": made.SEARCH_READ},
                response=made.search_answer())


def _kind_read(fake_ng, platform: str, kind: str, count: int):
    fake_ng.add("POST", "architecture/items", body={"subject": {"subsystem": kind, "hw_type": platform},
                                                    "count": True}, response={"count": count})
    return tool_calls(("list_objects", {"scope": {"platform": platform, "kind": kind}, "count_only": True}))


def _said(message) -> str:
    return " ".join([block["fallback_text"] for block in message["blocks"]]
                    + [claim["text"] for claim in message["claims"]])


def _topic_failures(message) -> list[dict]:
    return [claim for claim in message["claims"]
            if not claim["verification"]["passed"] and claim["verification"]["rule"] == "R-TOPIC"]


def test_a_count_of_the_kind_read_answers_beside_the_name_look_up(turn, world, fake_ng, made):
    _estate(world, fake_ng, made)
    drafts = {"claims": [{"kind": "count", "result_refs": ["r_2"]}, {"kind": "absence", "result_refs": ["r_1"]}]}
    message, adapter = turn(COUNT, [LOOK_UP, _kind_read(fake_ng, "vmware", "esxi", 36),
                                    tool_calls(("compose_answer", drafts)), tool_calls(("compose_answer", drafts))])
    assert not schemas.errors(message, "message")
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["verification"]["passed"] and claim["count"] == 36, claim["text"]
    assert not _topic_failures(message)
    said = _said(message)
    assert "were not read" not in said and "No object named" not in said
    # nothing was left for the model to put right
    assert len(adapter.requests) == 3


def test_a_kind_read_but_not_drafted_is_never_said_to_be_unread(turn, world, fake_ng, made):
    _estate(world, fake_ng, made)
    absence = {"claims": [{"kind": "absence", "result_refs": ["r_1"]}]}
    message, adapter = turn(COUNT, [LOOK_UP, _kind_read(fake_ng, "vmware", "esxi", 36),
                                    tool_calls(("compose_answer", absence)), tool_calls(("compose_answer", absence))])
    assert not schemas.errors(message, "message")
    [claim] = _topic_failures(message)
    assert "kind of object" in claim["text"]
    said = _said(message)
    assert "were not read" not in said and "list the objects of that kind" not in said
    assert "No object named" not in said
    # the model was pointed at the read it already has
    told = " ".join(str(one.get("content") or "") for request in adapter.requests[3:] for one in request["messages"])
    assert "R-TOPIC" in told and "r_2" in told
    assert len(adapter.requests) == 4


def test_a_passing_claim_over_another_read_leaves_the_name_look_up_failed(turn, world, fake_ng, made):
    _estate(world, fake_ng, made)
    world.registry.tool("tags")(relations.tags)
    fake_ng.add("GET", "tags", response=TAGS)
    drafts = {"claims": [{"kind": "count", "result_refs": ["r_2"]}, {"kind": "absence", "result_refs": ["r_1"]}]}
    message, adapter = turn(COUNT, [LOOK_UP, tool_calls(("tags", {"op": "list"})),
                                    tool_calls(("compose_answer", drafts)), tool_calls(("compose_answer", drafts))])
    assert not schemas.errors(message, "message")
    [claim] = _topic_failures(message)
    assert "kind of object" in claim["text"] and "were not read" in claim["text"]
    assert "No object named" not in _said(message)
    assert len(adapter.requests) == 4


def test_a_passing_count_of_a_kind_the_words_do_not_name_leaves_the_look_up_failed(turn, world, fake_ng, made):
    _estate(world, fake_ng, made)
    drafts = {"claims": [{"kind": "count", "result_refs": ["r_2"]}, {"kind": "absence", "result_refs": ["r_1"]}]}
    message, adapter = turn(COUNT, [LOOK_UP, _kind_read(fake_ng, "vmware", "vm", 12),
                                    tool_calls(("compose_answer", drafts)), tool_calls(("compose_answer", drafts))])
    assert not schemas.errors(message, "message")
    [claim] = _topic_failures(message)
    assert "were not read" in claim["text"]
    assert "No object named" not in _said(message)
    assert len(adapter.requests) == 4
