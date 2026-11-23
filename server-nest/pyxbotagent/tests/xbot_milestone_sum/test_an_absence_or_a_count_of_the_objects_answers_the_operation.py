"""Under total, value and count an absence over the asked objects, a count of them, a relation or a state is kept."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.agent.runner import better
from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.catalog.metadata import grain_path, version_path
from pyxbotagent.compose import coverage_gaps
from pyxbotagent.compose.asked import asked_of
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import (Column, Freshness, MeasureOrigin, MeasureRef, ObjectRef, Origin, Recipe, Result,
                                   Subject, pending_data)
from pyxbotagent.tools import identity

from .conftest import CONFIGURATION, ESXI, SCOPE, esxi_hosts

WITHHELD = [{"metric": "cpu_ready_time", "reason": "Not collected from vCenter.", "label": "CPU ready",
             "said": "vCenter does not send it, so it is not offered as a metric."}]


@pytest.fixture
def versioned(bench, fake_ng, clock):
    identity.use_metadata_cache(NgMetadataCache(clock=clock, revision_every_s=60))
    fake_ng.add("GET", version_path(), response={"definitions_revision": "r1"})
    fake_ng.add("GET", grain_path("virtualization", "vmware", "esxi", "metrics/withheld"), response=WITHHELD)
    fake_ng.add("GET", grain_path("virtualization", "vmware", "esxi", "charts"), error={"status": 404})
    yield
    identity.use_metadata_cache(None)


def _host(bench) -> tuple[str, dict[str, Any]]:
    host = esxi_hosts()[0]
    ref = bench.store.allocate_ref(bench.ctx, "o")
    bench.store.put_object_ref(bench.ctx, ObjectRef(
        ref=ref, item_id=host["item_id"], class_="virtualization", platform="vmware", kind="esxi",
        name=host["label"], verified_by="search", verified_at=1, status="determined", candidates_found=1,
        origin=Origin(turn_seq=1, how="named", phrase="esxi-01")))
    return ref, host


def _checked(bench, drafts: list[dict[str, Any]], asked: list[dict[str, Any]]):
    assert asked_of(asked, bench.env()) == asked
    composed, env, message = bench.compose(*drafts, asked=asked)
    return composed, coverage_gaps(composed, env), message


def test_the_withheld_answer_of_one_host_is_kept_and_never_replaced_by_another_measure(bench, estate, versioned):
    estate.esxi()
    ref, _host_row = _host(bench)
    question = "What is the CPU ready of esxi-01?"
    offer = bench.run("capabilities", {"object_ref": ref, "kind_of": "metrics", "query": "cpu ready"},
                      sentence=question).answer
    assert offer.empty.statement.startswith("XorMon stores CPU ready for VMware ESXi")
    asked = [{"form": "value", "about": [ref], "quantity": "CPU ready"}]
    first, gaps, message = _checked(bench, [{"kind": "absence", "result_refs": [offer.refs_out.result_ref],
                                             "subject": {"object_refs": [ref]}}], asked)
    assert message["claims"][0]["verification"]["passed"] and gaps == []
    usage = next(one["ref"] for one in offer.extras["measures"] if one["label"] == "Usage"
                 and one["unit"] == "cpu_core")
    read = bench.run("read_metrics", {"subject": {"object_refs": [ref]}, "measure_ref": usage,
                                      "period": {"kind": "latest"}}, sentence=question).answer
    second, left, _message = _checked(bench, [{"kind": "value", "result_refs": [read.refs_out.result_ref],
                                               "subject": {"object_refs": [ref]}}], asked)
    assert not better(second, left, first, gaps)


def test_the_told_names_as_saying_the_quantity_only_a_measure_with_every_word(bench, estate):
    estate.esxi()
    offer = bench.run("capabilities", {"scope": ESXI, "query": "cpu"}, sentence="What is the CPU ready?").answer
    usage = next(one["ref"] for one in offer.extras["measures"]
                 if one["label"] == "Usage" and one["unit"] == "cpu_core")
    listing = bench.run("read_metrics", {"subject": SCOPE, "measure_ref": usage, "period": {"kind": "latest"}},
                        sentence="What is the CPU ready?").answer
    count = {"kind": "count", "result_refs": [listing.refs_out.result_ref]}
    about = [listing.refs_out.selection_ref]
    _composed, [gap], _message = _checked(bench, [count], [{"form": "value", "about": about, "quantity": "CPU ready"}])
    assert gap.told.startswith("no draft gives CPU ready of") and "NG says" not in gap.told
    # a quantity a measure says every word of is named
    _composed, [gap], _message = _checked(bench, [count], [{"form": "value", "about": about, "quantity": "CPU usage"}])
    assert "NG says 'CPU usage' as " in gap.told and " Usage (read_metrics measure_ref " in gap.told


def test_a_measure_saying_more_of_the_quantity_is_named_as_that(bench, estate):
    estate.esxi()
    bench.run("capabilities", {"scope": ESXI, "kind_of": "properties", "query": "cpu"}, sentence="How many cores?")
    read = bench.run("read_properties", {"subject": SCOPE, "properties": ["host_ghz"], "set_aggregate": "sum"},
                     sentence="What is the total number of physical cores?").answer
    draft = {"kind": "value", "result_refs": [read.refs_out.result_ref]}
    _composed, [gap], _message = _checked(bench, [draft], [{"form": "total", "about": [],
                                                           "quantity": "physical cores"}])
    assert "Cores (read_properties properties [hw_numCpuCores]) says more of 'physical cores'" in gap.told
    assert "NG says" not in gap.told and gap.said == "What is shown is CPU total, not physical cores."


def _one_host_read(bench, fake_ng, ref: str, host: dict[str, Any], keys: list[str], value: Any):
    configuration = {} if value is None else {keys[0]: {"raw": str(value), "value": value, "unit": "hertz",
                                                        "type": "number", "label": "CPU total"}}
    fake_ng.add("POST", CONFIGURATION, body={"uuids": [host["item_id"]], "typed": True, "properties": keys},
                response=[{"item_id": host["item_id"], "label": host["label"], "hw_type": "vmware",
                           "subsystem": "esxi", "parent": host["parent"], "configuration": configuration}])
    # the host's stored keys, read once when it returned none of the asked keys: none spells one otherwise
    fake_ng.add("POST", CONFIGURATION, body={"uuids": [host["item_id"]], "typed": True},
                response=[{"item_id": host["item_id"], "label": host["label"], "hw_type": "vmware",
                           "subsystem": "esxi", "parent": host["parent"], "configuration": configuration}])
    read = bench.run("read_properties", {"subject": {"object_refs": [ref]}, "properties": keys},
                     sentence="How many CPU cores does esxi-01 have?")
    assert read.ok, read.refusal
    return read.answer


@pytest.mark.parametrize("keys", [["hw_numCpuCores"], ["hw_numCpuCores", "hw_numCpuThreads"]])
@pytest.mark.parametrize("form", ["total", "value"])
def test_a_host_without_the_property_is_an_answer_to_its_cores(bench, estate, fake_ng, form, keys):
    estate.esxi()
    bench.run("capabilities", {"scope": ESXI, "kind_of": "properties", "query": "cpu"},
              sentence="How many CPU cores does esxi-01 have?")
    ref, host = _host(bench)
    read = _one_host_read(bench, fake_ng, ref, host, keys, None)
    asked = [{"form": form, "about": [ref], "quantity": "CPU cores"}]
    _composed, gaps, message = _checked(bench, [{"kind": "absence", "result_refs": [read.refs_out.result_ref],
                                                 "subject": {"object_refs": [ref]}}], asked)
    fields = "Cores" if len(keys) == 1 else "Cores and Threads"
    assert message["claims"][0]["text"] == f"XorMon does not show {fields} for esxi-01.production.lab.local."
    assert gaps == []


def test_counterexample_the_cpu_clock_of_one_host_is_no_answer_to_its_cores(bench, estate, fake_ng):
    estate.esxi()
    bench.run("capabilities", {"scope": ESXI, "kind_of": "properties", "query": "cpu"},
              sentence="How many CPU cores does esxi-01 have?")
    ref, host = _host(bench)
    read = _one_host_read(bench, fake_ng, ref, host, ["host_ghz"], 8_000_000_000)
    _composed, [gap], _message = _checked(bench, [{"kind": "property", "result_refs": [read.refs_out.result_ref],
                                                   "subject": {"object_refs": [ref]}}],
                                          [{"form": "total", "about": [ref], "quantity": "CPU cores"}])
    assert "NG says 'CPU cores' as Cores (read_properties properties [hw_numCpuCores])" in gap.told


@pytest.mark.parametrize("form", ["count", "total"])
@pytest.mark.parametrize("quantity", ["hosts", "servers", "ESXi hosts"])
def test_a_count_of_the_hosts_answers_how_many_hosts_whatever_key_says_host(bench, estate, form, quantity):
    # CPU total, held since the cores turn, says 'host' only in its key, which names no count of hosts
    estate.esxi()
    offer = bench.run("capabilities", {"scope": ESXI, "query": "cpu"}, sentence="How many CPU cores are there?").answer
    assert "CPU total" in [one["label"] for one in offer.extras["measures"]]
    total = next(one["ref"] for one in offer.extras["measures"]
                 if one["label"] == "Total" and one["unit"] == "cpu_core")
    listing = bench.run("read_metrics", {"subject": SCOPE, "measure_ref": total, "period": {"kind": "latest"}},
                        sentence="How many hosts are there?").answer
    count = {"kind": "count", "result_refs": [listing.refs_out.result_ref]}
    _composed, gaps, message = _checked(bench, [count], [{"form": form, "about": [listing.refs_out.selection_ref],
                                                          "quantity": quantity}])
    assert message["claims"][0]["verification"]["passed"] and gaps == []
    # the same count under the cores the person asked for is sent back
    _composed, [gap], _message = _checked(bench, [count], [{"form": form, "about": [listing.refs_out.selection_ref],
                                                            "quantity": "cores"}])
    assert "Cores (read_properties properties [hw_numCpuCores])" in gap.told


def _stored(bench, tool: str, data: Any, args: dict[str, Any], subject: Subject, rows: int) -> Result:
    now = bench.clock()
    result = Result(ref=bench.store.allocate_ref(bench.ctx, "r"), tool=tool, recipe=Recipe(tool=tool, args=args),
                    subject=subject, shape="relations" if tool == "relations" else "rows",
                    columns=[Column(key="name", label="Name", kind="text")], row_count=rows, summary={},
                    complete=True, freshness=Freshness(read_at=now), data=pending_data(now), created_at=now)
    kept = bench.store.put_result(bench.ctx, result, data)
    bench.fresh.add(kept.ref)
    return kept


def _held_vcenter_property(bench) -> None:
    bench.store.put_measure_ref(bench.ctx, MeasureRef(
        ref=bench.store.allocate_ref(bench.ctx, "p"), measure_kind="property", grain=Grain(platform="vmware",
                                                                                         kind="esxi"),
        key="vcente_name", label="vCenter", source="ng-metadata", origin=MeasureOrigin(turn_seq=1,
                                                                                       how="capabilities")))


def test_the_vcenter_or_the_state_of_a_host_is_its_value(bench, estate):
    ref, host = _host(bench)
    _held_vcenter_property(bench)
    vcenter = bench.store.allocate_ref(bench.ctx, "o")
    bench.store.put_object_ref(bench.ctx, ObjectRef(
        ref=vcenter, item_id="vc-1", class_="virtualization", platform="vmware", kind="vcenter", name=host["parent"],
        verified_by="search", verified_at=1, status="determined", candidates_found=1,
        origin=Origin(turn_seq=1, how="relation_of")))
    parents = _stored(bench, "relations", {"rows": [{"item_id": "vc-1", "object_ref": vcenter, "name": host["parent"],
                                                     "platform": "vmware", "class": "virtualization",
                                                     "kind": "vcenter"}]},
                      {"object_ref": ref, "direction": "parents"}, Subject(object_refs=[ref]), 1)
    relation = {"kind": "relation", "subject": {"object_refs": [ref]}, "result_refs": [parents.ref],
                "relation": "parent", "row": {"object_ref": vcenter}}
    composed, gaps, message = _checked(bench, [relation], [{"form": "value", "about": [ref], "quantity": "vCenter"}])
    assert message["claims"][0]["verification"]["passed"] and gaps == []
    health = _stored(bench, "health", {"rows": [{"item_id": host["item_id"], "object_ref": ref, "name": host["label"],
                                                 "platform": "vmware", "kind": "esxi", "state": "warning",
                                                 "as_of": bench.clock() - 60_000, "reason": None}]},
                     {}, Subject(object_refs=[ref]), 1)
    state = {"kind": "state", "result_refs": [health.ref], "row": {"object_ref": ref}}
    composed, gaps, message = _checked(bench, [state], [{"form": "value", "about": [ref],
                                                         "quantity": "health status"}])
    assert message["claims"][0]["verification"]["passed"] and gaps == []
    # a count of what is above it gives no value of it
    composed, [gap], _message = _checked(bench, [{"kind": "count", "result_refs": [parents.ref]}],
                                         [{"form": "value", "about": [ref], "quantity": "vCenter"}])
    assert gap.said == "The value of vCenter is not given here."
