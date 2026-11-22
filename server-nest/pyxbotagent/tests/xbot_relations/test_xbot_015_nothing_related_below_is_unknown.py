"""VMs using an object NG relates nothing below are not shown, never none, and its maps are read for the kind."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.testing import turn_world

MAPS = ({"type": "array-fabric", "label": "Array - Fabric"},
        {"type": "array-servers", "label": "Array - Servers"})
VMS = {"direction": "children", "kind": "vm"}


def _bare_volume(estate, *, held: bool = True):
    """vol-1 of an array: NG relates nothing below it, visible or hidden."""
    vol = estate.hold("v-1", "vol-1", "arrayx", "volume") if held else None
    estate.below("v-1", kind="vm")
    estate.below("v-1")
    estate.above("v-1", kind="vm")
    estate.maps("arrayx", *MAPS)
    estate.ng.add("GET", "exporter/topology/types", params={"class": "virtualization", "hw_type": "virtx", "subsystem": "vm"}, response=[])
    for one in MAPS:
        estate.ng.add("POST", "exporter/topology", body={"type": one["type"], "format": "json",
                                                         "includeItemIds": True, "row_item_id": "v-1"}, response=[])
    return vol


@pytest.mark.parametrize("depth", [None, 1, 4])
def test_vms_using_a_volume_ng_relates_nothing_below_are_unknown_never_none(run, estate, compose, depth):
    vol = _bare_volume(estate)
    args = {"object_ref": vol.ref, **VMS, **({"depth": depth} if depth else {})}
    outcome = run("relations", args)

    assert outcome.answer is None
    refusal = outcome.refusal
    assert refusal.code == "unsupported"
    assert refusal.message == ("NG's relations do not show which objects of kind 'vm' lie below vol-1: NG relates "
                               "nothing below it. NG draws these maps for vol-1: Array - Fabric, Array - Servers. "
                               "The paths of these maps that name vol-1 hold no object of kind 'vm'.")
    assert refusal.detail["types"] == [] and refusal.detail["maps_read"] == list(MAPS)
    assert [body["type"] for _method, path, body in estate.ng.requests
            if path == "exporter/topology"] == [one["type"] for one in MAPS]

    [claim] = compose({"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported"}, fresh=[],
                      refused=(outcome,))
    assert claim["kind"] == "unavailable" and claim["verification"]["passed"], claim
    for none_said in ("no related", "no vm", "none", " 0 "):
        assert none_said not in claim["text"].lower()


def test_children_of_the_kind_on_the_same_volume_are_answered(run, estate, compose):
    # the counterpart: where NG relates a VM below it, the VMs are its children, counted whole
    vol = estate.hold("v-1", "vol-1", "arrayx", "volume")
    estate.below("v-1", estate.row("m-1", "vm-1", "virtx", "vm"), kind="vm")
    answer = run("relations", {"object_ref": vol.ref, **VMS}).answer
    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]},
                      fresh=[answer.refs_out.result_ref])
    assert claim["count"] == 1 and claim["complete"] is True, claim


def test_the_x015_turn_says_unknown_where_it_said_none(world_estate, turn, monkeypatch):
    # the volume once picked: its search, the one-step read of its VMs, then the model drafts from what it was told
    monkeypatch.setitem(turn_world.OBJECTS, "vol-1", [{"item_id": "v-1", "name": "vol-1", "platform": "arrayx",
                                                       "kind": "volume", "parent": "stor-a"}])
    _bare_volume(world_estate, held=False)

    def draft(request: dict[str, Any]) -> dict[str, Any]:
        told = json.loads(request["messages"][-1]["content"])
        if "error" in told:
            said = {"kind": "unavailable", "unavailable_reason": told["error"]["code"]}
        else:
            said = {"kind": "absence", "result_refs": [told["refs_out"]["result_ref"]]}
        return tool_calls(("compose_answer", {"claims": [said]}))

    message, _model = turn("Show me VMs using datastore vol-1.", [
        tool_calls(("search_objects", {"query": "vol-1"})),
        tool_calls(("relations", {"object_ref": "o_1", **VMS})),
        draft,
    ])
    [claim] = message["claims"]
    assert claim["kind"] == "unavailable", claim
    said = " ".join(block["fallback_text"] for block in message["blocks"])
    assert "do not show" in said and "no related object" not in said, said
