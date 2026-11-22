"""No map linking the object to the kind is said as not known, never as none, and a map read empty is not offered."""

from __future__ import annotations

import pytest

from .conftest import SAN_MAP, SERVER_MAP, san_row, server_row

VMS_BELOW = {"direction": "children", "kind": "vm"}


def _san_only(estate):
    """The array's platform has no Server/VM map: only its SAN map, which holds switches and ports."""
    estate.below("v-5", kind="vm").below("v-5").no_parents_of_kind("v-5", "vm")
    estate.maps("eseries", SAN_MAP).kind_maps("vmware", "vm")
    estate.drawn(SAN_MAP, "v-5", [{**san_row(), "Storage Item": "vol_backup_01", "Storage Item ID": "v-5"}])


def _unused_on_the_server_map(estate):
    """Both maps are drawn, but no path of either links the volume to a VM."""
    estate.bare_volume("v-5").drawn(SERVER_MAP, "v-5", []).kind_maps("vmware", "vm")


@pytest.mark.parametrize("estate_of", [_san_only, _unused_on_the_server_map], ids=["no server map", "no vm path"])
def test_vms_of_a_volume_no_map_links_to_one_are_unknown_never_none(run, estate, compose, estate_of):
    estate_of(estate)
    vol = estate.hold("v-5")
    outcome = run("relations", {"object_ref": vol.ref, **VMS_BELOW})

    assert outcome.answer is None
    refusal = outcome.refusal
    assert refusal.code == "unsupported"
    assert refusal.message.startswith("NG's relations do not show which objects of kind 'vm' lie below vol_backup_01")
    assert refusal.message.endswith("that name vol_backup_01 hold no object of kind 'vm'.")
    # every map was read for the kind, so none is offered to pick
    assert refusal.detail["types"] == [] and refusal.detail["maps_read"]
    assert "none is offered" in refusal.detail["next_step"]

    [claim] = compose({"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported"}, fresh=[],
                      refused=(outcome,))
    assert claim["kind"] == "unavailable" and claim["verification"]["passed"], claim
    for none_said in ("no vm", "none", "not used", "no related"):
        assert none_said not in claim["text"].lower()


def test_a_map_ng_did_not_answer_for_is_said_and_still_offered(run, estate):
    estate.below("v-5", kind="vm").below("v-5").no_parents_of_kind("v-5", "vm")
    estate.maps("eseries", SAN_MAP, SERVER_MAP).kind_maps("vmware", "vm")
    estate.drawn(SAN_MAP, "v-5", [])
    estate.ng.add("POST", "exporter/topology", body={"type": SERVER_MAP["type"], "format": "json",
                                                     "includeItemIds": True, "row_item_id": "v-5"},
                  error={"kind": "timeout", "body": "late"})
    refusal = run("relations", {"object_ref": estate.hold("v-5").ref, **VMS_BELOW}).refusal

    assert refusal.code == "unsupported"
    assert refusal.message.endswith("The paths of Storage - SAN Switch that name vol_backup_01 hold no object of "
                                    "kind 'vm'; Storage - Server/VM (NG did not answer in time) could not be read.")
    # what could not be read may still be the person's pick; what was read and holds none is not offered
    assert refusal.detail["types"] == [SERVER_MAP]


def test_counterexample_an_object_ng_draws_no_map_for_is_said_as_before(run, estate):
    estate.below("v-5", kind="vm").below("v-5").no_parents_of_kind("v-5", "vm")
    estate.maps("eseries")
    refusal = run("relations", {"object_ref": estate.hold("v-5").ref, **VMS_BELOW}).refusal
    assert refusal.code == "unsupported"
    assert refusal.message == ("NG's relations do not show which objects of kind 'vm' lie below vol_backup_01: NG "
                               "relates nothing below it.")
    assert estate.map_reads() == []


def test_counterpart_a_volume_the_server_map_links_to_a_vm_is_answered(run, estate):
    estate.bare_volume("v-5").drawn(SERVER_MAP, "v-5", [server_row("e-2", "m-4", "v-5")])
    answer = run("relations", {"object_ref": estate.hold("v-5").ref, **VMS_BELOW}).answer
    assert [one["name"] for one in answer.rows] == ["lnx-app-009"]
