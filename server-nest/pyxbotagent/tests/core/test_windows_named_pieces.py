"""Windows are built from named pieces: units counted back, the period before another, start vs end. Overlapping
windows are refused with non-overlapping alternatives; a step is never longer than its window."""

from __future__ import annotations

from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

import pytest

from pyxbotagent.core import schemas
from pyxbotagent.core.errors import Refusal
from pyxbotagent.core.period import (PreviousPeriod, StartToEndPeriod, Step, TurnWindow, check_period_mismatch,
                               compared_windows, edge_windows, previous_window, step_spans, window_of)

PRAGUE = "Europe/Prague"
HOUR = 3_600_000
DAY = 24 * HOUR


def _ms(year, month, day, hour=0, minute=0) -> int:
    return int(datetime(year, month, day, hour, minute, tzinfo=ZoneInfo(PRAGUE)).timestamp() * 1000)


NOW = _ms(2026, 9, 24, 10)  # a Thursday
LAST_WEEK_ROLLING = {"kind": "rolling", "rolling": "lastWeek"}


def _cal(word: str, **extra: Any) -> dict[str, Any]:
    return {"kind": "calendar", "calendar": word, **extra}


def _refused(call, *args, **kwargs) -> Refusal:
    with pytest.raises(Refusal) as refused:
        call(*args, **kwargs)
    return refused.value


def test_a_rolling_unit_counted_several_times_is_one_window_ending_now():
    window = window_of({"kind": "rolling", "rolling": "lastHour", "count": 5}, timezone=PRAGUE, now_ms=NOW)
    assert (window.from_, window.to) == (NOW - 5 * HOUR, NOW)
    assert window.label == "the last 5 hours, ending now"
    weeks = window_of({"kind": "rolling", "rolling": "lastWeek", "count": 2}, timezone=PRAGUE, now_ms=NOW)
    assert weeks.label == "the last 2 weeks (14 days), ending now" and weeks.from_ == NOW - 14 * DAY
    minutes = window_of({"kind": "rolling", "rolling": "lastMinute", "count": 30}, timezone=PRAGUE, now_ms=NOW)
    assert minutes.from_ == NOW - 30 * 60_000
    # no count given: falls back to the one unit
    assert window_of(LAST_WEEK_ROLLING, timezone=PRAGUE, now_ms=NOW).label == "the last 7 days, ending now"


def test_this_hour_runs_from_the_full_hour_and_the_previous_hour_is_the_full_one_before():
    now = _ms(2026, 9, 24, 10, 23)
    this_hour = window_of(_cal("this_hour"), timezone=PRAGUE, now_ms=now)
    previous = window_of(_cal("previous_hour"), timezone=PRAGUE, now_ms=now)
    assert (this_hour.from_, this_hour.to) == (_ms(2026, 9, 24, 10), now)
    assert (previous.from_, previous.to) == (_ms(2026, 9, 24, 9), _ms(2026, 9, 24, 10))


def test_the_period_before_a_rolling_week_is_the_seven_days_before_it():
    compared = compared_windows(LAST_WEEK_ROLLING, {"kind": "previous"}, timezone=PRAGUE, now_ms=NOW)
    assert (compared.first.from_, compared.first.to) == (NOW - 7 * DAY, NOW)
    assert (compared.second.from_, compared.second.to) == (NOW - 14 * DAY, NOW - 7 * DAY)
    assert compared.second.label == "the 7 days before the last 7 days"
    assert compared.later_first and compared.reading == ("the last 7 days, ending now, against the 7 days before "
                                                         "the last 7 days")


def test_the_period_before_a_running_calendar_period_is_the_same_part_one_unit_earlier():
    this_week = window_of(_cal("this_week"), timezone=PRAGUE, now_ms=NOW)
    before = previous_window(_cal("this_week"), this_week)
    assert (before.from_, before.to) == (_ms(2026, 9, 14), _ms(2026, 9, 17, 10))
    assert before.label == "last week from Monday to the same day and time as now"
    today = window_of(_cal("today"), timezone=PRAGUE, now_ms=NOW)
    assert (previous_window(_cal("today"), today).from_, previous_window(_cal("today"), today).to) == (
        _ms(2026, 9, 23), _ms(2026, 9, 23, 10))


def test_whole_calendar_periods_step_back_by_their_unit_and_may_be_counted():
    yesterday = window_of(_cal("yesterday"), timezone=PRAGUE, now_ms=NOW)
    assert (previous_window(_cal("yesterday"), yesterday, 3).from_,
            previous_window(_cal("yesterday"), yesterday, 3).to) == (_ms(2026, 9, 20), _ms(2026, 9, 23))
    last_month = window_of(_cal("last_month"), timezone=PRAGUE, now_ms=NOW)
    before = previous_window(_cal("last_month"), last_month)
    # calendar month before, whatever its length (31 vs 31 days here)
    assert (before.from_, before.to) == (_ms(2026, 7, 1), _ms(2026, 8, 1))


def test_a_running_period_is_not_counted_back_several_times():
    this_week = window_of(_cal("this_week"), timezone=PRAGUE, now_ms=NOW)
    refused = _refused(previous_window, _cal("this_week"), this_week, 4)
    assert refused.code == "period_mismatch" and refused.detail["why"] == "running_period_counted"


def test_a_piece_taken_from_another_is_never_a_period_on_its_own():
    for piece in ({"kind": "previous"}, {"kind": "start_to_end"}):
        refused = _refused(window_of, piece, timezone=PRAGUE, now_ms=NOW)
        assert refused.code == "malformed_request" and "compare_period" in refused.detail["next_step"]
        # nor from the newest sample, which is a point in time
        refused = _refused(compared_windows, {"kind": "latest"}, piece, timezone=PRAGUE, now_ms=NOW)
        assert refused.code == "malformed_request"


def test_start_to_end_of_a_rolling_week_compares_its_last_24_hours_with_its_first():
    compared = compared_windows(LAST_WEEK_ROLLING, {"kind": "start_to_end"}, timezone=PRAGUE, now_ms=NOW)
    assert (compared.first.from_, compared.first.to) == (NOW - DAY, NOW)
    assert (compared.second.from_, compared.second.to) == (NOW - 7 * DAY, NOW - 6 * DAY)
    assert compared.first.label == "the last 24 hours of the last 7 days"
    assert compared.second.label == "the first 24 hours of the last 7 days" and compared.later_first


def test_start_to_end_of_a_calendar_week_takes_its_first_and_its_last_day():
    this_week = window_of(_cal("this_week"), timezone=PRAGUE, now_ms=NOW)
    end, start = edge_windows(_cal("this_week"), this_week)
    assert (start.from_, start.to) == (_ms(2026, 9, 21), _ms(2026, 9, 22))
    assert (end.from_, end.to) == (_ms(2026, 9, 24), NOW)  # week still running: ends today so far


def test_a_period_too_short_for_a_start_and_an_end_is_refused():
    refused = _refused(compared_windows, {"kind": "rolling", "rolling": "lastMinute", "count": 8},
                       {"kind": "start_to_end"}, timezone=PRAGUE, now_ms=NOW)
    assert refused.code == "period_mismatch" and refused.detail["why"] == "too_short_for_start_and_end"


def test_two_windows_that_overlap_are_refused_with_comparisons_that_do_not():
    refused = _refused(compared_windows, {"kind": "rolling", "rolling": "lastHour"},
                       {"kind": "rolling", "rolling": "lastHour", "count": 5}, timezone=PRAGUE, now_ms=NOW)
    assert refused.code == "period_mismatch" and refused.detail["why"] == "overlap"
    said = [one["said"] for one in refused.detail["offer"]]
    assert "the last hour, ending now, against the hour before the last hour" in said
    assert "the last hour, ending now, against the 4 hours before the last hour" in said
    assert {"kind": "previous", "count": 4} in [one["compare_period"] for one in refused.detail["offer"]]
    assert "Ask the person" in refused.detail["next_step"]


def test_windows_that_do_not_overlap_are_compared_as_sent():
    compared = compared_windows(_cal("this_week"), _cal("last_week"), timezone=PRAGUE, now_ms=NOW)
    assert compared.second.label == "last calendar week, Monday to Sunday" and compared.later_first
    reversed_ = compared_windows(_cal("last_week"), _cal("this_week"), timezone=PRAGUE, now_ms=NOW)
    assert not reversed_.later_first


def test_a_sentence_with_this_hour_and_a_counted_rolling_period_lets_the_rolling_one_pass():
    sentence = "compare it with this hour vs last five hours?"
    check_period_mismatch({"kind": "rolling", "rolling": "lastHour", "count": 5}, sentence)
    check_period_mismatch(_cal("this_hour"), sentence)
    # naming only "this hour" still refuses a period counting back from now
    refused = _refused(check_period_mismatch, {"kind": "rolling", "rolling": "lastHour"}, "CPU of app01 this hour")
    assert refused.detail["offer"] == [{"kind": "calendar", "calendar": "this_hour"}]


def test_a_second_period_the_sentence_does_not_name_as_such_is_pointed_at_the_period_before():
    refused = _refused(check_period_mismatch, _cal("last_week"),
                       "Which Proxmox VMs had a decrease in CPU over the last week?", compare=True)
    assert refused.code == "period_mismatch" and "{kind: previous}" in refused.detail["next_step"]
    # taken from the first period, never checked against the words on its own
    check_period_mismatch({"kind": "previous"}, "Which Proxmox VMs had a decrease in CPU over the last week?",
                          compare=True)


PEAK_PER_DAY = "Give me the peak IOPS of NIMBLE-AF40-PROD01 per day this week."
DAILY_PEAK = {"every": "day", "values": "max"}


def test_a_sentence_that_asks_per_day_is_not_answered_with_one_value_for_the_window():
    refused = _refused(check_period_mismatch, _cal("this_week"), PEAK_PER_DAY)
    assert refused.code == "period_mismatch" and refused.detail["why"] == "step_left_out"
    assert refused.detail["offer"] == [{"kind": "calendar", "calendar": "this_week", "timezone": None,
                                        "step": DAILY_PEAK}]
    check_period_mismatch(_cal("this_week", step=DAILY_PEAK), PEAK_PER_DAY)


def test_the_peak_of_each_day_is_never_read_as_its_average():
    refused = _refused(check_period_mismatch, _cal("this_week", step={"every": "day", "values": "avg"}),
                       PEAK_PER_DAY)
    assert refused.detail["why"] == "other_statistic" and refused.detail["offer"][0]["step"] == DAILY_PEAK
    refused = _refused(check_period_mismatch, _cal("this_week", step={"every": "hour", "values": "max"}),
                       PEAK_PER_DAY)
    assert refused.detail["why"] == "other_step"
    # "per day" without a statistic word leaves the statistic to the model
    check_period_mismatch(_cal("this_week", step={"every": "day", "values": "avg"}), "CPU of app01 per day this week")


def test_a_step_the_sentence_does_not_ask_for_is_not_added():
    refused = _refused(check_period_mismatch, {**LAST_WEEK_ROLLING, "step": DAILY_PEAK},
                       "CPU of app01 over the last week")
    assert refused.detail["why"] == "step_not_asked" and refused.detail["offer"] == [LAST_WEEK_ROLLING]
    # same sentence over the whole window passes; no sentence means no check at all
    check_period_mismatch(LAST_WEEK_ROLLING, "CPU of app01 over the last week")
    check_period_mismatch({**LAST_WEEK_ROLLING, "step": DAILY_PEAK}, None)


def test_a_follow_up_silent_about_time_may_go_on_step_by_step_but_brings_no_other_step():
    standing = _cal("this_week", step=DAILY_PEAK)
    window = TurnWindow("and for NIMBLE-AF40-PROD02?", standing=standing)
    window.check(standing)
    # a follow-up about the same window ("and which alerts fired?") reads it as one value
    window.check(_cal("this_week"))
    refused = _refused(window.check, _cal("this_week", step={"every": "hour", "values": "max"}))
    assert refused.detail["why"] == "step_not_asked"
    refused = _refused(window.check, {"kind": "calendar", "calendar": "last_week", "step": DAILY_PEAK})
    assert refused.detail["why"] == "standing"
    # no standing window: a silent sentence adds no step of its own
    refused = _refused(TurnWindow("show NIMBLE-AF40-PROD01").check, _cal("this_week", step=DAILY_PEAK))
    assert refused.detail["why"] == "step_not_asked"


def test_a_step_is_never_longer_than_its_window():
    refused = _refused(window_of, {"kind": "rolling", "rolling": "lastHour", "step": DAILY_PEAK}, timezone=PRAGUE,
                       now_ms=NOW, steps=True)
    assert refused.code == "period_mismatch" and refused.detail["why"] == "step_longer_than_window"
    window = window_of(_cal("this_week", step=DAILY_PEAK), timezone=PRAGUE, now_ms=NOW, steps=True)
    assert window.bucket_minutes == 1440
    assert window.label == "this week so far, from Monday, by day: the highest sample of each day"


def test_a_read_that_gives_one_value_for_the_window_refuses_a_step():
    refused = _refused(window_of, _cal("this_week", step=DAILY_PEAK), timezone=PRAGUE, now_ms=NOW)
    assert refused.code == "unsupported" and "never answer it with one value" in refused.detail["next_step"]


def test_days_are_local_days_and_a_step_the_window_cuts_is_marked():
    window = window_of(_cal("this_week", step=DAILY_PEAK), timezone=PRAGUE, now_ms=NOW, steps=True)
    spans = step_spans(window, "day")
    assert [one.label for one in spans] == ["Mon 21 Sep", "Tue 22 Sep", "Wed 23 Sep", "Thu 24 Sep"]
    assert (spans[0].from_, spans[0].to) == (_ms(2026, 9, 21), _ms(2026, 9, 22))
    assert [one.partial for one in spans] == [False, False, False, True] and spans[-1].to == NOW
    rolling = window_of({"kind": "rolling", "rolling": "lastDay"}, timezone=PRAGUE, now_ms=NOW)
    hours = step_spans(rolling, "hour")
    assert len(hours) == 24 and not hours[0].partial and hours[0].from_ == NOW - DAY


def test_a_day_across_the_clock_change_is_one_step_of_23_hours():
    now = _ms(2026, 3, 30, 12)
    window = window_of(_cal("last_week", step={"every": "day", "values": "avg"}), timezone=PRAGUE, now_ms=now,
                       steps=True)
    spans = step_spans(window, "day")
    assert len(spans) == 7 and spans[-1].to - spans[-1].from_ == 23 * HOUR


def _schema(ref: str) -> dict[str, Any]:
    resolved = schemas.registry().resolver().lookup(schemas.full_ref(ref))
    return resolved.contents


@pytest.mark.parametrize("model, ref", [(PreviousPeriod, "period#/$defs/Period/oneOf/4"),
                                        (StartToEndPeriod, "period#/$defs/Period/oneOf/5"),
                                        (Step, "period#/$defs/Step")])
def test_the_new_pieces_have_exactly_the_fields_of_their_schema(model, ref):
    names = {field.alias or name for name, field in model.model_fields.items()}
    assert names == set(_schema(ref)["properties"])


def test_a_compare_period_taken_from_the_first_is_a_valid_tool_argument():
    ref = schemas.tool_input_ref("read_metrics")
    base = {"subject": {"object_ref": "o_1"}, "measure_ref": "m_1", "period": LAST_WEEK_ROLLING}
    assert not schemas.errors({**base, "compare_period": {"kind": "previous"}}, ref)
    assert not schemas.errors({**base, "compare_period": {"kind": "start_to_end"}}, ref)
    assert not schemas.errors({**base, "period": {"kind": "rolling", "rolling": "lastHour", "count": 5}}, ref)
    assert schemas.errors({**base, "compare_period": {"kind": "previous", "offset": 1}}, ref)
    assert schemas.errors({**base, "period": {"kind": "rolling", "rolling": "lastHour", "count": 0}}, ref)
    assert schemas.errors({**base, "period": {**LAST_WEEK_ROLLING, "step": {"every": "day"}}}, ref)


def test_last_week_and_last_month_count_back_from_now_as_ngs_range_picker_does():
    # 6 Oct: 'last week' was Monday to Sunday and 'last month' all of September, so the week's changes of 1-4 Oct
    # were missing from the month's answer
    for sentence, rolling in (("configuration changes last week", "lastWeek"),
                              ("configuration changes in the previous week", "lastWeek"),
                              ("configuration changes last month", "lastMonth")):
        refused = _refused(check_period_mismatch, _cal(rolling.replace("last", "last_").lower()), sentence)
        assert refused.detail["offer"] == [{"kind": "rolling", "rolling": rolling}]
        check_period_mismatch({"kind": "rolling", "rolling": rolling}, sentence)
    week = window_of({"kind": "rolling", "rolling": "lastWeek"}, timezone=PRAGUE, now_ms=NOW)
    month = window_of({"kind": "rolling", "rolling": "lastMonth"}, timezone=PRAGUE, now_ms=NOW)
    assert month.from_ <= week.from_ and week.to == month.to == NOW


def test_monday_to_sunday_and_the_whole_month_before_are_read_when_calendar_is_said():
    for sentence, word in (("CPU of app01 in the last calendar week", "last_week"),
                           ("CPU of app01 in the previous calendar month", "last_month")):
        check_period_mismatch(_cal(word), sentence)
        refused = _refused(check_period_mismatch, {"kind": "rolling", "rolling": "lastWeek"}, sentence)
        assert refused.detail["offer"] == [_cal(word)]


def test_calendar_said_beside_last_week_reads_the_calendar_week():
    for sentence in ("CPU of app01 calendar last week", "CPU of app01 last week (calendar week)",
                     "memory of app01 last month, the calendar month"):
        word = "last_month" if "month" in sentence else "last_week"
        check_period_mismatch(_cal(word), sentence)


def test_a_bare_last_week_is_the_calendar_week_only_as_a_period_of_its_own_beside_another():
    sentence = "did CPU of app01 grow last week compared with the week before"
    # against the period right before it, last week is still the last 7 days
    refused = _refused(check_period_mismatch, _cal("last_week"), sentence, paired=True)
    assert refused.detail["offer"] == [LAST_WEEK_ROLLING]
    # 'worse than last week' after yesterday's hours: yesterday stands, the week compared is the calendar one
    check_period_mismatch(_cal("yesterday"), "was it worse than last week at that time?", paired=True)
    check_period_mismatch(_cal("last_week"), "was it worse than last week at that time?", compare=True)
