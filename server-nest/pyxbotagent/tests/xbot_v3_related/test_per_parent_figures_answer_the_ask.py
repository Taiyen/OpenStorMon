"""The answer check takes the figures per parent as the total, count or value asked, of the measure they read."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import default_registry, run_turn
from pyxbotagent.compose import ComposeEnv, compose_answer, coverage_gaps
from pyxbotagent.core.config import Config
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.testing import StaticCatalog, ask_request, credentials
from pyxbotagent.tools import identity

from .test_figures_over_children import DAY, _hosts, _offer, _openshift
from .relworld import RelWorld
from .test_lpars_per_managed_system_turn import MODEL
from pyxbotagent.testing.ng_rows import root_parent


def _per_host(ctx, store, clock, related, *also: str):
    """vCPU per host against its cores, with the measures of `also` offered for the VMs beside it."""
    world = _hosts()
    for key in also:
        world.prop("vmware", "vm", key, key.title(), unit="bytes")
    vcpu = _offer(ctx, store, clock, world, {"platform": "vmware", "kind": "vm"}, "vcpu")
    cores = _offer(ctx, store, clock, world, {"platform": "vmware", "kind": "esxi"}, "cores")
    for key in also:
        _offer(ctx, store, clock, world, {"platform": "vmware", "kind": "vm"}, key)
    outcome = related(world, {"parent": {"scope": {"platform": "vmware", "kind": "esxi"}}, "child_kind": "vm",
                              "statistic": "sum", "measure_ref": vcpu, "ratio_to": cores})
    return world, outcome.answer.refs_out.result_ref


def _gaps(ctx, store, clock, world, ref, kind, item, sentence="total vcpu per host vs its cores"):
    env = ComposeEnv(ctx=ctx, store=store, ng=world, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={ref}, asked=[item], sentence=sentence)
    return [gap.form for gap in coverage_gaps(compose_answer([{"kind": kind, "result_refs": [ref]}], env), env)]


@pytest.mark.parametrize("kind", ["count", "ranking"])
@pytest.mark.parametrize("item", [{"form": "total", "about": [], "quantity": "vCPU"},
                                  {"form": "value", "about": [], "quantity": "vCPU per core"},
                                  {"form": "count", "about": [], "quantity": "VMs"}])
def test_the_figures_per_host_give_the_total_count_or_value_asked(ctx, store, clock, related, kind, item):
    world, ref = _per_host(ctx, store, clock, related)
    assert _gaps(ctx, store, clock, world, ref, kind, item) == []


def test_figures_of_another_measure_are_still_no_total_of_the_one_asked(ctx, store, clock, related):
    world, ref = _per_host(ctx, store, clock, related, "memory")
    assert _gaps(ctx, store, clock, world, ref, "count",
                 {"form": "total", "about": [], "quantity": "memory"}) == ["total"]


ASKED = "total cpu requested by all pods in SIM - openshift versus total allocatable cpu"
CLUSTER = {"item_id": "ocp", "label": "SIM - openshift", "hw_type": "openshift", "class": "container",
           "subsystem": "cluster", **root_parent()}


def _tool_answers(request: dict[str, Any]) -> list[dict[str, Any]]:
    out, seen = [], False
    for one in reversed(request["messages"]):
        if one.get("role") == "tool":
            out.append(json.loads(one["content"]))
            seen = True
        elif seen:
            break
    return list(reversed(out))


@pytest.mark.parametrize("named", [True, False])
def test_pods_requests_against_nodes_allocatable_end_without_a_second_round(clock, store, metadata_cache, named):
    world = _openshift()
    for query in ("SIM - openshift", "SIM", "openshift"):
        world.add("GET", "architecture/search", params={"search": query, "limit": identity.SEARCH_READ},
                  response={"metadata": {"start": 0, "end": 199, "max": 0, "page": 0}, "items": [dict(CLUSTER)]})
    world.add("POST", "architecture/items", body={"limit": 50, "page": 1, "subject": {"names": ["SIM - openshift"]}},
              response={"count": 1, "items": [dict(world.objects["ocp"])], "page": 1, "limit": 50})
    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=StaticCatalog(),
                      ng_factory=lambda ctx, creds: world)
    held: dict[str, Any] = {}

    def offers(request):
        [found] = _tool_answers(request)
        held["cluster"] = found["refs_out"]["object_refs"][0]["ref"]
        return tool_calls(*[("capabilities", {"scope": {"platform": "openshift", "kind": kind}, "query": query})
                            for kind, query in (("pod", "cpu request"), ("node", "allocatable"))])

    def sums(request):
        pod, node = _tool_answers(request)
        return tool_calls(*[("aggregate_related", {"parent": {"object_ref": held["cluster"]}, "child_kind": kind,
                                                   "statistic": "sum", "period": DAY, "values": "avg",
                                                   "measure_ref": offered["refs_out"]["measure_refs"][0]["ref"]})
                            for kind, offered in (("pod", pod), ("node", node))])

    def drafted(request):
        pods, nodes = _tool_answers(request)
        about = [held["cluster"]] if named else []
        return tool_calls(("compose_answer", {
            "claims": [{"kind": "count", "result_refs": [one["refs_out"]["result_ref"]]} for one in (pods, nodes)],
            "asked": [{"form": "total", "about": about, "quantity": "cpu requested by all pods"},
                      {"form": "total", "about": about, "quantity": "allocatable cpu"}],
            "language": "en"}))

    model = ScriptedAdapter([tool_calls(("search_objects", {"query": "SIM - openshift"})), offers, sums, drafted,
                             tool_calls()])
    message = run_turn(ask_request(ASKED, credentials=credentials(model=MODEL), turn_token="turn-pods"), runtime,
                       adapter_factory=lambda choice: model, registry=default_registry(), environ={})

    checks = [one["summary"] for one in message["trace"] if one["kind"] == "check"]
    badges = [badge for block in message["blocks"] for badge in block.get("badges") or []]
    assert len(model.requests) == 4 and not [one for one in checks if one.startswith("answer check")], checks
    assert not [badge for badge in badges if badge["kind"] == "partial"], badges
    texts = [claim["text"] for claim in message["claims"] if claim["verification"]["passed"]]
    assert any("SIM - openshift 8.2 CPU core" in text for text in texts), texts
    assert any("SIM - openshift 9 CPU core" in text for text in texts), texts


@pytest.mark.parametrize("item, gaps", [
    ({"form": "count", "about": [], "quantity": "VMs", "evidence": "inventory"}, []),
    ({"form": "total", "about": [], "quantity": "vCPU", "evidence": "property"}, []),
    ({"form": "total", "about": [], "quantity": "vCPU", "evidence": "metric"}, ["evidence"]),
    ({"form": "count", "about": [], "quantity": "VMs", "evidence": "logs"}, ["evidence"]),
])
def test_the_figures_per_host_are_the_evidence_they_read_and_no_other(ctx, store, clock, related, item, gaps):
    world, ref = _per_host(ctx, store, clock, related)
    assert _gaps(ctx, store, clock, world, ref, "count", item) == gaps


def _limits() -> RelWorld:
    """The lab's cluster with each pod's CPU limit beside its CPU request."""
    world = _openshift()
    world.metric("openshift", "pod", "cpu_limit", "CPU limit", "cpu_core")
    for name, limit in {"pod-a": 4.0, "pod-b": 4.0, "pod-c": 2.0, "pod-d": 2.0}.items():
        world.metrics[name]["cpu_limit"] = limit
    return world


def _told_of_requests(ctx, store, clock, related, quantity: str, kind: str) -> list[tuple[str, str]]:
    """The gaps of a per-cluster sum of the pods' CPU request, drafted as `kind`, for the cluster's total asked."""
    world = _limits()
    request = _offer(ctx, store, clock, world, {"platform": "openshift", "kind": "pod"}, "cpu request")
    limit = _offer(ctx, store, clock, world, {"platform": "openshift", "kind": "pod"}, "cpu limit")
    assert request != limit
    cluster = world.hold(store, ctx, "ocp")
    sentence = f"total {quantity} in SIM - openshift"
    pods = related(world, {"parent": {"object_ref": cluster.ref}, "child_kind": "pod", "statistic": "sum",
                           "measure_ref": request, "period": DAY, "values": "avg"}, sentence=sentence)
    assert pods.ok, pods.to_json()
    ref = pods.answer.refs_out.result_ref
    env = ComposeEnv(ctx=ctx, store=store, ng=world, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={ref}, sentence=sentence,
                     asked=[{"form": "total", "about": [cluster.ref], "quantity": quantity}])
    return [(gap.form, gap.told) for gap in coverage_gaps(compose_answer([{"kind": kind, "result_refs": [ref]}],
                                                                         env), env)]


@pytest.mark.parametrize("kind", ["count", "ranking"])
@pytest.mark.parametrize("quantity", ["cpu limit", "cpu limit of all pods"])
def test_a_sum_of_the_pods_cpu_request_is_no_total_of_their_cpu_limit(ctx, store, clock, related, quantity, kind):
    gaps = _told_of_requests(ctx, store, clock, related, quantity, kind)
    assert [form for form, _told in gaps] == ["total"], gaps
    assert "the drafts give CPU request" in gaps[0][1] and "CPU limit (read_metrics measure_ref" in gaps[0][1], gaps


@pytest.mark.parametrize("kind", ["count", "ranking"])
@pytest.mark.parametrize("quantity", ["cpu requested by all pods", "cpu request", "cpu"])
def test_the_sum_of_the_pods_cpu_request_is_the_total_of_the_cpu_they_request(ctx, store, clock, related, quantity,
                                                                              kind):
    assert _told_of_requests(ctx, store, clock, related, quantity, kind) == []


def test_a_count_of_the_vms_passing_a_condition_gives_the_count_its_condition_names(ctx, store, clock, related):
    world = _hosts()
    _offer(ctx, store, clock, world, {"platform": "vmware", "kind": "vm"}, "power state")
    outcome = related(world, {"parent": {"scope": {"platform": "vmware", "kind": "esxi"}}, "child_kind": "vm",
                              "statistic": "count_where",
                              "conditions": [{"key": "power_state", "op": "eq", "value": "poweredOn"}]})
    assert outcome.ok, outcome.to_json()
    for form in ("count", "total"):
        assert _gaps(ctx, store, clock, world, outcome.answer.refs_out.result_ref, "count",
                     {"form": form, "about": [], "quantity": "VMs in power state poweredOn"}) == [], form


def _powered_on(ctx, store, clock, related):
    """A count of each host's powered-on VMs, with the VMs' power state and memory offered beside it."""
    world = _hosts()
    world.prop("vmware", "vm", "memory", "Memory", unit="bytes")
    for query in ("power state", "memory"):
        _offer(ctx, store, clock, world, {"platform": "vmware", "kind": "vm"}, query)
    outcome = related(world, {"parent": {"scope": {"platform": "vmware", "kind": "esxi"}}, "child_kind": "vm",
                              "statistic": "count_where",
                              "conditions": [{"key": "power_state", "op": "eq", "value": "poweredOn"}]})
    assert outcome.ok, outcome.to_json()
    return world, outcome.answer.refs_out.result_ref


@pytest.mark.parametrize("kind", ["count", "ranking"])
def test_a_count_of_the_powered_on_vms_is_no_total_of_their_memory(ctx, store, clock, related, kind):
    world, ref = _powered_on(ctx, store, clock, related)
    quantity = "memory of the VMs in power state poweredOn"
    assert _gaps(ctx, store, clock, world, ref, kind, {"form": "total", "about": [], "quantity": quantity},
                 f"total {quantity} per host") == ["total"]


@pytest.mark.parametrize("form", ["count", "total"])
def test_the_count_of_the_powered_on_vms_answers_how_many_with_their_memory_offered(ctx, store, clock, related, form):
    world, ref = _powered_on(ctx, store, clock, related)
    quantity = "VMs in power state poweredOn"
    assert _gaps(ctx, store, clock, world, ref, "count", {"form": form, "about": [], "quantity": quantity},
                 f"how many {quantity} per host") == []


@pytest.mark.parametrize("kind", ["count", "ranking"])
def test_vcpu_per_core_is_no_memory_per_core(ctx, store, clock, related, kind):
    world, ref = _per_host(ctx, store, clock, related, "memory")
    assert _gaps(ctx, store, clock, world, ref, kind, {"form": "value", "about": [], "quantity": "memory per core"},
                 "memory per core of each host") == ["value"]


@pytest.mark.parametrize("kind", ["count", "ranking"])
def test_vcpu_per_core_answers_vcpu_per_core_with_the_memory_offered(ctx, store, clock, related, kind):
    world, ref = _per_host(ctx, store, clock, related, "memory")
    assert _gaps(ctx, store, clock, world, ref, kind, {"form": "value", "about": [], "quantity": "vCPU per core"},
                 "vcpu per core of each host") == []


@pytest.mark.parametrize("kind", ["count", "ranking"])
def test_memory_per_core_is_no_vcpu_per_core(ctx, store, clock, related, kind):
    world = _hosts()
    world.prop("vmware", "vm", "memory", "Memory", unit="bytes")
    for item_id, values in world.values.items():
        if world.objects[item_id]["subsystem"] == "vm":
            values["memory"] = 8 * 1024 ** 3
    _offer(ctx, store, clock, world, {"platform": "vmware", "kind": "vm"}, "vcpu")
    memory = _offer(ctx, store, clock, world, {"platform": "vmware", "kind": "vm"}, "memory")
    cores = _offer(ctx, store, clock, world, {"platform": "vmware", "kind": "esxi"}, "cores")
    outcome = related(world, {"parent": {"scope": {"platform": "vmware", "kind": "esxi"}}, "child_kind": "vm",
                              "statistic": "sum", "measure_ref": memory, "ratio_to": cores})
    assert outcome.ok, outcome.to_json()
    assert _gaps(ctx, store, clock, world, outcome.answer.refs_out.result_ref, kind,
                 {"form": "value", "about": [], "quantity": "vCPU per core"}, "vcpu per core of each host") == ["value"]
