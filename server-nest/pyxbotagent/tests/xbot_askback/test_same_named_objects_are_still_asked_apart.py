"""Three ESXi hosts wear one name, one under each of three vCenters. The relation read is refused until one is
chosen, the answer asks which one is meant, each option told apart by the vCenter above it, and none is decided; a
click reads only the host picked. Two hosts found by one address are asked apart the same way by what NG lists above
them. Every name, id and address is made up."""

from __future__ import annotations

import json
from typing import Any

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core import schemas

HOST = "esxi-01.production.lab.local"
VCENTERS = ["SIM - vmware - 3", "SIM - vmware", "SIM - vmware - 2"]


def _hosts(estate, name: str, vcenters: list[str]) -> list[dict[str, Any]]:
    rows = []
    for index, vcenter in enumerate(vcenters, start=1):
        rows.append(estate.row(f"esx-{index}", name, "vmware", "esxi", parent="DC-Simulator", parent_id=f"dc-{index}",
                               parent_kind="datacenter"))
        estate.above(f"esx-{index}", (f"dc-{index}", "DC-Simulator", "vmware", "datacenter", 1),
                     (f"vc-{index}", vcenter, "vmware", "vcenter", 2))
    return rows


def _asked_between(message: dict[str, Any], count: int) -> dict[str, Any]:
    assert not schemas.errors(message, "message")
    [claim] = message["claims"]
    assert claim["kind"] == "question" and claim["why"] == "ambiguous_object"
    assert len(claim["options"]) == count and len({one["label"] for one in claim["options"]}) == count
    return claim


def test_counterexample_three_hosts_of_one_name_are_asked_apart_by_their_vcenter(ask, estate, fake_ng, store, ctx):
    estate.search(HOST, *_hosts(estate, HOST, VCENTERS))
    sentence = f"How many VMs are running on ESXi server {HOST}?"
    message, _model = ask(sentence, [
        tool_calls(("search_objects", {"query": HOST})),
        tool_calls(("relations", {"object_ref": "o_1", "direction": "children", "kind": "vm"})),
        tool_calls(("compose_answer", {"claims": [{"kind": "question", "result_refs": [], "question": {
            "text": f"Which ESXi server {HOST} do you mean?", "why": "ambiguous_object", "allow_free_text": True,
            "options": [{"object_ref": "o_1"}, {"object_ref": "o_2"}, {"object_ref": "o_3"}]}}],
            "asked": [{"form": "which", "about": ["o_1", "o_2", "o_3"]}], "language": "en"}))])
    claim = _asked_between(message, 3)
    assert claim["question"] == f'Several objects match "{HOST}". Which one do you mean?'
    for option, vcenter in zip(claim["options"], VCENTERS):
        assert option["label"].startswith(f"{HOST} · ESXi · VMware")
        assert option["label"].endswith(f"vCenter {vcenter}")
    assert {store.get_object_ref(ctx, ref).status for ref in ("o_1", "o_2", "o_3")} == {"candidate"}

    fake_ng.add("GET", "architecture/relations/esx-2", params={"direction": "children", "kind": "vm"},
                response={"direction": "children", "items": [
                    {"item_id": "vm-1", "label": "app01", "hw_type": "vmware", "subsystem": "vm"}]})
    _second, model = ask("", [
        tool_calls(("relations", {"object_ref": "o_2", "direction": "children", "kind": "vm"})),
        tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "result_refs": [],
                                                   "unavailable_reason": "unsupported"}], "language": "en"}))],
        answer_to={"question_id": claim["question_id"], "option_id": claim["options"][1]["id"]})
    told = json.loads(model.requests[1]["messages"][-1]["content"])
    assert told["tool"] == "relations" and "error" not in told and told["summary"]["of"]["ref"] == "o_2"
    assert [path for _method, path, payload in fake_ng.requests
            if (payload or {}).get("direction") == "children"] == ["architecture/relations/esx-2"]


def test_counterexample_two_hosts_found_by_one_address_are_asked_apart_by_what_is_above_them(ask, estate):
    address = "10.50.10.13"
    estate.address(address, *_hosts(estate, "esxi-03.production.lab.local", ["SIM - vmware - 2", "SIM - vmware"]))
    message, _model = ask(f"which vm or server has ip {address}", [
        tool_calls(("find_by_address", {"value": address, "operator": "eq", "scope": {"kind": "vm"}})),
        tool_calls(("find_by_address", {"value": address, "operator": "eq"})),
        tool_calls(("compose_answer", {"claims": [{"kind": "question", "result_refs": ["r_1"], "question": {
            "text": f"Which of these objects with IP {address} do you mean?", "why": "ambiguous_object",
            "allow_free_text": True, "options": [{"object_ref": "o_1"}, {"object_ref": "o_2"}]}}],
            "asked": [{"form": "which", "about": ["r_1"]}], "language": "en"}))])
    claim = _asked_between(message, 2)
    assert claim["question"] == f'Several objects match "{address}". Which one do you mean?'
    first, second = (one["label"] for one in claim["options"])
    assert first.endswith("SIM - vmware - 2") and second.endswith("SIM - vmware")
