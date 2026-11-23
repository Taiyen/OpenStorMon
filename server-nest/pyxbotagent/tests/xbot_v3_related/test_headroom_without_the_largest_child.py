"""N+1 as arithmetic: the sum of the hosts' memory without the largest host, against what the cluster uses."""

from __future__ import annotations

import pytest

from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools.registry import call_tool

from .relworld import RelWorld

GIB = 1024 ** 3
VMWARE = {"vmware": "VMware"}
KINDS = {("vmware", "cluster"): "Cluster", ("vmware", "esxi"): "ESXi", ("vmware", "vm"): "VM"}
DAY = {"kind": "rolling", "rolling": "lastDay"}


def _dr(memory: dict[str, float | None], consumed: float | None = 410 * GIB) -> RelWorld:
    world = RelWorld(VMWARE, KINDS)
    world.prop("vmware", "esxi", "host_memorySize", "Memory size", unit="bytes")
    world.metric("vmware", "cluster", "memory_consumed", "Memory consumed", "bytes")
    world.obj("c-dr", "DR", "vmware", "cluster", "virtualization",
              metrics={} if consumed is None else {"memory_consumed": consumed})
    for name, size in memory.items():
        world.obj(name, f"{name}.dr.lab.local", "vmware", "esxi", "virtualization", parent="DR",
                  values={} if size is None else {"host_memorySize": size})
        world.relate("c-dr", name)
    return world


def _refs(ctx, store, clock, world) -> tuple[str, str]:
    tctx = tool_ctx(call=ctx, catalog=StaticCatalog(), clock=clock)
    memory = call_tool("capabilities", tctx, store, world, {"scope": {"platform": "vmware", "kind": "esxi"},
                                                            "query": "memory size"})
    consumed = call_tool("capabilities", tctx, store, world, {"scope": {"platform": "vmware", "kind": "cluster"},
                                                              "query": "memory consumed"})
    assert memory.ok and consumed.ok, (memory.to_json(), consumed.to_json())
    return memory.answer.refs_out.measure_refs[0].ref, consumed.answer.refs_out.measure_refs[0].ref


def test_dr_without_its_largest_host_keeps_512_gib_against_410_gib_consumed(ctx, store, clock, related, drafted):
    world = _dr({"esxi-04": 256 * GIB, "esxi-05": 256 * GIB, "esxi-06": 256 * GIB})
    size, consumed = _refs(ctx, store, clock, world)
    dr = world.hold(store, ctx, "c-dr")
    outcome = related(world, {"parent": {"object_ref": dr.ref}, "child_kind": "esxi", "statistic": "sum",
                              "measure_ref": size, "preset": "minus_largest_child", "ratio_to": consumed,
                              "period": DAY, "values": "avg"}, sentence="is DR n+1 on memory?")

    assert outcome.ok, outcome.to_json()
    [row] = outcome.answer.rows
    assert row["value"] == "512 GiB" and row["headroom"] == "102 GiB" and row["ratio"] == "1.25", row
    [claim] = drafted(world, {"kind": "count", "result_refs": [outcome.answer.refs_out.result_ref]})
    assert claim["verification"]["passed"], claim
    text = claim["text"]
    assert "of the ESXis of each Cluster without its largest ESXi, against Memory consumed" in text
    assert ("DR 512 GiB (768 GiB in all; largest esxi-04.dr.lab.local 256 GiB), against 410 GiB: ratio 1.25, "
            "headroom 102 GiB.") in text
    assert "not a guarantee of failover, placement or licences" in text


def test_a_host_without_a_memory_value_is_said_and_never_taken_as_zero(ctx, store, clock, related, drafted):
    world = _dr({"esxi-04": 256 * GIB, "esxi-05": None, "esxi-06": 128 * GIB}, consumed=None)
    size, _consumed = _refs(ctx, store, clock, world)
    dr = world.hold(store, ctx, "c-dr")
    outcome = related(world, {"parent": {"object_ref": dr.ref}, "child_kind": "esxi", "statistic": "sum",
                              "measure_ref": size, "preset": "minus_largest_child"})

    assert outcome.ok, outcome.to_json()
    [row] = outcome.answer.rows
    assert row["value"] == "128 GiB" and row["with_value"] == 2, row
    [claim] = drafted(world, {"kind": "count", "result_refs": [outcome.answer.refs_out.result_ref]})
    assert "1 of the 3 ESXis has no value of Memory size (current configuration) and is left out of the figures, " \
           "never counted as 0." in claim["text"], claim["text"]


@pytest.mark.parametrize("args, said", [
    ({"statistic": "count", "measure_ref": "p_1"}, "statistic count counts children and takes no measure_ref"),
    ({"statistic": "sum"}, "statistic sum takes a measure_ref"),
    ({"statistic": "avg", "measure_ref": "p_1", "preset": "minus_largest_child"},
     "preset minus_largest_child takes statistic sum"),
    ({"statistic": "count_where"}, "statistic count_where takes conditions on the children"),
])
def test_a_combination_that_cannot_be_computed_is_refused_before_any_read(related, args, said):
    world = _dr({"esxi-04": 256 * GIB})
    outcome = related(world, {"parent": {"scope": {"platform": "vmware", "kind": "cluster"}}, "child_kind": "esxi",
                              **args})
    assert not outcome.ok and outcome.refusal.code == "malformed_request" and said in outcome.refusal.message
    assert world.requests == []


def test_a_ratio_between_units_that_do_not_compare_is_refused(ctx, store, clock, related):
    world = _dr({"esxi-04": 256 * GIB, "esxi-05": 256 * GIB})
    world.metric("vmware", "cluster", "memory_used_percent", "Memory used", "percent")
    world.metrics["c-dr"]["memory_used_percent"] = 80.0
    size, _consumed = _refs(ctx, store, clock, world)
    percent = call_tool("capabilities", tool_ctx(call=ctx, catalog=StaticCatalog(), clock=clock), store, world,
                        {"scope": {"platform": "vmware", "kind": "cluster"}, "query": "memory used"})
    [used] = [one.ref for one in percent.answer.refs_out.measure_refs if one.unit == "percent"]
    outcome = related(world, {"parent": {"object_ref": world.hold(store, ctx, "c-dr").ref}, "child_kind": "esxi",
                              "statistic": "sum", "measure_ref": size, "ratio_to": used, "period": DAY,
                              "values": "avg"})

    assert not outcome.ok and outcome.refusal.code == "malformed_request", outcome.to_json()
    assert "these units do not compare, so no ratio is computed" in outcome.refusal.message
    assert outcome.refusal.detail["units"] == {"children": "bytes", "parents": "percent"}


def test_a_ratio_of_a_plain_count_to_a_measure_with_a_unit_is_computed(ctx, store, clock, related):
    world = _dr({"esxi-04": 256 * GIB, "esxi-05": 128 * GIB})
    _size, consumed = _refs(ctx, store, clock, world)
    outcome = related(world, {"parent": {"object_ref": world.hold(store, ctx, "c-dr").ref}, "child_kind": "esxi",
                              "statistic": "count", "ratio_to": consumed, "period": DAY, "values": "avg"})

    assert outcome.ok, outcome.to_json()
    [row] = outcome.answer.rows
    assert row["value"] == "2" and row["ratio"] is not None, row
