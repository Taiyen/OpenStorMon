"""A search of the words the person said for a kind of object reads them as NG's words and keeps no result."""

from __future__ import annotations

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core import schemas

from .conftest import put_right_told, said, told

COUNT = "how many OS Agent Servers are there?"
ABSENCE = {"claims": [{"kind": "absence", "result_refs": ["r_1"]}]}


def test_the_search_of_the_words_said_reads_them_as_every_reading_and_keeps_no_result(real_turn, estate):
    estate.search("OS Agent Server")
    # the absence a model drafts over such a search, sent again when it is told to put it right
    message, model = real_turn(COUNT, [tool_calls(("search_objects", {"query": "OS Agent Server"})),
                                       tool_calls(("compose_answer", ABSENCE)),
                                       tool_calls(("compose_answer", ABSENCE))])
    searched = told(model.requests[1])
    assert searched["refs_out"]["result_ref"] is None and searched["empty"] is None
    [reading] = searched["summary"]["read_as"]
    assert (reading["read_as"], reading["kind"], reading["platforms"]) == ("kind", "server", ["linux", "as400"])
    assert reading["also_kinds"] == [{"platform": "solaris", "kind": "osagent"}]
    assert "not the name of an object" in " ".join(searched["notes"])
    assert not schemas.errors(message, "message")
    [claim] = message["claims"]
    assert claim["kind"] == "unavailable" and not claim["verification"]["passed"]
    # the draft names a result no read made: that is what failed, not the topic of a name look-up
    assert claim["verification"]["rule"] == "R-SOURCE"
    assert "No object named" not in said(message) and "name matches" not in said(message)
    assert "No result was read in this turn yet" in put_right_told(model)


def test_counterexample_a_name_nothing_reads_as_ngs_words_is_looked_up_and_its_absence_said(real_turn, estate):
    estate.search("web07")
    message, model = real_turn("how many VMs does web07 run?", [
        tool_calls(("search_objects", {"query": "web07"})), tool_calls(("compose_answer", ABSENCE))])
    assert told(model.requests[1])["refs_out"]["result_ref"] == "r_1"
    [claim] = message["claims"]
    assert claim["kind"] == "absence" and claim["verification"]["passed"]
    assert claim["text"].startswith('No object named "web07"')
