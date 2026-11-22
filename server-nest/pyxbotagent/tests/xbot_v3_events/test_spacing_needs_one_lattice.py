"""A spacing is read through moved NG bucket stamps only when one lattice holds them and chance would not; synthetic."""

from __future__ import annotations

import pytest

from pyxbotagent.tools.series_events import Spec, bridged, detect, spacing_of

MINUTE = 60_000
START = 1_790_000_000_000 - 1_790_000_000_000 % (60 * MINUTE)
ABOVE_80 = Spec(kind="count_above", op="gt", value=80)
# gaps in minutes of 10-minute devices read at 5 minutes, some samples missing, and the spacing NG's stamps show
ON_THEIR_GRID = {"20 40 30 20": ([20, 40, 30, 20], 10),
                 "30 20 80 40 110 30 20 20 10": ([30, 20, 80, 40, 110, 30, 20, 20, 10], 10),
                 "30 10 40": ([30, 10, 40], 10), "20 50 50 40 60 40 70": ([20, 50, 50, 40, 60, 40, 70], 10),
                 "50 50 20 60": ([50, 50, 20, 60], 10), "30 80 90": ([30, 80, 90], 10),
                 "five-minute device, two samples on neighbouring points": ([65, 5, 20, 15, 15], 5)}
# gaps in minutes of process series NG records only in some hours, read hourly over 7 days
SPORADIC = {"1": [360, 120, 420, 300, 1680], "2": [480, 300, 1020, 300, 1140, 480], "3": [1140, 840, 1260],
            "4": [1260, 720, 240, 2220]}


def grid(step: int, count: int, gaps: list[int], first: int = 0) -> list[list[float | None]]:
    """NG's points `step` minutes apart, valued at `first` and after each gap, empty elsewhere."""
    offsets, at = {first}, first
    for gap in gaps:
        at += gap
        offsets.add(at)
    return [[START + index * step * MINUTE, 90.0 if index * step in offsets else None] for index in range(count)]


@pytest.mark.parametrize("name", sorted(ON_THEIR_GRID))
def test_samples_on_their_own_grid_with_some_missing_keep_that_grid_and_each_missing_sample_cuts(name):
    gaps, own = ON_THEIR_GRID[name]
    points = grid(5, 120, gaps)
    told = spacing_of(points, 5 * MINUTE)
    assert (told.step_ms, told.by) == (own * MINUTE, "common_grid"), name
    found = detect(points, ABOVE_80, step_ms=told.step_ms, start_ms=START, end_ms=START + 600 * MINUTE)
    assert found["stretches"] == 1 + sum(gap > 1.5 * own for gap in gaps), name


@pytest.mark.parametrize("name", sorted(SPORADIC))
def test_sporadic_hourly_runs_keep_an_hour_each(name):
    gaps = SPORADIC[name]
    points = grid(60, 168, gaps, first=600)
    told = spacing_of(points, 60 * MINUTE)
    assert (told.step_ms, told.by) == (60 * MINUTE, "common_grid"), told
    found = detect(points, ABOVE_80, step_ms=told.step_ms, start_ms=START, end_ms=START + 168 * 60 * MINUTE)
    assert found["stretches"] == len(gaps) + 1 and found["minutes_past"] == 60 * (len(gaps) + 1)


def test_four_runs_that_fit_a_lattice_by_chance_are_told_as_too_few_and_the_points_between_them_found():
    points = grid(60, 168, [600, 540, 300], first=600)
    told = spacing_of(points, 60 * MINUTE)
    assert (told.step_ms, told.by) == (300 * MINUTE, "few_samples")
    assert len(bridged(points, told.step_ms)) == 4


def test_five_jittered_hourly_samples_are_hourly_but_too_few_to_rule_out_chance():
    points = grid(5, 60, [60, 65, 55, 60])
    told = spacing_of(points, 5 * MINUTE)
    assert (told.step_ms, told.by) == (60 * MINUTE, "few_samples")
    assert len(bridged(points, told.step_ms)) == 44


def test_counterexample_six_jittered_hourly_samples_read_hourly():
    told = spacing_of(grid(5, 72, [60, 65, 55, 60, 60]), 5 * MINUTE)
    assert (told.step_ms, told.by) == (60 * MINUTE, "most_gaps")


def test_a_lattice_of_four_ng_steps_needs_more_samples_before_it_is_read_as_the_spacing():
    def jittered(count: int) -> list[int]:
        offsets = [index * 20 + (5 if index % 3 == 2 else 0) for index in range(count)]
        return [later - earlier for earlier, later in zip(offsets, offsets[1:])]

    assert spacing_of(grid(5, 120, jittered(6)), 5 * MINUTE).by == "few_samples"
    told = spacing_of(grid(5, 120, jittered(14)), 5 * MINUTE)
    assert (told.step_ms, told.by) == (20 * MINUTE, "most_gaps")
