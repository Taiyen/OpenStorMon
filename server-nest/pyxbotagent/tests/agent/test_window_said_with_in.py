"""A window whose label names a span ('the last 24 hours') is read after 'in' wherever a sentence puts it after a
noun or a verb; a label that reads on its own ('today so far') is said as it is, and right now alone."""

from __future__ import annotations

import pytest

from pyxbotagent.compose.sentences import (course_sentence, nothing_sentence, value_sentence, window_bounds,
                                           window_phrase)
from pyxbotagent.core.period import window_of
from pyxbotagent.testing import SAMPLE_NOW_MS

ZONE = "Europe/Prague"


def _window(period: dict) -> dict:
    return window_of(period, timezone=ZONE, now_ms=SAMPLE_NOW_MS).to_json()


def test_the_empty_alert_events_of_the_last_day_read_in_the_last_24_hours():
    window = _window({"kind": "rolling", "rolling": "lastDay"})
    said = nothing_sentence("alert_events", subject="compellent01", window=window)
    assert said == (f"No alert from NG rules was recorded for compellent01 in the last 24 hours, ending now "
                    f"({window_bounds(window)}).")


@pytest.mark.parametrize("period", [{"kind": "rolling", "rolling": "lastWeek"},
                                    {"kind": "calendar", "calendar": "previous_hour"},
                                    {"kind": "rolling", "rolling": "lastHour"}])
def test_every_span_label_is_read_after_in(period):
    window = _window(period)
    assert window["label"].startswith("the ")
    assert window_phrase(window) == f"in {window['label']} ({window_bounds(window)})"
    value = value_sentence(measure="CPU usage", subject="app01", window=window, mode="avg", value="25 %")
    assert value.startswith(f"CPU usage of app01 in {window['label']} (")
    course = course_sentence(measure="CPU usage", subject="app01", window=window, average="25 %", peak="61 %",
                             peak_at=window["from"])
    assert course.startswith(f"CPU usage of app01 in {window['label']} (")


@pytest.mark.parametrize("period", [{"kind": "calendar", "calendar": "today"},
                                    {"kind": "calendar", "calendar": "last_week"}])
def test_a_label_that_reads_on_its_own_gets_no_in(period):
    window = _window(period)
    assert not window["label"].startswith("the ")
    assert window_phrase(window) == f"{window['label']} ({window_bounds(window)})"
    said = nothing_sentence("logs", subject="app01", window=window)
    assert said == f"NG has no log lines for app01 {window['label']} ({window_bounds(window)})."


def test_right_now_is_said_alone_and_an_empty_read_of_it_says_the_span_it_looked_through():
    window = _window({"kind": "latest"})
    assert window_phrase(window) == "right now"
    assert nothing_sentence("logs", subject="app01", window=window) == (
        f"NG has no log lines for app01 in the last hour ({window_bounds(window)}).")
    value = value_sentence(measure="CPU usage", subject="app01", window=window, mode="last", value="25 %",
                           at=window["to"])
    assert value.startswith("CPU usage of app01 right now: latest 25 % as of ")
