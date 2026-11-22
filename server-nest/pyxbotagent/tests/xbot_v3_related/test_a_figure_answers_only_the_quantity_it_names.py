"""Per-parent figures answer a quantity they name or whose every word they say, with no other measure offered too."""

from __future__ import annotations

import pytest

from pyxbotagent.compose import ComposeEnv, compose_answer, coverage_gaps
from pyxbotagent.testing import StaticCatalog

from .test_figures_over_children import DAY, _hosts, _offer, _openshift

ESXI = {"platform": "vmware", "kind": "esxi"}


def _gaps(ctx, store, clock, world, ref, item, sentence, kind="count"):
    env = ComposeEnv(ctx=ctx, store=store, ng=world, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={ref}, asked=[item], sentence=sentence)
    return coverage_gaps(compose_answer([{"kind": kind, "result_refs": [ref]}], env), env)


def _summed(ctx, store, clock, related, query: str, *, memory: bool = False) -> tuple[object, str]:
    """A per-host sum of one VM measure, with no other VM measure offered in the turn."""
    world = _hosts()
    if memory:
        world.prop("vmware", "vm", "Memory_size", "Memory", unit="bytes")
        for item_id, values in world.values.items():
            if world.objects[item_id]["subsystem"] == "vm":
                values["Memory_size"] = 8 * 1024 ** 3
    measure = _offer(ctx, store, clock, world, {"platform": "vmware", "kind": "vm"}, query)
    outcome = related(world, {"parent": {"scope": ESXI}, "child_kind": "vm", "statistic": "sum",
                              "measure_ref": measure})
    assert outcome.ok, outcome.to_json()
    return world, outcome.answer.refs_out.result_ref


@pytest.mark.parametrize("kind", ["count", "ranking"])
def test_a_vcpu_sum_is_no_memory_total_with_no_memory_measure_offered(ctx, store, clock, related, kind):
    world, ref = _summed(ctx, store, clock, related, "vcpu")
    gaps = _gaps(ctx, store, clock, world, ref, {"form": "total", "about": [], "quantity": "memory"},
                 "total memory of the vms per host", kind)

    assert [gap.form for gap in gaps] == ["total"], gaps
    assert gaps[0].told.startswith("the drafts give vCPU (vcpu) of the objects asked about, which is not 'memory': "
                                   "find the measure that says 'memory' with capabilities"), gaps[0].told
    assert gaps[0].said == "What is shown is vCPU, not memory."


def test_a_cpu_request_sum_is_no_cpu_limit_total_with_no_limit_measure_offered(ctx, store, clock, related):
    world = _openshift()
    request = _offer(ctx, store, clock, world, {"platform": "openshift", "kind": "pod"}, "cpu request")
    cluster = world.hold(store, ctx, "ocp")
    pods = related(world, {"parent": {"object_ref": cluster.ref}, "child_kind": "pod", "statistic": "sum",
                           "measure_ref": request, "period": DAY, "values": "avg"})
    gaps = _gaps(ctx, store, clock, world, pods.answer.refs_out.result_ref,
                 {"form": "total", "about": [cluster.ref], "quantity": "cpu limit"},
                 "total cpu limit in SIM - openshift")

    assert [gap.form for gap in gaps] == ["total"], gaps
    assert "which is not 'cpu limit'" in gaps[0].told, gaps[0].told


@pytest.mark.parametrize("quantity", ["cpu requested by all pods", "cpu request", "cpu"])
def test_counter_the_cpu_request_sum_answers_what_names_it_with_no_other_measure_offered(ctx, store, clock, related,
                                                                                        quantity):
    world = _openshift()
    request = _offer(ctx, store, clock, world, {"platform": "openshift", "kind": "pod"}, "cpu request")
    cluster = world.hold(store, ctx, "ocp")
    pods = related(world, {"parent": {"object_ref": cluster.ref}, "child_kind": "pod", "statistic": "sum",
                           "measure_ref": request, "period": DAY, "values": "avg"})
    assert _gaps(ctx, store, clock, world, pods.answer.refs_out.result_ref,
                 {"form": "total", "about": [cluster.ref], "quantity": quantity},
                 f"total {quantity} in SIM - openshift") == []


@pytest.mark.parametrize("quantity", ["total memory assigned to all VMs in the cluster", "memory of the VMs",
                                      "memory"])
def test_counter_a_memory_sum_answers_a_memory_total_said_in_more_words(ctx, store, clock, related, quantity):
    world, ref = _summed(ctx, store, clock, related, "memory", memory=True)
    assert _gaps(ctx, store, clock, world, ref, {"form": "total", "about": [], "quantity": quantity},
                 f"{quantity} per host") == []


@pytest.mark.parametrize("item", [{"form": "count", "about": [], "quantity": "VMs on each host"},
                                  {"form": "total", "about": [], "quantity": "vCPUs"},
                                  {"form": "total", "about": [], "quantity": "allocated vCPU of the VMs"}])
def test_counter_a_vcpu_sum_answers_its_vcpu_and_its_vms_with_nothing_else_offered(ctx, store, clock, related, item):
    world, ref = _summed(ctx, store, clock, related, "vcpu")
    assert _gaps(ctx, store, clock, world, ref, item, "vcpu of the vms on each host") == []
