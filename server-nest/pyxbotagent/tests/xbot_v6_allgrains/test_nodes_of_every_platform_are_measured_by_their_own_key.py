"""Nodes of a backup and a container platform: the spread, the extremes and a threshold cover both (container-cloud
0505 and 0497 as Haiku sent them)."""

from __future__ import annotations

from pyxbotagent.tools.measure import DISTRIBUTION_PATH

from tests.xbot_v6_allgrains.conftest import stop, answers, call, ref_of

NODES = {"scope": {"kind": "node"}}


def test_the_spread_of_memory_usage_reads_the_nodes_of_both_platforms(turn, lab):
    steps = [call("capabilities", {"scope": {"kind": "node"}, "query": "memory"}),
             lambda request: call("read_metrics", {"subject": NODES,
                                                   "measure_ref": ref_of(request, "memory_used_percent"),
                                                   "period": {"kind": "latest"},
                                                   "ordering": {"direction": "asc", "limit": 100}}),
             lambda request: call("distribution", {"subject": NODES,
                                                   "measure_ref": answers(request)[-1]["summary"]["measure"]["ref"],
                                                   "period": {"kind": "latest"}}),
             call("compose_answer", {"language": "en", "claims": []})] + [stop()] * 4
    _message, model = turn("spread of memory usage across all nodes, min and max and which nodes those are", steps)
    ranked, spread = [one for one in answers(model.requests[-1]) if one.get("tool") in ("read_metrics",
                                                                                       "distribution")]
    assert [row["name"] for row in ranked["rows"]][::len(ranked["rows"]) - 1] == ["k8s-node-1", "k8s-node-2"]
    assert len(spread["extras"]["histograms"]) == 2
    assert [body["metric"] for body in lab.bodies(DISTRIBUTION_PATH)] == [["memory_used_percent", "memory_usage"]]


def test_a_threshold_on_write_latency_tests_the_nodes_of_both_platforms(turn, lab):
    steps = [call("capabilities", {"scope": {"kind": "node"}, "query": "write latency"}),
             lambda request: call("read_metrics", {"subject": NODES, "measure_ref": ref_of(request, "resp_t_w"),
                                                   "period": {"kind": "rolling", "rolling": "lastDay"},
                                                   "filter": {"op": "gt", "value": 20}, "values": "max"}),
             call("compose_answer", {"language": "en", "claims": []})] + [stop()] * 4
    _message, model = turn("are there nodes with write latency above 20 ms in the last 24 hours?", steps)
    read = [one for one in answers(model.requests[-1]) if one.get("tool") == "read_metrics"][-1]
    assert [row["name"] for row in read["rows"]] == ["k8s-node-2"]
    body = lab.bodies()[-1]
    assert body["metric"] == ["resp_t_w", "container_fs_write_latency"] and "metric" not in body["metricFilter"]


def test_a_threshold_in_another_unit_of_the_family_reads_every_platform_in_the_metrics_unit(turn, lab):
    steps = [call("capabilities", {"scope": {"kind": "datastore"}, "query": "used"}),
             lambda request: call("read_metrics", {"subject": {"scope": {"kind": "datastore"}},
                                                   "measure_ref": ref_of(request, "capacity_used"),
                                                   "period": {"kind": "latest"},
                                                   "filter": {"op": "gt", "value": 5, "unit": "TiB"}}),
             call("compose_answer", {"language": "en", "claims": []})] + [stop()] * 4
    turn("which datastores use more than 5 TiB?", steps)
    # every platform's key keeps the metric's bytes, so 5 TiB is put into bytes once for all of them
    assert [(body.get("metric"), body["metricFilter"]["value"]) for body in lab.bodies()] == [
        (["capacity_used", "disk_used"], 5 * 1024 ** 4)]
