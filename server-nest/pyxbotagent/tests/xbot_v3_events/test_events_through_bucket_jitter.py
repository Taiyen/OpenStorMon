"""Hourly samples whose XorMon bucket stamps jitter by one 5-minute step keep their hourly spacing in an event claim."""

from __future__ import annotations

from .test_events_in_a_series import MINUTE, NOW, TODAY, _array, _composed, _read, _record
from .test_events_say_what_was_sampled import _start

COUNT_80 = {"kind": "count_above", "op": "gt", "value": 80}
# bucket offsets of an hourly NG series read at 5 minutes: gaps 60 60 65 55 60 120 65 55
HOURLY_JITTER = [0, 60, 120, 185, 240, 300, 420, 485, 540]
LAST_3_HOURS = {"kind": "rolling", "rolling": "lastHour", "count": 3}


def _read_today(store, ctx, clock, fake_ng, offsets):
    obj, used = _array(store, ctx)
    count = (NOW - _start(ctx)) // (5 * MINUTE)
    grid = {_start(ctx) + index * 5 * MINUTE: None for index in range(count)}
    grid.update({_start(ctx) + offset * MINUTE: 90.0 for offset in offsets})
    _record(fake_ng, ctx, TODAY, 5, grid)
    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": used,
                                                 "period": TODAY, "detect": COUNT_80}, "how long above 80 today?")
    assert outcome.ok, outcome.to_json()
    data = store.read_result_data(ctx, outcome.answer.refs_out.result_ref)
    [claim] = _composed(store, ctx, clock, outcome.answer)["claims"]
    return data, claim


def test_hourly_samples_with_jittered_buckets_are_not_read_as_five_minute_samples(store, ctx, clock, fake_ng):
    data, claim = _read_today(store, ctx, clock, fake_ng, HOURLY_JITTER)
    [one] = data["events"]["objects"]
    assert one["resolution_minutes"] >= 55, one
    assert one["minutes_past"] >= 9 * 55, one
    assert "5 minutes apart" not in claim["text"], claim["text"]
    assert "of the 120 samples" not in claim["text"], claim["text"]


def test_counterexample_hourly_samples_without_jitter_read_hourly(store, ctx, clock, fake_ng):
    data, claim = _read_today(store, ctx, clock, fake_ng, [0, 60, 120, 180, 240, 300, 420, 480, 540])
    [one] = data["events"]["objects"]
    assert one["resolution_minutes"] == 60 and one["minutes_past"] == 540, one
    assert "in XorMon's samples 1 hour apart" in claim["text"], claim["text"]


def test_three_hourly_samples_with_jittered_buckets_in_the_last_3_hours_are_not_five_minutes_each(
        store, ctx, clock, fake_ng):
    from .test_events_in_a_series import _bounds
    obj, used = _array(store, ctx)
    first = _bounds(ctx, LAST_3_HOURS)[0] * 1000
    grid = {first + index * 5 * MINUTE: None for index in range(36)}
    grid.update({first + offset * MINUTE: 90.0 for offset in (0, 65, 120)})
    _record(fake_ng, ctx, LAST_3_HOURS, 5, grid)
    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": used,
                                                 "period": LAST_3_HOURS, "detect": COUNT_80},
                    "how long above 80 in the last 3 hours?")
    assert outcome.ok, outcome.to_json()
    data = store.read_result_data(ctx, outcome.answer.refs_out.result_ref)
    [claim] = _composed(store, ctx, clock, outcome.answer)["claims"]
    print("\n" + claim["text"])
    [one] = data["events"]["objects"]
    assert one["minutes_past"] > 3 * 5, one
    assert "of the 36 samples" not in claim["text"], claim["text"]
