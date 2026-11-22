"""A state or property said with a kind ('VMs with reserved CPU', 'storage classes that allow volume expansion') is a
condition on that kind's property as NG lists it, never a health read or a name search. The listing and counting
tools say so, and capabilities tells the model what its summary.near is. Replayed with the scripted model: the
lab's 'how many VMs have reserved CPU?' (vmware-2815), where the model's word 'reservation' is no word of NG's
'Reserved' (Reserved_MHz), reaches the count through the key the offer names."""

from __future__ import annotations

import json

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.prompt import TOOL_PURPOSES, tool_description

VMS = {"kind": "vm", "platform": "vmware"}
SENTENCE = "how many VMs have reserved CPU?"


def _last_reply(request) -> dict:
    return next(json.loads(one["content"]) for one in request["messages"][::-1] if one["role"] == "tool")


def _count_by_the_near_key(request):
    near = _last_reply(request)["summary"]["near"]
    return tool_calls(("list_objects", {"scope": VMS, "count_only": True,
                                        "conditions": [{"key": near[0]["key"], "op": "gt", "value": 0}]}))


def _compose_the_count(request):
    ref = _last_reply(request)["refs_out"]["result_ref"]
    return tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": [ref]}], "language": "en"}))


def test_vms_with_reserved_cpu_are_counted_by_the_key_the_offer_names(chat, lab):
    message, model = chat(SENTENCE, [
        tool_calls(("capabilities", {"scope": VMS, "query": "cpu reservation"})), _count_by_the_near_key,
        _compose_the_count, tool_calls()])
    offer = _last_reply(model.requests[1])
    assert [one["key"] for one in offer["summary"]["near"]] == ["Reserved_MHz"], offer["summary"]
    sent = [payload for method, path, payload in lab.requests
            if method == "POST" and path == "architecture/items" and payload.get("conditions")]
    assert sent and sent[0]["conditions"] == [{"key": "Reserved_MHz", "op": "gt", "value": 0}], sent
    counts = [one for one in message["claims"] if one["kind"] == "count"]
    assert counts and counts[0]["count"] == 2, message["claims"]


def test_the_listing_and_counting_tools_read_a_state_said_with_the_kind_as_a_condition():
    listed = tool_description("list_objects")
    assert "A state or property said with the kind" in listed
    assert "condition on its property (capabilities kind_of properties), never health" in listed
    # the count's purpose is capped, so it says the same in fewer words
    assert "A state said with the kind is a condition" in tool_description("aggregate_objects")


def test_the_listing_tool_names_the_kinds_of_words_and_never_a_name_search():
    said = TOOL_PURPOSES["list_objects"]
    for words in ("'stopped'", "'down'", "'supports X'", "'with X license'", "never health or a name"):
        assert words in said, words


def test_capabilities_says_its_near_offers_are_choices_never_matches():
    said = tool_description("capabilities")
    assert "summary.near" in said and "shares its stem" in said and "never matches" in said
