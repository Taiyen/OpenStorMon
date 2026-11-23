"""The answer check passes only the asked operation over the asked quantity for the asked set."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose import coverage_gaps
from pyxbotagent.compose.asked import asked_of
from pyxbotagent.core import schemas

from .conftest import ESXI, SCOPE

QUESTION = "How many CPU cores are in VMware ESXi servers?"


def _total(quantity: str | None, about: list[str] | None = None, form: str = "total") -> list[dict[str, Any]]:
    return [{"form": form, "about": about or [], **({"quantity": quantity} if quantity else {})}]


def _read(bench, name: str, args: dict[str, Any]):
    outcome = bench.run(name, args, sentence=QUESTION)
    assert outcome.ok, outcome.refusal
    return outcome.answer


def _metric_ref(bench, label: str, unit: str) -> str:
    offer = _read(bench, "capabilities", {"scope": ESXI, "query": "cpu"})
    return next(one["ref"] for one in offer.extras["measures"] if one["label"] == label and one["unit"] == unit)


def _gaps(bench, draft: dict[str, Any], asked: list[dict[str, Any]]):
    composed, env, message = bench.compose(draft, asked=asked)
    return coverage_gaps(composed, env), message


def _property_total(bench, key: str):
    return _read(bench, "read_properties", {"subject": SCOPE, "properties": [key], "set_aggregate": "sum"})


def test_the_cpu_total_in_ghz_is_no_answer_to_how_many_cores_and_the_gap_names_the_cores(bench, estate):
    estate.esxi()
    _read(bench, "capabilities", {"scope": ESXI, "kind_of": "properties", "query": "cpu"})
    read = _property_total(bench, "host_ghz")
    gaps, message = _gaps(bench, {"kind": "value", "result_refs": [read.refs_out.result_ref]},
                          _total("CPU cores", [read.refs_out.selection_ref]))
    assert "THz" in message["claims"][0]["text"]
    [gap] = gaps
    assert gap.form == "total" and "CPU total (host_ghz)" in gap.told
    assert "Cores (read_properties properties [hw_numCpuCores])" in gap.told and "set_aggregate sum" in gap.told
    assert gap.said == "What is shown is CPU total, not CPU cores."


def test_counterexample_the_total_of_the_cores_answers_it(bench, estate):
    estate.esxi()
    _read(bench, "capabilities", {"scope": ESXI, "kind_of": "properties", "query": "cpu"})
    read = _property_total(bench, "hw_numCpuCores")
    gaps, message = _gaps(bench, {"kind": "value", "result_refs": [read.refs_out.result_ref]},
                          _total("CPU cores", [read.refs_out.selection_ref]))
    assert gaps == []
    assert message["claims"][0]["text"] == "Cores across 12 VMware ESXis: total 480 (12 of 12 have a value)."


def test_the_cores_metric_total_is_no_answer_to_how_many_threads(bench, estate):
    # the sum of the CPU total metric in cores, drafted for the threads question
    estate.esxi()
    ref = _metric_ref(bench, "Total", "cpu_core")
    read = _read(bench, "read_metrics", {"subject": SCOPE, "measure_ref": ref, "period": {"kind": "latest"},
                                         "set_aggregate": "sum"})
    gaps, _message = _gaps(bench, {"kind": "value", "result_refs": [read.refs_out.result_ref]},
                           _total("CPU threads"))
    [gap] = gaps
    assert "Threads (read_properties properties [hw_numCpuThreads])" in gap.told
    # the same total answers the cores question: it counts cores too
    gaps, _message = _gaps(bench, {"kind": "value", "result_refs": [read.refs_out.result_ref]}, _total("CPU cores"))
    assert gaps == []


def test_a_count_of_the_hosts_never_stands_for_their_cores(bench, estate):
    # a count over the per-host listing of the metric, drafted for the cores question
    estate.esxi()
    ref = _metric_ref(bench, "Total", "cpu_core")
    listing = _read(bench, "read_metrics", {"subject": SCOPE, "measure_ref": ref, "period": {"kind": "latest"}})
    draft = {"kind": "count", "result_refs": [listing.refs_out.result_ref]}
    [gap] = _gaps(bench, draft, _total("CPU cores"))[0]
    assert gap.said == "What is shown is a count of the objects, not CPU cores."
    [gap] = _gaps(bench, draft, _total("cores", form="count"))[0]
    assert "hw_numCpuCores" in gap.told


def test_a_table_of_the_threads_is_no_total_of_them(bench, estate):
    # Threads read without a total, drafted as a property table
    estate.esxi()
    _read(bench, "capabilities", {"scope": ESXI, "query": "thread"})
    read = _read(bench, "read_properties", {"subject": SCOPE, "properties": ["hw_numCpuThreads"]})
    [gap] = _gaps(bench, {"kind": "property", "result_refs": [read.refs_out.result_ref]}, _total("threads"))[0]
    assert gap.told.startswith("no draft gives the total of threads over")
    assert gap.told.endswith("NG says 'threads' as Threads (read_properties properties [hw_numCpuThreads])")
    assert gap.said == "The total of threads is not given here."


def test_counterexample_a_quantity_no_measure_says_is_not_judged(bench, estate):
    estate.esxi()
    read = _property_total(bench, "hw_numCpuCores")
    gaps, _message = _gaps(bench, {"kind": "value", "result_refs": [read.refs_out.result_ref]},
                           _total("processing power"))
    assert gaps == []


def test_counterexample_a_count_of_the_kind_the_quantity_names_answers_a_count(bench, estate):
    estate.esxi()
    ref = _metric_ref(bench, "Total", "cpu_core")
    listing = _read(bench, "read_metrics", {"subject": SCOPE, "measure_ref": ref, "period": {"kind": "latest"}})
    gaps, _message = _gaps(bench, {"kind": "count", "result_refs": [listing.refs_out.result_ref]},
                           _total("ESXi hosts", form="count"))
    assert gaps == []


def test_a_property_table_over_the_set_names_which_ones(bench, estate):
    estate.esxi()
    read = _read(bench, "read_properties", {"subject": SCOPE, "properties": ["hw_numCpuCores"]})
    gaps, message = _gaps(bench, {"kind": "property", "result_refs": [read.refs_out.result_ref]},
                          [{"form": "which", "about": [read.refs_out.selection_ref]}])
    assert [block["type"] for block in message["blocks"]] == ["table"] and gaps == []


def test_the_ask_carries_its_operation_quantity_and_set_through_the_public_schema():
    asked = [{"form": "total", "about": ["s_1"], "quantity": "CPU cores"}]
    call = {"claims": [{"kind": "value", "result_refs": ["r_1"]}], "asked": asked, "language": "en"}
    assert schemas.errors(call, schemas.tool_input_ref("compose_answer")) == []
    assert asked_of(asked) == asked
    assert asked_of([{"form": "total", "about": [], "quantity": "  "}]) == [{"form": "total", "about": []}]
