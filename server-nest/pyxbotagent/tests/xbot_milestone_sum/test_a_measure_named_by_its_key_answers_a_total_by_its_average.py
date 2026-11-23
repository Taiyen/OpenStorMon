"""A measure that does not add up, named by the words of its key and not its label, answers a total by its average."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.compose import coverage_gaps

from . import conftest
from .conftest import ESXI, ESXI_METRICS, ESXI_PROPERTIES, SCOPE

LATEST = {"kind": "latest"}
QUESTION = "What is the total CPU utilization of the ESXi hosts?"
MEMORY = "How much memory do all VMware ESXi servers have in total?"
AVERAGE = "CPU % across 12 VMware ESXis right now: average 37.5 % (12 of 12 have a value)."
MEMORY_TOTAL = "Memory total across 12 VMware ESXis: total 3 TiB (12 of 12 have a value)."
#: A memory percent shaped as NG defines CPU %: its key says memory, its label only 'Usage'.
MEMORY_PERCENT = ("memory_utilization_percent", "Usage", "percent", "%", "Memory %")


@pytest.fixture
def usage(monkeypatch, estate):
    monkeypatch.setitem(conftest.SAMPLES, "cpu_utilization_percent", (37.5, "percent", "%"))
    estate.esxi()
    return estate


@pytest.fixture
def memory_percent(monkeypatch, estate):
    monkeypatch.setitem(conftest.SAMPLES, MEMORY_PERCENT[0], (60.0, "percent", "%"))
    estate.dictionary("esxi", ESXI_PROPERTIES, ESXI_METRICS + [MEMORY_PERCENT])
    labels = {key: label for key, label, _unit in ESXI_PROPERTIES}
    for key, (each, unit) in conftest.EACH.items():
        estate.configuration(key, labels[key], unit, {host["item_id"]: each for host in conftest.esxi_hosts()})
    return estate


def _last(request: dict[str, Any]) -> dict[str, Any]:
    return json.loads(request["messages"][-1]["content"])


def _percent(extras: dict[str, Any]) -> str:
    return next(one["ref"] for one in extras["measures"] if one["unit"] == "percent" and one["label"] == "Usage")


def _total(selection: str, quantity: str) -> list[dict[str, Any]]:
    return [{"form": "total", "about": [selection], "quantity": quantity}]


def _partial(message: dict[str, Any]) -> list[str]:
    return [badge["text"] for block in message["blocks"] for badge in block.get("badges") or []
            if badge["kind"] == "partial"]


def _averaged(bench, query: str, sentence: str) -> Any:
    percent = _percent(bench.run("capabilities", {"scope": ESXI, "query": query}, sentence=sentence).answer.extras)
    return bench.run("read_metrics", {"subject": SCOPE, "measure_ref": percent, "period": LATEST,
                                      "set_aggregate": "avg"}, sentence=sentence).answer


def test_the_average_of_the_percent_answers_a_total_of_cpu_utilization(bench, usage):
    mean = _averaged(bench, "cpu utilization", QUESTION)
    composed, env, message = bench.compose({"kind": "value", "result_refs": [mean.refs_out.result_ref]},
                                           asked=_total(mean.refs_out.selection_ref, "CPU utilization"))
    gaps = coverage_gaps(composed, env)
    assert not any("set_aggregate sum" in gap.told for gap in gaps), [gap.told for gap in gaps]
    assert gaps == [] and message["claims"][0]["text"] == AVERAGE


def test_a_ranking_of_the_percent_under_a_total_of_cpu_utilization_is_told_to_its_average(bench, usage):
    percent = _percent(bench.run("capabilities", {"scope": ESXI, "query": "cpu utilization"},
                                 sentence=QUESTION).answer.extras)
    ranking = bench.run("read_metrics", {"subject": SCOPE, "measure_ref": percent, "period": LATEST,
                                         "ordering": {"direction": "desc", "limit": 12}}, sentence=QUESTION).answer
    composed, env, _message = bench.compose({"kind": "ranking", "result_refs": [ranking.refs_out.result_ref]},
                                            asked=_total(ranking.refs_out.selection_ref, "CPU utilization"))
    [gap] = coverage_gaps(composed, env)
    assert f"Usage in % (read_metrics measure_ref {percent}) does not add up over objects" in gap.told
    assert "set_aggregate avg" in gap.told and "set_aggregate sum" not in gap.told, gap.told


def test_the_total_cpu_utilization_turn_ends_in_the_average_without_a_badge(ask, usage):
    def avg(request: dict[str, Any]) -> dict[str, Any]:
        return tool_calls(("read_metrics", {"subject": SCOPE, "measure_ref": _percent(_last(request)["extras"]),
                                            "period": LATEST, "set_aggregate": "avg"}))

    def draft(request: dict[str, Any]) -> dict[str, Any]:
        made = _last(request)["refs_out"]
        return tool_calls(("compose_answer", {"claims": [{"kind": "value", "result_refs": [made["result_ref"]]}],
                                              "asked": _total(made["selection_ref"], "CPU utilization"),
                                              "language": "en"}))

    message, model = ask(QUESTION, [tool_calls(("capabilities", {"scope": ESXI, "query": "cpu utilization"})), avg,
                                    draft])
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["text"] == AVERAGE
    assert not _partial(message) and len(model.requests) == 3, (_partial(message), len(model.requests))


def test_counterexample_the_average_of_the_percent_is_no_total_of_cpu_cores(bench, usage):
    bench.run("capabilities", {"scope": ESXI, "query": "cpu cores"}, sentence="How many CPU cores?")
    mean = _averaged(bench, "cpu utilization", QUESTION)
    composed, env, _message = bench.compose({"kind": "value", "result_refs": [mean.refs_out.result_ref]},
                                            asked=_total(mean.refs_out.selection_ref, "CPU cores"))
    [gap] = coverage_gaps(composed, env)
    assert gap.said == "The total of CPU cores is not given here."
    assert "Cores (read_properties properties [hw_numCpuCores])" in gap.told
    assert "set_aggregate avg" not in gap.told, gap.told


def test_counterexample_a_percent_whose_key_only_says_memory_is_no_total_of_the_memory(bench, memory_percent):
    percent = next(one["ref"] for one in bench.run("capabilities", {"scope": ESXI, "query": "memory"},
                                                   sentence=MEMORY).answer.extras["measures"]
                   if one["unit"] == "percent")
    mean = bench.run("read_metrics", {"subject": SCOPE, "measure_ref": percent, "period": LATEST,
                                      "set_aggregate": "avg"}, sentence=MEMORY).answer
    composed, env, _message = bench.compose({"kind": "value", "result_refs": [mean.refs_out.result_ref]},
                                            asked=_total(mean.refs_out.selection_ref, "memory"))
    [gap] = coverage_gaps(composed, env)
    assert gap.said == "The total of memory is not given here."
    assert "Memory total (read_properties properties [host_memorySize_gb])" in gap.told
    assert "set_aggregate sum" in gap.told and "set_aggregate avg" not in gap.told, gap.told


def test_counterexample_the_memory_turn_sent_from_the_percent_ends_in_the_memory_total(ask, memory_percent):
    def avg(request: dict[str, Any]) -> dict[str, Any]:
        percent = next(one["ref"] for one in _last(request)["extras"]["measures"] if one["unit"] == "percent")
        return tool_calls(("read_metrics", {"subject": SCOPE, "measure_ref": percent, "period": LATEST,
                                            "set_aggregate": "avg"}))

    def draft(request: dict[str, Any]) -> dict[str, Any]:
        made = _last(request)["refs_out"]
        return tool_calls(("compose_answer", {"claims": [{"kind": "value", "result_refs": [made["result_ref"]]}],
                                              "asked": _total(made["selection_ref"] or "s_1", "memory"),
                                              "language": "en"}))

    summed = tool_calls(("read_properties", {"subject": SCOPE, "properties": ["host_memorySize_gb"],
                                             "set_aggregate": "sum"}))
    message, model = ask(MEMORY, [tool_calls(("capabilities", {"scope": ESXI, "query": "memory"})), avg, draft,
                                  summed, draft])
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["text"] == MEMORY_TOTAL
    assert "%" not in claim["text"] and not _partial(message) and len(model.requests) == 5
