"""Periods become windows with real calendar bounds; a period of the wrong sort for the sentence is refused; a
turn's window is decided once, by sentence, else conversation, else first read."""

from __future__ import annotations

from datetime import datetime, timezone
from zoneinfo import ZoneInfo

import pytest

from pyxbotagent.core import schemas
from pyxbotagent.core.errors import Refusal
from pyxbotagent.core.period import TurnWindow, calendar_words_in, check_period_mismatch, periods_said, window_of
from pyxbotagent.core.words import matched_words

PRAGUE = "Europe/Prague"
HOUR = 3_600_000


def _ms(year, month, day, hour=0, minute=0, zone=PRAGUE) -> int:
    return int(datetime(year, month, day, hour, minute, tzinfo=ZoneInfo(zone)).timestamp() * 1000)


def _cal(word: str, **extra) -> dict:
    return {"kind": "calendar", "calendar": word, **extra}


def test_today_runs_from_local_midnight_to_now():
    now = _ms(2026, 9, 24, 10)
    window = window_of(_cal("today"), timezone=PRAGUE, now_ms=now)
    assert window.from_ == _ms(2026, 9, 24)
    assert window.from_ == int(datetime(2026, 9, 23, 22, tzinfo=timezone.utc).timestamp() * 1000)
    assert window.to == now
    assert window.label == "today so far" and window.timezone == PRAGUE
    schemas.validate(window.to_json(), "period#/$defs/Window")


def test_yesterday_is_23_hours_when_the_clocks_go_forward():
    window = window_of(_cal("yesterday"), timezone=PRAGUE, now_ms=_ms(2026, 3, 30, 12))
    assert (window.from_, window.to) == (_ms(2026, 3, 29), _ms(2026, 3, 30))
    assert window.to - window.from_ == 23 * HOUR


def test_yesterday_is_25_hours_when_the_clocks_go_back():
    window = window_of(_cal("yesterday"), timezone=PRAGUE, now_ms=_ms(2026, 10, 26, 12))
    assert (window.from_, window.to) == (_ms(2026, 10, 25), _ms(2026, 10, 26))
    assert window.to - window.from_ == 25 * HOUR


def test_weeks_start_on_monday_and_months_on_the_first():
    now = _ms(2026, 9, 24, 10)  # a Thursday
    this_week = window_of(_cal("this_week"), timezone=PRAGUE, now_ms=now)
    last_week = window_of(_cal("last_week"), timezone=PRAGUE, now_ms=now)
    last_month = window_of(_cal("last_month"), timezone=PRAGUE, now_ms=now)
    assert (this_week.from_, this_week.to) == (_ms(2026, 9, 21), now)
    assert (last_week.from_, last_week.to) == (_ms(2026, 9, 14), _ms(2026, 9, 21))
    assert (last_month.from_, last_month.to) == (_ms(2026, 8, 1), _ms(2026, 9, 1))


def test_yesterday_same_hours_ends_at_the_same_time_of_day():
    window = window_of(_cal("yesterday_same_hours"), timezone=PRAGUE, now_ms=_ms(2026, 9, 24, 10, 30))
    assert (window.from_, window.to) == (_ms(2026, 9, 23), _ms(2026, 9, 23, 10, 30))


def test_a_period_zone_of_its_own_wins_over_the_caller_zone():
    now = _ms(2026, 9, 24, 10)
    window = window_of(_cal("today", timezone="UTC"), timezone=PRAGUE, now_ms=now)
    assert window.from_ == _ms(2026, 9, 24, zone="UTC") and window.timezone == "UTC"


def test_rolling_windows_end_now():
    now = _ms(2026, 9, 24, 10)
    window = window_of({"kind": "rolling", "rolling": "lastDay"}, timezone=PRAGUE, now_ms=now)
    assert (window.from_, window.to) == (now - 24 * HOUR, now)
    assert window.label == "the last 24 hours, ending now"
    latest = window_of({"kind": "latest"}, timezone=PRAGUE, now_ms=now)
    assert latest.kind == "latest" and latest.to == now


def test_explicit_bounds_are_checked():
    start, end = _ms(2026, 9, 1), _ms(2026, 9, 2)
    window = window_of({"kind": "explicit", "start": start, "end": end}, timezone=PRAGUE, now_ms=end)
    assert (window.from_, window.to) == (start, end)
    for bad in ({"kind": "explicit", "start": end, "end": start},
                {"kind": "explicit", "start": start // 1000, "end": end // 1000}):
        with pytest.raises(Refusal) as refused:
            window_of(bad, timezone=PRAGUE, now_ms=end)
        assert refused.value.code == "malformed_request"


def test_a_bad_period_or_zone_is_refused_not_replaced():
    for period, zone in (({"kind": "calendar", "calendar": "fortnight"}, PRAGUE), (_cal("today"), "Mars/Base")):
        with pytest.raises(Refusal) as refused:
            window_of(period, timezone=zone, now_ms=_ms(2026, 9, 24))
        assert refused.value.code == "malformed_request"


def test_a_calendar_word_with_a_rolling_period_is_refused_with_an_offer():
    with pytest.raises(Refusal) as refused:
        check_period_mismatch({"kind": "rolling", "rolling": "lastDay"}, "What was the CPU of app01 today?")
    assert refused.value.code == "period_mismatch"
    assert refused.value.detail["offer"] == [{"kind": "calendar", "calendar": "today"}]


def test_the_period_check_passes_what_it_should():
    check_period_mismatch(_cal("today"), "What was the CPU of app01 today?")
    check_period_mismatch({"kind": "rolling", "rolling": "lastWeek"}, "CPU of app01 in the last week")
    check_period_mismatch({"kind": "rolling", "rolling": "lastDay"}, "CPU of app01 over the last 24 hours")
    check_period_mismatch({"kind": "rolling", "rolling": "lastDay"}, None)
    check_period_mismatch(None, "today")


def test_calendar_words_are_read_by_words_not_by_letters():
    assert calendar_words_in("Which VMs were busy last calendar week and this month?") == ["last_week", "this_month"]
    assert calendar_words_in("today's peak") == ["today"]
    assert calendar_words_in("yesterday at the same time") == ["yesterday", "yesterday_same_hours"]
    assert calendar_words_in("the todayness of things") == []


def test_a_sentence_says_a_narrowing_word_only_as_whole_words():
    candidates = ["app01", "app01-prod", "vmware", "hyperv", "vm"]
    assert matched_words("CPU of app01-prod on VMware?", candidates) == ["app01-prod", "vmware"]
    assert matched_words("CPU of app01 vm", candidates) == ["app01", "vm"]
    assert matched_words("CPU of vmware01", candidates) == []


ROLLING_DAY = {"kind": "rolling", "rolling": "lastDay"}


def test_a_calendar_period_for_a_phrase_that_counts_back_is_refused_with_an_offer():
    for sentence in ("What was the CPU of app01 over the past day?", "CPU of app01 in the last 24 hours",
                     "Top 5 VMs by CPU over the past 24 hours"):
        with pytest.raises(Refusal) as refused:
            check_period_mismatch(_cal("yesterday"), sentence)
        assert refused.value.code == "period_mismatch"
        assert refused.value.detail["offer"] == [ROLLING_DAY]
        assert "counts back from now" in refused.value.message


def test_a_sentence_that_names_both_sorts_or_none_lets_either_pass():
    both = "Compare the past day with yesterday"
    check_period_mismatch(ROLLING_DAY, both)
    check_period_mismatch(_cal("yesterday"), both)
    check_period_mismatch(_cal("today"), "top 5 VMs by CPU")
    check_period_mismatch({"kind": "latest"}, "CPU over the past day")
    # a bare "last day" is left to the model: people say it for yesterday too
    check_period_mismatch(_cal("today"), "What's their CPU last day?")


def test_what_a_sentence_says_about_time():
    assert periods_said("CPU in the last hour").rolling == ("lastHour",)
    assert periods_said("memory over the past week and this month").windows == [
        {"kind": "calendar", "calendar": "this_month"}, {"kind": "rolling", "rolling": "lastWeek"}]
    assert periods_said("CPU of pve001 right now?").latest and periods_said("and now?").latest
    assert not periods_said("Now show me the memory of pve001").latest
    assert periods_said("CPU in the last 3 days").other_time_words
    assert periods_said("distribution of CPU over all VMware VMs").silent


TODAY_P = {"kind": "calendar", "calendar": "today"}
YESTERDAY_P = {"kind": "calendar", "calendar": "yesterday"}
LATEST_P = {"kind": "latest"}


def test_a_silent_turn_keeps_the_first_window_it_read_and_says_it_was_chosen():
    window = TurnWindow("Show CPU distribution across all VMware VMs.")
    window.check(TODAY_P)
    assert window.accepted(TODAY_P) == "no period was read from the question, so today so far was used"
    with pytest.raises(Refusal) as refused:
        window.check(YESTERDAY_P)
    assert refused.value.code == "period_mismatch" and refused.value.detail["why"] == "this_turn"
    assert refused.value.detail["offer"] == [{"kind": "calendar", "calendar": "today", "timezone": None}]
    window.check(TODAY_P)
    # the newest sample is a point in time: it never binds and is never refused for the window
    window.check(LATEST_P)
    assert window.accepted(LATEST_P) == "no period was read from the question, so the newest sample was read"


def test_a_silent_turn_keeps_the_window_the_conversation_reads():
    window = TurnWindow("and pve002?", standing={"kind": "calendar", "calendar": "last_week"})
    with pytest.raises(Refusal) as refused:
        window.check(TODAY_P)
    assert refused.value.detail["why"] == "standing" and "last calendar week" in refused.value.message
    window.check({"kind": "calendar", "calendar": "last_week", "timezone": "Europe/Prague"})
    assert window.accepted({"kind": "calendar", "calendar": "last_week"}) is None


def test_the_newest_sample_does_not_stand_as_a_window_for_the_next_turn():
    window = TurnWindow("and its memory?", standing=LATEST_P)
    window.check(TODAY_P)
    assert window.accepted(LATEST_P) is None
    assert window.accepted(TODAY_P) == "no period was read from the question, so today so far was used"


def test_a_sentence_that_speaks_of_time_decides_and_gets_no_note():
    named = TurnWindow("CPU of app01 yesterday", standing=TODAY_P)
    named.check(YESTERDAY_P)
    assert named.accepted(YESTERDAY_P) is None
    other = TurnWindow("CPU of app01 over the last 3 days", standing=TODAY_P)
    other.check({"kind": "explicit", "start": SAMPLE_START, "end": SAMPLE_START + 3 * 24 * HOUR})
    three_days = {"kind": "rolling", "rolling": "lastDay", "count": 3}
    other.check(three_days)
    assert other.accepted(three_days) is None
    # a sentence that counts days back is not read over a calendar day (see test_counted_periods)
    with pytest.raises(Refusal):
        other.check(YESTERDAY_P)
    with pytest.raises(Refusal):
        TurnWindow("CPU over the past day").check(YESTERDAY_P)


SAMPLE_START = 1_758_000_000_000


# ----------------------------------------------------------------------------- the period in the person's words

@pytest.mark.parametrize("sentence, period, words", [
    ("Byly včera nějaké alerty?", YESTERDAY_P, "včera"),
    ("Kolik disků má teď kazetu?", LATEST_P, "teď"),
    ("Vytížení CPU za poslední hodinu na app01", {"kind": "rolling", "rolling": "lastHour"}, "za poslední hodinu"),
    ("Wie war die CPU gestern?", YESTERDAY_P, "gestern")])
def test_a_period_named_in_the_persons_own_words_gets_no_note(sentence, period, words):
    window = TurnWindow(sentence)
    sent = {**period, "words": words}
    window.check(sent)
    assert window.accepted(sent) is None
    # nothing was chosen for the turn: another period the person names is not refused
    window.check({**TODAY_P, "words": words})


@pytest.mark.parametrize("sentence, period, words", [
    ("Byly nějaké alerty?", YESTERDAY_P, "včera"),
    ("Show CPU distribution across all VMware VMs.", TODAY_P, "today")])
def test_counterexample_words_the_sentence_does_not_say_keep_the_note(sentence, period, words):
    window = TurnWindow(sentence)
    sent = {**period, "words": words}
    window.check(sent)
    assert window.accepted(sent).startswith("no period was read from the question, so ")


def test_counterexample_an_english_silent_sentence_without_words_keeps_its_note():
    window = TurnWindow("Show CPU distribution across all VMware VMs.")
    assert window.accepted(TODAY_P) == "no period was read from the question, so today so far was used"


def test_a_czech_follow_up_period_in_its_own_words_is_not_held_to_the_standing_one():
    window = TurnWindow("a co včera?", standing=TODAY_P)
    window.check({**YESTERDAY_P, "words": "včera"})
    with pytest.raises(Refusal) as refused:
        window.check(YESTERDAY_P)
    assert refused.value.detail["why"] == "standing"


LAST_WEEK_P = _cal("last_week")
HOURLY = {"every": "hour", "values": "avg"}


@pytest.mark.parametrize("sentence, period, words", [
    ("Jaké bylo CPU a paměť app01 včera?", YESTERDAY_P, "včera"),
    ("Wie waren CPU und Speicher von app01 gestern?", YESTERDAY_P, "gestern"),
    ("Kolik disků a kazet má teď knihovna qasar?", LATEST_P, "teď")])
@pytest.mark.parametrize("standing", [None, LAST_WEEK_P], ids=["no_standing", "standing_last_week"])
def test_a_period_named_in_the_persons_words_stays_named_for_the_rest_of_the_turn(sentence, period, words, standing):
    window = TurnWindow(sentence, standing=standing)
    window.check({**period, "words": words})
    assert window.accepted({**period, "words": words}) is None
    # the second read sends the same period without the words: no note, and not held to the standing period
    window.check(period)
    assert window.accepted(period) is None


@pytest.mark.parametrize("sentence, words", [
    ("Jaké bylo CPU a paměť app01 včera?", "včera"),
    ("Wie waren CPU und Speicher von app01 gestern?", "gestern")])
def test_counterexample_a_named_period_does_not_cover_another_period_or_a_new_step(sentence, words):
    free = TurnWindow(sentence)
    free.accepted({**YESTERDAY_P, "words": words})
    with pytest.raises(Refusal) as refused:
        free.check(TODAY_P)
    assert refused.value.detail["why"] == "this_turn"
    held = TurnWindow(sentence, standing=LAST_WEEK_P)
    held.accepted({**YESTERDAY_P, "words": words})
    with pytest.raises(Refusal) as refused:
        held.check(TODAY_P)
    assert refused.value.detail["why"] == "this_turn"
    with pytest.raises(Refusal) as refused:
        held.check({**YESTERDAY_P, "step": HOURLY})
    assert refused.value.detail["why"] == "step_not_asked"


@pytest.mark.parametrize("sentence, words", [
    ("Jaké bylo CPU app01 včera po hodinách?", "včera po hodinách"),
    ("Wie war die CPU von app01 gestern stündlich?", "gestern stündlich")])
def test_a_step_named_with_the_words_stays_named_too(sentence, words):
    stepped = TurnWindow(sentence, standing=LAST_WEEK_P)
    stepped.accepted({**YESTERDAY_P, "step": HOURLY, "words": words})
    stepped.check({**YESTERDAY_P, "step": HOURLY})
    stepped.check(YESTERDAY_P)
    assert stepped.accepted({**YESTERDAY_P, "step": HOURLY}) is None


def test_words_do_not_let_a_period_of_the_wrong_sort_through():
    with pytest.raises(Refusal) as refused:
        TurnWindow("CPU of app01 yesterday").check({"kind": "rolling", "rolling": "lastDay", "words": "yesterday"})
    assert refused.value.code == "period_mismatch"
