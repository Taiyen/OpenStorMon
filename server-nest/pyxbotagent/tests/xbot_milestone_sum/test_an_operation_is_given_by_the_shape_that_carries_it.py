"""An operation is given by any passed part over the asked objects that carries the measure in that shape."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.compose import coverage_gaps
from pyxbotagent.compose.asked import asked_of
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing.fake_ng import normalize_path
from pyxbotagent.tools.measure import DISTRIBUTION_PATH

from .conftest import CONFIGURATION, ESXI, SCOPE, _typed, esxi_hosts

ONE_HOST = "How many CPU cores does esxi-01 have?"
TODAY = {"kind": "calendar", "calendar": "today"}


def _read(bench, name: str, args: dict[str, Any], sentence: str):
    outcome = bench.run(name, args, sentence=sentence)
    assert outcome.ok, outcome.refusal
    return outcome.answer


def _gaps(bench, draft: dict[str, Any], asked: list[dict[str, Any]]):
    composed, env, message = bench.compose(draft, asked=asked)
    assert all(claim["verification"]["passed"] for claim in message["claims"]), message["claims"]
    # the check runs over the operation as asked, not over an ask it dropped
    assert asked_of(asked, env) == asked
    return coverage_gaps(composed, env)


def _one_host(bench, fake_ng, key: str, label: str, value: Any, unit: str | None = None):
    host = esxi_hosts()[0]
    ref = bench.store.allocate_ref(bench.ctx, "o")
    bench.store.put_object_ref(bench.ctx, ObjectRef(
        ref=ref, item_id=host["item_id"], class_="virtualization", platform="vmware", kind="esxi",
        name=host["label"], verified_by="search", verified_at=1, status="determined", candidates_found=1,
        origin=Origin(turn_seq=1, how="named", phrase="esxi-01")))
    fake_ng.add("POST", CONFIGURATION, body={"uuids": [host["item_id"]], "typed": True, "properties": [key]},
                response=[{"item_id": host["item_id"], "label": host["label"], "hw_type": "vmware",
                           "subsystem": "esxi", "parent": host["parent"],
                           "configuration": {key: _typed(value, label, unit)}}])
    read = _read(bench, "read_properties", {"subject": {"object_refs": [ref]}, "properties": [key]}, ONE_HOST)
    return ref, {"kind": "property", "result_refs": [read.refs_out.result_ref], "subject": {"object_refs": [ref]}}


@pytest.mark.parametrize("form", ["total", "value"])
def test_the_cores_of_one_host_are_its_total(bench, estate, fake_ng, form):
    estate.esxi()
    ref, draft = _one_host(bench, fake_ng, "hw_numCpuCores", "Cores", 40)
    assert _gaps(bench, draft, [{"form": form, "about": [ref], "quantity": "CPU cores"}]) == []


def test_another_property_of_one_host_is_no_total_of_its_cores_and_no_set_total_is_asked_for(bench, estate,
                                                                                             fake_ng):
    estate.esxi()
    _read(bench, "capabilities", {"scope": ESXI, "kind_of": "properties", "query": "cpu"}, ONE_HOST)
    ref, draft = _one_host(bench, fake_ng, "host_ghz", "CPU total", 96_000_000_000, "hertz")
    [gap] = _gaps(bench, draft, [{"form": "total", "about": [ref], "quantity": "CPU cores"}])
    assert gap.said == "What is shown is CPU total, not CPU cores."
    assert "hw_numCpuCores" in gap.told and "set_aggregate" not in gap.told


def test_a_table_of_the_cores_over_twelve_hosts_gives_the_value_of_each_and_no_total(bench, estate):
    estate.esxi()
    read = _read(bench, "read_properties", {"subject": SCOPE, "properties": ["hw_numCpuCores"]}, ONE_HOST)
    draft = {"kind": "property", "result_refs": [read.refs_out.result_ref]}
    about = [read.refs_out.selection_ref]
    assert _gaps(bench, draft, [{"form": "value", "about": about, "quantity": "CPU cores"}]) == []
    [gap] = _gaps(bench, draft, [{"form": "total", "about": about, "quantity": "CPU cores"}])
    assert gap.said == "The total of CPU cores is not given here." and "set_aggregate sum" in gap.told


def _usage_ranking(bench):
    offer = _read(bench, "capabilities", {"scope": ESXI, "query": "cpu usage"}, "Which ESXi hosts use the most CPU?")
    ref = next(one["ref"] for one in offer.extras["measures"] if one["unit"] == "cpu_core" and one["label"] == "Usage")
    return _read(bench, "read_metrics", {"subject": SCOPE, "measure_ref": ref, "period": {"kind": "latest"},
                                         "ordering": {"direction": "desc", "limit": 5}},
                 "What is the CPU usage of the ESXi hosts?")


def test_a_ranking_gives_the_value_of_each_host(bench, estate):
    estate.esxi()
    read = _usage_ranking(bench)
    draft = {"kind": "ranking", "result_refs": [read.refs_out.result_ref]}
    assert _gaps(bench, draft, [{"form": "value", "about": [read.refs_out.selection_ref],
                                 "quantity": "CPU usage"}]) == []


def test_counterexample_a_ranking_is_no_count(bench, estate):
    estate.esxi()
    read = _usage_ranking(bench)
    [gap] = _gaps(bench, {"kind": "ranking", "result_refs": [read.refs_out.result_ref]},
                  [{"form": "count", "about": [read.refs_out.selection_ref], "quantity": "ESXi hosts"}])
    assert gap.said == "How many there are is not given here."


@pytest.fixture
def spread(fake_ng):
    """NG's distribution door: the twelve hosts' CPU usage in cores, all in one bin."""
    played = fake_ng._play

    def play(method, path, payload):
        if method == "POST" and normalize_path(path) == DISTRIBUTION_PATH:
            fake_ng.requests.append((method, DISTRIBUTION_PATH, payload))
            [key] = payload["metric"]
            items = [{"item_id": host["item_id"], "label": host["label"], "hw_type": "vmware", "subsystem": "esxi",
                      "parent": host["parent"], "contributed_key": key, "unit": "cpu_core",
                      "unit_shortcut": "CPU core", "value": 6.5} for host in esxi_hosts()]
            return json.loads(json.dumps({
                "metadata": {"total": 12, "returned": 12, "interval": 1, "metric": [key],
                             "coverage": [{"platform": "vmware", "key": key, "items_count": 12}],
                             "windows": [{"label": "custom", "start": payload["start"] // 1000,
                                          "end": payload["end"] // 1000}]},
                "items": items,
                "distribution": {"bins_requested": None, "histograms": [{
                    "platform": "vmware", "kind": "esxi", "key": key, "label": "Usage", "unit": "cpu_core",
                    "unit_shortcut": "CPU core", "item_count": 12, "measured_count": 12, "missing_count": 0,
                    "bins": [{"lower": 6, "upper": 7, "count": 12, "upper_inclusive": True}]}]}}))
        return played(method, path, payload)

    fake_ng._play = play
    return fake_ng


def test_a_distribution_counts_the_hosts(bench, estate, spread):
    estate.esxi()
    offer = _read(bench, "capabilities", {"scope": ESXI, "query": "cpu usage"}, "How many ESXi hosts are there?")
    ref = next(one["ref"] for one in offer.extras["measures"] if one["unit"] == "cpu_core" and one["label"] == "Usage")
    read = _read(bench, "distribution", {"subject": SCOPE, "measure_ref": ref, "period": TODAY},
                 "How many ESXi hosts are there by CPU usage?")
    draft = {"kind": "distribution", "result_refs": [read.refs_out.result_ref]}
    about = [read.refs_out.selection_ref]
    assert _gaps(bench, draft, [{"form": "count", "about": about, "quantity": "ESXi hosts"}]) == []
    assert _gaps(bench, draft, [{"form": "value", "about": about, "quantity": "CPU usage"}]) == []
