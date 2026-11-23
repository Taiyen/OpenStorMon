"""A calendar week or month with data only at its end names the counting-back reading; any other window does not."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.core.refs import Subject

HOUR_MS = 3_600_000
LAST_WEEK = {"kind": "calendar", "calendar": "last_week"}
LAST_MONTH = {"kind": "calendar", "calendar": "last_month"}
LAST_7_DAYS = {"kind": "rolling", "rolling": "lastWeek"}
OFFER = "This is the calendar {unit}; ask for {words} to count back from now instead."


def _read(world, period: dict, values: list[float | None]):
    cpu = world.metric()
    host = world.obj("esxi-04", "esx-4", kind="esxi")
    window = world.window(period)
    series = [{"item_id": host.item_id, "object_ref": host.ref, "unit": "%",
               "points": [[window.from_ + index * HOUR_MS, value] for index, value in enumerate(values)]}]
    result = world.result("read_series", {"series": series}, args={"period": period}, shape="series", window=window,
                          summary={"bucket_minutes": 60}, subject=Subject(object_refs=[host.ref],
                                                                          measure_refs=[cpu.ref]))
    draft: dict[str, Any] = {"kind": "value", "subject": {"object_refs": [host.ref], "selection_ref": None},
                             "result_refs": [result.ref], "measure_ref": cpu.ref, "row": {"object_ref": host.ref}}
    [claim] = world.compose(draft)["claims"]
    return window, claim


def _hours(world, period: dict) -> int:
    window = world.window(period)
    return (window.to - window.from_) // HOUR_MS


@pytest.mark.parametrize("period, unit, words", [(LAST_WEEK, "week", "the last 7 days"),
                                                 (LAST_MONTH, "month", "the last 30 days")])
def test_a_calendar_window_with_data_only_on_its_last_day_names_the_counting_back_reading(world, period, unit,
                                                                                         words):
    hours = _hours(world, period)
    _window, claim = _read(world, period, [None] * (hours - 24) + [30.0 + index % 4 for index in range(24)])
    assert claim["verification"]["passed"], claim["text"]
    assert OFFER.format(unit=unit, words=words) in claim["text"]
    assert any("offered beside the calendar" in line for line in claim["verification"]["checks"])


@pytest.mark.parametrize("period, values", [
    (LAST_WEEK, lambda hours: [30.0 + index % 4 for index in range(hours)]),
    (LAST_WEEK, lambda hours: [30.0 + index % 4 for index in range(24)] + [None] * (hours - 24)),
    (LAST_7_DAYS, lambda hours: [None] * (hours - 24) + [30.0 + index % 4 for index in range(24)]),
], ids=["full_week", "data_only_at_its_start", "rolling_week"])
def test_counterexample_no_other_reading_is_named_for_a_full_early_or_rolling_window(world, period, values):
    _window, claim = _read(world, period, values(_hours(world, period)))
    assert "count back from now" not in claim["text"]
