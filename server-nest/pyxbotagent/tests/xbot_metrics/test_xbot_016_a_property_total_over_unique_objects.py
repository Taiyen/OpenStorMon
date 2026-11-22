"""A total of one numeric property over the objects read: each object once, a missing value left out and counted
(never a zero), the objects it came from kept beside it, and never mixed with another property or unit. The tool
adds up; the model never does. Property keys are NG's; objects and values are placeholders."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.core.errors import Refusal
from pyxbotagent.core.refs import GrainCount, ObjectRef, Order, Origin, Recipe, Selection, SelectionOrigin
from pyxbotagent.core.units import YES_NO_TYPE
from pyxbotagent.testing import SAMPLE_NOW_MS, tool_ctx
from pyxbotagent.tools import measure

CONFIGURATION = "exporter/configuration"
ESXI = {"platform": "vmware", "kind": "esxi", "cores": "hw_numCpuCores", "threads": "hw_numCpuThreads"}
NODE = {"platform": "nutanix", "kind": "host", "cores": "cpu_count", "threads": "capacity_total"}


def _cell(value: Any, label: str, unit: str | None = None) -> dict[str, Any]:
    if value is None:
        return {"raw": None, "value": None, "unit": unit, "type": "number", "label": label}
    return {"raw": str(value), "value": value, "unit": unit, "type": "number", "label": label}


def _host(item_id: str, grain: dict[str, str], configuration: dict[str, Any]) -> dict[str, Any]:
    return {"item_id": item_id, "label": item_id, "hw_type": grain["platform"], "subsystem": grain["kind"],
            "parent": "vc-a", "configuration": configuration}


def _definitions(fake_ng, grain) -> None:
    fake_ng.add("GET", measure.property_definitions_path(grain["platform"], grain["kind"]), response=[
        {"property_name": grain["cores"], "label": "Cores"}, {"property_name": grain["threads"], "label": "Threads"}])


def _read(store, ctx, fake_ng, catalog, clock, args):
    tctx = tool_ctx(call=ctx, sentence="How many CPU cores are in the servers?", catalog=catalog, clock=clock)
    # called as the registry would once the schema takes set_aggregate (a request for the integrator)
    return measure.read_properties(tctx, store, fake_ng, args)


def _scope_read(fake_ng, grain, name, rows):
    fake_ng.add("POST", CONFIGURATION, body={"subject": {"subsystem": grain["kind"], "hw_type": grain["platform"]},
                                             "typed": True, "properties": [name]}, response=rows)


@pytest.mark.parametrize("grain, unit", [(ESXI, None), (NODE, "bytes")])
def test_the_total_of_the_known_values_each_object_once_and_what_was_left_out_said(store, ctx, fake_ng, catalog,
                                                                                    clock, grain, unit):
    _definitions(fake_ng, grain)
    name = grain["cores"] if unit is None else grain["threads"]
    first, second = (16, 24) if unit is None else (2048, 4096)
    rows = [_host("h1", grain, {name: _cell(first, "Cores", unit)}),
            _host("h1", grain, {name: _cell(first, "Cores", unit)}),   # the same host twice: counted once
            _host("h2", grain, {name: _cell(second, "Cores", unit)}),
            _host("h3", grain, {name: _cell(None, "Cores", unit)})]    # no value: never a zero
    _scope_read(fake_ng, grain, name, rows)

    answer = _read(store, ctx, fake_ng, catalog, clock, {
        "subject": {"scope": {"platform": grain["platform"], "kind": grain["kind"]}}, "properties": [name],
        "set_aggregate": "sum"})

    total = answer.summary["set"]
    assert total["value"] == first + second and total["unit"] == unit
    assert (total["items_count"], total["without_value"], total["complete"]) == (2, 1, False)
    assert answer.extras["set_value"]["number"] == first + second
    # the rows stay the evidence of the total, and the stored total names the objects it came from
    assert [row["name"] for row in answer.rows] == ["h1", "h2", "h3"]
    data = store.read_result_data(ctx, answer.refs_out.result_ref)
    assert data["set"]["item_ids"] == ["h1", "h2"] and data["set"]["without_value_ids"] == ["h3"]


def test_a_total_over_every_object_with_a_value_is_whole_and_another_property_is_its_own_total(
        store, ctx, fake_ng, catalog, clock):
    _definitions(fake_ng, ESXI)
    both = {ESXI["cores"]: 16, ESXI["threads"]: 32}, {ESXI["cores"]: 24, ESXI["threads"]: 48}
    for name in (ESXI["cores"], ESXI["threads"]):
        _scope_read(fake_ng, ESXI, name, [_host(f"h{n}", ESXI, {name: _cell(values[name], name)})
                                          for n, values in enumerate(both, 1)])
    scope = {"scope": {"platform": "vmware", "kind": "esxi"}}
    cores = _read(store, ctx, fake_ng, catalog, clock,
                  {"subject": scope, "properties": [ESXI["cores"]], "set_aggregate": "sum"})
    threads = _read(store, ctx, fake_ng, catalog, clock,
                    {"subject": scope, "properties": [ESXI["threads"]], "set_aggregate": "sum"})
    assert (cores.summary["set"]["value"], cores.summary["set"]["complete"]) == (40, True)
    assert (threads.summary["set"]["value"], threads.summary["set"]["property"]) == (80, ESXI["threads"])


def _held(store, ctx, clock, ids: list[str]) -> str:
    for one in ids:
        store.put_object_ref(ctx, ObjectRef(
            ref=store.allocate_ref(ctx, "o"), item_id=one, class_="virtualization", platform="vmware", kind="esxi",
            name=one, verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined", candidates_found=1,
            origin=Origin(turn_seq=1, how="named", phrase=one)))
    ref = store.allocate_ref(ctx, "s")
    store.put_selection(ctx, Selection(
        ref=ref, recipe=Recipe(tool="list_objects", args={}), item_ids=ids,
        grains=[GrainCount(platform="vmware", kind="esxi", count=len(ids))],
        order=Order(label="in the order NG listed them"), filters=[], complete=True, total_count=len(ids),
        origin=SelectionOrigin(turn_seq=1, operation="tool"), result_ref=None, created_at=clock()))
    return ref


def test_a_held_object_ng_did_not_return_leaves_the_total_of_the_known_ones(store, ctx, fake_ng, catalog, clock):
    _definitions(fake_ng, ESXI)
    selection = _held(store, ctx, clock, ["h1", "h2", "h4"])
    fake_ng.add("POST", CONFIGURATION, body={"uuids": ["h1", "h2", "h4"], "typed": True,
                                             "properties": [ESXI["cores"]]},
                response=[_host("h1", ESXI, {ESXI["cores"]: _cell(16, "Cores")}),
                          _host("h2", ESXI, {ESXI["cores"]: _cell(24, "Cores")})])   # h4: not visible
    answer = _read(store, ctx, fake_ng, catalog, clock, {"subject": {"selection_ref": selection},
                                                         "properties": [ESXI["cores"]], "set_aggregate": "sum"})
    total = answer.summary["set"]
    assert (total["value"], total["not_returned"], total["complete"]) == (40, 1, False)


@pytest.mark.parametrize("args, cell, why", [
    ({"properties": ["hw_numCpuCores", "hw_numCpuThreads"]}, None, "one property"),
    ({"properties": ["hw_numCpuCores"]}, {"raw": "1", "value": True, "unit": None, "type": YES_NO_TYPE, "label": "HT"},
     "yes or no"),
    ({"properties": ["hw_numCpuCores"]}, {"raw": "Intel", "value": "Intel", "unit": None, "type": "text",
                                          "label": "Cores"}, "not added up"),
])
def test_counterexample_what_cannot_be_added_up_is_refused_never_summed(store, ctx, fake_ng, catalog, clock, args,
                                                                        cell, why):
    _definitions(fake_ng, ESXI)
    if cell is not None:
        _scope_read(fake_ng, ESXI, "hw_numCpuCores", [_host("h1", ESXI, {"hw_numCpuCores": cell})])
    with pytest.raises(Refusal) as refused:
        _read(store, ctx, fake_ng, catalog, clock, {"subject": {"scope": {"platform": "vmware", "kind": "esxi"}},
                                                    "set_aggregate": "sum", **args})
    assert refused.value.code == "malformed_request" and why in refused.value.message


def test_counterexample_mixed_units_are_not_added_up(store, ctx, fake_ng, catalog, clock):
    _definitions(fake_ng, NODE)
    _scope_read(fake_ng, NODE, "capacity_total", [
        _host("n1", NODE, {"capacity_total": _cell(2, "Capacity", "bytes")}),
        _host("n2", NODE, {"capacity_total": _cell(3, "Capacity", "bits")})])
    with pytest.raises(Refusal) as refused:
        _read(store, ctx, fake_ng, catalog, clock, {"subject": {"scope": {"platform": "nutanix", "kind": "host"}},
                                                    "properties": ["capacity_total"], "set_aggregate": "sum"})
    assert "more than one unit" in refused.value.message


def test_counterexample_a_read_without_a_total_is_as_before(store, ctx, fake_ng, catalog, clock):
    _definitions(fake_ng, ESXI)
    _scope_read(fake_ng, ESXI, "hw_numCpuCores", [_host("h1", ESXI, {"hw_numCpuCores": _cell(16, "Cores")})])
    answer = _read(store, ctx, fake_ng, catalog, clock, {"subject": {"scope": {"platform": "vmware", "kind": "esxi"}},
                                                         "properties": ["hw_numCpuCores"]})
    assert "set" not in answer.summary and "set_value" not in answer.extras
