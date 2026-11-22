"""A kind sent alone (no class, no platform) is read over every class NG keeps it under, never refused or narrowed
silently: the answer says once which classes the set holds. scope_classes is the one reader of this."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.core import schemas
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools import identity
from pyxbotagent.tools import state  # noqa: F401  (registers the state tools read over a scope below)
from pyxbotagent.tools.identity import NgMetadata
from pyxbotagent.tools.registry import call_tool

ITEMS = "architecture/items"

CLASSES = [{"class": "virtualization", "label": "Virtualization", "active": True},
           {"class": "storage", "label": "Storage", "active": True}]
PLATFORMS = {"virtualization": [{"hw_type": "nutanix", "label": "Nutanix"}, {"hw_type": "vmware", "label": "VMware"}],
             "storage": [{"hw_type": "ds8k", "label": "IBM DS8k"}]}
KINDS = {"nutanix": [{"subsystem": "host", "label": "Host"}, {"subsystem": "vm", "label": "VM"}],
         "vmware": [{"subsystem": "esxi", "label": "ESXi"}, {"subsystem": "vm", "label": "VM"}],
         "ds8k": [{"subsystem": "host", "label": "Host"}, {"subsystem": "volume", "label": "Volume"}]}
CLASS_OF = {row["hw_type"]: class_ for class_, rows in PLATFORMS.items() for row in rows}


def _architecture(ng) -> None:
    ng.add("GET", "architecture/classes", response=CLASSES)
    for class_, rows in PLATFORMS.items():
        ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
    for platform, rows in KINDS.items():
        ng.add("GET", f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystems", response=rows)
    for class_ in PLATFORMS:
        # no devices: the note naming platforms not read stays out of these scope tests
        _listing(ng, {"devices": True, "class": class_})


def _item(item_id: str, name: str, platform: str, kind: str) -> dict[str, Any]:
    return {"item_id": item_id, "label": name, "hw_type": platform, "class": CLASS_OF[platform], "subsystem": kind}


def _listing(ng, subject: dict[str, Any], *items: dict[str, Any]) -> None:
    ng.add("POST", ITEMS, body={"subject": subject, "page": 1, "limit": 1000},
           response={"count": len(items), "page": 1, "limit": 1000, "items": list(items)})


@pytest.fixture
def call(ctx, store, fake_ng, clock):
    _architecture(fake_ng)

    def run(name: str, args: dict[str, Any], sentence: str = "list the hosts"):
        outcome = call_tool(name, tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(), clock=clock), store,
                            fake_ng, args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        return outcome

    return run


def _posted(ng) -> list[Any]:
    return [payload for method, _path, payload in ng.requests
            if method == "POST" and not (payload.get("subject") or {}).get("devices")]


#: What a read over "host" sent alone says (built by several_classes_said).
HOSTS_OF_TWO_CLASSES = (
    "NG keeps the kind host under 2 classes, and the scope named no class and no platform, so the set holds the host "
    "objects of every one of them: Storage (IBM DS8k) and Virtualization (Nutanix). Say which classes the answer "
    "holds; a class sent beside the kind reads one of them alone (class storage or class virtualization).")


def _classes_said(outcome) -> list[str]:
    return [note for note in outcome.answer.notes if "under 2 classes" in note or "under 3 classes" in note]


def test_a_kind_ng_keeps_under_two_classes_is_listed_whole_and_says_the_classes_it_holds(call, fake_ng):
    _listing(fake_ng, {"subsystem": "host"}, _item("h-1", "esx-lun-map-01", "ds8k", "host"),
             _item("h-2", "ahv-01", "nutanix", "host"))
    outcome = call("list_objects", {"scope": {"kind": "host"}})
    assert outcome.ok, outcome.to_json()
    # no class is chosen for the person: one listing of the kind
    assert _posted(fake_ng) == [{"subject": {"subsystem": "host"}, "page": 1, "limit": 1000}]
    assert outcome.answer.extras["count"] == 2
    assert _classes_said(outcome) == [HOSTS_OF_TWO_CLASSES]
    assert "list_objects" not in HOSTS_OF_TWO_CLASSES


def test_every_read_over_a_scope_says_it_the_same_way(call, fake_ng):
    # a state tool (alert_events), not list_objects, reads its scope through the same check
    window = {"from": "2026-09-23T22:00:00.000Z", "to": "2026-09-24T08:00:00.000Z"}
    fake_ng.add("GET", "alerting/events", params={**window, "subsystem": "host", "count": "true"},
                response={**window, "count": 3})
    outcome = call("alert_events", {"period": {"kind": "calendar", "calendar": "today"}, "count_only": True,
                                    "subject": {"scope": {"kind": "host"}}},
                   sentence="how many alerts did the hosts have today")
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.extras["count"] == 3
    assert _classes_said(outcome) == [HOSTS_OF_TWO_CLASSES]


def test_a_kind_of_three_classes_is_not_refused_either(ctx, store, fake_ng, clock):
    # vm is shared by a hypervisor, a cloud and a container platform here, not just two
    classes = [{"class": "virtualization", "label": "Virtualization", "active": True},
               {"class": "cloud", "label": "Cloud", "active": True},
               {"class": "container", "label": "Container", "active": True}]
    platforms = {"virtualization": [{"hw_type": "vmware", "label": "VMware"}],
                 "cloud": [{"hw_type": "azure", "label": "Microsoft Azure"}],
                 "container": [{"hw_type": "openshift", "label": "Red Hat OpenShift"}]}
    fake_ng.add("GET", "architecture/classes", response=classes)
    for class_, rows in platforms.items():
        fake_ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
        for row in rows:
            fake_ng.add("GET", f"architecture/class/{class_}/hw_type/{row['hw_type']}/subsystems",
                        response=[{"subsystem": "vm", "label": "VM"}])
    fake_ng.add("POST", ITEMS, body={"subject": {"subsystem": "vm"}, "page": 1, "limit": 1000},
                response={"count": 2, "page": 1, "limit": 1000, "items": [
                    {"item_id": "v-1", "label": "app01", "hw_type": "vmware", "class": "virtualization",
                     "subsystem": "vm"},
                    {"item_id": "v-2", "label": "web01", "hw_type": "azure", "class": "cloud", "subsystem": "vm"}]})
    outcome = call_tool("list_objects", tool_ctx(call=ctx, sentence="list the VMs", catalog=StaticCatalog(),
                                                 clock=clock), store, fake_ng, {"scope": {"kind": "vm"}})
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.extras["count"] == 2
    assert _classes_said(outcome) == [
        "NG keeps the kind vm under 3 classes, and the scope named no class and no platform, so the set holds the vm "
        "objects of every one of them: Cloud (Microsoft Azure), Container (Red Hat OpenShift) and Virtualization "
        "(VMware). Say which classes the answer holds; a class sent beside the kind reads one of them alone (class "
        "cloud, class container or class virtualization)."]


def test_the_platforms_of_a_class_are_named_up_to_a_few_and_counted_beyond(ctx, clock, fake_ng):
    _architecture(fake_ng)
    meta = NgMetadata(NgMetadataCache(clock=clock).view(ctx, fake_ng))
    many = {"storage": [f"array{number}" for number in range(9)], "virtualization": ["nutanix"]}
    said = identity.several_classes_said(meta, "host", many)
    assert "Storage (array0, array1, array2, array3, array4, array5 and 3 more)" in said
    assert identity.several_classes_said(meta, "host", {"storage": ["ds8k"]}) is None
    assert identity.several_classes_said(meta, "host", {}) is None


def test_scope_classes_is_the_one_reader_of_the_classes_of_a_scope(ctx, clock, fake_ng):
    _architecture(fake_ng)
    meta = NgMetadata(NgMetadataCache(clock=clock).view(ctx, fake_ng))
    scope_classes = identity.scope_classes
    # a kind sent alone lies under every class that records it
    assert scope_classes(meta, "host") == {"storage": ["ds8k"], "virtualization": ["nutanix"]}
    # a class beside the kind, or named platforms, decide the set; a platform says its own class
    assert scope_classes(meta, "host", (), "storage") == {"storage": ["ds8k"]}
    assert scope_classes(meta, "host", ["nutanix", "ds8k"]) == {"virtualization": ["nutanix"], "storage": ["ds8k"]}
    assert scope_classes(meta, "host", ["nutanix"], "storage") == {"virtualization": ["nutanix"]}
    # a kind of one class on several platforms is one class
    assert scope_classes(meta, "vm") == {"virtualization": ["nutanix", "vmware"]}
    assert scope_classes(meta, "tape") == {}


def test_a_class_word_beside_platforms_of_another_class_is_still_read_as_theirs(call, fake_ng):
    _listing(fake_ng, {"subsystem": "host", "class": "virtualization", "hw_type": "nutanix"},
             _item("h-2", "ahv-01", "nutanix", "host"))
    outcome = call("list_objects", {"scope": {"class": "storage", "platform": "nutanix", "kind": "host"}})
    assert outcome.ok, outcome.to_json()
    assert any("is not theirs" in note for note in outcome.answer.notes)


def test_counterexample_a_class_beside_the_kind_decides_the_set(call, fake_ng):
    _listing(fake_ng, {"subsystem": "host", "class": "storage"}, _item("h-1", "esx-lun-map-01", "ds8k", "host"))
    outcome = call("list_objects", {"scope": {"class": "storage", "kind": "host"}}, sentence="list storage hosts")
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.extras["count"] == 1
    assert _classes_said(outcome) == []
    assert [one.platform for one in outcome.answer.coverage.platforms] == ["ds8k"]


def test_counterexample_a_platform_beside_the_kind_decides_the_set(call, fake_ng):
    _listing(fake_ng, {"subsystem": "host", "hw_type": "nutanix"}, _item("h-2", "ahv-01", "nutanix", "host"))
    outcome = call("list_objects", {"scope": {"platform": "nutanix", "kind": "host"}})
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.extras["count"] == 1
    assert _classes_said(outcome) == []


def test_counterexample_a_kind_of_one_class_on_many_platforms_is_one_set(call, fake_ng):
    _listing(fake_ng, {"subsystem": "vm"}, _item("v-1", "app01", "vmware", "vm"),
             _item("v-2", "app02", "nutanix", "vm"))
    outcome = call("list_objects", {"scope": {"kind": "vm"}}, sentence="list the VMs")
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.extras["count"] == 2
    assert _classes_said(outcome) == []
    assert [one.platform for one in outcome.answer.coverage.platforms] == ["nutanix", "vmware"]


def test_counterexample_a_state_read_with_a_class_beside_the_kind_is_read(call, fake_ng):
    window = {"from": "2026-09-23T22:00:00.000Z", "to": "2026-09-24T08:00:00.000Z"}
    fake_ng.add("GET", "alerting/events", params={**window, "subsystem": "host", "class": "storage", "count": "true"},
                response={**window, "count": 0})
    outcome = call("alert_events", {"period": {"kind": "calendar", "calendar": "today"}, "count_only": True,
                                    "subject": {"scope": {"class": "storage", "kind": "host"}}},
                   sentence="how many alerts did the storage hosts have today")
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.extras["count"] == 0
    assert _classes_said(outcome) == []


def test_counterexample_a_search_by_a_whole_name_without_a_scope_is_not_touched(call, fake_ng):
    fake_ng.add("GET", "architecture/search", params={"search": "ahv-01", "limit": identity.SEARCH_READ},
                response={"metadata": {"start": 0, "end": 199, "max": 0, "page": 0},
                          "items": [_item("h-2", "ahv-01", "nutanix", "host")]})
    outcome = call("search_objects", {"query": "ahv-01"}, sentence="find ahv-01")
    assert outcome.ok and outcome.answer.summary["candidates_found"] == 1
