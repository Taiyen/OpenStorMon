"""A parent a match shares its step with is not the way to it; only what was reached before the step is."""

from __future__ import annotations

import pytest

PER_HOST_BELOW = {"direction": "children", "kind": "esx_vm", "depth": 4}


def _datastore_on_a_shared_host(estate, *, host_first: bool = False):
    """ds-1 holds vm-1; esx-1 mounts it and runs vm-1 and vm-3 of ds-3; x-1 and x-3 are each of them on esx-1."""
    row = estate.row
    ds = estate.hold("d-1", "ds-1", "virtx", "datastore")
    estate.below("d-1", kind="esx_vm")
    estate.above("d-1", kind="esx_vm")
    vm, host = row("m-1", "vm-1", "virtx", "vm"), row("e-1", "esx-1", "virtx", "esx")
    estate.below("d-1", *((host, vm) if host_first else (vm, host)))
    estate.below("e-1", row("m-1", "vm-1", "virtx", "vm"), row("m-3", "vm-3", "virtx", "vm"),
                 row("x-1", "x-1", "virtx", "esx_vm"), row("x-3", "x-3", "virtx", "esx_vm"))
    estate.below("m-1", row("x-1", "x-1", "virtx", "esx_vm"))
    estate.below(row("m-3", "vm-3", "virtx", "vm"), row("x-3", "x-3", "virtx", "esx_vm"))
    estate.below(row("d-3", "ds-3", "virtx", "datastore"), row("m-3", "vm-3", "virtx", "vm"))
    estate.maps("virtx")
    return ds


@pytest.mark.parametrize("host_first", [False, True], ids=["vm first", "host first"])
def test_the_run_of_a_vm_the_host_reaches_at_the_same_step_is_set_aside(run, estate, store, ctx, host_first):
    ds = _datastore_on_a_shared_host(estate, host_first=host_first)
    answer = run("relations", {"object_ref": ds.ref, **PER_HOST_BELOW}).answer

    # vm-3 is reached only beside x-3, so it is no way from ds-1 to x-3
    assert [(one["name"], one.get("paths")) for one in answer.rows] == [("x-1", None)]
    assert answer.rows[0]["through"] == "vm-1 (vm)"
    assert answer.summary["set_aside"] == 1
    assert ("1 object of kind esx_vm that the way reaches is left out: NG relates it as well to objects of kind vm "
            "the way does not reach, so it lies beside ds-1, not below it.") in answer.summary["set_note"]
    assert answer.summary["judged"] == {"set_size": 5, "passed": 1, "not_passed": 4, "undecided": 0}
    assert store.get_selection(ctx, answer.refs_out.selection_ref).item_ids == ["x-1"]
    assert sorted(estate.read_above()) == ["x-1", "x-3"]


def test_counterexample_a_parent_reached_a_step_before_is_the_way(run, estate):
    # vm-3's own disks lie on ds-1 too, so the datastore reaches it before x-3's step
    row = estate.row
    ds = estate.hold("d-1", "ds-1", "virtx", "datastore")
    estate.below("d-1", kind="esx_vm")
    estate.below("d-1", row("m-1", "vm-1", "virtx", "vm"), row("m-3", "vm-3", "virtx", "vm"),
                 row("e-1", "esx-1", "virtx", "esx"))
    estate.below("e-1", row("m-1", "vm-1", "virtx", "vm"), row("m-3", "vm-3", "virtx", "vm"),
                 row("x-1", "x-1", "virtx", "esx_vm"), row("x-3", "x-3", "virtx", "esx_vm"))
    estate.below("m-1", row("x-1", "x-1", "virtx", "esx_vm"))
    estate.below("m-3", row("x-3", "x-3", "virtx", "esx_vm"))
    answer = run("relations", {"object_ref": ds.ref, **PER_HOST_BELOW}).answer

    assert [(one["name"], one.get("paths")) for one in answer.rows] == [("x-1", 2), ("x-3", 2)]
    assert "set_aside" not in answer.summary
    assert answer.summary["judged"]["undecided"] == 0
