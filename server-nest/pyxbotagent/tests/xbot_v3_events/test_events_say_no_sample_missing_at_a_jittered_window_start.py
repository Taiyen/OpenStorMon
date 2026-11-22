"""A jittered hourly series whose first sample in the window is one NG step late names no sample missing at the window start."""

from __future__ import annotations

import pytest

from .test_event_cover_agrees_with_its_stretches import REAL, REAL_MISSING, _claim, _clock, _named


@pytest.mark.parametrize("start", [5, 365])
def test_a_complete_window_of_real_stamps_says_no_sample_missing(store, ctx, clock, fake_ng, start):
    offsets = [at - start for at in REAL if 0 <= at - start < 600]
    assert len(offsets) == 10
    text, _first, events = _claim(store, ctx, clock, fake_ng, 10, offsets)
    assert [one["resolution_minutes"] for one in events["objects"]] == [60]
    assert "no sample at" not in text and "samples of the window" not in text, text


def test_a_complete_hourly_series_with_odd_slots_late_says_no_sample_missing(store, ctx, clock, fake_ng):
    offsets = [hour * 60 + 55 + (5 if hour % 2 == 0 else 0) for hour in range(10)]
    text, _first, events = _claim(store, ctx, clock, fake_ng, 10, offsets)
    assert [one["resolution_minutes"] for one in events["objects"]] == [60]
    assert "no sample at" not in text and "samples of the window" not in text, text


def test_the_one_missing_hour_is_said_alone_with_its_count(store, ctx, clock, fake_ng):
    start = 785
    offsets = [at - start for at in REAL if 0 <= at - start < 600]
    text, first, _events = _claim(store, ctx, clock, fake_ng, 10, offsets)
    named = _named(text)
    assert _clock(first + (REAL_MISSING - start) * 60_000, ctx.timezone) in named, text
    assert _clock(first, ctx.timezone) not in named and "(1 of the " in text, text


@pytest.mark.parametrize(("hours", "offsets"), [
    (6, [at - 1020 for at in REAL if 0 <= at - 1020 < 360]), (10, [hour * 60 for hour in range(1, 10)])])
def test_guard_a_sample_missing_at_the_window_start_is_still_named(store, ctx, clock, fake_ng, hours, offsets):
    text, first, _events = _claim(store, ctx, clock, fake_ng, hours, offsets)
    assert _clock(first, ctx.timezone) in _named(text) and "(1 of the " in text, text
