"""A ref in asked.about is admitted when it is what the aggregate reads: its set, or the object its scope is under."""

from __future__ import annotations

from copy import deepcopy
import json

import pytest

from tools.offline_pilot import World, item
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.catalog import load_catalog
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS
from tests.xbot_aggregate.test_aggregate import DEFINITIONS, AggregateWorld, args, chat

VMS = {"platform": "vmware", "kind": "vm"}


class HostWorld(AggregateWorld):
    """Two ESXi hosts: two VMs run under host-1, one under host-2."""

    def __init__(self):
        World.__init__(self)
        self.definitions = deepcopy(DEFINITIONS)
        self.items = [item(name, "vmware", "esxi") for name in ("host-1", "host-2")] + [
            item(name, "vmware", "vm", parent=host, attrs={"power_state": "poweredOn", "hw_numCpuCores": 4})
            for name, host in (("vm-a", "host-1"), ("vm-b", "host-1"), ("vm-c", "host-2"))]
        self.metadata()
        self.add("GET", "exporter/v1/props/vmware/vm", response=self.definitions)

    def _generated(self, method, path, payload):
        subject = payload.get("subject") if isinstance(payload, dict) else None
        if method == "POST" and path == "architecture/items" and isinstance(subject, dict) and "container" in subject:
            under = subject["container"].get("item_id")
            every, self.items = self.items, [row for row in self.items if row.get("parent") == under]
            try:
                inside = {key: value for key, value in subject.items() if key != "container"}
                return super()._generated(method, path, {**payload, "subject": inside})
            finally:
                self.items = every
        return super()._generated(method, path, payload)


@pytest.fixture
def agent_catalog():
    return load_catalog(None)


@pytest.fixture
def named(store, ctx):
    """The hosts the person named this turn, as the refs a search gave them."""
    def hold(*names: str) -> list[str]:
        refs = []
        for name in names:
            ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=name, class_="virtualization",
                            platform="vmware", kind="esxi", name=name, verified_by="search",
                            verified_at=SAMPLE_NOW_MS, status="determined", candidates_found=1,
                            origin=Origin(turn_seq=1, how="named", phrase=name))
            store.put_object_ref(ctx, ref)
            refs.append(ref.ref)
        return refs
    return hold


def _count_under(host: str, about: list[str]) -> dict:
    return {"operation": "count", "scope": {**VMS, "container_ref": host}, "language": "en",
            "asked": [{"form": "count", "about": about}]}


def _said(message) -> str:
    return " ".join(step["summary"] for step in message["trace"])


def test_the_object_a_scope_is_read_under_is_what_the_count_is_about(runtime, named):
    [host] = named("host-1")
    message, model = chat(runtime, HostWorld(), "How many VMs are on host-1?", [
        tool_calls(("aggregate_objects", _count_under(host, [host]))), tool_calls(),
    ])
    assert "does not match the request declared" not in _said(message), _said(message)
    assert len(model.requests) == 1, _said(message)
    assert any(one.get("count") == 2 and one["verification"]["passed"] for one in message["claims"]), message


def test_a_state_count_under_a_named_host_meets_its_property_evidence_in_one_round(runtime, named):
    [host] = named("host-1")
    task = {**_count_under(host, [host]), "conditions": [{"key": "power_state", "op": "eq", "value": "poweredOn"}]}
    task["asked"][0].update(evidence="property", in_state="poweredOn")
    message, model = chat(runtime, HostWorld(), "How many VMs on host-1 are powered on?", [
        tool_calls(("aggregate_objects", task)), tool_calls(),
    ])
    assert len(model.requests) == 1 and "of the question not given" not in _said(message), _said(message)
    assert any(one.get("count") == 2 and one["verification"]["passed"] for one in message["claims"]), message


def test_a_held_object_the_count_does_not_read_is_refused_naming_the_one_it_reads(runtime, named):
    first, second = named("host-1", "host-2")
    world = HostWorld()
    message, model = chat(runtime, world, "How many VMs are on host-1 and host-2?", [
        tool_calls(("aggregate_objects", _count_under(first, [second]))), tool_calls(),
    ])
    [refused] = [step["summary"] for step in message["trace"]
                 if "does not match the request declared" in step["summary"]]
    assert f'about ["{second}"] is declared, and this call is about {first}' in refused, refused
    assert not any(method == "POST" for method, _path, _body in world.requests)


@pytest.mark.parametrize("unheld", ["s_999", "o_999"])
@pytest.mark.parametrize("subject", ["scope", "selection"])
def test_a_ref_the_turn_does_not_hold_is_refused_by_name_before_any_read(runtime, subject, unheld):
    world = AggregateWorld()
    task = args("count")
    task["asked"][0]["about"] = [unheld]
    listing = [tool_calls(("list_objects", {"scope": task.pop("scope")}))] if subject == "selection" else []
    if listing:
        task["selection_ref"] = "s_1"
    message, model = chat(runtime, world, "How many VMware ESXi hosts?",
                          listing + [tool_calls(("aggregate_objects", task)), tool_calls()])
    [refused] = [step for step in message["trace"] if step["tool"] == "aggregate_objects"]
    assert refused["refusal_code"] == "unknown_ref" and unheld in refused["summary"], refused
    told = json.loads([one for one in model.requests[-1]["messages"] if one.get("role") == "tool"][-1]["content"])
    assert told["error"]["detail"]["next_step"].startswith("Name in about only the o_/s_ refs held here"), told
    posts = [path for method, path, _body in world.requests if method == "POST"]
    assert posts == (["architecture/items"] if listing else []), posts


def test_the_set_a_whole_scope_listing_made_is_what_the_count_is_about(runtime):
    task = args("count")
    task["asked"][0]["about"] = ["s_1", "VMware ESXi servers"]
    message, model = chat(runtime, AggregateWorld(), "How many VMware ESXi hosts?", [
        tool_calls(("list_objects", {"scope": task["scope"]})), tool_calls(("aggregate_objects", task)), tool_calls(),
    ])
    assert "does not match the request declared" not in _said(message), _said(message)
    assert any(one.get("count") == 3 and one["verification"]["passed"] for one in message["claims"]), message
