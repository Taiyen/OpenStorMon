"""A look-up by name answers only a sentence that says a name, never one that names a kind of object."""

from __future__ import annotations

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core import schemas
from pyxbotagent.tools import identity

COUNT = "how many OS Agent Servers are there?"


def _search(world, fake_ng, made, query: str, *rows) -> None:
    world.registry.tool("search_objects")(identity.search_objects)
    fake_ng.add("GET", "architecture/search", params={"search": query, "limit": made.SEARCH_READ},
                response=made.search_answer(*rows))


def _said(message) -> str:
    return " ".join(block["fallback_text"] for block in message["blocks"])


def _put_right_asked(adapter) -> str:
    return " ".join(str(one.get("content") or "") for request in adapter.requests[2:] for one in request["messages"])


def test_a_kind_of_object_looked_up_as_a_name_is_never_said_to_be_missing(turn, world, fake_ng, made):
    _search(world, fake_ng, made, "OS Agent Server")
    # the whole words leave no result to draft over, so the model looks part of them up as a name
    fake_ng.add("GET", "architecture/search", params={"search": "Agent Server", "limit": made.SEARCH_READ},
                response=made.search_answer())
    absence = {"claims": [{"kind": "absence", "result_refs": ["r_1"]}]}
    # the same draft again when the model is sent back to put it right
    message, adapter = turn(COUNT, [tool_calls(("search_objects", {"query": "OS Agent Server"})),
                                    tool_calls(("search_objects", {"query": "Agent Server"})),
                                    tool_calls(("compose_answer", absence)),
                                    tool_calls(("compose_answer", absence))])
    assert not schemas.errors(message, "message")
    [claim] = message["claims"]
    assert claim["kind"] == "unavailable" and not claim["verification"]["passed"]
    assert claim["verification"]["rule"] == "R-TOPIC"
    assert "No object named" not in _said(message)
    assert '"Agent Server"' in claim["text"] and "kind of object" in claim["text"]
    # the model was told what the words are before the person read anything
    told = _put_right_asked(adapter)
    assert "R-TOPIC" in told and "OS Agent" in told and "list_objects" in told


def test_a_name_the_sentence_does_not_read_as_ngs_words_stays_a_name(turn, world, fake_ng, made):
    _search(world, fake_ng, made, "web07")
    message, _ = turn("how many VMs does web07 run?", [
        tool_calls(("search_objects", {"query": "web07"})),
        tool_calls(("compose_answer", {"claims": [{"kind": "absence", "result_refs": ["r_1"]}]}))])
    [claim] = message["claims"]
    assert claim["kind"] == "absence" and claim["verification"]["passed"]
    assert claim["text"].startswith('No object named "web07"')


def test_a_name_beside_ngs_words_is_looked_up_as_a_name(turn, world, fake_ng, made):
    _search(world, fake_ng, made, "lab-srv-01")
    message, _ = turn("is there an OS Agent server called lab-srv-01?", [
        tool_calls(("search_objects", {"query": "lab-srv-01"})),
        tool_calls(("compose_answer", {"claims": [{"kind": "absence", "result_refs": ["r_1"]}]}))])
    [claim] = message["claims"]
    assert claim["kind"] == "absence" and claim["verification"]["passed"]


def test_objects_that_only_wear_the_words_do_not_count_as_that_kind(turn, world, fake_ng, made):
    # the words found objects named after the technology: counting them is still no answer to how many there are
    wearers = [{"item_id": f"j-{number}", "label": f"OS Agent Server backup {number}", "hw_type": "vmware",
                "subsystem": "vm", "class": "virtualization"} for number in (1, 2)]
    _search(world, fake_ng, made, "OS Agent Server", *wearers)
    count = {"claims": [{"kind": "count", "result_refs": ["r_1"]}]}
    message, _ = turn(COUNT, [tool_calls(("search_objects", {"query": "OS Agent Server"})),
                              tool_calls(("compose_answer", count)), tool_calls(("compose_answer", count))])
    assert not any(claim["kind"] == "count" and claim["verification"]["passed"] for claim in message["claims"]), \
        [claim["text"] for claim in message["claims"]]


def test_words_looked_up_as_the_start_of_names_are_part_of_a_name(turn, world, fake_ng, made):
    # a search by part of a name takes the words literally, whatever else the sentence reads them as
    world.registry.tool("search_objects")(identity.search_objects)
    named = [{"item_id": f"e-{number}", "label": f"ESXi-lab-{number}", "hw_type": "vmware", "subsystem": "vm",
              "class": "virtualization"} for number in (1, 2)]
    fake_ng.add("GET", "architecture/search", params={"search": "ESXi", "name_op": "prefix",
                                                      "limit": made.SEARCH_READ},
                response=made.search_answer(*named))
    count = {"claims": [{"kind": "count", "result_refs": ["r_1"]}]}
    message, _ = turn("how many objects have a name starting with ESXi?", [
        tool_calls(("search_objects", {"query": "ESXi", "name_op": "prefix"})),
        tool_calls(("compose_answer", count)), tool_calls(("compose_answer", count))])
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["verification"]["passed"] and claim["count"] == 2, claim["text"]
