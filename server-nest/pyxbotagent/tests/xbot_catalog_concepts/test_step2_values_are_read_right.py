"""Step 2: the tools read NG's values right whatever the model does - the catalogue's unit only where it holds, no
number NG cannot hold, no key it marks not to use - and the composed answer says them so."""

from __future__ import annotations

import pytest

from pyxbotagent.core.refs import Order, Recipe, Selection, SelectionOrigin
from pyxbotagent.testing import SAMPLE_NOW_MS, tool_ctx
from pyxbotagent.tools.measure import AGGREGATE_PATH, property_definitions_path

HOUR_MS = 3_600_000


def _stored(bench, platform, kind, name, item_id, configuration, *, declared=None, metrics=None, asked=None):
    bench.architecture()
    obj = bench.obj(name, item_id, platform=platform, kind=kind)
    bench.ng.add("GET", property_definitions_path(platform, kind), response=declared or [])
    bench.definitions(platform, kind, metrics=metrics, properties=declared or [])
    bench.ng.add("GET", "global_status", params={"item_id": item_id}, response=[])
    body = {"uuids": [item_id], "typed": True}
    if asked:
        body["properties"] = asked
    bench.ng.add("POST", "exporter/configuration", body=body, response=[{
        "item_id": item_id, "label": name, "hw_type": platform, "subsystem": kind, "configuration": configuration}])
    return obj


def _said(bench, answer, key) -> str:
    ref = answer.refs_out.result_ref
    message = bench.compose({"kind": "property", "result_refs": [ref], "property": key}, fresh={ref})
    return " ".join(one["text"] for one in message["claims"])


def test_a_3par_volume_size_kept_in_mib_is_said_as_500_gib(bench):
    obj = _stored(bench, "3par", "volume", "vv_db_prod_01", "vv-1",
                  {"size": {"value": 512000, "raw": "512000", "unit": None, "type": "number", "label": "Size"}})
    answer = bench.run("read_properties", {"subject": {"object_ref": obj.ref}})
    said = _said(bench, answer, "size")
    assert "500 GiB" in said and "512000" not in said


def test_aws_rds_storage_ng_declares_in_bytes_is_said_as_100_gib(bench):
    declared = [{"property_name": "storage", "label": "Storage Size", "unit": "bytes"}]
    obj = _stored(bench, "aws", "rds", "prod-db", "rds-1", {
        "storage": {"value": 107374182400, "raw": "107374182400", "unit": "bytes", "type": "number",
                    "label": "Storage Size"}}, declared=declared, asked=["storage"])
    answer = bench.run("read_properties", {"subject": {"object_ref": obj.ref}, "properties": ["storage"]})
    said = _said(bench, answer, "storage")
    assert "100 GiB" in said and "EiB" not in said


@pytest.mark.parametrize("raw", ["-Infinity", "Infinity", "NaN"])
def test_a_value_ng_cannot_hold_is_said_as_no_valid_value_never_its_text(bench, raw):
    obj = _stored(bench, "veeam", "device", "Archive_ReFS", "rep-1", {
        "capacity_free": {"value": None, "raw": raw, "unit": None, "type": "number", "label": "Free"}})
    answer = bench.run("read_properties", {"subject": {"object_ref": obj.ref}})
    said = _said(bench, answer, "capacity_free")
    assert "XorMon holds no valid value" in said and raw not in said


def test_ds_provisioned_read_beside_ds_used_is_never_said_as_a_number(bench):
    declared = [{"property_name": "ds_provisioned", "label": "Provisioned"}, {"property_name": "ds_used",
                                                                            "label": "Used"}]
    cell = {"value": 85939077038080, "raw": "85939077038080", "unit": "bytes", "type": "number"}
    obj = _stored(bench, "vmware", "datastore", "vmfs-prod-04", "ds-4",
                  {"ds_provisioned": {**cell, "label": "Provisioned"}, "ds_used": {**cell, "label": "Used"}},
                  declared=declared, asked=["ds_provisioned", "ds_used"])
    answer = bench.run("read_properties", {"subject": {"object_ref": obj.ref},
                                           "properties": ["ds_provisioned", "ds_used"]})
    said = _said(bench, answer, "ds_provisioned")
    assert "not used here" in said and "85939077038080" not in said and "78.2 TiB" not in said


def test_ds_provisioned_alone_is_refused_naming_the_provisioned_metric(bench):
    declared = [{"property_name": "ds_provisioned", "label": "Provisioned"}]
    obj = _stored(bench, "vmware", "datastore", "vmfs-prod-04", "ds-4", {
        "ds_provisioned": {"value": 85939077038080, "raw": "85939077038080", "unit": "bytes", "type": "number"}},
        declared=declared, metrics=[{"metric": "disk_provisioned", "label": "Provisioned", "unit": "bytes"}],
        asked=["ds_provisioned"])
    outcome = bench.call("read_properties", {"subject": {"object_ref": obj.ref}, "properties": ["ds_provisioned"]})
    assert outcome.refusal.code == "unknown_measure" and "copy of the used space" in outcome.refusal.message
    assert outcome.refusal.detail["instead"] == {"measure_kind": "metric", "key": "disk_provisioned"}


def test_narrowing_by_ds_provisioned_is_refused(bench):
    bench.architecture()
    obj = bench.obj("vmfs-prod-04", "ds-4", platform="vmware", kind="datastore")
    held = Selection(ref=bench.store.allocate_ref(bench.ctx, "s"), recipe=Recipe(tool="list_objects", args={}),
                     item_ids=[obj.item_id], order=Order(label="as listed"), complete=True, total_count=1,
                     origin=SelectionOrigin(turn_seq=1, operation="tool"), created_at=bench.clock())
    bench.store.put_selection(bench.ctx, held)
    bench.ng.add("POST", "exporter/configuration", body={"uuids": ["ds-4"], "typed": True,
                                                         "properties": ["ds_provisioned"]}, response=[{
        "item_id": "ds-4", "label": "vmfs-prod-04", "hw_type": "vmware", "subsystem": "datastore",
        "configuration": {"ds_provisioned": {"value": 85939077038080, "raw": "85939077038080", "unit": "bytes",
                                             "type": "number"}}}])
    outcome = bench.call("narrow_selection", {"selection_ref": held.ref, "conditions": [
        {"key": "ds_provisioned", "op": "gt", "value": 1}]})
    assert not outcome.ok and outcome.refusal.code == "unknown_measure"
    assert "copy of the used space" in outcome.refusal.message


def test_capabilities_never_offers_a_key_marked_not_to_use(bench):
    bench.architecture()
    obj = bench.obj("vmfs-prod-04", "ds-4", platform="vmware", kind="datastore")
    bench.definitions("vmware", "datastore",
                      metrics=[{"metric": "disk_provisioned", "label": "Provisioned", "unit": "bytes"}],
                      properties=[{"property_name": "ds_provisioned", "label": "Provisioned"}])
    answer = bench.run("capabilities", {"object_ref": obj.ref, "query": "provisioned"})
    assert {one["label"] + ":" + one["measure_kind"] for one in answer.extras["measures"]} == {"Provisioned:metric"}


def test_a_value_beside_or_in_a_capacity_table_goes_through_the_catalogue(ctx, clock, signed_catalog):
    from pyxbotagent.tools.capacity import EVIDENCE as CAPACITY_EVIDENCE
    from pyxbotagent.tools.measure import _capacity_read
    from pyxbotagent.tools.tabular import _why_none

    tctx = tool_ctx(call=ctx, catalog=signed_catalog, clock=clock)
    row = {"unit": "bytes", "shortcut": "B", "label": "Used"}
    said = _capacity_read(tctx, "ds8k", "pool", [{**row, "key": "logical_capacity_used", "value": 4.189e11},
                                                 {**row, "key": "capacity_used", "value": 2.476e11}])
    assert [one["key"] for one in said] == ["capacity_used"]
    assert CAPACITY_EVIDENCE[_why_none({"value": None, "not_used": "inconsistent"})].startswith("Not used here")
    assert CAPACITY_EVIDENCE[_why_none({"value": None, "no_value_reason": "x"})] == "NG holds no valid value"


def test_a_flagged_key_without_a_sample_is_not_said_to_hold_an_impossible_value(bench):
    bench.architecture()
    obj = bench.obj("Archive_ReFS", "rep-1", platform="veeam", kind="device")
    measure = bench.metric("veeam", "device", "capacity_free", "Free", "bytes", family="capacity")
    start = SAMPLE_NOW_MS - HOUR_MS
    bench.ng.add("POST", AGGREGATE_PATH, body={
        "values": "avg", "metric": ["capacity_free"],
        "scope": {"kind": "device", "platforms": ["veeam"], "item_ids": ["rep-1"]},
        "start": start, "end": SAMPLE_NOW_MS}, response={
        "metadata": {"total": 1, "returned": 1, "metric": ["capacity_free"],
                     "coverage": [{"platform": "veeam", "key": "capacity_free", "items_count": 0}],
                     "windows": [{"label": "custom", "start": start // 1000, "end": SAMPLE_NOW_MS // 1000}]},
        "items": [{"item_id": "rep-1", "label": "Archive_ReFS", "hw_type": "veeam", "subsystem": "device",
                   "contributed_key": "capacity_free", "unit": "bytes", "value": None}]})
    outcome = bench.call("read_metrics", {"subject": {"object_ref": obj.ref}, "measure_ref": measure,
                                          "period": {"kind": "rolling", "rolling": "lastHour"}, "values": "avg"})
    if outcome.ok:
        rows = bench.store.read_result_data(bench.ctx, outcome.answer.refs_out.result_ref)["rows"]
        assert not any(row.get("no_value_reason") for row in rows)
        assert not any("NG holds no valid value" in one for one in outcome.answer.notes)
    else:
        assert "NG holds no valid value" not in outcome.refusal.message
