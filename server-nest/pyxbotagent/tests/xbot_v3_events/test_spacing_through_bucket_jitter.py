"""Samples whose NG bucket stamps move by one NG step keep the spacing they are taken at; synthetic, 5-minute grid."""

from __future__ import annotations

from pyxbotagent.tools.series_events import Spec, bridged, detect, missing_on_grid, spacing_of

MINUTE = 60_000
START = 1_790_000_000_000 - 1_790_000_000_000 % (60 * MINUTE)
ABOVE_80 = Spec(kind="count_above", op="gt", value=80)
HOURLY_JITTER = [0, 60, 120, 185, 240, 300, 420, 485, 540]


def grid(count: int, offsets: list[int]) -> list[list[float | None]]:
    """NG's points 5 minutes apart, valued at the given minute offsets and empty elsewhere."""
    valued = set(offsets)
    return [[START + index * 5 * MINUTE, 90.0 if index * 5 in valued else None] for index in range(count)]


def minutes(stamps: list[int]) -> list[int]:
    return [(at - START) // MINUTE for at in stamps]


def test_hourly_samples_whose_stamps_move_one_step_keep_their_hour():
    points = grid(120, HOURLY_JITTER)
    told = spacing_of(points, 5 * MINUTE)
    assert (told.step_ms, told.by) == (60 * MINUTE, "most_gaps")
    found = detect(points, ABOVE_80, step_ms=told.step_ms, start_ms=START, end_ms=START + 600 * MINUTE)
    assert [(minutes([one["start"]])[0], one["minutes"]) for one in found["events"]] == [(0, 360), (420, 180)]
    assert found["minutes_past"] == 540


def test_hourly_stamps_that_alternate_between_two_buckets_keep_their_hour():
    offsets, at = [], 0
    for index in range(10):
        offsets.append(at)
        at += 65 if index % 2 == 0 else 55
    assert spacing_of(grid(120, offsets), 5 * MINUTE).step_ms == 60 * MINUTE


def test_three_jittered_hourly_samples_are_an_hour_apart_and_the_empty_points_between_them_are_said():
    points = grid(36, [0, 65, 120])
    told = spacing_of(points, 5 * MINUTE)
    assert (told.step_ms, told.by) == (60 * MINUTE, "few_samples")
    assert missing_on_grid(points, told.step_ms) == []
    assert len(bridged(points, told.step_ms)) == 22
    found = detect(points, ABOVE_80, step_ms=told.step_ms, start_ms=START, end_ms=START + 180 * MINUTE)
    assert found["minutes_past"] == 180


def test_jittered_hourly_samples_with_hours_missing_name_ng_points_nearest_the_missing_hours():
    points = grid(120, [0, 60, 185, 240, 360, 545])
    told = spacing_of(points, 5 * MINUTE)
    assert (told.step_ms, told.by) == (60 * MINUTE, "common_grid")
    assert minutes(missing_on_grid(points, told.step_ms)) == [120, 300, 420, 485]


def test_counterexample_an_hourly_series_on_its_own_grid_misses_the_ng_points_on_that_grid():
    points = grid(120, [0, 60, 120, 240, 300, 360, 420, 480, 540])
    told = spacing_of(points, 5 * MINUTE)
    assert (told.step_ms, told.by) == (60 * MINUTE, "most_gaps")
    assert minutes(missing_on_grid(points, told.step_ms)) == [180]


def test_counterexample_a_gap_one_step_off_a_spacing_of_two_steps_is_no_jitter():
    offsets, at = [], 0
    for index in range(30):
        offsets.append(at)
        at += 5 if index % 3 == 2 else 10
    assert spacing_of(grid(120, offsets), 5 * MINUTE).step_ms == 5 * MINUTE


def test_counterexample_stamps_two_steps_off_an_hour_are_not_read_as_hourly():
    offsets, at = [], 0
    for index in range(10):
        offsets.append(at)
        at += 70 if index % 2 == 0 else 50
    assert spacing_of(grid(120, offsets), 5 * MINUTE).step_ms != 60 * MINUTE
