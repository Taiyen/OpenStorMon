"""The lab's calls for what uses a storage, replayed: the way down says NG does not tell, never that nothing does."""

from __future__ import annotations

import json
from typing import Any

from pyxbotagent.adapters.scripted import tool_calls

MAPS = ({"type": "array-fabric", "label": "Array - Fabric"},
        {"type": "array-servers", "label": "Array - Servers"})
#: The call the chat made on the lab installation for datastores using a storage, after two refused listings.
LAB_CALL = {"direction": "children", "kind": "datastore"}


def _lab_array(estate, *, held: bool = True):
    """An array as the lab's: every relation stays inside the array. In a whole turn the search makes its ref."""
    row = estate.row
    stor = estate.hold("s-1", "stor-a", "arrayx", "device") if held else None
    parts = [row("r-1", "01:01", "arrayx", "drive"), row("r-2", "01:02", "arrayx", "drive"),
             row("v-1", "vol-1", "arrayx", "volume"), row("v-2", "vol-2", "arrayx", "volume"),
             row("h-1", "host-1", "arrayx", "host"), row("p-1", "pool-1", "arrayx", "pool")]
    estate.below("s-1", *parts)
    estate.below("s-1", kind="datastore")
    estate.above("s-1", kind="datastore")
    for leaf in ("r-1", "r-2", "v-1", "v-2"):
        estate.below(leaf)
    estate.below("h-1", row("v-1", "vol-1", "arrayx", "volume"))
    estate.below("p-1", row("v-1", "vol-1", "arrayx", "volume"), row("v-2", "vol-2", "arrayx", "volume"))
    estate.maps("arrayx", *MAPS)
    estate.ng.add("GET", "exporter/topology/types", params={"class": "virtualization", "hw_type": "virtx", "subsystem": "datastore"}, response=[])
    return stor


def test_the_lab_call_says_what_it_did_not_read_and_offers_the_way_down(run, estate):
    stor = _lab_array(estate)
    outcome = run("relations", {"object_ref": stor.ref, **LAB_CALL})

    refusal = outcome.refusal
    assert refusal.code == "unknown_scope_value"
    assert "drive (2), volume (2), host (1), pool (1)" in refusal.message
    assert "not read" in refusal.message and "Ask again" not in refusal.message
    assert refusal.detail["retry_with"] == {"object_ref": stor.ref, **LAB_CALL, "depth": 4}


def test_the_way_down_over_the_lab_array_is_unknown_never_none(run, estate, compose):
    stor = _lab_array(estate)
    for one in MAPS:
        for narrowed in ({"row_item_id": "s-1"}, {}):
            estate.ng.add("POST", "exporter/topology", body={"type": one["type"], "format": "json",
                                                             "includeItemIds": True, **narrowed}, response=[])
    outcome = run("relations", {"object_ref": stor.ref, **LAB_CALL, "depth": 4})

    refusal = outcome.refusal
    assert refusal is not None and refusal.code == "unsupported"
    assert "do not show" in refusal.message
    assert "Array - Fabric, Array - Servers" in refusal.message
    assert refusal.detail["maps_read"] == [{"type": "array-fabric", "label": "Array - Fabric"},
                                           {"type": "array-servers", "label": "Array - Servers"}]
    assert refusal.detail["not_read"] == 0 and refusal.detail["steps_read"] == 2
    # nothing of the kind among its parents either, so no other read is offered
    assert refusal.detail["parents_of_kind"] == 0 and "retry_with" not in refusal.detail
    # both maps are read for the kind, for the array and for its parts, and neither links one: none is offered
    assert refusal.detail["types"] == [] and "that name stor-a or what NG relates below it hold no" in refusal.message
    assert [body.get("row_item_id") for _method, path, body in estate.ng.requests
            if path == "exporter/topology"] == ["s-1", "s-1", None, None]

    [claim] = compose({"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported"}, fresh=[],
                      refused=(outcome,))
    assert claim["kind"] == "unavailable" and claim["verification"]["passed"], claim
    text = claim["text"]
    assert "do not show" in text and "stor-a" in text
    for none_said in ("no datastore uses", "none use", "not used", "has no related"):
        assert none_said not in text


def test_an_array_without_maps_is_unknown_as_well(run, estate):
    stor = estate.hold("s-1", "stor-a", "arrayx", "device")
    estate.below("s-1", estate.row("v-1", "vol-1", "arrayx", "volume"))
    estate.below("s-1", kind="datastore")
    estate.above("s-1", kind="datastore")
    estate.below("v-1")
    estate.maps("arrayx")
    refusal = run("relations", {"object_ref": stor.ref, **LAB_CALL, "depth": 3}).refusal
    assert refusal.code == "unsupported" and "do not show" in refusal.message
    assert refusal.detail["types"] == [] and "maps" not in refusal.message


def _told(model, call: int) -> dict[str, Any]:
    return json.loads(model.requests[call - 1]["messages"][-1]["content"])


def _unavailable(reason: str):
    return tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "unavailable_reason": reason}]}))


def test_the_lab_turn_replayed_answers_that_below_was_not_read(world_estate, turn):
    # search, the one-step relations call, then an unavailable over its refusal: the lab's own course
    _lab_array(world_estate, held=False)
    message, model = turn('Show me datastores using storage "stor-a"', [
        tool_calls(("search_objects", {"query": "stor-a"})),
        tool_calls(("relations", {"object_ref": "o_1", **LAB_CALL})),
        _unavailable("unknown_scope_value"),
    ])
    said = " ".join(block["fallback_text"] for block in message["blocks"])
    assert "not read" in said, said
    assert "Ask again" not in said


def test_the_vms_on_a_storage_are_read_down_its_relations_in_one_turn(world_estate, turn):
    # the course a question about use takes: the one-step read offers the way down, the model sends it as it stands
    row = world_estate.row
    world_estate.below("s-1", row("v-1", "vol-1", "arrayx", "volume"), row("v-2", "vol-2", "arrayx", "volume"))
    world_estate.below("s-1", kind="vm")
    world_estate.below("v-1", row("d-1", "ds-1", "virtx", "datastore"))
    world_estate.below("v-2", row("d-2", "ds-2", "virtx", "datastore"))
    world_estate.below("d-1", row("m-1", "vm-1", "virtx", "vm"), row("m-2", "vm-2", "virtx", "vm"))
    world_estate.below("d-2", row("m-2", "vm-2", "virtx", "vm"))

    def the_way_down(request: dict[str, Any]) -> dict[str, Any]:
        told = json.loads(request["messages"][-1]["content"])
        return tool_calls(("relations", told["error"]["detail"]["retry_with"]))

    def count_them(request: dict[str, Any]) -> dict[str, Any]:
        told = json.loads(request["messages"][-1]["content"])
        return tool_calls(("compose_answer", {"claims": [{"kind": "count",
                                                          "result_refs": [told["refs_out"]["result_ref"]]}]}))

    message, model = turn('Show me all VMs using capacity from storage "stor-a".', [
        tool_calls(("search_objects", {"query": "stor-a"})),
        tool_calls(("relations", {"object_ref": "o_1", "direction": "children", "kind": "vm"})),
        the_way_down,
        count_them,
    ])
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["count"] == 2, claim
    assert "child" not in claim["text"]
    table = next(block for block in message["blocks"] if block["type"] == "table")
    shown = json.dumps(table)
    assert "Through" in shown and "vol-1" in shown and "ds-1" in shown
    # what the rows are is said beside them, by the storage's name
    assert "stor-a" in shown, shown

