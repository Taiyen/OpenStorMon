"""Events stay inside their window, and a series with too few samples to tell its spacing never hides NG's gaps."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose.sentences import moment
from pyxbotagent.core.period import parse_period, window_of
from pyxbotagent.tools.measure import default_interval_minutes

from .test_events_in_a_series import MINUTE, NOW, TODAY, _array, _bounds, _composed, _read, _record
from .test_events_say_what_was_sampled import ABOVE_80, _start

LAST_30 = {"kind": "rolling", "rolling": "lastMinute", "count": 30}
ABOVE = {"kind": "threshold_cross", "op": "gt", "value": 80}


def _short_window(store, ctx, clock, fake_ng, offsets: dict[int, float], detect: dict[str, Any] | None = None):
    """The last 30 minutes at NG's grid, valued at the given minute offsets and empty elsewhere."""
    obj, used = _array(store, ctx)
    window = window_of(parse_period(LAST_30), timezone=ctx.timezone, now_ms=NOW, steps=True)
    minutes = default_interval_minutes(window, 1)
    first = _bounds(ctx, LAST_30)[0] * 1000
    grid: dict[int, float | None] = {first + index * minutes * MINUTE: None for index in range(30 // minutes)}
    grid.update({first + offset * MINUTE: value for offset, value in offsets.items()})
    _record(fake_ng, ctx, LAST_30, minutes, grid)
    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": used,
                                                 "period": LAST_30, "detect": detect or ABOVE},
                    "was it above 80 in the last half hour?")
    assert outcome.ok, outcome.to_json()
    return outcome, first


def _at(first: int, minutes: int, ctx) -> str:
    return moment(first + minutes * MINUTE, ctx.timezone)


def test_a_ten_minute_device_missing_its_middle_sample_in_the_last_half_hour(store, ctx, clock, fake_ng):
    obj, used = _array(store, ctx)
    window = window_of(parse_period(LAST_30), timezone=ctx.timezone, now_ms=NOW, steps=True)
    minutes = default_interval_minutes(window, 1)
    first = _bounds(ctx, LAST_30)[0] * 1000
    grid = {first + index * minutes * MINUTE: None for index in range(30 // minutes)}
    grid[first], grid[first + 20 * MINUTE] = 90.0, 91.0
    _record(fake_ng, ctx, LAST_30, minutes, grid)
    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": used,
                                                 "period": LAST_30,
                                                 "detect": {"kind": "threshold_cross", "op": "gt", "value": 80}},
                    "was it above 80 in the last half hour?")
    rows = store.read_result_data(ctx, outcome.answer.refs_out.result_ref)["events"]["rows"]
    assert all(row["minutes"] <= 30 for row in rows), rows
    [claim] = _composed(store, ctx, clock, outcome.answer)["claims"]
    assert "40 minutes" not in claim["text"], claim["text"]


def test_replay_two_samples_in_half_an_hour_say_the_empty_points_a_stretch_runs_across(store, ctx, clock, fake_ng):
    outcome, first = _short_window(store, ctx, clock, fake_ng, {0: 90.0, 20: 91.0})

    [said] = outcome.answer.extras["series"]
    assert said["events"]["not_known"].startswith("only 2 samples, too few to tell how far apart they are; NG holds "
                                                  "no value at 3 times between them")
    [claim] = _composed(store, ctx, clock, outcome.answer)["claims"]
    assert claim["verification"]["passed"] is True
    assert f"to the last sample at {_at(first, 20, ctx)} (30 minutes, peak 91 %)." in claim["text"]
    assert (f"SIM - 3par has only 2 samples in the window, too few to tell how far apart they are: XorMon holds no value "
            f"at {_at(first, 5, ctx)}, 09:40 and 09:45 between them, and a sample missing there would not show."
            ) in claim["text"]


def test_replay_three_samples_in_a_day_of_empty_points_never_last_longer_than_the_day_so_far(
        store, ctx, clock, fake_ng):
    obj, used = _array(store, ctx)
    count = (NOW - _start(ctx)) // (5 * MINUTE) - 1
    valued = {0: 90.0, count // 2: 90.0, count - 1: 90.0}
    _record(fake_ng, ctx, TODAY, 5, {_start(ctx) + index * 5 * MINUTE: valued.get(index) for index in range(count)})
    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": used,
                                                 "period": TODAY, "detect": ABOVE_80}, "how long above 80 today?")

    assert outcome.ok, outcome.to_json()
    rows = store.read_result_data(ctx, outcome.answer.refs_out.result_ref)["events"]["rows"]
    assert max(row["minutes"] for row in rows) <= (NOW - _start(ctx)) // MINUTE
    [claim] = _composed(store, ctx, clock, outcome.answer)["claims"]
    assert "14 hours" not in claim["text"]
    assert (f"SIM - 3par has only 3 samples in the window, too few to tell how far apart they are: XorMon holds no value "
            f"at {count - 3} times between them") in claim["text"]


def test_few_samples_on_neighbouring_points_are_cut_at_ng_empty_points_and_the_missing_ones_said(
        store, ctx, clock, fake_ng):
    outcome, first = _short_window(store, ctx, clock, fake_ng, {0: 90.0, 5: 91.0, 20: 92.0})

    data = store.read_result_data(ctx, outcome.answer.refs_out.result_ref)
    assert [((row["start"] - first) // MINUTE, row["minutes"]) for row in data["events"]["rows"]] == [(0, 10), (20, 5)]
    [claim] = _composed(store, ctx, clock, outcome.answer)["claims"]
    assert claim["text"].startswith("2 stretches with Capacity Used above 80 % found for SIM - 3par")
    assert (f"SIM - 3par has no sample at {_at(first, 10, ctx)} and 09:45 (2 of the 6 samples of the window); no "
            "event is looked for across a missing sample.") in claim["text"]
    assert "too few to tell" not in claim["text"]


def test_a_gap_question_on_few_samples_still_says_the_empty_points_between_them(store, ctx, clock, fake_ng):
    outcome, first = _short_window(store, ctx, clock, fake_ng, {0: 90.0, 20: 91.0}, {"kind": "gap"})

    [claim] = _composed(store, ctx, clock, outcome.answer)["claims"]
    assert claim["text"].startswith("No stretch without a sample of Capacity Used was found for SIM - 3par")
    assert f"XorMon holds no value at {_at(first, 5, ctx)}, 09:40 and 09:45 between them" in claim["text"]


def test_replay_gaps_half_of_them_double_are_cut_at_the_missing_samples_and_said(store, ctx, clock, fake_ng):
    obj, used = _array(store, ctx)
    values, at = {}, 0
    for index in range(30):
        values[_start(ctx) + at * MINUTE] = 90.0
        at += 20 if index % 2 == 0 else 10
    count = (NOW - _start(ctx)) // (5 * MINUTE)
    _record(fake_ng, ctx, TODAY, 5, {**{_start(ctx) + index * 5 * MINUTE: None for index in range(count)}, **values})
    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": used,
                                                 "period": TODAY, "detect": ABOVE_80}, "how long above 80 today?")

    assert outcome.ok, outcome.to_json()
    data = store.read_result_data(ctx, outcome.answer.refs_out.result_ref)
    assert max(row["minutes"] for row in data["events"]["rows"]) == 20 and len(data["events"]["rows"]) == 16
    assert data["events"]["objects"][0]["resolution_minutes"] == 10
    [claim] = _composed(store, ctx, clock, outcome.answer)["claims"]
    assert "in XorMon's samples 10 minutes apart" in claim["text"]
    assert "XorMon holds only 30 of the 60 samples of the window for SIM - 3par" in claim["text"]


def test_counterexample_a_ten_minute_device_with_every_sample_today_says_no_missing_and_no_doubt(
        store, ctx, clock, fake_ng):
    obj, used = _array(store, ctx)
    count = (NOW - _start(ctx)) // (5 * MINUTE)
    grid = {_start(ctx) + index * 5 * MINUTE: (90.0 if index % 2 == 0 else None) for index in range(count)}
    _record(fake_ng, ctx, TODAY, 5, grid)
    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": used,
                                                 "period": TODAY, "detect": ABOVE_80}, "how long above 80 today?")

    assert outcome.ok, outcome.to_json()
    data = store.read_result_data(ctx, outcome.answer.refs_out.result_ref)
    assert [row["minutes"] for row in data["events"]["rows"]] == [600]
    [claim] = _composed(store, ctx, clock, outcome.answer)["claims"]
    assert "in XorMon's samples 10 minutes apart" in claim["text"]
    assert "no sample" not in claim["text"] and "too few" not in claim["text"] and "NG holds" not in claim["text"]
