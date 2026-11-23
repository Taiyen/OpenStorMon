"""A parent of a kind first reached at a match's step leads to it only when that parent itself lies below the way."""

from __future__ import annotations

import json

import pytest

from pyxbotagent.tools import relations as relations_tools

PER_HOST = {"direction": "children", "kind": "esx_vm"}
VMS_BELOW = {"direction": "children", "kind": "vm", "depth": 4}
REFUSED = {"status": 403, "body": "refused"}


def _empty_datastore_on_a_shared_host(estate):
    """ds-empty holds no VM; esx-1 mounts it and runs vm-3 of ds-3, and x-3 is vm-3 as esx-1 lists it."""
    row = estate.row
    ds = estate.hold("d-e", "ds-empty", "virtx", "datastore")
    for kind in ("esx_vm", "vm"):
        estate.below("d-e", kind=kind)
        estate.above("d-e", kind=kind)
    estate.below("d-e", row("e-1", "esx-1", "virtx", "esx"))
    estate.below("e-1", row("m-3", "vm-3", "virtx", "vm"), row("x-3", "x-3", "virtx", "esx_vm"))
    estate.below("m-3", row("x-3", "x-3", "virtx", "esx_vm"))
    estate.below(row("d-3", "ds-3", "virtx", "datastore"), row("m-3", "vm-3", "virtx", "vm"))
    estate.maps("virtx")
    return ds


def _x3_beside_ds_empty(refusal) -> None:
    assert refusal is not None and refusal.code == "unsupported", refusal
    assert "do not show which objects of kind 'esx_vm' lie below ds-empty" in refusal.message, refusal.message
    assert ("1 object of kind 'esx_vm' that NG relates as well to objects of kind vm the way does not reach, so it "
            "lies beside ds-empty, not below it") in refusal.message, refusal.message
    assert refusal.detail["set_aside"] == 1 and refusal.detail["aside_kinds"] == ["vm"]
    assert refusal.detail["not_checked"] == 0
    assert "x-3" not in refusal.message and "x-3" not in json.dumps(refusal.detail)


def test_the_host_copy_of_a_vm_on_another_datastore_never_lies_below_an_empty_one(run, estate):
    ds = _empty_datastore_on_a_shared_host(estate)
    outcome = run("relations", {"object_ref": ds.ref, **PER_HOST, "depth": 4})

    assert outcome.answer is None
    _x3_beside_ds_empty(outcome.refusal)
    # vm-3 is reached only at x-3's step, so its own parents tell whether it lies below the datastore
    assert estate.read_above() == ["x-3", "m-3"]


def test_the_way_down_the_one_step_read_offers_sets_the_host_copy_aside(run, estate):
    ds = _empty_datastore_on_a_shared_host(estate)
    one_step = run("relations", {"object_ref": ds.ref, **PER_HOST}).refusal
    assert one_step.code == "unknown_scope_value" and one_step.detail["retry_with"]["depth"] == 4

    walked = run("relations", one_step.detail["retry_with"])
    assert walked.answer is None
    _x3_beside_ds_empty(walked.refusal)


def _storage_that_lists_a_host(estate, *, host_first: bool):
    """stor-a lists vol-1 and h1; vol-1 → ds-1 → vm-1; h1 runs vm-1 and vm-3, whose disks lie on ds-3."""
    row = estate.row
    stor = estate.hold("s-1", "stor-a", "arrayx", "device")
    volume, host = row("v-1", "vol-1", "arrayx", "volume"), row("e-1", "h1", "virtx", "esx")
    estate.below("s-1", *((host, volume) if host_first else (volume, host)))
    estate.below("s-1", kind="vm")
    estate.above("s-1", kind="vm")
    estate.below("v-1", row("d-1", "ds-1", "virtx", "datastore"))
    estate.below("d-1", row("m-1", "vm-1", "virtx", "vm"))
    estate.below("e-1", row("m-1", "vm-1", "virtx", "vm"), row("m-3", "vm-3", "virtx", "vm"))
    estate.below(row("d-3", "ds-3", "virtx", "datastore"), row("m-3", "vm-3", "virtx", "vm"))
    estate.maps("arrayx")
    return stor


@pytest.mark.parametrize("host_first", [False, True], ids=["volume first", "host first"])
def test_a_host_the_storage_lists_brings_only_the_vms_on_its_datastores(run, estate, store, ctx, host_first):
    stor = _storage_that_lists_a_host(estate, host_first=host_first)
    answer = run("relations", {"object_ref": stor.ref, **VMS_BELOW}).answer

    assert [one["name"] for one in answer.rows] == ["vm-1"]
    assert store.get_selection(ctx, answer.refs_out.selection_ref).item_ids == ["m-1"]
    assert answer.summary["set_aside"] == 1
    assert ("1 object of kind vm that the way reaches is left out: NG relates it as well to objects of kind "
            "datastore the way does not reach, so it lies beside stor-a, not below it.") in answer.summary["set_note"]
    assert answer.summary["judged"] == {"set_size": 5, "passed": 1, "not_passed": 4, "undecided": 0}
    # ds-1 is read once for vm-1; ds-3 is never reached, so nothing is read for it
    assert sorted(estate.read_above()) == ["d-1", "m-1", "m-3"]


def _mounted_datastore(estate):
    """stor-a → vol-1 → ds-1, which holds vm-1 and vm-2 and is mounted by esx-1, the host that runs both."""
    row = estate.row
    stor = estate.hold("s-1", "stor-a", "arrayx", "device")
    estate.below("s-1", row("v-1", "vol-1", "arrayx", "volume"))
    estate.below("s-1", kind="vm")
    estate.above("s-1", kind="vm")
    estate.below("v-1", row("d-1", "ds-1", "virtx", "datastore"))
    estate.below("d-1", row("m-1", "vm-1", "virtx", "vm"), row("e-1", "esx-1", "virtx", "esx"),
                 row("m-2", "vm-2", "virtx", "vm"))
    estate.below("e-1", row("m-1", "vm-1", "virtx", "vm"), row("m-2", "vm-2", "virtx", "vm"))
    estate.maps("arrayx")
    return stor


def test_counterexample_the_host_that_mounts_the_datastore_is_read_once_and_keeps_its_vms(run, estate):
    stor = _mounted_datastore(estate)
    answer = run("relations", {"object_ref": stor.ref, **VMS_BELOW}).answer

    assert [(one["name"], one["through"]) for one in answer.rows] == [
        ("vm-1", "vol-1 (volume) → ds-1 (datastore)"), ("vm-2", "vol-1 (volume) → ds-1 (datastore)")]
    assert "set_aside" not in answer.summary and answer.summary["judged"]["undecided"] == 0
    assert estate.read_above() == ["m-1", "m-2", "e-1"]


@pytest.mark.parametrize("unknown", [pytest.param({"error": REFUSED}, id="its parents refused"),
                                     pytest.param({"hidden": 1}, id="one of its parents hidden")])
def test_a_host_new_at_the_step_whose_place_is_not_known_leaves_its_vms_undecided(run, estate, unknown):
    stor = _mounted_datastore(estate)
    if "error" in unknown:
        estate.up("e-1", error=unknown["error"])
    else:
        estate.up("e-1", estate.row("d-1", "ds-1", "virtx", "datastore"), hidden=unknown["hidden"])
    refusal = run("relations", {"object_ref": stor.ref, **VMS_BELOW}).refusal

    assert refusal is not None and refusal.code == "unsupported", refusal
    assert "2 objects of kind 'vm' that could not be checked to lie below it" in refusal.message, refusal.message
    assert refusal.detail["not_checked"] == 2 and refusal.detail["set_aside"] == 0


def test_the_read_limit_reached_while_checking_the_host_says_it_stopped(run, estate, monkeypatch):
    # the storage, vol-1, ds-1, then the parents of vm-1 and vm-2: no read is left for esx-1's
    monkeypatch.setattr(relations_tools, "MAX_WALK_READS", 5)
    stor = _mounted_datastore(estate)
    refusal = run("relations", {"object_ref": stor.ref, **VMS_BELOW}).refusal

    assert refusal is not None and refusal.code == "unsupported", refusal
    assert refusal.message.startswith(
        "Reading NG's relations down from stor-a stopped before the end (the read limit of one answer)"), \
        refusal.message
    assert refusal.detail["not_checked"] == 2 and refusal.detail["not_read"] == 0
    assert estate.read_above() == ["m-1", "m-2"]

