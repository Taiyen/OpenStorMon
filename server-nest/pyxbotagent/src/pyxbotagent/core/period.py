"""Periods (what's asked) and windows (bounds actually used): calendar periods use the caller's own calendar and default to the context zone; bounds and step aggregation are always computed here, never by the model.
Also checks a period against the sentence both ways (calendar vs rolling, step vs prose) and decides a turn's window once (TurnWindow)."""

from __future__ import annotations

import re
from contextvars import ContextVar
from dataclasses import dataclass, replace
from datetime import date, datetime, timedelta
from typing import Annotated, Any, ClassVar, Literal, Mapping, Union
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from pydantic import AfterValidator, Field, PrivateAttr, TypeAdapter, ValidationError

from .errors import Refusal
from .language import is_english
from .model import EpochMs, IanaTimezone, XbotModel
from .words import compound_words, positions, says, words_of

CalendarWord = Literal["today", "yesterday", "this_week", "last_week", "this_month", "last_month",
                       "yesterday_same_hours", "this_hour", "previous_hour"]
RollingWord = Literal["lastMinute", "lastHour", "lastDay", "lastWeek", "lastMonth"]
StepEvery = Literal["hour", "day", "week"]
StepValues = Literal["avg", "max", "min"]

MINUTE_MS = 60_000
HOUR_MS = 3_600_000
DAY_MS = 24 * HOUR_MS
WEEK_MS = 7 * DAY_MS
#: The most times a rolling unit or a period before may be counted ("the last 1000 hours").
MAX_COUNT = 1000
ROLLING_MS: dict[str, int] = {"lastMinute": MINUTE_MS, "lastHour": HOUR_MS, "lastDay": DAY_MS, "lastWeek": WEEK_MS,
                              "lastMonth": 30 * DAY_MS}
ROLLING_LABELS: dict[str, str] = {
    "lastMinute": "the last minute, ending now",
    "lastHour": "the last hour, ending now",
    "lastDay": "the last 24 hours, ending now",
    "lastWeek": "the last 7 days, ending now",
    "lastMonth": "the last 30 days, ending now",
}
#: The unit a rolling word counts, in the singular and the plural.
_ROLLING_UNITS: dict[str, tuple[str, str]] = {"lastMinute": ("minute", "minutes"), "lastHour": ("hour", "hours"),
                                              "lastDay": ("day", "days"), "lastWeek": ("week", "weeks"),
                                              "lastMonth": ("month", "months")}
CALENDAR_LABELS: dict[str, str] = {
    "today": "today so far",
    "yesterday": "yesterday, midnight to midnight",
    "this_week": "this week so far, from Monday",
    "last_week": "last calendar week, Monday to Sunday",
    "this_month": "this month so far",
    "last_month": "last calendar month",
    "yesterday_same_hours": "yesterday from midnight to the same time of day as now",
    "this_hour": "this hour so far, from the full hour",
    "previous_hour": "the previous full hour",
}
#: The calendar unit of each calendar word: the period before one of them is the same span one unit earlier.
_CALENDAR_UNIT: dict[str, str] = {"today": "day", "yesterday": "day", "yesterday_same_hours": "day",
                                  "this_week": "week", "last_week": "week", "this_month": "month",
                                  "last_month": "month", "this_hour": "hour", "previous_hour": "hour"}
#: Calendar words for one whole unit that is over; only these may be counted back several times.
_WHOLE_UNITS = frozenset({"yesterday", "last_week", "last_month", "previous_hour"})
EXPLICIT_LABEL = "the chosen period"
#: "Right now" reads the newest sample; the door always wants a window, so the shortest rolling one stands in.
LATEST_WINDOW_MS = HOUR_MS
LATEST_LABEL = "right now"
#: Epoch milliseconds below this are 1973 or earlier - such a bound was almost surely sent in seconds.
_EARLIEST_MS = 100_000_000_000
#: The most days one period of named days may hold.
MAX_DAYS = 1000

#: The length of each step, in minutes.
STEP_MINUTES: dict[str, int] = {"hour": 60, "day": 1440, "week": 10080}
#: What is taken in each step, in words.
STEP_VALUES_WORDS: dict[str, str] = {"avg": "the average", "max": "the highest sample", "min": "the lowest sample"}
#: The two ways a second window can be taken from the first, in words - for a question that asks which one is meant.
COMPARE_LABELS: dict[str, str] = {
    "previous": "against the period of the same length right before it",
    "start_to_end": "its start against its end",
}


class Step(XbotModel):
    """A window read step by step: the length of each step and what is taken in each."""

    every: StepEvery
    values: StepValues


def check_clock(value: str) -> str:
    """A local time of day written HH:MM (00:00 to 23:59), nothing else."""
    ok = (len(value) == 5 and value.isascii() and value[2] == ":" and value[:2].isdigit() and value[3:].isdigit()
          and int(value[:2]) < 24 and int(value[3:]) < 60)
    if not ok:
        raise ValueError(f"{value!r} is not a time of day written HH:MM")
    return value


ClockTime = Annotated[str, AfterValidator(check_clock)]


class Hours(XbotModel):
    """Only these local hours of every day of a period; a `to` at or before `from` ends on the next day."""

    from_: ClockTime = Field(alias="from")
    to: ClockTime

    @property
    def crossing(self) -> bool:
        return self.to <= self.from_


class CalendarPeriod(XbotModel):
    kind: Literal["calendar"]
    calendar: CalendarWord
    timezone: IanaTimezone | None = None
    step: Step | None = None
    hours: Hours | None = None
    words: str | None = None
    omit_when_none: ClassVar[frozenset[str]] = frozenset({"step", "hours", "words"})


class RollingPeriod(XbotModel):
    kind: Literal["rolling"]
    rolling: RollingWord
    count: Annotated[int, Field(ge=1, le=MAX_COUNT)] | None = None
    step: Step | None = None
    hours: Hours | None = None
    words: str | None = None
    omit_when_none: ClassVar[frozenset[str]] = frozenset({"count", "step", "hours", "words"})


class ExplicitPeriod(XbotModel):
    kind: Literal["explicit"]
    start: EpochMs
    end: EpochMs
    step: Step | None = None
    words: str | None = None
    omit_when_none: ClassVar[frozenset[str]] = frozenset({"step", "words"})


def check_local_date(value: str) -> str:
    """A calendar day written YYYY-MM-DD, nothing else."""
    try:
        ok = len(value) == 10 and date.fromisoformat(value).isoformat() == value
    except ValueError:
        ok = False
    if not ok:
        raise ValueError(f"{value!r} is not a day written YYYY-MM-DD")
    return value


LocalDate = Annotated[str, AfterValidator(check_local_date)]


class DatePeriod(XbotModel):
    """A day or days the person names, midnight to midnight in the zone; `through` is the last day of a range."""

    kind: Literal["date"]
    date: LocalDate
    through: LocalDate | None = None
    timezone: IanaTimezone | None = None
    step: Step | None = None
    hours: Hours | None = None
    words: str | None = None
    omit_when_none: ClassVar[frozenset[str]] = frozenset({"through", "step", "hours", "words"})


class LatestPeriod(XbotModel):
    kind: Literal["latest"]
    words: str | None = None
    omit_when_none: ClassVar[frozenset[str]] = frozenset({"words"})


class PreviousPeriod(XbotModel):
    """Only beside another period: the period of the same length right before it (count of them)."""

    kind: Literal["previous"]
    count: Annotated[int, Field(ge=1, le=MAX_COUNT)] | None = None
    omit_when_none: ClassVar[frozenset[str]] = frozenset({"count"})


class StartToEndPeriod(XbotModel):
    """Only beside another period: its first step against its last one."""

    kind: Literal["start_to_end"]


Period = Annotated[Union[CalendarPeriod, RollingPeriod, ExplicitPeriod, LatestPeriod, PreviousPeriod,
                         StartToEndPeriod, DatePeriod], Field(discriminator="kind")]
_PERIOD: TypeAdapter[Any] = TypeAdapter(Period)
AnyPeriod = Union[CalendarPeriod, RollingPeriod, ExplicitPeriod, LatestPeriod, PreviousPeriod, StartToEndPeriod,
                  DatePeriod]
_WINDOW_PERIODS = (CalendarPeriod, RollingPeriod, ExplicitPeriod, DatePeriod)
_TAKEN_FROM_ANOTHER = (PreviousPeriod, StartToEndPeriod)


class Window(XbotModel):
    """The bounds a source actually used, in epoch milliseconds, with the zone they are said in and a note when a
    default stood in for something the caller did not say."""

    kind: Literal["calendar", "rolling", "explicit", "latest"]
    label: str
    from_: EpochMs = Field(alias="from")
    to: EpochMs
    timezone: IanaTimezone
    note: str | None = None
    bucket_minutes: Annotated[int, Field(ge=1)] | None = None
    # the hours travel with the window while it is read; what is kept and shown says them in the label
    _hours: Hours | None = PrivateAttr(default=None)

    @property
    def hours(self) -> Hours | None:
        """Only these hours of each day are read, inside from and to (hour_spans)."""
        return self._hours

    def in_hours(self, hours: Hours | None) -> Window:
        self._hours = hours
        return self


#: The person's own words for a period, sent beside it; only the turn's window reads them, never a tool.
PERIOD_WORDS = "words"
_PERIOD_ARGS = ("period", "compare_period")


def period_words(period: Any) -> str | None:
    words = period.get(PERIOD_WORDS) if isinstance(period, dict) else None
    return words if isinstance(words, str) and words.strip() else None


def without_words(period: Any) -> Any:
    if isinstance(period, dict) and PERIOD_WORDS in period:
        return {key: value for key, value in period.items() if key != PERIOD_WORDS}
    return period


def without_period_words(args: dict[str, Any]) -> dict[str, Any]:
    """A tool's arguments as the tool takes them: a new dict whose periods carry no words."""
    return {key: without_words(value) if key in _PERIOD_ARGS else value for key, value in args.items()}


def parse_period(value: Any) -> AnyPeriod:
    """A Period from its JSON form; a shape that is not one is refused as malformed."""
    if isinstance(value, (CalendarPeriod, RollingPeriod, ExplicitPeriod, LatestPeriod, PreviousPeriod,
                          StartToEndPeriod, DatePeriod)):
        return value
    try:
        return _PERIOD.validate_python(value)
    except ValidationError as exc:
        raise Refusal("malformed_request", "period is one of {kind: calendar, calendar: today | yesterday | "
                                           "this_week | last_week | this_month | last_month | yesterday_same_hours "
                                           "| this_hour | previous_hour}, {kind: rolling, rolling: lastMinute | "
                                           "lastHour | lastDay | lastWeek | lastMonth, count}, {kind: date, date: "
                                           "YYYY-MM-DD, through} for a day or days the person names, {kind: "
                                           "explicit, start, end} in epoch milliseconds, or {kind: latest}; each "
                                           "but latest may carry step {every: hour | day | week, values: avg | max "
                                           "| min}; calendar, rolling and date may carry hours {from: HH:MM, to: "
                                           "HH:MM}. compare_period may also be {kind: previous, count} or {kind: "
                                           "start_to_end}.",
                      detail={"errors": [err["msg"] for err in exc.errors()[:5]]}) from None


def zone_of(name: str) -> ZoneInfo:
    """The IANA zone of that name; anything else is refused, never replaced by UTC."""
    try:
        return ZoneInfo(str(name))
    except (ZoneInfoNotFoundError, ValueError, OSError):
        raise Refusal("malformed_request", f"{name!r} is not an IANA time zone such as Europe/Prague.") from None


def is_zone(name: Any) -> bool:
    try:
        zone_of(name)
    except Refusal:
        return False
    return True


def _midnight_ms(day: date, zone: ZoneInfo) -> int:
    """The first moment of a local day; where the clocks skip midnight, the first moment after the gap."""
    return int(datetime(day.year, day.month, day.day, tzinfo=zone).timestamp() * 1000)


def _full_hour_ms(ms: int, zone: ZoneInfo) -> int:
    """The start of the local hour that holds `ms`."""
    local = datetime.fromtimestamp(ms / 1000, tz=zone)
    return int(local.replace(minute=0, second=0, microsecond=0).timestamp() * 1000)


def calendar_bounds(word: str, zone: ZoneInfo, now_ms: int) -> tuple[int, int]:
    """A calendar period in epoch milliseconds, read in the zone's own calendar at the moment `now_ms`."""
    now_local = datetime.fromtimestamp(now_ms / 1000, tz=zone)
    today = now_local.date()
    monday = today - timedelta(days=today.weekday())
    first = today.replace(day=1)
    if word == "yesterday_same_hours":
        yesterday = today - timedelta(days=1)
        lo = _midnight_ms(yesterday, zone)
        same = datetime.combine(yesterday, now_local.time().replace(tzinfo=None), tzinfo=zone)
        return lo, max(int(same.timestamp() * 1000), lo + 1000)
    if word in ("this_hour", "previous_hour"):
        hour = _full_hour_ms(now_ms, zone)
        if word == "previous_hour":
            return hour - HOUR_MS, hour
        return hour, max(now_ms, hour + 1000)
    days: dict[str, tuple[date, date | None]] = {
        "today": (today, None),
        "yesterday": (today - timedelta(days=1), today),
        "this_week": (monday, None),
        "last_week": (monday - timedelta(days=7), monday),
        "this_month": (first, None),
        "last_month": ((first - timedelta(days=1)).replace(day=1), first),
    }
    if word not in days:
        raise ValueError(f"{word!r} is not a calendar word")
    start, end = days[word]
    lo = _midnight_ms(start, zone)
    # a period still running ends now; even in its first second it is not empty
    return lo, (_midnight_ms(end, zone) if end else max(now_ms, lo + 1000))


def rolling_label(word: str, count: int | None = None) -> str:
    """A rolling period in words: the last hour, the last 5 hours, the last 2 weeks (14 days)."""
    times = count or 1
    if times == 1:
        return ROLLING_LABELS[word]
    plural = _ROLLING_UNITS[word][1]
    days = {"lastWeek": 7, "lastMonth": 30}.get(word)
    extra = f" ({days * times} days)" if days else ""
    return f"the last {times} {plural}{extra}, ending now"


def step_took(values: str, sample_minutes: int | None = None) -> str:
    """What a step takes, in words; peak/low from samples under an hour is said per-sample, longer ones as averages, so a peak from hourly averages is never called a bare peak."""
    if values == "avg" or not sample_minutes or sample_minutes < 1:
        return STEP_VALUES_WORDS[values]
    edge = "highest" if values == "max" else "lowest"
    if sample_minutes < 60:
        return f"the {edge} {sample_minutes}-minute sample"
    if sample_minutes == 60:
        return f"the {edge} hourly average"
    if sample_minutes == 1440:
        return f"the {edge} daily average"
    if sample_minutes % 60 == 0:
        return f"the {edge} {sample_minutes // 60}-hour average"
    return f"the {edge} {sample_minutes}-minute average"


def _step_label(label: str, step: Step, sample_minutes: int | None = None) -> str:
    return f"{label}, by {step.every}: {step_took(step.values, sample_minutes)} of each {step.every}"


def step_label(label: str, step: Step, sample_minutes: int | None) -> str:
    """The label of a stepped window once samples are known: same label, step re-said from the samples (step_took)."""
    plain = label.split(f", by {step.every}: ", 1)[0]
    return _step_label(plain, step, sample_minutes)


def day_words(day: date, current_year: int | None = None) -> str:
    """A day as a person reads it ('Sun 20 Sep'), with its year unless it is `current_year`."""
    words = f"{_WEEKDAYS[day.weekday()]} {day.day} {_MONTHS[day.month - 1]}"
    return words if day.year == current_year else f"{words} {day.year}"


def _local_day(ms: int, zone: ZoneInfo) -> date:
    return datetime.fromtimestamp(ms / 1000, tz=zone).date()


def _days_of(period: DatePeriod) -> tuple[date, date]:
    first = date.fromisoformat(period.date)
    return first, date.fromisoformat(period.through) if period.through else first


def _date_window(period: DatePeriod, zone_name: str, now_ms: int, note: str | None) -> Window:
    """Named days from local midnight to the midnight after the last one; days still running end now."""
    zone = zone_of(zone_name)
    first, last = _days_of(period)
    today = _local_day(now_ms, zone)
    sent = period.to_json()
    if first > today:
        raise Refusal("malformed_request", f"{day_words(first, today.year)} has not come yet.",
                      detail={"sent": sent, "today": today.isoformat()},
                      next_step="Send a day that has come; a date without a year is the latest one not after today.")
    if last < first:
        raise Refusal("malformed_request", "through is the last day of the range, so it cannot come before date.",
                      detail={"sent": sent})
    if (last - first).days >= MAX_DAYS:
        raise Refusal("malformed_request", f"A period of named days holds at most {MAX_DAYS} days.",
                      detail={"sent": sent})
    lo = _midnight_ms(first, zone)
    if lo < _EARLIEST_MS:
        raise Refusal("malformed_request", f"{day_words(first)} is too long ago to hold any data.",
                      detail={"sent": sent})
    hi = _midnight_ms(last + timedelta(days=1), zone)
    running = hi > now_ms
    start = day_words(first, today.year)
    if running:
        hi = max(now_ms, lo + 1000)
        label = f"on {start} so far" if first == today else f"from {start} to now"
    else:
        label = f"on {start}" if first == last else f"from {start} to {day_words(last, today.year)}"
    return Window(kind="calendar", label=label, from_=lo, to=hi, timezone=zone_name, note=note)


def _plain_window(period: Any, timezone: str, now_ms: int, note: str | None) -> Window:
    if isinstance(period, DatePeriod):
        return _date_window(period, period.timezone or timezone, now_ms, note)
    if isinstance(period, CalendarPeriod):
        zone_name = period.timezone or timezone
        lo, hi = calendar_bounds(period.calendar, zone_of(zone_name), now_ms)
        return Window(kind="calendar", label=CALENDAR_LABELS[period.calendar], from_=lo, to=hi,
                      timezone=zone_name, note=note)
    zone_of(timezone)
    if isinstance(period, RollingPeriod):
        length = ROLLING_MS[period.rolling] * (period.count or 1)
        return Window(kind="rolling", label=rolling_label(period.rolling, period.count), from_=max(0, now_ms - length),
                      to=now_ms, timezone=timezone, note=note)
    if isinstance(period, ExplicitPeriod):
        if period.start < _EARLIEST_MS or period.end < _EARLIEST_MS:
            raise Refusal("malformed_request", "start and end are epoch milliseconds; these look like seconds.",
                          detail={"start": period.start, "end": period.end})
        if period.end <= period.start:
            raise Refusal("malformed_request", "end must be after start.",
                          detail={"start": period.start, "end": period.end})
        return Window(kind="explicit", label=EXPLICIT_LABEL, from_=period.start, to=period.end, timezone=timezone,
                      note=note)
    return Window(kind="latest", label=LATEST_LABEL, from_=now_ms - LATEST_WINDOW_MS, to=now_ms, timezone=timezone,
                  note=note)


def hours_words(hours: Hours) -> str:
    """The hours of each day in words: '02:00 to 04:00', '22:00 to 06:00 the next day'."""
    return f"{hours.from_} to {hours.to}" + (" the next day" if hours.crossing else "")


def _days_said(label: str) -> str:
    """A label's days alone, before the hours of each day are said: 'yesterday, midnight to midnight' -> 'yesterday'."""
    return label.split(", ", 1)[0]


def _clock_ms(day: date, at: str, zone: ZoneInfo) -> int:
    return int(datetime(day.year, day.month, day.day, int(at[:2]), int(at[3:]), tzinfo=zone).timestamp() * 1000)


def _day_slot(day: date, hours: Hours, zone: ZoneInfo) -> tuple[int, int]:
    """The hours of one local day; hours ending at or before they start end on the next day."""
    return _clock_ms(day, hours.from_, zone), _clock_ms(day + timedelta(days=1) if hours.crossing else day, hours.to,
                                                        zone)


def hour_spans(window: Window) -> list[StepSpan]:
    """The stretches a window with hours reads: each day's hours inside its bounds, labelled by the day they start on; a window without hours is one stretch."""
    if window.hours is None:
        return [StepSpan(from_=window.from_, to=window.to, label=window.label, partial=False)]
    zone = zone_of(window.timezone)
    day, last = _local_day(window.from_, zone) - timedelta(days=1), _local_day(window.to - 1, zone)
    spans: list[StepSpan] = []
    while day <= last:
        lo, hi = _day_slot(day, window.hours, zone)
        cut_lo, cut_hi = max(lo, window.from_), min(hi, window.to)
        if cut_lo < cut_hi:
            spans.append(StepSpan(from_=cut_lo, to=cut_hi, label=_span_label(lo, "day", zone),
                                  partial=cut_lo > lo or cut_hi < hi))
        day += timedelta(days=1)
    return spans


def _whole_days(period: Any) -> bool:
    return isinstance(period, DatePeriod) or (isinstance(period, CalendarPeriod)
                                              and _CALENDAR_UNIT[period.calendar] != "hour")


def _clock_words(ms: int, zone: ZoneInfo, year: int) -> tuple[str, str]:
    local = datetime.fromtimestamp(ms / 1000, tz=zone)
    return day_words(local.date(), year), f"{local.hour:02d}:{local.minute:02d}"


def with_hours(period: Any, window: Window, now_ms: int) -> Window:
    """`window` cut to the period's hours of each day: named days keep each day's hours whole, also past midnight; a window counted back keeps what lies inside it."""
    hours: Hours | None = getattr(period, "hours", None)
    if hours is None:
        return window
    zone = zone_of(window.timezone)
    first, last = _local_day(window.from_, zone), _local_day(window.to - 1, zone)
    whole = _whole_days(period)
    # a finished day's hours may run into the next morning, up to now; a day cut short keeps its cut
    limit = now_ms if whole and window.to == _midnight_ms(last + timedelta(days=1), zone) else window.to
    slots: list[tuple[int, int]] = []
    day = first if whole else first - timedelta(days=1)
    while day <= last:
        lo, hi = _day_slot(day, hours, zone)
        lo, hi = max(lo, window.from_), min(hi, limit)
        if lo < hi:
            slots.append((lo, hi))
        day += timedelta(days=1)
    if not slots:
        raise Refusal("period_mismatch", f"{window.label} holds none of the hours from {hours_words(hours)} yet.",
                      detail={"hours": hours.to_json(), "window": window.to_json(), "why": "hours_outside_window"},
                      next_step="Send the period whose days hold those hours (the night before today starts "
                                "yesterday), or ask the person.")
    year = _local_day(now_ms, zone).year
    if len(slots) == 1:
        (day, start), (end_day, end) = _clock_words(slots[0][0], zone, year), _clock_words(slots[0][1], zone, year)
        label = f"{day} from {start} to {end}" if day == end_day else f"from {day} {start} to {end_day} {end}"
    else:
        label = f"{_days_said(window.label)}, only {hours_words(hours)}, each day"
    return Window(kind=window.kind, label=label, from_=slots[0][0], to=slots[-1][1], timezone=window.timezone,
                  note=window.note).in_hours(hours)


def _hours_refused(period: Any, window: Window) -> Refusal:
    hours = period.hours
    return Refusal("unsupported", f"This read takes whole days ({window.label}); it cannot keep only "
                                  f"{hours_words(hours)} of each day.",
                   detail={"hours": hours.to_json()},
                   next_step="Read those hours with read_metrics or read_series (the same period with its hours); "
                             "where no read keeps them, send the period without hours and say that the answer "
                             "covers the whole days.")


def window_of(period: Any, *, timezone: str, now_ms: int, note: str | None = None, steps: bool = False,
              hours: bool = False) -> Window:
    """The window a period means at `now_ms` in `timezone`; a step is honored only when `steps=True` and hours of each day only when `hours=True` (else refused rather than dropped), and a period taken from another (previous/start_to_end) only appears beside one (compared_windows)."""
    period = parse_period(period)
    if isinstance(period, _TAKEN_FROM_ANOTHER):
        raise Refusal("malformed_request", f"{{kind: {period.kind}}} is taken from another period; it is sent as "
                                           "compare_period, beside a period of its own.",
                      next_step="Send the asked period as period and {kind: " + period.kind + "} as compare_period.")
    window = _plain_window(period, timezone, now_ms, note)
    if getattr(period, "hours", None) is not None:
        if not hours:
            raise _hours_refused(period, window)
        window = with_hours(period, window, now_ms)
    step = getattr(period, "step", None)
    if step is None:
        return window
    if not steps:
        raise Refusal("unsupported", f"This read gives one answer for the whole window ({window.label}); it cannot "
                                     f"give one for each {step.every}.",
                      detail={"step": step.to_json()},
                      next_step=f"Read each {step.every} with read_series (named objects, the same period with its "
                                f"step); where no read goes {step.every} by {step.every}, say that the answer for "
                                f"each {step.every} cannot be read here - never answer it with one value for the "
                                "whole window.")
    check_step_fits(STEP_MINUTES[step.every], window, words=f"a {step.every}")
    return Window(kind=window.kind, label=_step_label(window.label, step), from_=window.from_, to=window.to,
                  timezone=window.timezone, note=window.note,
                  bucket_minutes=STEP_MINUTES[step.every]).in_hours(window.hours)


def span_words(length_ms: int) -> str:
    """A length of time in words: 7 days, 24 hours, 1 hour, 30 minutes, 45 seconds."""
    if length_ms >= 2 * DAY_MS and length_ms % DAY_MS == 0:
        return f"{length_ms // DAY_MS} days"
    if length_ms % HOUR_MS == 0:
        hours = length_ms // HOUR_MS
        return f"{hours} hour{'s' if hours != 1 else ''}"
    if length_ms % MINUTE_MS == 0:
        minutes = length_ms // MINUTE_MS
        return f"{minutes} minute{'s' if minutes != 1 else ''}"
    seconds = max(1, round(length_ms / 1000))
    return f"{seconds} second{'s' if seconds != 1 else ''}"


def check_step_fits(minutes: int, window: Window, *, words: str | None = None) -> None:
    """Refuse a step longer than the window it cuts: such a read has no whole step to answer."""
    if minutes * MINUTE_MS <= window.to - window.from_:
        return
    said = words or f"{span_words(minutes * MINUTE_MS)}"
    raise Refusal("period_mismatch", f"A step of {said} is longer than the window it would cut ({window.label}, "
                                     f"{span_words(window.to - window.from_)}).",
                  detail={"step_minutes": minutes, "window": window.to_json(), "why": "step_longer_than_window"},
                  next_step="Send a step no longer than the window, or none; a window shorter than one step is said "
                            "as it is, never widened.")


_WEEKDAYS = ("Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun")
_MONTHS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")


@dataclass(frozen=True)
class StepSpan:
    """One step of a window: its bounds, its name in the caller's calendar, and whether the window cut it short."""

    from_: int
    to: int
    label: str
    partial: bool

    def to_json(self) -> dict[str, Any]:
        return {"from": self.from_, "to": self.to, "label": self.label, "partial": self.partial}


def _unit_start(ms: int, every: str, zone: ZoneInfo) -> int:
    """The start of the local hour, day or week (from Monday) that holds `ms`."""
    if every == "hour":
        return _full_hour_ms(ms, zone)
    day = datetime.fromtimestamp(ms / 1000, tz=zone).date()
    if every == "week":
        day -= timedelta(days=day.weekday())
    return _midnight_ms(day, zone)


def _next_unit(start_ms: int, every: str, zone: ZoneInfo) -> int:
    if every == "hour":
        later = _full_hour_ms(start_ms + HOUR_MS, zone)
        return later if later > start_ms else start_ms + HOUR_MS
    day = datetime.fromtimestamp(start_ms / 1000, tz=zone).date()
    return _midnight_ms(day + timedelta(days=7 if every == "week" else 1), zone)


def _span_label(start_ms: int, every: str, zone: ZoneInfo) -> str:
    local = datetime.fromtimestamp(start_ms / 1000, tz=zone)
    day = f"{_WEEKDAYS[local.weekday()]} {local.day} {_MONTHS[local.month - 1]}"
    if every == "hour":
        return f"{day} {local.hour:02d}:00"
    return f"the week from {day}" if every == "week" else day


def step_spans(window: Window, every: str) -> list[StepSpan]:
    """The steps of a window in the caller's calendar (full hours, days from midnight, weeks from Monday); an edge step keeps only the part inside the window.
    With hours, a day is that day's hours (also past midnight) and an hour is a full hour inside them."""
    if window.hours is not None and every in ("day", "hour"):
        stretches = hour_spans(window)
        if every == "day":
            return stretches
        return [one for stretch in stretches
                for one in step_spans(Window(kind=window.kind, label=stretch.label, from_=stretch.from_,
                                             to=stretch.to, timezone=window.timezone), "hour")]
    zone = zone_of(window.timezone)
    spans: list[StepSpan] = []
    start = _unit_start(window.from_, every, zone)
    while start < window.to:
        end = _next_unit(start, every, zone)
        lo, hi = max(start, window.from_), min(end, window.to)
        spans.append(StepSpan(from_=lo, to=hi, label=_span_label(start, every, zone),
                              partial=lo > start or hi < end))
        start = end
    return spans


def _shift(ms: int, unit: str, times: int, zone: ZoneInfo) -> int:
    """`ms` shifted `times` calendar units (negative: back); a month keeps its day where possible, else falls back to the month's last day."""
    if unit == "hour":
        return ms + times * HOUR_MS
    local = datetime.fromtimestamp(ms / 1000, tz=zone)
    if unit in ("day", "week"):
        moved = local.date() + timedelta(days=times * (7 if unit == "week" else 1))
    else:
        month = local.year * 12 + (local.month - 1) + times
        year, month = divmod(month, 12)
        last = (date(year + (month + 1) // 12, (month + 1) % 12 + 1, 1) - timedelta(days=1)).day
        moved = date(year, month + 1, min(local.day, last))
    wall = datetime.combine(moved, local.time().replace(tzinfo=None), tzinfo=zone)
    return int(wall.timestamp() * 1000)


_BEFORE_WHOLE = {"yesterday": ("the day before yesterday, midnight to midnight", "days", "yesterday"),
                 "last_week": ("the week before last calendar week, Monday to Sunday", "weeks", "last calendar week"),
                 "last_month": ("the month before last calendar month", "months", "last calendar month"),
                 "previous_hour": ("the full hour before the previous one", "full hours", "the previous full hour")}
_BEFORE_RUNNING = {"today": "yesterday from midnight to the same time of day as now",
                   "this_week": "last week from Monday to the same day and time as now",
                   "this_month": "last month from its first day to the same day and time as now",
                   "this_hour": "the previous hour up to the same minute as now",
                   "yesterday_same_hours": "the day before yesterday from midnight to the same time of day as now"}


def _without_now(label: str) -> str:
    return label[: -len(", ending now")] if label.endswith(", ending now") else label


def _days_named(label: str) -> str:
    """A named-days label said after 'of' or 'before': 'on Sun 20 Sep' -> 'Sun 20 Sep'."""
    for lead in ("on ", "from "):
        if label.startswith(lead):
            return label[len(lead):]
    return label


def _days_before(period: DatePeriod, base: Window, times: int) -> Window:
    """As many whole local days right before named days; days still running are cut at the same time of day."""
    zone = zone_of(period.timezone or base.timezone)
    first, last = _days_of(period)
    running = base.to < _midnight_ms(last + timedelta(days=1), zone)
    if running:
        last = min(last, _local_day(base.to - 1, zone))
    days = ((last - first).days + 1) * times
    if running and times > 1:
        raise Refusal("period_mismatch", f"{base.label} is still running, so the {times} periods before it are not "
                                         "one window of the same length.",
                      detail={"why": "running_period_counted"},
                      next_step="Send compare_period {kind: previous} without count, or name the earlier days "
                                "themselves.")
    back = timedelta(days=days)
    lo = _midnight_ms(first - back, zone)
    hi = base.from_
    if running:
        end = datetime.fromtimestamp(base.to / 1000, tz=zone)
        wall = datetime.combine(end.date() - back, end.time().replace(tzinfo=None), tzinfo=zone)
        hi = min(int(wall.timestamp() * 1000), base.from_)
    span = "the day" if days == 1 else f"the {days} days"
    year = _local_day(base.to - 1, zone).year
    label = f"{span} before {day_words(first, year)}" + (", up to the same time of day as now" if running else "")
    return Window(kind="calendar", label=label, from_=lo, to=max(hi, lo + 1000), timezone=base.timezone)


def previous_window(period: Any, base: Window, count: int | None = None) -> Window:
    """The period of the same length right before `period` (window `base`), `count` of them: one calendar unit earlier for a calendar word, the same length before otherwise."""
    period = parse_period(period)
    times = count or 1
    if isinstance(period, DatePeriod):
        return _days_before(period, base, times)
    if isinstance(period, CalendarPeriod):
        zone = zone_of(period.timezone or base.timezone)
        unit, word = _CALENDAR_UNIT[period.calendar], period.calendar
        if word in _WHOLE_UNITS:
            lo, hi = _shift(base.from_, unit, -times, zone), base.from_
            label, plural, name = _BEFORE_WHOLE[word]
            if times > 1:
                label = f"the {times} {plural} before {name}"
        else:
            if times > 1:
                raise Refusal("period_mismatch", f"{base.label} is still running, so the {times} periods before it "
                                                 "are not one window of the same length.",
                              detail={"why": "running_period_counted"},
                              next_step="Send compare_period {kind: previous} without count, or name the earlier "
                                        "period itself.")
            lo = _shift(base.from_, unit, -1, zone)
            hi = min(_shift(base.to, unit, -1, zone), base.from_)
            label = _BEFORE_RUNNING[word]
        return Window(kind="calendar", label=label, from_=lo, to=max(hi, lo + 1000), timezone=base.timezone)
    if not isinstance(period, (RollingPeriod, ExplicitPeriod)):
        raise Refusal("malformed_request", "the period before is taken from a calendar, rolling or explicit period.")
    length = base.to - base.from_
    lo = max(0, base.from_ - times * length)
    before = _without_now(base.label) if isinstance(period, RollingPeriod) else "the start shown"
    span = span_words(base.from_ - lo)
    span = span[2:] if span in ("1 hour", "1 minute", "1 second") else span
    return Window(kind=base.kind, label=f"the {span} before {before}", from_=lo, to=base.from_,
                  timezone=base.timezone)


#: Step size for a start-vs-end read: the longest of these the period holds at least twice, by the period's length.
_EDGE_UNITS = ((3 * HOUR_MS, 5 * MINUTE_MS, None), (3 * DAY_MS, HOUR_MS, "hour"), (62 * DAY_MS, DAY_MS, "day"))


def edge_windows(period: Any, base: Window) -> tuple[Window, Window]:
    """The end and start of a period (window `base`), one step long each; step size follows the period's length (5 min up to 3h, hour up to 3 days, day up to 62 days, else week). Refused if too short to hold two steps."""
    period = parse_period(period)
    length = base.to - base.from_
    step_ms, every = next(((ms, name) for limit, ms, name in _EDGE_UNITS if length <= limit), (WEEK_MS, "week"))
    unit = {None: "5 minutes", "hour": "hour", "day": "day", "week": "week"}[every]
    if isinstance(period, (CalendarPeriod, DatePeriod)) and every is not None:
        spans = step_spans(base, every)
        first, last = (spans[0].from_, spans[0].to), (spans[-1].from_, spans[-1].to)
        enough = len(spans) >= 2
    else:
        # a stretch cut from a rolling or explicit period is no calendar day: it is said by its length
        unit = {"day": "24 hours", "week": "7 days"}.get(every or "", unit)
        first, last = (base.from_, base.from_ + step_ms), (base.to - step_ms, base.to)
        enough = length >= 2 * step_ms
    if not enough:
        raise Refusal("period_mismatch", f"{base.label} is too short to tell its start from its end, one {unit} "
                                         "each.",
                      detail={"why": "too_short_for_start_and_end", "window": base.to_json()},
                      next_step="Compare with the period before ({kind: previous}) or ask the person.")
    label = _days_named(_without_now(base.label)) if isinstance(period, DatePeriod) else _without_now(base.label)
    kind = base.kind
    end = Window(kind=kind, label=f"the last {unit} of {label}", from_=last[0], to=last[1], timezone=base.timezone)
    start = Window(kind=kind, label=f"the first {unit} of {label}", from_=first[0], to=first[1],
                   timezone=base.timezone)
    return end, start


@dataclass(frozen=True)
class Compared:
    """Two windows read side by side: `first` answers `value`, `second` `compare_value`; `later_first` is True when the first window is later."""

    first: Window
    second: Window
    reading: str
    later_first: bool


def compared_windows(period: Any, compare: Any, *, timezone: str, now_ms: int) -> Compared:
    """The two windows of a comparison; the second is taken from the first when previous/start_to_end. Overlapping windows are refused, with non-overlapping comparisons offered instead."""
    period, compare = parse_period(period), parse_period(compare)
    # the days are taken first and the hours of each day after, so the period before keeps the same hours
    days = window_of(period.model_copy(update={"hours": None}) if getattr(period, "hours", None) else period,
                     timezone=timezone, now_ms=now_ms)
    base = with_hours(period, days, now_ms)
    if isinstance(compare, _TAKEN_FROM_ANOTHER) and not isinstance(period, _WINDOW_PERIODS):
        raise Refusal("malformed_request", f"{{kind: {compare.kind}}} is taken from a window; the newest sample is a "
                                           "point in time and has no period before it, nor a start and an end.",
                      next_step="Send a calendar, rolling or explicit period beside it.")
    if isinstance(compare, PreviousPeriod):
        second = with_hours(period, previous_window(period, days, compare.count), now_ms)
        return Compared(first=base, second=second, reading=f"{base.label}, against {second.label}",
                        later_first=True)
    if isinstance(compare, StartToEndPeriod):
        end, start = (with_hours(period, one, now_ms) for one in edge_windows(period, days))
        return Compared(first=end, second=start, reading=f"{end.label}, against {start.label}", later_first=True)
    second = window_of(compare, timezone=timezone, now_ms=now_ms, hours=True)
    if _windows_overlap(base, second):
        raise _overlap(period, compare, base, second)
    later_first = (base.from_, base.to) >= (second.from_, second.to)
    return Compared(first=base, second=second, reading=f"{base.label}, against {second.label}",
                    later_first=later_first)


def _windows_overlap(first: Window, second: Window) -> bool:
    """Two windows share a moment; with hours only the hours read count (day hours against night hours never do)."""
    if not (first.to > second.from_ and second.to > first.from_):
        return False
    return any(one.from_ < other.to and other.from_ < one.to
               for one in hour_spans(first) for other in hour_spans(second))


def _overlap(period: Any, compare: Any, first: Window, second: Window) -> Refusal:
    """Two overlapping windows can't be compared; offers each against its own predecessor, plus (when they end together and divide evenly) the shorter against the rest of the longer."""
    offers: list[dict[str, Any]] = []

    def offer(asked: Any, window: Window, count: int | None = None) -> None:
        try:
            before = previous_window(asked, window, count)
        except Refusal:
            return
        compare_json: dict[str, Any] = {"kind": "previous", **({"count": count} if count else {})}
        entry = {"period": asked.to_json(), "compare_period": compare_json,
                 "said": f"{window.label}, against {before.label}"}
        if entry not in offers:
            offers.append(entry)

    for asked, window in ((period, first), (compare, second)):
        if isinstance(asked, _WINDOW_PERIODS):
            offer(asked, window)
    (short, short_w), (long_, long_w) = sorted(((period, first), (compare, second)),
                                               key=lambda pair: pair[1].to - pair[1].from_)
    short_len = short_w.to - short_w.from_
    rest = short_w.from_ - long_w.from_
    if (isinstance(short, _WINDOW_PERIODS) and short_w.to == long_w.to and short_len > 0 and rest > 0
            and rest % short_len == 0 and rest // short_len > 1):
        offer(short, short_w, rest // short_len)
    return Refusal("period_mismatch", f"The two periods overlap ({first.label}; {second.label}), so neither can be "
                                      "compared against the other.",
                   detail={"why": "overlap", "sent": [period.to_json(), compare.to_json()], "offer": offers},
                   next_step="Ask the person which comparison they mean, naming the ones in detail.offer in their "
                             "words; do not pick one, and do not replace either period with another.")


#: Word sequences of a sentence that name a calendar period. English only; a catalog may pass a larger table.
CALENDAR_PHRASES: dict[tuple[str, ...], str] = {
    ("today",): "today",
    ("yesterday",): "yesterday",
    ("this", "week"): "this_week",
    ("last", "calendar", "week"): "last_week",
    ("previous", "calendar", "week"): "last_week",
    ("this", "month"): "this_month",
    ("last", "calendar", "month"): "last_month",
    ("previous", "calendar", "month"): "last_month",
    ("this", "hour"): "this_hour",
    ("previous", "hour"): "previous_hour",
    # XorMon's range picker: "Last Day" is yesterday, midnight to midnight ("Last 24h" counts back)
    ("last", "day"): "yesterday",
    ("previous", "day"): "yesterday",
}
#: Phrases read as XorMon's Last Day, the answer saying so, where the time phrase ends with them: "the last day we had
#: an alert" is no period, "the last day or two" is said loosely, "the last day of May" names a day of May.
_LAST_DAY = (("last", "day"), ("previous", "day"))
#: Bare words counting back unless 'calendar' is said beside them ('calendar last week', 'last week (calendar week)').
_BARE_CALENDAR: dict[tuple[str, ...], str] = {("last", "week"): "last_week", ("previous", "week"): "last_week",
                                              ("last", "month"): "last_month", ("previous", "month"): "last_month"}


def _calendar_beside(words: list[str], at: int, size: int) -> bool:
    return "calendar" in words[max(0, at - 2):at] + words[at + size:at + size + 3]


_SAME_HOURS = (("same", "hours"), ("same", "time"))


#: Shortest closed-list word where a single-letter slip is still read as that word; shorter words only tolerate a neighbour-letter swap.
_NEAR_MIN_LETTERS = 5


def near_word(word: str, target: str) -> bool:
    """The word is `target`, or a slip of the hand: two neighbouring letters swapped, or (target >= 5 letters) one letter added/dropped/changed. Only letter words are read this way."""
    if word == target:
        return True
    if not (word.isalpha() and target.isalpha()):
        return False
    if len(word) == len(target):
        differ = [at for at, (one, other) in enumerate(zip(word, target)) if one != other]
        if len(differ) == 2 and differ[1] == differ[0] + 1 and word[differ[0]] == target[differ[1]] \
                and word[differ[1]] == target[differ[0]]:
            return True
        return len(target) >= _NEAR_MIN_LETTERS and len(differ) == 1
    if len(target) < _NEAR_MIN_LETTERS or abs(len(word) - len(target)) != 1:
        return False
    longer, shorter = (word, target) if len(word) > len(target) else (target, word)
    return any(longer[:at] + longer[at + 1:] == shorter for at in range(len(longer)))


def said_at(words: list[str], phrase: tuple[str, ...]) -> list[int]:
    """Where a closed-list phrase starts in the sentence, matching each word exactly or with at most one slip (near_word)."""
    size = len(phrase)
    if not size:
        return []
    found = []
    for at in range(len(words) - size + 1):
        slips = 0
        for word, target in zip(words[at:at + size], phrase):
            if word == target:
                continue
            if not near_word(word, target):
                break
            slips += 1
        else:
            if slips <= 1:
                found.append(at)
    return found


def calendar_words_in(sentence: str | None, phrases: Mapping[tuple[str, ...], str] | None = None) -> list[str]:
    """The calendar words a sentence says, in the order they first appear, each once."""
    if not sentence:
        return []
    table = CALENDAR_PHRASES if phrases is None else phrases
    words = words_of(sentence)
    found: list[tuple[int, str]] = []
    for phrase, word in table.items():
        found += [(at, word) for at in said_at(words, tuple(phrase))
                  if tuple(phrase) not in _LAST_DAY or (words + [""])[at + 2] not in _LAST_DAY_NOT]
    for phrase, word in _BARE_CALENDAR.items():
        found += [(at, word) for at in said_at(words, phrase) if _calendar_beside(words, at, len(phrase))]
    if "yesterday" in words and any(positions(words, same) for same in _SAME_HOURS):
        found.append((words.index("yesterday"), "yesterday_same_hours"))
    ordered: dict[str, None] = {}
    for _at, word in sorted(found, key=lambda pair: pair[0]):
        ordered.setdefault(word, None)
    return list(ordered)


#: Phrases that count back from now, and the rolling period each names; "last day" is yesterday (XorMon's Last Day).
#: "last week" and "last month" count back as NG's range picker does; Monday to Sunday only when "calendar" is said.
ROLLING_PHRASES: dict[tuple[str, ...], str] = {
    ("most", "recent", "hour"): "lastHour",
    ("most", "recent", "week"): "lastWeek",
    ("most", "recent", "month"): "lastMonth",
    ("last", "hour"): "lastHour",
    ("past", "hour"): "lastHour",
    ("last", "60", "minutes"): "lastHour",
    ("past", "60", "minutes"): "lastHour",
    ("past", "day"): "lastDay",
    # recently, lately: the last 24 hours, said beside the answer
    ("recently",): "lastDay",
    ("lately",): "lastDay",
    ("recent", "days"): "lastDay",
    ("last", "24", "hours"): "lastDay",
    ("past", "24", "hours"): "lastDay",
    ("previous", "24", "hours"): "lastDay",
    ("last", "24h"): "lastDay",
    ("past", "24h"): "lastDay",
    ("last", "week"): "lastWeek",
    ("previous", "week"): "lastWeek",
    ("past", "week"): "lastWeek",
    ("last", "7", "days"): "lastWeek",
    ("past", "7", "days"): "lastWeek",
    ("last", "month"): "lastMonth",
    ("previous", "month"): "lastMonth",
    ("past", "month"): "lastMonth",
    ("last", "30", "days"): "lastMonth",
    ("past", "30", "days"): "lastMonth",
}
_ROLLING_SPOKEN = {"lastMinute": "the last minute", "lastHour": "the last hour", "lastDay": "the last 24 hours",
                   "lastWeek": "the last 7 days", "lastMonth": "the last 30 days"}
#: "last 5 hours"/"past three days": read only to know a period counts back; which one it is stays the model's reading.
_COUNT_LEADS = frozenset({"last", "past", "previous"})
_COUNT_WORDS = {"one": 1, "two": 2, "three": 3, "four": 4, "five": 5, "six": 6, "seven": 7, "eight": 8, "nine": 9,
                "ten": 10, "eleven": 11, "twelve": 12, "thirteen": 13, "fourteen": 14, "fifteen": 15, "sixteen": 16,
                "seventeen": 17, "eighteen": 18, "nineteen": 19, "twenty": 20, "thirty": 30, "forty": 40, "fifty": 50,
                "sixty": 60, "seventy": 70, "eighty": 80, "ninety": 90}
#: Tens a units word may follow ('forty-eight' reads as 'forty', 'eight').
_TENS_WORDS = frozenset({"twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"})
_COUNTED_UNITS = {"minute": "lastMinute", "minutes": "lastMinute", "min": "lastMinute", "mins": "lastMinute",
                  "hour": "lastHour", "hours": "lastHour", "hr": "lastHour", "hrs": "lastHour",
                  "day": "lastDay", "days": "lastDay", "week": "lastWeek", "weeks": "lastWeek",
                  "month": "lastMonth", "months": "lastMonth"}
#: A count written together with its unit ('12h', '7d', '30m'); 'm' is minutes, months are 'mo'.
_JOINED_COUNT = re.compile(r"^(\d{1,4})(m|min|mins|h|hr|hrs|d|w|mo)$")
_JOINED_UNITS = {"m": "lastMinute", "min": "lastMinute", "mins": "lastMinute", "h": "lastHour", "hr": "lastHour",
                 "hrs": "lastHour", "d": "lastDay", "w": "lastWeek", "mo": "lastMonth"}
#: Counts said without a number, read as one ('a few days' is 3 days); the answer says so.
_VAGUE_NUMBERS = {"few": 3, "couple": 2, "several": 3}
#: Units whose 'N ago' runs from that moment to now; 'N days ago' names that day.
_AGO_UNITS = frozenset({"minute", "minutes", "min", "mins", "hour", "hours", "hr", "hrs", "week", "weeks", "month",
                        "months"})
#: Phrases asking for the newest value; a bare "now" only counts as the sentence's last word (else it's usually "next").
LATEST_PHRASES: tuple[tuple[str, ...], ...] = (
    ("right", "now"), ("currently",), ("current",), ("at", "the", "moment"), ("at", "present"), ("latest",),
    ("newest",),
)
#: Phrases asking for a window step by step; "every day" beside a report is a schedule, not a step, and never reaches this check.
STEP_PHRASES: dict[tuple[str, ...], str] = {
    ("per", "hour"): "hour", ("each", "hour"): "hour", ("every", "hour"): "hour", ("by", "hour"): "hour",
    ("hour", "by", "hour"): "hour", ("hourly",): "hour",
    ("per", "day"): "day", ("each", "day"): "day", ("every", "day"): "day", ("by", "day"): "day",
    ("day", "by", "day"): "day", ("daily",): "day",
    ("per", "week"): "week", ("each", "week"): "week", ("every", "week"): "week", ("by", "week"): "week",
    ("week", "by", "week"): "week", ("weekly",): "week",
}
#: Words that name what is taken of a window or of each of its steps.
STATISTIC_WORDS: dict[str, str] = {
    "peak": "max", "peaks": "max", "maximum": "max", "maxima": "max", "max": "max", "highest": "max",
    "minimum": "min", "minima": "min", "min": "min", "lowest": "min",
    "average": "avg", "averages": "avg", "avg": "avg", "mean": "avg",
}
#: Time words this module doesn't turn into a period; their presence means the sentence isn't silent about time, so the model's own reading stands.
OTHER_TIME_WORDS = frozenset((
    "minute", "minutes", "hour", "hours", "hourly", "day", "days", "daily", "week", "weeks", "weekly", "weekend",
    "month", "months", "monthly", "year", "years", "yearly", "annual", "quarter", "since", "until", "till", "ago",
    "between", "morning", "afternoon", "evening", "night", "tonight", "overnight", "midnight", "noon", "today",
    "yesterday", "tomorrow", "now", "recent", "recently", "lately", "earlier", "period", "window", "history",
    "historical", "trend", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday", "sunday", "january",
    "february", "march", "april", "june", "july", "august", "september", "october", "november", "december", "jan",
    "feb", "mar", "apr", "jun", "jul", "aug", "sep", "sept", "oct", "nov", "dec", "24h", "7d", "30d", "1h",
))


def _in_order(found: list[tuple[int, Any]]) -> list[Any]:
    ordered: dict[Any, None] = {}
    for _at, value in sorted(found, key=lambda pair: pair[0]):
        ordered.setdefault(value, None)
    return list(ordered)


def _plural_slip(words: list[str], at: int, phrase: tuple[str, ...]) -> bool:
    # 'the last months' counts no number of months: a slip onto the plural is no single unit
    return any(words[at + index] == target + "s" for index, target in enumerate(phrase) if target in _COUNTED_UNITS)


def rolling_words_in(sentence: str | None) -> list[str]:
    """The rolling periods a sentence names, in the order they first appear, each once."""
    words = words_of(sentence)
    found: list[tuple[int, str]] = []
    for phrase, word in ROLLING_PHRASES.items():
        found += [(at, word) for at in said_at(words, phrase) if not _plural_slip(words, at, phrase)
                  and (phrase not in _BARE_CALENDAR or not _calendar_beside(words, at, len(phrase)))]
    return _in_order(found)


def _count_of(word: str) -> int | None:
    if word.isdigit() and word.isascii():
        return int(word) if 1 <= int(word) <= MAX_COUNT else None
    return _COUNT_WORDS.get(word)


def _counted_at(words: list[str], at: int) -> tuple[str, int] | None:
    """The unit and count after a lead word: '5 hours', 'forty-eight hours', '12h', 'few days' (3)."""
    after = words[at + 1:at + 4] + ["", "", ""]
    joined = _JOINED_COUNT.match(after[0])
    if joined:
        count = int(joined.group(1))
        return (_JOINED_UNITS[joined.group(2)], count) if 1 <= count <= MAX_COUNT else None
    if after[0] in _VAGUE_NUMBERS:
        unit = after[2] if after[0] == "couple" and after[1] == "of" else after[1]
        return (_COUNTED_UNITS[unit], _VAGUE_NUMBERS[after[0]]) if unit in _COUNTED_UNITS else None
    count, unit = _count_of(after[0]), _COUNTED_UNITS.get(after[1])
    if after[0] in _TENS_WORDS and 0 < _COUNT_WORDS.get(after[1], 0) < 10:
        count, unit = _COUNT_WORDS[after[0]] + _COUNT_WORDS[after[1]], _COUNTED_UNITS.get(after[2])
    return (unit, count) if count and unit else None


def counted_periods_in(sentence: str | None) -> list[tuple[str, int]]:
    """The units a sentence counts back from now ("the last 5 hours" -> ("lastHour", 5)), in order, each once."""
    words = words_of(sentence)
    found: list[tuple[int, tuple[str, int]]] = []
    for at in range(len(words) - 1):
        counted = _counted_at(words, at) if words[at] in _COUNT_LEADS else _ago_at(words, at)
        if counted:
            found.append((at, counted))
    return _in_order(found)


def _ago_at(words: list[str], at: int) -> tuple[str, int] | None:
    """'2 hours ago', 'a week ago': from that moment to now."""
    word, unit, ago = (words + ["", "", ""])[at:at + 3]
    count = 1 if word in ("a", "an") else _count_of(word)
    return (_COUNTED_UNITS[unit], count) if ago == "ago" and unit in _AGO_UNITS and count else None


def steps_in(sentence: str | None) -> list[str]:
    """The steps a sentence asks for ("per day", "hourly"), in order, each once."""
    words = words_of(sentence)
    found: list[tuple[int, str]] = []
    for phrase, every in STEP_PHRASES.items():
        found += [(at, every) for at in said_at(words, phrase)]
    return _in_order(found)


#: Minimum length before a single-letter slip is read; shorter words already lie one letter from another word, so only a swap counts.
SLIP_LETTERS = 7


def slipped_word(word: str, target: str) -> bool:
    """near_word for a word embedded among others: exact match, a letter swap, or (target >= SLIP_LETTERS) one slip that can't land on another word."""
    if len(target) >= SLIP_LETTERS:
        return near_word(word, target)
    return len(word) == len(target) and sorted(word) == sorted(target) and near_word(word, target)


def statistic_word(word: str) -> str | None:
    """The statistic a word names, exact or with a slip that can't land on another word (slipped_word); None when it names none."""
    if word in STATISTIC_WORDS:
        return STATISTIC_WORDS[word]
    return next((statistic for target, statistic in STATISTIC_WORDS.items() if slipped_word(word, target)), None)


def statistics_in(sentence: str | None) -> list[str]:
    """What the sentence asks to take (max/min/avg), in order, each once; a slipped word is read via statistic_word."""
    words = words_of(sentence)
    found = [(at, statistic_word(word)) for at, word in enumerate(words)]
    return _in_order([(at, statistic) for at, statistic in found if statistic is not None])


def says_latest(sentence: str | None) -> bool:
    """True when the sentence asks for the newest value ("right now", "currently", "the latest")."""
    words = words_of(sentence)
    if words and words[-1] == "now":
        return True
    # 'the most recent' is the newest value; 'the most recent week' counts back
    if any((words + [""])[at + 2] not in _LOOSE_UNITS for at in positions(words, ("most", "recent"))):
        return True
    return any(positions(words, phrase) for phrase in LATEST_PHRASES)


#: Words leading a period said loosely ('last night', 'this morning', 'past few days', 'the other day').
_LOOSE_LEADS = frozenset({"last", "past", "previous", "this", "these", "recent", "other"})
#: Parts of a day and the weekend, which 'the' leads too ('over the weekend').
_DAY_PARTS = frozenset({"night", "nights", "weekend", "weekends", "morning", "mornings", "afternoon", "afternoons",
                        "evening", "evenings"})
_LOOSE_UNITS = frozenset(_COUNTED_UNITS) | _DAY_PARTS | {"year", "years", "quarter", "quarters"}
#: Counts no number is read from ('a few days', 'a couple of hours').
_VAGUE_COUNTS = frozenset({"few", "couple", "several", "many"})
#: Words saying a period loosely on their own.
_LOOSE_WORDS = frozenset({"tonight", "overnight", "recently", "lately", "recent"})
#: Words bounding a period by a time the reader does not place ('since 10:00', 'until noon').
_LOOSE_BOUNDS = frozenset({"since", "until", "till"})
#: Words that may follow a time; any other word makes 'the night shift' or 'the morning report' a name.
_AFTER_TIME = frozenset({"", "and", "or", "for", "of", "on", "in", "at", "with", "by", "to", "from", "what", "which",
                         "how", "when", "where", "who", "compared", "versus", "vs", "against", "than", "between",
                         "since", "until", "till", "before", "after", "around", "during", "while", "is", "was", "were",
                         "the", "please", "so", "then"})
_YEAR_LEADS = frozenset({"in", "during", "since", "throughout"})
#: Words that end the time phrase after 'last day'; a relative clause ('which', 'when', 'the alert fired') goes on.
_LAST_DAY_ENDS = _AFTER_TIME - {"which", "when", "where", "who", "the", "or", "of"}
#: Words after 'last day' that make it no period: a relative clause or 'of' ('the last day we had an alert').
_LAST_DAY_NOT = frozenset({"of", "or", "which", "when", "where", "who", "that", "we", "i", "you", "they", "he",
                           "she", "it", "there"})
#: Words a year after them describes an object with ('bought in 2025'), never the window of the read.
_DESCRIBED_IN = frozenset({"created", "bought", "installed", "added", "purchased", "deployed", "built", "acquired",
                           "provisioned", "commissioned", "manufactured", "released", "introduced", "made", "use"})
#: Words leading a clock time ('at 3 pm', 'between 2 and 4 pm', 'after midnight'); placing it is the model's.
_CLOCK_LEADS = frozenset({"at", "after", "before", "around", "by", "between", "from"})
_CLOCK_WORDS = frozenset({"noon", "midnight"})
_CLOCK_MARKS = frozenset({"am", "pm", "h", "oclock", "o'clock"})
#: A time written with a colon ('14:30'); '1.25' is a number.
_COLON_TIME = re.compile(r"(?<![\w.:])(\d{1,2}):(\d{2})(?![\w:])")


def _as_written(sentence: str, words: list[str]) -> str:
    """The words as the sentence writes them ('since 10:00'), else as read."""
    pattern = r"\W+".join(re.escape(word) for word in words)
    found = re.search(rf"(?<!\w){pattern}(?!\w)", sentence, flags=re.IGNORECASE)
    return found.group(0) if found else " ".join(words)


def _loose_end(words: list[str], at: int) -> int | None:
    """Where a loose phrase led by words[at] ends: a lead, a vague count and a unit; 'the' before a part of a day."""
    lead = words[at]
    if lead not in _LOOSE_LEADS and lead != "the":
        return None
    end = at + 1
    if lead != "the" and end < len(words) and words[end] in _VAGUE_COUNTS:
        end += 2 if end + 1 < len(words) and words[end + 1] == "of" else 1
    unit = (words + [""])[end]
    after = (words + ["", ""])[end + 1]
    if unit in _DAY_PARTS:
        # 'last night's IOPS' is a time; 'the night shift' names something
        return end + 1 if lead != "the" or after in _AFTER_TIME else None
    if unit == "day" and lead in ("last", "previous") and end == at + 1 and after in _LAST_DAY_NOT - {"or"}:
        return None  # 'the last day we had an alert' asks for a day, it names no period
    if after == "or" and _count_of((words + ["", "", ""])[end + 2]):
        return end + 3  # 'the last day or two
    if lead != "the" and unit in _LOOSE_UNITS:
        return end + 1
    return None


def _clock_at(words: list[str], at: int, clocks: set[tuple[str, str]]) -> int | None:
    """Where a clock time starting at words[at] ends: 'noon', '3 pm', '14:30' written with a colon; a bare number
    or '1.25' is none."""
    word, after, mark = (words + ["", "", ""])[at:at + 3]
    if word in _CLOCK_WORDS:
        return at + 1
    if not (word.isdigit() and int(word) <= 24):
        return None
    if (word, after) in clocks:
        return at + 3 if mark in _CLOCK_MARKS else at + 2
    return at + 2 if after in _CLOCK_MARKS else None


def _clock_end(words: list[str], at: int, clocks: set[tuple[str, str]]) -> int | None:
    """Where a clock phrase led by words[at] ends: 'at 3 pm', 'after midnight', 'between 2 and 4 pm'."""
    if words[at] not in _CLOCK_LEADS:
        return None
    end = _clock_at(words, at + 1, clocks)
    if words[at] in ("between", "from"):
        bare = at + 2 if at + 1 < len(words) and words[at + 1].isdigit() and int(words[at + 1]) <= 24 else None
        first = end or bare
        if first is not None and first < len(words) and words[first] in ("and", "to", "until", "till"):
            return _clock_at(words, first + 1, clocks) or end
    return end


def _bound_end(words: list[str], at: int, clocks: set[tuple[str, str]]) -> int | None:
    """Where 'since'/'until' and its time end ('since 10:00', 'until noon', 'since 2019'); before any other word
    ('since vsp-a is unreachable') it bounds no period."""
    if words[at] not in _LOOSE_BOUNDS:
        return None
    clock = _clock_at(words, at + 1, clocks)
    after = (words + [""])[at + 1]
    day = after[:1].isdigit() or after in WEEKDAY_WORDS or after in _MONTH_WORDS or after in ("today", "yesterday")
    return clock if clock is not None else (at + 2 if day else None)


def loose_periods_in(sentence: str | None) -> tuple[str, ...]:
    """The period phrases of a sentence no window is read from, as written: 'last day', 'last night', 'the
    weekend', 'past few days', '2 hours ago', 'since 10:00', 'in 2025', 'recently'. The answer states the window
    used."""
    words = words_of(sentence)
    clocks = {(hours, minutes) for hours, minutes in _COLON_TIME.findall(sentence or "")}
    found: list[tuple[int, int]] = []
    for at in range(len(words)):
        if found and at < found[-1][1]:
            continue
        end = _loose_end(words, at)
        if end is not None:
            start = at - 1 if at and words[at - 1] == "the" and words[at] != "the" else at
            found.append((start, end))
        elif at + 2 < len(words) and words[at + 2] == "ago" and words[at + 1] in _LOOSE_UNITS \
                and (words[at] in ("a", "an") or _count_of(words[at])):
            found.append((at, at + 3))
        elif (bound := _clock_end(words, at, clocks) or _bound_end(words, at, clocks)) is not None:
            found.append((at, bound))
        elif words[at] in _YEAR_LEADS and _year_of((words + [""])[at + 1]) is not None \
                and (words + ["", ""])[at + 2] in _AFTER_TIME and (at == 0 or words[at - 1] not in _DESCRIBED_IN):
            found.append((at, at + 2))
        elif words[at] in _LOOSE_WORDS:
            found.append((at, at + 1))
    return tuple(dict.fromkeys(_as_written(sentence or "", words[start:end]) for start, end in found))


#: Month words; an abbreviation or 'may' names a month only next to a day number.
_MONTH_WORDS: dict[str, int] = {
    "january": 1, "jan": 1, "february": 2, "feb": 2, "march": 3, "mar": 3, "april": 4, "apr": 4, "may": 5,
    "june": 6, "jun": 6, "july": 7, "jul": 7, "august": 8, "aug": 8, "september": 9, "sep": 9, "sept": 9,
    "october": 10, "oct": 10, "november": 11, "nov": 11, "december": 12, "dec": 12,
}
#: Month names that name a whole month on their own.
_WHOLE_MONTHS = frozenset({"january", "february", "march", "april", "june", "july", "august", "september",
                           "october", "november", "december"})
WEEKDAY_WORDS: dict[str, int] = {"monday": 0, "tuesday": 1, "wednesday": 2, "thursday": 3, "friday": 4,
                                 "saturday": 5, "sunday": 6}
_ORDINAL_ENDINGS = ("st", "nd", "rd", "th")
_LAST_WORDS = frozenset({"last", "previous"})
#: Words joining the first and the last day of a range; 'and' joins them only after 'between'.
_RANGE_JOINS = frozenset({"to", "through", "thru", "until", "till"})
#: Phrases saying a period runs up to now; 'since' says it too.
_OPEN_END = (("so", "far"), ("until", "now"), ("till", "now"), ("up", "to", "now"))
#: Words after a number that make it a clock time or a length rather than a day ('from Sep 20 until 12 noon').
_NOT_A_DAY_AFTER = frozenset({"am", "pm", "h", "hr", "hrs", "hour", "hours", "min", "mins", "minute", "minutes",
                              "o'clock", "oclock", "noon", "midnight", "sec", "seconds"})
#: Words that may stand between 'since' and its day ('since the 20th of May').
_SINCE_FILLERS = frozenset({"the", "on"})
_YEARS = (1971, 2100)
#: How far back a date without a year is looked for: a 29 February may be years back.
_YEARS_BACK = 8


@dataclass(frozen=True)
class NamedDay:
    """A day, days or a month the sentence names, before a calendar places it (named_day_spans).
    month+day is a date, month alone a whole month (year 0: the latest not after today); weekday 0 is Monday;
    back counts days before today; since runs it through today; through is the last day of a range."""

    month: int = 0
    day: int = 0
    year: int = 0
    weekday: int | None = None
    last: bool = False
    back: int | None = None
    since: bool = False
    through: NamedDay | None = None
    #: A span placed by today: last_weekend, this_weekend, this_year, last_year, this_quarter, last_quarter, or year.
    span: str | None = None


def _day_number(word: str) -> int | None:
    """A day of the month as a number, with or without its ordinal ending (20, 20th, 1st)."""
    digits = next((word[: -len(end)] for end in _ORDINAL_ENDINGS if word.endswith(end)), word)
    if not (digits.isascii() and digits.isdigit() and 1 <= len(digits) <= 2):
        return None
    return int(digits) if 1 <= int(digits) <= 31 else None


def _small_number(word: str, high: int) -> int | None:
    if not (word.isascii() and word.isdigit() and 1 <= len(word) <= 2):
        return None
    return int(word) if 1 <= int(word) <= high else None


def _year_of(word: str) -> int | None:
    if len(word) == 4 and word.isascii() and word.isdigit() and _YEARS[0] <= int(word) <= _YEARS[1]:
        return int(word)
    return None


def _can_be(month: int, day: int, year: int) -> bool:
    """True when the day exists in that month; without a year, in a leap year."""
    try:
        date(year or 2024, month, day)
    except ValueError:
        return False
    return True


def _date_part(word: str) -> bool:
    return word in _MONTH_WORDS or word in WEEKDAY_WORDS or _day_number(word) is not None \
        or _year_of(word) is not None


def _name_words(sentence: str | None) -> set[int]:
    """Word positions inside a hyphenated name that holds a non-date part ('aug-20-srv'): such a word names an
    object, not a day, while '2026-09-20' or '20-Sep' stay dates."""
    out: set[int] = set()
    at = 0
    for parts in compound_words(sentence):
        if len(parts) > 1 and not all(_date_part(part) for part in parts):
            out.update(range(at, at + len(parts)))
        at += len(parts)
    return out


class _DayReader:
    """Reads the named days of a sentence's words, each word at most once."""

    def __init__(self, words: list[str], names: set[int] | None = None) -> None:
        self.words = words
        self.used: set[int] = set(names or ())
        self.found: list[tuple[int, int, NamedDay]] = []
        #: Spans read by a set rule, with the words that said them (the answer says how each was read).
        self.stated: list[tuple[NamedDay, list[str]]] = []

    def word(self, at: int) -> str:
        return self.words[at] if 0 <= at < len(self.words) else ""

    def free(self, at: int) -> bool:
        return 0 <= at < len(self.words) and at not in self.used

    def take(self, start: int, end: int, day: NamedDay) -> None:
        self.found.append((start, end, day))
        self.used.update(range(start, end))

    def iso_dates(self) -> None:
        # words_of splits '2026-09-20' into three words
        for at in range(len(self.words) - 2):
            year, month = _year_of(self.words[at]), _small_number(self.words[at + 1], 12)
            day = _small_number(self.words[at + 2], 31)
            if year and month and day and all(self.free(at + i) for i in range(3)) and _can_be(month, day, year):
                self.take(at, at + 3, NamedDay(month=month, day=day, year=year))

    def month_dates(self) -> None:
        for at, word in enumerate(self.words):
            month = _MONTH_WORDS.get(word)
            if month is None or not self.free(at):
                continue
            after = _day_number(self.word(at + 1)) if self.free(at + 1) else None
            of = self.word(at - 1) == "of"
            before_at = at - 2 if of else at - 1
            before = _day_number(self.word(before_at)) if self.free(before_at) else None
            # a number on both sides: the one after is the day, unless the one before says 'of' or an ordinal
            if before is not None and (after is None or of or not self.word(before_at).isdigit()):
                start, end, number = before_at, at + 1, before
            elif after is not None:
                start, end, number = at, at + 2, after
            else:
                if word in _WHOLE_MONTHS:
                    self._whole_month(at, month)
                continue
            year = (_year_of(self.word(end)) if self.free(end) else None) or 0
            if _can_be(month, number, year):
                self.take(start, end + (1 if year else 0), NamedDay(month=month, day=number, year=year))

    def _whole_month(self, at: int, month: int) -> None:
        year = (_year_of(self.word(at + 1)) if self.free(at + 1) else None) or 0
        last = not year and self.word(at - 1) in _LAST_WORDS and self.free(at - 1)
        self.take(at - 1 if last else at, at + 2 if year else at + 1, NamedDay(month=month, year=year, last=last))

    def weekdays(self) -> None:
        for at, word in enumerate(self.words):
            weekday = WEEKDAY_WORDS.get(word)
            # 'next Monday' has not come yet: no day to read
            if weekday is None or not self.free(at) or self.word(at - 1) == "next":
                continue
            last = self.word(at - 1) in _LAST_WORDS and self.free(at - 1)
            self.take(at - 1 if last else at, at + 1, NamedDay(weekday=weekday, last=last))

    def days_back(self) -> None:
        for at in positions(self.words, ("day", "before", "yesterday")):
            if all(self.free(at + i) for i in range(3)):
                self.take(at, at + 3, NamedDay(back=2))
        for at in range(len(self.words) - 2):
            if self.words[at + 1] in ("day", "days") and self.words[at + 2] == "ago" and self.free(at):
                count = 1 if self.words[at] in ("a", "one") else _count_of(self.words[at])
                if count:
                    self.take(at, at + 3, NamedDay(back=count))

    def last_days_of(self) -> None:
        """'the last day of September' is that one day (the 30th), the latest not after today without a year."""
        for at in positions(self.words, ("last", "day", "of")):
            month = _MONTH_WORDS.get(self.word(at + 3))
            if month is None or not all(self.free(at + i) for i in range(4)):
                continue
            year = (_year_of(self.word(at + 4)) if self.free(at + 4) else None) or 0
            self.take(at, at + (5 if year else 4), NamedDay(month=month, year=year, span="last_day_of"))

    def spans(self) -> None:
        """A weekend, a year or a quarter read as its days: 'last weekend', 'this year', 'in 2025', 'last quarter'."""
        for at, word in enumerate(self.words):
            lead = self.word(at - 1)
            if not self.free(at) or self.word(at + 1) not in _AFTER_TIME:
                continue
            if word == "weekend" and lead in _WEEKEND_LEADS and self.free(at - 1):
                self._span(at - 1, at + 1, NamedDay(span="this_weekend" if lead == "this" else "last_weekend"))
            elif word in ("year", "quarter") and lead in ("this", "last", "previous") and self.free(at - 1):
                self._span(at - 1, at + 1, NamedDay(span=f"{'this' if lead == 'this' else 'last'}_{word}"))
            elif _year_of(word) is not None and lead in _YEAR_LEADS and self.word(at - 2) not in _DESCRIBED_IN:
                self._span(at, at + 1, NamedDay(span="year", year=int(word), since=lead == "since"), at - 1)

    def _span(self, start: int, end: int, day: NamedDay, said_from: int | None = None) -> None:
        self.take(start, end, day)
        self.stated.append((day, self.words[start if said_from is None else said_from:end]))

    def _joined(self, gap: list[str], start: int) -> bool:
        return (len(gap) == 1 and gap[0] in _RANGE_JOINS) or gap == ["up", "to"] \
            or (gap == ["and"] and self.word(start - 1) == "between")

    def bare_range_ends(self) -> None:
        """A bare day number across a range join from a date takes its month: 'Sep 21 to 23', 'between 21 and 23
        Sep'."""
        for start, end, day in list(self.found):
            if not day.day:
                continue
            ahead = _day_number(self.word(end + 1)) if self.free(end + 1) else None
            after_it = self.word(end + 2)
            if ahead and ahead > day.day and self._joined([self.word(end)], start) \
                    and after_it not in _NOT_A_DAY_AFTER and not after_it.isdigit():
                self.take(end + 1, end + 2, replace(day, day=ahead))
            behind = _day_number(self.word(start - 2)) if self.free(start - 2) else None
            if behind and behind < day.day and self._joined([self.word(start - 1)], start - 2):
                self.take(start - 2, start - 1, replace(day, day=behind))

    def read(self) -> tuple[NamedDay, ...]:
        self.iso_dates()
        self.last_days_of()
        self.month_dates()
        self.weekdays()
        self.days_back()
        self.spans()
        self.bare_range_ends()
        # 'today' and 'yesterday' are calendar words; they count here only as a range end or after 'since'
        soft = [(at, at + 1, NamedDay(back=1 if word == "yesterday" else 0), False)
                for at, word in enumerate(self.words) if word in ("today", "yesterday") and self.free(at)]
        items = sorted([(start, end, day, True) for start, end, day in self.found] + soft, key=lambda item: item[0])
        out: list[NamedDay] = []
        at = 0
        while at < len(items):
            start, end, day, hard = items[at]
            if at + 1 < len(items) and self._joined(self.words[end:items[at + 1][0]], start):
                out.append(replace(day, through=items[at + 1][2]))
                at += 2
                continue
            lead = start - 1
            while self.word(lead) in _SINCE_FILLERS:
                lead -= 1
            if self.word(lead) == "since":
                out.append(replace(day, since=True))
            elif hard:
                out.append(day)
                # 'from Monday' alone may mean that day or since it
                if self.word(lead) == "from":
                    out.append(replace(day, since=True))
            at += 1
        return tuple(out)


def named_days_in(sentence: str | None) -> tuple[NamedDay, ...]:
    """The days, ranges of days and months a sentence names, in order: 'on September 20', '2026-09-20', 'last
    Monday', 'between Sep 21 and Sep 23', 'since Monday', 'in August', 'the day before yesterday', '3 days ago',
    'last weekend', 'this year', 'in 2025', 'last quarter'."""
    return _days_read(sentence)[0]


def _days_read(sentence: str | None) -> tuple[tuple[NamedDay, ...], list[tuple[NamedDay, list[str]]]]:
    words = words_of(sentence)
    names = _name_words(sentence)
    # both tokenizers split the same way; if they ever differ, nothing is masked rather than the wrong words
    reader = _DayReader(words, names if sum(map(len, compound_words(sentence))) == len(words) else set())
    return reader.read(), reader.stated


def _month_span(year: int, month: int, today: date) -> tuple[date, date]:
    first = date(year, month, 1)
    last = date(year + month // 12, month % 12 + 1, 1) - timedelta(days=1)
    return first, (min(last, today) if first <= today else last)


#: Words before 'weekend' that make it the last complete one, or this one ('this').
_WEEKEND_LEADS = frozenset({"this", "last", "previous", "past", "the"})


def _month_last(year: int, month: int) -> date:
    return date(year + month // 12, month % 12 + 1, 1) - timedelta(days=1)


def _span_days(span: str, year: int, today: date) -> tuple[date, date]:
    """The days of a weekend (Saturday and Sunday), a calendar year or a quarter, placed by today; one running ends
    today; a weekend not come yet is the last complete one."""
    if span == "year":
        first, last = date(year, 1, 1), date(year, 12, 31)
        return first, (min(last, today) if first <= today else last)
    if span.startswith("last_day_of_"):
        month = int(span.rsplit("_", 1)[1])
        held = year or (today.year if _month_last(today.year, month) <= today else today.year - 1)
        return (_month_last(held, month),) * 2
    if span in ("this_year", "last_year"):
        held = today.year - (span == "last_year")
        return date(held, 1, 1), (today if span == "this_year" else date(held, 12, 31))
    if span in ("this_quarter", "last_quarter"):
        start = date(today.year, 3 * ((today.month - 1) // 3) + 1, 1)
        if span == "this_quarter":
            return start, today
        end = start - timedelta(days=1)
        return date(end.year, 3 * ((end.month - 1) // 3) + 1, 1), end
    if span == "this_weekend" and today.weekday() >= 5:
        return today - timedelta(days=today.weekday() - 5), today
    sunday = today - timedelta(days=(today.weekday() - 6) % 7 or 7)
    return sunday - timedelta(days=1), sunday


def _spans_of(day: NamedDay, today: date, not_after: date) -> list[tuple[date, date]]:
    """Where one named day falls, the latest first; without a year, never after `not_after`."""
    if day.span is not None:
        span = f"last_day_of_{day.month}" if day.span == "last_day_of" else day.span
        return [_span_days(span, day.year, today)]
    if day.back is not None:
        one = today - timedelta(days=day.back)
        return [(one, one)]
    if day.weekday is not None:
        one = not_after - timedelta(days=(not_after.weekday() - day.weekday) % 7)
        week = timedelta(days=7)
        return [(one, one)] + ([(one - week, one - week)] if day.last else [])
    if not day.day:
        year = day.year or (not_after.year if day.month <= not_after.month else not_after.year - 1)
        return [_month_span(year, day.month, today)] + ([_month_span(year - 1, day.month, today)] if day.last else [])
    for year in ([day.year] if day.year else range(not_after.year, not_after.year - _YEARS_BACK, -1)):
        try:
            one = date(year, day.month, day.day)
        except ValueError:
            continue
        if day.year or one <= not_after:
            return [(one, one)]
    return []


def _named_spans(day: NamedDay, today: date) -> list[tuple[date, date]]:
    if day.through is not None:
        ends = _spans_of(day.through, today, today)
        starts = _spans_of(replace(day, through=None), today, ends[0][0]) if ends else []
        if starts and starts[0][0] <= ends[0][1]:
            return [(starts[0][0], ends[0][1])]
        return _spans_of(replace(day, through=None), today, today) + ends
    spans = _spans_of(day, today, today)
    if day.since:
        return [(first, max(first, today)) for first, _last in spans]
    return spans


def named_day_spans(said: Said, today: date) -> list[tuple[date, date]]:
    """The named days of a sentence as (first, last) local days, placed in the calendar of `today`: a date without
    a year is the latest one not after today, a weekday too (after 'last' also the one before), a month runs to its
    last day or today, 'since X' runs through today, a range from its first day to its last."""
    out: list[tuple[date, date]] = []
    for day in said.days:
        out += [span for span in _named_spans(day, today) if span not in out]
    return out


def _date_offer(first: date, last: date) -> dict[str, Any]:
    return {"kind": "date", "date": first.isoformat(), **({"through": last.isoformat()} if last != first else {})}


def day_offers(said: Said, today: date) -> list[dict[str, Any]]:
    """The named days of a sentence as periods to send: one per day or range, each once."""
    out: list[dict[str, Any]] = []
    for first, last in named_day_spans(said, today):
        offer = _date_offer(first, last)
        if offer not in out:
            out.append(offer)
    return out


def _span_words(first: date, last: date, year: int) -> str:
    return day_words(first, year) if first == last else f"{day_words(first, year)} to {day_words(last, year)}"


@dataclass(frozen=True)
class Stated:
    """A period phrase read by a set rule ('a few' is 3, 'last night' 18:00 to 06:00, 'last day' yesterday), said
    beside the answer with what it was read as. kind back: value is the length counted back; days: the NamedDay;
    part: night, tonight, morning, afternoon or evening; last_day: XorMon's Last Day."""

    phrase: str
    kind: Literal["back", "days", "part", "last_day"]
    value: Any = None
    why: str | None = None


@dataclass(frozen=True)
class Said:
    """What a sentence says about time: named periods, counted-back units, named days, step and its statistic, and whether it uses other time words too."""

    calendar: tuple[str, ...] = ()
    rolling: tuple[str, ...] = ()
    latest: bool = False
    other_time_words: bool = False
    counted: tuple[tuple[str, int], ...] = ()
    steps: tuple[str, ...] = ()
    statistics: tuple[str, ...] = ()
    days: tuple[NamedDay, ...] = ()
    #: The sentence runs its period up to now ('since', 'so far', 'until now').
    open_end: bool = False
    #: Period phrases no window is read from ('the other day', 'since 10:00'), when the sentence names no window.
    loose: tuple[str, ...] = ()
    #: Phrases read by a set rule, said beside the answer with what they were read as (Stated).
    stated: tuple[Stated, ...] = ()

    @property
    def parts(self) -> tuple[str, ...]:
        """The parts of a day the sentence says, each read as its hours ('last night', 'this morning')."""
        return tuple(str(one.value) for one in self.stated if one.kind == "part")

    @property
    def windows(self) -> list[dict[str, Any]]:
        """The windows named as periods (JSON), calendar first then counted-back, each length once."""
        out: list[dict[str, Any]] = [{"kind": "calendar", "calendar": word} for word in self.calendar]
        seen: set[int] = set()
        for word, count in [(word, 1) for word in self.rolling] + list(self.counted):
            length = ROLLING_MS[word] * count
            if length in seen:
                continue
            seen.add(length)
            out.append({"kind": "rolling", "rolling": word, **({"count": count} if count > 1 else {})})
        return out

    @property
    def lengths_back(self) -> frozenset[int]:
        """How long the counted-back periods are, in milliseconds."""
        return frozenset([ROLLING_MS[word] for word in self.rolling]
                         + [ROLLING_MS[word] * count for word, count in self.counted])

    @property
    def names_window(self) -> bool:
        """A named period or point; a resolution alone does not choose a window."""
        return bool(self.calendar or self.rolling or self.latest or self.counted or self.days or self.parts)

    @property
    def silent(self) -> bool:
        """Nothing about time at all: no period named, no other word of time."""
        return not (self.calendar or self.rolling or self.latest or self.other_time_words or self.counted
                    or self.steps or self.days or self.loose or self.stated)

    def spoken(self) -> str:
        return ", ".join([word.replace("_", " ") for word in self.calendar] + self.spoken_back())

    def spoken_back(self) -> list[str]:
        """The periods counting back from now, as the sentence says them, each length once."""
        out: list[str] = []
        for window in self.windows:
            if window["kind"] != "rolling":
                continue
            count = window.get("count", 1)
            if count == 1:
                out.append(_ROLLING_SPOKEN[window["rolling"]])
            else:
                out.append(f"the last {count} {_ROLLING_UNITS[window['rolling']][1]}")
        return out


def _before_yesterday_only(words: list[str]) -> bool:
    """Every 'yesterday' of the sentence is part of 'the day before yesterday', which is another day."""
    said = {at for at, word in enumerate(words) if near_word(word, "yesterday")}
    return bool(said) and said <= {at + 2 for at in positions(words, ("day", "before", "yesterday"))}


def periods_said(sentence: str | None, phrases: Mapping[tuple[str, ...], str] | None = None) -> Said:
    """What the sentence says about time (see Said)."""
    words = words_of(sentence)
    calendar = tuple(word for word in calendar_words_in(sentence, phrases)
                     if word != "yesterday" or not _before_yesterday_only(words))
    rolling = tuple(rolling_words_in(sentence))
    latest = says_latest(sentence)
    other = any(word in OTHER_TIME_WORDS for word in words)
    open_end = "since" in words or any(positions(words, phrase) for phrase in _OPEN_END)
    days, spans = _days_read(sentence)
    written = sentence or ""
    stated = (_stated_back(written, words) + _stated_parts(written, words)
              + [Stated(_as_written(written, said), "days", day) for day, said in spans])
    if "yesterday" in calendar and "yesterday" not in words:
        stated += [Stated(_as_written(written, _with_the(words, at, at + 2)), "last_day") for phrase in _LAST_DAY
                   for at in said_at(words, phrase) if (words + ["", ""])[at + 2] != "of"][:1]
    said = Said(calendar=calendar, rolling=rolling, latest=latest, other_time_words=other,
                counted=tuple(counted_periods_in(sentence)), steps=tuple(steps_in(sentence)),
                statistics=tuple(statistics_in(sentence)), days=days, open_end=open_end, stated=tuple(stated))
    return said if said.names_window else replace(said, loose=loose_periods_in(sentence))


def _with_the(words: list[str], start: int, end: int) -> list[str]:
    """The words of a phrase with the 'the' before it ('the last few days')."""
    return words[start - 1 if start and words[start - 1] == "the" else start:end]


def _stated_back(sentence: str, words: list[str]) -> list[Stated]:
    """Lengths counted back by a set rule: 'a few/several' (3), 'a couple' (2), '2 hours ago', 'recently', '30m'."""
    out: list[Stated] = []
    for at, word in enumerate(words):
        counted = _counted_at(words, at) if word in _COUNT_LEADS else None
        after = (words + ["", "", ""])[at + 1:at + 4]
        if counted and after[0] in _VAGUE_NUMBERS:
            end = at + (4 if after[0] == "couple" and after[1] == "of" else 3)
            vague = ("a " if after[0] != "several" else "") + f"{after[0]} = {_VAGUE_NUMBERS[after[0]]}"
            out.append(Stated(_as_written(sentence, _with_the(words, at, end)), "back",
                              ROLLING_MS[counted[0]] * counted[1], vague))
        elif counted and _JOINED_COUNT.match(after[0]) and after[0].endswith("m") and not after[0].endswith("mo"):
            out.append(Stated(_as_written(sentence, _with_the(words, at, at + 2)), "back",
                              ROLLING_MS[counted[0]] * counted[1], "m is minutes"))
        elif (ago := _ago_at(words, at)) is not None:
            out.append(Stated(_as_written(sentence, words[at:at + 3]), "back", ROLLING_MS[ago[0]] * ago[1]))
        elif word in ("recently", "lately") or (word == "recent" and after[0] == "days"):
            out.append(Stated(_as_written(sentence, words[at:at + (2 if word == "recent" else 1)]), "back", DAY_MS))
    return out


#: The hours of each part of a day, from and to ('night' runs into the next morning); 'tonight' is a night.
_PART_HOURS = {"night": ("18:00", "06:00"), "morning": ("06:00", "12:00"), "afternoon": ("12:00", "18:00"),
               "evening": ("18:00", "00:00")}


def _stated_parts(sentence: str, words: list[str]) -> list[Stated]:
    """Parts of a day read as their hours: 'last night', 'tonight', 'overnight', 'this morning'; 'the night shift'
    names a thing."""
    out: list[Stated] = []
    for at, word in enumerate(words):
        lead = words[at - 1] if at else ""
        if (words + ["", ""])[at + 1] not in _AFTER_TIME:
            continue
        if word in ("tonight", "overnight"):
            out.append(Stated(_as_written(sentence, [word]), "part", "tonight" if word == "tonight" else "night"))
        elif word == "night" and lead in ("last", "the", "at"):
            out.append(Stated(_as_written(sentence, words[at - 1:at + 1]), "part", "night"))
        elif word in ("morning", "afternoon", "evening") and lead == "this":
            out.append(Stated(_as_written(sentence, words[at - 1:at + 1]), "part", word))
    return out


def _part_window(part: str, zone: ZoneInfo, now_ms: int) -> tuple[int, int, str | None]:
    """The hours a part of a day is read as: 'last night' the night that ended this morning (before 06:00 the one
    still running), 'tonight' the night running; a part not come yet ('tonight' at noon) is the last whole one, said."""
    key = "night" if part == "tonight" else part
    today = _local_day(now_ms, zone)

    def hours_of(day: date) -> tuple[int, int]:
        start, end = _PART_HOURS[key]
        return _clock_ms(day, start, zone), _clock_ms(day + timedelta(days=1) if end <= start else day, end, zone)

    lo, hi = hours_of(today)
    before = hours_of(today - timedelta(days=1))
    if key == "night" and (now_ms < before[1] or part == "night"):
        return before[0], min(before[1], now_ms), None
    if lo <= now_ms:
        return lo, min(hi, now_ms), None
    this = "tonight" if part == "tonight" else f"this {key}"
    return before[0], before[1], f"the last whole {key}; {this} has no data yet"


def _bounds_words(lo: int, hi: int, zone: ZoneInfo, now_ms: int) -> str:
    """A window in the person's words: 'Wed 7 Oct 18:00 – Thu 8 Oct 06:00'; one running ends 'now'."""
    year = _local_day(now_ms, zone).year
    shown = year if _local_day(lo, zone).year == _local_day(hi, zone).year == year else None
    end = "now" if hi >= now_ms - MINUTE_MS else " ".join(_clock_words(hi, zone, shown))
    return f"{' '.join(_clock_words(lo, zone, shown))} – {end}"


def _window_bounds(period: Any, timezone: str, now_ms: int) -> tuple[int, int] | None:
    try:
        window = window_of(period, timezone=timezone, now_ms=now_ms, steps=True, hours=True)
    except Refusal:
        return None
    return window.from_, window.to


def _near(one: tuple[int, int], other: tuple[int, int]) -> bool:
    # a window ending now is sent a moment before it is read
    return abs(one[0] - other[0]) <= 5 * MINUTE_MS and abs(one[1] - other[1]) <= 5 * MINUTE_MS


def _each(every: str) -> str:
    return f"each {every}"


#: The gates of a series step and of the turn's window that a read passes as it was sent, the answer saying so: a step
#: is a way to a trend, a usual value or the time of day, and a window of its own is said by every claim over it.
AS_SENT_WHYS = frozenset({"step_not_asked", "other_step", "this_turn"})
#: While one call is checked and run, the mismatches it was read through: (why, what the person reads).
_READ_AS_SENT: ContextVar[list[tuple[str, str]] | None] = ContextVar("read_as_sent", default=None)


def reading_as_sent() -> tuple[list[tuple[str, str]], Any]:
    """Starts collecting the mismatches one call is read through (see passed_as_sent); keep the token to stop."""
    held: list[tuple[str, str]] = []
    return held, _READ_AS_SENT.set(held)


def stop_reading_as_sent(token: Any) -> None:
    _READ_AS_SENT.reset(token)


def current_as_sent() -> list[tuple[str, str]] | None:
    """The collector of the call being read as sent, None when no call is."""
    return _READ_AS_SENT.get()


def note_as_sent(why: str, words: str = "") -> bool:
    """A gate a tool passed as sent, said by the tool itself (`words` empty) or beside its answer; False when no call
    is being read as sent, and the tool keeps its refusal."""
    held = _READ_AS_SENT.get()
    if held is None:
        return False
    held.append((why, words))
    return True


def _as_sent_words(why: str, detail: dict[str, Any]) -> str:
    sent = detail.get("sent") if isinstance(detail.get("sent"), dict) else {}
    every = (sent.get("step") or {}).get("every") if isinstance(sent.get("step"), dict) else None
    said = " and ".join(str(one) for one in detail.get("said") or [])
    if why == "step_not_asked":
        return f"shown for {_each(every)}, though the question named no step"
    if why == "other_step":
        return f"shown for {_each(every)}, though the question named {said}"
    offer = (detail.get("offer") or [None])[0]
    return (f"this part reads {period_label(sent)}" + (f"; the rest of this answer reads {period_label(offer)}"
                                                       if isinstance(offer, dict) else ""))


def passed_as_sent(exc: Refusal) -> bool:
    """True when the mismatch is one a read passes as sent and a call is being read: it is collected, not raised."""
    held = _READ_AS_SENT.get()
    detail = exc.detail if isinstance(exc.detail, dict) else {}
    why = detail.get("why")
    if held is None or exc.code != "period_mismatch" or why not in AS_SENT_WHYS:
        return False
    held.append((str(why), _as_sent_words(str(why), detail)))
    return True


def _check_step(period: Any, said: Said) -> None:
    """Checks a window's step against the sentence: a requested step isn't dropped, an unrequested one isn't added, and
    the aggregation matches what's asked. A step the question did not name passes as sent while a call is read as
    sent (passed_as_sent); a step it named and the read left out never does."""
    step = getattr(period, "step", None)
    sent = period.to_json()
    if step is None:
        if not said.steps:
            return
        every = said.steps[0]
        values = said.statistics[0] if said.statistics else "avg"
        offer = {**sent, "step": {"every": every, "values": values}}
        raise Refusal("period_mismatch", f"The question asks for {_each(every)}, but one answer for the whole window "
                                         "was asked.",
                      detail={"said": [_each(one) for one in said.steps], "sent": sent, "offer": [offer],
                              "why": "step_left_out"},
                      next_step=f"Send the period with step {{every: {every}, values: {values}}} (values: max for a "
                                "peak, min for a low, avg otherwise) to a read that goes step by step (read_series "
                                "for named objects). Where no read goes step by step, say that the answer for "
                                f"{_each(every)} cannot be read - never answer it with one value for the whole "
                                "window or with another measure.")
    if not said.steps:
        if said.silent:
            return
        not_asked = Refusal("period_mismatch", f"The question does not ask for {_each(step.every)}; its answer is one "
                                               "for the whole window.",
                            detail={"sent": sent, "offer": [{k: v for k, v in sent.items() if k != "step"}],
                                    "why": "step_not_asked"},
                            next_step="Send the period without step.")
        if passed_as_sent(not_asked):
            return
        raise not_asked
    if step.every not in said.steps:
        other = Refusal("period_mismatch", f"The question asks for {_each(said.steps[0])}, but a step of a "
                                           f"{step.every} was asked.",
                        detail={"said": [_each(one) for one in said.steps], "sent": sent, "why": "other_step",
                                "offer": [{**sent, "step": {"every": said.steps[0], "values": step.values}}]},
                        next_step=f"Send step every {said.steps[0]}.")
        if not passed_as_sent(other):
            raise other
    if said.statistics and step.values not in said.statistics:
        wanted = said.statistics[0]
        raise Refusal("period_mismatch", f"The question asks for {STEP_VALUES_WORDS[wanted]} of {_each(step.every)}, "
                                         f"but {STEP_VALUES_WORDS[step.values]} of each was asked.",
                      detail={"said": list(said.statistics), "sent": sent, "why": "other_statistic",
                              "offer": [{**sent, "step": {"every": step.every, "values": wanted}}]},
                      next_step=f"Send step values {wanted}.")


#: Words placing a window's start/end ("since Monday", "on 3 September"); beside them, explicit bounds may be meant regardless of length.
_BOUND_WORDS = frozenset((
    "since", "until", "till", "between", "ago", "monday", "tuesday", "wednesday", "thursday", "friday",
    "saturday", "sunday", "january", "february", "march", "april", "june", "july", "august", "september",
    "october", "november", "december", "jan", "feb", "mar", "apr", "jun", "jul", "aug", "sep", "sept", "oct", "nov",
    "dec",
))


def _names_bounds(sentence: str | None) -> bool:
    return any(word in _BOUND_WORDS for word in words_of(sentence))


def _length_of(period: RollingPeriod) -> int:
    return ROLLING_MS[period.rolling] * (period.count or 1)


def _period_words(window: dict[str, Any] | None) -> str:
    """A period as the assistant sends it, in the words of a next step."""
    if not window:
        return "as the sentence names it"
    if window["kind"] == "calendar":
        return f"{{kind: calendar, calendar: {window['calendar']}}}"
    count = f", count: {window['count']}" if window.get("count") else ""
    return f"{{kind: rolling, rolling: {window['rolling']}{count}}}"


_COMPARE_STEP = ("For the period of the same length right before period, send compare_period {kind: previous}; for "
                 "another period the sentence names, send that one as compare_period (detail.offer).")
_DAYS_STEP = ("Send the period in detail.offer: named days are turned into bounds by code; start and end only for "
              "clock times the person names, on the days they name.")


def _calendar_spans(said: Said, zone: ZoneInfo, now_ms: int) -> list[tuple[date, date]]:
    out: list[tuple[date, date]] = []
    for word in said.calendar:
        try:
            lo, hi = calendar_bounds(word, zone, now_ms)
        except ValueError:
            continue
        out.append((_local_day(lo, zone), _local_day(hi - 1, zone)))
    return out


def _bounds_or_none(period: Any, zone_name: str, now_ms: int) -> tuple[int, int] | None:
    try:
        window = _plain_window(period, zone_name, now_ms, None)
    except Refusal:
        return None  # the read itself refuses such a period
    return window.from_, window.to


def _refuse_days(period: Any, said: Said, today: date, asked: str, compare: bool) -> None:
    named = [_span_words(first, last, today.year) for first, last in named_day_spans(said, today)]
    named += [word.replace("_", " ") for word in said.calendar]
    offers = day_offers(said, today) + [one for one in said.windows if one["kind"] == "calendar"]
    raise Refusal("period_mismatch", f"The sentence names {', '.join(named)}, but {asked} was asked for.",
                  detail={"said": named, "sent": period.to_json(), "offer": offers, "why": "other_day"},
                  next_step=_COMPARE_STEP if compare else _DAYS_STEP)


def _check_days(period: Any, said: Said, timezone: str, now_ms: int, compare: bool) -> None:
    """Refuses a window that does not fall on the days the sentence names (dates, weekdays, months, calendar words):
    its first local day must start a named span and its last one end one, or it runs to now where the sentence does."""
    if not isinstance(period, _WINDOW_PERIODS):
        return
    zone_name = getattr(period, "timezone", None) or timezone
    if not is_zone(zone_name):
        return
    zone = zone_of(zone_name)
    today = _local_day(now_ms, zone)
    if isinstance(period, RollingPeriod):
        if named_day_spans(said, today) and not said.lengths_back:
            _refuse_days(period, said, today,
                         f"a period counting back from now ({rolling_label(period.rolling, period.count)})", compare)
        return
    if isinstance(period, CalendarPeriod) and (said.calendar or not said.days):
        return
    if isinstance(period, DatePeriod) and said.silent:
        return
    spans = named_day_spans(said, today) + _calendar_spans(said, zone, now_ms)
    if not spans:
        if isinstance(period, DatePeriod) and said.windows:
            raise Refusal("period_mismatch", f"The sentence names {said.spoken()}, not a day, but named days were "
                                             "asked for.",
                          detail={"said": list(said.calendar) + said.spoken_back(), "sent": period.to_json(),
                                  "offer": said.windows, "why": "other_sort"},
                          next_step=_COMPARE_STEP if compare else f"Send period {_period_words(said.windows[0])} "
                                                                  "instead.")
        return
    bounds = _bounds_or_none(period, zone_name, now_ms)
    if bounds is None:
        return
    lo, hi = bounds
    # a window as long as a period the sentence counts back is that period
    if isinstance(period, ExplicitPeriod) and any(abs((hi - lo) - length) <= MINUTE_MS
                                                  for length in said.lengths_back):
        return
    first, last = _local_day(lo, zone), _local_day(hi - 1, zone)
    # the window starts where a named span starts and ends where one ends, or now where the sentence runs to now
    lasts = {other for _one, other in spans}
    to_now = last >= today and (said.open_end or max(lasts) >= today)
    if first in {one for one, _other in spans} and (last in lasts or to_now):
        return
    _refuse_days(period, said, today, f"a window {_window_days(first, last, today.year)}", compare)


def _window_days(first: date, last: date, year: int) -> str:
    return f"on {day_words(first, year)}" if first == last else \
        f"from {day_words(first, year)} to {day_words(last, year)}"


#: Against another period ('worse than last week at that time'), a bare last week or month may be the calendar one.
_BARE_LAST = {"last_week": "week", "last_month": "month"}


def compares_two_windows(compare: Any) -> bool:
    """A compare_period that is a window of its own, not one taken from the first period (previous, start_to_end)."""
    return isinstance(_parsed_or_none(compare), _WINDOW_PERIODS)


def _bare_last(sentence: str | None, calendar: str) -> bool:
    """The sentence says 'last week' or 'previous month' without 'the' before it, which may name the calendar one."""
    unit = _BARE_LAST.get(calendar)
    words = words_of(sentence)
    return unit is not None and any(at == 0 or words[at - 1] != "the"
                                    for lead in ("last", "previous") for at in said_at(words, (lead, unit)))


def check_period_mismatch(period: Any, sentence: str | None,
                          phrases: Mapping[tuple[str, ...], str] | None = None, *, compare: bool = False,
                          timezone: str | None = None, now_ms: int | None = None, rate_per_day: bool = False,
                          rate_per: str | None = None, paired: bool = False) -> None:
    """Refuses a period the sentence doesn't name (calendar vs rolling vs explicit, or a rolling length the sentence doesn't say), offering the periods it did name; a period taken from another is checked through that one.
    With the zone and the time of the call, also refuses a window off the days the sentence names (_check_days); hours of each day are checked on the days they are taken from.
    Also checks the step against the sentence (_check_step) unless this is the second period of a comparison; without a sentence, nothing is checked.
    `rate_per_day`: the read ranks a change per day, so 'per day' in the sentence is the unit of that rate, not a step;
    `rate_per` likewise for a rate per day, week or month (a trend per week);
    `paired`: the first of two compared windows (compares_two_windows), so a bare 'last week' may name the second."""
    if period is None:
        return
    period = parse_period(period)
    if isinstance(period, _TAKEN_FROM_ANOTHER):
        return
    said = periods_said(sentence, phrases)
    message: str | None = None
    step: str | None = None
    why = "other_sort"
    back = said.lengths_back
    first_back = next((one for one in said.windows if one["kind"] == "rolling"), None)
    # the sentence is the person's to read: periods in words; the period to send instead is the assistant's
    if isinstance(period, RollingPeriod) and said.calendar and not back:
        last_day = any(one.kind == "last_day" for one in said.stated)
        spoken = ", ".join("last day (yesterday, midnight to midnight: XorMon's Last Day)" if last_day and word ==
                           "yesterday" else word.replace("_", " ") for word in said.calendar)
        message = (f"The sentence says {spoken}, a calendar period, but a period counting back from now "
                   f"({rolling_label(period.rolling, period.count)}) was asked for.")
        step = f"Send period {{kind: calendar, calendar: {said.calendar[0]}}} instead."
    elif isinstance(period, RollingPeriod) and back and _length_of(period) not in back:
        # every counted-back period's length must match what the sentence says, however the units are counted
        message = (f"The sentence says {', '.join(said.spoken_back())}, but "
                   f"{_without_now(rolling_label(period.rolling, period.count))} was asked for.")
        step = f"Send period {_period_words(first_back)} instead."
        why = "other_length"
    elif isinstance(period, ExplicitPeriod) and back and not said.calendar and not _names_bounds(sentence) \
            and not any(abs((period.end - period.start) - length) <= MINUTE_MS for length in back):
        message = (f"The sentence says {', '.join(said.spoken_back())}, but a window of another length was asked "
                   "for.")
        step = f"Send period {_period_words(first_back)} instead."
        why = "other_length"
    elif isinstance(period, CalendarPeriod) and back and not said.calendar \
            and not (compare and _bare_last(sentence, period.calendar)) \
            and not (paired and period.calendar not in _BARE_LAST
                     and any(_bare_last(sentence, word) for word in _BARE_LAST)):
        message = (f"The sentence says {said.spoken()}, a period that counts back from now, but a calendar period "
                   f"({CALENDAR_LABELS[period.calendar]}) was asked for.")
        step = f"Send period {_period_words(first_back)} instead."
    if message is not None and step is not None:
        raise Refusal("period_mismatch", message,
                      detail={"said": list(said.calendar) + said.spoken_back(), "sent": period.to_json(),
                              "offer": said.windows, "why": why}, next_step=_COMPARE_STEP if compare else step)
    if sentence is not None and timezone is not None and now_ms is not None:
        _check_days(period, said, timezone, now_ms, compare)
    if sentence is None or compare or not isinstance(period, _WINDOW_PERIODS):
        return
    # 'per day' beside a change per day is the rate's unit, not a step
    if rate_per_day and set(said.steps) == {"day"} and getattr(period, "step", None) is None:
        return
    if rate_per and said.steps and set(said.steps) <= {rate_per} and getattr(period, "step", None) is None:
        return
    _check_step(period, said)


def period_label(period: Any) -> str:
    """A period in words, as an answer says which one was used."""
    period = parse_period(period)
    if isinstance(period, CalendarPeriod):
        label = CALENDAR_LABELS[period.calendar]
    elif isinstance(period, RollingPeriod):
        label = rolling_label(period.rolling, period.count)
    elif isinstance(period, ExplicitPeriod):
        label = "the start and end shown"
    elif isinstance(period, DatePeriod):
        first, last = _days_of(period)
        label = day_words(first) if first == last else f"{day_words(first, last.year)} to {day_words(last)}"
    elif isinstance(period, PreviousPeriod):
        return "the period before"
    elif isinstance(period, StartToEndPeriod):
        return "the start of the period against its end"
    else:
        return "the newest sample"
    hours = getattr(period, "hours", None)
    if hours is not None:
        label = f"{_days_said(label)}, only {hours_words(hours)}, each day"
    step = getattr(period, "step", None)
    return _step_label(label, step) if step is not None else label


def same_period(one: Any, other: Any) -> bool:
    """The same period in words (same calendar/rolling word, same bounds, or both latest) and the same hours of each day; the step doesn't count."""
    one, other = parse_period(one), parse_period(other)
    if getattr(one, "hours", None) != getattr(other, "hours", None):
        return False
    if isinstance(one, CalendarPeriod) and isinstance(other, CalendarPeriod):
        return one.calendar == other.calendar
    if isinstance(one, RollingPeriod) and isinstance(other, RollingPeriod):
        return one.rolling == other.rolling and (one.count or 1) == (other.count or 1)
    if isinstance(one, ExplicitPeriod) and isinstance(other, ExplicitPeriod):
        return (one.start, one.end) == (other.start, other.end)
    if isinstance(one, DatePeriod) and isinstance(other, DatePeriod):
        return _days_of(one) == _days_of(other)
    if isinstance(one, LatestPeriod) and isinstance(other, LatestPeriod):
        return True
    return type(one) is type(other) and one == other


def is_window(period: Any) -> bool:
    """A calendar, rolling, date or explicit period; latest is a point in time and a period taken from another is only a second window beside it."""
    return isinstance(parse_period(period), _WINDOW_PERIODS)


def _parsed_or_none(period: Any) -> Any:
    if period is None:
        return None
    try:
        return parse_period(without_words(period))
    except Refusal:
        return None


def period_has_data(answer: Any, result: Any = None) -> bool:
    """Whether a completed read contains data that can choose an implicit period, including measured zero."""
    if answer is None or getattr(answer, "empty", None) is not None or getattr(result, "empty", None) is not None:
        return False
    summary = getattr(answer, "summary", None) or getattr(result, "summary", None) or {}
    objects = summary.get("objects")
    if isinstance(objects, dict) and "with_value" in objects:
        return isinstance(objects["with_value"], int) and objects["with_value"] > 0
    if "points" in summary:
        return isinstance(summary["points"], int) and summary["points"] > 0
    rows = getattr(answer, "rows", None) or []
    if rows:
        if getattr(answer, "tool", None) == "read_metrics":
            return any(isinstance(row, dict) and row.get("value") is not None for row in rows)
        return True
    page = getattr(answer, "page", None)
    if page is not None and page.rows_in_selection > 0:
        return True
    if any(isinstance(summary.get(key), (int, float)) and summary[key] > 0 for key in ("count", "events")):
        return True
    return bool(getattr(result, "row_count", 0) or getattr(result, "point_count", 0))


#: NG's own range picker reads these calendar words as counting back from today.
_ROLLING_READING = {"last_week": "lastWeek", "last_month": "lastMonth"}


@dataclass(frozen=True)
class OtherReading:
    """What someone saying last week or last month may mean instead: counting back from now."""

    period: dict[str, Any]
    words: str
    unit: str


def other_reading(period: Any) -> OtherReading | None:
    parsed = _parsed_or_none(period)
    if not isinstance(parsed, CalendarPeriod) or parsed.calendar not in _ROLLING_READING:
        return None
    word = _ROLLING_READING[parsed.calendar]
    return OtherReading({"kind": "rolling", "rolling": word}, _ROLLING_SPOKEN[word], _CALENDAR_UNIT[parsed.calendar])


#: Only the person's own words, as written, vouch for a period the English reading missed.
_WORDS_STEP = ("Send that period again; when the person names another one, send that one with words: their own words "
               "for it, exactly as written in the sentence.")
_UNSENT_STEP = ("When the person named the period, send it again with words: their own words for it, exactly as "
                "written in the sentence. When they named none, send the same call again.")
_UNNAMED_STEP = ("When the person named the period, read it again with words: their own words for it, exactly as "
                 "written in the sentence. When they named none, send compose_answer again as it was.")


def _overlapping(one: Any, other: Any, zone_name: str, now_ms: int) -> bool:
    """True when two windows share time once resolved: the same days written otherwise, hours added or taken away, a
    window inside or around the other. A window that can't be resolved shares nothing."""
    first, second = _bounds_or_none(one, zone_name, now_ms), _bounds_or_none(other, zone_name, now_ms)
    return first is not None and second is not None and first[0] < second[1] and second[0] < first[1]


#: How the answer says XorMon's Last Day, and how the person asks for the rolling window instead.
LAST_DAY_SAID = "as XorMon's Last Day; ask for 'the last 24 hours' for the rolling window"


class TurnWindow:
    """A turn's window, decided once: from the sentence if it names one (in English, or in the words a period was sent with), else from the conversation's standing period, else the first window a tool reads with data this turn (noted in the answer).
    A period read with words the sentence says stays named for the rest of the turn, even when sent again without them.
    A silent sentence adds no new step; a period taken from another is checked through it; "right now" never binds the turn."""

    def __init__(self, sentence: str | None, *, standing: Any = None,
                 phrases: Mapping[tuple[str, ...], str] | None = None) -> None:
        self.sentence = sentence
        self.phrases = phrases
        self.said = periods_said(sentence, phrases)
        self.standing = _parsed_or_none(standing)
        #: The first window with data, when neither the sentence nor the conversation gave one.
        self.chosen: Any = None
        #: Periods read this turn that the person named in their own words.
        self.named: list[Any] = []
        #: Periods read this turn with a note that the sentence named none.
        self.unnamed: list[Any] = []
        #: The language the model said the answer is in; None until a compose_answer names one.
        self.language: str | None = None
        #: Nothing asks for the person's words unless a read again and then compose_answer still fit the turn.
        self.room_for_a_read = False
        self._words_asked = False
        #: The zone and the time of the turn's last check, which place what a stated phrase was read as.
        self._zone: str | None = None
        self._now: int | None = None

    def _bound(self) -> Any:
        named = next((one for one in self.named if is_window(one)), None)
        if named is not None:
            return named
        # a period said loosely is a new one: the conversation's window does not stand for it
        if self.standing is not None and is_window(self.standing) and not self.said.loose:
            return self.standing
        return self.chosen

    def _said(self, period: Any) -> bool:
        """True when the sentence says the words the period was sent with, in whatever language."""
        words = period_words(period)
        return words is not None and says(self.sentence, words)

    def says_its_words(self, period: Any) -> bool:
        """True when the sentence says the words a period was sent with (words it does not say are none)."""
        return self._said(period)

    def _named_before(self, parsed: Any) -> Any:
        """The period named earlier this turn that `parsed` repeats (one with its step first), else None."""
        same = [named for named in self.named if same_period(parsed, named)]
        step = getattr(parsed, "step", None)
        return next((named for named in same if getattr(named, "step", None) == step), same[0] if same else None)

    def _unnamed(self, parsed: Any) -> bool:
        if self._named_before(parsed) is not None or (self.standing is not None and same_period(parsed, self.standing)):
            return False
        return is_window(parsed) or isinstance(parsed, LatestPeriod)

    def _may_ask(self) -> bool:
        # finding no period in the sentence proves none was named only when the sentence is English
        return (self.sentence is not None and not is_english(self.language) and not self._words_asked
                and self.room_for_a_read)

    def _ask_for_words(self, parsed: Any) -> None:
        if not self._may_ask() or not self._unnamed(parsed):
            return
        self._words_asked = True
        raise Refusal("period_mismatch", f"No period was read from the sentence, and {period_label(parsed)} was sent "
                                         "without the person's words for it.",
                      detail={"sent": parsed.to_json(), "why": "words_missing"}, next_step=_UNSENT_STEP)

    def check(self, period: Any, *, rate_per_day: bool = False, timezone: str | None = None,
              now_ms: int | None = None, rate_per: str | None = None, paired: bool = False) -> None:
        """Refuse (period_mismatch) a period this turn may not read; a malformed period is left to the tool.
        `rate_per_day` as in check_period_mismatch, for a read that ranks a change per day. With `timezone` and
        `now_ms`, a window that shares time with the bound one (the same days written otherwise, hours added or taken
        away, a window inside or around it) is read as sent, and the answer says the window it used (accepted);
        only a window apart from it is refused."""
        parsed = _parsed_or_none(period)
        if parsed is None:
            return
        if timezone is not None and now_ms is not None and is_zone(timezone):
            self._zone, self._now = timezone, now_ms
        # the days the sentence names hold for every read of the turn, as the reads that check them do
        check_period_mismatch(parsed, self.sentence, self.phrases, rate_per_day=rate_per_day, rate_per=rate_per,
                              paired=paired, timezone=self._zone, now_ms=self._now)
        self._check_parts(parsed)
        if self.said.names_window or self._said(period):
            return
        if not is_window(parsed):
            self._ask_for_words(parsed)
            return
        # a period named earlier this turn stays named, but not for a step it wasn't named with
        named = self._named_before(parsed)
        bound = named if named is not None else self._bound()
        # A new resolution still reads the inherited window.
        step = getattr(parsed, "step", None)
        if (step is not None and not self.said.steps and step != getattr(bound, "step", None)
                and self.sentence is not None):
            not_asked = Refusal("period_mismatch", "The question names no step; its answer is one for the whole "
                                                   "window.",
                                detail={"sent": parsed.to_json(), "why": "step_not_asked",
                                        "offer": [{k: v for k, v in parsed.to_json().items() if k != "step"}]},
                                next_step="Send the period without step, or with the step the conversation reads.")
            if not passed_as_sent(not_asked):
                raise not_asked
        if bound is None or same_period(parsed, bound):
            self._ask_for_words(parsed)
            return
        if timezone is not None and now_ms is not None and _overlapping(parsed, bound, timezone, now_ms):
            self._ask_for_words(parsed)
            return
        offer = {key: value for key, value in bound.to_json().items() if key != "step"}
        label = period_label(offer)
        if step is not None:
            offer["step"] = step.to_json()
        if bound is self.standing:
            message = (f"No period was read from the sentence, so the window this conversation already reads stands: "
                       f"{label}.")
        else:
            message = f"This turn already reads {label}, and no other period was read from the sentence."
        refused = Refusal("period_mismatch", message,
                          detail={"sent": parsed.to_json(), "offer": [offer],
                                  "why": "standing" if bound is self.standing else "this_turn"}, next_step=_WORDS_STEP)
        # a window the turn chose from its first read is passed as sent; one the person named binds the turn
        if bound is not self.chosen or not passed_as_sent(refused):
            raise refused

    def ask_for_words(self, language: str | None) -> None:
        """Remembers the answer's language; asks once a turn for the words behind a period read without them."""
        if language is not None:
            self.language = language
        if not self._may_ask() or not self.unnamed:
            return
        self._words_asked = True
        read = ", ".join(dict.fromkeys(period_label(one) for one in self.unnamed))
        raise Refusal("period_mismatch", f"No period was read from the sentence, and {read} was read without the "
                                         "person's words for it.",
                      detail={"sent": [one.to_json() for one in self.unnamed], "why": "words_missing"},
                      next_step=_UNNAMED_STEP)

    def _read_as(self, parsed: Any) -> str | None:
        """How a period said loosely was read ('the other day' read as yesterday); None when the sentence says no
        such phrase."""
        loose = self.said.loose
        if not loose or not (is_window(parsed) or isinstance(parsed, LatestPeriod)):
            return None
        quoted = " or ".join(f"'{one}'" for one in loose)
        return f"{quoted} read as {period_label(parsed)}"

    def _check_parts(self, parsed: Any) -> None:
        """A part of a day the sentence says ('last night', 'this morning') is read as its hours; another window is
        refused with those hours offered."""
        parts = [one for one in self.said.stated if one.kind == "part"]
        if not parts or not is_window(parsed) or self._zone is None or self._now is None:
            return
        # beside a window of its own ('at night during the last week') the part names the hours of each day in it
        if self.said.calendar or self.said.rolling or self.said.counted or self.said.days:
            return
        hours = getattr(parsed, "hours", None)
        if hours is not None and any(_PART_HOURS["night" if one.value == "tonight" else str(one.value)]
                                     == (hours.from_, hours.to) for one in parts):
            return
        zone = zone_of(self._zone)
        spans = [_part_window(str(one.value), zone, self._now) for one in parts]
        bounds = _window_bounds(parsed, self._zone, self._now)
        if bounds is not None and any(_near(bounds, (lo, hi)) for lo, hi, _why in spans):
            return
        said = [f"{one.phrase} ({_bounds_words(lo, hi, zone, self._now)})" for one, (lo, hi, _why) in zip(parts, spans)]
        raise Refusal("period_mismatch", f"The sentence says {', '.join(said)}, but {period_label(parsed)} was asked "
                                         "for.",
                      detail={"said": said, "sent": parsed.to_json(), "why": "hours_of_day",
                              "offer": [{"kind": "explicit", "start": lo, "end": hi} for lo, hi, _why in spans]},
                      next_step="Send the period in detail.offer: its start and end are the hours the sentence says, "
                                "computed by code.")

    def _stated_note(self, parsed: Any) -> str | None:
        """What a phrase read by a set rule was read as ('last weekend' read as Sat 3 Oct 00:00 – Mon 5 Oct 00:00);
        None when the period read is not that reading."""
        if not self.said.stated or not is_window(parsed):
            return None
        zone = zone_of(self._zone) if self._zone is not None and self._now is not None else None
        bounds = _window_bounds(parsed, self._zone, self._now) if zone is not None else None
        for one in self.said.stated:
            if one.kind == "back":
                if isinstance(parsed, RollingPeriod) and _length_of(parsed) == one.value:
                    return f"'{one.phrase}' read as {period_label(parsed)}" + (f" ({one.why})" if one.why else "")
                continue
            if zone is None or self._now is None:
                if one.kind == "last_day" and getattr(parsed, "calendar", None) == "yesterday":
                    return f"'{one.phrase}' read as yesterday, midnight to midnight, {LAST_DAY_SAID}"
                continue
            today = _local_day(self._now, zone)
            why = None
            if one.kind == "part":
                lo, hi, why = _part_window(str(one.value), zone, self._now)
            else:
                first, last = (today - timedelta(days=1),) * 2 if one.kind == "last_day" else \
                    _named_spans(one.value, today)[0]
                lo, hi = _midnight_ms(first, zone), min(_midnight_ms(last + timedelta(days=1), zone), self._now)
                if getattr(one.value, "span", None) == "this_weekend" and today.weekday() < 5:
                    why = "the last complete weekend; the coming one has no data yet"
            if bounds is None or not _near(bounds, (lo, hi)):
                continue
            if one.kind == "last_day":
                return f"'{one.phrase}' read as yesterday ({day_words(first, today.year)}, midnight to midnight), " \
                       f"{LAST_DAY_SAID}"
            return f"'{one.phrase}' read as {_bounds_words(lo, hi, zone, self._now)}" + (f", {why}" if why else "")
        return None

    def binds(self, period: Any) -> bool:
        """Whether the request or an established window binds this period even without data."""
        parsed = _parsed_or_none(period)
        if parsed is None:
            return False
        bound = self._bound()
        return (self.said.names_window or self._said(period) or self._named_before(parsed) is not None
                or (bound is not None and same_period(parsed, bound)))

    def accepted(self, period: Any, *, successful: bool = True) -> str | None:
        """Keep the read's audit note; only data can choose an implicit window, while named periods stay binding."""
        parsed = _parsed_or_none(period)
        if parsed is None:
            return None
        stated = self._stated_note(parsed)
        if stated is not None or self.said.names_window:
            return stated
        loose = self._read_as(parsed)
        if loose is not None:
            if successful and is_window(parsed) and self._bound() is None:
                self.chosen = parsed
            return loose
        if self._said(period):
            self.named.append(parsed)
            self.unnamed = [one for one in self.unnamed if not same_period(one, parsed)]
            return None
        if not self._unnamed(parsed):
            return None
        if successful and is_window(parsed) and self._bound() is None:
            self.chosen = parsed
        if isinstance(parsed, LatestPeriod):
            note = "no period was read from the question, so the newest sample was read"
        else:
            # what code knows: no period was read from the sentence (one in another language may be there)
            note = f"no period was read from the question, so {period_label(parsed)} was used"
        self.unnamed.append(parsed)
        return note
