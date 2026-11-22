"""A kind listed over a whole class or every platform says, in one note, the platforms it was read on and those of
their classes that record no such kind; a listing narrowed to platforms, or a class whose every platform records the
kind, says nothing of it."""

from __future__ import annotations

from typing import Any

from pyxbotagent.core import schemas
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools.registry import call_tool

ITEMS = "architecture/items"
PLATFORMS = {"vmware": ("VMware", ["vm", "datastore"]), "nutanix": ("Nutanix", ["vm"]),
             "kubernetes": ("Kubernetes", ["pod", "node"]), "xen": ("Xen", ["vm_template", "host"]),
             "hyperv": ("Hyper-V", ["host"])}
LABELS = {"vm": "VM", "datastore": "Datastore", "pod": "Pod", "node": "Node", "vm_template": "Template",
          "host": "Host"}
VMS = [("vm-1", "app01", "vmware"), ("vm-2", "app02", "nutanix")]
#: The platforms this installation has devices on: Hyper-V is only in NG's catalogue.
DEVICES = ("vmware", "nutanix", "kubernetes", "xen")
NOTE = "Read on Nutanix and VMware; Kubernetes has no VM kind in XorMon, so it was not read."


def world(ng, platforms: dict[str, tuple[str, list[str]]] = PLATFORMS) -> None:
    ng.add("GET", "architecture/classes", response=[{"class": "virtualization", "label": "Virtualization",
                                                     "active": True}])
    ng.add("GET", "architecture/class/virtualization/hw_types",
           response=[{"hw_type": key, "label": label} for key, (label, _kinds) in platforms.items()])
    for key, (_label, kinds) in platforms.items():
        ng.add("GET", f"architecture/class/virtualization/hw_type/{key}/subsystems",
               response=[{"subsystem": kind, "label": LABELS[kind]} for kind in kinds])
    rows = [{"item_id": item_id, "label": name, "hw_type": platform, "class": "virtualization", "subsystem": "vm"}
            for item_id, name, platform in VMS]
    devices = [{"item_id": f"dev-{key}", "label": f"{key}-01", "hw_type": key, "class": "virtualization",
                "subsystem": "device"} for key in DEVICES if key in platforms]
    ng.add("POST", ITEMS, body={"subject": {"devices": True, "class": "virtualization"}, "page": 1, "limit": 1000},
           response={"count": len(devices), "page": 1, "limit": 1000, "items": devices})
    for subject in ({"class": "virtualization", "subsystem": "vm"}, {"subsystem": "vm"},
                    {"class": "virtualization", "subsystem": "vm", "hw_type": "vmware"}):
        kept = [row for row in rows if row["hw_type"] == subject.get("hw_type", row["hw_type"])]
        ng.add("POST", ITEMS, body={"subject": subject, "page": 1, "limit": 1000},
               response={"count": len(kept), "page": 1, "limit": 1000, "items": kept})


def listed(ctx, store, ng, clock, scope: dict[str, Any], sentence: str | None = None):
    outcome = call_tool("list_objects", tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(), clock=clock),
                        store, ng, {"scope": scope})
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    assert outcome.ok, outcome.to_json()
    return outcome.answer


def test_a_class_wide_listing_names_the_platforms_read_and_the_one_without_the_kind(ctx, store, fake_ng, clock):
    world(fake_ng)
    answer = listed(ctx, store, fake_ng, clock, {"class": "virtualization", "kind": "vm"})
    assert NOTE in answer.notes
    assert NOTE in answer.summary["set_note"]
    assert len(answer.rows) == 2


def test_a_listing_over_every_platform_says_the_same(ctx, store, fake_ng, clock):
    world(fake_ng)
    answer = listed(ctx, store, fake_ng, clock, {"kind": "vm"})
    assert NOTE in answer.notes


def test_counterexample_a_listing_narrowed_to_a_platform_says_nothing_of_the_others(ctx, store, fake_ng, clock):
    world(fake_ng)
    answer = listed(ctx, store, fake_ng, clock, {"class": "virtualization", "platform": "vmware", "kind": "vm"})
    assert not any("Read on" in note for note in answer.notes)
    assert "Read on" not in str(answer.summary.get("set_note"))


def test_counterexample_a_class_whose_every_platform_records_the_kind_says_nothing(ctx, store, fake_ng, clock):
    world(fake_ng, {key: value for key, value in PLATFORMS.items() if key != "kubernetes"})
    answer = listed(ctx, store, fake_ng, clock, {"class": "virtualization", "kind": "vm"})
    assert not any("Read on" in note for note in answer.notes)


def test_a_platform_whose_kind_names_the_word_or_that_has_no_devices_is_never_said_to_have_none(
        ctx, store, fake_ng, clock):
    world(fake_ng)
    answer = listed(ctx, store, fake_ng, clock, {"class": "virtualization", "kind": "vm"})
    [note] = [one for one in answer.notes if one.startswith("Read on")]
    # Xen's vm_template may be what the person calls a VM; Hyper-V is in NG's catalogue only
    assert "Xen" not in note and "Hyper-V" not in note


def test_a_kind_its_platforms_label_differently_is_named_by_ngs_key(ctx, store, fake_ng, clock):
    # live 11 Oct: "Kubernetes, VMware Tanzu ... have no Azure Virtual Machine kind": one platform's label for all
    platforms = {"nutanix": ("Nutanix", ["vm"]), "vmware": ("VMware", ["vm", "datastore"]),
                 "kubernetes": ("Kubernetes", ["pod", "node"])}
    labels = {("nutanix", "vm"): "Nutanix Virtual Machine"}
    fake_ng.add("GET", "architecture/classes", response=[{"class": "virtualization", "label": "Virtualization",
                                                          "active": True}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_types",
                response=[{"hw_type": key, "label": label} for key, (label, _kinds) in platforms.items()])
    for key, (_label, kinds) in platforms.items():
        fake_ng.add("GET", f"architecture/class/virtualization/hw_type/{key}/subsystems",
                    response=[{"subsystem": kind, "label": labels.get((key, kind), LABELS[kind])} for kind in kinds])
    rows = [{"item_id": item_id, "label": name, "hw_type": platform, "class": "virtualization", "subsystem": "vm"}
            for item_id, name, platform in VMS]
    devices = [{"item_id": f"dev-{key}", "label": f"{key}-01", "hw_type": key, "class": "virtualization",
                "subsystem": "device"} for key in platforms]
    fake_ng.add("POST", ITEMS, body={"subject": {"devices": True, "class": "virtualization"}, "page": 1,
                                     "limit": 1000},
                response={"count": len(devices), "page": 1, "limit": 1000, "items": devices})
    fake_ng.add("POST", ITEMS, body={"subject": {"class": "virtualization", "subsystem": "vm"}, "page": 1,
                                     "limit": 1000},
                response={"count": len(rows), "page": 1, "limit": 1000, "items": rows})
    answer = listed(ctx, store, fake_ng, clock, {"class": "virtualization", "kind": "vm"})
    note = next(one for one in answer.notes if one.startswith("Read on"))
    assert note == "Read on Nutanix and VMware; Kubernetes has no vm kind in XorMon, so it was not read.", note
