"""Event claims on samples whose XorMon bucket stamps move by one step rest on the spacing the samples are taken at."""

from __future__ import annotations

from pyxbotagent.compose.sentences import moment

from .test_events_in_a_series import MINUTE, NOW, TODAY, _array, _bounds, _composed, _read, _record
from .test_events_say_what_was_sampled import _start

LAST_3_HOURS = {"kind": "rolling", "rolling": "lastHour", "count": 3}
ABOVE_80 = {"kind": "count_above", "op": "gt", "value": 80}


def _last_3_hours(store, ctx, clock, fake_ng, offsets: list[int]):
    obj, used = _array(store, ctx)
    first = _bounds(ctx, LAST_3_HOURS)[0] * 1000
    grid = {first + index * 5 * MINUTE: None for index in range(36)}
    grid.update({first + offset * MINUTE: 90.0 for offset in offsets})
    _record(fake_ng, ctx, LAST_3_HOURS, 5, grid)
    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": used,
                                                 "period": LAST_3_HOURS, "detect": ABOVE_80},
                    "how long above 80 in the last 3 hours?")
    assert outcome.ok, outcome.to_json()
    return outcome, first


def test_replay_three_jittered_hourly_samples_make_one_stretch_an_hour_apart_and_say_the_points_between(
        store, ctx, clock, fake_ng):
    outcome, first = _last_3_hours(store, ctx, clock, fake_ng, [0, 65, 120])

    [claim] = _composed(store, ctx, clock, outcome.answer)["claims"]
    assert claim["verification"]["passed"] is True
    assert (f"in XorMon's samples 1 hour apart: from the first sample at {moment(first, ctx.timezone)} to the last sample "
            f"at {moment(first + 120 * MINUTE, ctx.timezone)} (3 hours, peak 90 %). In all 3 hours.") in claim["text"]
    assert ("SIM - 3par has only 3 samples in the window, too few to tell how far apart they are: XorMon holds no value "
            "at 22 times between them") in claim["text"]
    assert "no sample at" not in claim["text"]


def test_a_missing_hour_among_jittered_samples_is_named_at_ng_point_nearest_it(store, ctx, clock, fake_ng):
    outcome, first = _last_3_hours(store, ctx, clock, fake_ng, [0, 55, 175])

    data = store.read_result_data(ctx, outcome.answer.refs_out.result_ref)
    assert [((row["start"] - first) // MINUTE, row["minutes"]) for row in data["events"]["rows"]] == [(0, 115),
                                                                                                    (175, 5)]
    [claim] = _composed(store, ctx, clock, outcome.answer)["claims"]
    assert (f"SIM - 3par has no sample at {moment(first + 115 * MINUTE, ctx.timezone)} (1 of the 4 samples of the "
            "window)") in claim["text"]


def test_replay_a_gap_in_jittered_hourly_samples_today_is_the_one_missing_hour(store, ctx, clock, fake_ng):
    obj, used = _array(store, ctx)
    count = (NOW - _start(ctx)) // (5 * MINUTE)
    grid = {_start(ctx) + index * 5 * MINUTE: None for index in range(count)}
    grid.update({_start(ctx) + offset * MINUTE: 90.0 for offset in (0, 60, 120, 185, 240, 300, 420, 485, 540)})
    _record(fake_ng, ctx, TODAY, 5, grid)
    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": used,
                                                 "period": TODAY, "detect": {"kind": "gap"}},
                    "were there gaps in the data today?")

    assert outcome.ok, outcome.to_json()
    rows = store.read_result_data(ctx, outcome.answer.refs_out.result_ref)["events"]["rows"]
    assert [((row["start"] - _start(ctx)) // MINUTE, row["minutes"]) for row in rows] == [(360, 60)]
    [claim] = _composed(store, ctx, clock, outcome.answer)["claims"]
    assert "in XorMon's samples 1 hour apart" in claim["text"]
