"""Each sample missing at a series' own spacing is said, and never at a time one of its stretches runs across."""

from __future__ import annotations

import random
from itertools import accumulate
from typing import Any

import pytest

from pyxbotagent.compose.facts import _grid_cover, _missing
from pyxbotagent.compose.sentences import moment
from pyxbotagent.tools.series_events import spacing_of

from .test_events_in_a_series import MINUTE, _array, _bounds, _composed, _read, _record

GRID = 5
COUNT_80 = {"kind": "count_above", "op": "gt", "value": 80}
# gaps in minutes between the hourly stamps NG holds for one real timescaledb hw_type series, one hour missing
REAL_GAPS = [65, 55, 60, 60, 60, 60, 65, 55, 60, 60, 60, 60, 60, 65, 55, 60, 120, 65, 55, 60, 65, 55]
REAL = list(accumulate([0, *REAL_GAPS]))
REAL_MISSING = 1020


def _windows(hours: int) -> list[tuple[int, int]]:
    """Window starts, in minutes on the stamps, holding the missing hour and the sample after it, inside the stamps."""
    last = min(REAL_MISSING, REAL[-1] + 60 - hours * 60)
    return [(hours, start) for start in range(REAL_MISSING + 60 - hours * 60 + GRID, last + GRID, GRID)]


def _jittered_hourly(seed: int) -> tuple[int, list[int], list[int]]:
    """An hourly series whose stamps fall in one of two neighbouring NG points, 1 to 3 hours missing, the last kept."""
    rnd = random.Random(seed)
    while True:
        hours = rnd.randint(8, 20)
        missing = sorted(rnd.sample(range(hours - 1), rnd.randint(1, 3)))
        offsets = [hour * 60 + rnd.choice([0, GRID]) for hour in range(hours) if hour not in missing]
        if spacing_of(_points(hours * 60, offsets), GRID * MINUTE).step_ms == 60 * MINUTE:
            return hours, offsets, missing


def _restarted(seed: int) -> tuple[int, list[int]]:
    """A series 10, 20 or 30 minutes apart whose restarts now and then move the rest of it by half a spacing."""
    rnd = random.Random(seed)
    spacing = rnd.choice([10, 20, 30])
    slots = rnd.randint(6, 4 * 60 // spacing)
    shift, offsets = 0, []
    for slot in range(slots):
        if rnd.random() < 0.15:
            shift = (shift + spacing // 2) % spacing // GRID * GRID
        if rnd.random() > 0.1 and slot * spacing + shift < slots * spacing:
            offsets.append(slot * spacing + shift)
    return -(-slots * spacing // 60), offsets


def _points(length: int, offsets: list[int]) -> list[list[Any]]:
    held = set(offsets)
    return [[at * MINUTE, 90.0 if at in held else None] for at in range(0, length, GRID)]


def _claim(store, ctx, clock, fake_ng, hours: int, offsets: list[int]) -> tuple[str, int, dict[str, Any]]:
    period = {"kind": "rolling", "rolling": "lastHour", "count": hours}
    obj, used = _array(store, ctx)
    first, end = _bounds(ctx, period)
    first *= 1000
    grid = {first + index * GRID * MINUTE: None for index in range((end * 1000 - first) // (GRID * MINUTE))}
    grid.update({first + offset * MINUTE: 90.0 for offset in offsets if first + offset * MINUTE < end * 1000})
    _record(fake_ng, ctx, period, GRID, grid)
    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": used,
                                                 "period": period, "detect": COUNT_80}, "how long above 80?")
    assert outcome.ok, outcome.to_json()
    data = store.read_result_data(ctx, outcome.answer.refs_out.result_ref)
    [claim] = _composed(store, ctx, clock, outcome.answer)["claims"]
    assert claim["verification"]["passed"] is True
    return claim["text"], first, data["events"]


def _named(text: str) -> str:
    return text.split("no sample at ", 1)[1].split(" (", 1)[0] if "no sample at " in text else ""


def _clock(at: int, timezone: str) -> str:
    return moment(at, timezone).split()[-1]


@pytest.mark.parametrize(("hours", "start"), _windows(10) + _windows(6))
def test_the_hour_missing_from_real_ng_stamps_is_named_wherever_the_window_falls(store, ctx, clock, fake_ng, hours,
                                                                                start):
    offsets = [at - start for at in REAL if 0 <= at - start < hours * 60]
    text, first, events = _claim(store, ctx, clock, fake_ng, hours, offsets)
    assert [one["resolution_minutes"] for one in events["objects"]] == [60]
    assert _clock(first + (REAL_MISSING - start) * MINUTE, ctx.timezone) in _named(text), text


@pytest.mark.parametrize("seed", range(40))
def test_each_missing_hour_of_a_jittered_hourly_series_is_named_with_its_count(store, ctx, clock, fake_ng, seed):
    hours, offsets, missing = _jittered_hourly(seed)
    text, first, events = _claim(store, ctx, clock, fake_ng, hours, offsets)
    assert [one["resolution_minutes"] for one in events["objects"]] == [60]
    named = _named(text)
    assert all(_clock(first + hour * 60 * MINUTE, ctx.timezone) in named
               or _clock(first + (hour * 60 + GRID) * MINUTE, ctx.timezone) in named for hour in missing), text
    assert f"({len(missing)} of the " in text, text


@pytest.mark.parametrize(("hours", "offsets"), [(1, [0, 10, 20, 30, 45, 55]), (6, [0, 60, 120, 180, 270, 330])])
def test_a_gap_of_one_and_a_half_spacings_is_one_stretch_and_no_missing_sample(store, ctx, clock, fake_ng, hours,
                                                                              offsets):
    text, first, events = _claim(store, ctx, clock, fake_ng, hours, offsets)
    assert [(row["start"] - first) // MINUTE for row in events["rows"]] == [0]
    assert "no sample at" not in text and "samples of the window" not in text, text


def test_a_gap_of_two_spacings_cuts_the_stretch_and_names_the_missing_sample(store, ctx, clock, fake_ng):
    text, first, events = _claim(store, ctx, clock, fake_ng, 1, [0, 10, 20, 30, 50])
    assert [(row["start"] - first) // MINUTE for row in events["rows"]] == [0, 50]
    assert _clock(first + 40 * MINUTE, ctx.timezone) in _named(text), text


@pytest.mark.parametrize("seed", range(30))
def test_no_time_named_missing_lies_inside_a_stretch_across_restarts(store, ctx, clock, fake_ng, seed):
    hours, offsets = _restarted(seed)
    text, first, events = _claim(store, ctx, clock, fake_ng, hours, offsets)
    named = _named(text)
    held = {first + offset * MINUTE for offset in offsets}
    inside = [at for row in events["rows"] for at in range(row["start"] + GRID * MINUTE, row["end"], GRID * MINUTE)
              if at not in held]
    assert not [at for at in inside if _clock(at, ctx.timezone) in named], text


@pytest.mark.parametrize(("spacing", "offsets", "missing"), [
    (10, [0, 10, 20, 30, 45, 55], []), (60, [0, 60, 120, 180, 270, 330], []), (20, [0, 20, 40, 70], []),
    (10, [0, 10, 20, 30, 50], [40]), (60, [0, 60, 180, 270, 330], [120])])
def test_the_grid_cover_names_a_missing_sample_only_where_the_stretches_are_cut(spacing, offsets, missing):
    length = offsets[-1] + spacing
    cover = _grid_cover(_points(length, offsets), {"kind": "rolling", "from": 0, "to": length * MINUTE},
                        spacing * MINUTE, length * MINUTE)
    assert [at // MINUTE for at in _missing(cover)[1]] == missing
