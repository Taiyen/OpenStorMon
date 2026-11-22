"""Says NG's report schedule in words, matching how the scheduler runs it; ignores step/rrule text, never guesses."""

from __future__ import annotations

from typing import Any

WEEKDAYS = {"MO": "Monday", "TU": "Tuesday", "WE": "Wednesday", "TH": "Thursday", "FR": "Friday",
            "SA": "Saturday", "SU": "Sunday"}
MONTHS = ("January", "February", "March", "April", "May", "June", "July", "August", "September", "October",
          "November", "December")
# rrule's setpos values in words
POSITIONS = {1: "first", 2: "second", 3: "third", 4: "fourth", 5: "fifth", -1: "last"}
STEPS = {"minutely": "minute", "hourly": "hour", "daily": "day", "weekly": "week", "monthly": "month",
         "yearly": "year"}
UNSAID_FIELDS = ("year_day", "week_number")
#: What a report without a recurrence is said as.
NOT_SCHEDULED = "not scheduled"


def _text(value: Any) -> str:
    return " ".join(value.split()) if isinstance(value, str) else ""


def _whole(value: Any) -> int | None:
    if isinstance(value, bool):
        return None
    if isinstance(value, int):
        return value
    if isinstance(value, float) and value.is_integer():
        return int(value)
    text = _text(value)
    if text and (text.isdigit() or (text[0] == "-" and text[1:].isdigit())):
        return int(text)
    return None


def _listed(words: list[str]) -> str:
    if len(words) <= 1:
        return words[0] if words else ""
    return f"{', '.join(words[:-1])} and {words[-1]}"


def _hours(value: Any) -> list[int] | None:
    """Hours the schedule runs at, sorted; defaults to midnight like the scheduler does, or None if invalid."""
    held = value if isinstance(value, list) else [] if value is None else [value]
    hours = [_whole(one) for one in held]
    if any(hour is None or not 0 <= hour <= 23 for hour in hours):
        return None
    return sorted(set(hour for hour in hours if hour is not None)) or [0]


def _weekdays(value: Any) -> list[str] | None:
    held = value if isinstance(value, list) else [] if value is None else [value]
    days = []
    for one in held:
        code = _text(one).upper()[:2]
        if code not in WEEKDAYS:
            return None
        days.append(WEEKDAYS[code])
    return list(dict.fromkeys(days))


def _months(value: Any) -> list[str] | None:
    held = value if isinstance(value, list) else [] if value is None else [value]
    months = [_whole(one) for one in held]
    if any(month is None or not 1 <= month <= 12 for month in months):
        return None
    return [MONTHS[month - 1] for month in months if month is not None]


def _every(freq: str) -> str:
    return f"every {STEPS[freq]}"


def schedule_words(value: Any) -> tuple[str | None, str | None]:
    """(words, zone) for a report's recurrence; unscheduled says so, unsupported fields give None, never a guess."""
    if not isinstance(value, dict):
        return (None, None) if value not in (None, "", {}) else (NOT_SCHEDULED, None)
    zone = _text(value.get("tzid")) or _text(value.get("timezone")) or None
    freq = _text(value.get("freq")).lower()
    if any(value.get(field) not in (None, "", [], 0) for field in UNSAID_FIELDS):
        return None, zone
    if not freq or freq == "none":
        return NOT_SCHEDULED, zone
    if freq == "once":
        return "once", zone
    if freq not in STEPS:
        return None, zone
    if freq in ("minutely", "hourly"):
        return _every(freq), zone
    hours = _hours(value.get("hour"))
    days = _weekdays(value.get("weekday"))
    months = _months(value.get("month"))
    month_day = _whole(value.get("month_day"))
    position = _whole(value.get("setpos"))
    if hours is None or days is None or months is None:
        return None, zone
    at = "at " + _listed([f"{hour:02d}:00" for hour in hours])
    said: str | None
    if freq in ("daily", "weekly"):
        # a daily rule kept to some weekdays runs on those days only, as a weekly one does
        said = f"every {_listed(days)} {at}" if days else f"{_every(freq)} {at}"
    elif freq == "monthly":
        if position in POSITIONS and len(days) == 1:
            said = f"on the {POSITIONS[position]} {days[0]} of {_every(freq)} {at}"
        elif month_day is not None and 1 <= month_day <= 31 and not days and position in (None, 0):
            said = f"on day {month_day} of {_every(freq)} {at}"
        elif month_day is None and not days and position in (None, 0):
            said = f"{_every(freq)} {at}"
        else:
            said = None
    else:  # yearly
        if months and month_day is not None and 1 <= month_day <= 31 and not days and position in (None, 0):
            said = f"{_every(freq)} on {_listed([f'{month_day} {month}' for month in months])} {at}"
        elif months and month_day is None and not days and position in (None, 0):
            said = f"{_every(freq)} in {_listed(months)} {at}"
        elif not months and month_day is None and not days and position in (None, 0):
            said = f"{_every(freq)} {at}"
        else:
            said = None
    if freq in ("daily", "weekly") and (month_day is not None or position not in (None, 0)):
        said = None  # a day of the month or a position kept to a daily or weekly rule is not said here
    if said is not None and months and freq != "yearly":
        said += f" in {_listed(months)}"  # a rule kept to some months runs in those months only
    if said is None:
        return None, zone
    return (f"{said} ({zone})" if zone else said), zone


def schedule_sentence(name: str, value: Any) -> str | None:
    """A report's schedule as a sentence about it; None when the schedule cannot be put in words."""
    words, _zone = schedule_words(value)
    if words == NOT_SCHEDULED:
        # NG's report task runs only reports that have a recurrence
        return f"{name} has no schedule, so NG does not run it on its own."
    if words:
        return f"{name} runs {words}."
    return None


__all__ = ["NOT_SCHEDULED", "schedule_sentence", "schedule_words"]
