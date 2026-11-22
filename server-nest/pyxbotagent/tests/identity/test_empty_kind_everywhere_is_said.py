"""A listing narrowed by a container or conditions that kept nothing, over a kind that holds no object anywhere, says
so: the answer is that XorMon records none of them in this installation, never "none under <the container>" alone. A
kind with objects elsewhere keeps the plain absence, and a listing nothing narrowed is not counted twice."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog

ITEMS = "architecture/items"
CLASSES = [{"class": "network", "label": "Network", "active": True}]
PLATFORMS = {"network": [{"hw_type": "fortigate", "label": "FortiGate"},
                         {"hw_type": "fortiswitch", "label": "FortiSwitch"}]}
KINDS = {
    "fortigate": [{"subsystem": "device", "label": "Device"}, {"subsystem": "physical", "label": "Interface"},
                  {"subsystem": "managedswitchport", "label": "Port"}],
    "fortiswitch": [{"subsystem": "device", "label": "Device"}, {"subsystem": "physical", "label": "Ports"}],
}


def _network(fake_ng) -> None:
    fake_ng.add("GET", "architecture/classes", response=CLASSES)
    fake_ng.add("GET", "architecture/class/network/hw_types", response=PLATFORMS["network"])
    for platform, rows in KINDS.items():
        fake_ng.add("GET", f"architecture/class/network/hw_type/{platform}/subsystems", response=rows)


def _held(store, ctx, *, item_id: str, class_: str, platform: str, kind: str, name: str) -> str:
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_=class_, platform=platform, kind=kind,
                    name=name, verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase=name, from_ref=None,
                                                      matched_words=None))
    store.put_object_ref(ctx, ref)
    return ref.ref


def _empty(fake_ng, body: dict[str, Any]) -> None:
    fake_ng.add("POST", ITEMS, body={**body, "page": 1, "limit": 1000},
                response={"count": 0, "page": 1, "limit": 1000, "items": []})


def _whole_kind(fake_ng, subject: dict[str, Any], count: int) -> None:
    fake_ng.add("POST", ITEMS, body={"subject": subject, "count": True}, response={"count": count, "items": []})


def _compose(ctx, store, clock, draft: dict[str, Any]) -> dict[str, Any]:
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={one.ref for one in store.list_results(ctx)})
    message = build_message(compose_answer([draft], env), thread_id=ctx.thread_id, turn_seq=1, created_at=clock(),
                            trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message")
    [claim] = message["claims"]
    assert claim["verification"]["passed"], claim
    return claim


def _posts(fake_ng) -> list[Any]:
    return [body for method, path, body in fake_ng.requests if method == "POST" and path == ITEMS]


@pytest.mark.parametrize("drafted", ["absence", "count"])
def test_a_kind_empty_everywhere_is_said_as_that_under_a_container(run, fake_ng, store, ctx, clock, drafted):
    _network(fake_ng)
    box = _held(store, ctx, item_id="fgt-1", class_="network", platform="fortigate", kind="device", name="FGT-1")
    _empty(fake_ng, {"subject": {"subsystem": "managedswitchport", "container": {"item_id": "fgt-1"},
                                 "hw_type": "fortigate"}})
    _whole_kind(fake_ng, {"subsystem": "managedswitchport", "hw_type": "fortigate", "class": "network"}, 0)
    answer = run("list_objects", {"scope": {"platform": "fortigate", "kind": "managedswitchport",
                                            "container_ref": box}}, sentence="list the switch ports of FGT-1").answer
    assert answer.summary["kind_empty_everywhere"] == {"platform": "fortigate", "platform_label": "FortiGate",
                                                       "kind": "managedswitchport",
                                                       "label": "Port"}
    [note] = [one for one in answer.notes if "anywhere in this installation" in one]
    assert "Ports (physical) on FortiSwitch" in note
    claim = _compose(ctx, store, clock, {"kind": drafted, "result_refs": [answer.refs_out.result_ref]})
    assert claim["text"] == "XorMon records no FortiGate Port objects anywhere in this installation."
    assert "FGT-1" not in claim["text"]


def test_a_kind_empty_everywhere_under_conditions_is_no_none_passed(run, estate, store, ctx, clock):
    estate.architecture()
    box = _held(store, ctx, item_id="dc-1", class_="virtualization", platform="vmware", kind="cluster",
                name="Production")
    under = {"subsystem": "host", "container": {"item_id": "dc-1"}, "hw_type": "vmware"}
    conditions = [{"key": "power_state", "op": "eq", "value": "on"}]
    _empty(estate.ng, {"subject": under, "conditions": conditions})
    _empty(estate.ng, {"subject": under})
    _whole_kind(estate.ng, {"subsystem": "host", "hw_type": "vmware", "class": "virtualization"}, 0)
    answer = run("list_objects", {"scope": {"platform": "vmware", "kind": "host", "container_ref": box},
                                  "conditions": conditions}, sentence="hosts under Production that are on").answer
    assert answer.summary["kind_empty_everywhere"]["kind"] == "host"
    claim = _compose(ctx, store, clock, {"kind": "none_passed", "result_refs": [answer.refs_out.result_ref]})
    assert claim["kind"] == "absence"
    assert claim["text"].startswith("XorMon records no VMware Hosts objects anywhere in this installation, so nothing "
                                    "could match")


def test_counterexample_a_kind_with_objects_elsewhere_keeps_the_plain_absence(run, fake_ng, store, ctx, clock):
    _network(fake_ng)
    box = _held(store, ctx, item_id="fgt-1", class_="network", platform="fortigate", kind="device", name="FGT-1")
    _empty(fake_ng, {"subject": {"subsystem": "physical", "container": {"item_id": "fgt-1"}, "hw_type": "fortigate"}})
    _whole_kind(fake_ng, {"subsystem": "physical", "hw_type": "fortigate", "class": "network"}, 15)
    answer = run("list_objects", {"scope": {"platform": "fortigate", "kind": "physical", "container_ref": box}},
                 sentence="list the interfaces of FGT-1").answer
    assert "kind_empty_everywhere" not in answer.summary
    assert not any("anywhere in this installation" in one for one in answer.notes)
    claim = _compose(ctx, store, clock, {"kind": "absence", "result_refs": [answer.refs_out.result_ref]})
    assert "FGT-1" in claim["text"] and "anywhere" not in claim["text"]


def test_counterexample_a_listing_nothing_narrowed_is_not_counted_again(run, fake_ng):
    _network(fake_ng)
    _empty(fake_ng, {"subject": {"subsystem": "managedswitchport", "hw_type": "fortigate"}})
    answer = run("list_objects", {"scope": {"platform": "fortigate", "kind": "managedswitchport"}},
                 sentence="list the switch ports of FortiGate").answer
    assert answer.extras["count"] == 0 and "kind_empty_everywhere" not in answer.summary
    assert len(_posts(fake_ng)) == 1
