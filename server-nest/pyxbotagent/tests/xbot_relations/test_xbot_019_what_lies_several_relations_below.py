"""VMs using a storage are read down its relations to the kind asked, each once, and nothing is climbed back up."""

from __future__ import annotations

VMS_BELOW = {"direction": "children", "kind": "vm", "depth": 4}


def _names(outcome) -> list[str]:
    return [one["name"] for one in outcome.answer.rows]


def test_the_vms_on_the_datastores_of_the_volumes_of_a_storage_are_found_once_each(run, estate, store, ctx):
    stor = estate.storage_with_datastores()
    outcome = run("relations", {"object_ref": stor.ref, **VMS_BELOW})

    assert outcome.answer is not None, outcome.refusal
    assert _names(outcome) == ["vm-1", "vm-2"]
    first, second = outcome.answer.rows
    assert (first["depth"], first["through"]) == (3, "vol-1 (volume) → ds-1 (datastore)")
    # vm-2 lies on ds-1 and ds-2: one row, and how many ways lead to it
    assert second["paths"] == 2 and "paths" not in first
    selection = store.get_selection(ctx, outcome.answer.refs_out.selection_ref)
    assert selection.item_ids == ["m-1", "m-2"] and selection.complete
    # they are not the storage's own children, so no scope under it stands for them
    assert "scope" not in outcome.answer.extras
    held = store.get_object_ref(ctx, first["object_ref"])
    assert (held.item_id, held.origin.how, held.origin.from_ref, held.parent.name) == ("m-1", "relation_of",
                                                                                        stor.ref, "ds-1")
    # the host of the array and the hypervisor that see vol-1 bring none of their own VMs
    assert "m-3" not in selection.item_ids
    assert "e-1" not in estate.read_below() and "d-3" not in estate.read_below()
    # an object reached twice is read once; the VMs found are not read below
    assert sorted(estate.read_below()) == sorted(["s-1", "h-1", "p-1", "v-1", "v-2", "d-1", "d-2"])


def test_the_table_names_what_each_one_was_reached_through(run, estate, store, ctx):
    stor = estate.storage_with_datastores()
    answer = run("relations", {"object_ref": stor.ref, **VMS_BELOW}).answer
    result = store.get_result(ctx, answer.refs_out.result_ref)
    assert "through" in [column.key for column in result.columns]
    stored = store.read_result_data(ctx, answer.refs_out.result_ref)
    assert [cell["text"] for cell in stored[0]["through_cell"]] == ["vol-1", "ds-1"]
    assert answer.summary["rows_are"] != "child" and answer.summary["kind_asked"] == "vm"
    assert answer.summary["judged"] == {"set_size": 8, "passed": 2, "not_passed": 6, "undecided": 0}


def test_a_count_over_them_says_related_never_child(run, estate, compose):
    stor = estate.storage_with_datastores()
    answer = run("relations", {"object_ref": stor.ref, **VMS_BELOW}).answer
    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]},
                      fresh=[answer.refs_out.result_ref])
    assert claim["verification"]["passed"], claim
    assert claim["count"] == 2 and "child" not in claim["text"]
    assert "down from stor-a" in answer.summary["set_note"]


def test_children_of_the_kind_answer_as_the_one_step_read_however_deep_was_asked(run, estate):
    # its own children hold a VM: they answer, and nothing is read below the volume beside it
    stor = estate.hold("s-1", "stor-a", "arrayx", "device")
    row = estate.row
    estate.below("s-1", row("m-9", "vm-9", "virtx", "vm"), kind="vm")
    estate.below("s-1", row("m-9", "vm-9", "virtx", "vm"), row("v-1", "vol-1", "arrayx", "volume"))
    estate.below("v-1", row("m-1", "vm-1", "virtx", "vm"))
    answer = run("relations", {"object_ref": stor.ref, **VMS_BELOW}).answer
    assert [one["name"] for one in answer.rows] == ["vm-9"] and answer.summary["rows_are"] == "child"
    assert "through" not in answer.rows[0]
    assert estate.read_below() == []


def test_the_depth_asked_bounds_the_walk_and_what_was_not_followed_is_undecided(run, estate, compose):
    stor = estate.storage_with_datastores()
    answer = run("relations", {"object_ref": stor.ref, "direction": "children", "kind": "datastore",
                               "depth": 2}).answer
    assert [one["name"] for one in answer.rows] == ["ds-1", "ds-2"]
    assert answer.summary["judged"]["undecided"] == 0  # the datastores are what was asked; nothing is left

    shallow = run("relations", {"object_ref": stor.ref, "direction": "children", "kind": "vm", "depth": 2})
    # two steps reach no VM, and what lies below the datastores was not read: never "none"
    assert shallow.refusal is not None and shallow.refusal.code == "unsupported"
    assert shallow.refusal.detail["not_read"] == 2


def test_a_part_of_the_way_nobody_may_read_leaves_what_was_found_as_at_least(run, estate, compose):
    stor = estate.hold("s-1", "stor-a", "arrayx", "device")
    row = estate.row
    estate.below("s-1", row("v-1", "vol-1", "arrayx", "volume"), row("v-2", "vol-2", "arrayx", "volume"), hidden=1)
    estate.below("s-1", kind="vm")
    estate.below("v-1", row("d-1", "ds-1", "virtx", "datastore"))
    estate.refused("v-2", 403)
    estate.below("d-1", row("m-1", "vm-1", "virtx", "vm"))
    answer = run("relations", {"object_ref": stor.ref, **VMS_BELOW}).answer

    assert [one["name"] for one in answer.rows] == ["vm-1"]
    assert answer.summary["judged"] == {"set_size": 5, "passed": 1, "not_passed": 3, "undecided": 1}
    assert answer.coverage.items_dropped.acl == 1
    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]},
                      fresh=[answer.refs_out.result_ref])
    assert claim["verification"]["passed"], claim
    assert claim["complete"] is False and "at least" in claim["text"].lower()


def test_one_step_down_stays_one_step(run, estate):
    # the counterpart: without a depth, or with depth 1, only the object's own children are read
    host = estate.hold("x-1", "esx-a", "virtx", "esx")
    estate.below("x-1", estate.row("m-1", "vm-1", "virtx", "vm"), kind="vm")
    for depth in (None, 1):
        args = {"object_ref": host.ref, "direction": "children", "kind": "vm"}
        if depth:
            args["depth"] = depth
        answer = run("relations", args).answer
        assert [one["name"] for one in answer.rows] == ["vm-1"] and answer.summary["rows_are"] == "child"
    assert estate.read_below() == []


def test_parents_are_never_walked(run, estate):
    vm = estate.hold("m-1", "vm-1", "virtx", "vm")
    estate.ng.add("GET", "architecture/relations/m-1", params={"direction": "parents"},
                  response={"items": [estate.row("d-1", "ds-1", "virtx", "datastore")], "items_dropped": 0})
    answer = run("relations", {"object_ref": vm.ref, "direction": "parents", "depth": 3}).answer
    assert [one["name"] for one in answer.rows] == ["ds-1"]
    assert any("ancestry only" in note for note in answer.notes)
