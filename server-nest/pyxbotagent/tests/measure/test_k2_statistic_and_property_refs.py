"""A single-window read needs the person's own word for the statistic (else refused, with read_series as the next
step) and reads exactly that statistic, never defaulting to avg; read_properties hands out a ref (p_) per property,
and a claim can name it by that ref, by its label (only when unique in the result), or by its key."""

from __future__ import annotations

from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import measure
from pyxbotagent.tools.companions import TIE_LOOK
from pyxbotagent.tools.registry import REGISTRY

PRAGUE = ZoneInfo("Europe/Prague")
NOW_S = SAMPLE_NOW_MS // 1000
TODAY_MS = int(datetime(2026, 9, 24, tzinfo=PRAGUE).timestamp() * 1000)
TODAY = {"kind": "calendar", "calendar": "today"}
AGGREGATE = "exporter/timeseries/aggregate"


def _object(store, ctx, item_id: str, name: str) -> str:
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_="virtualization", platform="vmware",
                    kind="vm", name=name, verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase=name, from_ref=None,
                                                      matched_words=None))
    store.put_object_ref(ctx, ref)
    return ref.ref


def _cpu(store, ctx) -> str:
    ref = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric", grain=Grain(platform="vmware", kind="vm"),
                     key="cpu_percent", unit="percent", label="CPU", direction="higher_is_worse", source="ng-metadata",
                     origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, ref)
    return ref.ref


def _aggregate(fake_ng, values: str, item_ids: list[str], **more: Any) -> None:
    body = {"values": values, "metric": ["cpu_percent"],
            "scope": {"kind": "vm", "platforms": ["vmware"], "item_ids": item_ids},
            "start": TODAY_MS, "end": SAMPLE_NOW_MS, **more}
    items = [{"item_id": one, "label": one, "hw_type": "vmware", "subsystem": "vm", "contributed_key": "cpu_percent",
              "unit": "percent", "unit_shortcut": "%", "value": 40.0 + index} for index, one in enumerate(item_ids)]
    fake_ng.add("POST", AGGREGATE, body=body, response={
        "metadata": {"total": len(items), "returned": len(items), "interval": 1, "metric": ["cpu_percent"],
                     "coverage": [{"platform": "vmware", "key": "cpu_percent", "items_count": len(items)}],
                     "windows": [{"label": "custom", "start": TODAY_MS // 1000, "end": NOW_S}]},
        "items": items})
    if not more:
        # the statistic the person named is said with the others of its window, read from the samples
        fake_ng.add("POST", "exporter/timeseries", body={"uuids": item_ids, "metric": ["cpu_percent"],
                                                         "start": TODAY_MS // 1000, "end": NOW_S,
                                                         "overrideInterval": 5, "format": "json"},
                    response={"items": []})


def _call(name: str, sentence: str | None, store, ctx, fake_ng, catalog, clock, args: dict[str, Any]):
    outcome = REGISTRY.call(name, tool_ctx(call=ctx, sentence=sentence, catalog=catalog, clock=clock), store,
                            fake_ng, args)
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    return outcome


@pytest.mark.parametrize("values", [None, "avg"])
def test_a_window_with_no_statistic_said_is_read_as_sent_and_says_the_statistic_it_took(store, ctx, fake_ng, catalog,
                                                                                        clock, values):
    # one number for the window is read as sent: the answer says the average stood in, and the turn then asks for the
    # declared request before composing
    _aggregate(fake_ng, "avg", ["vm-1"])
    args: dict[str, Any] = {"subject": {"object_ref": _object(store, ctx, "vm-1", "app01")},
                            "measure_ref": _cpu(store, ctx), "period": TODAY}
    if values:
        args["values"] = values
    outcome = _call("read_metrics", "Show CPU usage of app01 today.", store, ctx, fake_ng, catalog, clock, args)
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.summary["statistic_assumed"] == "average \u2014 no statistic was read from the question"
    assert outcome.answer.summary["read_as_sent_why"] == ["course_asked"]


def test_a_statistic_the_sentence_names_is_the_one_read(store, ctx, fake_ng, catalog, clock):
    _aggregate(fake_ng, "avg", ["vm-1"])
    outcome = _call("read_metrics", "What was the average CPU of app01 today?", store, ctx, fake_ng, catalog, clock,
                    {"subject": {"object_ref": _object(store, ctx, "vm-1", "app01")},
                     "measure_ref": _cpu(store, ctx), "period": TODAY})
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.summary["values"] == "avg" and not fake_ng.unplayed()


def test_a_peak_is_read_as_the_peak_and_never_as_the_average(store, ctx, fake_ng, catalog, clock):
    obj, cpu = _object(store, ctx, "vm-1", "app01"), _cpu(store, ctx)
    sentence = "What was the peak CPU of app01 today?"
    refused = _call("read_metrics", sentence, store, ctx, fake_ng, catalog, clock,
                    {"subject": {"object_ref": obj}, "measure_ref": cpu, "period": TODAY, "values": "avg"})
    assert refused.refusal_code == "malformed_request" and refused.refusal.detail["why"] == "other_statistic"
    assert fake_ng.requests == []
    _aggregate(fake_ng, "max", ["vm-1"])
    taken = _call("read_metrics", sentence, store, ctx, fake_ng, catalog, clock,
                  {"subject": {"object_ref": obj}, "measure_ref": cpu, "period": TODAY})
    assert taken.ok and taken.answer.summary["values"] == "max"


def test_a_ranking_keeps_one_value_per_object_and_highest_says_the_order(store, ctx, fake_ng, catalog, clock):
    first, second = _object(store, ctx, "vm-1", "app01"), _object(store, ctx, "vm-2", "app02")
    _aggregate(fake_ng, "avg", ["vm-1", "vm-2"], ordering={"direction": "desc", "limit": 2 + TIE_LOOK})
    outcome = _call("read_metrics", "Which of app01 and app02 had the highest CPU today?", store, ctx, fake_ng,
                    catalog, clock, {"subject": {"object_refs": [first, second]}, "measure_ref": _cpu(store, ctx),
                                     "period": TODAY, "ordering": {"direction": "desc", "limit": 2}})
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.summary["values"] == "avg"


def test_without_the_persons_sentence_the_read_stands_as_asked(store, ctx, fake_ng, catalog, clock):
    _aggregate(fake_ng, "avg", ["vm-1"])
    outcome = _call("read_metrics", None, store, ctx, fake_ng, catalog, clock,
                    {"subject": {"object_ref": _object(store, ctx, "vm-1", "app01")},
                     "measure_ref": _cpu(store, ctx), "period": TODAY})
    assert outcome.ok and outcome.answer.summary["values"] == "avg"


DEFINITIONS = [{"property_name": "ip_address", "label": "IP Address"}, {"property_name": "os_type", "label": "OS Type"}]


def _cell(value: str, label: str) -> dict[str, Any]:
    return {"raw": value, "value": value, "unit": None, "type": "string", "label": label}


def _read_properties(store, ctx, fake_ng, catalog, clock, definitions=DEFINITIONS):
    obj = _object(store, ctx, "vm-1", "hvehost7")
    keys = [one["property_name"] for one in definitions]
    fake_ng.add("GET", measure.property_definitions_path("vmware", "vm"), response=definitions)
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ["vm-1"], "typed": True, "properties": keys},
                response=[{"item_id": "vm-1", "label": "hvehost7", "hw_type": "vmware", "subsystem": "vm",
                           "configuration": {one["property_name"]: _cell(f"value of {one['property_name']}",
                                                                         one["label"]) for one in definitions}}])
    outcome = _call("read_properties", "What is hvehost7?", store, ctx, fake_ng, catalog, clock,
                    {"subject": {"object_ref": obj}, "properties": keys})
    assert outcome.ok, outcome.to_json()
    return outcome.answer


def _compose_property(ctx, store, clock, result_ref: str, prop: str) -> dict[str, Any]:
    draft = {"kind": "property", "result_refs": [result_ref], "property": prop}
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=2, catalog=StaticCatalog(),
                     fresh_results={result_ref})
    message = build_message(compose_answer([draft], env), thread_id=ctx.thread_id, turn_seq=2, created_at=clock(),
                            trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message")
    [claim] = message["claims"]
    return claim


def test_a_property_read_hands_out_its_ref_with_ngs_key_and_label(store, ctx, fake_ng, catalog, clock):
    answer = _read_properties(store, ctx, fake_ng, catalog, clock)
    handed = {one.key: one for one in answer.refs_out.measure_refs}
    assert set(handed) == {"ip_address", "os_type"} and handed["ip_address"].label == "IP Address"
    assert handed["ip_address"].ref.startswith("p_") and handed["ip_address"].measure_kind == "property"
    assert {one["key"]: one["ref"] for one in answer.summary["property_refs"]} == {
        key: one.ref for key, one in handed.items()}
    result = store.get_result(ctx, answer.refs_out.result_ref)
    # the column is headed by NG's label, never by the key
    assert {one.key: one.label for one in result.columns}["properties.ip_address"] == "IP Address"


@pytest.mark.parametrize("named", ["ref", "IP Address", "ip address", "ip_address"])
def test_a_property_named_by_its_ref_its_label_in_the_result_or_its_key_is_the_one_read(
        store, ctx, fake_ng, catalog, clock, named):
    answer = _read_properties(store, ctx, fake_ng, catalog, clock)
    ref = next(one.ref for one in answer.refs_out.measure_refs if one.key == "ip_address")
    claim = _compose_property(ctx, store, clock, answer.refs_out.result_ref, ref if named == "ref" else named)
    assert claim["kind"] == "property" and claim["verification"]["passed"], claim["text"]
    assert claim["property"] == "ip_address" and "IP Address" in claim["text"]
    assert "value of ip_address" in claim["text"]


def test_a_label_the_result_does_not_hold_is_not_read(store, ctx, fake_ng, catalog, clock):
    answer = _read_properties(store, ctx, fake_ng, catalog, clock)
    claim = _compose_property(ctx, store, clock, answer.refs_out.result_ref, "MAC Address")
    assert not claim["verification"]["passed"]
    assert any("R-PROPERTY-ASKED" in one for one in claim["verification"]["failed"])


def test_a_label_two_properties_of_the_result_wear_is_not_read_as_either(store, ctx, fake_ng, catalog, clock):
    answer = _read_properties(store, ctx, fake_ng, catalog, clock, definitions=[
        {"property_name": "ip_address", "label": "Address"}, {"property_name": "mac_address", "label": "Address"}])
    claim = _compose_property(ctx, store, clock, answer.refs_out.result_ref, "address")
    assert not claim["verification"]["passed"]
    ref = next(one.ref for one in answer.refs_out.measure_refs if one.key == "mac_address")
    assert _compose_property(ctx, store, clock, answer.refs_out.result_ref, ref)["property"] == "mac_address"


@pytest.mark.parametrize("target", ["object", "scope"])
def test_an_all_properties_read_uses_stored_values_when_the_dictionary_is_empty(
        store, ctx, fake_ng, catalog, clock, target):
    obj = _object(store, ctx, "vm-green", "gateway-green")
    fake_ng.add("GET", "architecture/classes",
                response=[{"class": "virtualization", "label": "Virtualization", "active": True}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_types",
                response=[{"hw_type": "vmware", "label": "VMware"}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_type/vmware/subsystems",
                response=[{"subsystem": "vm", "label": "VMs"}])
    base = "architecture/class/virtualization/hw_type/vmware/subsystem/vm"
    fake_ng.add("GET", f"{base}/properties", params={"typed": "true"}, response=[])
    fake_ng.add("GET", f"{base}/metrics", response=[])
    fake_ng.add("GET", measure.property_definitions_path("vmware", "vm"), response=[])
    fake_ng.add("GET", "global_status", params={"item_id": "vm-green"}, response=[])
    subject = {"object_ref": obj} if target == "object" else {"scope": {"platform": "vmware", "kind": "vm"}}
    source = ({"uuids": ["vm-green"]} if target == "object" else
              {"subject": {"class": "virtualization", "hw_type": "vmware", "subsystem": "vm"}})
    row = {"item_id": "vm-green", "label": "gateway-green", "hw_type": "vmware", "subsystem": "vm"}
    cells = {
        "firmware_release": _cell("v2.4", "Firmware release"),
        "thermal_margin": {"raw": "42.5", "value": 42.5, "type": "number", "unit": "temperature", "label": "Margin"},
        "cache_bytes": {"raw": "8192", "value": "8192", "type": None, "unit": None, "label": "Cache"},
        "boot_counter": {"raw": "0", "value": 0, "type": "number", "unit": None, "label": "Boot counter"},
        "unavailable": {"raw": None, "value": None, "type": None, "unit": None, "label": "Unavailable"},
    }
    fake_ng.add("POST", "exporter/configuration", body={**source, "typed": True, "properties": []},
                response=[{**row, "configuration": {}}])
    fake_ng.add("POST", "exporter/configuration", body={**source, "typed": True},
                response=[{**row, "configuration": cells}])
    offer_target = {"object_ref": obj} if target == "object" else subject
    offered = _call("capabilities", None, store, ctx, fake_ng, catalog, clock,
                    {**offer_target, "kind_of": "properties", "query": "firmware"})
    assert offered.ok and offered.answer.empty is not None
    outcome = _call("read_properties", None, store, ctx, fake_ng, catalog, clock, {"subject": subject})
    assert outcome.ok, outcome.to_json()
    answer = outcome.answer
    assert answer.empty is None
    assert "read_properties" in " ".join(offered.answer.notes)
    [stored] = store.read_result_data(ctx, answer.refs_out.result_ref)["rows"]
    assert set(stored["properties"]) == set(cells)
    for key, cell in cells.items():
        assert {field: stored["properties"][key][field] for field in cell} == cell
    assert answer.rows[0]["properties"]["boot_counter"] == "0 (unit not supplied by XorMon)"
    assert stored["properties"]["unavailable"]["value"] is None
    assert {one.key for one in answer.refs_out.measure_refs} == set(cells)
    claim = _compose_property(ctx, store, clock, answer.refs_out.result_ref, "firmware_release")
    assert claim["verification"]["passed"] and "v2.4" in claim["text"]
    assert [payload for method, path, payload in fake_ng.requests if path == "exporter/configuration"] == [
        {**source, "typed": True}]
    firmware_ref = next(one.ref for one in answer.refs_out.measure_refs if one.key == "firmware_release")
    fake_ng.add("POST", "exporter/configuration",
                body={**source, "typed": True, "properties": ["firmware_release"]},
                response=[{**row, "configuration": cells}])
    selected = _call("read_properties", None, store, ctx, fake_ng, catalog, clock,
                     {"subject": subject, "property_refs": [firmware_ref]})
    assert selected.ok, selected.to_json()
    assert selected.answer.rows[0]["properties"] == {"firmware_release": "v2.4"}
    assert selected.answer.refs_out.measure_refs[0].ref == firmware_ref


def test_explicit_unknown_properties_do_not_open_an_all_properties_read(store, ctx, fake_ng, catalog, clock):
    # an undeclared name is read as asked; one the objects do not store is refused, never answered with every property
    obj = _object(store, ctx, "vm-green", "gateway-green")
    fake_ng.add("GET", measure.property_definitions_path("vmware", "vm"), response=[])
    row = {"item_id": "vm-green", "label": "gateway-green", "hw_type": "vmware", "subsystem": "vm"}
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ["vm-green"], "typed": True,
                                                        "properties": ["firmware_release"]},
                response=[{**row, "configuration": {}}])
    outcome = _call("read_properties", None, store, ctx, fake_ng, catalog, clock,
                    {"subject": {"object_ref": obj}, "properties": ["firmware_release"]})
    assert not outcome.ok and outcome.refusal.code == "unknown_measure"
    assert outcome.refusal.detail["unknown"] == ["firmware_release"]
    # NG was asked for that one key only: no configuration read without a property filter took place
    posted = [body for method, _path, body in fake_ng.requests if method == "POST"]
    assert posted and all(body.get("properties") == ["firmware_release"] for body in posted), posted


@pytest.mark.parametrize("wrong_kind", [False, True])
def test_a_wrong_property_ref_cannot_trigger_an_all_properties_read(store, ctx, fake_ng, catalog, clock, wrong_kind):
    obj = _object(store, ctx, "vm-green", "gateway-green")
    if wrong_kind:
        ref = _cpu(store, ctx)
    else:
        ref = store.allocate_ref(ctx, "p")
        store.put_measure_ref(ctx, MeasureRef(
            ref=ref, measure_kind="property", grain=Grain(platform="hyperv", kind="vm"),
            key="firmware_release", source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities")))
    outcome = _call("read_properties", None, store, ctx, fake_ng, catalog, clock,
                    {"subject": {"object_ref": obj}, "property_refs": [ref]})
    assert not outcome.ok
    assert outcome.refusal.code == ("wrong_ref_kind" if wrong_kind else "unknown_measure")
    assert fake_ng.requests == []
