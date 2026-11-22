"""Two rows of one name are one object only when NG's own fields prove it (e.g. a shared id fragment); a shared
parent or kind alone never folds them, and what NG records for a kind never picks one candidate over another."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.core import schemas
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools import identity
from pyxbotagent.tools.registry import call_tool
from pyxbotagent.testing.ng_rows import search_parents

CATALOG = StaticCatalog()


def _row(item_id: str, name: str, platform: str, kind: str, *, parent: str | None = None,
         parent_id: str | None = None, parent_kind: str | None = None) -> dict[str, Any]:
    return {"item_id": item_id, "label": name, "hw_type": platform, "class": "virtualization", "subsystem": kind,
            **search_parents(parent, parent_id, kind=parent_kind)}


def _search(fake_ng, query: str, *rows: dict[str, Any]) -> None:
    fake_ng.add("GET", "architecture/search", params={"search": query, "limit": identity.SEARCH_READ},
                response={"metadata": {"start": 0, "end": 199, "max": max(len(rows) - 1, 0), "page": 0},
                          "items": list(rows)})


DB = "db103.test.example.local"
DB_VM = _row("78adf-vm", DB, "proxmox", "vm")
DB_NODE_VM = _row("bccd6-nodevm", DB, "proxmox", "node_vm", parent=DB, parent_id="78adf-vm", parent_kind="vm")
MV = "vm11-1"
MV_INSTANCE = _row("mph_instance_5802", MV, "morpheus", "instance", parent="cloud1", parent_id="mph_cloud_bad0",
                   parent_kind="cloud")
MV_VM = _row("mph_vm_2c75", MV, "morpheus", "vm", parent="cloud1", parent_id="mph_cloud_bad0", parent_kind="cloud")
APP = "lnx-app-006"
APP_VM = _row("5000-0005", APP, "vmware", "vm", parent="DB-Tier", parent_id="vc_resgroup-3", parent_kind="respool")
APP_VIEW = _row("vc_esxi_host-6_vm_5000-0005", APP, "vmware", "esxi_vm", parent="esxi-06", parent_id="vc_esxi_host-6",
                parent_kind="esxi")


@pytest.fixture
def run(ctx, store, fake_ng, clock):
    def call(name: str, args: dict[str, Any], *, sentence: str | None = None):
        outcome = call_tool(name, tool_ctx(call=ctx, sentence=sentence, catalog=CATALOG, clock=clock), store,
                            fake_ng, args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        return outcome

    return call


def _by_kind(answer) -> dict[str, dict[str, Any]]:
    return {one["kind"]: one for one in answer.extras["candidates"]}


@pytest.mark.parametrize("sentence", [
    "How many vCPUs and how much memory does db103.test.example.local have?",
    "How many vCPUs and how much RAM does db103.test.example.local have?",
    "How many vCPUs and how much memmory does db103.test.example.local have?",
    "db103.test.example.local: how many vCPUs and how much memory does it have?",
])
def test_a_node_vm_under_the_vm_of_its_name_is_a_second_object_not_a_view(run, fake_ng, store, ctx, sentence):
    _search(fake_ng, DB, DB_NODE_VM, DB_VM)
    answer = run("search_objects", {"query": DB}, sentence=sentence).answer
    found = _by_kind(answer)
    assert {kind: one["status"] for kind, one in found.items()} == {"node_vm": "candidate", "vm": "candidate"}
    assert answer.summary["candidates_found"] == 2
    node, vm = found["node_vm"]["ref"], found["vm"]["ref"]
    assert answer.extras["same_name_groups"] == [{"name": DB, "refs": [node, vm]}]
    assert answer.summary["linked_not_same"] == [[node, vm]]
    note = next(one for one in answer.notes if one.startswith(f"{node} (proxmox node_vm) is listed by NG under {vm}"))
    assert "not that the two are one object" in note and "the person's choice" in note
    assert {store.get_object_ref(ctx, ref).candidates_found for ref in (node, vm)} == {2}


@pytest.mark.parametrize("sentence", ["What's the IP of vm11-1?", "What's the IP address of vm11-1?",
                                      "Whats the IP of vm11-1?"])
def test_an_instance_and_a_vm_under_one_cloud_stay_two_candidates(run, fake_ng, sentence):
    _search(fake_ng, MV, MV_INSTANCE, MV_VM)
    answer = run("search_objects", {"query": MV}, sentence=sentence).answer
    assert {kind: one["status"] for kind, one in _by_kind(answer).items()} == {"instance": "candidate",
                                                                             "vm": "candidate"}
    assert answer.summary["candidates_found"] == 2
    # a shared parent is not even a link between them
    assert "linked_not_same" not in answer.summary


def test_an_esxi_vm_row_carrying_the_vms_own_id_is_the_vm(run, fake_ng):
    _search(fake_ng, APP, APP_VIEW, APP_VM)
    answer = run("search_objects", {"query": APP}, sentence="Where does lnx-app-006 live?").answer
    assert {kind: one["status"] for kind, one in _by_kind(answer).items()} == {"esxi_vm": "determined",
                                                                             "vm": "determined"}
    assert answer.summary["candidates_found"] == 1
    assert "linked_not_same" not in answer.summary


def test_a_parent_link_folds_nothing_even_between_a_vm_and_an_esxi_vm_row(run, fake_ng):
    # listed under the VM, but its id does not carry the VM's id: NG does not say it is the VM
    under = _row("vc_esxi_host-6_vm_9999", APP, "vmware", "esxi_vm", parent=APP, parent_id="5000-0005",
                 parent_kind="vm")
    _search(fake_ng, APP, under, APP_VM)
    answer = run("search_objects", {"query": APP}, sentence="CPU of lnx-app-006?").answer
    assert {one["status"] for one in answer.extras["candidates"]} == {"candidate"}
    assert answer.summary["candidates_found"] == 2
    assert len(answer.summary["linked_not_same"]) == 1


PROXMOX_CLASSES = [{"class": "virtualization", "label": "Server", "active": True}]
PROXMOX_PLATFORMS = [{"hw_type": "proxmox", "label": "Proxmox"}, {"hw_type": "power", "label": "IBM Power"}]
PROXMOX_KINDS = [{"subsystem": "vm", "label": "VM"}, {"subsystem": "node_vm", "label": "VM"},
                 {"subsystem": "node", "label": "Node"}]
VM_PROPERTIES = [{"property_name": "cpus", "label": "CPUs", "type": None, "unit": None},
                 {"property_name": "maxmem", "label": "Max memory", "type": None, "unit": "bytes"},
                 {"property_name": "status", "label": "Status", "type": None, "unit": None}]
POWER_PROPERTIES = [{"property_name": "state", "label": "State", "type": None, "unit": None},
                    {"property_name": "power_state", "label": "Power state", "type": None, "unit": None},
                    {"property_name": "serial", "label": "Serial number", "type": None, "unit": None}]


def _metadata(fake_ng) -> None:
    fake_ng.add("GET", "architecture/classes", response=PROXMOX_CLASSES)
    fake_ng.add("GET", "architecture/class/virtualization/hw_types", response=PROXMOX_PLATFORMS)
    fake_ng.add("GET", "architecture/class/virtualization/hw_type/proxmox/subsystems", response=PROXMOX_KINDS)
    fake_ng.add("GET", "architecture/class/virtualization/hw_type/power/subsystems",
                response=[{"subsystem": "server", "label": "Server"}])
    base = "architecture/class/virtualization/hw_type"
    fake_ng.add("GET", f"{base}/proxmox/subsystem/vm/properties", params={"typed": "true"}, response=VM_PROPERTIES)
    fake_ng.add("GET", f"{base}/proxmox/subsystem/node_vm/properties", params={"typed": "true"}, response=[])
    fake_ng.add("GET", f"{base}/power/subsystem/server/properties", params={"typed": "true"},
                response=POWER_PROPERTIES)


def test_what_a_kind_records_never_picks_one_of_the_candidates(run, fake_ng, store, ctx):
    _metadata(fake_ng)
    _search(fake_ng, DB, DB_NODE_VM, DB_VM)
    found = _by_kind(run("search_objects", {"query": DB},
                         sentence="How many vCPUs does db103.test.example.local have?").answer)
    vm, node = found["vm"]["ref"], found["node_vm"]["ref"]
    answer = run("capabilities", {"object_ref": vm, "kind_of": "properties", "query": "cpus"},
                 sentence="How many vCPUs does db103.test.example.local have?").answer
    # only the VM's kind records it, and still both stay candidates: the person picks
    assert [store.get_object_ref(ctx, ref).status for ref in (vm, node)] == ["candidate", "candidate"]
    # each candidate says NG's own names of the measures that match, for the question to say where the data is
    [cpus] = [row["label"] for row in VM_PROPERTIES if "cpus" in row["property_name"]]
    assert answer.summary["candidate_of"] == {"name": DB, "candidates": [
        {"ref": vm, "grain": "proxmox/vm", "records_asked": True, "measures": 1, "labels": [cpus]},
        {"ref": node, "grain": "proxmox/node_vm", "records_asked": False, "measures": 0, "labels": []}]}
    note = next(one for one in answer.notes if one.startswith(f"{vm} is one of 2 candidates"))
    assert "never chooses an object, not even when only one kind offers what was asked" in note
    assert f"for the kinds of {vm}, and none for {node}: ask which one is meant" in note
    # nothing about the objects was read: only NG's definitions of their kinds
    assert not any(path.startswith("exporter") for _m, path, _p in fake_ng.requests)


def test_what_a_determined_objects_kind_records_is_just_its_offer(run, fake_ng):
    _metadata(fake_ng)
    _search(fake_ng, DB, DB_VM)
    [candidate] = run("search_objects", {"query": DB}, sentence=f"vCPUs of {DB}?").answer.extras["candidates"]
    answer = run("capabilities", {"object_ref": candidate["ref"], "kind_of": "properties", "query": "cpus"}).answer
    assert "candidate_of" not in answer.summary
    assert answer.summary["offered"] == 1


@pytest.mark.parametrize("word", ["state", "status", "State"])
def test_a_health_word_names_the_health_status_and_the_property_of_that_name(run, fake_ng, word):
    _metadata(fake_ng)
    server = _row("p10-1", "p10-srv-01", "power", "server")
    _search(fake_ng, "p10-srv-01", server)
    [candidate] = run("search_objects", {"query": "p10-srv-01"},
                      sentence="What is the state of IBM Power server p10-srv-01?").answer.extras["candidates"]
    answer = run("capabilities", {"object_ref": candidate["ref"], "kind_of": "properties", "query": word}).answer
    assert answer.summary["also_reads_as"] == "health"
    note = next(one for one in answer.notes if "names two things NG keeps" in one)
    assert "NG's health status of the object (read it with health" in note
    assert "never say a property as the object's health or health as a property" in note


@pytest.mark.parametrize("word", ["power state", "serial"])
def test_a_property_word_that_is_not_only_a_health_word_is_a_property_alone(run, fake_ng, word):
    _metadata(fake_ng)
    _search(fake_ng, "p10-srv-01", _row("p10-1", "p10-srv-01", "power", "server"))
    [candidate] = run("search_objects", {"query": "p10-srv-01"},
                      sentence="What is the power state of p10-srv-01?").answer.extras["candidates"]
    answer = run("capabilities", {"object_ref": candidate["ref"], "kind_of": "properties", "query": word}).answer
    assert "also_reads_as" not in answer.summary
    assert not any("names two things NG keeps" in one for one in answer.notes)
