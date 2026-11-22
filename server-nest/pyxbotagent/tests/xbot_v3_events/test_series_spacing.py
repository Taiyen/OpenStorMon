"""A series' own spacing from its samples and NG's empty points, and stretches held inside the window; synthetic."""

from __future__ import annotations

from pyxbotagent.tools.series_events import Spec, bridged, detect, missing_on_grid, spacing_of

MINUTE = 60_000
START = 1_790_000_000_000 - 1_790_000_000_000 % (60 * MINUTE)
ABOVE_80 = Spec(kind="threshold_cross", op="gt", value=80)


def grid(minutes: int, count: int, values: dict[int, float]) -> list[list[float | None]]:
    """NG's points `minutes` apart, valued at the given minute offsets and empty elsewhere."""
    return [[START + index * minutes * MINUTE, values.get(index * minutes)] for index in range(count)]


def every(offsets: list[int]) -> dict[int, float]:
    return {offset: 90.0 for offset in offsets}


def test_two_samples_far_apart_on_a_finer_grid_are_too_few_to_tell_and_their_empty_points_are_found():
    points = grid(5, 6, {0: 90.0, 20: 91.0})
    told = spacing_of(points, 5 * MINUTE)
    assert (told.step_ms, told.by) == (20 * MINUTE, "few_samples")
    assert [(at - START) // MINUTE for at in bridged(points, told.step_ms)] == [5, 10, 15]


def test_few_samples_that_sit_on_neighbouring_points_take_ng_grid_and_every_empty_point_cuts():
    points = grid(5, 6, {0: 90.0, 5: 91.0, 20: 92.0})
    told = spacing_of(points, 5 * MINUTE)
    assert (told.step_ms, told.by) == (5 * MINUTE, "few_samples")
    assert bridged(points, told.step_ms) == []
    assert [(at - START) // MINUTE for at in missing_on_grid(points, told.step_ms)] == [10, 15, 25]
    found = detect(points, ABOVE_80, step_ms=told.step_ms, start_ms=START, end_ms=START + 30 * MINUTE)
    assert [((one["start"] - START) // MINUTE, one["minutes"]) for one in found["events"]] == [(0, 10), (20, 5)]


def test_gaps_half_of_them_double_take_the_grid_all_samples_sit_on():
    offsets, at = [], 0
    for index in range(30):
        offsets.append(at)
        at += 20 if index % 2 == 0 else 10
    points = grid(5, 120, every(offsets))
    told = spacing_of(points, 5 * MINUTE)
    assert (told.step_ms, told.by) == (10 * MINUTE, "common_grid")
    found = detect(points, ABOVE_80, step_ms=told.step_ms, start_ms=START, end_ms=START + 600 * MINUTE)
    assert max(one["minutes"] for one in found["events"]) == 20 and found["stretches"] == 16


def test_a_gap_most_share_is_not_taken_when_finer_gaps_keep_coming():
    offsets = [index for index in range(119) if (index * 7) % 10 < 4]
    points = grid(5, 119, every([index * 5 for index in offsets]))
    assert spacing_of(points, 5 * MINUTE).step_ms == 5 * MINUTE


def test_counterexample_samples_most_gaps_share_keep_that_spacing_through_one_finer_gap():
    offsets = [index * 10 for index in range(20)] + [195 + index * 10 for index in range(20)]
    told = spacing_of(grid(5, 120, every(offsets)), 5 * MINUTE)
    assert (told.step_ms, told.by) == (10 * MINUTE, "most_gaps")


def test_counterexample_below_two_samples_the_read_step_stands():
    told = spacing_of(grid(5, 6, {10: 90.0}), 5 * MINUTE)
    assert (told.step_ms, told.by) == (5 * MINUTE, "read_step")


def test_a_stretch_never_runs_past_the_end_of_the_window():
    points = [[START, 90.0], [START + 20 * MINUTE, 91.0]]
    found = detect(points, Spec(kind="count_above", op="gt", value=80), step_ms=20 * MINUTE, start_ms=START,
                   end_ms=START + 30 * MINUTE)
    assert [one["minutes"] for one in found["events"]] == [30] and found["minutes_past"] == 30


def test_a_stretch_never_starts_before_the_window():
    points = [[START - 10 * MINUTE, 90.0], [START, 91.0]]
    [event] = detect(points, ABOVE_80, step_ms=10 * MINUTE, start_ms=START, end_ms=START + 60 * MINUTE)["events"]
    assert event["minutes"] == 10


def test_a_flat_stretch_the_window_end_cuts_short_still_counts_its_three_samples():
    points = [[START + index * 20 * MINUTE, 5.0] for index in range(3)]
    [event] = detect(points, Spec(kind="flatline"), step_ms=20 * MINUTE, start_ms=START,
                     end_ms=START + 50 * MINUTE)["events"]
    assert event["minutes"] == 50
