"""F23 (factory navigation round, 11 Oct): "which VMs run on the ESXi host Vmh_Vie_481?" found the one ESXi host
and kept it only as a candidate to ask about: 'host' right before the name was read alone, as the host kind of a
storage platform. Words that each name a kind or a platform ('ESXi host', 'VMware host') leave which kind they say
to the model: they narrow no match and say of none that no object of that kind wears the name."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools import identity
from pyxbotagent.tools.registry import call_tool

from .test_kind_before_name import _search

CATALOG = StaticCatalog()
#: VMware keeps its hosts as the kind esxi; the word 'host' names only the storage platform's host kind here
CLASSES = [{"class": "virtualization", "label": "Virtualization", "active": True},
           {"class": "storage", "label": "Storage", "active": True}]
PLATFORMS = {"virtualization": [{"hw_type": "vmware", "label": "VMware"}],
             "storage": [{"hw_type": "compellent", "label": "Compellent"}]}
KINDS = {"vmware": [{"subsystem": "vm", "label": "VM"}, {"subsystem": "esxi", "label": "ESXi"}],
         "compellent": [{"subsystem": "host", "label": "Host"}, {"subsystem": "volume", "label": "Volume"}]}
CLASS_OF = {"vmware": "virtualization", "compellent": "storage"}


def _row(item_id: str, platform: str, kind: str) -> dict[str, Any]:
    return {"item_id": item_id, "label": "Vmh_Vie_481", "hw_type": platform, "class": CLASS_OF[platform],
            "subsystem": kind}


@pytest.fixture
def meta(fake_ng, ctx, clock):
    fake_ng.add("GET", "architecture/classes", response=CLASSES)
    for class_, rows in PLATFORMS.items():
        fake_ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
    for platform, rows in KINDS.items():
        fake_ng.add("GET", f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystems", response=rows)
    held = identity.ng_metadata(tool_ctx(call=ctx, catalog=CATALOG, clock=clock), fake_ng)
    held.all_kinds()
    return held


def _found(ctx, store, fake_ng, clock, sentence: str, *rows: dict[str, Any]):
    _search(fake_ng, "Vmh_Vie_481", *rows)
    outcome = call_tool("search_objects", tool_ctx(call=ctx, sentence=sentence, catalog=CATALOG, clock=clock), store,
                        fake_ng, {"query": "Vmh_Vie_481"})
    assert outcome.ok, outcome.to_json()
    return outcome.answer


def test_the_esxi_host_named_is_the_esxi_never_a_candidate_of_another_kind(meta, ctx, store, fake_ng, clock):
    answer = _found(ctx, store, fake_ng, clock, "which VMs run on the ESXi host Vmh_Vie_481?",
                    _row("vc1_esxi_481", "vmware", "esxi"))
    assert [(one["kind"], one["status"]) for one in answer.extras["candidates"]] == [("esxi", "determined")]
    assert "kind_said" not in answer.summary


def test_a_lone_kind_word_of_another_class_still_keeps_the_object_to_ask_about(meta, ctx, store, fake_ng, clock):
    answer = _found(ctx, store, fake_ng, clock, "which VMs run on the host Vmh_Vie_481?",
                    _row("vc1_esxi_481", "vmware", "esxi"))
    assert [(one["kind"], one["status"]) for one in answer.extras["candidates"]] == [("esxi", "candidate")]
    assert answer.summary["kind_said"][0]["word"] == "host"


def test_both_kinds_said_keep_both_wearers_to_ask_between(meta, ctx, store, fake_ng, clock):
    answer = _found(ctx, store, fake_ng, clock, "which VMs run on the ESXi host Vmh_Vie_481?",
                    _row("vc1_esxi_481", "vmware", "esxi"), _row("cml_host_9", "compellent", "host"))
    assert sorted(one["kind"] for one in answer.extras["candidates"]) == ["esxi", "host"]


def test_a_platform_and_a_kind_word_say_no_host_is_missing_either(meta, ctx, store, fake_ng, clock):
    answer = _found(ctx, store, fake_ng, clock, "which VMs run on the VMware host Vmh_Vie_481?",
                    _row("vc1_esxi_481", "vmware", "esxi"))
    assert [(one["kind"], one["status"]) for one in answer.extras["candidates"]] == [("esxi", "determined")]


def test_a_vm_and_an_esxi_of_one_name_after_vm_host_are_both_asked_about(meta, ctx, store, fake_ng, clock):
    # review 11 Oct: reading the run as each of its kinds took the VM and left the ESXi out
    answer = _found(ctx, store, fake_ng, clock, "how loaded is the VM host Vmh_Vie_481?",
                    _row("vc1_vm_481", "vmware", "vm"), _row("vc1_esxi_481", "vmware", "esxi"))
    assert sorted(one["kind"] for one in answer.extras["candidates"]) == ["esxi", "vm"]
    assert "kind_said" not in answer.summary
