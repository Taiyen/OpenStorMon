"""A draft over a set total the answer already says is still checked; only a true repeat of it adds nothing."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls

from .conftest import GIB, esxi_hosts

CORES = "hw_numCpuCores"
MEMORY = "host_memorySize_gb"
SCOPE = {"scope": {"platform": "vmware", "kind": "esxi"}}
OTHER_SET = {"selection_ref": "s_9"}
CPU = "CPU total across 12 VMware ESXis right now: total 480 CPU core (12 of 12 have a value)."
HOST_CORES = "Cores across 12 VMware ESXis: total 480 (12 of 12 have a value)."
HOST_MEMORY = "Memory total across 12 VMware ESXis: total 3 TiB (12 of 12 have a value)."


def _rows(value: float, unit: str) -> list[dict[str, Any]]:
    """Rows as read_metrics keeps them, with NG's labels written beside the keys."""
    return [{"item_id": host["item_id"], "object_ref": None, "name": host["label"], "platform": "vmware",
             "platform_label": "VMware", "kind": "esxi", "kind_label": "ESXi", "parent": host["parent"],
             "unit": unit, "value": value, "text": f"{value:g} {unit}"} for host in esxi_hosts()]


def _metric_reads(bench) -> tuple[str, str, str]:
    """CPU total and memory total of the ESXi kind, each read with its total: the CPU read, its metric, the other."""
    cpu = {"label": "esxi", "value": 480.0, "unit": "CPU core", "text": "480 CPU core", "items_count": 12,
           "items_dropped": {"acl": 0, "no_data": 0}, "mode": "sum"}
    result, metric = bench.metric_total(_rows(40.0, "CPU core"), cpu, key="cpu_total_cores", label="Total",
                                        unit="cpu_core", period={"kind": "latest"})
    memory = {"label": "esxi", "value": 3072.0, "unit": "GB", "text": "3072 GB", "items_count": 12,
              "items_dropped": {"acl": 0, "no_data": 0}, "mode": "sum"}
    _read, other = bench.metric_total(_rows(256.0, "GB"), memory, key="mem_total", label="Memory total", unit="GB",
                                      period={"kind": "latest"})
    return result, metric, other


def _property_reads(bench, estate) -> tuple[Any, Any]:
    """Cores and memory of every ESXi host, each read with its total."""
    estate.definitions().configuration(CORES, {host["item_id"]: 40 for host in esxi_hosts()})
    estate.configuration(MEMORY, {host["item_id"]: 256 * GIB for host in esxi_hosts()}, unit="bytes")
    cores = bench.run("read_properties", {"subject": SCOPE, "properties": [CORES], "set_aggregate": "sum"})
    memory = bench.run("read_properties", {"subject": SCOPE, "properties": [MEMORY], "set_aggregate": "sum"})
    assert cores.ok and memory.ok, (cores.to_json(), memory.to_json())
    return cores.answer.refs_out, memory.answer.refs_out


def _told(message: dict[str, Any]) -> list[tuple[str, bool]]:
    return [(claim["kind"], claim["verification"]["passed"]) for claim in message["claims"]]


@pytest.mark.parametrize("second, rule", [
    ({"kind": "value", "measure_ref": "other"}, "R-MEASURE"),
    ({"kind": "value", "subject": OTHER_SET}, "R-SUBJECT"),
    ({"kind": "count", "subject": OTHER_SET}, "R-SUBJECT"),
])
def test_a_metric_draft_after_the_total_that_names_another_measure_or_set_fails(bench, second, rule):
    result, metric, other = _metric_reads(bench)
    draft = {**second, "result_refs": [result]}
    if draft.get("measure_ref") == "other":
        draft["measure_ref"] = other
    message = bench.compose({"kind": "value", "result_refs": [result], "measure_ref": metric}, draft)

    assert _told(message) == [("value", True), ("unavailable", False)]
    assert message["claims"][0]["text"] == CPU
    assert message["claims"][1]["verification"]["rule"] == rule


@pytest.mark.parametrize("second, rule", [
    ({"kind": "value", "measure_ref": "memory"}, "R-MEASURE"),
    ({"kind": "value", "subject": OTHER_SET}, "R-SUBJECT"),
    ({"kind": "count", "subject": OTHER_SET}, "R-SUBJECT"),
    ({"kind": "count", "measure_ref": "memory"}, "R-MEASURE"),
])
def test_a_property_draft_after_the_total_that_names_another_property_or_set_fails(bench, estate, second, rule):
    cores, memory = _property_reads(bench, estate)
    draft = {**second, "result_refs": [cores.result_ref]}
    if draft.get("measure_ref") == "memory":
        draft["measure_ref"] = memory.measure_refs[0].ref
    message = bench.compose({"kind": "value", "result_refs": [cores.result_ref]}, draft)

    assert _told(message) == [("value", True), ("unavailable", False)]
    assert message["claims"][0]["text"] == HOST_CORES
    assert message["claims"][1]["verification"]["rule"] == rule


@pytest.mark.parametrize("hint", [{"subject": OTHER_SET}, {"measure_ref": "memory"}])
def test_a_count_alone_naming_another_set_or_property_is_not_answered_by_this_total(bench, estate, hint):
    cores, memory = _property_reads(bench, estate)
    draft = {"kind": "count", "result_refs": [cores.result_ref], **hint}
    if draft.get("measure_ref") == "memory":
        draft["measure_ref"] = memory.measure_refs[0].ref
    message = bench.compose(draft)

    assert _told(message) == [("unavailable", False)]
    assert "480" not in message["claims"][0]["text"]
    assert not [block for block in message["blocks"] if block["type"] == "value"]


def test_the_memory_half_drafted_on_the_cores_read_is_put_right_and_both_totals_are_said(ask, estate):
    estate.definitions().configuration(CORES, {host["item_id"]: 40 for host in esxi_hosts()})
    estate.configuration(MEMORY, {host["item_id"]: 256 * GIB for host in esxi_hosts()}, unit="bytes")
    read = [tool_calls(("read_properties", {"subject": SCOPE, "properties": [name], "set_aggregate": "sum"}))
            for name in (CORES, MEMORY)]
    cores = {"kind": "value", "result_refs": ["r_1"]}
    wrong = tool_calls(("compose_answer", {"claims": [cores, {**cores, "measure_ref": "p_2"}], "language": "en"}))
    right = tool_calls(("compose_answer", {"claims": [cores, {"kind": "value", "result_refs": ["r_2"]}],
                                           "language": "en"}))
    message, model = ask("How many cores and how much memory do the VMware ESXi hosts have in total?",
                         [*read, wrong, right])

    assert len(model.requests) == 4, "the failed memory draft is handed back to the model to put right"
    assert [claim["text"] for claim in message["claims"]] == [HOST_CORES, HOST_MEMORY]
    assert all(passed for _kind, passed in _told(message))


def test_counterexample_a_metric_total_drafted_twice_is_said_once(bench):
    result, metric, _other = _metric_reads(bench)
    message = bench.compose({"kind": "value", "result_refs": [result], "measure_ref": metric},
                            {"kind": "value", "result_refs": [result]},
                            {"kind": "value", "result_refs": [result], "measure_ref": metric})
    assert _told(message) == [("value", True)] and message["claims"][0]["text"] == CPU


@pytest.mark.parametrize("second", [
    {"kind": "value"},
    {"kind": "value", "measure_ref": "own"},
    {"kind": "value", "subject": "own"},
    {"kind": "count", "subject": "own"},
])
def test_counterexample_a_property_total_drafted_again_on_its_own_set_and_property_is_said_once(bench, estate,
                                                                                              second):
    cores, _memory = _property_reads(bench, estate)
    draft = {**second, "result_refs": [cores.result_ref]}
    if draft.get("measure_ref") == "own":
        draft["measure_ref"] = cores.measure_refs[0].ref
    if draft.get("subject") == "own":
        draft["subject"] = {"selection_ref": cores.selection_ref}
    message = bench.compose({"kind": "value", "result_refs": [cores.result_ref]}, draft)
    assert _told(message) == [("value", True)] and message["claims"][0]["text"] == HOST_CORES
