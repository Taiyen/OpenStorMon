"""A name look-up of NG's words the search could not read as them is still refused, and told what to read instead."""

from __future__ import annotations

import json
import re
from typing import Any

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core import schemas

from .conftest import put_right_told, said, told

TOP_5 = "top 5 OS Agent Servers by CPU usage this week"
COUNT = "how many OS Agent Servers are there?"
EVERY_READ = ("list_objects, scope platforms linux, as400, kind server; scope platform solaris, kind osagent",
              "combine_selections op union")
ONE_READ_COUNTED = "count_only for how many"
#: linux 4 + as400 2 + solaris osagent 3 in the stand-in estate
EVERY_OS_AGENT = 9


def drafts(kind: str, *refs: str) -> dict[str, Any]:
    return {"claims": [{"kind": kind, "result_refs": [ref]} for ref in refs]}


def searches(*queries: str) -> list[dict[str, Any]]:
    return [tool_calls(("search_objects", {"query": query})) for query in queries]


def twice(draft: dict[str, Any]) -> list[dict[str, Any]]:
    """The draft, and the same draft again when the model is sent back to put it right."""
    return [tool_calls(("compose_answer", draft)), tool_calls(("compose_answer", draft))]


def read_as_told():
    """A model step that sends one list_objects for each scope the failed check named."""
    def step(request: dict[str, Any]) -> dict[str, Any]:
        errors = " ".join(told(request)["error"]["detail"]["errors"])
        scopes = list(dict.fromkeys(re.findall(r"scope (platforms?) ([\w ,]+?), kind (\w+)", errors)))
        assert scopes, errors
        return tool_calls(*(("list_objects", {"scope": {key: value.split(", ") if key == "platforms" else value,
                                                        "kind": kind}}) for key, value, kind in scopes))
    return step


def union_of_last_two():
    def step(request: dict[str, Any]) -> dict[str, Any]:
        made = [ref for one in request["messages"] if one.get("role") == "tool"
                for ref in [(_json(one["content"]).get("refs_out") or {}).get("selection_ref")] if ref]
        assert len(made) >= 2, made
        return tool_calls(("combine_selections", {"op": "union", "a": made[-2], "b": made[-1]}))
    return step


def count_over_last():
    def step(request: dict[str, Any]) -> dict[str, Any]:
        ref = (told(request).get("refs_out") or {}).get("result_ref")
        assert ref, json.dumps(told(request))[:600]
        return tool_calls(("compose_answer", drafts("count", ref)))
    return step


def _json(text: str) -> dict[str, Any]:
    try:
        return json.loads(text)
    except ValueError:
        return {}


def test_parts_of_the_words_looked_up_one_after_another_are_told_every_read_of_the_name(real_turn, estate):
    # the searches a model made for this sentence, the whole words first and then the words without 'OS'
    queries = ("OS Agent Server", "OS Agent Servers", "Agent Server", "Agent Servers")
    for query in queries:
        estate.search(query)
    message, model = real_turn(TOP_5, [*searches(*queries), *twice(drafts("absence", "r_1", "r_2"))])
    made = [told(model.requests[step])["refs_out"]["result_ref"] for step in range(1, 5)]
    assert made == [None, None, "r_1", "r_2"]
    assert not schemas.errors(message, "message")
    assert [(claim["kind"], claim["verification"]["rule"]) for claim in message["claims"]] == [
        ("unavailable", "R-TOPIC"), ("unavailable", "R-TOPIC")]
    assert "No object named" not in said(message)
    back = put_right_told(model)
    assert all(one in back for one in EVERY_READ), back
    # a count makes no set, so it is never the advice where the name stands for reads to combine
    assert ONE_READ_COUNTED not in back


def test_a_model_that_reads_what_it_is_told_counts_every_reading_of_the_name(real_turn, estate):
    estate.search("Agent Servers")
    for platform, kind in (("linux", "server"), ("as400", "server"), ("solaris", "osagent"), (None, "osagent")):
        estate.items(platform, kind)
    message, _model = real_turn(COUNT, [*searches("Agent Servers"),
                                        tool_calls(("compose_answer", drafts("count", "r_1"))),
                                        read_as_told(), union_of_last_two(), count_over_last()])
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["verification"]["passed"], claim["text"]
    assert claim["count"] == EVERY_OS_AGENT
    assert not any("not in this answer" in badge["text"] for block in message["blocks"] for badge in block["badges"])


def test_a_count_of_objects_wearing_the_words_said_apart_is_never_the_count_of_that_kind(real_turn, estate):
    wearers = [{"item_id": f"vmware-vm-{number}", "label": f"OS Agent Server backup {number}", "hw_type": "vmware",
                "subsystem": "vm", "class": "virtualization"} for number in (1, 2)]
    estate.search("OS Agent Server", *wearers)
    message, model = real_turn("how many servers does OS Agent have?",
                               [*searches("OS Agent Server"), *twice(drafts("count", "r_1"))])
    assert told(model.requests[1])["refs_out"]["result_ref"] == "r_1"
    [claim] = message["claims"]
    assert claim["kind"] == "unavailable" and claim["verification"]["rule"] == "R-TOPIC", claim["text"]
    back = put_right_told(model)
    assert all(one in back for one in EVERY_READ), back


def test_a_czech_count_of_a_platform_and_ngs_label_of_its_kind_is_caught(real_turn, estate):
    estate.search("OS Agent Server")
    message, model = real_turn("Kolik mám OS Agent serverů?", [*searches("OS Agent Server"),
                                                               *twice(drafts("count", "r_1"))])
    assert told(model.requests[1])["refs_out"]["result_ref"] == "r_1"
    [claim] = message["claims"]
    assert claim["kind"] == "unavailable" and not claim["verification"]["passed"]
    assert claim["verification"]["rule"] == "R-TOPIC"
    assert "No object named" not in said(message)
    back = put_right_told(model)
    assert "Server (server)" in back and all(one in back for one in EVERY_READ), back


def test_a_czech_kind_of_one_platform_is_told_its_one_read(real_turn, estate):
    estate.search("Solaris OS Agent")
    message, model = real_turn("Kolik je Solaris OS Agentů?", [*searches("Solaris OS Agent"),
                                                               *twice(drafts("absence", "r_1"))])
    [claim] = message["claims"]
    assert claim["verification"]["rule"] == "R-TOPIC" and "No object named" not in said(message)
    back = put_right_told(model)
    assert f"list_objects, scope platform solaris, kind osagent; {ONE_READ_COUNTED}" in back, back
    assert "combine_selections" not in back


def test_a_platform_said_apart_from_a_kind_of_its_own_is_told_that_one_read(real_turn, estate):
    estate.search("VMware Cluster")
    message, model = real_turn("how many clusters does VMware have?", [*searches("VMware Cluster"),
                                                                       *twice(drafts("absence", "r_1"))])
    [claim] = message["claims"]
    assert claim["verification"]["rule"] == "R-TOPIC"
    back = put_right_told(model)
    assert f"list_objects, scope platform vmware, kind cluster; {ONE_READ_COUNTED}" in back, back
    assert "combine_selections" not in back


def test_counterexample_a_platform_beside_a_word_that_labels_none_of_its_kinds_stays_a_name(real_turn, estate):
    estate.search("OS Agent lnx-01")
    message, _model = real_turn("Kolik jobů běží na OS Agent lnx-01?", [
        *searches("OS Agent lnx-01"), tool_calls(("compose_answer", drafts("absence", "r_1")))])
    [claim] = message["claims"]
    assert claim["kind"] == "absence" and claim["verification"]["passed"]
    assert claim["text"].startswith('No object named "OS Agent lnx-01"')
