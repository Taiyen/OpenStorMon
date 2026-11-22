"""A configuration sum over a scope whose kind several platforms record binds its quantity on the platforms of the
objects the scope lists: under a container of one platform it adds up that platform's property; over several
platforms it adds them up only when each keeps the quantity under the same key, and otherwise says each key."""

from __future__ import annotations

from copy import deepcopy

import pytest

from tools.offline_pilot import World, item
from pyxbotagent.catalog import load_catalog
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS
from tests.xbot_aggregate.test_aggregate import DEFINITIONS, call

GIB = 1024 ** 3
HYPERV = [{"property_name": "memory_assigned", "label": "Memory total", "type": "number", "unit": "bytes"}]


class TwoPlatforms(World):
    """A VMware cluster dr with two VMs under it; two Hyper-V VMs elsewhere."""

    def __init__(self, hyperv=HYPERV):
        super().__init__()
        self.definitions = {"vmware": deepcopy(DEFINITIONS), "hyperv": deepcopy(hyperv)}
        self.items = [item("dr", "vmware", "cluster")] + [
            item(name, "vmware", "vm", parent="dr", attrs={"memory_bytes": 8 * GIB}) for name in ("vm-a", "vm-b")] + [
            item(name, "hyperv", "vm", attrs={hyperv[0]["property_name"]: 4 * GIB}) for name in ("hv-1", "hv-2")]
        self.metadata()
        for platform, rows in self.definitions.items():
            self.add("GET", f"exporter/v1/props/{platform}/vm", response=rows)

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
        result = super()._generated(method, path, payload)
        if method == "POST" and path == "exporter/configuration" and result is not None:
            for row in result:
                definitions = {one["property_name"]: one for one in self.definitions[row["hw_type"]]}
                for key, cell in row["configuration"].items():
                    cell.update({name: definitions.get(key, {}).get(name) for name in ("type", "unit", "label")})
        return result


@pytest.fixture
def agent_catalog():
    return load_catalog(None)


def _cluster(store, ctx) -> str:
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="dr", class_="virtualization", platform="vmware",
                    kind="cluster", name="dr", verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase="dr"))
    store.put_object_ref(ctx, ref)
    return ref.ref


def _sum(scope):
    return {"scope": scope, "operation": "sum", "quantity": "memory total", "language": "en",
            "asked": [{"form": "total", "about": [], "quantity": "memory total"}]}


def test_a_sum_under_a_container_of_one_platform_adds_up_that_platforms_property(ctx, store, clock, catalog):
    world = TwoPlatforms()
    outcome = call(world, ctx, store, clock, catalog, _sum({"kind": "vm", "container_ref": _cluster(store, ctx)}))
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.summary["property"] == "memory_bytes"
    assert outcome.answer.summary["set"]["value"] == 16 * GIB


def test_counterexample_platforms_keeping_the_quantity_under_different_keys_are_never_added_as_one(
        ctx, store, clock, catalog):
    world = TwoPlatforms()
    outcome = call(world, ctx, store, clock, catalog, _sum({"kind": "vm", "class": "virtualization"}))
    assert outcome.refusal is not None and outcome.refusal.code == "unsupported"
    assert {one["property"] for one in outcome.refusal.detail["keys"]} == {"memory_bytes", "memory_assigned"}


def test_platforms_keeping_the_quantity_under_one_key_are_added_up_in_one_unit(ctx, store, clock, catalog):
    world = TwoPlatforms(hyperv=[dict(DEFINITIONS[2])])
    outcome = call(world, ctx, store, clock, catalog, _sum({"kind": "vm", "class": "virtualization"}))
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.summary["set"]["value"] == 24 * GIB


def _steps(*calls):
    from pyxbotagent.adapters.scripted import tool_calls
    from tests.xbot_aggregate.test_an_unbound_quantity_may_be_restated import compose_last_result

    asked = calls[0]["asked"]
    return [tool_calls(("aggregate_objects", one)) for one in calls] + [compose_last_result(asked), tool_calls()]


def test_counterexample_after_the_refusal_one_platform_added_is_still_a_changed_task(runtime):
    # "all VMs" refused for keeping the quantity under a key per platform: the same sum with one platform added reads
    # fewer VMs, so the lock refuses it as another task and no answer says one platform's total for all of them
    from tests.xbot_aggregate.test_aggregate import chat
    from tests.xbot_aggregate.test_an_unbound_quantity_may_be_restated import value_claims

    every = _sum({"kind": "vm", "class": "virtualization"})
    message, _model = chat(runtime, TwoPlatforms(), "How much memory do the VMs have in total?",
                           _steps(every, {**every, "scope": {**every["scope"], "platform": "vmware"}}))
    steps = [step.get("refusal_code") for step in message["trace"] if step.get("tool") == "aggregate_objects"]
    assert steps == ["unsupported", "malformed_request"], message["trace"]
    assert not any(claim["value"]["number"] == 16 * GIB for claim in value_claims(message)), message["claims"]


def test_a_sum_under_a_container_of_one_platform_passes_the_lock_in_one_call(runtime, store, ctx):
    # vmware-2690: the container decides the platform, so the declared sum runs as declared and is answered
    from tests.xbot_aggregate.test_aggregate import chat
    from tests.xbot_aggregate.test_an_unbound_quantity_may_be_restated import value_claims

    task = _sum({"kind": "vm", "container_ref": _cluster(store, ctx)})
    message, _model = chat(runtime, TwoPlatforms(), "How much memory do the VMs in dr have in total?", _steps(task))
    steps = [step.get("refusal_code") for step in message["trace"] if step.get("tool") == "aggregate_objects"]
    assert steps == [None], message["trace"]
    [claim] = value_claims(message)
    assert claim["value"]["number"] == 16 * GIB


def test_counterexample_a_changed_quantity_beside_the_platform_is_still_a_changed_task(runtime):
    from tests.xbot_aggregate.test_aggregate import chat

    every = _sum({"kind": "vm", "class": "virtualization"})
    changed = {**every, "scope": {**every["scope"], "platform": "vmware"}, "quantity": "cpu cores"}
    message, _model = chat(runtime, TwoPlatforms(), "How much memory do the VMs have in total?", _steps(every, changed))
    steps = [step for step in message["trace"] if step.get("tool") == "aggregate_objects"]
    assert [step.get("refusal_code") for step in steps] == ["unsupported", "malformed_request"], message["trace"]
