"""read_properties takes set_aggregate like read_metrics, and offers it where there is something to add up."""

from __future__ import annotations

import pytest

from pyxbotagent.agent.prompt import offered_tools, tool_schemas
from pyxbotagent.agent.runner import default_registry
from pyxbotagent.core import schemas
from pyxbotagent.tools.measure import SET_TOTAL_OFFER

from .conftest import esxi_hosts

SCOPE = {"scope": {"platform": "vmware", "kind": "esxi"}}


@pytest.mark.parametrize("mode", ["sum", "avg", "min", "max", None])
def test_the_signature_takes_the_totals_read_metrics_takes(mode):
    ref = schemas.tool_input_ref("read_properties")
    assert schemas.is_valid({"subject": SCOPE, "properties": ["hw_numCpuCores"], "set_aggregate": mode}, ref)
    metrics = schemas.inline(schemas.tool_input_ref("read_metrics"))["properties"]["set_aggregate"]
    properties = schemas.inline(ref)["properties"]["set_aggregate"]
    assert properties["anyOf"] == metrics["anyOf"]


def test_counterexample_a_total_the_signature_does_not_name_is_refused():
    ref = schemas.tool_input_ref("read_properties")
    assert not schemas.is_valid({"subject": SCOPE, "properties": ["hw_numCpuCores"], "set_aggregate": "total"}, ref)


def test_the_model_is_shown_the_total_and_what_it_is_for():
    registry = default_registry()
    [tool] = [one for one in tool_schemas(registry, offered_tools(registry)) if one.get("name") == "read_properties"]
    said = tool["parameters"]["properties"]["set_aggregate"]["description"]
    assert "sum for how many or how much in all" in said


def _read(bench, estate, name: str, values: dict, *, total: str | None = None, hosts=None, unit=None, label=None):
    estate.definitions().configuration(name, values, hosts=hosts, unit=unit, label=label)
    args = {"subject": SCOPE, "properties": [name], **({"set_aggregate": total} if total else {})}
    return bench.run("read_properties", args, sentence="How many CPU cores are in VMware ESXi servers?")


def test_a_read_of_one_number_per_host_without_a_total_says_it_can_be_read(bench, estate):
    outcome = _read(bench, estate, "hw_numCpuCores", {host["item_id"]: 40 for host in esxi_hosts()})
    assert outcome.ok and outcome.answer.summary["set_total"] == SET_TOTAL_OFFER
    assert "set" not in outcome.answer.summary


@pytest.mark.parametrize("name, value, hosts", [
    ("hw_cpuModel", "Intel(R) Xeon(R) Gold 6338 CPU @ 2.00GHz", None),   # words: nothing to add up
    ("hw_numCpuCores", 40, 1),                                           # one host: its value is the answer
])
def test_counterexample_nothing_is_offered_where_there_is_nothing_to_add_up(bench, estate, name, value, hosts):
    chosen = esxi_hosts()[:hosts] if hosts else esxi_hosts()
    outcome = _read(bench, estate, name, {host["item_id"]: value for host in chosen}, hosts=chosen)
    assert outcome.ok and "set_total" not in outcome.answer.summary


def test_counterexample_a_read_asked_for_its_total_offers_nothing_more(bench, estate):
    outcome = _read(bench, estate, "hw_numCpuCores", {host["item_id"]: 40 for host in esxi_hosts()}, total="sum")
    assert outcome.ok and "set_total" not in outcome.answer.summary and outcome.answer.summary["set"]["value"] == 480


def test_counterexample_a_moment_in_time_is_never_added_up(bench, estate):
    hosts = esxi_hosts()[:2]
    estate.definitions()
    rows = [{"item_id": host["item_id"], "label": host["label"], "hw_type": "vmware", "subsystem": "esxi",
             "parent": host["parent"], "configuration": {"hw_numCpuCores": {
                 "raw": "1790236800", "value": 1790236800, "unit": None, "type": "timestamp", "label": "Cores"}}}
            for host in hosts]
    for subject in ({"subsystem": "esxi", "hw_type": "vmware"},
                    {"subsystem": "esxi", "hw_type": "vmware", "class": "virtualization"}):
        bench.ng.add("POST", "exporter/configuration", body={"subject": subject, "typed": True,
                                                              "properties": ["hw_numCpuCores"]}, response=rows)
    outcome = bench.run("read_properties", {"subject": SCOPE, "properties": ["hw_numCpuCores"],
                                            "set_aggregate": "sum"})
    assert outcome.refusal is not None and outcome.refusal.code == "malformed_request"
    assert "moment in time" in outcome.refusal.message
