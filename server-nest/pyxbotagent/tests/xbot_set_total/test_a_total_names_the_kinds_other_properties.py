"""A set total or its offer is of the property read only and names the kind's other properties by label and key."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import run_turn
from pyxbotagent.testing import ask_request, credentials, tool_ctx, turn_world
from pyxbotagent.tools import identity
from pyxbotagent.tools.measure import SET_TOTAL_OFFER, property_definitions_path
from pyxbotagent.tools.registry import REGISTRY, Registry

from .conftest import esxi_hosts

SCOPE = {"scope": {"platform": "vmware", "kind": "esxi"}}
QUESTION = "How many CPU cores are in VMware ESXi servers?"
#: NG's typed ESXi dictionary: CPU clock in hertz, cores and threads untyped, a flag, a closed list and a moment.
ESXI_DICTIONARY = [
    {"property_name": "cluste_name", "label": "Cluster", "type": None, "unit": None},
    {"property_name": "host_ghz", "label": "CPU total", "type": None, "unit": "hertz", "defaultPrefix": "G"},
    {"property_name": "overallCpuUsage_ghz", "label": "CPU used", "type": None, "unit": "hertz", "defaultPrefix": "G"},
    {"property_name": "hw_numCpuCores", "label": "Cores", "type": None, "unit": None},
    {"property_name": "hw_numCpuThreads", "label": "Threads", "type": None, "unit": None},
    {"property_name": "maintenance", "label": "Maintenance", "type": "boolean", "unit": None},
    {"property_name": "overall_status", "label": "Overall Status", "type": None, "unit": None,
     "allowed_values": [{"value": "green"}, {"value": "yellow"}, {"value": "red"}]},
    {"property_name": "boot_time", "label": "Boot time", "type": "timestamp", "unit": None},
]
HZ = 96_000_000_000
COUNTED = {"hw_numCpuCores": ("Cores", 40, 480), "hw_numCpuThreads": ("Threads", 80, 960)}


@pytest.fixture
def with_offer() -> Registry:
    registry = Registry()
    for name in ("capabilities", "read_properties", "read_metrics"):
        spec = REGISTRY.get(name)
        assert spec is not None
        registry.tool(name)(spec.fn)
    return registry


def _estate(estate) -> None:
    """NG's dictionary on its metadata door and the untyped list door, and three properties of every host."""
    estate.ng.add("GET", "architecture/class/virtualization/hw_type/vmware/subsystem/esxi/properties",
                  params={"typed": "true"}, response=ESXI_DICTIONARY)
    estate.ng.add("GET", property_definitions_path("vmware", "esxi"),
                  response=[{"property_name": row["property_name"], "label": row["label"]} for row in ESXI_DICTIONARY])
    # capabilities also reads the kind's metrics to see whether the word names one of them
    estate.ng.add("GET", "architecture/class/virtualization/hw_type/vmware/subsystem/esxi/metrics", response=[])
    estate.configuration("host_ghz", {host["item_id"]: HZ for host in esxi_hosts()}, label="CPU total", unit="hertz")
    for key, (label, each, _total) in COUNTED.items():
        estate.configuration(key, {host["item_id"]: each for host in esxi_hosts()}, label=label)


def _last(request: dict[str, Any]) -> dict[str, Any]:
    return json.loads(request["messages"][-1]["content"])


def _ref_labelled(request: dict[str, Any], label: str) -> str:
    """The ref capabilities offered for a label, as the model reads it off the offer."""
    offered = _last(request)["extras"]["measures"]
    return next(one["ref"] for one in offered if one["label"] == label)


def _key_labelled(request: dict[str, Any], label: str) -> str:
    """The key of the kind's other property NG labels so, as the model reads it beside the offer."""
    named = _last(request)["summary"]["other_properties"]
    return next(key for key, said in named.items() if said == label)


def _run(runtime, registry, steps):
    adapter = ScriptedAdapter(steps, language="en")
    request = ask_request(QUESTION, credentials=credentials(model=turn_world.model_config()))
    return run_turn(request, runtime, adapter_factory=lambda choice: adapter, registry=registry, environ={}), adapter


@pytest.mark.parametrize("label", ["Cores", "Threads"])
def test_the_cpu_total_read_of_the_cores_turn_names_the_property_that_counts_them(runtime, with_offer, labelled,
                                                                                   estate, label):
    # the calls of the cores turn: capabilities 'cpu' over the kind's properties, CPU total read without a total
    _estate(estate)
    key = next(one for one, said in COUNTED.items() if said[0] == label)
    steps = [
        tool_calls(("capabilities", {"scope": SCOPE["scope"], "kind_of": "properties", "query": "cpu"})),
        lambda request: tool_calls(("read_properties", {"subject": SCOPE,
                                                        "property_refs": [_ref_labelled(request, "CPU total")]})),
        lambda request: tool_calls(("read_properties", {"subject": SCOPE,
                                                        "properties": [_key_labelled(request, label)],
                                                        "set_aggregate": "sum"})),
        lambda request: tool_calls(("compose_answer", {"claims": [
            {"kind": "value", "result_refs": [_last(request)["refs_out"]["result_ref"]]}], "language": "en"})),
    ]
    message, model = _run(runtime, with_offer, steps)

    offered = _last(model.requests[2])["summary"]
    assert offered["set_total"] == SET_TOTAL_OFFER
    assert offered["total_of"].startswith("CPU total (host_ghz) only.")
    assert offered["other_properties"]["hw_numCpuCores"] == "Cores"
    assert offered["other_properties"]["hw_numCpuThreads"] == "Threads"
    assert "host_ghz" not in offered["other_properties"]
    read = _last(model.requests[3])["summary"]
    assert read["properties"] == [key] and read["set"]["value"] == COUNTED[key][2]
    [total] = message["claims"]
    assert total["kind"] == "value" and total["verification"]["passed"]
    assert total["value"]["number"] == COUNTED[key][2] and "Hz" not in total["text"]


def test_a_total_read_says_it_is_of_its_property_only_and_names_the_others(bench, estate):
    _estate(estate)
    outcome = bench.run("read_properties", {"subject": SCOPE, "properties": ["host_ghz"], "set_aggregate": "sum"},
                        sentence=QUESTION)
    summary = outcome.answer.summary
    assert summary["set"]["value"] == 12 * HZ and "set_total" not in summary
    assert summary["total_of"].startswith("CPU total (host_ghz) only.")
    assert {"hw_numCpuCores": "Cores", "hw_numCpuThreads": "Threads"}.items() <= summary["other_properties"].items()


def test_counterexample_what_ngs_dictionary_types_as_no_amount_is_not_named(bench, estate):
    # the metadata door, held from an earlier call, carries NG's types; a flag, a closed list or a moment is no amount
    _estate(estate)
    identity.ng_metadata(tool_ctx(call=bench.ctx, catalog=bench.catalog, clock=bench.clock),
                         bench.ng).view.properties("vmware", "esxi")
    outcome = bench.run("read_properties", {"subject": SCOPE, "properties": ["hw_numCpuCores"]}, sentence=QUESTION)
    named = outcome.answer.summary["other_properties"]
    assert set(named) == {"cluste_name", "host_ghz", "overallCpuUsage_ghz", "hw_numCpuThreads"}


@pytest.mark.parametrize("key, label, value, hosts", [("cluste_name", "Cluster", "Production", 12),
                                                      ("overallCpuUsage_ghz", "CPU used", 20_000_000_000, 1)])
def test_counterexample_words_or_one_object_name_nothing_more(bench, estate, key, label, value, hosts):
    _estate(estate)
    chosen = esxi_hosts()[:hosts]
    estate.configuration(key, {host["item_id"]: value for host in chosen}, label=label, hosts=chosen)
    read = bench.run("read_properties", {"subject": SCOPE, "properties": [key]}, sentence=QUESTION)
    assert read.ok and not {"set_total", "total_of", "other_properties"} & set(read.answer.summary)


def test_counterexample_definitions_nothing_holds_are_not_asked_of_ng_for_a_ref_read(bench, estate):
    # a property ref from an earlier turn, with no dictionary held: the total still says whose it is, NG is not asked
    _estate(estate)
    first = bench.run("read_properties", {"subject": SCOPE, "properties": ["hw_numCpuCores"]}, sentence=QUESTION)
    ref = first.answer.summary["property_refs"][0]["ref"]
    before = len(bench.ng.requests)
    again = bench.run("read_properties", {"subject": SCOPE, "property_refs": [ref], "set_aggregate": "sum"},
                      sentence=QUESTION)
    asked = [path for _method, path, _body in bench.ng.requests[before:]]
    assert property_definitions_path("vmware", "esxi") not in asked
    assert again.answer.summary["total_of"] == "Cores (hw_numCpuCores) only."
    assert "other_properties" not in again.answer.summary


def _offered_ref(outcome, label: str) -> str:
    return next(one["ref"] for one in outcome.answer.extras["measures"] if one["label"] == label)


def test_the_threads_follow_up_read_by_the_set_names_the_cores_and_its_total_is_960(bench, estate):
    # the calls of the threads turn: capabilities 'thread', Threads read by the set the cores turn made, no total
    _estate(estate)
    bench.ng.add("GET", "architecture/class/virtualization/hw_type/vmware/subsystem/esxi/metrics", response=[])
    cpu = bench.run("capabilities", {"scope": SCOPE["scope"], "kind_of": "properties", "query": "cpu"},
                    sentence=QUESTION)
    first = bench.run("read_properties", {"subject": SCOPE, "property_refs": [_offered_ref(cpu, "CPU total")]},
                      sentence=QUESTION)
    held = {"selection_ref": first.answer.refs_out.selection_ref}
    offer = bench.run("capabilities", {"scope": SCOPE["scope"], "query": "thread"}, sentence="and how many threads?")
    threads = _offered_ref(offer, "Threads")
    read = bench.run("read_properties", {"subject": held, "property_refs": [threads]}, sentence="and how many threads?")
    summary = read.answer.summary
    assert summary["set_total"] == SET_TOTAL_OFFER
    assert summary["total_of"].startswith("Threads (hw_numCpuThreads) only.")
    assert summary["other_properties"]["hw_numCpuCores"] == "Cores"
    assert "hw_numCpuThreads" not in summary["other_properties"]
    total = bench.run("read_properties", {"subject": held, "property_refs": [threads], "set_aggregate": "sum"},
                      sentence="and how many threads?")
    assert total.answer.summary["set"]["value"] == 960
    message = bench.compose({"kind": "value", "result_refs": [total.answer.refs_out.result_ref]})
    assert [claim["text"] for claim in message["claims"]] == [
        "Threads across 12 VMware ESXis: total 960 (12 of 12 have a value)."]
