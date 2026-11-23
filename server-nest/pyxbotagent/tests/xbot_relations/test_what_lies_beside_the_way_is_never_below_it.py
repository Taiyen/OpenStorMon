"""A match NG also relates to an object of a kind on the way that the walk never reached lies beside it, not below."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.testing import turn_world
from pyxbotagent.tools import relations as relations_tools

VMS = {"direction": "children", "kind": "vm"}
VMS_BELOW = {**VMS, "depth": 4}
THEIR_VMS = ("vm-3", "vm-4", "vm-5")


def _empty_datastore(estate, *, ports: bool = False, held: bool = True):
    """ds-empty holds no VM; esx-1 and esx-2 mount it and run vm-3, vm-4 and vm-5, whose disks lie on ds-3 and ds-5."""
    row = estate.row
    ds = estate.hold("d-9", "ds-empty", "virtx", "datastore") if held else None
    estate.below("d-9", kind="vm")
    estate.above("d-9", kind="vm")
    estate.below("d-9", row("e-1", "esx-1", "virtx", "esx"), row("e-2", "esx-2", "virtx", "esx"))
    nic = [row("n-1", "vmnic0", "virtx", "nic")] if ports else []
    estate.below("e-1", row("m-3", "vm-3", "virtx", "vm"), row("m-4", "vm-4", "virtx", "vm"), *nic)
    estate.below("e-2", row("m-5", "vm-5", "virtx", "vm"))
    estate.below(row("d-3", "ds-3", "virtx", "datastore"), row("m-3", "vm-3", "virtx", "vm"),
                 row("m-4", "vm-4", "virtx", "vm"))
    estate.below(row("d-5", "ds-5", "virtx", "datastore"), row("m-5", "vm-5", "virtx", "vm"))
    estate.maps("virtx")
    return ds


def _host_that_sees_the_volume(estate, *, host_first: bool = False, held: bool = True):
    """stor-a → vol-1 → {ds-1, h1}: h1 has access to vol-1 and runs vm-1 on ds-1 and vm-3 on ds-3."""
    row = estate.row
    stor = estate.hold("s-1", "stor-a", "arrayx", "device") if held else None
    estate.below("s-1", row("v-1", "vol-1", "arrayx", "volume"))
    estate.below("s-1", kind="vm")
    ds, host = row("d-1", "ds-1", "virtx", "datastore"), row("e-1", "h1", "virtx", "esx")
    estate.below("v-1", *((host, ds) if host_first else (ds, host)))
    estate.below("d-1", row("m-1", "vm-1", "virtx", "vm"))
    estate.below("e-1", row("m-1", "vm-1", "virtx", "vm"), row("m-3", "vm-3", "virtx", "vm"))
    estate.below(row("d-3", "ds-3", "virtx", "datastore"), row("m-3", "vm-3", "virtx", "vm"))
    return stor


def _beside_ds_empty(refusal) -> None:
    assert refusal is not None and refusal.code == "unsupported", refusal
    assert "do not show which objects of kind 'vm' lie below ds-empty" in refusal.message, refusal.message
    assert ("3 objects of kind 'vm' that NG relates as well to objects of kind datastore the way does not reach, so "
            "they lie beside ds-empty, not below it") in refusal.message, refusal.message
    assert refusal.detail["set_aside"] == 3 and refusal.detail["aside_kinds"] == ["datastore"]
    assert not any(name in json.dumps(refusal.detail) for name in THEIR_VMS)


def test_the_vms_of_the_hosts_that_mount_an_empty_datastore_never_use_it(run, estate):
    ds = _empty_datastore(estate)
    outcome = run("relations", {"object_ref": ds.ref, **VMS_BELOW})

    assert outcome.answer is None
    _beside_ds_empty(outcome.refusal)
    # each VM reached is checked by one read of its parents
    assert sorted(estate.read_above()) == ["m-3", "m-4", "m-5"]


def test_the_way_down_the_one_step_read_offers_ends_in_not_shown_never_a_count(run, estate):
    ds = _empty_datastore(estate)
    one_step = run("relations", {"object_ref": ds.ref, **VMS}).refusal
    assert one_step.code == "unknown_scope_value" and one_step.detail["retry_with"]["depth"] == 4

    walked = run("relations", one_step.detail["retry_with"])
    assert walked.answer is None
    _beside_ds_empty(walked.refusal)


def test_hosts_with_parts_of_other_kinds_still_bring_no_vm(run, estate):
    ds = _empty_datastore(estate, ports=True)
    refusal = run("relations", {"object_ref": ds.ref, **VMS_BELOW}).refusal

    _beside_ds_empty(refusal)
    assert "at least" not in refusal.message.lower()


def test_a_vm_the_read_limit_left_unchecked_beside_the_others_is_said_apart(run, estate, monkeypatch):
    # the datastore's read, esx-1's, then vm-3's parents: vm-4 is found but no read is left to check it
    monkeypatch.setattr(relations_tools, "MAX_WALK_READS", 3)
    ds = _empty_datastore(estate)
    refusal = run("relations", {"object_ref": ds.ref, **VMS_BELOW}).refusal

    assert refusal is not None and refusal.code == "unsupported", refusal
    assert refusal.message.startswith(
        "Reading NG's relations down from ds-empty stopped before the end (the read limit of one answer): followed 2 "
        "steps down from it, they reach 2 objects (esx 2) and 1 object of kind 'vm' that NG relates as well to "
        "objects of kind datastore the way does not reach, so it lies beside ds-empty, not below it, and 1 object of "
        "kind 'vm' that could not be checked to lie below it; below 1 of them nothing was read."), refusal.message
    assert (refusal.detail["set_aside"], refusal.detail["not_checked"], refusal.detail["not_read"]) == (1, 1, 1)


def test_the_turn_over_an_empty_datastore_never_lists_the_vms_of_its_hosts(world_estate, turn, monkeypatch):
    # the course of 'VMs using datastore X': search, the one-step read, its retry_with, then what the tool said
    monkeypatch.setitem(turn_world.OBJECTS, "ds-empty", [{"item_id": "d-9", "name": "ds-empty", "platform": "virtx",
                                                          "kind": "datastore", "parent": "dc-1"}])
    _empty_datastore(world_estate, held=False)

    def the_way_down(request: dict[str, Any]) -> dict[str, Any]:
        told = json.loads(request["messages"][-1]["content"])
        return tool_calls(("relations", told["error"]["detail"]["retry_with"]))

    def say_what_was_told(request: dict[str, Any]) -> dict[str, Any]:
        told = json.loads(request["messages"][-1]["content"])
        if "error" in told:
            said = {"kind": "unavailable", "unavailable_reason": told["error"]["code"]}
        else:
            said = {"kind": "count", "result_refs": [told["refs_out"]["result_ref"]]}
        return tool_calls(("compose_answer", {"claims": [said]}))

    message, _model = turn("Show me VMs using datastore ds-empty.", [
        tool_calls(("search_objects", {"query": "ds-empty"})),
        tool_calls(("relations", {"object_ref": "o_1", **VMS})),
        the_way_down,
        say_what_was_told,
    ])
    [claim] = message["claims"]
    assert claim["kind"] == "unavailable", claim
    shown = json.dumps(message["blocks"])
    assert "do not show" in shown and not any(name in shown for name in THEIR_VMS), shown


@pytest.mark.parametrize("host_first", [False, True], ids=["datastore first", "host first"])
def test_a_host_with_access_to_the_volume_brings_none_of_its_own_vms(run, estate, store, ctx, compose, host_first):
    stor = _host_that_sees_the_volume(estate, host_first=host_first)
    answer = run("relations", {"object_ref": stor.ref, **VMS_BELOW}).answer

    assert [(one["name"], one.get("paths")) for one in answer.rows] == [("vm-1", None)]
    # the way through h1 is no way vm-1 uses the storage, whichever NG listed first
    assert answer.rows[0]["through"] == "vol-1 (volume) → ds-1 (datastore)"
    assert answer.summary["judged"] == {"set_size": 5, "passed": 1, "not_passed": 4, "undecided": 0}
    assert answer.summary["set_aside"] == 1
    assert ("1 object of kind vm that the way reaches is left out: NG relates it as well to objects of kind "
            "datastore the way does not reach, so it lies beside stor-a, not below it.") in answer.summary["set_note"]
    assert store.get_selection(ctx, answer.refs_out.selection_ref).item_ids == ["m-1"]
    assert store.get_object_ref(ctx, answer.rows[0]["object_ref"]).parent.name == "ds-1"
    ref = answer.refs_out.result_ref
    [count] = compose({"kind": "count", "result_refs": [ref]}, fresh=[ref])
    assert count["verification"]["passed"] and count["count"] == 1 and count["complete"] is True, count
    [path] = compose({"kind": "relation", "result_refs": [ref], "row": {"position": 0}}, fresh=[ref])
    assert path["verification"]["passed"] and path["text"] == "stor-a → vol-1 → ds-1 → vm-1 (VM).", path


def test_the_qa_course_of_xbot_019_never_counts_the_vms_of_the_host(world_estate, turn):
    # search, the one-step read, its retry_with as it stands, then a count over what came back
    _host_that_sees_the_volume(world_estate, held=False)

    def the_way_down(request: dict[str, Any]) -> dict[str, Any]:
        told = json.loads(request["messages"][-1]["content"])
        return tool_calls(("relations", told["error"]["detail"]["retry_with"]))

    def count_them(request: dict[str, Any]) -> dict[str, Any]:
        told = json.loads(request["messages"][-1]["content"])
        return tool_calls(("compose_answer", {"claims": [{"kind": "count",
                                                          "result_refs": [told["refs_out"]["result_ref"]]}]}))

    message, _model = turn('Show me all VMs using capacity from storage "stor-a".', [
        tool_calls(("search_objects", {"query": "stor-a"})),
        tool_calls(("relations", {"object_ref": "o_1", **VMS})),
        the_way_down,
        count_them,
    ])
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["count"] == 1, claim
    shown = json.dumps(message["blocks"])
    assert "vm-1" in shown and '"vm-3"' not in shown and "vm-3 " not in shown, shown


def test_counterexample_one_parent_of_the_kind_on_the_way_is_enough(run, estate, compose):
    # vm-1 has disks on ds-1 and on ds-9 of another array, and runs on esx-9, a kind the way never passed
    row = estate.row
    stor = estate.hold("s-1", "stor-a", "arrayx", "device")
    estate.below("s-1", row("v-1", "vol-1", "arrayx", "volume"))
    estate.below("s-1", kind="vm")
    estate.below("v-1", row("d-1", "ds-1", "virtx", "datastore"))
    estate.below("d-1", row("m-1", "vm-1", "virtx", "vm"))
    for other in (row("d-9", "ds-9", "virtx", "datastore"), row("e-9", "esx-9", "virtx", "esx")):
        estate.below(other, row("m-1", "vm-1", "virtx", "vm"))
    answer = run("relations", {"object_ref": stor.ref, **VMS_BELOW}).answer

    assert [one["name"] for one in answer.rows] == ["vm-1"]
    assert answer.summary["judged"]["undecided"] == 0 and "set_aside" not in answer.summary
    ref = answer.refs_out.result_ref
    [claim] = compose({"kind": "count", "result_refs": [ref]}, fresh=[ref])
    assert claim["count"] == 1 and claim["complete"] is True, claim


def test_counterexample_a_kind_of_another_platform_of_the_same_name_is_another_kind(run, estate):
    # the array's host ha-1 is on the way; the Virt X host vm-7 runs on is a kind the way never passed
    row = estate.row
    stor = estate.hold("s-1", "stor-a", "arrayx", "device")
    estate.below("s-1", row("h-1", "ha-1", "arrayx", "host"), row("v-1", "vol-1", "arrayx", "volume"))
    estate.below("s-1", kind="vm")
    estate.below("h-1")
    estate.below("v-1", row("m-7", "vm-7", "virtx", "vm"))
    estate.below(row("y-1", "host-y", "virtx", "host"), row("m-7", "vm-7", "virtx", "vm"))
    answer = run("relations", {"object_ref": stor.ref, **VMS_BELOW}).answer

    assert [one["name"] for one in answer.rows] == ["vm-7"]
    assert "set_aside" not in answer.summary


def test_counterexample_the_vms_on_the_datastores_of_a_storage_stay_whole(run, estate, store, ctx):
    stor = estate.storage_with_datastores()
    answer = run("relations", {"object_ref": stor.ref, **VMS_BELOW}).answer

    assert [(one["name"], one.get("paths")) for one in answer.rows] == [("vm-1", None), ("vm-2", 2)]
    assert store.get_selection(ctx, answer.refs_out.selection_ref).complete
    assert answer.summary["judged"] == {"set_size": 8, "passed": 2, "not_passed": 6, "undecided": 0}


def test_counterexample_a_datastore_with_vms_of_its_own_reads_one_step_and_checks_nothing(run, estate):
    row = estate.row
    ds = estate.hold("d-1", "ds-1", "virtx", "datastore")
    estate.below("d-1", row("m-1", "vm-1", "virtx", "vm"), kind="vm")
    estate.below("d-1", row("m-1", "vm-1", "virtx", "vm"), row("e-1", "esx-1", "virtx", "esx"))
    estate.below("e-1", row("m-1", "vm-1", "virtx", "vm"), row("m-3", "vm-3", "virtx", "vm"))
    answer = run("relations", {"object_ref": ds.ref, **VMS_BELOW}).answer

    assert [one["name"] for one in answer.rows] == ["vm-1"] and answer.summary["rows_are"] == "child"
    assert estate.read_below() == [] and estate.read_above() == []
