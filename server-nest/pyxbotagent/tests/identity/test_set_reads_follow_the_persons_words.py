"""Shared logic for every set read (name/address search, list_objects, devices): words before a name/address narrow
the set to what they name; a word naming both a class and a kind is refused with both readings instead of guessing."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.core.parts import SET_NOTE
from pyxbotagent.tools import identity
from pyxbotagent.tools.identity import mended, one_slip

CLASSES = [{"class": "container", "label": "Container", "active": True},
           {"class": "virtualization", "label": "Server", "active": True},
           {"class": "storage", "label": "Storage", "active": True}]
PLATFORMS = {"container": [{"hw_type": "kubernetes", "label": "Kubernetes"},
                           {"hw_type": "openshift", "label": "Red Hat OpenShift"}],
             "virtualization": [{"hw_type": "vmware", "label": "VMware"}, {"hw_type": "proxmox", "label": "Proxmox"}],
             "storage": [{"hw_type": "oceanstor", "label": "Huawei OceanStor"}, {"hw_type": "3par", "label": "3PAR"}]}
KINDS = {"kubernetes": [("cluster", "Cluster"), ("container", "Container"), ("pod", "Pod")],
         "openshift": [("cluster", "Cluster"), ("container", "Container")],
         "vmware": [("vm", "VM"), ("host", "Host"), ("datastore", "Datastore"), ("datacenter", "Datacenter")],
         "proxmox": [("vm", "VM"), ("storage", "Storage")],
         "oceanstor": [("device", "Device"), ("volume", "Volume"), ("fs", "FS")],
         "3par": [("device", "Device"), ("volume", "Volume")]}
CLASS_OF = {row["hw_type"]: class_ for class_, rows in PLATFORMS.items() for row in rows}


def _architecture(ng) -> None:
    ng.add("GET", "architecture/classes", response=CLASSES)
    for class_, rows in PLATFORMS.items():
        ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
    for platform, kinds in KINDS.items():
        ng.add("GET", f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystems",
               response=[{"subsystem": kind, "label": label} for kind, label in kinds])


def _row(item_id: str, name: str, platform: str, kind: str, **more: Any) -> dict[str, Any]:
    return {"item_id": item_id, "label": name, "hw_type": platform, "class": CLASS_OF[platform], "subsystem": kind,
            **more}


SIM = [_row("k-1", "SIM - kubernetes", "kubernetes", "cluster"), _row("o-1", "SIM - openshift", "openshift", "cluster"),
       _row("v-1", "DC-Simulator", "vmware", "datacenter"), _row("3-1", "SIM - 3par", "3par", "device")]
VMFS = [_row("d-1", "vmfs-prod-01", "vmware", "datastore"), _row("d-2", "vmfs-prod-02", "vmware", "datastore"),
        _row("l-1", "LUN_VMFS_008", "oceanstor", "volume"), _row("f-1", "LUN_VMFS_008", "oceanstor", "fs")]


def _search(ng, query: str, rows: list[dict[str, Any]], **params: str) -> None:
    ng.add("GET", "architecture/search",
           params={"search": query, "name_op": "prefix", "limit": identity.SEARCH_READ, **params},
           response={"metadata": {"start": 0, "end": 199, "page": 0, "total": len(rows)}, "items": list(rows)})


def _asked(ng) -> list[str]:
    return [path for _method, path, _payload in ng.requests]


#: A set read whose words name nothing still reads NG's classes afterward, for row labels.
SEARCH_THEN_LABELS = ["architecture/search", "architecture/classes"]


def test_a_word_naming_a_class_and_a_kind_refuses_the_set_with_both_readings(fake_ng, run):
    _architecture(fake_ng)
    _search(fake_ng, "SIM", SIM)
    outcome = run("search_objects", {"query": "SIM", "name_op": "prefix"},
                  sentence="get list of containers which starts with SIM")
    assert outcome.answer is None and outcome.refusal.code == "ambiguous_subject"
    detail = outcome.refusal.detail
    assert detail["why"] == "word_names_both" and detail["word"] == "containers"
    readings = {one["read_as"]: one for one in detail["readings"]}
    assert readings["class"]["objects_found"] == 2 and readings["class"]["send"] == {"class": "container"}
    assert readings["kind"]["objects_found"] == 0 and readings["kind"]["send"] == {"scope": {"kind": "container"}}
    said = outcome.refusal.message
    assert "the class Container (2 of the objects found)" in said and "none of the objects found" in said
    assert "which one is meant" in said and "draft both answers" in detail["next_step"]


def test_the_same_word_misspelled_is_refused_with_both_readings_too(fake_ng, run):
    _architecture(fake_ng)
    _search(fake_ng, "SIM", SIM)
    outcome = run("search_objects", {"query": "SIM", "name_op": "prefix"},
                  sentence="get list of contianers which starts with SIM")
    assert outcome.refusal.code == "ambiguous_subject"
    assert outcome.refusal.detail["word"] == "contianers" and "(read as 'containers')" in outcome.refusal.message
    assert {one["read_as"] for one in outcome.refusal.detail["readings"]} == {"class", "kind"}


def test_the_class_reading_sent_is_read_and_says_the_other_reading_beside_it(fake_ng, run):
    _architecture(fake_ng)
    _search(fake_ng, "SIM", SIM[:2], **{"class": "container"})
    outcome = run("search_objects", {"query": "SIM", "name_op": "prefix", "class": "container"},
                  sentence="get list of containers which starts with SIM")
    answer = outcome.answer
    assert answer is not None and answer.summary["count"] == 2
    assert [one["read_as"] for one in answer.summary["also_reads_as"]] == ["kind"]
    assert "this answer is about the class only" in answer.summary[SET_NOTE]
    # the older NG's silence about the operation is still said, in the same note
    assert "did not confirm" in answer.summary[SET_NOTE]


def test_the_kind_reading_sent_is_read_and_says_the_other_reading_beside_it(fake_ng, run):
    _architecture(fake_ng)
    _search(fake_ng, "SIM", [], subsystem="container")
    outcome = run("search_objects", {"query": "SIM", "name_op": "prefix", "scope": {"kind": "container"}},
                  sentence="get list of containers which starts with SIM")
    answer = outcome.answer
    assert answer.summary["count"] == 0 and answer.empty is not None
    assert "in the asked scope" in answer.empty.statement
    assert [one["read_as"] for one in answer.summary["also_reads_as"]] == ["class"]
    assert "this answer is about the kind only" in answer.summary[SET_NOTE]


def test_beside_a_word_naming_the_listed_kind_a_word_of_two_readings_is_its_class(fake_ng, run):
    # "storage" is the class Storage and the kind storage (of Proxmox); "volumes" says the kind already
    _architecture(fake_ng)
    _search(fake_ng, "vmfs", VMFS)
    outcome = run("search_objects", {"query": "vmfs", "name_op": "prefix"},
                  sentence="list storage volumes which start with vmfs")
    answer = outcome.answer
    assert outcome.refusal is None and answer.summary["count"] == 1
    assert answer.summary["by_kind"] == {"volume": 1} and answer.summary["by_platform"] == {"oceanstor": 1}


def test_a_kind_word_narrows_the_set_to_that_kind(fake_ng, run):
    _architecture(fake_ng)
    _search(fake_ng, "vmfs", VMFS)
    outcome = run("search_objects", {"query": "vmfs", "name_op": "prefix"},
                  sentence="get list of datastores which starts with vmfs")
    answer = outcome.answer
    assert outcome.refusal is None and answer.summary["count"] == 2
    assert answer.summary["by_kind"] == {"datastore": 2}
    [word] = answer.summary["read_as"]
    assert word["word"] == "datastores" and [one["kind"] for one in word["readings"]] == ["datastore"]
    assert answer.extras["candidates"] == []  # a set, never a question which one


def test_a_platform_word_narrows_the_set_to_that_platform(fake_ng, run):
    _architecture(fake_ng)
    _search(fake_ng, "SIM", SIM)
    answer = run("search_objects", {"query": "SIM", "name_op": "prefix"},
                 sentence="list the vmware objects starting with SIM").answer
    assert answer.summary["count"] == 1 and answer.summary["by_platform"] == {"vmware": 1}


def test_counterexample_a_sentence_naming_nothing_lists_every_object_found_and_reads_no_definitions(fake_ng, run):
    _search(fake_ng, "SIM", SIM)
    answer = run("search_objects", {"query": "SIM", "name_op": "prefix"},
                 sentence="find objects whose name starts with SIM").answer
    assert answer.summary["count"] == 4 and "read_as" not in answer.summary
    assert _asked(fake_ng) == SEARCH_THEN_LABELS


def test_counterexample_a_word_naming_nothing_found_narrows_nothing(fake_ng, run):
    # "pods" names a kind of the installation, but none of the objects found is one
    _architecture(fake_ng)
    _search(fake_ng, "SIM", SIM)
    answer = run("search_objects", {"query": "SIM", "name_op": "prefix"},
                 sentence="list the vmware objects and pods starting with SIM").answer
    assert answer.summary["count"] == 1 and answer.summary["by_platform"] == {"vmware": 1}


def test_counterexample_without_a_sentence_the_set_is_read_as_sent(fake_ng, run):
    _search(fake_ng, "SIM", SIM)
    answer = run("search_objects", {"query": "SIM", "name_op": "prefix"}, sentence=None).answer
    assert answer.summary["count"] == 4 and _asked(fake_ng) == SEARCH_THEN_LABELS


def test_a_name_search_with_class_but_no_set_operation_is_refused(fake_ng, run):
    outcome = run("search_objects", {"query": "SIM", "class": "container"}, sentence="what is SIM?")
    assert outcome.refusal.code == "malformed_request" and not fake_ng.requests


def _addresses(ng, rows: list[dict[str, Any]]) -> None:
    ng.add("GET", "architecture/search", params={"ip_op": "prefix", "limit": identity.SEARCH_READ, "ip": "10.22"},
           response={"metadata": {"start": 0, "end": 199, "page": 0, "total": len(rows)}, "items": list(rows)})


ADDRESSED = [_row("h-1", "esx01", "vmware", "host", matched_ips=["10.22.0.5"]),
             _row("v-2", "web01", "vmware", "vm", matched_ips=["10.22.0.9"])]


def test_an_address_set_is_narrowed_by_the_same_words(fake_ng, run):
    _architecture(fake_ng)
    _addresses(fake_ng, ADDRESSED)
    answer = run("find_by_address", {"value": "10.22", "operator": "prefix"},
                 sentence="list the hosts with an IP starting with 10.22").answer
    assert answer.summary["count"] == 1 and answer.summary["by_kind"] == {"host": 1}


def test_counterexample_an_address_set_whose_sentence_names_nothing_lists_everything(fake_ng, run):
    _addresses(fake_ng, ADDRESSED)
    answer = run("find_by_address", {"value": "10.22", "operator": "prefix"},
                 sentence="find IP starts with 10.22").answer
    assert answer.summary["count"] == 2 and _asked(fake_ng) == SEARCH_THEN_LABELS


def test_one_address_is_not_narrowed_by_a_scope(fake_ng, run):
    outcome = run("find_by_address", {"value": "10.22.0.5", "operator": "eq", "scope": {"kind": "host"}},
                  sentence="which host has 10.22.0.5?")
    assert outcome.refusal.code == "malformed_request" and not fake_ng.requests


def test_the_devices_of_a_class_say_the_word_also_names_a_kind(fake_ng, run):
    _architecture(fake_ng)
    fake_ng.add("POST", "architecture/items",
                body={"subject": {"devices": True, "class": "container"}, "page": 1, "limit": 1000},
                response={"count": 2, "items": SIM[:2]})
    answer = run("devices", {"class": "container"}, sentence="list containers").answer
    assert answer.summary["count"] == 2
    assert [one["read_as"] for one in answer.summary["also_reads_as"]] == ["kind"]
    assert "this answer is about the class only" in answer.summary[SET_NOTE]


def test_counterexample_the_devices_of_a_class_named_once_say_nothing_beside(fake_ng, run):
    _architecture(fake_ng)
    fake_ng.add("POST", "architecture/items",
                body={"subject": {"devices": True, "class": "storage"}, "page": 1, "limit": 1000},
                response={"count": 1, "items": [SIM[3]]})
    answer = run("devices", {"class": "storage"}, sentence="list the devices of class storage").answer
    assert "also_reads_as" not in answer.summary and SET_NOTE not in answer.summary


@pytest.mark.parametrize("said, own", [("contianers", "containers"), ("contaners", "containers"),
                                       ("containners", "containers"), ("datsatores", "datastores")])
def test_one_slip_of_the_hand_is_read(said, own):
    assert one_slip(said, own)


@pytest.mark.parametrize("said, own", [("serves", "server"), ("has", "ha"), ("luster", "cluster"),
                                       ("witches", "switches"), ("containers", "containers")])
def test_counterexample_another_word_is_not_a_slip(said, own):
    assert not one_slip(said, own)


def test_a_slip_close_to_two_words_is_read_as_neither():
    assert mended("contianers", {"containers", "container"}) == "containers"
    # 'abcedf' is 'abcdef' with two letters swapped and 'abcedfg' with its last letter left out
    assert mended("abcedf", {"abcdef", "abcedfg"}) is None
    # a word of the vocabulary as written is not mended into another one
    assert mended("volumes", {"volumes", "volume"}) is None
