"""A slot whose sample may sit one NG step before the window, as the series' other samples do, is not said missing."""

from __future__ import annotations

import random

import pytest

from pyxbotagent.tools.series_events import spacing_of

from .test_event_cover_agrees_with_its_stretches import GRID, REAL, REAL_MISSING, _claim, _clock, _named, _points
from .test_events_in_a_series import MINUTE

# the missing hour's slot holds its sample on one of these two NG points
GONE = (REAL_MISSING, REAL_MISSING + GRID)


def _windows(*, holding: bool) -> list[tuple[int, int]]:
    """Window lengths and starts every NG step over the real stamps, the missing hour off the window's edges."""
    picked = []
    for hours in (10, 6, 3):
        for start in range(0, REAL[-1] + 60 - hours * 60 + GRID, GRID):
            end = start + hours * 60
            if any(start - GRID <= at < start + GRID or end - GRID <= at < end + GRID for at in GONE):
                continue
            inside = any(start <= at < end for at in GONE)
            # a missing newest sample is never said, and 3 hours hold too few samples to name one
            followed = hours > 3 and any(GONE[-1] < at < end for at in REAL)
            if inside == holding and (followed or not holding):
                picked.append((hours, start))
    return picked


def _slot_before_the_window(seed: int) -> tuple[int, list[int], list[int]]:
    """An hourly series on both NG points of its slots, the slot before the window early, 0 to 3 hours missing."""
    rnd = random.Random(seed)
    while True:
        hours = rnd.randint(6, 20)
        missing = sorted(rnd.sample(range(1, hours), rnd.randint(0, 3)))
        # the newest slot keeps its sample on its earlier NG point, inside the window
        offsets = [hour * 60 - (GRID if hour == hours else rnd.choice([GRID, 0]))
                   for hour in range(1, hours + 1) if hour not in missing]
        if (len({at % 60 for at in offsets}) == 2
                and spacing_of(_points(hours * 60, offsets), GRID * MINUTE).step_ms == 60 * MINUTE):
            return hours, offsets, missing


@pytest.mark.parametrize(("hours", "start"), _windows(holding=False))
def test_no_sample_is_said_missing_in_a_complete_window_of_real_stamps(store, ctx, clock, fake_ng, hours, start):
    offsets = [at - start for at in REAL if 0 <= at - start < hours * 60]
    text, _first, _events = _claim(store, ctx, clock, fake_ng, hours, offsets)
    assert "no sample at" not in text and "samples of the window" not in text, text


@pytest.mark.parametrize(("hours", "start"), _windows(holding=True))
def test_the_missing_hour_alone_is_named_in_each_window_of_real_stamps_holding_it(store, ctx, clock, fake_ng, hours,
                                                                                  start):
    offsets = [at - start for at in REAL if 0 <= at - start < hours * 60]
    text, first, _events = _claim(store, ctx, clock, fake_ng, hours, offsets)
    named = _named(text)
    assert " and " not in named and "(1 of the " in text, text
    assert named.rsplit(" ", 1)[-1] in {_clock(first + (at - start) * MINUTE, ctx.timezone) for at in GONE}, text


@pytest.mark.parametrize("seed", range(60))
def test_each_hour_missing_is_named_when_the_slot_before_the_window_holds_its_sample_early(store, ctx, clock, fake_ng,
                                                                                         seed):
    hours, offsets, missing = _slot_before_the_window(seed)
    text, first, events = _claim(store, ctx, clock, fake_ng, hours, offsets)
    assert [one["resolution_minutes"] for one in events["objects"]] == [60]
    named = [one.rsplit(" ", 1)[-1] for one in _named(text).replace(" and ", ", ").split(", ")] if missing else []
    slots = [{_clock(first + (hour * 60 - shift) * MINUTE, ctx.timezone) for shift in (GRID, 0)} for hour in missing]
    assert len(named) == len(missing) and all(any(one in slot for one in named) for slot in slots), text
    assert (f"({len(missing)} of the " in text) if missing else "samples of the window" not in text, text


@pytest.mark.parametrize(("hours", "offsets"), [
    (1, list(range(GRID, 60, GRID))), (1, [10, 20, 30, 45, 55]),
    (10, [65, 120, 185, 240, 300, 365, 420, 480, 545])])
def test_guard_a_first_sample_missing_where_no_slot_spans_two_ng_points_before_the_window_is_named(
        store, ctx, clock, fake_ng, hours, offsets):
    text, first, _events = _claim(store, ctx, clock, fake_ng, hours, offsets)
    named = _named(text)
    assert " and " not in named and "(1 of the " in text, text
    assert named.rsplit(" ", 1)[-1] in {_clock(first + shift * MINUTE, ctx.timezone) for shift in (0, GRID)}, text
