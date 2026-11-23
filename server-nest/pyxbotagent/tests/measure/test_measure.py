"""Tests for the measurement tools: request bodies, windows, filters, and what's stored vs answered."""

from __future__ import annotations

from datetime import datetime
from zoneinfo import ZoneInfo

import pytest

from pyxbotagent.compose.tables import page_of
from pyxbotagent.core import schemas
from pyxbotagent.core.envelope import EMPTY_MEANINGS
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, tool_ctx
from pyxbotagent.tools import measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.companions import TIE_LOOK
from pyxbotagent.tools.identity import display_fields, hit_of
from pyxbotagent.tools.registry import REGISTRY, load_tool_modules

PRAGUE = ZoneInfo("Europe/Prague")
NOW_S = SAMPLE_NOW_MS // 1000
TODAY_MS = int(datetime(2026, 9, 24, tzinfo=PRAGUE).timestamp() * 1000)
YESTERDAY_MS = int(datetime(2026, 9, 23, tzinfo=PRAGUE).timestamp() * 1000)
HOUR_MS = 3_600_000
TODAY = {"kind": "calendar", "calendar": "today"}


def put_object(store, ctx, item_id, name, *, platform="vmware", kind="vm", status="determined"):
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_="virtualization", platform=platform,
                    kind=kind, name=name, verified_by="search", verified_at=SAMPLE_NOW_MS, status=status,
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase=name, from_ref=None,
                                                      matched_words=None))
    store.put_object_ref(ctx, ref)
    return ref.ref


def put_measure(store, ctx, *, kind="metric", key="cpu_percent", label="CPU", unit="%"):
    ref = MeasureRef(ref=store.allocate_ref(ctx, "m" if kind == "metric" else "p"), measure_kind=kind,
                     grain=Grain(platform="vmware", kind="vm"), key=key, unit=unit, label=label,
                     direction="higher_is_worse", source="ng-metadata",
                     origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, ref)
    return ref.ref


def row(item_id, name, value, **extra):
    return {"item_id": item_id, "label": name, "hw_type": "vmware", "subsystem": "vm", "parent": "cluster-a",
            "contributed_key": "cpu_percent", "unit": "percent", "unit_shortcut": "%", "value": value, **extra}


def aggregate_answer(items, *, start_s, end_s, count=None, windows=None, **extra):
    return {"metadata": {"total": len(items), "returned": len(items), "interval": 1, "metric": ["cpu_percent"],
                         "coverage": [{"platform": "vmware", "key": "cpu_percent",
                                       "items_count": len(items) if count is None else count}],
                         "windows": windows or [{"label": "custom", "start": start_s, "end": end_s}]},
            "items": items, **extra}


def call(name, tctx, store, fake_ng, args):
    outcome = REGISTRY.call(name, tctx, store, fake_ng, args)
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    return outcome


def stored(store, ctx, ref):
    result = store.get_result(ctx, ref)
    schemas.validate(result.to_json(), "result#/$defs/Result")
    return result, store.read_result_data(ctx, ref)


def test_the_four_tools_register_under_their_signatures():
    assert "measure" in load_tool_modules()
    for name in ("read_metrics", "read_series", "distribution", "read_properties"):
        assert name in REGISTRY and name in schemas.tool_names()


def test_a_value_today_reads_the_exact_objects_from_local_midnight_and_answers_the_bounds_used(
        store, ctx, fake_ng, catalog, clock):
    obj = put_object(store, ctx, "vm-1", "app01")
    metric = put_measure(store, ctx)
    body = {"values": "avg", "metric": ["cpu_percent"], "scope": {"kind": "vm", "platforms": ["vmware"],
                                                                   "item_ids": ["vm-1"]},
            "start": TODAY_MS, "end": SAMPLE_NOW_MS}
    fake_ng.add("POST", "exporter/timeseries/aggregate", body=body, response=aggregate_answer(
        [row("vm-1", "app01", 42.5, display={"value": 43, "unit": "%"})], start_s=TODAY_MS // 1000, end_s=NOW_S))
    # the average named is said with the others of its window, read from the samples (none here)
    fake_ng.add("POST", "exporter/timeseries", body={"uuids": ["vm-1"], "metric": ["cpu_percent"],
                                                     "start": TODAY_MS // 1000, "end": NOW_S, "overrideInterval": 5,
                                                     "format": "json"}, response={"items": []})
    tctx = tool_ctx(call=ctx, sentence="What is the average CPU of app01 today?", catalog=catalog, clock=clock)

    outcome = call("read_metrics", tctx, store, fake_ng,
                   {"subject": {"object_ref": obj}, "measure_ref": metric, "period": TODAY})

    answer = outcome.answer
    assert outcome.ok and not fake_ng.unplayed()
    assert (answer.window.kind, answer.window.label, answer.window.timezone) == ("calendar", "today so far",
                                                                                  "Europe/Prague")
    assert (answer.window.from_, answer.window.to) == (TODAY_MS, NOW_S * 1000)
    assert answer.rows == [{"object_ref": obj, "name": "app01", "platform": "vmware", "kind": "vm",
                            "parent": "cluster-a", "key": "cpu_percent", "unit": "%", "value": 42.5,
                            "text": "43 %"}]
    assert answer.refs_out.selection_ref is None  # named objects stay in the result's subject
    result, data = stored(store, ctx, answer.refs_out.result_ref)
    assert result.subject.object_refs == [obj] and result.values_mode == "avg" and result.complete
    # model reads the same words the stored result keeps
    assert result.summary["row_kind"] == answer.summary["row_kind"] == "measurement"
    assert result.summary["rows_are"] == "objects, each with its avg CPU"
    assert data["rows"][0]["item_id"] == "vm-1" and result.window == answer.window


def test_a_calendar_word_answered_over_a_rolling_period_is_refused_before_ng_is_asked(
        store, ctx, fake_ng, catalog, clock):
    obj = put_object(store, ctx, "vm-1", "app01")
    metric = put_measure(store, ctx)
    tctx = tool_ctx(call=ctx, sentence="What was the CPU of app01 today?", catalog=catalog, clock=clock)

    outcome = call("read_metrics", tctx, store, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": metric,
                                                          "period": {"kind": "rolling", "rolling": "lastDay"}})

    assert outcome.refusal_code == "period_mismatch"
    assert outcome.refusal.detail["offer"] == [TODAY]
    assert fake_ng.requests == []


def test_a_ranking_over_a_scope_says_what_it_left_out_and_keeps_the_ranked_set(store, ctx, fake_ng, tctx):
    metric = put_measure(store, ctx)
    start = SAMPLE_NOW_MS - HOUR_MS
    body = {"values": "avg", "metric": ["cpu_percent"], "scope": {"kind": "vm", "platforms": ["vmware"]},
            "start": start, "end": SAMPLE_NOW_MS, "ordering": {"direction": "desc", "limit": 2 + TIE_LOOK}}
    fake_ng.add("POST", "exporter/timeseries/aggregate", body=body, response=aggregate_answer(
        [row("vm-4", "db04", 91.0), row("vm-2", "app02", 77.0)], start_s=start // 1000, end_s=NOW_S, count=5))

    outcome = call("read_metrics", tctx, store, fake_ng, {
        "subject": {"scope": {"kind": "vm", "platform": "vmware"}}, "measure_ref": metric,
        "period": {"kind": "rolling", "rolling": "lastHour"}, "ordering": {"direction": "desc", "limit": 2}})

    answer = outcome.answer
    assert (answer.narrowed.asked, answer.narrowed.outside) == (5, 3)
    assert answer.missing_ids == [] and answer.empty is None
    assert answer.page.order == "highest avg CPU first"
    made = [one.ref for one in answer.refs_out.object_refs]
    assert [one["object_ref"] for one in answer.rows] == made and len(made) == 2
    assert {one.status for one in answer.refs_out.object_refs} == {"determined"}
    for ref in made:
        schemas.validate(store.get_object_ref(ctx, ref).to_json(), "object-ref#/$defs/ObjectRef")
    selection = store.get_selection(ctx, answer.refs_out.selection_ref)
    schemas.validate(selection.to_json(), "selection#/$defs/Selection")
    assert selection.item_ids == ["vm-4", "vm-2"] and selection.order.direction == "desc"
    assert selection.result_ref == answer.refs_out.result_ref and selection.narrowed == answer.narrowed


def test_a_filter_nothing_passed_is_an_answer_about_the_named_set_never_unknown_objects(store, ctx, fake_ng, tctx):
    first = put_object(store, ctx, "vm-1", "app01")
    second = put_object(store, ctx, "vm-2", "app02")
    metric = put_measure(store, ctx)
    # no statistic named and no sentence: the threshold tests each object's peak
    body = {"values": "max", "metric": ["cpu_percent"],
            "scope": {"kind": "vm", "platforms": ["vmware"], "item_ids": ["vm-1", "vm-2"]},
            "start": TODAY_MS, "end": SAMPLE_NOW_MS,
            "metricFilter": {"operator": "gt", "value": 90, "statistic": "max", "metric": "cpu_percent"}}
    fake_ng.add("POST", "exporter/timeseries/aggregate", body=body,
                response=aggregate_answer([], start_s=TODAY_MS // 1000, end_s=NOW_S, count=2))

    outcome = call("read_metrics", tctx, store, fake_ng, {
        "subject": {"object_refs": [first, second]}, "measure_ref": metric, "period": TODAY,
        "filter": {"op": "gt", "value": 90}})

    answer = outcome.answer
    assert answer.empty.statement == EMPTY_MEANINGS["read_metrics/narrowed"][0]
    assert (answer.narrowed.asked, answer.narrowed.outside) == (2, 2)
    assert answer.missing_ids == [] and answer.rows == []


def test_what_the_door_dropped_goes_to_missing_ids_and_coverage_and_the_answer_is_not_complete(
        store, ctx, fake_ng, tctx):
    metric = put_measure(store, ctx)
    body = {"values": "avg", "metric": ["cpu_percent"], "scope": {"kind": "vm", "platforms": ["vmware"]},
            "start": TODAY_MS, "end": SAMPLE_NOW_MS, "set_aggregate": "sum"}
    total = {"label": "vm", "value": 120.0, "unit": "percent", "unit_shortcut": "%", "items_count": 2,
             "items_dropped": {"acl": 1, "no_data": 1}}
    fake_ng.add("POST", "exporter/timeseries/aggregate", body=body, response=aggregate_answer(
        [row("vm-1", "app01", 50.0), row("vm-2", "app02", 70.0), row("vm-3", "app03", None)],
        start_s=TODAY_MS // 1000, end_s=NOW_S, set=total))

    outcome = call("read_metrics", tctx, store, fake_ng, {
        "subject": {"scope": {"kind": "vm", "platform": "vmware"}}, "measure_ref": metric, "period": TODAY,
        "set_aggregate": "sum"})

    answer = outcome.answer
    assert answer.missing_ids == ["vm-3"]
    assert answer.coverage.items_dropped.model_dump() == {"no_data": 1, "acl": 1, "other": 0}
    assert answer.extras["set_value"] == {"number": 120.0, "unit": "%", "text": "120 %"}
    assert "not all there is" in answer.page.shows and "not visible" in answer.page.note
    result, _data = stored(store, ctx, answer.refs_out.result_ref)
    assert result.complete is False and result.missing_ids == ["vm-3"]
    assert store.get_selection(ctx, answer.refs_out.selection_ref).complete is False


def test_two_periods_come_back_side_by_side_with_both_bounds(store, ctx, fake_ng, tctx):
    obj = put_object(store, ctx, "vm-1", "app01")
    metric = put_measure(store, ctx)
    today = {"start": TODAY_MS // 1000, "end": NOW_S}
    yesterday = {"start": YESTERDAY_MS // 1000, "end": TODAY_MS // 1000}
    body = {"values": "max", "metric": ["cpu_percent"],
            "scope": {"kind": "vm", "platforms": ["vmware"], "item_ids": ["vm-1"]}, "windows": [today, yesterday]}
    paired = row("vm-1", "app01", None, values=[40.0, 55.0], delta={"absolute": 15.0, "percent": 37.5})
    del paired["value"]
    fake_ng.add("POST", "exporter/timeseries/aggregate", body=body, response=aggregate_answer(
        [paired], start_s=0, end_s=0, windows=[{"label": "custom", **today}, {"label": "custom", **yesterday}]))

    outcome = call("read_metrics", tctx, store, fake_ng, {
        "subject": {"object_ref": obj}, "measure_ref": metric, "period": TODAY, "values": "max",
        "compare_period": {"kind": "calendar", "calendar": "yesterday"}})

    answer = outcome.answer
    assert (answer.rows[0]["value"], answer.rows[0]["compare_value"]) == (40.0, 55.0)
    assert [(one["from"], one["to"]) for one in answer.extras["windows"]] == [
        (TODAY_MS, NOW_S * 1000), (YESTERDAY_MS, TODAY_MS)]


def test_access_lost_to_a_named_object_is_a_refusal_not_an_empty_answer(store, ctx, fake_ng, tctx):
    obj = put_object(store, ctx, "vm-1", "app01")
    metric = put_measure(store, ctx)
    body = {"values": "avg", "metric": ["cpu_percent"],
            "scope": {"kind": "vm", "platforms": ["vmware"], "item_ids": ["vm-1"]},
            "start": TODAY_MS, "end": SAMPLE_NOW_MS}
    fake_ng.add("POST", "exporter/timeseries/aggregate", body=body,
                error={"status": 403, "body": "Item not visible"})

    outcome = call("read_metrics", tctx, store, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": metric,
                                                          "period": TODAY})
    assert outcome.refusal_code == "no_access"


@pytest.mark.parametrize("case, code", [("property", "wrong_ref_kind"), ("other_kind", "unknown_measure")])
def test_a_measure_that_does_not_fit_the_subject_is_refused_by_name(store, ctx, fake_ng, tctx, case, code):
    obj = put_object(store, ctx, "h-1", "esx01", kind="host" if case == "other_kind" else "vm")
    # NG lists no VM under the host: no put-right to a scope under it (a refusal by name, as before)
    fake_ng.add("POST", "architecture/items", body={"subject": {"subsystem": "vm", "hw_type": "vmware",
                                                                "container": {"item_id": "h-1"}}, "count": True},
                response={"count": 0, "items": []})
    ref = put_measure(store, ctx, kind="property", key="os") if case == "property" else put_measure(store, ctx)
    outcome = call("read_metrics", tctx, store, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": ref,
                                                          "period": TODAY})
    # refused before any value is read: at most the count of the members under the object, for a put-right
    assert outcome.refusal_code == code
    assert all(path == "architecture/items" and body.get("count") for _method, path, body in fake_ng.requests)


def test_a_series_keeps_its_points_as_result_data_and_answers_a_summary(store, ctx, fake_ng, tctx):
    obj = put_object(store, ctx, "vm-1", "app01")
    metric = put_measure(store, ctx)
    # a day is read at NG's own resolution for it, five minutes
    body = {"uuids": ["vm-1"], "metric": ["cpu_percent"], "start": YESTERDAY_MS // 1000, "end": TODAY_MS // 1000,
            "overrideInterval": 5, "format": "json"}
    fake_ng.add("POST", "exporter/timeseries", body=body, response={
        "metadata": {"total": 1, "interval": 5, "start": YESTERDAY_MS // 1000, "end": TODAY_MS // 1000},
        "items": [{"item_id": "vm-1", "label": "app01", "parent": "cluster-a", "metric": "cpu_percent [%]",
                   "unit": "percent", "unit_shortcut": "%",
                   "timeseries": {"2026-09-22T23:00:00.000Z": 30.0, "2026-09-22T22:00:00.000Z": 80.0,
                                  "2026-09-23T00:00:00.000Z": None}}]})

    outcome = call("read_series", tctx, store, fake_ng, {
        "subject": {"object_ref": obj}, "measure_ref": metric,
        "period": {"kind": "calendar", "calendar": "yesterday"}})

    answer = outcome.answer
    peak_at = int(datetime.fromisoformat("2026-09-22T22:00:00+00:00").timestamp() * 1000)
    assert answer.extras["series"] == [{"object_ref": obj, "points": 3, "peak": {"value": 80.0, "at": peak_at},
                                        "min": {"value": 30.0, "at": peak_at + HOUR_MS}, "avg": 55.0,
                                        "last": {"value": 30.0, "at": peak_at + HOUR_MS}}]
    assert answer.rows == [] and answer.window.bucket_minutes == 5
    result, data = stored(store, ctx, answer.refs_out.result_ref)
    assert (result.series_count, result.point_count) == (1, 3)
    assert result.summary["row_kind"] == answer.summary["row_kind"] == "series"
    assert data["series"][0]["points"] == [[peak_at, 80.0], [peak_at + HOUR_MS, 30.0],
                                           [peak_at + 2 * HOUR_MS, None]]


def test_a_distribution_answers_compact_bins_and_keeps_the_values_per_object(store, ctx, fake_ng, tctx):
    metric = put_measure(store, ctx)
    body = {"values": "avg", "metric": ["cpu_percent"], "scope": {"kind": "vm", "platforms": ["vmware"]},
            "start": TODAY_MS, "end": SAMPLE_NOW_MS, "bins": 2}
    histogram = {"platform": "vmware", "kind": "vm", "key": "cpu_percent", "label": "CPU", "unit": "percent",
                 "unit_shortcut": "%", "item_count": 3, "measured_count": 2, "missing_count": 1,
                 "bins": [{"lower": 10.0, "upper": 50.0, "upper_inclusive": False, "count": 1},
                          {"lower": 50.0, "upper": 90.0, "upper_inclusive": True, "count": 1}]}
    fake_ng.add("POST", "exporter/timeseries/distribution", body=body, response={
        **aggregate_answer([row("vm-1", "app01", 10.0), row("vm-2", "app02", 90.0), row("vm-3", "app03", None)],
                           start_s=TODAY_MS // 1000, end_s=NOW_S),
        "distribution": {"axis": "items", "bins_requested": 2, "histograms": [histogram]}})

    outcome = call("distribution", tctx, store, fake_ng, {
        "subject": {"scope": {"kind": "vm", "platform": "vmware"}}, "measure_ref": metric, "period": TODAY,
        "bins": 2})

    answer = outcome.answer
    assert answer.extras["histograms"][0]["bins"] == [[10.0, 50.0, 1], [50.0, 90.0, 1]]
    assert answer.missing_ids == ["vm-3"] and answer.empty is None and answer.rows == []
    _result, data = stored(store, ctx, answer.refs_out.result_ref)
    assert _result.summary["row_kind"] == "measurement"  # the stored rows are the values per object
    assert [one["value"] for one in data["rows"]] == [10.0, 90.0, None]
    assert store.get_selection(ctx, answer.refs_out.selection_ref).item_ids == ["vm-1", "vm-2", "vm-3"]


PROPS = [{"property_name": "os", "label": "Guest OS"}, {"property_name": "cpu_count", "label": "vCPU"}]


def test_an_unknown_property_name_is_refused_with_the_known_ones(store, ctx, fake_ng, tctx):
    # a name NG neither declares nor stores on the objects: the read finds no such key, so it is refused
    obj = put_object(store, ctx, "vm-1", "app01")
    fake_ng.add("GET", "exporter/v1/props/vmware/vm", response=PROPS)
    row = {"item_id": "vm-1", "label": "app01", "hw_type": "vmware", "subsystem": "vm"}
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ["vm-1"], "typed": True, "properties": ["colour"]},
                response=[{**row, "configuration": {}}])
    outcome = call("read_properties", tctx, store, fake_ng, {"subject": {"object_ref": obj},
                                                             "properties": ["colour"]})
    assert outcome.refusal_code == "unknown_measure"
    assert outcome.refusal.detail["known"] == {"vmware/vm": ["os", "cpu_count"]}


def test_properties_are_read_as_of_now_and_an_empty_value_is_not_a_missing_one(store, ctx, fake_ng, tctx):
    first = put_object(store, ctx, "vm-1", "app01")
    second = put_object(store, ctx, "vm-2", "app02")
    fake_ng.add("GET", "exporter/v1/props/vmware/vm", response=PROPS)
    body = {"uuids": ["vm-1", "vm-2"], "typed": True, "properties": ["os", "cpu_count"]}

    def cell(raw, value, kind="string", unit=None):
        return {"raw": raw, "value": value, "unit": unit, "type": kind, "label": raw}

    fake_ng.add("POST", "exporter/configuration", body=body, response=[
        {"item_id": "vm-2", "label": "app02", "hw_type": "vmware", "subsystem": "vm", "parent": "cluster-a",
         "configuration": {"os": cell("", "")}},
        {"item_id": "vm-1", "label": "app01", "hw_type": "vmware", "subsystem": "vm", "parent": "cluster-a",
         "configuration": {"os": cell("Linux", "Linux"), "cpu_count": cell("4", 4, "number")}}])

    outcome = call("read_properties", tctx, store, fake_ng, {
        "subject": {"object_refs": [first, second]}, "properties": ["Guest OS", "cpu_count"]})

    answer = outcome.answer
    assert answer.extras["read_at"] == SAMPLE_NOW_MS
    assert answer.missing_ids == ["vm-2"] and answer.empty is None
    assert answer.rows[0]["properties"] == {"os": "Linux", "cpu_count": "4"}
    result, data = stored(store, ctx, answer.refs_out.result_ref)
    assert result.freshness.read_at == SAMPLE_NOW_MS and result.window is None
    assert result.summary["row_kind"] == answer.summary["row_kind"] == "properties"
    assert data["rows"][1]["properties"] == {"os": {"value": "", "unit": None, "raw": "", "type": "string",
                                                    "label": "", "text": ""}}


def _busiest(store, ctx, fake_ng, tctx, items):
    metric = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric", grain=Grain(platform="vmware",
                                                                                              kind="esxi"),
                        key="cpu_percent", unit="%", label="CPU", direction="higher_is_worse", source="ng-metadata",
                        origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, metric)
    metric = metric.ref
    start = SAMPLE_NOW_MS - HOUR_MS
    body = {"values": "avg", "metric": ["cpu_percent"], "scope": {"kind": "esxi", "platforms": ["vmware"]},
            "start": start, "end": SAMPLE_NOW_MS, "ordering": {"direction": "desc", "limit": 5 + TIE_LOOK}}
    fake_ng.add("POST", "exporter/timeseries/aggregate", body=body,
                response=aggregate_answer(items, start_s=start // 1000, end_s=NOW_S, count=len(items)))
    outcome = call("read_metrics", tctx, store, fake_ng, {
        "subject": {"scope": {"kind": "esxi", "platform": "vmware"}}, "measure_ref": metric,
        "period": {"kind": "rolling", "rolling": "lastHour"}, "ordering": {"direction": "desc", "limit": 5}})
    assert outcome.ok, outcome.refusal
    return outcome.answer, stored(store, ctx, outcome.answer.refs_out.result_ref)


def _esxi(item_id, name, value, parent, **identity):
    return {**row(item_id, name, value), "subsystem": "esxi", "parent": parent, **identity}


def test_a_ranked_objects_parent_named_by_its_id_is_a_link_and_two_of_one_name_part(store, ctx, fake_ng, tctx):
    # rows as they'd look once the door names the parent's id, kind and platform, not just its name
    fake_ng.add("GET", "architecture/classes", response=[{"class": "virtualization", "label": "Server",
                                                          "active": True}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_types", response=[{"hw_type": "vmware",
                                                                                "label": "VMware"}])
    # NG listed both vCenters earlier, each with its page
    pages = {item_id: f"/virtualization/vmware/vcenter-totals?item_id={item_id}" for item_id in ("vc-3", "vc-1")}
    for item_id, page in pages.items():
        display_fields(None, class_="virtualization", platform="vmware", kind="vcenter", item_id=item_id,
                       hit=hit_of({"item_id": item_id, "label": item_id, "hw_type": "vmware", "subsystem": "vcenter",
                                   "ui_path": page}))
    answer, (result, data) = _busiest(store, ctx, fake_ng, tctx, [
        _esxi("h-3a", "esxi-03.production.lab.local", 71.0, "SIM - vmware - 3", parent_id="vc-3",
              parent_subsystem="vcenter", parent_hw_type="vmware"),
        _esxi("h-1", "esxi-01.production.lab.local", 64.0, "SIM - vmware", parent_id="vc-1",
              parent_subsystem="vcenter", parent_hw_type="vmware"),
        _esxi("h-3b", "esxi-03.production.lab.local", 52.0, "SIM - vmware", parent_id="vc-1",
              parent_subsystem="vcenter", parent_hw_type="vmware")])
    parents = [one["parent_cell"] for one in data["rows"]]
    assert [one["item_id"] for one in parents] == ["vc-3", "vc-1", "vc-1"]
    assert [one["link"] for one in parents] == [pages["vc-3"], pages["vc-1"], pages["vc-1"]]
    assert {one.key: one.kind for one in result.columns}["parent"] == "link"
    # the table links the parent; the row and model still keep its name, not its id or path
    cells = page_of(result, data, access_checked_at=0)
    at = [column["key"] for column in cells["columns"]].index("parent")
    assert [row[at]["item_id"] for row in cells["rows"]] == ["vc-3", "vc-1", "vc-1"]
    assert [one["parent"] for one in data["rows"]] == ["SIM - vmware - 3", "SIM - vmware", "SIM - vmware"]
    assert [one["parent"] for one in answer.rows] == ["SIM - vmware - 3", "SIM - vmware", "SIM - vmware"]
    assert not [one for one in answer.rows if "parent_cell" in one]


def test_counterexample_a_parent_the_door_names_only_by_its_name_stays_text(store, ctx, fake_ng, tctx):
    # counterexample: door names the parent by name only, so nothing gets linked
    answer, (_result, data) = _busiest(store, ctx, fake_ng, tctx, [
        _esxi("h-3a", "esxi-03.production.lab.local", 71.0, "SIM - vmware - 3"),
        _esxi("h-3b", "esxi-03.production.lab.local", 52.0, "SIM - vmware")])
    assert [one["parent"] for one in data["rows"]] == ["SIM - vmware - 3", "SIM - vmware"]
    assert not [one for one in data["rows"] if "parent_cell" in one]
