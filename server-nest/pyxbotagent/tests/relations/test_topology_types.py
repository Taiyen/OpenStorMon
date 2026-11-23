"""A map is drawn for an object only when NG lists that map type for its class and platform - never guessed."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.testing.shown import shown
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog
from pyxbotagent.tools import relations  # noqa: F401  (registers the relation tools)

VMWARE_TYPES = [{"type": "vmware-esxi-topology", "label": "ESXi - SAN Switch"},
                {"type": "vmware-vm-topology", "label": "VM - Storage"},
                {"type": "vmware-datastore-topology", "label": "Datastore - Storage"},
                {"type": "vmware-rdm-topology", "label": "RDM - Storage"}]
PROXMOX_TYPES = [{"type": "proxmox-topology", "label": "VM - Storage"}]


def _proxmox_cluster(store, ctx) -> ObjectRef:
    """The Proxmox cluster of the lab as a search finds it (the relation tests' estate records VMware and Brocade)."""
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="pve-cluster", class_="virtualization",
                    platform="proxmox", kind="cluster", name="SIM - proxmox", verified_by="search",
                    verified_at=SAMPLE_NOW_MS, status="determined", candidates_found=1,
                    origin=Origin(turn_seq=1, how="named", phrase="SIM - proxmox"))
    store.put_object_ref(ctx, ref)
    return ref


def _types(estate, platform: str, types: list[dict[str, str]]) -> None:
    estate.ng.add("GET", "exporter/topology/types", params={"class": "virtualization", "hw_type": platform},
                  response=types)


def _map(estate, body: dict[str, Any], rows: list[dict[str, str]]) -> None:
    estate.ng.add("POST", "exporter/topology", body={"format": "json", "includeItemIds": True, **body},
                  response=rows)


def _message(ctx, store, fake_ng, clock, *drafts: dict[str, Any], fresh: set[str]) -> dict[str, Any]:
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results=fresh)
    message = build_message(compose_answer(list(drafts), env), thread_id=ctx.thread_id, turn_seq=1,
                            created_at=clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message")
    return message


def test_a_map_asked_without_its_type_asks_which_of_the_objects_maps_and_reads_none(run, estate):
    vcenter = estate.hold("vc-1", "SIM - vmware", "vmware", "vcenter")
    _types(estate, "vmware", VMWARE_TYPES)
    refused = run("topology", {"type": "", "subject": {"object_ref": vcenter.ref}},
                  sentence="Show topology of SIM - vmware.").refusal

    assert refused.code == "ambiguous_subject"
    assert refused.message == ("NG draws 4 maps for SIM - vmware (ESXi - SAN Switch, VM - Storage, Datastore - "
                               "Storage, RDM - Storage), and the question does not say which one is meant.")
    assert refused.detail["types"] == VMWARE_TYPES and "question" in refused.detail["next_step"]
    assert "exporter/topology" not in estate.paths("POST")  # no map was read before the person picks


def test_the_only_map_ng_draws_for_an_object_is_drawn_without_asking(run, estate, store, ctx):
    cluster = _proxmox_cluster(store, ctx)
    _types(estate, "proxmox", PROXMOX_TYPES)
    _map(estate, {"type": "proxmox-topology", "row_item_id": "pve-cluster"}, [])
    _map(estate, {"type": "proxmox-topology"}, [])
    answer = run("topology", {"type": "", "subject": {"object_ref": cluster.ref}},
                 sentence="Show topology of SIM - proxmox.").answer

    assert answer.summary["type"] == "proxmox-topology" and answer.summary["label"] == "VM - Storage"
    assert any("NG draws one map for SIM - proxmox, VM - Storage" in note for note in answer.notes)


def test_a_type_ng_does_not_list_for_the_object_is_refused_with_the_ones_it_does(run, estate, store, ctx):
    cluster = _proxmox_cluster(store, ctx)
    _types(estate, "proxmox", PROXMOX_TYPES)
    refused = run("topology", {"type": "vmware-vm-topology", "subject": {"object_ref": cluster.ref}}).refusal

    assert refused.code == "unknown_scope_value"
    assert refused.message == ("NG draws no map of that type for SIM - proxmox; the maps it draws for it are: "
                               "VM - Storage.")
    assert "proxmox-topology" in refused.detail["next_step"]
    assert "exporter/topology" not in estate.paths("POST")


def test_a_map_asked_by_ngs_label_is_the_type_of_that_label(run, estate):
    vcenter = estate.hold("vc-1", "SIM - vmware", "vmware", "vcenter")
    _types(estate, "vmware", VMWARE_TYPES)
    _map(estate, {"type": "vmware-vm-topology", "row_item_id": "vc-1"},
         [{"vCenter": "SIM - vmware", "vCenter ID": "vc-1"}])
    answer = run("topology", {"type": "VM - Storage", "subject": {"object_ref": vcenter.ref}}).answer
    assert answer.summary["type"] == "vmware-vm-topology" and answer.summary["chains"] == 1


def test_counterpart_a_map_without_a_subject_is_drawn_as_asked_and_no_type_is_read(run, estate):
    _map(estate, {"type": "vmware-vm-topology"}, [{"vCenter": "SIM - vmware", "vCenter ID": "vc-1"}])
    estate.ng.add("POST", "exporter/configuration", body={"uuids": ["vc-1"], "typed": True, "properties": []},
                  response=[{"item_id": "vc-1", "label": "SIM - vmware", "hw_type": "vmware", "subsystem": "vcenter"}])
    answer = run("topology", {"type": "vmware-vm-topology"}).answer
    assert answer.summary["chains"] == 1 and answer.summary["label"] is None
    assert "exporter/topology/types" not in estate.paths("GET")


def test_an_empty_map_of_an_object_says_when_ng_draws_that_map_for_nothing_at_all(run, estate, store, ctx, fake_ng,
                                                                                  clock):
    cluster = _proxmox_cluster(store, ctx)
    _types(estate, "proxmox", PROXMOX_TYPES)
    _map(estate, {"type": "proxmox-topology", "row_item_id": "pve-cluster"}, [])
    _map(estate, {"type": "proxmox-topology"}, [])  # the whole map, read once more: empty too
    answer = run("topology", {"type": "proxmox-topology", "subject": {"object_ref": cluster.ref}}).answer

    said = ("NG draws no path of the VM - Storage map for any object in this installation now, so none names "
            "SIM - proxmox.")
    assert answer.empty.statement == said and answer.summary["whole_map_paths"] == 0
    ref = answer.refs_out.result_ref
    # the empty map, and the page where NG draws the maps of the cluster (a link from NG's own menu)
    [claim, page] = _message(ctx, store, fake_ng, clock, {"kind": "count", "result_refs": [ref]},
                             fresh={ref})["claims"]
    assert claim['verification']['passed'] and claim['count'] == 0 and (claim['text'] == shown(said))
    assert page["entity_kind"] == "page"


def test_counterpart_an_empty_map_of_an_object_on_a_map_with_paths_says_none_of_them_names_it(run, estate):
    host = estate.hold("esx-9", "esxi-09", "vmware", "esxi")
    _types(estate, "vmware", VMWARE_TYPES)
    _map(estate, {"type": "vmware-vm-topology", "row_item_id": "esx-9"}, [])
    _map(estate, {"type": "vmware-vm-topology"}, [{"vCenter": "SIM - vmware", "vCenter ID": "vc-1"}] * 3)
    answer = run("topology", {"type": "vmware-vm-topology", "subject": {"object_ref": host.ref}}).answer
    assert answer.empty.statement == "None of the 3 paths of the VM - Storage map names esxi-09."
    assert answer.empty.does_not_mean == ["not connected", "no dependencies"]
