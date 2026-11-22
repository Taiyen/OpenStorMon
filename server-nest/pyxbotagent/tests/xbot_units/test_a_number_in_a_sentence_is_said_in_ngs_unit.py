"""A sentence steps a number by its NG unit key the way a table cell does, so bytes read as GiB, not raw."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose.measures import delta_of
from pyxbotagent.core.refs import Subject
from pyxbotagent.compose.sentences import spoken_pair, spoken_span
from pyxbotagent.testing import SAMPLE_NOW_MS
from pyxbotagent.tools.measure import AGGREGATE_PATH, DISTRIBUTION_PATH

HOUR_MS = 3_600_000
GIB = 1024 ** 3
#: Ten bins in bytes, as NG drew them for three nodes in the first, third and last.
EDGES = [27245813760, 34125069516.8, 41004325273.6, 47883581030.4, 54762836787.2, 61642092544, 68521348300.8,
         75400604057.6, 82279859814.4, 89159115571.2, 96038371328]
NODES = [("pve-a", 27245813760), ("pve-b", 44000000000), ("pve-c", 96038371328)]


def _spread(bench, fake_ng, *, key: str, unit: str, shortcut: str, edges: list[float],
            nodes: list[tuple[str, float]]) -> Any:
    measure = bench.metric("proxmox", "node", key, "Used", unit)
    start = SAMPLE_NOW_MS - HOUR_MS
    items = [{"item_id": name, "label": name, "hw_type": "proxmox", "subsystem": "node", "parent": "cluster-1",
              "contributed_key": key, "unit": unit, "unit_shortcut": shortcut, "value": value}
             for name, value in nodes]
    counts = [sum(1 for _name, value in nodes if low <= value < high or (index == len(edges) - 2 and value == high))
              for index, (low, high) in enumerate(zip(edges, edges[1:]))]
    fake_ng.add("POST", DISTRIBUTION_PATH, body={"values": "last", "metric": [key],
                                                 "scope": {"kind": "node", "platforms": ["proxmox"]},
                                                 "start": start, "end": SAMPLE_NOW_MS}, response={
        "metadata": {"total": len(nodes), "returned": len(nodes), "interval": 1, "metric": [key],
                     "coverage": [{"platform": "proxmox", "key": key, "items_count": len(nodes)}],
                     "windows": [{"label": "custom", "start": start // 1000, "end": SAMPLE_NOW_MS // 1000}]},
        "items": items,
        "distribution": {"bins_requested": None, "histograms": [{
            "platform": "proxmox", "kind": "node", "key": key, "label": "Used", "unit": unit, "unit_shortcut": shortcut,
            "item_count": len(nodes), "measured_count": len(nodes), "missing_count": 0,
            "bins": [{"lower": low, "upper": high, "count": count, "upper_inclusive": index == len(counts) - 1}
                     for index, (low, high, count) in enumerate(zip(edges, edges[1:], counts))]}]}})
    fake_ng.add("POST", AGGREGATE_PATH, body={"uuids": [name for name, _value in nodes], "metric": [key],
                                              "values": "last", "start": start, "end": SAMPLE_NOW_MS},
                response={"metadata": {"total": len(nodes), "interval": 1},
                          "items": [{**one, "metric": f"{key} [{shortcut}]",
                                     "timeseries": {"2026-09-24T07:55:00.000Z": one["value"]}} for one in items]})
    answer = bench.run("distribution", {"subject": {"scope": {"platform": "proxmox", "kind": "node"}},
                                        "measure_ref": measure, "period": {"kind": "latest"}},
                       sentence="How is memory usage spread across Proxmox nodes?")
    return bench.compose({"kind": "distribution", "result_refs": [answer.refs_out.result_ref]})


def test_the_memory_of_proxmox_nodes_is_spread_over_ranges_said_in_gib(bench, fake_ng):
    message = _spread(bench, fake_ng, key="memused", unit="bytes", shortcut="B", edges=EDGES, nodes=NODES)

    said = message["claims"][0]["text"]
    assert ("1 node (33 %) is at 25.4–31.8 GiB, 1 node (33 %) at 38.2–44.6 GiB and 1 node (33 %) at "
            "83–89.4 GiB") in said
    assert "27245813760" not in said
    # the drawn histogram keeps NG's raw edges; only the words are stepped
    [block] = [one for one in message["blocks"] if one["type"] == "distribution"]
    assert block["config"]["histograms"][0]["bins"][0]["lower"] == 27245813760


def test_counterexample_a_spread_in_percent_is_said_as_before(bench, fake_ng):
    message = _spread(bench, fake_ng, key="memory_percent", unit="percent", shortcut="%",
                      edges=[10, 20, 30], nodes=[("pve-a", 12.5), ("pve-b", 30)])

    assert "1 node (50 %) is at 10–20 % and 1 node (50 %) at 20–30 %" in message["claims"][0]["text"]


def test_a_range_is_said_with_one_unit_when_both_ends_share_its_step_and_with_two_when_they_do_not():
    assert spoken_span(27245813760, 34125069516.8, "B", unit_key="bytes") == "25.4–31.8 GiB"
    assert spoken_span(900 * 1024 ** 2, 1.5 * GIB, "B", unit_key="bytes") == "900 MiB–1.5 GiB"
    # counterexamples: a unit without a ladder says its unit once, and a count says none
    assert spoken_span(10, 20, "%") == "10–20 %"
    assert spoken_span(1, 4, "count") == "1–4"


def test_the_two_sides_of_a_comparison_and_their_change_are_said_in_gib():
    assert spoken_pair(98566537216, 96155639808, "B", unit_key="bytes") == ("91.8 GiB", "89.6 GiB")
    # sides that read alike get the decimals that tell them apart
    assert spoken_pair(GIB, 1074000000, "B", unit_key="bytes") == ("1.0000 GiB", "1.0002 GiB")
    change = delta_of(96155639808, 98566537216, "B", unit_key="bytes")
    assert change["text"] == "+2.25 GiB, +2.5 %" and change["number"] == 98566537216 - 96155639808
    # counterexample: a percent is still a change in percentage points
    assert delta_of(40.0, 71.5, "%", unit_key="percent")["text"] == "+31.5 percentage points"


def test_the_memory_of_two_hosts_is_compared_in_gib_with_its_change(bench, fake_ng):
    first = bench.obj("esxi-03.production.lab.local", "esxi-3", platform="vmware", kind="esxi")
    second = bench.obj("esxi-01.production.lab.local", "esxi-1", platform="vmware", kind="esxi")
    measure = bench.metric("vmware", "esxi", "memory_active", "Active", "bytes")
    start = SAMPLE_NOW_MS - HOUR_MS
    items = [{"item_id": one.item_id, "label": one.name, "hw_type": "vmware", "subsystem": "esxi", "parent": "vc",
              "contributed_key": "memory_active", "unit": "bytes", "unit_shortcut": "B", "value": value}
             for one, value in ((first, 98566537216), (second, 96155639808))]
    fake_ng.add("POST", AGGREGATE_PATH, body={"values": "avg", "metric": ["memory_active"],
                                              "scope": {"kind": "esxi", "platforms": ["vmware"],
                                                        "item_ids": ["esxi-3", "esxi-1"]},
                                              "start": start, "end": SAMPLE_NOW_MS}, response={
        "metadata": {"total": 2, "returned": 2, "interval": 1, "metric": ["memory_active"],
                     "coverage": [{"platform": "vmware", "key": "memory_active", "items_count": 2}],
                     "windows": [{"label": "custom", "start": start // 1000, "end": SAMPLE_NOW_MS // 1000}]},
        "items": items})
    fake_ng.add("POST", "exporter/timeseries", body={"uuids": ["esxi-3", "esxi-1"], "metric": ["memory_active"],
                                                     "start": start // 1000, "end": SAMPLE_NOW_MS // 1000,
                                                     "overrideInterval": 5, "format": "json"},
                response={"metadata": {"start": start // 1000, "end": SAMPLE_NOW_MS // 1000, "interval": 5},
                          "items": [{**one, "metric": "memory_active [B]",
                                     "timeseries": {"2026-09-24T07:55:00.000Z": one["value"]}} for one in items]})
    answer = bench.run("read_metrics", {"subject": {"object_refs": [first.ref, second.ref]}, "measure_ref": measure,
                                        "period": {"kind": "rolling", "rolling": "lastHour"}, "values": "avg"},
                       sentence="compare the average memory of esxi-03 and esxi-01 in the last hour")

    message = bench.compose({"kind": "comparison", "result_refs": [answer.refs_out.result_ref],
                             "row": {"object_ref": first.ref}, "row_b": {"object_ref": second.ref},
                             "measure_ref": measure})

    [claim] = message["claims"]
    assert [side["value"]["text"] for side in claim["sides"]] == ["91.8 GiB", "89.6 GiB"]
    assert claim["delta"]["text"] == "-2.25 GiB, -2.4 %" and "98566537216" not in claim["text"]


def test_the_fullest_bin_of_a_spread_of_bytes_is_said_in_gib(bench):
    spread = bench.result("distribution", {"histograms": []}, shape="distribution")
    picked = {"rule": "bin_with_most", "item_id": None, "object_ref": None, "unit": None, "position": 0,
              "bin_index": 0, "column": "count", "value": 2, "bin": {"lower": EDGES[0], "upper": EDGES[1], "count": 2},
              "group": {"platform": "proxmox", "kind": "node", "unit": "bytes", "unit_shortcut": "B"}}
    result = bench.result("pick_from_result", {"rows": [picked]}, shape="value", rows=1,
                          summary={"derived": {"operation": "bin_count", "from_result": spread.ref},
                                   "rule": "bin_with_most"})

    message = bench.compose({"kind": "count", "subject": {"object_refs": [], "selection_ref": None},
                             "result_refs": [result.ref]})

    assert message["claims"][0]["text"] == "2 objects (in the fullest bin, 25.4-31.8 GiB)."


def test_what_a_pool_holds_now_beside_a_missing_forecast_is_said_in_tib(bench):
    pool = bench.obj("array_total", "nimble-pool-1", platform="nimble", kind="device")
    row = {"item_id": pool.item_id, "object_ref": pool.ref, "name": pool.name, "platform": "nimble", "kind": "device",
           "days_to_90": None, "days_to_100": None, "days_reason": "analyzer_inactive", "has_forecast": False,
           "is_prediction": True, "computed_at": None, "capacity": {"capacity_total": 55440020000000},
           "capacity_said": [{"key": "capacity_total", "label": "Total", "unit": "bytes", "value": 55440020000000}]}
    result = bench.result("capacity_forecast", {"rows": [row], "analyzer_active": False},
                          subject=Subject(object_refs=[pool.ref]))

    message = bench.compose({"kind": "forecast", "subject": {"object_refs": [pool.ref], "selection_ref": None},
                             "result_refs": [result.ref], "row": {"object_ref": pool.ref}})

    said = message["claims"][0]["text"]
    assert "Total 50.4 TiB" in said and "55440020000000" not in said
