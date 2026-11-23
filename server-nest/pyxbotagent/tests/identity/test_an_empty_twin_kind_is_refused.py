"""A kind that holds no object while another kind of the same platform carries NG's same label and holds them (a row
NG's sync left behind) is refused with that kind, before anything is listed. A kind with objects, or a platform
whose labels are all its own, is read as asked."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS
from pyxbotagent.testing.ng_rows import root_parent

ITEMS = "architecture/items"
CLASSES = [{"class": "network", "label": "Network", "active": True},
           {"class": "storage", "label": "Storage", "active": True}]
PLATFORMS = {"network": [{"hw_type": "fortiswitch", "label": "FortiSwitch"},
                         {"hw_type": "fortigate", "label": "FortiGate"}],
             "storage": [{"hw_type": "netapp", "label": "NetApp"}]}
KINDS = {
    "fortiswitch": [{"subsystem": "device", "label": "Device"}, {"subsystem": "physical", "label": "Port"},
                    {"subsystem": "port", "label": "Port"}],
    "fortigate": [{"subsystem": "device", "label": "Device"}, {"subsystem": "physical", "label": "Interface"}],
    "netapp": [{"subsystem": "cluster", "label": "Cluster"}, {"subsystem": "aggregate", "label": "Aggregates"},
               {"subsystem": "aggr", "label": "Aggregate"}],
}
CLASS_OF = {row["hw_type"]: class_ for class_, rows in PLATFORMS.items() for row in rows}
#: (platform, the container's kind, the kind left behind, the kind with the objects, NG's label)
TWINS = [("fortiswitch", "device", "port", "physical", "Port"),
         ("netapp", "cluster", "aggr", "aggregate", "Aggregates")]


def _architecture(fake_ng) -> None:
    fake_ng.add("GET", "architecture/classes", response=CLASSES)
    for class_, rows in PLATFORMS.items():
        fake_ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
    for platform, rows in KINDS.items():
        fake_ng.add("GET", f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystems", response=rows)


def _count(fake_ng, platform: str, kind: str, count: int) -> None:
    fake_ng.add("POST", ITEMS, body={"subject": {"subsystem": kind, "hw_type": platform, "class": CLASS_OF[platform]},
                                     "count": True}, response={"count": count, "items": []})


def _container(store, ctx, platform: str, kind: str) -> str:
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="box-1", class_=CLASS_OF[platform], platform=platform,
                    kind=kind, name="Box1", verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase="Box1", from_ref=None,
                                                      matched_words=None))
    store.put_object_ref(ctx, ref)
    return ref.ref


def _listing(fake_ng, platform: str, kind: str, rows: list[dict[str, Any]]) -> None:
    fake_ng.add("POST", ITEMS, body={"subject": {"subsystem": kind, "container": {"item_id": "box-1"},
                                                 "hw_type": platform}, "page": 1, "limit": 1000},
                response={"count": len(rows), "page": 1, "limit": 1000, "items": rows})


def _row(n: int, platform: str, kind: str) -> dict[str, Any]:
    return {"item_id": f"id-{n}", "label": f"p{n}", "hw_type": platform, "subsystem": kind,
            "class": CLASS_OF[platform], **root_parent("Box1", "box-1")}


def _posts(fake_ng) -> list[Any]:
    return [body for method, path, body in fake_ng.requests if method == "POST" and path == ITEMS]


@pytest.mark.parametrize("platform, box, empty, full, label", TWINS)
def test_a_kind_left_empty_beside_its_twin_is_refused_with_the_twin(run, fake_ng, store, ctx, platform, box, empty,
                                                                     full, label):
    _architecture(fake_ng)
    _count(fake_ng, platform, empty, 0)
    _count(fake_ng, platform, full, 56)
    scope = {"platform": platform, "kind": empty, "container_ref": _container(store, ctx, platform, box)}
    outcome = run("list_objects", {"scope": scope}, sentence="list the ports of Box1")
    assert outcome.refusal_code == "unknown_scope_value", outcome.to_json()
    assert outcome.refusal.detail["kinds_like"] == [{"platform": platform, "kind": full, "label": label,
                                                     "objects": 56}]
    assert "under another kind of the same name; this one holds none" in outcome.refusal.message
    assert outcome.refusal.detail["next_step"] == f"Send scope.kind {full}."
    # the two counts, and no listing
    assert [body["subject"]["subsystem"] for body in _posts(fake_ng)] == [empty, full]
    assert all(body.get("count") is True for body in _posts(fake_ng))


def test_counterexample_a_kind_with_objects_is_listed_as_asked(run, fake_ng, store, ctx):
    _architecture(fake_ng)
    _count(fake_ng, "fortiswitch", "port", 3)
    _listing(fake_ng, "fortiswitch", "port", [_row(n, "fortiswitch", "port") for n in range(3)])
    scope = {"platform": "fortiswitch", "kind": "port", "container_ref": _container(store, ctx, "fortiswitch",
                                                                                    "device")}
    answer = run("list_objects", {"scope": scope}, sentence="list the ports of Box1").answer
    assert answer.extras["count"] == 3
    assert len(_posts(fake_ng)) == 2  # one count, then the listing


def test_counterexample_the_kind_with_the_objects_is_counted_once_then_listed(run, fake_ng, store, ctx):
    _architecture(fake_ng)
    _count(fake_ng, "fortiswitch", "physical", 56)
    _listing(fake_ng, "fortiswitch", "physical", [_row(n, "fortiswitch", "physical") for n in range(4)])
    scope = {"platform": "fortiswitch", "kind": "physical",
             "container_ref": _container(store, ctx, "fortiswitch", "device")}
    answer = run("list_objects", {"scope": scope}, sentence="list the ports of Box1").answer
    assert answer.extras["count"] == 4
    assert [body.get("count") for body in _posts(fake_ng)] == [True, None]


def test_counterexample_a_platform_whose_labels_are_its_own_is_never_counted_first(run, fake_ng, store, ctx):
    _architecture(fake_ng)
    _listing(fake_ng, "fortigate", "physical", [_row(n, "fortigate", "physical") for n in range(2)])
    scope = {"platform": "fortigate", "kind": "physical", "container_ref": _container(store, ctx, "fortigate",
                                                                                      "device")}
    answer = run("list_objects", {"scope": scope}, sentence="list the interfaces of Box1").answer
    assert answer.extras["count"] == 2
    assert [path for method, path, _body in fake_ng.requests if method == "POST"] == [ITEMS]
    assert "count" not in _posts(fake_ng)[0]
