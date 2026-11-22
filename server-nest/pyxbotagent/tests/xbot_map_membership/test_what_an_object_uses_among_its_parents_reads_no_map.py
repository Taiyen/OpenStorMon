"""What an object itself uses sits among its parents, so its refusal points there and none of its maps is read."""

from __future__ import annotations

from typing import Any

from .conftest import OBJECTS, SERVER_MAP, VM_STORAGE, typed

DATASTORES_BELOW = {"direction": "children", "kind": "datastore"}
ESXI_VM = {"type": "vmware-vm-esxi", "label": "VM - ESXi"}


def _vm_storage_row(vm: str, datastore: str, volume: str) -> dict[str, str]:
    return {"VM": OBJECTS[vm][0], "VM ID": vm, "Datastore": OBJECTS[datastore][0], "Datastore ID": datastore,
            "Volume": OBJECTS[volume][0], "Volume ID": volume}


def _typed_answers(estate, *columns: list[str]) -> None:
    for ids in columns:
        estate.ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True, "properties": []},
                      response=[typed(one) for one in ids])


def _host_whose_datastores_are_its_parents(estate) -> None:
    """The host runs two VMs, NG lists three datastores above it, and only the whole VM - Storage map links a VM."""
    estate.below("e-1", kind="datastore").below("e-1", "m-1", "m-2").below("m-1").below("m-2")
    estate.above("e-1", "d-1", "d-2", "d-3", kind="datastore")
    estate.maps("vmware", VM_STORAGE)
    estate.drawn(VM_STORAGE, "e-1", [])
    estate.ng.add("POST", "exporter/topology", body={"type": VM_STORAGE["type"], "format": "json",
                                                     "includeItemIds": True},
                  response=[_vm_storage_row("m-1", "d-1", "v-1"), _vm_storage_row("m-2", "d-1", "v-1"),
                            _vm_storage_row("m-3", "d-2", "v-2")])
    _typed_answers(estate, ["m-1", "m-2"], ["d-1"], ["v-1"])


def _retried(run, refusal) -> Any:
    return run("relations", refusal.detail["retry_with"])


def test_the_datastores_a_host_uses_asked_as_children_point_to_its_parents(run, estate):
    _host_whose_datastores_are_its_parents(estate)
    host = estate.hold("e-1")
    first = run("relations", {"object_ref": host.ref, **DATASTORES_BELOW}).refusal
    assert first.code == "unknown_scope_value" and first.detail["retry_with"]["depth"] == 4
    refusal = _retried(run, first).refusal

    assert refusal is not None and refusal.code == "unsupported"
    assert "Among its parents NG lists 3 objects of kind 'datastore'." in refusal.message
    assert refusal.detail["retry_with"]["direction"] == "parents"
    assert refusal.detail["parents_of_kind"] == 3
    assert estate.map_reads() == []

    answer = _retried(run, refusal).answer
    assert sorted(one["name"] for one in answer.rows) == ["nfs-iso", "vmfs-prod-01", "vmfs-prod-02"]
    assert estate.map_reads() == []


def test_the_esxi_of_a_vm_asked_as_children_points_to_its_parents(run, estate):
    estate.below("m-4", kind="esxi").below("m-4").above("m-4", "e-2", kind="esxi")
    estate.maps("vmware", ESXI_VM)
    estate.drawn(ESXI_VM, "m-4", [{"ESXi": OBJECTS["e-2"][0], "ESXi ID": "e-2", "VM": OBJECTS["m-4"][0],
                                   "VM ID": "m-4"}])
    refusal = run("relations", {"object_ref": estate.hold("m-4").ref, "direction": "children",
                                "kind": "esxi"}).refusal

    assert refusal is not None and refusal.code == "unsupported"
    assert "Among its parents NG lists 1 object of kind 'esxi'." in refusal.message
    assert refusal.detail["retry_with"]["direction"] == "parents"
    assert estate.map_reads() == []
    answer = _retried(run, refusal).answer
    assert [one["name"] for one in answer.rows] == [OBJECTS["e-2"][0]]


def test_counterpart_an_array_with_no_vm_among_its_parents_still_answers_from_its_map(run, estate):
    stor = estate.array().hold("s-1")
    answer = run("relations", {"object_ref": stor.ref, "direction": "children", "kind": "vm", "depth": 4}).answer

    assert answer is not None and answer.summary["map"]["label"] == SERVER_MAP["label"]
    assert len(answer.rows) == 6
    asked_above = [params for _method, path, params in estate.ng.requests
                   if path == "architecture/relations/s-1" and params.get("direction") == "parents"]
    assert asked_above == [{"direction": "parents", "kind": "vm"}]
