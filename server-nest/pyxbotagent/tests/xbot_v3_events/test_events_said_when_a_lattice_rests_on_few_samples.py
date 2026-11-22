"""Stretches across XorMon's empty points are joined only where the spacing is sure, else those points are said."""

from __future__ import annotations

import pytest

from .test_events_in_a_series import MINUTE, _array, _bounds, _composed, _read, _record

COUNT_80 = {"kind": "count_above", "op": "gt", "value": 80}
WEEK = {"kind": "rolling", "rolling": "lastDay", "count": 7}
# gaps in minutes of process series NG records only in some hours, read hourly over 7 days
SPORADIC = {"five runs": [1260, 720, 240, 2220], "six runs": [360, 120, 420, 300, 1680]}


def _read_hours(store, ctx, clock, fake_ng, period, step: int, offsets: list[int]):
    obj, used = _array(store, ctx)
    first, end = _bounds(ctx, period)
    first *= 1000
    grid = {first + index * step * MINUTE: None for index in range((end * 1000 - first) // (step * MINUTE))}
    grid.update({first + offset * MINUTE: 90.0 for offset in offsets})
    _record(fake_ng, ctx, period, step, grid)
    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": used,
                                                 "period": period, "detect": COUNT_80}, "how long above 80?")
    assert outcome.ok, outcome.to_json()
    rows = store.read_result_data(ctx, outcome.answer.refs_out.result_ref)["events"]["rows"]
    [claim] = _composed(store, ctx, clock, outcome.answer)["claims"]
    assert claim["verification"]["passed"] is True
    return [((row["start"] - first) // MINUTE, row["minutes"]) for row in rows], claim["text"]


def _after(first: int, gaps: list[int]) -> list[int]:
    offsets = [first]
    for gap in gaps:
        offsets.append(offsets[-1] + gap)
    return offsets


def test_five_jittered_hourly_samples_make_one_stretch_and_say_the_empty_points_between_them(
        store, ctx, clock, fake_ng):
    last_5_hours = {"kind": "rolling", "rolling": "lastHour", "count": 5}
    rows, text = _read_hours(store, ctx, clock, fake_ng, last_5_hours, 5, [0, 60, 125, 180, 240])
    assert rows == [(0, 300)]
    assert ("SIM - 3par has only 5 samples in the window, too few to tell how far apart they are: XorMon holds no value at "
            "44 times between them") in text


def test_counterexample_six_jittered_hourly_samples_are_sure_and_say_no_empty_points(store, ctx, clock, fake_ng):
    last_6_hours = {"kind": "rolling", "rolling": "lastHour", "count": 6}
    rows, text = _read_hours(store, ctx, clock, fake_ng, last_6_hours, 5, [0, 60, 125, 180, 240, 300])
    assert rows == [(0, 360)]
    assert "in XorMon's samples 1 hour apart" in text and "XorMon holds no value at" not in text


def test_four_runs_that_fit_a_lattice_by_chance_say_the_hours_a_stretch_joins(store, ctx, clock, fake_ng):
    rows, text = _read_hours(store, ctx, clock, fake_ng, WEEK, 60, _after(600, [600, 540, 300]))
    assert rows[-1] == (1740, 600)
    assert "XorMon holds no value at 4 times between them" in text


@pytest.mark.parametrize("name", sorted(SPORADIC))
def test_sporadic_runs_over_a_week_stay_an_hour_each(store, ctx, clock, fake_ng, name):
    offsets = _after(600, SPORADIC[name])
    rows, text = _read_hours(store, ctx, clock, fake_ng, WEEK, 60, offsets)
    assert rows == [(offset, 60) for offset in offsets], text
    assert f"XorMon holds only {len(offsets)} of the 168 samples" in text
