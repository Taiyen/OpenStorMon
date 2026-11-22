"""Last week and last month count back from now, as NG's range picker does; the calendar week (Monday to Sunday) and
month before this one in the person's zone are read when 'calendar' is said."""

from __future__ import annotations

from datetime import datetime
from zoneinfo import ZoneInfo

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core.errors import Refusal
from pyxbotagent.core.period import check_period_mismatch, previous_window, window_of
from pyxbotagent.testing import SAMPLE_NOW_MS
from tests.agent.test_loop_rules import CARRIED_CPU

PRAGUE = "Europe/Prague"
LAST_WEEK = {"kind": "calendar", "calendar": "last_week"}
LAST_MONTH = {"kind": "calendar", "calendar": "last_month"}
THIS_WEEK = {"kind": "calendar", "calendar": "this_week"}
LAST_7_DAYS = {"kind": "rolling", "rolling": "lastWeek"}
LAST_30_DAYS = {"kind": "rolling", "rolling": "lastMonth"}
DAY_MS = 24 * 3_600_000


def local_ms(zone: str, *parts: int) -> int:
    return int(datetime(*parts, tzinfo=ZoneInfo(zone)).timestamp() * 1000)


def test_last_week_is_monday_to_sunday_before_this_week_and_says_so():
    now = local_ms(PRAGUE, 2026, 9, 30, 0, 25)
    week = window_of(LAST_WEEK, timezone=PRAGUE, now_ms=now)
    assert (week.from_, week.to) == (local_ms(PRAGUE, 2026, 9, 21), local_ms(PRAGUE, 2026, 9, 28))
    assert week.label == "last calendar week, Monday to Sunday"
    # half-open: last week ends where this week starts, with no gap and no overlap
    assert window_of(THIS_WEEK, timezone=PRAGUE, now_ms=now).from_ == week.to
    before = previous_window(LAST_WEEK, week)
    assert before.label == "the week before last calendar week, Monday to Sunday" and before.to == week.from_


def test_last_month_is_the_calendar_month_before_not_30_days():
    now = local_ms(PRAGUE, 2026, 9, 29, 15, 0)
    month = window_of(LAST_MONTH, timezone=PRAGUE, now_ms=now)
    assert (month.from_, month.to) == (local_ms(PRAGUE, 2026, 8, 1), local_ms(PRAGUE, 2026, 9, 1))
    assert month.to - month.from_ == 31 * DAY_MS and month.label == "last calendar month"
    rolling = window_of(LAST_30_DAYS, timezone=PRAGUE, now_ms=now)
    assert (rolling.from_, rolling.to) == (now - 30 * DAY_MS, now)


@pytest.mark.parametrize("period, prague, utc", [
    (LAST_MONTH, ((2026, 9, 1), (2026, 10, 1)), ((2026, 8, 1), (2026, 9, 1))),
    (LAST_WEEK, ((2026, 9, 21), (2026, 9, 28)), ((2026, 9, 14), (2026, 9, 21))),
], ids=["month", "week"])
def test_the_persons_zone_decides_which_week_or_month_is_the_last_one(period, prague, utc):
    # just after midnight in Prague it is still the day before in UTC
    now = local_ms(PRAGUE, 2026, 10, 1, 0, 30) if period is LAST_MONTH else local_ms(PRAGUE, 2026, 9, 28, 0, 30)
    here = window_of(period, timezone=PRAGUE, now_ms=now)
    there = window_of(period, timezone="UTC", now_ms=now)
    assert (here.from_, here.to) == (local_ms(PRAGUE, *prague[0]), local_ms(PRAGUE, *prague[1]))
    assert (there.from_, there.to) == (local_ms("UTC", *utc[0]), local_ms("UTC", *utc[1]))


def test_a_last_week_across_the_clock_change_runs_midnight_to_midnight():
    now = local_ms(PRAGUE, 2026, 10, 28, 12, 0)
    week = window_of(LAST_WEEK, timezone=PRAGUE, now_ms=now)
    assert (week.from_, week.to) == (local_ms(PRAGUE, 2026, 10, 19), local_ms(PRAGUE, 2026, 10, 26))
    assert week.to - week.from_ == 7 * DAY_MS + 3_600_000


@pytest.mark.parametrize("sentence, meant, other", [
    ("CPU of app01 last week", LAST_7_DAYS, LAST_WEEK),
    ("CPU of app01 over the previous week", LAST_7_DAYS, LAST_WEEK),
    ("memory of app01 last month", LAST_30_DAYS, LAST_MONTH),
    ("CPU of app01 in the last calendar week", LAST_WEEK, LAST_7_DAYS),
    ("memory of app01 over the previous calendar month", LAST_MONTH, LAST_30_DAYS),
    ("CPU of app01 in the last 7 days", LAST_7_DAYS, LAST_WEEK),
    ("CPU of app01 over the past week", LAST_7_DAYS, LAST_WEEK),
    ("memory of app01 over the past month", LAST_30_DAYS, LAST_MONTH),
])
def test_last_week_counts_back_and_the_calendar_is_read_when_said(sentence, meant, other):
    check_period_mismatch(meant, sentence)
    with pytest.raises(Refusal) as refused:
        check_period_mismatch(other, sentence)
    assert refused.value.code == "period_mismatch" and refused.value.detail["offer"] == [meant]


@pytest.mark.parametrize("period, other", [
    (LAST_WEEK, ({"kind": "rolling", "rolling": "lastWeek"}, "the last 7 days", "week")),
    ({**LAST_MONTH, "words": "minulý měsíc"},
     ({"kind": "rolling", "rolling": "lastMonth"}, "the last 30 days", "month")),
    (THIS_WEEK, None),
    ({"kind": "calendar", "calendar": "yesterday"}, None),
    (LAST_7_DAYS, None),
    ({"kind": "date", "date": "2026-09-21", "through": "2026-09-27"}, None),
    ({"kind": "latest"}, None),
    ("not a period", None),
], ids=["last_week", "last_month_with_words", "this_week", "yesterday", "rolling", "date", "latest", "malformed"])
def test_only_last_week_and_last_month_have_a_counting_back_reading_beside_the_calendar_one(period, other):
    from pyxbotagent.core.period import other_reading

    found = other_reading(period)
    assert (None if found is None else (found.period, found.words, found.unit)) == other


def _value(measure: str, result: str) -> dict:
    return {"kind": "value", "subject": {"object_refs": ["o_1"], "selection_ref": None}, "result_refs": [result],
            "measure_ref": measure, "row": {"object_ref": "o_1"}}


def test_and_last_week_after_the_last_24_hours_reads_the_last_7_days(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    day = {"kind": "rolling", "rolling": "lastDay", "count": 1, "words": "last 24 hours"}
    turn("Show CPU of app01 over the last 24 hours as a graph", [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("read_series", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": day})),
        tool_calls(("compose_answer", {"claims": [_value(measure, "r_1")]})),
    ])
    message, _model = turn("and last week?", [
        tool_calls(("read_series", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": LAST_7_DAYS,
                                    "carried": True})),
        tool_calls(("compose_answer", {"claims": [_value(measure, "r_2")]})),
    ])
    assert not [step for step in message["trace"] if step["refusal_code"]]
    [claim] = message["claims"]
    window = claim["window"]
    assert window["kind"] == "rolling" and window["label"] == "the last 7 days, ending now"
    # counted back from the sample clock, Thursday 24 September, as NG's range picker counts last week
    assert (window["from"], window["to"]) == (SAMPLE_NOW_MS - 7 * DAY_MS, SAMPLE_NOW_MS)
    assert "the last 7 days, ending now (" in claim["text"]
    # the week is the person's own; only the measure kept from the question before is said as assumed
    assert [badge["text"] for block in message["blocks"] for badge in block["badges"]
            if badge["kind"] == "assumed"] == [CARRIED_CPU]
