"""F3: every period phrase is read as XorMon reads it (last week/month count back, calendar only when said, 'last
day' is XorMon's Last Day: yesterday); a phrase read by a set rule ('last night', 'a few days', 'last weekend') is
stated with the window it was read as, one said loosely ('the other day') with the window used, and none is ever
said as 'no period was read from the question'."""

from __future__ import annotations

from datetime import date
from itertools import product

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core.errors import Refusal
from pyxbotagent.core.period import ROLLING_MS, TurnWindow, check_period_mismatch, named_day_spans, periods_said

TODAY = date(2026, 10, 8)  # a Thursday
NOW_MS = 1_791_446_400_000  # 2026-10-08 10:00 in Prague
PRAGUE = "Europe/Prague"
MIN, HOUR, DAY = 1, 60, 1440
WEEK, MONTH = 7 * DAY, 30 * DAY
UNITS = {"minute": MIN, "hour": HOUR, "day": DAY, "week": WEEK, "month": MONTH}
NO_PERIOD = "no period was read from the question"
LAST_24_HOURS = {"kind": "rolling", "rolling": "lastDay"}
YESTERDAY = {"kind": "calendar", "calendar": "yesterday"}
LATEST = ("latest",)
LOOSE = ("loose",)
PREFIXES = ("", "over ", "in ", "during ", "for ", "within ")
CARRIERS = ("Show the CPU of app01 {}", "top 5 volumes by write latency {}", "{}, what was the IOPS of pool-a?")


def rolling(minutes: int) -> tuple:
    return ("rolling", minutes)


def calendar(word: str) -> tuple:
    return ("calendar", word)


def days(first: str, last: str | None = None) -> tuple:
    return ("days", f"2026-{first}", f"2026-{last or first}")


def part(name: str) -> tuple:
    return ("part", name)


def reading(sentence: str) -> frozenset:
    """What the reader takes from a sentence: windows by kind and length, named days, the newest value, a loose
    phrase."""
    said = periods_said(sentence)
    out = set()
    for window in said.windows:
        if window["kind"] == "calendar":
            out.add(calendar(window["calendar"]))
        else:
            out.add(rolling(ROLLING_MS[window["rolling"]] * window.get("count", 1) // 60_000))
    out |= {("days", first.isoformat(), last.isoformat()) for first, last in named_day_spans(said, TODAY)}
    out |= {part(one) for one in said.parts}
    if said.latest:
        out.add(LATEST)
    if said.loose:
        out.add(LOOSE)
    return frozenset(out)


# ----------------------------------------------------------------------------- the table

#: (phrase, expected reading)
ROWS: list[tuple[str, frozenset]] = []


def row(phrase: str, *expected: tuple) -> None:
    ROWS.append((phrase, frozenset(expected)))


COUNTS = {"minute": (15, "five"), "hour": (6, "twelve"), "day": (3, "ten"), "week": (2, "three"), "month": (6, "two")}
NUMBERS = {"five": 5, "twelve": 12, "ten": 10, "three": 3, "two": 2}
for at, (lead, unit, spelled) in enumerate(product(("last", "past", "previous"), UNITS, (0, 1))):
    count = COUNTS[unit][spelled]
    times = NUMBERS[count] if isinstance(count, str) else count
    row(f"{PREFIXES[at % 6]}{'the ' if at % 2 else ''}{lead} {count} {unit}s", rolling(times * UNITS[unit]))
for lead, (counted, length) in product(("last", "past", "previous"), (("24 hours", DAY), ("7 days", WEEK),
                                                                     ("30 days", MONTH), ("60 minutes", HOUR))):
    row(f"in the {lead} {counted}", rolling(length))
for phrase, length in (("the last 48 hours", 48 * HOUR), ("over the last 90 days", 90 * DAY),
                       ("past 14 days", 14 * DAY), ("the last 1 hour", HOUR), ("last 1 day", DAY),
                       ("the last sixty minutes", HOUR), ("the last ninety days", 90 * DAY),
                       ("past fourteen days", 14 * DAY), ("the last forty-eight hours", 48 * HOUR),
                       ("over the last twenty-four hours", DAY), ("the past one hour", HOUR),
                       ("the last 12h", 12 * HOUR), ("past 7d", WEEK), ("the last 2w", 2 * WEEK),
                       ("the last 24h", DAY), ("the last 30 mins", 30 * MIN), ("the past 2 hrs", 2 * HOUR),
                       ("the last 5 minutes", 5 * MIN), ("over the past 36 hours", 36 * HOUR),
                       ("the previous 2 weeks", 2 * WEEK), ("the last 3 months", 3 * MONTH)):
    row(phrase, rolling(length))

def _one_unit(lead: str, unit: str) -> tuple:
    if unit == "minute":
        # one minute may hold no 5-minute sample: the window read is stated, never forced
        return LOOSE
    if unit == "hour" and lead == "previous":
        return calendar("previous_hour")
    if unit == "day" and lead != "past":
        # XorMon's Last Day is yesterday; 'past day' and 'last 24 hours' count back
        return calendar("yesterday")
    return rolling(UNITS[unit])


for lead, unit, the in product(("last", "past", "previous"), UNITS, ("", "the ")):
    row(f"{the}{lead} {unit}", _one_unit(lead, unit))
for prefix, lead, unit in product(("over the ", "during the "), ("last", "past", "previous"), UNITS):
    row(f"{prefix}{lead} {unit}", _one_unit(lead, unit))
row("over last day", calendar("yesterday"))
row("within last day", calendar("yesterday"))
row("this past week", rolling(WEEK))
row("this past month", rolling(MONTH))

for phrase, word in (("yesterday", "yesterday"), ("today", "today"), ("this week", "this_week"),
                     ("this week so far", "this_week"), ("so far this week", "this_week"),
                     ("this month", "this_month"), ("this month so far", "this_month"),
                     ("last calendar week", "last_week"), ("in the previous calendar week", "last_week"),
                     ("last calendar month", "last_month"), ("previous calendar month", "last_month"),
                     ("this hour", "this_hour"), ("last week (calendar week)", "last_week"),
                     ("calendar last month", "last_month"), ("earlier today", "today"), ("so far today", "today"),
                     ("yesterday's", "yesterday")):
    row(phrase, calendar(word))

for phrase, *spans in (("the day before yesterday", days("10-06")), ("on October 5", days("10-05")),
                       ("on 5 October", days("10-05")), ("on October 5th", days("10-05")),
                       ("on 2026-10-05", days("10-05")), ("since Monday", days("10-05", "10-08")),
                       ("since 2026-10-01", days("10-01", "10-08")), ("since October 1", days("10-01", "10-08")),
                       ("since the 1st of October", days("10-01", "10-08")),
                       ("between October 1 and October 3", days("10-01", "10-03")),
                       ("from 2026-10-01 to 2026-10-03", days("10-01", "10-03")),
                       ("from September 28 through October 2", days("09-28", "10-02")),
                       ("last Monday", days("10-05"), days("09-28")), ("on Monday", days("10-05")),
                       ("in September", days("09-01", "09-30")), ("in August 2026", days("08-01", "08-31")),
                       ("3 days ago", days("10-05")), ("two days ago", days("10-06")), ("a day ago", days("10-07")),
                       ("on the last day of September", days("09-30"))):
    row(phrase, *spans)

for phrase in ("right now", "currently", "at the moment", "as of now", "at present", "the latest", "the most recent"):
    row(phrase, LATEST)
for phrase, length in (("the most recent hour", HOUR), ("the most recent week", WEEK),
                       ("the most recent month", MONTH)):
    row(phrase, rolling(length))

# the readings the product owner set: parts of a day by their hours, weekends, calendar years and quarters, counts
for phrase, reading_of in (
        ("last night", part("night")), ("overnight", part("night")), ("during the night", part("night")),
        ("at night", part("night")), ("tonight", part("tonight")), ("this morning", part("morning")),
        ("since this morning", part("morning")), ("this afternoon", part("afternoon")),
        ("this evening", part("evening")),
        ("over the weekend", days("10-03", "10-04")), ("last weekend", days("10-03", "10-04")),
        ("this weekend", days("10-03", "10-04")), ("the previous weekend", days("10-03", "10-04")),
        ("this year", days("01-01", "10-08")), ("last year", ("days", "2025-01-01", "2025-12-31")),
        ("in 2025", ("days", "2025-01-01", "2025-12-31")), ("since 2025", ("days", "2025-01-01", "2026-10-08")),
        ("last quarter", days("07-01", "09-30")), ("this quarter", days("10-01", "10-08")),
        ("recently", rolling(DAY)), ("lately", rolling(DAY)), ("in recent days", rolling(DAY)),
        ("in the last few days", rolling(3 * DAY)), ("over the past couple of hours", rolling(2 * HOUR)),
        ("for the last several weeks", rolling(3 * WEEK)), ("past few months", rolling(3 * MONTH)),
        ("2 hours ago", rolling(2 * HOUR)), ("an hour ago", rolling(HOUR)), ("a week ago", rolling(WEEK)),
        ("15 minutes ago", rolling(15 * MIN)), ("the last 30m", rolling(30 * MIN)),
        ("the last 3mo", rolling(3 * MONTH))):
    row(phrase, reading_of)
# said loosely, the window used stated: a plural with no count, 'the other day', a clock time (the model's to place)
for phrase in ("the other day", "in the last day or two", "in the last months", "over the past weeks", "the last days",
               "last hours",
               "since 10:00", "since 8 am", "until noon", "at 3 pm", "at 14:30", "between 2 and 4 pm",
               "from 8 to 10 am", "from 10:00 to 12:00", "after midnight", "before noon", "in the morning"):
    row(phrase, LOOSE)

NOT_A_PERIOD = ("Show the CPU of app01", "Show the hourly CPU of app01", "What is the CPU trend of app01?",
                "List the daily backups of db01", "Which volumes have a write latency above 5 ms?",
                "Which VMs have between 2 and 4 cores?", "Show the CPU at 5 servers",
                # words that look like a time and are none (review of round 1)
                "Show the capacity of this 3par", "List these 3par arrays", "Which pools are past 100k IOPS?",
                "Which volumes have a latency around 1.25 ms?",
                "Which volumes have a latency between 1.25 and 2.50 ms?",
                "Since vsp-a is unreachable, which pools are left?", "What are the IOPS for 2048 LUNs?",
                "Show the top 10 of 2000 volumes", "Show the other 10gb ports", "Which VMs run the night shift?",
                "Open the morning report", "What are the IOPS in 2048 LUNs?",
                # a day asked for and a year describing an object (review of the date round)
                "When was the last day we had an alert?", "What is the used capacity of pool-a, bought in 2025?")


def _sentence(at: int, phrase: str) -> str:
    # a bare 'now' is the newest value only as the last word
    carrier = CARRIERS[0] if phrase.endswith("now") else CARRIERS[at % len(CARRIERS)]
    return carrier.format(phrase)


CASES = [pytest.param(_sentence(at, phrase), expected, id=phrase) for at, (phrase, expected) in enumerate(ROWS)]


def test_the_table_holds_about_two_hundred_phrases_each_once():
    phrases = [phrase for phrase, _expected in ROWS]
    assert len(phrases) == len(set(phrases)) and len(phrases) >= 200


@pytest.mark.parametrize("sentence, expected", CASES)
def test_each_period_phrase_is_read_as_xormon_reads_it(sentence, expected):
    assert reading(sentence) == expected


@pytest.mark.parametrize("sentence, expected", CASES)
def test_a_sentence_with_a_period_phrase_never_says_it_named_no_period(sentence, expected):
    turn = TurnWindow(sentence)
    try:
        turn.check(LAST_24_HOURS, timezone=PRAGUE, now_ms=NOW_MS)
    except Refusal:
        pass  # a firm reading puts the window right; nothing is noted for a refused read
    note = turn.accepted(LAST_24_HOURS)
    if expected == {LOOSE}:
        assert note and "' read as the last 24 hours, ending now" in note and NO_PERIOD not in note
    else:
        # a firm reading notes nothing, or says what a phrase read by a set rule was read as
        assert note is None or ("' read as " in note and NO_PERIOD not in note)


@pytest.mark.parametrize("sentence", NOT_A_PERIOD)
def test_counterexample_a_sentence_without_a_period_phrase_still_says_none_was_named(sentence):
    assert reading(sentence) == frozenset()
    assert TurnWindow(sentence).accepted(LAST_24_HOURS) == \
        "no period was read from the question, so the last 24 hours, ending now was used"


# ----------------------------------------------------------------------------- the training scenario

SCENARIO = "Show top 5 storage volumes by write latency over last day"
LAST_DAY_SAID = ("'last day' read as yesterday (Wed 7 Oct, midnight to midnight), as XorMon's Last Day; ask for 'the "
                 "last 24 hours' for the rolling window")


def test_last_day_is_xormons_last_day_yesterday_and_the_answer_says_so():
    turn = TurnWindow(SCENARIO)
    turn.check(YESTERDAY, timezone=PRAGUE, now_ms=NOW_MS)
    assert turn.accepted(YESTERDAY) == LAST_DAY_SAID


def test_the_rolling_24_hours_sent_for_last_day_is_put_right_to_yesterday():
    with pytest.raises(Refusal) as refused:
        TurnWindow(SCENARIO).check(LAST_24_HOURS, timezone=PRAGUE, now_ms=NOW_MS)
    assert refused.value.code == "period_mismatch" and refused.value.detail["offer"] == [YESTERDAY]
    assert "last day (yesterday, midnight to midnight: XorMon's Last Day)" in refused.value.message


def test_a_follow_up_saying_last_day_reads_yesterday_over_the_window_the_conversation_reads():
    standing = {"kind": "calendar", "calendar": "last_week"}
    turn = TurnWindow("And over last day?", standing=standing)
    turn.check(YESTERDAY, timezone=PRAGUE, now_ms=NOW_MS)
    assert turn.accepted(YESTERDAY).startswith("'last day' read as yesterday (Wed 7 Oct, midnight to midnight)")
    assert turn.binds(YESTERDAY)


@pytest.mark.parametrize("phrase", ["the past day", "the last 24 hours", "the past 24 hours", "the last 24h"])
def test_counterexample_the_past_day_and_the_last_24_hours_still_count_back(phrase):
    turn = TurnWindow(f"Show the CPU of app01 over {phrase}")
    turn.check(LAST_24_HOURS, timezone=PRAGUE, now_ms=NOW_MS)
    with pytest.raises(Refusal):
        turn.check(YESTERDAY, timezone=PRAGUE, now_ms=NOW_MS)


def test_counterexample_a_follow_up_with_no_period_phrase_still_keeps_the_window_the_conversation_reads():
    standing = {"kind": "calendar", "calendar": "last_week"}
    turn = TurnWindow("And for app02?", standing=standing)
    with pytest.raises(Refusal) as refused:
        turn.check(LAST_24_HOURS, timezone="Europe/Prague", now_ms=NOW_MS)
    assert refused.value.detail["why"] == "standing"


def test_the_whole_turn_says_the_reading_of_last_day_never_that_no_period_was_named(turn, store, ctx, kit):
    from tests.agent.test_loop_rules import compose, read_cpu, value_draft

    measure = kit.seed_cpu(store, ctx)
    message, _model = turn("What was the CPU of app01 over last day?", [
        tool_calls(("search_objects", {"query": "app01"})),
        read_cpu("o_1", measure, YESTERDAY),
        compose(value_draft("o_1", "r_1", measure)),
    ])
    badges = [badge["text"] for block in message["blocks"] for badge in block["badges"]]
    assert message["claims"][0]["verification"]["passed"]
    # the stand-in turn runs on Thu 24 Sep in Prague
    assert ("'last day' read as yesterday (Wed 23 Sep, midnight to midnight), as XorMon's Last Day; ask for 'the last "
            "24 hours' for the rolling window") in badges
    assert not [text for text in badges if NO_PERIOD in text]



# ----------------------------------------------------------------------------- readings set by the product owner

def at(*parts: int) -> int:
    """Epoch ms of a Prague local time in 2026."""
    from datetime import datetime
    from zoneinfo import ZoneInfo

    return int(datetime(2026, *parts, tzinfo=ZoneInfo(PRAGUE)).timestamp() * 1000)


def explicit(start: int, end: int) -> dict:
    return {"kind": "explicit", "start": start, "end": end}


def dated(first: str, last: str) -> dict:
    return {"kind": "date", "date": first, "through": last}


def counted(word: str, count: int) -> dict:
    return {"kind": "rolling", "rolling": word, "count": count}


@pytest.mark.parametrize("phrase, period, said", [
    ("last night", explicit(at(10, 7, 18), at(10, 8, 6)), "'last night' read as Wed 7 Oct 18:00 – Thu 8 Oct 06:00"),
    ("tonight", explicit(at(10, 7, 18), at(10, 8, 6)),
     "'tonight' read as Wed 7 Oct 18:00 – Thu 8 Oct 06:00, the last whole night; tonight has no data yet"),
    ("this morning", explicit(at(10, 8, 6), NOW_MS), "'this morning' read as Thu 8 Oct 06:00 – now"),
    ("this evening", explicit(at(10, 7, 18), at(10, 8)),
     "'this evening' read as Wed 7 Oct 18:00 – Thu 8 Oct 00:00, the last whole evening; this evening has no data "
     "yet"),
    ("last weekend", dated("2026-10-03", "2026-10-04"), "'last weekend' read as Sat 3 Oct 00:00 – Mon 5 Oct 00:00"),
    ("this weekend", dated("2026-10-03", "2026-10-04"),
     "'this weekend' read as Sat 3 Oct 00:00 – Mon 5 Oct 00:00, the last complete weekend; the coming one has no "
     "data yet"),
    ("this year", dated("2026-01-01", "2026-10-08"), "'this year' read as Thu 1 Jan 00:00 – now"),
    ("last year", dated("2025-01-01", "2025-12-31"),
     "'last year' read as Wed 1 Jan 2025 00:00 – Thu 1 Jan 2026 00:00"),
    ("in 2025", dated("2025-01-01", "2025-12-31"), "'in 2025' read as Wed 1 Jan 2025 00:00 – Thu 1 Jan 2026 00:00"),
    ("last quarter", dated("2026-07-01", "2026-09-30"), "'last quarter' read as Wed 1 Jul 00:00 – Thu 1 Oct 00:00"),
    ("in the last few days", counted("lastDay", 3),
     "'the last few days' read as the last 3 days, ending now (a few = 3)"),
    ("over the past couple of hours", counted("lastHour", 2),
     "'the past couple of hours' read as the last 2 hours, ending now (a couple = 2)"),
    ("for the last several weeks", counted("lastWeek", 3),
     "'the last several weeks' read as the last 3 weeks (21 days), ending now (several = 3)"),
    ("recently", LAST_24_HOURS, "'recently' read as the last 24 hours, ending now"),
    ("2 hours ago", counted("lastHour", 2), "'2 hours ago' read as the last 2 hours, ending now"),
    ("over the last 30m", counted("lastMinute", 30), "'the last 30m' read as the last 30 minutes, ending now (m is "
                                                      "minutes)"),
])
def test_a_reading_set_by_the_product_owner_is_said_with_its_window(phrase, period, said):
    turn = TurnWindow(f"Show the CPU of app01 {phrase}")
    turn.check(period, timezone=PRAGUE, now_ms=NOW_MS)
    assert turn.accepted(period) == said


@pytest.mark.parametrize("phrase, sent, offer", [
    ("last night", LAST_24_HOURS, [explicit(at(10, 7, 18), at(10, 8, 6))]),
    ("this morning", YESTERDAY, [explicit(at(10, 8, 6), NOW_MS)]),
    ("last weekend", {"kind": "rolling", "rolling": "lastWeek"}, [dated("2026-10-03", "2026-10-04")]),
    ("this year", counted("lastMonth", 12), [dated("2026-01-01", "2026-10-08")]),
    ("in the last few days", LAST_24_HOURS, [counted("lastDay", 3)]),
    ("a week ago", LAST_24_HOURS, [{"kind": "rolling", "rolling": "lastWeek"}]),
])
def test_another_window_than_the_set_reading_is_put_right(phrase, sent, offer):
    with pytest.raises(Refusal) as refused:
        TurnWindow(f"Show the CPU of app01 {phrase}").check(sent, timezone=PRAGUE, now_ms=NOW_MS)
    assert refused.value.code == "period_mismatch" and refused.value.detail["offer"] == offer


@pytest.mark.parametrize("phrase", ["last night", "overnight"])
def test_last_night_asked_in_the_evening_is_the_night_that_ended_this_morning(phrase):
    late = at(10, 8, 23)
    night = explicit(at(10, 7, 18), at(10, 8, 6))
    turn = TurnWindow(f"Show the CPU of app01 {phrase}")
    turn.check(night, timezone=PRAGUE, now_ms=late)
    assert turn.accepted(night) == f"'{phrase}' read as Wed 7 Oct 18:00 – Thu 8 Oct 06:00"
    with pytest.raises(Refusal):
        TurnWindow(f"Show the CPU of app01 {phrase}").check(explicit(at(10, 8, 18), late), timezone=PRAGUE,
                                                            now_ms=late)


def test_tonight_is_the_night_running_and_a_weekend_running_is_this_one():
    late = at(10, 8, 23)
    turn = TurnWindow("Show the CPU of app01 tonight")
    turn.check(explicit(at(10, 8, 18), late), timezone=PRAGUE, now_ms=late)
    assert turn.accepted(explicit(at(10, 8, 18), late)) == "'tonight' read as Thu 8 Oct 18:00 – now"
    sunday = at(10, 11, 12)
    check_period_mismatch(dated("2026-10-10", "2026-10-11"), "Show the CPU of app01 this weekend", timezone=PRAGUE,
                          now_ms=sunday)
    with pytest.raises(Refusal):
        check_period_mismatch(dated("2026-10-03", "2026-10-04"), "Show the CPU of app01 this weekend",
                              timezone=PRAGUE, now_ms=sunday)


@pytest.mark.parametrize("sentence", ["Which VMs were busy at night during the last week?",
                                      "Which VMs were busy at night in the last 7 days?",
                                      "Which VMs are busy at night?"])
def test_night_hours_over_a_longer_window_stay_that_window(sentence):
    # beside a window of its own, or sent as its hours, a part of a day names the hours of each day
    week_of_nights = {"kind": "rolling", "rolling": "lastWeek", "hours": {"from": "18:00", "to": "06:00"}}
    TurnWindow(sentence).check(week_of_nights, timezone=PRAGUE, now_ms=NOW_MS)


def test_a_year_describing_an_object_binds_no_read():
    sentence = "What is the used capacity of pool-a, bought in 2025?"
    TurnWindow(sentence).check(LAST_24_HOURS, timezone=PRAGUE, now_ms=NOW_MS)
    check_period_mismatch(LAST_24_HOURS, sentence, timezone=PRAGUE, now_ms=NOW_MS)


def test_a_last_day_that_asks_for_a_day_or_says_a_day_or_two_is_no_last_day_preset():
    TurnWindow("When was the last day we had an alert?").check({"kind": "rolling", "rolling": "lastWeek"},
                                                              timezone=PRAGUE, now_ms=NOW_MS)
    turn = TurnWindow("Any alerts in the last day or two?")
    two_days = {"kind": "rolling", "rolling": "lastDay", "count": 2}
    turn.check(two_days, timezone=PRAGUE, now_ms=NOW_MS)
    assert turn.accepted(two_days) == "'the last day or two' read as the last 2 days, ending now"


def test_the_last_day_of_a_month_is_that_one_day():
    sentence = "Show the CPU of app01 on the last day of September"
    last_day = {"kind": "date", "date": "2026-09-30"}
    TurnWindow(sentence).check(last_day, timezone=PRAGUE, now_ms=NOW_MS)
    check_period_mismatch(last_day, sentence, timezone=PRAGUE, now_ms=NOW_MS)
    with pytest.raises(Refusal):
        check_period_mismatch(dated("2026-09-01", "2026-09-30"), sentence, timezone=PRAGUE, now_ms=NOW_MS)
