"""A course with no explicit step is read at NG's own resolution: 5 minutes for short windows, hourly for longer ones."""

from __future__ import annotations

from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.period import Window
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, tool_ctx
from pyxbotagent.tools import measure
from pyxbotagent.tools.measure import default_interval_minutes
from pyxbotagent.tools.registry import REGISTRY

NOW = SAMPLE_NOW_MS
NOW_S = NOW // 1000
MINUTE_MS = 60_000
HOUR_MS = 60 * MINUTE_MS
DAY_MS = 24 * HOUR_MS
SERIES = "exporter/timeseries"


def _window(length_ms: int) -> Window:
    return Window(kind="rolling", label="a window", from_=NOW - length_ms, to=NOW, timezone="Europe/Prague")


def test_today_yesterday_and_the_last_hours_are_read_at_five_minutes():
    for length in (HOUR_MS, 3 * HOUR_MS, 10 * HOUR_MS, DAY_MS, 35 * HOUR_MS):
        assert default_interval_minutes(_window(length)) == 5, length


def test_counterexample_thirty_days_are_read_as_hourly_averages():
    assert default_interval_minutes(_window(30 * DAY_MS)) == 60
    assert default_interval_minutes(_window(2 * DAY_MS)) == 60


def test_counterexample_a_day_of_too_many_objects_for_one_read_is_read_as_hourly_averages():
    # 288 five-minute samples a day: 50 objects would be 14 400, within one read; 100 would not
    assert default_interval_minutes(_window(DAY_MS), 50) == 5
    assert default_interval_minutes(_window(DAY_MS), 100) == 60


def test_a_window_shorter_than_five_minutes_is_read_by_the_minute():
    assert default_interval_minutes(_window(3 * MINUTE_MS)) == 1


def _host_and_cpu(store, ctx):
    obj = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="esx-4", platform="vmware", kind="esxi",
                    name="esxi-04", verified_by="search", verified_at=NOW, status="determined", candidates_found=1,
                    origin=Origin(turn_seq=1, how="named", phrase="esxi-04", from_ref=None, matched_words=None))
    store.put_object_ref(ctx, obj)
    cpu = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                     grain=Grain(platform="vmware", kind="esxi"), key="cpu_percent", unit="percent", label="CPU",
                     direction="higher_is_worse", source="ng-metadata", origin=MeasureOrigin(turn_seq=1,
                                                                                              how="capabilities"))
    store.put_measure_ref(ctx, cpu)
    return obj.ref, cpu.ref


def test_the_series_door_is_asked_for_five_minute_samples_of_the_last_hours(store, ctx, fake_ng, catalog, clock):
    obj, cpu = _host_and_cpu(store, ctx)
    start = (NOW - 3 * HOUR_MS) // 1000
    fake_ng.add("POST", SERIES, body={"uuids": ["esx-4"], "metric": ["cpu_percent"], "start": start, "end": NOW_S,
                                      "overrideInterval": 5, "format": "json"},
                response={"metadata": {"start": start, "end": NOW_S},
                          "items": [{"item_id": "esx-4", "label": "esxi-04", "metric": "cpu_percent [%]",
                                     "unit": "percent", "timeseries": {"2026-09-24T06:00:00.000Z": 40.0,
                                                                       "2026-09-24T06:05:00.000Z": 62.4}}]})
    tctx = tool_ctx(call=ctx, sentence="Show CPU of esxi-04 over the last 3 hours", catalog=catalog, clock=clock)
    outcome = REGISTRY.call("read_series", tctx, store, fake_ng, {
        "subject": {"object_ref": obj}, "measure_ref": cpu,
        "period": {"kind": "rolling", "rolling": "lastHour", "count": 3}})
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    assert outcome.ok, outcome.refusal
    assert outcome.answer.window.bucket_minutes == 5 and not fake_ng.unplayed()
    assert measure.SERIES_PATH == SERIES
