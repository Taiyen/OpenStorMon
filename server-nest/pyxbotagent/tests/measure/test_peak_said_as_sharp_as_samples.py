"""The peak of each step is worded to match the samples it was actually taken from."""

from __future__ import annotations

from typing import Any

from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.period import step_took
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, tool_ctx
from pyxbotagent.tools import measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.registry import REGISTRY

NOW = SAMPLE_NOW_MS
NOW_S = NOW // 1000
DAY_MS = 86_400_000
SERIES = "exporter/timeseries"


def _object(store, ctx, item_id: str, name: str) -> str:
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, platform="nimble", kind="volume", name=name,
                    verified_by="search", verified_at=NOW, status="determined", candidates_found=1,
                    origin=Origin(turn_seq=1, how="named", phrase=name, from_ref=None, matched_words=None))
    store.put_object_ref(ctx, ref)
    return ref.ref


def _iops(store, ctx) -> str:
    ref = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric", grain=Grain(platform="nimble",
                                                                                         kind="volume"),
                     key="iops", unit="IOPS", label="IOPS", direction="higher_is_worse", source="ng-metadata",
                     origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, ref)
    return ref.ref


def _read(store, ctx, fake_ng, catalog, clock, *, objects: int, period: dict[str, Any], interval: int,
          start_s: int, sentence: str):
    refs = [_object(store, ctx, f"n-{n}", f"VOL-{n:02d}") for n in range(objects)]
    iops = _iops(store, ctx)
    fake_ng.add("POST", SERIES, body={"uuids": [f"n-{n}" for n in range(objects)], "metric": ["iops"],
                                      "start": start_s, "end": NOW_S, "overrideInterval": interval,
                                      "format": "json"},
                response={"metadata": {"start": start_s, "end": NOW_S},
                          "items": [{"item_id": f"n-{n}", "label": f"VOL-{n:02d}", "unit": "IOPS",
                                     "timeseries": {"2026-09-23T08:00:00.000Z": 500.0}} for n in range(objects)]})
    outcome = REGISTRY.call("read_series", tool_ctx(call=ctx, sentence=sentence, catalog=catalog, clock=clock),
                            store, fake_ng, {"subject": {"object_refs": refs}, "measure_ref": iops,
                                             "period": period})
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    return outcome


def test_the_words_follow_the_samples():
    assert step_took("max", 5) == "the highest 5-minute sample"
    assert step_took("min", 20) == "the lowest 20-minute sample"
    assert step_took("max", 60) == "the highest hourly average"
    assert step_took("max", 360) == "the highest 6-hour average"
    assert step_took("max", 1440) == "the highest daily average"
    # avg is always just "the average"; unknown sample length keeps the plain wording
    assert step_took("avg", 60) == "the average"
    assert step_took("max", None) == "the highest sample"


def test_a_peak_of_each_day_over_many_objects_is_said_as_the_highest_hourly_average(
        store, ctx, fake_ng, catalog, clock):
    start_s = (NOW - 30 * DAY_MS) // 1000
    outcome = _read(store, ctx, fake_ng, catalog, clock, objects=10, interval=60, start_s=start_s,
                    period={"kind": "rolling", "rolling": "lastMonth", "step": {"every": "day", "values": "max"}},
                    sentence="the peak IOPS of these volumes per day over the past 30 days")
    answer = outcome.answer
    assert outcome.ok and not fake_ng.unplayed()
    assert answer.summary["step"]["sample_minutes"] == 60
    assert "the highest hourly average of each day" in answer.window.label
    assert "the highest sample" not in answer.window.label
    result = store.get_result(ctx, answer.refs_out.result_ref)
    [value_column] = [one for one in result.columns if one.key == "value"]
    assert value_column.label == "IOPS, the highest hourly average of each day"


def test_one_object_over_a_few_days_keeps_its_5_minute_samples_said_as_samples(
        store, ctx, fake_ng, catalog, clock):
    start_s = (NOW - 3 * DAY_MS) // 1000
    outcome = _read(store, ctx, fake_ng, catalog, clock, objects=1, interval=5, start_s=start_s,
                    period={"kind": "rolling", "rolling": "lastDay", "count": 3,
                            "step": {"every": "day", "values": "max"}},
                    sentence="the peak IOPS of VOL-00 per day over the last 3 days")
    answer = outcome.answer
    assert outcome.ok and answer.summary["step"]["sample_minutes"] == 5
    assert "the highest 5-minute sample of each day" in answer.window.label
    assert "average" not in answer.window.label
