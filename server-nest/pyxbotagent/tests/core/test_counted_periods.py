"""A period counting back from now must match the length the sentence says, and typo'd time words still count."""

from __future__ import annotations

import pytest

from pyxbotagent.core.errors import Refusal
from pyxbotagent.core.period import TurnWindow, check_period_mismatch, near_word, periods_said

HOUR = 3_600_000
START = 1_758_000_000_000
FIVE_HOURS = {"kind": "rolling", "rolling": "lastHour", "count": 5}


def _refused(period, sentence, **kwargs) -> Refusal:
    with pytest.raises(Refusal) as refused:
        check_period_mismatch(period, sentence, **kwargs)
    return refused.value


def test_a_period_counting_back_of_another_length_is_refused_with_the_counted_one_offered():
    sentence = "CPU of app01 over the last 5 hours"
    refused = _refused({"kind": "rolling", "rolling": "lastDay"}, sentence)
    assert refused.code == "period_mismatch" and refused.detail["why"] == "other_length"
    assert refused.detail["offer"] == [FIVE_HOURS]
    assert "the last 5 hours" in refused.message and "the last 24 hours" in refused.message
    assert "{kind: rolling, rolling: lastHour, count: 5}" in refused.detail["next_step"]
    check_period_mismatch(FIVE_HOURS, sentence)


def test_a_calendar_period_for_a_sentence_that_counts_back_is_refused_as_for_the_last_24_hours():
    refused = _refused({"kind": "calendar", "calendar": "today"}, "memory of db01 in the past three days")
    assert refused.detail["offer"] == [{"kind": "rolling", "rolling": "lastDay", "count": 3}]
    # the older law holds as it did
    refused = _refused({"kind": "calendar", "calendar": "today"}, "CPU of app01 over the last 24 hours")
    assert refused.detail["offer"] == [{"kind": "rolling", "rolling": "lastDay"}]


def test_explicit_bounds_pass_only_with_the_length_the_sentence_counts():
    sentence = "CPU of app01 over the last 5 hours"
    check_period_mismatch({"kind": "explicit", "start": START, "end": START + 5 * HOUR}, sentence)
    refused = _refused({"kind": "explicit", "start": START, "end": START + 24 * HOUR}, sentence)
    assert refused.detail["why"] == "other_length"
    # bounds naming a moment ("since Monday") are not judged by their length
    check_period_mismatch({"kind": "explicit", "start": START, "end": START + 24 * HOUR},
                          "CPU of app01 since Monday, the last 5 hours of it too")


def test_the_same_length_counted_another_way_passes():
    check_period_mismatch({"kind": "rolling", "rolling": "lastWeek"}, "CPU of app01 over the last 7 days")
    check_period_mismatch({"kind": "rolling", "rolling": "lastDay", "count": 7}, "CPU of app01 over the last 7 days")
    check_period_mismatch({"kind": "rolling", "rolling": "lastHour", "count": 24},
                          "CPU of app01 over the last 24 hours")
    # one length is offered once, however many ways the sentence counts it
    assert periods_said("the last 24 hours").windows == [{"kind": "rolling", "rolling": "lastDay"}]


def test_a_second_period_of_a_comparison_is_held_to_the_counted_lengths_too():
    sentence = "compare RAM for last hour vs last 5 hours"
    check_period_mismatch({"kind": "rolling", "rolling": "lastHour"}, sentence)
    check_period_mismatch(FIVE_HOURS, sentence, compare=True)
    refused = _refused({"kind": "rolling", "rolling": "lastDay"}, sentence, compare=True)
    assert "{kind: previous}" in refused.detail["next_step"]


def test_a_sentence_with_both_sorts_is_read_over_either_and_one_that_counts_nothing_keeps_its_laws():
    both = "compare it with this hour vs last five hours?"
    check_period_mismatch({"kind": "calendar", "calendar": "this_hour"}, both)
    check_period_mismatch(FIVE_HOURS, both)
    # a length the sentence doesn't say is still refused, even beside a matching calendar one
    assert _refused({"kind": "rolling", "rolling": "lastDay"}, both).detail["why"] == "other_length"
    # no count in the sentence: anything passes
    check_period_mismatch({"kind": "rolling", "rolling": "lastDay"}, "CPU of app01")
    check_period_mismatch({"kind": "calendar", "calendar": "today"}, "CPU of app01")
    assert _refused({"kind": "rolling", "rolling": "lastDay"}, "CPU of app01 today").detail["offer"] == [
        {"kind": "calendar", "calendar": "today"}]


def test_the_turn_window_holds_the_counted_length_on_every_read():
    turn = TurnWindow("Show the IOPS of NIMBLE-01 over the last 5 hours")
    turn.check(FIVE_HOURS)
    with pytest.raises(Refusal):
        turn.check({"kind": "rolling", "rolling": "lastDay"})


PEAK_PER_DAY_TYPO = "Give me the peak IOPS of NIMBLE-01 per dya this week."
DAILY_PEAK = {"every": "day", "values": "max"}


def test_a_step_word_with_a_slip_of_the_hand_is_the_step():
    assert periods_said(PEAK_PER_DAY_TYPO).steps == ("day",)
    check_period_mismatch({"kind": "calendar", "calendar": "this_week", "step": DAILY_PEAK}, PEAK_PER_DAY_TYPO)
    refused = _refused({"kind": "calendar", "calendar": "this_week"}, PEAK_PER_DAY_TYPO)
    assert refused.detail["why"] == "step_left_out" and refused.detail["offer"][0]["step"] == DAILY_PEAK
    assert periods_said("CPU of app01 dialy this week").steps == ("day",)
    assert periods_said("CPU of app01 yesterady").calendar == ("yesterday",)


def test_another_real_word_is_never_read_as_a_time_word():
    assert not near_word("way", "day") and not near_word("days", "day") and not near_word("hours", "hour")
    assert periods_said("show every way this week").steps == ()
    assert periods_said("CPU per host this week").steps == ()
    # a number is what it says
    assert not near_word("42", "24")
    # two slips in one phrase are no phrase of the list
    assert periods_said("CPU pre dya this week").steps == ()
