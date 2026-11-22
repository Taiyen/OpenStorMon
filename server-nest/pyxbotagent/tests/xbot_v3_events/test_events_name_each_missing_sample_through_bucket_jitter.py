"""An hourly series whose NG stamps move by one 5-minute step says each missing hour, however its gaps fall."""

from __future__ import annotations

import pytest

from pyxbotagent.compose.sentences import moment

from .test_events_in_a_series import MINUTE, _array, _bounds, _composed, _read, _record

COUNT_80 = {"kind": "count_above", "op": "gt", "value": 80}
# offsets in minutes from the window start; the missing hour's slot is listed apart
CASES = {
    "ten hours, gaps 65 55, hour 6 missing": (10, [0, 65, 120, 185, 240, 305, 420, 485, 540], [6]),
    "a day, odd hours 5 minutes late, hour 12 missing": (
        24, [hour * 60 + (5 if hour % 2 else 0) for hour in range(24) if hour != 12], [12]),
    "sixteen hours, four hours missing": (
        16, [hour * 60 + (5 if hour % 2 else 0) for hour in range(16) if hour not in (2, 4, 7, 11)], [2, 4, 7, 11]),
}


def _said(store, ctx, clock, fake_ng, hours: int, offsets: list[int]) -> tuple[str, int]:
    period = {"kind": "rolling", "rolling": "lastHour", "count": hours}
    obj, used = _array(store, ctx)
    first, end = _bounds(ctx, period)
    first *= 1000
    grid = {first + index * 5 * MINUTE: None for index in range((end * 1000 - first) // (5 * MINUTE))}
    grid.update({first + offset * MINUTE: 90.0 for offset in offsets})
    _record(fake_ng, ctx, period, 5, grid)
    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": used,
                                                 "period": period, "detect": COUNT_80}, "how long above 80?")
    assert outcome.ok, outcome.to_json()
    data = store.read_result_data(ctx, outcome.answer.refs_out.result_ref)
    assert [one["resolution_minutes"] for one in data["events"]["objects"]] == [60]
    [claim] = _composed(store, ctx, clock, outcome.answer)["claims"]
    assert claim["verification"]["passed"] is True
    return claim["text"], first


def _says_each_missing(text: str, first: int, timezone: str, hours: int, offsets: list[int],
                      missing: list[int]) -> bool:
    named = all(moment(first + hour * 60 * MINUTE, timezone).split()[-1] in text
                or moment(first + (hour * 60 + 5) * MINUTE, timezone).split()[-1] in text for hour in missing)
    return named and "no sample at" in text or f"{len(offsets)} of the {hours} samples" in text


@pytest.mark.parametrize("name", sorted(CASES))
def test_each_missing_hour_of_a_jittered_hourly_series_is_said(store, ctx, clock, fake_ng, name):
    hours, offsets, missing = CASES[name]
    text, first = _said(store, ctx, clock, fake_ng, hours, offsets)
    assert _says_each_missing(text, first, ctx.timezone, hours, offsets, missing), text


def test_counterexample_gaps_55_65_already_say_the_missing_hour(store, ctx, clock, fake_ng):
    offsets = [5, 60, 125, 180, 245, 300, 425, 480, 545]
    text, first = _said(store, ctx, clock, fake_ng, 10, offsets)
    assert _says_each_missing(text, first, ctx.timezone, 10, offsets, [6]), text
