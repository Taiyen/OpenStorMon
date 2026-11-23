"""Sums, ratios, conditions and rankings over each parent's children, computed by code from NG's values."""

from __future__ import annotations

from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools.registry import call_tool

from .relworld import RelWorld

DAY = {"kind": "rolling", "rolling": "lastDay"}
OPENSHIFT = {"openshift": "Red Hat OpenShift"}
OCP_KINDS = {("openshift", "cluster"): "Cluster", ("openshift", "node"): "Node", ("openshift", "pod"): "Pod"}
VMWARE = {"vmware": "VMware"}
VM_KINDS = {("vmware", "esxi"): "ESXi", ("vmware", "vm"): "VM", ("vmware", "datastore"): "Datastore"}


def _offer(ctx, store, clock, world, scope: dict[str, str], query: str) -> str:
    outcome = call_tool("capabilities", tool_ctx(call=ctx, catalog=StaticCatalog(), clock=clock), store, world,
                        {"scope": scope, "query": query})
    assert outcome.ok, outcome.to_json()
    return outcome.answer.refs_out.measure_refs[0].ref


def _openshift() -> RelWorld:
    """The lab's cluster: pods with their CPU requests, one without any, and nodes with what they can allocate."""
    world = RelWorld(OPENSHIFT, OCP_KINDS)
    world.metric("openshift", "pod", "cpu_request", "CPU request", "cpu_core")
    world.metric("openshift", "node", "cpu_allocatable", "Allocatable CPU", "cpu_core")
    world.obj("ocp", "SIM - openshift", "openshift", "cluster", "container")
    for name, request in {"pod-a": 2.5, "pod-b": 3.2, "pod-c": 1.5, "pod-d": 1.0, "pod-e": None}.items():
        world.obj(name, name, "openshift", "pod", "container", parent="SIM - openshift",
                  metrics={} if request is None else {"cpu_request": request})
        world.relate("ocp", name)
    for n in range(1, 10):
        node = world.obj(f"node-{n}", f"worker-{n}", "openshift", "node", "container", parent="SIM - openshift",
                         metrics={"cpu_allocatable": 1.0})
        world.relate("ocp", node)
    return world


def test_the_pods_cpu_requests_against_what_the_nodes_allocate_are_two_sums_per_cluster(
        ctx, store, clock, related, drafted):
    world = _openshift()
    request = _offer(ctx, store, clock, world, {"platform": "openshift", "kind": "pod"}, "cpu request")
    allocatable = _offer(ctx, store, clock, world, {"platform": "openshift", "kind": "node"}, "allocatable")
    cluster = world.hold(store, ctx, "ocp")
    asked = "total cpu requested by all pods in SIM - openshift versus total allocatable cpu"
    pods = related(world, {"parent": {"object_ref": cluster.ref}, "child_kind": "pod", "statistic": "sum",
                           "measure_ref": request, "period": DAY}, sentence=asked)
    nodes = related(world, {"parent": {"object_ref": cluster.ref}, "child_kind": "node", "statistic": "sum",
                            "measure_ref": allocatable, "period": DAY}, sentence=asked)

    assert pods.ok and nodes.ok, (pods.to_json(), nodes.to_json())
    assert pods.answer.rows[0]["value"] == "8.2 CPU core" and nodes.answer.rows[0]["value"] == "9 CPU core"
    first, second = drafted(world, {"kind": "count", "result_refs": [pods.answer.refs_out.result_ref]},
                            {"kind": "count", "result_refs": [nodes.answer.refs_out.result_ref]})
    assert first["verification"]["passed"] and second["verification"]["passed"], (first, second)
    assert first["text"].startswith("Total CPU request, avg over the last 24 hours, ending now (no statistic was "
                                    "read from the question) of the Pods of each Cluster: SIM - openshift 8.2 CPU core."), first["text"]
    assert "1 of the 5 Pods has no value of CPU request" in first["text"]
    assert "and is left out of the figures, never counted as 0." in first["text"]
    assert "of the Nodes of each Cluster: SIM - openshift 9 CPU core." in second["text"]


def _hosts() -> RelWorld:
    """Hosts with their cores and the VMs on each with their vCPUs, as configuration."""
    world = RelWorld(VMWARE, VM_KINDS)
    world.prop("vmware", "esxi", "cores", "Cores", unit="count")
    world.prop("vmware", "vm", "vcpu", "vCPU", unit="count")
    world.prop("vmware", "vm", "power_state", "Power state", type_="text")
    vcpus = {"esxi-01": [8, 8, 16, 16], "esxi-02": [4, 4, 4], "esxi-03": [32, 32, 16]}
    for host, sizes in vcpus.items():
        world.obj(host, f"{host}.production.lab.local", "vmware", "esxi", "virtualization", values={"cores": 40})
        for n, size in enumerate(sizes, start=1):
            vm = world.obj(f"{host}-vm-{n}", f"{host}-vm-{n}", "vmware", "vm", "virtualization",
                           values={"vcpu": size, "power_state": "poweredOn" if n % 2 else "poweredOff"})
            world.relate(host, vm)
    return world


def test_vcpu_per_core_is_ranked_by_the_ratio_code_computed(ctx, store, clock, related, drafted):
    world = _hosts()
    vcpu = _offer(ctx, store, clock, world, {"platform": "vmware", "kind": "vm"}, "vcpu")
    cores = _offer(ctx, store, clock, world, {"platform": "vmware", "kind": "esxi"}, "cores")
    outcome = related(world, {"parent": {"scope": {"platform": "vmware", "kind": "esxi"}}, "child_kind": "vm",
                              "statistic": "sum", "measure_ref": vcpu, "ratio_to": cores})

    assert outcome.ok, outcome.to_json()
    assert [(row["name"], row["value"], row["ratio"]) for row in outcome.answer.rows] == [
        ("esxi-03.production.lab.local", "80", "2"), ("esxi-01.production.lab.local", "48", "1.2"),
        ("esxi-02.production.lab.local", "12", "0.3")]
    [claim] = drafted(world, {"kind": "ranking", "result_refs": [outcome.answer.refs_out.result_ref]})
    assert claim["verification"]["passed"] and claim["kind"] == "ranking", claim
    assert [one["value"]["text"] for one in claim["top"]] == ["2", "1.2", "0.3"]
    assert "Total vCPU (current configuration) of the VMs of each ESXi, against Cores (current configuration) of " \
           "the ESXi: esxi-03.production.lab.local 80, against 40: ratio 2;" in claim["text"], claim["text"]


def test_count_where_counts_only_the_children_passing_and_says_how_many_match(ctx, store, clock, related, drafted):
    world = _hosts()
    outcome = related(world, {"parent": {"scope": {"platform": "vmware", "kind": "esxi"}}, "child_kind": "vm",
                              "statistic": "count_where",
                              "conditions": [{"key": "power_state", "op": "eq", "value": "poweredOn"}]})

    assert outcome.ok, outcome.to_json()
    assert sorted((row["name"], row["children"], row["matching"]) for row in outcome.answer.rows) == [
        ("esxi-01.production.lab.local", 4, 2), ("esxi-02.production.lab.local", 3, 2),
        ("esxi-03.production.lab.local", 3, 2)]
    [claim] = drafted(world, {"kind": "count", "result_refs": [outcome.answer.refs_out.result_ref]})
    assert claim["verification"]["passed"], claim
    assert claim["text"].startswith('Number of VMs matching "')
    assert "6 of the 10 VMs match." in claim["text"]


def _datastores(counts: dict[str, int]) -> RelWorld:
    world = RelWorld(VMWARE, VM_KINDS)
    for name, count in counts.items():
        world.obj(name, name, "vmware", "datastore", "virtualization")
        for n in range(count):
            world.relate(name, world.obj(f"{name}-vm-{n}", f"{name}-vm-{n}", "vmware", "vm", "virtualization"))
    return world


DATASTORES = {"platform": "vmware", "kind": "datastore"}
FOUR_TIED = {"vmfs-01": 20, "vmfs-02": 20, "nfs-01": 6, "vmfs-03": 20, "vmfs-04": 20}


def test_the_datastore_with_the_most_vms_names_all_four_that_share_the_most(related, drafted):
    world = _datastores(FOUR_TIED)
    outcome = related(world, {"parent": {"scope": DATASTORES}, "child_kind": "vm", "statistic": "count"},
                      sentence="which datastore holds the most VMs?")

    [claim] = drafted(world, {"kind": "ranking", "result_refs": [outcome.answer.refs_out.result_ref]})
    assert claim["verification"]["passed"] and [one["label"] for one in claim["top"]][:4] == [
        "vmfs-01", "vmfs-02", "vmfs-03", "vmfs-04"], claim
    assert "vmfs-01, vmfs-02, vmfs-03 and vmfs-04 share the highest, 20 each." in claim["text"]


def test_a_top_one_cut_says_the_parents_tied_past_it(related, drafted):
    world = _datastores(FOUR_TIED)
    outcome = related(world, {"parent": {"scope": DATASTORES}, "child_kind": "vm", "statistic": "count",
                              "ordering": {"direction": "desc", "limit": 1}})

    assert [row["name"] for row in outcome.answer.rows] == ["vmfs-01"]
    assert outcome.answer.narrowed is not None and outcome.answer.narrowed.asked == 5
    [claim] = drafted(world, {"kind": "ranking", "result_refs": [outcome.answer.refs_out.result_ref]})
    assert claim["ties"]["count"] == 3, claim
    assert "Place 1 is shared: 3 more Datastores have the same 20" in claim["text"], claim["text"]
