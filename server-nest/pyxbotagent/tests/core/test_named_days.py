"""A day or days the person names (a date, a weekday, a month, a range) become bounds in code, and every window a
tool reads is held to the days the sentence names, whatever kind of period carries it."""

from __future__ import annotations

from datetime import date, datetime
from zoneinfo import ZoneInfo

import pytest

from pyxbotagent.compose.sentences import window_phrase
from pyxbotagent.core import schemas
from pyxbotagent.core.errors import Refusal
from pyxbotagent.core.model import Grain
from pyxbotagent.core.period import (TurnWindow, check_period_mismatch, compared_windows, day_offers,
                                     named_day_spans, period_label, periods_said, previous_window, same_period,
                                     window_of)
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef
from pyxbotagent.testing import tool_ctx
from pyxbotagent.tools import measure, state  # noqa: F401 - registers the tools
from pyxbotagent.tools.registry import REGISTRY

PRAGUE = "Europe/Prague"
HOUR = 3_600_000


def _ms(year, month, day, hour=0, minute=0) -> int:
    return int(datetime(year, month, day, hour, minute, tzinfo=ZoneInfo(PRAGUE)).timestamp() * 1000)


NOW = _ms(2026, 9, 29, 10)  # Tuesday
TODAY = date(2026, 9, 29)


def _date(day: str, through: str | None = None, **extra) -> dict:
    return {"kind": "date", "date": day, **({"through": through} if through else {}), **extra}


def _cal(word: str) -> dict:
    return {"kind": "calendar", "calendar": word}


def _explicit(start: int, end: int) -> dict:
    return {"kind": "explicit", "start": start, "end": end}


def _check(period, sentence, **kwargs) -> None:
    check_period_mismatch(period, sentence, timezone=PRAGUE, now_ms=NOW, **kwargs)


def _refused(period, sentence, **kwargs) -> Refusal:
    with pytest.raises(Refusal) as refused:
        _check(period, sentence, **kwargs)
    return refused.value


# --- the period itself: bounds from code ---

def test_a_named_day_runs_from_its_local_midnight_to_the_next():
    window = window_of(_date("2026-09-20"), timezone=PRAGUE, now_ms=NOW)
    assert window.kind == "calendar" and window.label == "on Sun 20 Sep"
    assert (window.from_, window.to) == (_ms(2026, 9, 20), _ms(2026, 9, 21))
    schemas.validate(window.to_json(), "period#/$defs/Window")
    assert window_phrase(window.to_json()).startswith("on Sun 20 Sep (")
    assert period_label(_date("2026-09-20")) == "Sun 20 Sep 2026"


def test_a_range_runs_to_the_midnight_after_its_last_day_and_a_range_through_today_ends_now():
    window = window_of(_date("2026-09-21", "2026-09-23"), timezone=PRAGUE, now_ms=NOW)
    assert (window.from_, window.to) == (_ms(2026, 9, 21), _ms(2026, 9, 24))
    assert window.label == "from Mon 21 Sep to Wed 23 Sep"
    running = window_of(_date("2026-09-28", "2026-09-29"), timezone=PRAGUE, now_ms=NOW)
    assert (running.from_, running.to) == (_ms(2026, 9, 28), NOW) and running.label == "from Mon 28 Sep to now"
    today = window_of(_date("2026-09-29"), timezone=PRAGUE, now_ms=NOW)
    assert (today.from_, today.to) == (_ms(2026, 9, 29), NOW) and today.label == "on Tue 29 Sep so far"
    # another year is said with its year
    assert window_of(_date("2025-12-30"), timezone=PRAGUE, now_ms=NOW).label == "on Tue 30 Dec 2025"
    assert period_label(_date("2026-09-21", "2026-09-23")) == "Mon 21 Sep to Wed 23 Sep 2026"


def test_a_day_of_its_own_zone_is_read_in_that_zone():
    window = window_of(_date("2026-09-20", timezone="America/New_York"), timezone=PRAGUE, now_ms=NOW)
    new_york = ZoneInfo("America/New_York")
    assert window.from_ == int(datetime(2026, 9, 20, tzinfo=new_york).timestamp() * 1000)
    assert window.timezone == "America/New_York"


@pytest.mark.parametrize("period", [
    _date("2026-09-30"),                        # not come yet
    _date("2026-09-20", "2026-09-19"),          # through before date
    _date("2026-9-20"), _date("2026-02-30"), _date("2026-W39-7"), _date("20.9.2026"),
    {"kind": "date", "date": "2026-09-20", "start": 1}, {"kind": "date"},
])
def test_a_day_that_is_not_one_or_has_not_come_is_refused(period):
    with pytest.raises(Refusal) as refused:
        window_of(period, timezone=PRAGUE, now_ms=NOW)
    assert refused.value.code == "malformed_request"


def test_a_day_across_a_clock_change_is_23_or_25_hours_long():
    later = _ms(2026, 11, 2, 10)
    spring = window_of(_date("2026-03-29"), timezone=PRAGUE, now_ms=later)
    autumn = window_of(_date("2026-10-25"), timezone=PRAGUE, now_ms=later)
    assert spring.to - spring.from_ == 23 * HOUR and autumn.to - autumn.from_ == 25 * HOUR


def test_a_named_day_with_a_step_is_cut_into_local_hours():
    window = window_of(_date("2026-09-20", step={"every": "hour", "values": "max"}), timezone=PRAGUE, now_ms=NOW,
                       steps=True)
    assert window.bucket_minutes == 60 and window.label.startswith("on Sun 20 Sep, by hour")


# --- the days a sentence names ---

def offers_of(sentence: str, today: date = TODAY) -> list[dict]:
    return day_offers(periods_said(sentence), today)


def test_the_days_a_sentence_names_are_placed_in_the_calendar_of_today():
    assert offers_of("How many mounts did sanadrease do on September 20?") == [_date("2026-09-20")]
    assert offers_of("disk reads of NIMBLE-01 on the 20th of September") == [_date("2026-09-20")]
    assert offers_of("CPU on 2026-09-20") == [_date("2026-09-20")]
    assert offers_of("peak CPU of FgT1 between September 21 and September 23") == [_date("2026-09-21", "2026-09-23")]
    assert offers_of("latency between 21 and 23 September") == [_date("2026-09-21", "2026-09-23")]
    assert offers_of("IOPS from Monday to Wednesday") == [_date("2026-09-21", "2026-09-23")]
    assert offers_of("average CPU of FgT1 on Monday") == [_date("2026-09-28")]
    assert offers_of("memory of db01 last Monday") == [_date("2026-09-28"), _date("2026-09-21")]
    assert offers_of("CPU since Monday") == [_date("2026-09-28", "2026-09-29")]
    assert offers_of("alerts in August") == [_date("2026-08-01", "2026-08-31")]
    assert offers_of("alerts in September") == [_date("2026-09-01", "2026-09-29")]
    assert offers_of("logs of web01 the day before yesterday") == [_date("2026-09-27")]
    assert offers_of("errors 3 days ago") == [_date("2026-09-26")]
    # a date without a year is the latest one not after today
    assert offers_of("CPU on December 30", today=date(2027, 1, 5)) == [_date("2026-12-30")]


def test_only_a_day_is_read_as_a_day():
    assert offers_of("top 5 VMs on Sep 20") == [_date("2026-09-20")]
    assert offers_of("May I see the CPU of app01?") == [] and periods_said("May I see the CPU of app01?").silent
    assert offers_of("CPU on May 5") == [_date("2026-05-05")]
    # a hyphenated name with a part that is no date names an object
    assert offers_of("CPU of aug-20-srv") == [] and offers_of("monday-backup job") == []
    # 'next Monday' has not come; a clock time after a range word is no day
    assert offers_of("CPU next Monday") == []
    assert offers_of("CPU on Sep 20 until 5 pm") == [_date("2026-09-20")]
    said = periods_said("and on 2026-09-20?")
    assert not said.silent and said.days


def test_named_days_are_spans_the_check_reads():
    assert named_day_spans(periods_said("CPU since Monday"), TODAY) == [(date(2026, 9, 28), TODAY)]
    assert periods_said("CPU since Monday").open_end and periods_said("alerts so far").open_end
    assert not periods_said("alerts on Monday").open_end


# --- every window is held to the named days ---

MOUNTS = "How many mounts did sanadrease do on September 20?"


def test_a_window_on_another_day_than_the_one_named_is_refused_with_the_day_offered():
    refused = _refused(_explicit(1790162400000, 1790248799999), MOUNTS)  # Sep 23 13:20 - Sep 24 13:19
    assert refused.code == "period_mismatch" and refused.detail["why"] == "other_day"
    assert refused.detail["offer"] == [_date("2026-09-20")]
    assert refused.detail["said"] == ["Sun 20 Sep"]
    assert "bounds by code" in refused.detail["next_step"]
    _check(_explicit(_ms(2026, 9, 20, 10), _ms(2026, 9, 20, 12)), MOUNTS)
    _check(_date("2026-09-20"), MOUNTS)
    assert _refused(_date("2026-09-23"), MOUNTS).detail["why"] == "other_day"
    # another object and another way of saying the day
    sentence = "alerts of pve001 on the 20th of September"
    _check(_date("2026-09-20"), sentence)
    assert _refused(_cal("this_week"), sentence).detail["offer"] == [_date("2026-09-20")]


def test_a_range_of_named_days_is_held_to_its_first_and_last_day():
    sentence = "peak CPU of FgT1 between September 21 and September 23"
    refused = _refused(_explicit(_ms(2026, 9, 24, 8), _ms(2026, 9, 26, 8)), sentence)
    assert refused.detail["offer"] == [_date("2026-09-21", "2026-09-23")]
    _check(_date("2026-09-21", "2026-09-23"), sentence)
    _check(_explicit(_ms(2026, 9, 21), _ms(2026, 9, 24)), sentence)
    assert _refused(_date("2026-09-21", "2026-09-24"), "IOPS of NIMBLE-01 from Monday to Wednesday").detail[
        "offer"] == [_date("2026-09-21", "2026-09-23")]


def test_a_weekday_is_its_latest_day_and_after_last_the_one_before_too():
    sentence = "average CPU of FgT1 on Monday"
    refused = _refused(_cal("last_week"), sentence)
    assert refused.detail["offer"] == [_date("2026-09-28")]
    _check(_cal("yesterday"), sentence)
    assert _refused(_date("2026-09-21"), sentence).detail["why"] == "other_day"
    _check(_date("2026-09-21"), "average CPU of FgT1 last Monday")
    _check(_date("2026-09-28"), "average CPU of FgT1 last Monday")
    # another weekday, another calendar word
    assert _refused(_cal("this_week"), "memory of db01 on Friday").detail["offer"] == [_date("2026-09-25")]


def test_since_a_day_runs_through_today():
    sentence = "CPU of app01 since Monday"
    _check(_cal("this_week"), sentence)
    _check(_date("2026-09-28", "2026-09-29"), sentence)
    _check(_explicit(_ms(2026, 9, 28), NOW - 60_000), sentence)
    refused = _refused({"kind": "rolling", "rolling": "lastWeek"}, sentence)
    assert refused.detail["why"] == "other_day" and refused.detail["offer"] == [_date("2026-09-28", "2026-09-29")]
    _check(_explicit(_ms(2026, 9, 20), NOW), "logins since September 20")
    assert _refused(_explicit(_ms(2026, 9, 21), NOW), "logins since September 20").detail["why"] == "other_day"


def test_a_month_named_is_its_days():
    _check(_cal("last_month"), "alerts in August")
    assert _refused(_cal("this_month"), "alerts in August").detail["offer"] == [_date("2026-08-01", "2026-08-31")]
    _check(_cal("this_month"), "alerts in September")


def test_calendar_words_are_named_days_for_explicit_and_date_periods():
    sentence = "CPU of app01 yesterday between 10 and 12"
    refused = _refused(_explicit(_ms(2026, 9, 27, 10), _ms(2026, 9, 27, 12)), sentence)
    assert refused.detail["offer"] == [_cal("yesterday")]
    _check(_explicit(_ms(2026, 9, 28, 10), _ms(2026, 9, 28, 12)), sentence)
    _check(_date("2026-09-28"), "CPU of app01 yesterday")
    assert _refused(_date("2026-09-27"), "CPU of app01 yesterday").detail["why"] == "other_day"
    # the day before yesterday is not yesterday
    assert _refused(_cal("yesterday"), "logs of web01 the day before yesterday").detail["offer"] == [
        _date("2026-09-27")]


def test_named_days_for_a_sentence_that_names_no_day_are_refused():
    refused = _refused(_date("2026-09-28"), "CPU over the last 24 hours")
    assert refused.detail["why"] == "other_sort" and refused.detail["offer"] == [
        {"kind": "rolling", "rolling": "lastDay"}]
    # a sentence without any period keeps the model's reading, as for any other period
    _check(_date("2026-09-28"), "CPU trend of app01")


def test_what_names_no_day_is_checked_as_before():
    _check(_cal("today"), "CPU of app01 today")
    _check({"kind": "rolling", "rolling": "lastDay"}, "CPU of app01 over the last 24 hours")
    _check(_explicit(NOW - 5 * HOUR, NOW), "CPU of app01 over the last 5 hours")
    # a counted length beside a named day holds on its own
    _check(_explicit(NOW - 5 * HOUR, NOW), "CPU of app01 since Monday, the last 5 hours of it too")
    # without the zone and the time, days are not checked (the turn's own check)
    check_period_mismatch(_explicit(1790162400000, 1790248799999), MOUNTS)


def test_a_second_period_of_a_comparison_is_held_to_the_named_days_too():
    sentence = "CPU of app01 on Sep 20 against Sep 21"
    _check(_date("2026-09-20"), sentence)
    _check(_date("2026-09-21"), sentence, compare=True)
    refused = _refused(_date("2026-09-22"), sentence, compare=True)
    assert "compare_period" in refused.detail["next_step"]


# --- the turn, the period before, a comparison ---

def test_a_silent_follow_up_keeps_a_standing_named_day():
    standing = _date("2026-09-20")
    turn = TurnWindow("and pve002?", standing=standing)
    turn.check(_date("2026-09-20", timezone=PRAGUE))
    with pytest.raises(Refusal) as refused:
        turn.check(_date("2026-09-21"))
    assert refused.value.detail["why"] == "standing" and "Sun 20 Sep 2026" in refused.value.message
    assert same_period(_date("2026-09-21", "2026-09-21"), _date("2026-09-21"))
    assert not same_period(_date("2026-09-21", "2026-09-22"), _date("2026-09-21"))


def test_the_period_before_named_days_is_as_many_days_right_before_them():
    base = window_of(_date("2026-09-20"), timezone=PRAGUE, now_ms=NOW)
    before = previous_window(_date("2026-09-20"), base)
    assert (before.from_, before.to) == (_ms(2026, 9, 19), _ms(2026, 9, 20))
    assert before.label == "the day before Sun 20 Sep"
    compared = compared_windows(_date("2026-09-20"), {"kind": "previous"}, timezone=PRAGUE, now_ms=NOW)
    assert compared.first.from_ >= compared.second.to
    three = window_of(_date("2026-09-21", "2026-09-23"), timezone=PRAGUE, now_ms=NOW)
    earlier = previous_window(_date("2026-09-21", "2026-09-23"), three)
    assert (earlier.from_, earlier.to) == (_ms(2026, 9, 18), _ms(2026, 9, 21))
    # days still running are held to the same time of day
    running = window_of(_date("2026-09-28", "2026-09-29"), timezone=PRAGUE, now_ms=NOW)
    cut = previous_window(_date("2026-09-28", "2026-09-29"), running)
    assert (cut.from_, cut.to) == (_ms(2026, 9, 26), _ms(2026, 9, 27, 10))


def test_two_named_days_that_overlap_are_refused_with_offers():
    with pytest.raises(Refusal) as refused:
        compared_windows(_date("2026-09-20", "2026-09-22"), _date("2026-09-21"), timezone=PRAGUE, now_ms=NOW)
    assert refused.value.detail["why"] == "overlap" and refused.value.detail["offer"]


# --- the tools ---

def test_the_read_metrics_signature_takes_named_days():
    ref = schemas.tool_input_ref("read_metrics")
    good = {"subject": {"object_ref": "o_1"}, "measure_ref": "m_1", "period": _date("2026-09-20")}
    assert schemas.errors(good, ref) == []
    assert schemas.errors({**good, "period": _date("2026-09-20", "2026-09-22")}, ref) == []
    assert schemas.errors({**good, "period": {"kind": "date"}}, ref)
    assert schemas.errors({**good, "period": {"kind": "date", "date": "2026-09-20", "start": 1}}, ref)
    assert schemas.errors({**good, "period": {"kind": "date", "date": "2026-9-20"}}, ref)


def _cpu(store, ctx) -> str:
    ref = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                     grain=Grain(platform="proxmox", kind="vm"),
                     key="cpu_percent", unit="%", label="CPU", direction="higher_is_worse", source="ng-metadata",
                     origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, ref)
    return ref.ref


@pytest.mark.parametrize("tool, args", [
    ("read_metrics", {"subject": {"scope": {"kind": "vm", "platform": "proxmox"}}}),
    ("alert_events", {"subject": {"scope": {"kind": "vm", "platform": "vmware"}}}),
    ("logs", {"subject": {"scope": {"kind": "lpar", "platform": "power"}}}),
])
def test_every_tool_that_reads_a_window_refuses_one_off_the_named_day_before_ng_is_asked(
        tool, args, ctx, store, fake_ng, catalog, clock):
    if tool == "read_metrics":
        args = {**args, "measure_ref": _cpu(store, ctx)}
    # the sample clock is Thursday 24 September 2026, 10:00 in Prague
    tctx = tool_ctx(call=ctx, sentence="What happened on Monday?", catalog=catalog, clock=clock)
    outcome = REGISTRY.call(tool, tctx, store, fake_ng, {**args, "period": _cal("last_week")})
    assert outcome.refusal_code == "period_mismatch", outcome.to_json()
    assert outcome.refusal.detail["offer"] == [_date("2026-09-21")] and fake_ng.requests == []
