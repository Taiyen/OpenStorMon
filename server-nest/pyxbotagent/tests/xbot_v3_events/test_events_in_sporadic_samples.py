"""Samples of a process NG records only in some hours are never joined across NG's empty hours unsaid."""

from __future__ import annotations

import pytest

from .test_events_in_a_series import MINUTE, _array, _bounds, _composed, _read, _record

COUNT_80 = {"kind": "count_above", "op": "gt", "value": 80}
WEEK = {"kind": "rolling", "rolling": "lastDay", "count": 7}
# gaps in minutes of linux process series that NG records only in some hours, read hourly over 7 days
SPORADIC = {"job.1705544": [1140, 840, 1260], "job.1704861": [480, 300, 1020, 300, 1140, 480],
            "job.1494384": [360, 120, 420, 300]}


def _week(store, ctx, clock, fake_ng, gaps):
    obj, used = _array(store, ctx)
    first, end = _bounds(ctx, WEEK)
    first *= 1000
    grid = {first + index * 60 * MINUTE: None for index in range((end * 1000 - first) // (60 * MINUTE))}
    at = 600
    grid[first + at * MINUTE] = 90.0
    for gap in gaps:
        at += gap
        grid[first + at * MINUTE] = 90.0
    _record(fake_ng, ctx, WEEK, 60, grid)
    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": used,
                                                 "period": WEEK, "detect": COUNT_80},
                    "how long above 80 in the last 7 days?")
    assert outcome.ok, outcome.to_json()
    data = store.read_result_data(ctx, outcome.answer.refs_out.result_ref)
    [claim] = _composed(store, ctx, clock, outcome.answer)["claims"]
    return data, claim


@pytest.mark.parametrize("name", sorted(SPORADIC))
def test_sporadic_hourly_samples_are_not_joined_across_ng_empty_hours_unsaid(store, ctx, clock, fake_ng, name):
    gaps = SPORADIC[name]
    data, claim = _week(store, ctx, clock, fake_ng, gaps)
    rows = data["events"]["rows"]
    joined = len(rows) < len(gaps) + 1
    assert not joined or "NG holds no value at" in claim["text"], (name, claim["text"])


def test_counterexample_daily_samples_with_jittered_stamps_stay_daily(store, ctx, clock, fake_ng):
    data, claim = _week(store, ctx, clock, fake_ng, [1440, 1380, 1500, 1440, 1440])
    [one] = data["events"]["objects"]
    assert one["resolution_minutes"] == 1440 and one["minutes_past"] == 8640, one
