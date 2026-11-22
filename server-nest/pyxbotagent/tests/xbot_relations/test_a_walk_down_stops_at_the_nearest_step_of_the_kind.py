"""A walk stops at the nearest step with the kind, since a hypervisor there would bring VMs that do not use it."""

from __future__ import annotations

import json
from typing import Any

from pyxbotagent.adapters.scripted import tool_calls

VMS_BELOW = {"direction": "children", "kind": "vm", "depth": 4}


def _datastore_mounted_by_a_host(estate):
    """ds-1 holds vm-1 and vm-2 and is mounted by esx-1, which runs vm-1, vm-3 and vm-4: the lab's VMware shape."""
    row = estate.row
    ds = estate.hold("d-1", "ds-1", "virtx", "datastore")
    estate.below("d-1", row("m-1", "vm-1", "virtx", "vm"), row("m-2", "vm-2", "virtx", "vm"),
                 row("e-1", "esx-1", "virtx", "esx"))
    estate.below("d-1", row("m-1", "vm-1", "virtx", "vm"), row("m-2", "vm-2", "virtx", "vm"), kind="vm")
    estate.below("e-1", row("m-1", "vm-1", "virtx", "vm"), row("m-3", "vm-3", "virtx", "vm"),
                 row("m-4", "vm-4", "virtx", "vm"))
    return ds


def _storage_chain(estate, *, held: bool = True):
    """stor-a → vol-1 → ds-1 → {vm-1, esx-1}, where esx-1 mounts ds-1 and runs vm-1 and vm-3."""
    row = estate.row
    stor = estate.hold("s-1", "stor-a", "arrayx", "device") if held else None
    estate.below("s-1", row("v-1", "vol-1", "arrayx", "volume"))
    estate.below("s-1", kind="vm")
    estate.below("v-1", row("d-1", "ds-1", "virtx", "datastore"))
    estate.below("d-1", row("m-1", "vm-1", "virtx", "vm"), row("e-1", "esx-1", "virtx", "esx"))
    estate.below("e-1", row("m-1", "vm-1", "virtx", "vm"), row("m-3", "vm-3", "virtx", "vm"))
    return stor


def test_the_vms_of_a_datastore_are_its_own_never_those_of_the_hosts_that_mount_it(run, estate, store, ctx,
                                                                                    compose):
    ds = _datastore_mounted_by_a_host(estate)
    answer = run("relations", {"object_ref": ds.ref, **VMS_BELOW}).answer

    assert [one["name"] for one in answer.rows] == ["vm-1", "vm-2"]
    selection = store.get_selection(ctx, answer.refs_out.selection_ref)
    assert selection.item_ids == ["m-1", "m-2"] and selection.complete
    assert answer.summary["rows_are"] == "child"
    assert answer.summary["judged"] == {"passed": 2, "undecided": 0}
    # the hypervisor beside them is never read below
    assert estate.read_below() == []
    assert any("own children hold kind vm" in note for note in answer.notes), answer.notes
    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]},
                      fresh=[answer.refs_out.result_ref])
    assert claim["verification"]["passed"] and claim["count"] == 2 and claim["complete"] is True, claim


def test_the_way_down_from_a_storage_stops_at_the_step_that_reached_the_vms(run, estate, store, ctx, compose):
    stor = _storage_chain(estate)
    refused = run("relations", {"object_ref": stor.ref, "direction": "children", "kind": "vm"}).refusal
    answer = run("relations", refused.detail["retry_with"]).answer

    assert [one["name"] for one in answer.rows] == ["vm-1"]
    first = answer.rows[0]
    # esx-1 is not read, so vm-1 is reached one way only
    assert "paths" not in first and first["through"] == "vol-1 (volume) → ds-1 (datastore)"
    assert "e-1" not in estate.read_below()
    assert answer.summary["judged"] == {"set_size": 4, "passed": 1, "not_passed": 3, "undecided": 0}
    assert not store.get_selection(ctx, answer.refs_out.selection_ref).complete
    assert "nothing was read" in answer.summary["set_note"]
    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]},
                      fresh=[answer.refs_out.result_ref])
    assert claim["verification"]["passed"], claim
    assert claim["complete"] is False and "at least" in claim["text"].lower()


def test_what_the_step_reached_as_a_whole_is_whole(run, estate, store, ctx):
    # the counterpart: when only VMs sit at the step that reached them, the answer is whole, vm-2 reached two ways
    stor = estate.storage_with_datastores()
    answer = run("relations", {"object_ref": stor.ref, **VMS_BELOW}).answer
    assert [(one["name"], one.get("paths")) for one in answer.rows] == [("vm-1", None), ("vm-2", 2)]
    assert store.get_selection(ctx, answer.refs_out.selection_ref).complete
    assert answer.summary["judged"]["undecided"] == 0


def test_the_lab_course_of_xbot_019_replayed_over_a_mounted_datastore(world_estate, turn):
    # search, the one-step read, its retry_with as it stands, then a count: vm-3 of the hypervisor never comes in
    _storage_chain(world_estate, held=False)

    def the_way_down(request: dict[str, Any]) -> dict[str, Any]:
        told = json.loads(request["messages"][-1]["content"])
        return tool_calls(("relations", told["error"]["detail"]["retry_with"]))

    def count_them(request: dict[str, Any]) -> dict[str, Any]:
        told = json.loads(request["messages"][-1]["content"])
        return tool_calls(("compose_answer", {"claims": [{"kind": "count",
                                                          "result_refs": [told["refs_out"]["result_ref"]]}]}))

    message, _model = turn('Show me all VMs using capacity from storage "stor-a".', [
        tool_calls(("search_objects", {"query": "stor-a"})),
        tool_calls(("relations", {"object_ref": "o_1", "direction": "children", "kind": "vm"})),
        the_way_down,
        count_them,
    ])
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["count"] == 1 and claim["complete"] is False, claim
    assert "at least" in claim["text"].lower()
    shown = json.dumps(message["blocks"])
    assert "vm-1" in shown and "vm-3" not in shown
