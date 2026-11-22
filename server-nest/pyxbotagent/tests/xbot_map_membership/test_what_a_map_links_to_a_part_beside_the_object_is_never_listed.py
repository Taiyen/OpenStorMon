"""What a map links only to a part NG also relates to another object of a kind on the way is never listed."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls

from . import conftest as fx
from .conftest import ARRAY, SAN_MAP, SERVER_MAP, SERVER_PATHS, VM_STORAGE, san_row, server_row, typed

WHOLE = {"format": "json", "includeItemIds": True}
DS_STORAGE = {"type": "vmware-datastore-topology", "label": "Datastore - Storage"}
VOLUMES_BELOW = {"direction": "children", "kind": "volume", "depth": 4}
VMS_BELOW = {"direction": "children", "kind": "vm", "depth": 4}
NFS = "nfs-iso"
ESXI = "esxi-01.production.lab.local"
GROUP = "hg_vmware"


def _vm_row(vm: str, ds: str | None, volume: str | None = None) -> dict[str, str]:
    """One row of NG's VMware 'VM - Storage' map: vCenter, cluster, VM, its datastore, then the array's volume."""
    row = {"vCenter": fx.OBJECTS["vc-1"][0], "vCenter ID": "vc-1", "Cluster": fx.OBJECTS["cl-1"][0],
           "Cluster ID": "cl-1", "Cluster Item": fx.OBJECTS[vm][0], "Cluster Item ID": vm}
    if ds:
        row.update({"Datastore": fx.OBJECTS[ds][0], "Datastore ID": ds})
    if volume:
        row.update({"Volume": fx.OBJECTS["s-1"][0], "Volume ID": "s-1", "Volume Item": fx.OBJECTS[volume][0],
                    "Volume Item ID": volume})
    return row


def _ds_row(ds: str, volume: str | None = None) -> dict[str, str]:
    row = {"vCenter": fx.OBJECTS["vc-1"][0], "vCenter ID": "vc-1", "Datastore": fx.OBJECTS[ds][0], "Datastore ID": ds}
    if volume:
        row.update({"Volume": fx.OBJECTS["s-1"][0], "Volume ID": "s-1", "Volume Item": fx.OBJECTS[volume][0],
                    "Volume Item ID": volume})
    return row


def _typed(estate, *columns: list[str]) -> None:
    for ids in columns:
        estate.ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True, "properties": []},
                      response=[typed(one) for one in ids])


@pytest.fixture
def nfs(estate, monkeypatch):
    """An NFS datastore with no volume: esxi-01 mounts it and vmfs-prod-01, and runs lnx-app-001 and lnx-app-007."""
    monkeypatch.setitem(fx.OBJECTS, "vc-1", ("SIM - vmware - 2", "vmware", "vcenter", None))
    monkeypatch.setitem(fx.OBJECTS, "cl-1", ("Production", "vmware", "cluster", "SIM - vmware - 2"))

    def shape(vm_rows: list[dict[str, str]], *, first_vm_datastores: tuple[str, ...], host_placed: bool = True
              ) -> None:
        estate.below("d-3", kind="volume").below("d-3", "e-1", "m-1").no_parents_of_kind("d-3", "volume")
        estate.below("e-1", "m-1", "m-2").below("m-1").below("m-2")
        if host_placed:
            estate.parents("e-1", "vc-1", "cl-1", "d-3", "d-1")
        else:
            # NG fails on the parents of esxi-01, so what the map links by way of it is not known to lie below nfs-iso
            estate.ng.add("GET", "architecture/relations/e-1", params={"direction": "parents"},
                          error={"status": 500, "body": "boom"})
        estate.parents("m-2", "vc-1", "cl-1", "e-1", "d-1")
        estate.parents("m-1", "vc-1", "cl-1", "e-1", *first_vm_datastores)
        estate.maps("vmware", VM_STORAGE, DS_STORAGE).kind_maps("arrayx", "volume").kind_maps("eseries", "volume")
        estate.drawn(VM_STORAGE, "d-3", [one for one in vm_rows if one.get("Datastore ID") == "d-3"])
        estate.drawn(DS_STORAGE, "d-3", [_ds_row("d-3")])
        estate.ng.add("POST", "exporter/topology", body={"type": VM_STORAGE["type"], **WHOLE}, response=vm_rows)
        estate.ng.add("POST", "exporter/topology", body={"type": DS_STORAGE["type"], **WHOLE},
                      response=[_ds_row("d-3"), _ds_row("d-1", "v-1")])
        _typed(estate, ["vc-1"], ["cl-1"], ["m-1", "m-2"], ["d-1"], ["s-1"], ["v-1"], ["v-2", "v-1"])

    return shape


def _beside(refusal, by_way: str, lies: str) -> None:
    assert refusal.code == "unsupported"
    assert refusal.message.endswith(
        f"The paths of {DS_STORAGE['label']} that name {NFS} or what NG relates below it hold no object of kind "
        f"'volume'; the paths of {VM_STORAGE['label']} link objects of kind 'volume' to what NG relates below {NFS} "
        f"only by way of {by_way}, which NG relates as well to objects of kind datastore the way does not reach, so "
        f"{lies} beside {NFS}, not below it.")
    # the map that links the kind to what lies beside the object is never said as holding none
    assert refusal.detail["types"] == [VM_STORAGE]
    assert "none is offered" not in (refusal.detail.get("next_step") or "")


def test_volumes_of_an_nfs_datastore_are_never_those_of_another_datastore_its_vm_uses(run, estate, nfs):
    # lnx-app-001 has a disk on nfs-iso and one on vmfs-prod-01, which sits on vol_oracle_data_01
    nfs([_vm_row("m-1", "d-3"), _vm_row("m-1", "d-1", "v-1"), _vm_row("m-2", "d-1", "v-1")],
        first_vm_datastores=("d-3", "d-1"))
    outcome = run("relations", {"object_ref": estate.hold("d-3").ref, **VOLUMES_BELOW})

    assert outcome.answer is None, [one["name"] for one in outcome.answer.rows]
    _beside(outcome.refusal, f"lnx-app-001 and {ESXI}", "they lie")


def test_volumes_of_an_nfs_datastore_are_never_those_of_the_other_vms_of_its_host(run, estate, nfs, compose):
    # lnx-app-001 lies on nfs-iso only; vol_oracle_data_01 is reached only through esxi-01's other VM
    nfs([_vm_row("m-1", "d-3"), _vm_row("m-2", "d-1", "v-1")], first_vm_datastores=("d-3",))
    outcome = run("relations", {"object_ref": estate.hold("d-3").ref, **VOLUMES_BELOW})

    assert outcome.answer is None, [one["name"] for one in outcome.answer.rows]
    _beside(outcome.refusal, ESXI, "it lies")
    [claim] = compose({"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported"}, fresh=[],
                      refused=(outcome,))
    assert claim["verification"]["passed"], claim
    assert "vol_oracle_data_01" not in claim["text"] and f"beside {NFS}" in claim["text"]


def test_a_volume_a_vm_on_the_datastore_uses_is_listed_and_the_one_of_its_host_left_out(run, estate, nfs, compose):
    # lnx-app-001 lies on nfs-iso only and maps vol_oracle_redo_01 itself; the map draws no NFS datastore
    nfs([_vm_row("m-1", None, "v-2"), _vm_row("m-2", "d-1", "v-1")], first_vm_datastores=("d-3",))
    answer = run("relations", {"object_ref": estate.hold("d-3").ref, **VOLUMES_BELOW}).answer

    assert [one["name"] for one in answer.rows] == ["vol_oracle_redo_01"]
    assert answer.rows[0]["through"] == "lnx-app-001 (vm)"
    assert answer.summary["set_note"].endswith(
        f"1 object of kind volume is left out: the map links it only by way of {ESXI}, which NG relates as well to "
        f"objects of kind datastore the way does not reach, so it lies beside {NFS}, not below it.")
    assert answer.summary["judged"]["passed"] == 1 and answer.summary["judged"]["undecided"] == 0
    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]},
                      fresh=[answer.refs_out.result_ref])
    assert claim["verification"]["passed"] and claim["count"] == 1 and claim["complete"] is True, claim


def test_a_volume_linked_by_way_of_a_part_ng_failed_to_place_is_left_undecided(run, estate, nfs, compose):
    nfs([_vm_row("m-1", None, "v-2"), _vm_row("m-2", "d-1", "v-1")], first_vm_datastores=("d-3",),
        host_placed=False)
    answer = run("relations", {"object_ref": estate.hold("d-3").ref, **VOLUMES_BELOW}).answer

    assert [one["name"] for one in answer.rows] == ["vol_oracle_redo_01"]
    assert answer.summary["set_note"].endswith(
        f"On the map's paths, 1 object of kind 'volume' is linked only by way of what could not be checked to lie "
        f"below {NFS}, so these may not be all of them.")
    assert answer.summary["judged"]["undecided"] == 1
    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]},
                      fresh=[answer.refs_out.result_ref])
    assert claim["verification"]["passed"] and claim["complete"] is False, claim


def test_a_datastore_whose_only_link_ng_failed_to_place_is_never_said_as_holding_none(run, estate, nfs):
    nfs([_vm_row("m-1", "d-3"), _vm_row("m-2", "d-1", "v-1")], first_vm_datastores=("d-3",), host_placed=False)
    refusal = run("relations", {"object_ref": estate.hold("d-3").ref, **VOLUMES_BELOW}).refusal

    assert refusal.code == "unsupported"
    assert refusal.message.endswith(
        f"The paths of {DS_STORAGE['label']} that name {NFS} or what NG relates below it hold no object of kind "
        f"'volume'; on the paths of {VM_STORAGE['label']} that name {NFS} or what NG relates below it, 1 object of "
        f"kind 'volume' is linked only by way of what could not be checked to lie below {NFS}, so whether they hold "
        "an object of kind 'volume' is not known.")
    assert refusal.detail["types"] == [VM_STORAGE]
    assert "none is offered" not in (refusal.detail.get("next_step") or "")


def _group_of_a_shared_host(estate, monkeypatch) -> None:
    """The lab's host group, but its host sits in a second host group as well."""
    monkeypatch.setitem(fx.OBJECTS, "g-1", (GROUP, "eseries", "host_group", ARRAY))
    monkeypatch.setitem(fx.OBJECTS, "g-2", ("hg_linux_farm", "eseries", "host_group", ARRAY))
    estate.below("g-1", "h-1", "v-5").below("g-1", kind="vm").no_parents_of_kind("g-1", "vm")
    estate.below("h-1", "v-3").below("v-3").below("v-5")
    estate.parents("h-1", "s-1", "g-1", "g-2").parents("v-3", "s-1", "p-1", "h-1")
    estate.parents("v-5", "s-1", "p-1", "g-1")
    estate.maps("eseries", SAN_MAP, SERVER_MAP).kind_maps("vmware", "vm")
    for one in (SAN_MAP, SERVER_MAP):
        estate.drawn(one, "g-1", [])
    estate.ng.add("POST", "exporter/topology", body={"type": SAN_MAP["type"], **WHOLE}, response=[san_row()])
    estate.ng.add("POST", "exporter/topology", body={"type": SERVER_MAP["type"], **WHOLE},
                  response=[server_row(*path) for path in SERVER_PATHS])
    _typed(estate, ["e-3"], ["m-5", "m-6"], ["s-1"], ["v-3"])


def test_the_vms_of_a_host_another_host_group_holds_as_well_are_not_those_of_the_group(run, estate, monkeypatch):
    _group_of_a_shared_host(estate, monkeypatch)
    refusal = run("relations", {"object_ref": estate.hold("g-1").ref, **VMS_BELOW}).refusal

    assert refusal.code == "unsupported"
    assert refusal.message.endswith(
        f"The paths of {SAN_MAP['label']} that name {GROUP} or what NG relates below it hold no object of kind 'vm'; "
        f"the paths of {SERVER_MAP['label']} link objects of kind 'vm' to what NG relates below {GROUP} only by way "
        f"of host_oracle_02, which NG relates as well to objects of kind host_group the way does not reach, so it "
        f"lies beside {GROUP}, not below it.")
    assert refusal.detail["types"] == [SERVER_MAP]


def _told(request: dict[str, Any]) -> dict[str, Any]:
    return json.loads(request["messages"][-1]["content"])


def test_the_turn_asking_which_volumes_are_behind_an_nfs_datastore_lists_none_of_another(ask, estate, nfs):
    nfs([_vm_row("m-1", "d-3"), _vm_row("m-2", "d-1", "v-1")], first_vm_datastores=("d-3",))
    refused: dict[str, Any] = {}

    def the_way_down(request: dict[str, Any]) -> dict[str, Any]:
        return tool_calls(("relations", _told(request)["error"]["detail"]["retry_with"]))

    def say_it(request: dict[str, Any]) -> dict[str, Any]:
        refused.update(_told(request))
        return tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "result_refs": [],
                                                          "unavailable_reason": "unsupported"}], "language": "en"}))

    message, _model = ask(f"Which volumes are behind datastore {NFS}?", [
        tool_calls(("search_objects", {"query": NFS, "name_op": "eq"})),
        tool_calls(("relations", {"object_ref": "o_1", "direction": "children", "kind": "volume"})),
        the_way_down,
        say_it,
    ])
    assert "error" in refused and "refs_out" not in refused, refused
    shown = json.dumps(message["blocks"], ensure_ascii=False)
    assert "vol_oracle_data_01" not in shown
    assert f"beside {NFS}" in shown
