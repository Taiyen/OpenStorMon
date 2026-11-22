"""Composes answer sentences from templates; every number, time, window and label comes from stored data, never
the model's words."""

from __future__ import annotations

import math
import time
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass, field
from datetime import datetime, timezone as utc_zone
from typing import Any, Callable, Iterable, Iterator, Sequence
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from ..core.ids import is_ref
from ..core.health import COLLECTION_CONDITIONS, assess_health
from ..core.refs import MeasureRef
from ..core.units import (OutputUnit, conversion_from, convert, count_words, human_amount, is_count, plain_number,
                          said_whole)
from .names import key_words, measure_name, object_label  # noqa: F401  (kept for the callers importing them here)

MODE_WORDS = {"avg": "average", "max": "maximum", "min": "minimum", "last": "latest", "sum": "total"}

# {phrase} is the user's own words, quoted
QUESTION_TEMPLATES = {
    "ambiguous_object": "Several objects match {phrase}. Which one do you mean?",
    "missing_period": "Which period do you mean?",
    "missing_measure": "Which measure do you mean?",
    "missing_scope": "Which objects do you mean?",
    "confirm_new_selection": "The earlier set is no longer held. Should I make a new selection?",
    "choose_platform": "Which platform do you mean?",
    "choose_side": "Which one do you mean?",
    "near_name": "Did you mean one of these?",
    "other": "Which of these do you mean?",
}
#: A question offering names close to one nothing wears, asked without the sentence that said so before it.
NEAR_NAME_ALONE = "No object is named {phrase}. Did you mean one of these?"
#: A question whose options are all one kind of thing names that thing, and whose it is when that is known.
WHICH_OF_WHAT = "Which {what}{of} do you mean?"
#: A question between things of one name a read listed (two custom groups named the same).
SAME_NAMED = "Several {what}s are named {phrase}. Which one do you mean?"

# for a question no tool answers; a request to change something gets CHANGE_REQUESTED instead
OUT_OF_SCOPE = "this is outside what I can answer from NG's monitoring data and configuration"
# unavailable_reason change_requested
CHANGE_REQUESTED = "I only read NG's monitoring data and configuration and change nothing"
MODEL_ENDED = "I could not make an answer from what NG gave me"
#: A turn that ended without an answer: what it read, and what the person can ask instead (base.ended_part).
ENDED_READ = "I read {read}, but {why}"
ENDED_NO_ANSWER = "could not make an answer from {it}"
ENDED_TIMEOUT = "there was not enough time to finish the answer"
ASK_AGAIN = "You can ask again and name the object, the measure or the period you mean."
# a configuration property asked for over time, and a measurement asked for as a setting; {name} is the measure's
NO_HISTORY = ("{name} is a configuration setting that NG keeps only as its current value, so it has no history to "
              "draw or measure over time.")
NOT_A_SETTING = "{name} is a measurement NG records over time, not a configuration setting."
ASKED_MEASURE = "the measure asked about"
PREDICTION_SAYS = "A prediction, not a measurement."
NOTHING_CHANGED = "Nothing was changed."
#: What an empty configuration value is said as.
NOT_SET = "not set"
#: Offered after an answer that could not be made from a read, naming that read.
ASK_INSTEAD = "You can ask me to show {what}."

# {from_} is the subject, {to} the other end
RELATION_TEMPLATES = {
    "parent": "The parent of {from_} is {to}.",
    "ancestor": "{to} is above {from_}.",
    "child": "{to} is a child of {from_}.",
    "contains": "{from_} contains {to}.",
    "member_of": "{from_} is a member of {to}.",
    "connected": "{from_} is connected to {to}.",
}

ENTITY_WORDS = {"report": "Report", "alert_rule": "Alert rule", "custom_group": "Custom group", "tag": "Tag",
                "device": "Device", "mail_group": "Mail group", "topology_type": "Topology type",
                "platform": "Platform", "object": "Object", "page": "Page"}


# unit meaning this value is a timestamp, not an amount
TIME_UNITS = frozenset({"timestamp"})

# NG's reason codes (capacity/advisor/log doors) translated to words
NG_REASON_WORDS = {
    "analyzer_empty": "the capacity analyzer is running but has computed no forecast for it yet",
    "no_total": "NG does not know its total capacity, so there is nothing to forecast against",
    "not_generated_yet": "NG has not generated the advice yet",
    "os_agent_not_present": "no OS agent is present to send its logs",
    "analyzer_inactive": "NG's capacity analyzer is not running, so it computes no forecast",
    "below_level_now": ("NG gives 0 days to that level, while NG's own current values put it far below that level, "
                        "so that forecast is not taken"),
}


def _zone(name: str | None) -> ZoneInfo | None:
    try:
        return ZoneInfo(str(name)) if name else None
    except (ZoneInfoNotFoundError, ValueError, OSError):
        return None


def one_line(text: Any) -> str:
    """Text as one line of words: the whitespace around it and the line breaks inside it are not part of it."""
    if text is None:
        return ""
    return " ".join(str(text).split())


def _finite(number: Any) -> bool:
    return isinstance(number, (int, float)) and not isinstance(number, bool) and math.isfinite(number)


def unit_said(unit: Any) -> str | None:
    """The unit as a sentence writes it after a number; None when there is none or it only says 'a count'."""
    text = one_line(unit)
    if not text or is_count(text):
        return None
    return text


def is_time_unit(unit: Any) -> bool:
    return one_line(unit).casefold() in TIME_UNITS


@dataclass
class UnitAsked:
    """The unit the person asked a draft's numbers in (core.asked_unit), the spelling the answer writes, and what
    saying numbers in it converted: the units XorMon records them in and the first number said."""

    output: OutputUnit
    shown: str
    recorded: list[str] = field(default_factory=list)
    first: str | None = None


_ASKED: ContextVar[UnitAsked | None] = ContextVar("unit_asked", default=None)


def say_in_unit(asked: UnitAsked | None) -> None:
    """Numbers said from here on go in the asked unit when it converts them (None: in XorMon's own unit)."""
    _ASKED.set(asked)


def converts(unit: Any, unit_key: Any = None) -> bool:
    """True when a number in this unit is said in the asked unit, so XorMon's own print of it is not used."""
    asked = _ASKED.get()
    return asked is not None and conversion_from(unit_key or unit, asked.output) is not None


def _amount(number: float, unit: Any, unit_key: Any) -> tuple[float, str | None, bool]:
    """(number, unit said, converted): in the asked unit when it converts the number, else on NG's ladder."""
    asked = _ASKED.get()
    conversion = conversion_from(unit_key or unit, asked.output) if asked is not None else None
    if conversion is None:
        stepped, said = human_amount(number, unit_key)
        return stepped, said, False
    # a number already in the asked unit is said in its spelling, but nothing was converted
    if conversion.factor != 1 and (unit_key or unit) not in asked.recorded:
        asked.recorded.append(unit_key or unit)
    return convert(number, conversion), asked.shown, conversion.factor != 1


def spoken(number: Any, unit: str | None = None, *, unit_key: str | None = None, exact: bool = False,
           precision: int | None = None) -> str:
    """Number rounded by size, with unit; unit_key first converts it to a human step (human_amount), e.g. bytes to
    "78.3 GiB", and a unit the person asked converts it to that unit (say_in_unit). A count NG declares whole
    (`precision` 0, said_whole) is said whole ('about 4') unless `exact` (a range's edge, a change) needs its
    digits."""
    if not _finite(number):
        return "no value"
    if not exact and said_whole(precision, unit, unit_key):
        return count_words(number)
    number, stepped, converted = _amount(number, unit, unit_key)
    if stepped is not None:
        unit = stepped
    size = abs(number)
    text = f"{number:.0f}" if size >= 100 else f"{number:.1f}" if size >= 10 else f"{number:.2f}"
    if converted and 0 < size < 1:
        text = plain_number(number, 2)  # a converted amount may be small in a large unit, never said as 0
    elif converted and size >= 2 ** 53:
        text = plain_number(number, 15)
    if "." in text:
        text = text.rstrip("0").rstrip(".")
    if text == "-0":
        text = "0"
    said = unit_said(unit)
    text = f"{text} {said}" if said else text
    asked = _ASKED.get()
    if converted and asked is not None and asked.first is None:
        asked.first = text
    return text


_PAIR_DECIMALS = 4


def spoken_pair(first: Any, second: Any, unit: str | None = None, *,
                unit_key: str | None = None) -> tuple[str, str]:
    """Pair of numbers with just enough extra decimals to read differently when they'd otherwise round the same."""
    one, other = spoken(first, unit, unit_key=unit_key), spoken(second, unit, unit_key=unit_key)
    if not (_finite(first) and _finite(second)) or first == second or one != other:
        return one, other
    left_number, stepped, _converted = _amount(first, unit, unit_key)
    right_number = _amount(second, unit, unit_key)[0]
    said = unit_said(stepped if stepped is not None else unit)
    for decimals in range(1, _PAIR_DECIMALS + 1):
        left, right = f"{left_number:.{decimals}f}", f"{right_number:.{decimals}f}"
        if left != right:
            return (f"{left} {said}" if said else left), (f"{right} {said}" if said else right)
    return one, other


def spoken_span(lower: Any, upper: Any, unit: str | None = None, *, unit_key: str | None = None,
                dash: str = "\u2013") -> str:
    """'25.4–31.8 GiB': the unit is said once when both ends land on the same step."""
    low, high = spoken(lower, unit, unit_key=unit_key, exact=True), spoken(upper, unit, unit_key=unit_key, exact=True)
    number, _space, low_unit = low.partition(" ")
    if low_unit == high.partition(" ")[2]:
        low = number
    return f"{low}{dash}{high}"


def _epoch_ms(number: float) -> int:
    """A moment NG gave as a number: seconds or milliseconds, told apart by size."""
    whole = int(number)
    return whole if abs(whole) >= 100_000_000_000 else whole * 1000


def said_number(number: Any, unit: str | None = None, *, said: Any = None, timezone: str | None = None,
                unit_key: str | None = None, precision: int | None = None) -> str:
    """Measured number as a sentence: a moment if the unit is time, else NG's own printed value or spoken()'s
    rounding."""
    if not _finite(number):
        return "no value"
    if is_time_unit(unit):
        return moment(_epoch_ms(number), timezone)
    text = one_line(said) if isinstance(said, str) else ""
    # XorMon's print is in its own unit; a number asked in another is said from the recorded value
    if not text or text == "no value" or converts(unit, unit_key):
        return spoken(number, unit, unit_key=unit_key, precision=precision)
    folded = one_line(unit).casefold()
    if folded and unit_said(unit) is None and text.casefold().endswith(folded):
        text = text[:len(text) - len(folded)].strip()
    return text or spoken(number, unit, unit_key=unit_key, precision=precision)


def record_text(value: Any) -> str:
    """A value of record (a version, a serial, an id, a count of cores) exactly as it was stored: never rounded."""
    if value is None:
        return ""
    if isinstance(value, bool):
        return "yes" if value else "no"
    if isinstance(value, float) and math.isfinite(value) and value.is_integer():
        return str(int(value))
    if _finite(value):
        return repr(value)
    return one_line(value)


def _is_code(text: str) -> bool:
    """True for a word made to be read by programs (lower case, digits and underscores, with an underscore)."""
    return "_" in text and all(char.islower() or char.isdigit() or char == "_" for char in text)


#: Up to this many capitals a lone word is an acronym (HA, NTP, SNMP) and stays as it is.
ACRONYM_LETTERS = 4


def value_words(text: Any) -> str:
    """A word NG stored for programs said as a word ('not_available' -> 'Not available', 'DEVICE' -> 'Device');
    anything with a digit or a mark (F2K60F, v6.2.4, an address) is a value of record and stays as stored."""
    said = one_line(text)
    if not said or not all(char.isalpha() or char == "_" for char in said):
        return said
    if "_" in said:
        parts = [part.lower() for part in said.split("_") if part]
        if len(parts) < 2:
            return said
        joined = " ".join(parts)
        return joined[:1].upper() + joined[1:]
    if said.isupper():
        return said if len(said) <= ACRONYM_LETTERS else said[:1] + said[1:].lower()
    if said.islower():
        return said[:1].upper() + said[1:]
    return said


def ng_reason(reason: Any) -> str | None:
    """A reason NG gave, in words: its code said as a sentence, an unknown code said as one, words as they are."""
    text = one_line(reason)
    if not text:
        return None
    if text in NG_REASON_WORDS:
        return NG_REASON_WORDS[text]
    if _is_code(text):
        return f"NG gave no reason in words: {text}"
    return text


@dataclass
class TimesSaid:
    """When an answer is said and how its times were said: the zone of its moments, and whether a window named it."""

    now_ms: int
    zone: str | None = None
    zone_said: bool = False

    @property
    def zone_unsaid(self) -> str | None:
        """The zone the answer's times are in when no sentence of it named that zone."""
        return None if self.zone_said else self.zone


_TIMES: ContextVar[TimesSaid | None] = ContextVar("times_said", default=None)


@contextmanager
def times_of(record: TimesSaid | int) -> Iterator[TimesSaid]:
    """Says the moments inside it against `record` (a year only when it is not now's year)."""
    held = record if isinstance(record, TimesSaid) else TimesSaid(now_ms=int(record))
    token = _TIMES.set(held)
    try:
        yield held
    finally:
        _TIMES.reset(token)


def _said_zone(timezone: str | None) -> None:
    held = _TIMES.get()
    if held is not None and timezone:
        held.zone_said = True


def moment(ms: int, timezone: str | None) -> str:
    """A time in the given zone: 'Sep 24 10:00', with its year when that is not this year ('Jan 1, 2024 01:00');
    the time stays the last word."""
    zone = _zone(timezone)
    held = _TIMES.get()
    now = held.now_ms if held is not None else int(time.time() * 1000)
    stamp = datetime.fromtimestamp(ms / 1000, tz=zone or utc_zone.utc)
    if held is not None and zone is not None and held.zone is None:
        held.zone = str(timezone)
    year = datetime.fromtimestamp(now / 1000, tz=zone or utc_zone.utc).year
    day = f"{stamp:%b} {stamp.day}" if stamp.year == year else f"{stamp:%b} {stamp.day}, {stamp.year}"
    return f"{day} {stamp:%H:%M}"


def window_bounds(window: dict[str, Any]) -> str:
    """The actual bounds of a window with its zone: 'Sep 24 00:00-10:00, Europe/Prague'."""
    zone = window.get("timezone")
    start, end = moment(window["from"], zone), moment(window["to"], zone)
    same_day = start.rsplit(" ", 1)[0] == end.rsplit(" ", 1)[0]
    span = f"{start}-{end.rsplit(' ', 1)[1]}" if same_day else f"{start} - {end}"
    _said_zone(zone)
    return f"{span}, {zone}" if zone else span


def window_phrase(window: dict[str, Any] | None) -> str:
    """How a sentence says a window: its label and its actual bounds; a label that names a span ('the last 24
    hours') is read after 'in', since every sentence puts it after a noun or a verb. A period chosen by its bounds
    is said by them; right now is said alone, since its value says when it was taken."""
    if not window:
        return ""
    if window.get("kind") == "explicit":
        zone = window.get("timezone")
        start, end = moment(window["from"], zone), moment(window["to"], zone)
        _said_zone(zone)
        return f"from {start} to {end}" + (f" ({zone})" if zone else "")
    if window.get("kind") == "latest":
        return "right now"
    label = str(window.get("label") or "in the period read")
    if label[:4].casefold() == "the ":
        label = f"in {label}"
    return f"{label} ({window_bounds(window)})"


def span_phrase(window: dict[str, Any] | None) -> str:
    """A window as a sentence about no data says it: right now is the span it looked through ('in the last hour
    (...)'), any other window as window_phrase says it."""
    if not window or window.get("kind") != "latest":
        return window_phrase(window)
    minutes = max(1, round((int(window["to"]) - int(window["from"])) / 60_000))
    span = (("the last hour" if minutes == 60 else f"the last {minutes // 60} hours") if minutes % 60 == 0
            else f"the last {minutes} minutes")
    return f"in {span} ({window_bounds(window)})"


def end_sentence(text: str) -> str:
    text = text.strip()
    # a text cut short already ends with its ellipsis
    return text if not text or text[-1] in ".?!…" else text + "."


def listed(values: Iterable[str]) -> str:
    return ", ".join(value for value in values if value)


#: How many names a sentence lists before it says how many more there are.
NAMES_SAID = 3


def listed_names(names: Sequence[str], joiner: str = "and") -> str:
    """Names as a sentence lists them: 'app01', 'app01 and app02', 'app01, app02 and web01', 'app01, app02, web01
    and 4 more'; `joiner` 'or' lists them as alternatives."""
    names = [one_line(name) for name in names if one_line(name)]
    if len(names) <= 1:
        return names[0] if names else ""
    if len(names) > NAMES_SAID:
        return f"{', '.join(names[:NAMES_SAID])} {joiner} {len(names) - NAMES_SAID} more"
    return f"{', '.join(names[:-1])} {joiner} {names[-1]}"


def who(subject: str, one_of: int | None) -> str:
    """A subject, with how many objects the user's words found when the claim covers one of them."""
    return f"{subject} (one of {one_of} found)" if one_of and one_of > 1 else subject


def _joined(*parts: str) -> str:
    return " ".join(part for part in parts if part)


def value_sentence(*, measure: str, subject: str, window: dict[str, Any] | None, mode: str | None, value: str,
                   at: int | None = None, one_of: int | None = None, timezone: str | None = None,
                   beside: str | None = None) -> str:
    """'CPU usage of app01 today so far (Sep 24 00:00-10:00, Europe/Prague): average 25 %.' A peak says when it
    was reached ('at'); the newest sample says when it was taken ('as of'); `beside` follows the value ('average
    25 %, peak 61 % at Sep 24 09:15')."""
    said = f"{MODE_WORDS[mode]} {value}" if mode in MODE_WORDS else value
    if at is not None:
        zone = (window or {}).get("timezone") or timezone
        said += f" {'as of' if mode == 'last' else 'at'} {moment(at, zone)}"
    if beside:
        said += f", {beside}"
    return f"{_joined(f'{measure} of {who(subject, one_of)}', window_phrase(window))}: {said}."


def set_total_sentence(*, measure: str, objects: str, window: dict[str, Any] | None, mode: str | None, value: str,
                       known: int, of: int, without: int = 0, unread: int = 0, whole: bool = True) -> str:
    """'Cores across 12 VMware ESXis: total 480 (12 of 12 have a value).'; a total of only some says it is theirs."""
    said = f"{MODE_WORDS[mode]} {value}" if mode in MODE_WORDS else value
    head = _joined(f"{measure} across {objects}", window_phrase(window))
    if not without and not unread:
        read = str(of) if whole else f"the {of} read"
        rest = "" if whole else "; the set was not read whole"
        return f"{head}: {said} ({known} of {read} {'has' if known == 1 else 'have'} a value{rest})."
    left = [f"{without} {'has' if without == 1 else 'have'} no value" if without else "",
            f"{unread} could not be read" if unread else ""]
    what = MODE_WORDS.get(mode or "", "value")
    return (f"{head}: {said} of the {known} that {'has' if known == 1 else 'have'} a value "
            f"({', '.join(one for one in left if one)}, left out of the {what}).")


def shown_with_sentence(chart: str | None, lines: Sequence[tuple[str, str]]) -> str:
    """'XorMon's Drive Statistics chart also shows Total Drives: average 4.' - what NG shows next to a measure;
    without a chart, the capacity row: 'XorMon also shows Capacity total 6 TiB and Capacity used 2.9 TiB.'"""
    said = listed_names([f"{label}: {value}" if chart else f"{label} {value}" for label, value in lines])
    return f"XorMon's {chart} chart also shows {said}." if chart else f"XorMon also shows {said}."


#: How the average of one step is named as an adjective ("the highest hourly average").
STEP_ADJECTIVES = {"hour": "hourly", "day": "daily", "week": "weekly", "month": "monthly"}


def step_adjective(step: str) -> str:
    """The step an average stands for, as an adjective: 'hourly', 'daily'; a step of several hours or minutes as
    '6-hour', '90-minute'."""
    return STEP_ADJECTIVES.get(step) or step.replace(" hours", "-hour").replace(" minutes", "-minute")


def step_when(step: str, start_ms: int, timezone: str | None) -> str:
    """When the step an average stands for was, from its start: 'on Sep 25' (a day), 'in the week of Sep 22',
    'in the month of Sep 1', 'in the hour from Sep 25 10:00', 'in the 6 hours from Sep 25 06:00'."""
    at = moment(start_ms, timezone)
    day = at.rsplit(" ", 1)[0]
    if step == "day":
        return f"on {day}"
    if step in ("week", "month"):
        return f"in the {step} of {day}"
    return f"in the {step} from {at}"


def course_sentence(*, measure: str, subject: str, window: dict[str, Any] | None, average: str, peak: str,
                    peak_at: int, of_step: str | None = None, one_of: int | None = None,
                    timezone: str | None = None, flat: bool = False) -> str:
    """Course summary above its chart: average and peak, e.g. '... average 34 %, peak 61 % at Sep 25 10:15.' When
    points are step-averages (hourly/daily), the highest is that step's average, not an exact moment - finer
    detail isn't known. A `flat` course, whose lowest and highest read alike, 'stayed at' that value."""
    if flat:
        return f"{_joined(f'{measure} of {who(subject, one_of)}', window_phrase(window))}: stayed at {peak}."
    zone = (window or {}).get("timezone") or timezone
    if of_step:
        highest = f"highest {step_adjective(of_step)} average {peak} {step_when(of_step, peak_at, zone)}"
    else:
        highest = f"peak {peak} at {moment(peak_at, zone)}"
    return f"{_joined(f'{measure} of {who(subject, one_of)}', window_phrase(window))}: average {average}, {highest}."


def all_shown_sentence(total: int) -> str:
    """What "show more" is answered with when every row is in front of the person already."""
    if total == 1:
        return "The one row is already shown above."
    return f"All {total} rows are already shown above."


#: The plural words of the counted nouns and their singular, for a count of one.
_SINGULAR = {"objects": "object", "alerts": "alert", "events": "event", "lines": "line", "rows": "row",
             "groups": "group", "rules": "rule", "tags": "tag", "categories": "category", "reports": "report",
             "members": "member", "devices": "device"}


def counted_noun(noun: str, count: int) -> str:
    """'objects with a value' for many, 'object with a value' for one."""
    if count != 1:
        return noun
    return " ".join(_SINGULAR.get(word, word) for word in noun.split(" "))


def count_sentence(*, count: int, noun: str, qualifier: str | None, window: dict[str, Any] | None,
                   count_only: bool, at_least: str | None = None, condition: str | None = None) -> str:
    """'12 objects (VMware VM: 8, VMware Template: 4).' / 'NG counts 12 VMware VMs.' A count over right now says the
    span it looked through, never a bare 'right now'. `at_least` says what was not checked after a count that is only
    a lower bound."""
    # Predicate values stay outside the noun: a count of one must not singularize words in those values.
    what = _joined(f"{count} {counted_noun(noun, count)}", condition, f"({qualifier})" if qualifier else "",
                   span_phrase(window))
    if count_only:
        return f"NG counts {what}."
    if at_least:
        return f"At least {what}; {at_least}."
    return f"{what}."


def kept_sentence(*, count: int, of: int, noun: str, by: str) -> str:
    """What passed a condition the listing applied itself, never read as the whole list: '2 of the 3 reports match
    "schedule is daily".'"""
    return f'{count} of the {of} {noun} {"matches" if count == 1 else "match"} "{one_line(by)}".'


#: What the objects related to one object are called, by what each row is to it (relations' rows_are).
RELATIVES = {"parent": ("parent", "parents"), "child": ("child", "children"), "ancestor": ("ancestor", "ancestors")}


def relatives_sentence(*, name: str, count: int, relation: str, kinds: Sequence[tuple[int, str, str]]) -> str:
    """'esxi-04 has 7 parents: 4 Datastores, 1 Datacenter, 1 Cluster, 1 vCenter.' - how many objects are related
    to one object, and how many of each kind, in the order given (each kind by NG's label, its key where NG gives
    none)."""
    one, many = RELATIVES[relation]
    counted = ", ".join(f"{number} {singular if number == 1 else plural}" for number, singular, plural in kinds)
    return f"{name} has {count} {one if count == 1 else many}: {counted}." if counted else \
        f"{name} has {count} {one if count == 1 else many}."


def ranking_sentence(*, entries: Sequence[tuple[int, str, str]], noun: str, measure: str, order: str,
                     window: dict[str, Any] | None, of_total: int | None, of_noun: str | None = None) -> str:
    """'Top 3 vm by CPU usage (highest average CPU usage first), today so far (...): 1. app01 97 %; ...; of 120.'
    `of_noun` names what the total counts when the shown rows' noun does not ('; of 309 objects')."""
    head = f"Top {len(entries)} {noun} by {measure} ({order})"
    if window:
        head += f", {window_phrase(window)}"
    body = "; ".join(f"{position}. {label} {value}" for position, label, value in entries)
    tail = (f"; of {of_total}" + (f" {of_noun}" if of_noun else "")) if of_total is not None else ""
    return f"{head}: {body}{tail}."


def objects_comparison_sentence(*, measure: str, window: dict[str, Any] | None,
                                sides: Sequence[tuple[str, str]], delta: str | None,
                                statistic: str | None = None) -> str:
    """'CPU usage today so far (...): app01 average 25 % vs app02 average 40.5 % (+15.5 percentage points).'"""
    body = " vs ".join(_joined(label, statistic or "", value) for label, value in sides)
    return f"{_joined(measure, window_phrase(window))}: {body}{f' ({delta})' if delta else ''}."


def windows_comparison_sentence(*, measure: str, subject: str, sides: Sequence[tuple[dict[str, Any], str]],
                                delta: str | None, statistic: str | None = None) -> str:
    """'CPU usage of app01: last week (...) average 35 % -> this week so far (...) average 46 % (+11 percentage
    points).'"""
    body = " → ".join(_joined(window_phrase(window), statistic or "", value) for window, value in sides)
    return f"{measure} of {subject}: {body}{f' ({delta})' if delta else ''}."


def plural_of(label: str) -> str:
    """Plural of NG's kind label, by its last word ("VM"->"VMs", "Switch"->"Switches", "Library"->"Libraries"); a
    word already ending in s, or not ending in a letter, is left as is."""
    head, _, last = one_line(label).rpartition(" ")
    if not last or not last[-1].isalpha():
        return one_line(label)
    lower = last.casefold()
    if lower.endswith("s"):
        plural = last
    elif lower.endswith(("x", "z", "ch", "sh")):
        plural = last + ("ES" if last.isupper() else "es")
    elif lower.endswith("y") and len(lower) > 1 and lower[-2] not in "aeiou" and not last.isupper():
        plural = last[:-1] + "ies"
    else:
        plural = last + "s"
    return f"{head} {plural}" if head else plural


def _cell_text(cell: Any) -> str:
    return one_line(cell.get("text") if isinstance(cell, dict) else cell)


def _starts_with(words: str, head: str) -> bool:
    return bool(head) and " ".join(words.casefold().split()).startswith(" ".join(head.casefold().split()))


def join_platform_kind(platform: str | None, kind: str) -> str:
    """A kind named with its platform, each word once: 'Dell Compellent' + 'Hosts' -> 'Dell Compellent Hosts',
    'SAN Brocade' + 'SAN Ports' -> 'Brocade SAN Ports'; a kind already named after its platform is said alone."""
    if not platform or _starts_with(kind, platform):
        return kind
    said = {word.casefold() for word in kind.split()}
    kept = [word for word in platform.split() if word.casefold() not in said]
    return " ".join([*kept, kind]) if kept else kind


def table_subject(shared: dict[str, Any], *, noun: str, count: int, qualifier: str | None = None,
                  owners: Sequence[str] = ()) -> str:
    """What a table of objects lists, from what every row shares: 'Dell Compellent Hosts on compellent01', '2 Veeam
    B&R 13 Scale-Out Repositories in custom group SOR' without the number. `noun` is the listing's own word, said
    when the rows are of several kinds; `owners` are the result's own owners ('in custom group SOR')."""
    kind = _cell_text(shared.get("kind"))
    head = (kind if count == 1 else plural_of(kind)) if kind else counted_noun(noun, count)
    # the platform tells the class too; the class is said only when the platforms differ
    head = join_platform_kind(_cell_text(shared.get("platform")) or _cell_text(shared.get("class")), head)
    parent = _cell_text(shared.get("parent"))
    said = [f"on {parent}"] if parent else []
    for owner in owners:
        if owner and owner not in said and not (parent and owner.rstrip().endswith(f" {parent}")):
            said.append(owner)
    # a clause ('that passed') closes the phrase, so it never reads as said of the owner
    if qualifier and qualifier.startswith("that "):
        return " ".join(part for part in (head, *said, qualifier) if part)
    return " ".join(part for part in (head, qualifier or "", *said) if part)


def counted(count: int, singular: str, plural: str) -> str:
    """'1 VM', '140 VMs'."""
    return f"{count} {singular if count == 1 else plural}"


def share_text(count: int, total: int) -> str:
    """A part of a whole as a person reads it, in whole percent: '96 %'; a part that rounds to nothing or to all
    of it while it is neither says so ('<1 %', '>99 %')."""
    percent = count * 100 / total if total > 0 else 0.0
    if 0 < count and percent < 0.5:
        return "<1 %"
    if count < total and percent >= 99.5:
        return ">99 %"
    return f"{int(percent + 0.5)} %"


def distribution_sentence(*, measure: str, items: int, singular: str, plural: str, window: dict[str, Any] | None,
                          bins: Sequence[tuple[Any, Any, int]], unit: str | None, missing: int,
                          unit_key: str | None = None) -> str:
    """Spread of objects across ranges, with each range's share of those that have a value (empty ranges omitted);
    if some objects lack a value, shares are introduced as "of the N with a value", not of the full count."""
    lead = _joined(f"{measure} of {counted(items, singular, plural)}", window_phrase(window))
    held = [(lower, upper, count) for lower, upper, count in bins if count > 0]
    measured = sum(count for _lower, _upper, count in held)
    base = f"of the {measured} with a value, " if missing and held else ""
    parts = []
    for index, (lower, upper, count) in enumerate(held):
        verb = ("is at" if count == 1 else "are at") if index == 0 else "at"
        span = spoken_span(lower, upper, unit, unit_key=unit_key)
        parts.append(f"{counted(count, singular, plural)} ({share_text(count, measured)}) {verb} {span}")
    body = (", ".join(parts[:-1]) + " and " + parts[-1]) if len(parts) > 1 else (parts[0] if parts else "")
    tail = f"{counted(missing, singular, plural)} {'has' if missing == 1 else 'have'} no value" if missing else ""
    return f"{lead}: {'; '.join(one for one in (base + body, tail) if one) or 'none has a value'}."


# per-tool "NG has nothing" sentences in the person's words, (with a subject, without one); {subject}, {measure},
# {window}, {query}, {narrowed}, {way} and {properties} are filled from the read. A "<key>/narrowed" form is said when
# the read was narrowed; a form that is None, or a field the key needs and lacks, leaves the tool's own words.
NOTHING_TEMPLATES: dict[str, tuple[str, str | None]] = {
    "read_metrics": ("NG has no value of {measure} for {subject}{window}.", "NG has no value of {measure}{window}."),
    "read_series": ("NG has no data of {measure} for {subject}{window}.", "NG has no data of {measure}{window}."),
    "distribution": ("NG has no value of {measure} for {subject}{window}.", "NG has no value of {measure}{window}."),
    "read_properties": ("NG shows no configuration for {subject}.", None),
    "read_properties/objects": ("NG does not show {properties} for {subject}.",
                                "NG does not show {properties} in this read."),
    "relations": ("NG shows no related object{narrowed} for {subject}{way}.", None),
    "topology": ("NG's topology map shows nothing for {subject}.", "NG's topology map shows nothing here."),
    "list_topology_types": ("NG has no topology map for {subject}.", "NG has no topology map here."),
    "list_objects": ("NG lists none of {subject}{narrowed} now.", "NG lists no such objects{narrowed} now."),
    "search_objects": ("No object named {query}{narrowed} was found in this installation.", None),
    "search_objects/under": ("Nothing under {subject} matches {query}.", None),
    "find_by_address": ("No object with the address {query} was found.", None),
    "alerts_active": ("No alert from NG rules{narrowed} is active on {subject} right now.",
                      "No alert from NG rules{narrowed} is active right now."),
    "alert_events": ("No alert from NG rules{narrowed} was recorded for {subject}{window}.",
                     "No alert from NG rules{narrowed} was recorded{window}."),
    "health": ("NG shows no health status for {subject}, so it is not known whether anything is wrong.",
               "NG shows no health status here, so it is not known whether anything is wrong."),
    "health/narrowed": ("NG shows no object{narrowed} among {subject} now.", "NG shows no object{narrowed} now."),
    "data_status": ("NG reports no connection or data problem for {subject} now.",
                    "NG reports no connection or data problem now."),
    "data_status/outages": ("NG recorded no connection or data outage for {subject}{window}.",
                            "NG recorded no connection or data outage{window}."),
    "health_history": ("NG recorded no health problem for {subject}{window}.",
                       "NG recorded no health problem{window}."),
    "advisor": ("NG has no sizing advice for {subject}.", "NG has no sizing advice here."),
    "capacity_forecast": ("NG has no capacity values for {subject}.", "NG has no capacity values here."),
    "logs": ("NG has no log lines{narrowed} for {subject}{window}.", "NG has no log lines{narrowed}{window}."),
    "tags": ("NG shows you no tags.", None),
    "tags/categories": ("NG shows you no tag categories.", None),
    "tags/items": ("Nothing carries the tag {subject}.", None),
    "tags/item_tags": ("{subject} carries no tag.", None),
    "custom_groups": ("NG shows you no custom groups.", None),
    "custom_groups/items": ("The custom group {subject} has no members.", None),
    "alert_rules": ("NG shows you no alert rules.", None),
    "alert_rules/groups": ("NG shows you no alert groups.", None),
    "reports": ("NG shows you no scheduled reports.", None),
    "reports/mail_groups": ("NG shows you no mail groups.", None),
    "devices": ("NG lists no monitored devices.", None),
}
# fields a template needs beyond subject/window; missing ones fall back to the tool's own statement
_NOTHING_NEEDS = {"read_metrics": "measure", "read_series": "measure", "distribution": "measure",
                  "read_properties/objects": "properties", "search_objects": "query", "search_objects/under": "query",
                  "find_by_address": "query"}
#: How a narrowing argument of an empty read is said after what it looked for; "<tool>/<arg>" before "<arg>".
ARG_WORDS = {"level": "of level {value}", "severity": "of severity {value}", "health/severity": "with health {value}",
             "kind": "of the kind {value}", "name_contains": 'whose name contains "{value}"', "platforms": "on {value}"}
#: Said of an empty read narrowed by a condition this sentence has no words for.
NARROWED_BY_OTHER = "matching what was asked"


NAME_MATCH_WORDS = {"eq": "is", "prefix": "starts with", "suffix": "ends with", "contains": "contains"}


def search_variants_sentence(*, query: str, matches: list[str], subject: str | None,
                             window: dict[str, Any] | None = None, narrowed: str | None = None) -> str:
    """One unsuccessful name search, with every name-matching variant that was actually read."""
    ways = listed_names([NAME_MATCH_WORDS[match] for match in dict.fromkeys(matches)], "or")
    where = f"among {subject}" if subject else "in this installation"
    condition = f" {narrowed}" if narrowed else ""
    when = f" {span_phrase(window)}" if window else ""
    return f'No object with a name that {ways} "{one_line(query)}" was found {where}{condition}{when}.'


def nothing_key(key: str) -> str | None:
    """The template an empty answer's key is said by: its own, else its tool's; None when there is none."""
    if key in NOTHING_TEMPLATES:
        return key
    tool = key.split("/", 1)[0]
    return tool if tool in NOTHING_TEMPLATES else None


def nothing_sentence(key: str, *, subject: str | None, window: dict[str, Any] | None = None,
                     measure: str | None = None, properties: str | None = None, query: str | None = None,
                     way: str | None = None, narrowed: str | None = None) -> str | None:
    """"No data" sentence for a tool/key, with the subject-less form when no subject is known; None if there's no
    template or a needed field is missing (caller then uses the tool's own statement)."""
    held = NOTHING_TEMPLATES.get(f"{key}/narrowed") if narrowed else None
    held = held or NOTHING_TEMPLATES.get(key)
    if held is None:
        return None
    template = held[0] if subject or "{subject}" not in held[0] else held[1]
    needs = _NOTHING_NEEDS.get(key)
    values = {"measure": measure, "properties": properties, "query": query}
    if template is None or (needs and not values[needs]):
        return None
    if narrowed and "{narrowed}" not in template:
        template = template[:-1] + "{narrowed}."
    said = template.format(subject=subject or "", measure=measure or "", properties=properties or "",
                           query=f'"{one_line(query)}"' if query else "", way=f" {way}" if way else "",
                           narrowed=f" {narrowed}" if narrowed else "",
                           window=f" {span_phrase(window)}" if window else "")
    return one_line(said)


# an empty listing narrowed by its own arguments: what it lists, then what each argument narrowed it to
NARROWED_NOTHING: dict[str, tuple[str, dict[str, str]]] = {
    "tags": ("NG shows you no tags", {"category": 'in the category "{value}"'}),
    "custom_groups": ("NG shows you no custom group", {"group": 'named "{value}"'}),
    "reports": ("NG shows you no scheduled report", {"report": 'named "{value}"', "schedule": "that runs {value}"}),
    "reports/mail_groups": ("NG shows you no mail group", {"report": 'named "{value}"'}),
    "alert_rules": ("NG shows you no alert rules", {"group": "in the alert group {value}"}),
    "alert_rules/groups": ("NG shows you no alert groups",
                           {"platform": "for {value}", "class": "for the {value} class"}),
    "devices": ("NG lists no monitored devices", {"platform": "on {value}", "class": "in the {value} class"}),
}


def narrowed_nothing_sentence(key: str, narrowed: dict[str, str]) -> str | None:
    """'NG shows you no custom group named "Backups".'; None when the listing has no words for these arguments."""
    lead, phrases = NARROWED_NOTHING.get(key, ("", {}))
    said = [phrase.format(value=one_line(narrowed[name])) for name, phrase in phrases.items() if narrowed.get(name)]
    return f"{lead} {' '.join(said)}." if lead and said else None


def none_passed_sentence(*, set_size: int, noun: str, by: str, window: dict[str, Any] | None,
                         over_span: bool = False) -> str:
    """'None of the 120 objects matched "average CPU usage above 90 %", today so far (...).' `over_span`: the rows
    counted are what happened in the window (events, log lines), so right now is said as the span read."""
    tail = f", {(span_phrase if over_span else window_phrase)(window)}" if window else ""
    return f'None of the {set_size} {noun} matched "{one_line(by)}"{tail}.'


def counted_words(text: str) -> str:
    """NG's 'N word(s)' said by its number: '1 component', '2 components'."""
    words = text.split(" ")
    for at, word in enumerate(words):
        if at and word.endswith("(s)") and words[at - 1].isdigit():
            words[at] = word[:-3] + ("" if words[at - 1] == "1" else "s")
    return " ".join(words)


def state_sentence(*, subject: str, what: str, state: str, severity: str | None, detail: str | None,
                   as_of: int | None, fresh: bool, limit_s: int, timezone: str | None, since: int | None = None,
                   one_of: int | None = None, parts: str = "", since_at_least: bool = False) -> str:
    """'app01 health: warning (as of Sep 24 09:58).' / '... (last known Sep 23 10:00, older than 15 min).' /
    '... (time not given).'"""
    word = state if not severity or severity.casefold() == state.casefold() else f"{state}, {severity}"
    said = f"{who(subject, one_of)} {what}: {word}"
    detail = counted_words(one_line(detail))
    if detail:
        said += f" - {detail.rstrip('.')}"
    if since is not None:
        said += f", since {'at least ' if since_at_least else ''}{moment(since, timezone)}"
    if as_of is None:
        said += " (time not given)"
    elif fresh:
        said += f" (as of {moment(as_of, timezone)})"
    else:
        said += f" (last known {moment(as_of, timezone)}, older than {limit_words(limit_s)})"
    return f"{said}. {parts}" if parts else f"{said}."


#: The most parts not ok one state sentence names; the rest are counted.
PARTS_NAMED = 5
#: A part's note is cut to this many characters in a sentence.
NOTE_CHARS = 160


def parts_sentence(parts: Sequence[tuple[str, str | None, str, str | None]], total: int) -> str:
    """'Not ok: enterprise01 (Managed Server, error - Backup failed), vcenter03 (Managed Server, error), and 3
    more.' from (name, kind, state, note) of each part."""
    said = []
    for name, kind, state, note in parts[:PARTS_NAMED]:
        note = one_line(note)
        note = note if len(note) <= NOTE_CHARS else note[:NOTE_CHARS - 1].rstrip() + "…"
        inside = ", ".join(one for one in (kind, state + (f" - {note.rstrip('.')}" if note else "")) if one)
        said.append(f"{one_line(name)} ({inside})")
    more = total - len(said)
    tail = f", and {more} more" if more > 0 else ""
    return f"Not ok: {', '.join(said)}{tail}." if said else ""


def limit_words(seconds: int) -> str:
    if seconds % 3600 == 0 and seconds >= 3600:
        hours = seconds // 3600
        return f"{hours} hour{'s' if hours != 1 else ''}"
    minutes = max(1, round(seconds / 60))
    return f"{minutes} min"


def forecast_sentence(*, subject: str, levels: Sequence[tuple[str, str]], predicted: str | None,
                      horizon: str | None, computed_at: int | None, timezone: str | None,
                      one_of: int | None = None) -> str:
    """'Forecast for pool1: 42 days to 90 %, 60 days to 100 %. A prediction, not a measurement.'"""
    parts = [f"{days} to {threshold}" for days, threshold in levels]
    if predicted is not None:
        parts.append(f"{predicted} predicted{f' in {horizon}' if horizon else ''}")
    said = f"Forecast for {who(subject, one_of)}: {', '.join(parts)}"
    if computed_at is not None:
        said += f" (computed {moment(computed_at, timezone)})"
    return f"{said}. {PREDICTION_SAYS}"


def no_forecast_sentence(*, subject: str, reason: str | None, now: Sequence[str] = ()) -> str:
    """'NG has no capacity forecast for pool1: not enough history.' NG's reason code is said in words; the capacity
    the read holds now is said beside it, never only offered."""
    said = ng_reason(reason)
    tail = f": {said.rstrip('.')}" if said else ""
    held = f" Its capacity now, as NG last read it: {', '.join(now)}." if now else ""
    return f"NG has no capacity forecast for {subject}{tail}.{held}"


def recommendation_sentence(*, subject: str, advice: str, current: str | None, recommended: str | None,
                            reason: str | None, one_of: int | None = None) -> str:
    """'Advisor suggests for app01: reduce vCPU (current 8, recommended 4). Nothing was changed.'"""
    values = [part for part in (f"current {current}" if current else "",
                                f"recommended {recommended}" if recommended else "") if part]
    said = f"Advisor suggests for {who(subject, one_of)}: {advice.strip().rstrip('.')}"
    if values:
        said += f" ({', '.join(values)})"
    reason = ng_reason(reason)
    if reason:
        said += f"; {reason.rstrip('.')}"
    return f"{said}. {NOTHING_CHANGED}"


def property_sentence(*, subject: str, prop: str, value: str, as_of: int, timezone: str | None,
                      one_of: int | None = None) -> str:
    """'app01 OS: Linux (as read Sep 24 10:00).'"""
    return f"{who(subject, one_of)} {prop}: {one_line(value)} (as read {moment(as_of, timezone)})."


def existence_sentence(*, entity_kind: str, name: str, details: Sequence[tuple[str, str]],
                       what: str | None = None) -> str:
    """"NG lists the report 'Weekly capacity' (Schedule: weekly)." An object is said as NG lists it, by its kind and
    platform: "NG lists 'app01' (VM, VMware)."."""
    said = [f"{one_line(key)}: {one_line(value)}" for key, value in details]
    extra = f" ({'; '.join(said)})" if said else ""
    if entity_kind in ("object", "device") and what:
        return f"NG lists '{one_line(name)}' ({'; '.join([one_line(what), *said])})."
    word = ENTITY_WORDS.get(entity_kind, entity_kind.replace("_", " ").capitalize())
    word = word if word[:2].isupper() else word[:1].lower() + word[1:]
    return f"NG lists the {word} '{one_line(name)}'{extra}."


def relation_sentence(*, relation: str, from_: str, to: str, hops: Sequence[str] = ()) -> str:
    if relation == "topology_path":
        return " → ".join([from_, *hops, to]) + "."
    return RELATION_TEMPLATES[relation].format(from_=from_, to=to)


def question_text(why: str, phrase: str | None = None, *, what: str | None = None, of: str | None = None,
                  alone: bool = False) -> str:
    """The question's sentence; an 'other' question whose options are one kind of thing names it ('Which topology
    map of compellent01 do you mean?'). Close names asked `alone` say first what nothing is named."""
    if what and phrase and why == "ambiguous_object":
        return SAME_NAMED.format(what=what, phrase=f'"{phrase}"')
    if why not in QUESTION_TEMPLATES or why == "other":
        if what:
            return WHICH_OF_WHAT.format(what=what, of=f" of {of}" if of else "")
    template = QUESTION_TEMPLATES.get(why, QUESTION_TEMPLATES["other"])
    quoted = f'"{phrase}"' if phrase else "these words"
    if why == "near_name" and alone and phrase:
        template = NEAR_NAME_ALONE
    return template.format(phrase=quoted)


def unavailable_sentence(reason: str, about: str | None = None) -> str:
    """'I could not answer this question: <reason>.' A reason that ends by asking the person something keeps its
    question mark."""
    what = f"this for {about}" if about else "this question"
    reason = reason.strip()
    end = "?" if reason.endswith("?") else "."
    reason = reason.rstrip(".?").rstrip() or "no reason was given"
    # an ordinary first word is lowered to run on after the colon; a name with capitals (NG, XorMon) stays
    first = reason.split(" ", 1)[0]
    if len(first) > 1 and first[0].isupper() and first[1:].islower():
        reason = reason[0].lower() + reason[1:]
    return f"I could not answer {what}: {reason}{end}"


def wrong_kind_sentence(measure: MeasureRef) -> str:
    """Why a measure cannot be read as asked, by its own kind: a setting has no history, a measurement is no setting.
    Named by its label, never by its ref."""
    name = measure_name(measure).strip()
    if not name or name == measure.ref or is_ref(name):
        name = ASKED_MEASURE
    if name[:1].islower() and name[1:2].islower():
        name = name[0].upper() + name[1:]
    return (NO_HISTORY if measure.measure_kind == "property" else NOT_A_SETTING).format(name=name)


# ----------------------------------------------------------------------------- the verdict of a health read of a set

#: What a verdict says each condition of a health read is, for one device and for several.
VERDICT_WORDS = {
    "trouble": ("has trouble", "have trouble", "trouble"),
    "error": ("has health error", "have health error", "health error"),
    "warning": ("has health warning", "have health warning", "health warning"),
    "ok": ("is healthy (health ok)", "are healthy (health ok)", "health ok"),
    "unknown": ("has health unknown", "have health unknown", "health unknown"),
    "ignored": ("is ignored by NG", "are ignored by NG", "an ignored state"),
    "test": ("is in test", "are in test", "a test state"),
    "not_ok": ("is not ok", "are not ok", "a state other than ok"),
    "down": ("has a connection or data error", "have a connection or data error", "a connection or data error"),
}
#: The conditions whose verdict names the state of each device by kind; the others name the devices alone.
_BY_KIND = frozenset({"trouble", "not_ok", "down"})
#: How many devices a verdict says in detail, and how many it names in its first sentence.
VERDICT_DETAILED = 5
VERDICT_LISTED = 10
#: NG's reason is cut to this many characters in a verdict.
VERDICT_REASON_CHARS = 240
PAGE_NAME = "NG's Health status page"
HIDDEN_HEALTH = "NG shows its health as unknown while the connection fails"
VERDICT_STATES = (("error", "in error"), ("warning", "in warning"), ("unknown", "unknown"), ("ok", "ok"),
                  ("ignored", "ignored"), ("test", "in test"), ("(none)", "without a health state"))


def _cut(text: Any, limit: int) -> str:
    said = one_line(text)
    return said if len(said) <= limit else said[:limit - 1].rstrip() + "…"


def _kinds_said(device: dict[str, Any]) -> str:
    said = []
    for kind in device.get("types") or []:
        state = device.get("health" if kind == "health" else kind)
        said.append(f"{kind} {state}" if state else kind)
    return ", ".join(said)


def _verdict_part(part: dict[str, Any], timezone: str | None) -> str:
    state = str(part.get("state") or "")
    note = _cut(part.get("note"), NOTE_CHARS).rstrip(".")
    inside = [one for one in (one_line(part.get("kind")), state + (f" - {note}" if note else "")) if one]
    at = part.get("as_of")
    if isinstance(at, int):
        inside.append(f"row of {moment(at, timezone)}" if part.get("stored_state") else moment(at, timezone))
    return f"{one_line(part.get('name'))} ({', '.join(inside)})"


def _verdict_detail(device: dict[str, Any], condition: str, timezone: str | None) -> str:
    said = []
    kinds = _kinds_said(device) if condition in _BY_KIND else ""
    since = device.get("since")
    if kinds and isinstance(since, int) and device.get("problem") in ("connection_lost", "data_failing"):
        kinds += f" since {'at least ' if device.get('since_at_least') else ''}{moment(since, timezone)}"
    elif isinstance(device.get("as_of"), int):
        kinds = ", ".join(one for one in (kinds, f"as of {moment(device['as_of'], timezone)}") if one)
    if kinds:
        said.append(kinds)
    if device.get("masked") and condition in _BY_KIND:
        said.append(HIDDEN_HEALTH)
    if device.get("reason"):
        said.append(f"NG's reason: {_cut(device['reason'], VERDICT_REASON_CHARS).rstrip('.')}")
    text = f"{one_line(device.get('name'))}: {'; '.join(said)}" if said else ""
    if device.get("parts_unread"):
        said.append("NG did not answer for its parts, so they could not be checked")
        text = f"{one_line(device.get('name'))}: {'; '.join(said)}"
    parts = [one for one in device.get("parts") or [] if isinstance(one, dict) and one.get("name")]
    if parts:
        total = device.get("parts_not_ok") if isinstance(device.get("parts_not_ok"), int) else len(parts)
        named = ", ".join(_verdict_part(one, timezone) for one in parts[:PARTS_NAMED])
        more = total - min(len(parts), PARTS_NAMED)
        listed_parts = f"{named}, and {more} more" if more > 0 else named
        text = f"{end_sentence(text)} Its parts not ok: {listed_parts}" if text else \
            f"{one_line(device.get('name'))} has parts not ok: {listed_parts}"
    return end_sentence(text) if text else ""


def _ignored_reasons(verdict: dict[str, Any]) -> str:
    reasons = [one for one in verdict.get("ignored_reasons") or [] if isinstance(one, dict) and one.get("reason")]
    return "; ".join(f"{_cut(one['reason'], 80)}" + (f" ({one['count']})" if len(reasons) > 1 else "")
                     for one in reasons)


def _ignored_said(verdict: dict[str, Any], *, of_all: bool) -> str:
    count = int(verdict.get("ignored") or 0)
    if not count:
        return ""
    reasons = _ignored_reasons(verdict)
    head = f"all {count}" if of_all and count > 1 else str(count)
    return f"{head} {'is' if count == 1 else 'are'} ignored by NG" + (f" (NG's reason: {reasons})" if reasons else "")


def _others_said(verdict: dict[str, Any]) -> str:
    said = []
    for one in verdict.get("watched_others") or []:
        if not isinstance(one, dict) or not one.get("name"):
            continue
        kinds = [f"{kind} error" for kind in one.get("types") or [] if kind != "health"]
        health = f"health {one['health']}" if one.get("health") else "no health state"
        said.append(f"{one_line(one['name'])} {', '.join(kinds + [health])}")
    more = int(verdict.get("watched_others_count") or 0) - len(said)
    if said and more > 0:
        said.append(f"{more} more")
    return ", ".join(said)


def _unknown_said(verdict: dict[str, Any], timezone: str | None) -> str:
    """An unknown device is named with NG's reason, so unknown never reads as ok."""
    count = int(verdict.get("unknown_count") or 0)
    if not count:
        return ""
    named = []
    for one in verdict.get("unknown") or []:
        if not isinstance(one, dict) or not one.get("name"):
            continue
        why = _cut(one.get("reason"), 120).rstrip(".") or "NG gives no reason, so it could not be checked"
        named.append(f"{one_line(one['name'])} ({why})")
    more = count - len(named)
    if more > 0:
        named.append(f"{more} more")
    verb = "is" if count == 1 else "are"
    return f"{count} {verb} unknown to NG: {', '.join(named)}"


def states_counted(by_class: dict[str, Any]) -> str:
    total: dict[str, int] = {}
    for counts in by_class.values():
        for state, _words in VERDICT_STATES:
            if isinstance(counts, dict) and isinstance(counts.get(state), int):
                total[state] = total.get(state, 0) + counts[state]
    return ", ".join(f"{total[state]} {words}" for state, words in VERDICT_STATES if total.get(state))


@dataclass(frozen=True)
class VerdictSaid:
    """A verdict in its pieces: said as one run of sentences in the claim, laid out in the bubble."""
    lead: tuple[str, ...] = ()
    #: one sentence a device, said in detail
    details: tuple[str, ...] = ()
    #: the closing sentence's clauses, joined by semicolons in the claim and one a paragraph in the bubble
    closing: tuple[str, ...] = ()
    tail: tuple[str, ...] = ()

    def sentence(self) -> str:
        closing = (end_sentence("; ".join(self.closing)),) if self.closing else ()
        return " ".join(self.lead + self.details + closing + self.tail)

    def mapped(self, change: Callable[[str], str]) -> VerdictSaid:
        return VerdictSaid(*(tuple(change(one) for one in pieces)
                             for pieces in (self.lead, self.details, self.closing, self.tail)))

    def markdown(self) -> str:
        paragraphs = list(self.lead)
        if self.details:
            paragraphs.append("\n".join(f"- {one}" for one in self.details))
        paragraphs += [end_sentence(one) for one in self.closing] + list(self.tail)
        return "\n\n".join(paragraphs)


def health_verdict_sentence(verdict: dict[str, Any], *, timezone: str | None, yes_no: bool,
                            scope: str | None = None, complete: bool = True) -> str:
    """The verdict as one run of sentences (the claim's text)."""
    return health_verdict_said(verdict, timezone=timezone, yes_no=yes_no, scope=scope, complete=complete).sentence()


def health_verdict_said(verdict: dict[str, Any], *, timezone: str | None, yes_no: bool,
                        scope: str | None = None, complete: bool = True) -> VerdictSaid:
    """Never no while a device is unknown, never at least on a whole read, and an unwatched set is never none."""
    condition = str(verdict.get("condition") or "trouble")
    one, many, noun = VERDICT_WORDS.get(condition, VERDICT_WORDS["trouble"])
    hits = [one_hit for one_hit in verdict.get("hits") or [] if isinstance(one_hit, dict)]
    count = int(verdict.get("hit_count") or 0)
    base = int(verdict.get("base") or 0)
    watched = int(verdict.get("watched") or 0)
    no_state = verdict.get("no_state") if isinstance(verdict.get("no_state"), dict) else None
    unread = int(verdict.get("unread") or 0)
    unassessed = _unassessed_said(verdict)
    tail = _counters_said(verdict, scope) + _no_state_said(no_state) + _unread_said(unread) + unassessed
    assessment = assess_health(verdict, complete=complete and not unassessed)
    collection_relevant = condition in COLLECTION_CONDITIONS
    collection_problem = assessment.outcome == "collection_problem"
    collection_unread = collection_relevant and bool(verdict.get("collection_unread"))
    collection_lead = "NG reports connection or data problems in the requested scope."
    collection_limit = ("NG's connection and data status could not be fully checked, so further problems "
                        "cannot be ruled out.")
    if collection_unread:
        tail.append(collection_limit)
    plural = "s" if base != 1 else ""
    where = (f"the {base} object{plural} asked that NG has a health row for" if verdict.get("of_set")
             else f"the {base} {scope + ' ' if scope else ''}object{plural} on {PAGE_NAME}")
    if base == 0:
        if collection_problem:
            no_rows = [] if unassessed else [f"{PAGE_NAME} returned no rows"
                                            f"{' for ' + scope if scope else ''}."]
            return VerdictSaid(lead=(collection_lead, *no_rows), tail=tuple(tail))
        if unassessed:
            return VerdictSaid(tail=tuple(tail))
        if no_state and int(no_state.get("count") or 0):
            return VerdictSaid(lead=("NG shows no health status for the objects asked, so it is not known whether "
                                     "anything is wrong.",), tail=tuple(tail))
        if unread:
            return VerdictSaid(lead=(f"No health row of the objects asked was read, so it is not known whether any "
                                     f"device {one}.",), tail=tuple(_unread_said(unread)))
        return VerdictSaid(lead=(f"{PAGE_NAME} returned no rows{' for ' + scope if scope else ''}, so it is not "
                                 f"known whether any device {one}.",))
    sentences: list[str] = []
    details: list[str] = []
    undecided = int(verdict.get("unknown_count") or 0) if condition in ("error", "warning", "trouble") else 0
    if count:
        names = []
        for device in hits[:VERDICT_LISTED]:
            inside = [one_line(device.get("class"))] if device.get("class") else []
            if condition in _BY_KIND and _kinds_said(device):
                inside.append(_kinds_said(device))
            names.append(f"{one_line(device.get('name'))} ({', '.join(inside)})" if inside
                         else one_line(device.get("name")))
        more = count - len(names)
        listed_hits = ", ".join(names) + (f" and {more} more" if more > 0 else "")
        lead = f"{count} device{'s' if count != 1 else ''} {one if count == 1 else many}: {listed_hits}"
        sentences.append(end_sentence(f"Yes, {lead}" if yes_no else lead))
        if condition not in ("ok", "ignored", "test", "unknown"):
            details = [one_detail for one_detail in (_verdict_detail(device, condition, timezone)
                                                     for device in hits[:VERDICT_DETAILED]) if one_detail]
    elif collection_problem and not (condition == "error" and undecided):
        # an unknown device is said first when error, the health state alone, is asked
        sentences.append(collection_lead)
    elif watched == 0:
        sentences.append(f"Whether any of {where} {one} cannot be said: NG watches none of them; "
                         f"{_ignored_said(verdict, of_all=True) or 'none has a health state'}, so none is known "
                         "healthy or unhealthy.")
        return VerdictSaid(lead=tuple(sentences), tail=tuple(tail))
    elif undecided and undecided >= watched:
        rest = "; ".join(one_rest for one_rest in (_unknown_said(verdict, timezone),
                                                   _ignored_said(verdict, of_all=False)) if one_rest)
        sentences.append(f"Whether any of {where} {one} cannot be said: NG watches {watched} of them, and {rest}.")
        return VerdictSaid(lead=tuple(sentences), tail=tuple(tail))
    elif undecided or unread:
        unknown = f": {_unknown_said(verdict, timezone)}" if undecided else ""
        sentences.append(f"NG shows no device with {noun} among the {watched - undecided} it can tell of {where}, "
                         f"so {noun} cannot be ruled out{unknown}.")
    elif collection_unread:
        sentences.append(f"The health rows alone do not establish whether any device {one}.")
    elif assessment.outcome == "undetermined":
        sentences.append(f"No matching device was found in the checked part of the requested set; "
                         f"whether any other device {one} is not known.")
    else:
        lead = f"no device {one}"
        sentences.append(end_sentence(f"No, {lead}" if yes_no else lead[:1].upper() + lead[1:]))
    counted = states_counted(verdict.get("by_class") or {})
    reasons = _ignored_reasons(verdict)
    ignored = int(verdict.get("ignored") or 0)
    why_ignored = f"NG's reason for the {ignored} ignored: {reasons}" if ignored and reasons else ""
    if condition in ("ok", "unknown", "ignored", "test", "not_ok"):
        said = f"Of {where}: {counted}" if counted else f"Of {where}"
        closing = [one for one in (said, why_ignored) if one]
    else:
        others = _others_said(verdict)
        watched_said = f"NG watches {watched} of {where}" + (f" ({counted})" if counted else "") + (
            f": {others}" if others else "")
        rest = [one_rest for one_rest in (why_ignored, _unknown_said(verdict, timezone)
                                          if count or not undecided else "") if one_rest]
        closing = [watched_said, *rest]
    return VerdictSaid(lead=tuple(sentences), details=tuple(details), closing=tuple(closing), tail=tuple(tail))


def _unassessed_said(verdict: dict[str, Any]) -> list[str]:
    """Name every requested part the status-page read did not assess, including after a merge."""
    labels = list(dict.fromkeys(one_line(one.get("label")) for one in verdict.get("unassessed_scopes") or []
                               if isinstance(one, dict) and one.get("label")))
    if not labels:
        return []
    return [f"{PAGE_NAME} returned no rows for {listed_names(labels)}, so health remains undetermined for these "
            "requested parts. This page covers device status; its empty result does not establish that these "
            "objects are absent or healthy."]


def _counters_said(verdict: dict[str, Any], scope: str | None) -> list[str]:
    """NG's counters show the ignored under their own state, so the whole page's numbers are reconciled once."""
    shown = int(verdict.get("ignored_shown_unknown") or 0)
    counted = verdict.get("page_counts") if isinstance(verdict.get("page_counts"), dict) else None
    if not shown or counted is None or scope or verdict.get("of_set"):
        return []
    return [f"NG's own status counters file the {shown} ignored under Unknown, so they show Unknown "
            f"{counted.get('unknown', 0)} and Ignored {counted.get('ignored', 0)}."]


def _unread_said(unread: int) -> list[str]:
    """Held objects with no page row whose own row was not read: their health is not known, never none."""
    if not unread:
        return []
    many = unread != 1
    return [f"{unread} more of the objects asked {'have' if many else 'has'} no row on {PAGE_NAME} and "
            f"{'were' if many else 'was'} not read by {'their' if many else 'its'} own health row, so "
            f"{'their' if many else 'its'} health is not known."]


def _no_state_said(no_state: dict[str, Any] | None) -> list[str]:
    """The held objects with no row on NG's page: no state, never ok and never unchecked."""
    held = int(no_state.get("count") or 0) if no_state else 0
    if not held or no_state is None:
        return []
    platforms = [one for one in no_state.get("absent_platforms") or [] if isinstance(one, dict)]
    split = ""
    if platforms:
        named = ", ".join(f"{one_line(one.get('label') or one.get('platform'))} {one.get('count')}"
                          for one in platforms)
        others = int(no_state.get("others") or 0)
        split = (f" ({no_state.get('of_absent_platforms')} of platforms it shows no row of: {named}"
                 + (f"; {others} other{'s' if others != 1 else ''}" if others else "") + ")")
    names = [one_line(one.get("name")) + (f" ({key_words(one['kind'])})" if one.get("kind") else "")
             for one in no_state.get("objects") or [] if isinstance(one, dict) and one.get("name")]
    if names:
        more = held - len(names)
        split += f" ({listed_names(names)}" + (f" and {more} more" if more > 0 else "") + ")"
    return [f"{PAGE_NAME} shows no row for {held} of the objects asked{split}: NG keeps no health state for "
            f"{'it' if held == 1 else 'them'} there."]


def row_words(entry: dict[str, Any] | None) -> str:
    """A page row by what it shows, so a change names both states the reads saw."""
    if entry is None:
        return "no row"
    said = [f"health {entry['state']}" if entry.get("state") else "no health state"]
    said += [f"{kind} error" for kind in ("connection", "data") if entry.get(kind) == "error"]
    return ", ".join(said) + (" (ignored by NG)" if entry.get("ignored") else "")


def health_change_sentence(read_at: str, changes: list[tuple[str, str, str]], more: int) -> str:
    """A row an earlier read showed otherwise is said as a change, never as a state of now."""
    said = [f"{name} went from {then} to {now}" for name, then, now in changes]
    if more:
        said.append(f"{more} more {'rows' if more != 1 else 'row'} changed")
    return f"Since {PAGE_NAME} was read at {read_at}: {'; '.join(said)}."
