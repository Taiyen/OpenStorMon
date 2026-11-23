"""What the walk down NG's relations could not decide stays undecided in an answer read from a map, never dropped."""

from __future__ import annotations

from .conftest import ARRAY, SERVER_MAP, server_row

VMS_BELOW = {"direction": "children", "kind": "vm", "depth": 4}
NOT_BELOW = "where NG's relations do not"


def _array_of_two_volumes(estate) -> None:
    """The array holds two volumes, and its Server/VM map links a VM to each of them."""
    estate.below("s-1", "v-1", "v-2").below("s-1", kind="vm").no_parents_of_kind("s-1", "vm")
    estate.maps("eseries", SERVER_MAP)
    estate.drawn(SERVER_MAP, "s-1", [server_row("e-1", "m-1", "v-1"), server_row("e-2", "m-3", "v-2")])


def _counted(compose, answer) -> dict:
    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]},
                      fresh=[answer.refs_out.result_ref])
    assert claim["verification"]["passed"], claim
    return claim


def test_a_vm_the_walk_could_not_place_leaves_the_map_answer_partial(run, estate, compose):
    # NG relates a VM below one volume but answers 403 to its parents, so the walk cannot place it
    _array_of_two_volumes(estate)
    estate.below("v-1", "m-6").below("v-2")
    estate.ng.add("GET", "architecture/relations/m-6", params={"direction": "parents"},
                  error={"status": 403, "body": "forbidden"})
    answer = run("relations", {"object_ref": estate.hold("s-1").ref, **VMS_BELOW}).answer

    assert [one["name"] for one in answer.rows] == ["lnx-app-001", "lnx-app-003"]
    assert answer.summary["judged"] == {"set_size": 7, "passed": 2, "not_passed": 4, "undecided": 1}
    note = answer.summary["set_note"]
    assert note == (f"Read from NG's {SERVER_MAP['label']} map, which links these to {ARRAY}. 1 object of kind vm "
                    f"that NG's relations reach could not be checked to lie below {ARRAY}, so these may not be all "
                    "of them.")
    assert not any("do not show objects of kind vm below" in one for one in answer.notes)
    assert "1 object of kind 'vm' that could not be checked to lie below it" in answer.notes[0]
    claim = _counted(compose, answer)
    assert claim["complete"] is False


def test_objects_hidden_on_the_way_leave_the_map_answer_partial(run, estate, compose):
    _array_of_two_volumes(estate)
    estate.ng.add("GET", "architecture/relations/v-1", params={"direction": "children"},
                  response={"item": {"item_id": "v-1"}, "direction": "children", "items": [], "items_dropped": 3})
    estate.below("v-2")
    answer = run("relations", {"object_ref": estate.hold("s-1").ref, **VMS_BELOW}).answer

    assert [one["name"] for one in answer.rows] == ["lnx-app-001", "lnx-app-003"]
    assert answer.summary["judged"]["undecided"] == 3
    note = answer.summary["set_note"]
    assert "3 objects on the way down NG's relations are not visible to you" in note and NOT_BELOW not in note
    assert answer.coverage.items_dropped.acl == 3
    claim = _counted(compose, answer)
    assert claim["complete"] is False


def test_a_walk_that_stopped_at_its_depth_is_not_said_as_relations_linking_none(run, estate, compose):
    # below the depth asked nothing was read, which says nothing of the VMs the map links
    _array_of_two_volumes(estate)
    estate.below("v-1", "h-1").below("v-2")
    answer = run("relations", {"object_ref": estate.hold("s-1").ref, **VMS_BELOW, "depth": 2}).answer

    assert [one["name"] for one in answer.rows] == ["lnx-app-001", "lnx-app-003"]
    assert answer.summary["set_note"] == f"Read from NG's {SERVER_MAP['label']} map, which links these to {ARRAY}."
    assert "below 1 of them nothing was read" in answer.notes[0]
    assert _counted(compose, answer)["complete"] is True


def test_counterpart_a_walk_read_to_its_end_keeps_the_map_answer_whole(run, estate, compose):
    _array_of_two_volumes(estate)
    estate.below("v-1").below("v-2")
    answer = run("relations", {"object_ref": estate.hold("s-1").ref, **VMS_BELOW}).answer

    assert answer.summary["judged"]["undecided"] == 0 and answer.coverage is None
    assert answer.summary["set_note"] == (f"Read from NG's {SERVER_MAP['label']} map, which links these to {ARRAY} "
                                          f"{NOT_BELOW}.")
    assert _counted(compose, answer)["complete"] is True
