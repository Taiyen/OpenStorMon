"""A kind NG records on more platforms than one read lists maps for is not looked for on maps of another class: the
lab's VPLEX asked for VMs (kind vm on twelve platforms there) is said as its own maps leave it, while its datastores,
on two platforms, are looked for on theirs."""

from __future__ import annotations

import pytest

from tests.xbot_map_membership import conftest as fx

from .conftest import DATASTORE_MAP, OWN_MAPS, VM_STORAGE, VPLEX

MORE_VM_PLATFORMS = ("ovirt", "proxmox", "xenserver")


@pytest.fixture(autouse=True)
def vms_on_five_platforms(monkeypatch, lab_objects):
    more = [{"hw_type": one, "label": one} for one in MORE_VM_PLATFORMS]
    monkeypatch.setitem(fx.PLATFORMS, "virtualization", [*fx.PLATFORMS["virtualization"], *more])
    for one in MORE_VM_PLATFORMS:
        monkeypatch.setitem(fx.KINDS, one, [{"subsystem": "vm", "label": "VM"}])
        monkeypatch.setitem(fx.CLASS_OF, one, "virtualization")


def test_vms_of_the_vplex_read_no_map_of_their_kind_where_its_datastores_do(run, estate):
    array = estate.lab_array("x-1").hold("x-1")
    vms = run("relations", {"object_ref": array.ref, "direction": "children", "kind": "vm", "depth": 4},
              sentence=f'Show me all VMs using capacity from storage "{VPLEX}".')

    refusal = vms.refusal
    assert refusal is not None and refusal.code == "unsupported"
    assert refusal.message.endswith("The paths of these maps that name SIM - vplex or what NG relates below it hold no "
                                    "object of kind 'vm'.")
    assert refusal.detail["maps_read"] == list(OWN_MAPS)
    assert estate.kinds_listed() == [] and estate.kind_map_reads() == []

    datastores = run("relations", {"object_ref": array.ref, "direction": "children", "kind": "datastore", "depth": 4},
                     sentence=f'Show me datastores using storage "{VPLEX}".')
    assert datastores.refusal is not None
    assert datastores.refusal.detail["maps_read"] == [*OWN_MAPS, VM_STORAGE, DATASTORE_MAP]
    assert [one["hw_type"] for one in estate.kinds_listed()] == ["morpheus", "vmware"]
