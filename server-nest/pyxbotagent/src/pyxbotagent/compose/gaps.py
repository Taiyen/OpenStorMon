"""What an answer's averages and peaks stand on: a series with values at only part of the window asked, or two
objects with the very same samples, is said beside the chart. Read only from what the claims already read (checked_read,
cached for the answer); NG is never asked."""

from __future__ import annotations

from dataclasses import dataclass
from statistics import median
from typing import Any, Sequence

from ..core.errors import Refusal
from ..core.ids import is_ref
from ..core.period import StepSpan, hour_spans, other_reading
from ..core.refs import ObjectRef, Result
from .base import ComposeEnv, Composed, Part, checked_read
from .collection import fact_for, names_said, outages_sentence, sentence_shown, why_sentence
from .names import shown_names
from .sentences import end_sentence, listed_names, moment
from .tables import is_number, points_of, rows_of

MINUTE_MS = 60_000
#: A newest sample not written yet is routine; a tenth of the window missing can visibly move an average or a peak.
SHORT_SHARE = 0.10
SHORT_COUNT = 2
#: Below this share of the window with data, one object's numbers mislead unless their own sentence says so.
HEADLINE_SHARE = 0.80
#: The most missing times one sentence names; more are said by how many.
TIMES_SAID = 3
#: The most cover sentences one chart takes; more are said as one.
COVERS_SAID = 3
#: Statistics that stand on every sample of the window (a newest sample does not).
OVER_WINDOW = ("avg", "max", "min")
#: Distinct values two series need before being the same is worth saying (a flat idle 0 matches by nature).
SAME_VALUES = 2
SAME_SAMPLES = 3
#: NG's situations in which no data comes now.
NOT_COMING = ("connection_lost", "data_failing", "switched_off")


@dataclass(frozen=True)
class WindowCover:
    """How much of a window's grid a series has values at, at the spacing its samples were read."""

    expected: int
    valued: int
    spacing_ms: int
    first_at: int
    last_at: int
    missing_at: tuple[int, ...]
    one_run: bool
    start: int
    end: int

    @property
    def missing(self) -> int:
        return self.expected - self.valued

    @property
    def key(self) -> tuple[Any, ...]:
        return self.expected, self.valued, self.first_at, self.last_at, self.missing_at


def window_cover(points: Sequence[Sequence[Any]], window: dict[str, Any] | None, bucket_minutes: Any,
                 now_ms: int, spans: Sequence[StepSpan] | None = None) -> WindowCover | None:
    """The cover of one series over its window; None for a read of right now, or when no sample has a value.
    `spans` are the stretches of a window read only some hours of each day: only they are expected to hold samples
    (storage-block-1967, 5 Oct: 140 of 140 day hours were said as "140 of the 322 hourly samples")."""
    if not isinstance(window, dict) or window.get("kind") == "latest":
        return None
    start, to = window.get("from"), window.get("to")
    if not isinstance(start, int) or not isinstance(to, int):
        return None
    end = min(to, now_ms)
    inside = [point for point in points if start <= point[0] <= end]
    valued = [point[0] for point in inside if is_number(point[1])]
    if not valued or end <= start:
        return None
    gaps = _gaps([int(at) for at in valued])
    # NG may answer coarser than asked: the samples' own spacing keeps a 15-minute device from reading as gaps
    bucket = int(bucket_minutes) * MINUTE_MS if is_number(bucket_minutes) and bucket_minutes > 0 else 0
    spacing = max(bucket, int(median(gaps)) if gaps else 0)
    if spacing <= 0:
        return None
    grid = _gaps([int(point[0]) for point in inside])
    # empty points count only on a grid no finer than the samples; a finer grid's empty points are no gaps
    on_grid = not grid or median(grid) >= spacing
    empty = tuple(int(point[0]) for point in inside if not is_number(point[1])) if on_grid else ()
    # a stretch shorter than the samples' spacing (one hour a day read at a daily spacing) still expects one sample
    expected = (sum(max(1, length // spacing) for one in spans
                    if (length := min(one.to, end) - max(one.from_, start)) > 0) if spans
                else (end - start) // spacing)
    return WindowCover(expected=max(len(valued) + len(empty), expected), valued=len(valued),
                       spacing_ms=spacing, first_at=int(valued[0]), last_at=int(valued[-1]), missing_at=empty,
                       one_run=all(gap < 2 * spacing for gap in gaps), start=start, end=end)


def stretches_of(window: Any) -> list[StepSpan] | None:
    """The stretches a window read only some hours of each day holds; None for a window read whole."""
    return hour_spans(window) if window is not None and getattr(window, "hours", None) is not None else None


def _gaps(stamps: Sequence[int]) -> list[int]:
    return [later - earlier for earlier, later in zip(stamps, stamps[1:]) if later > earlier]


def falls_short(cover: WindowCover | None) -> bool:
    return cover is not None and cover.missing >= SHORT_COUNT and cover.missing >= SHORT_SHARE * cover.expected


def _samples_words(spacing_ms: int) -> str:
    minutes = spacing_ms // MINUTE_MS
    if minutes == 60:
        return "hourly samples"
    if minutes == 1440:
        return "daily values"
    if minutes and minutes % 60 == 0:
        return f"samples taken every {minutes // 60} hours"
    return f"samples taken every {minutes} minutes"


def _times(stamps: Sequence[int], timezone: str | None) -> str:
    """Moments as one sentence lists them: the day said once, again only when it changes."""
    said, day = [], None
    for stamp in stamps:
        at = moment(stamp, timezone)
        on, _gap, clock = at.rpartition(" ")
        said.append(clock if on == day else at)
        day = on
    return listed_names(said)


def _stopped(cover: WindowCover) -> bool:
    """The course starts with the window and ends well before it does."""
    return cover.first_at - cover.start <= cover.spacing_ms and cover.end - cover.last_at > 2 * cover.spacing_ms


def cover_sentence(names: Sequence[str], cover: WindowCover, timezone: str | None, period: str | None = None) -> str:
    """One plain sentence of what the numbers stand on, e.g. 'FgT1x has no value at 2 of the 12 samples taken every
    5 minutes (Sep 28 23:05 and 23:45); the numbers here are over the other 10.' `period` names the window when the
    chart shows more than one."""
    who = listed_names(list(names))
    has = "has" if len(names) == 1 else "have"
    unit = _samples_words(cover.spacing_ms)
    asked = period or "the period asked"
    if len(cover.missing_at) == cover.missing and cover.missing <= TIMES_SAID:
        return (f"{who} {has} no value at {cover.missing} of the {cover.expected} {unit} "
                f"({_times(cover.missing_at, timezone)}); the numbers here are over the other {cover.valued}.")
    late = cover.first_at - cover.start > cover.spacing_ms and cover.end - cover.last_at <= 2 * cover.spacing_ms
    if cover.one_run and late:
        return (f"{who} {has} data only from {moment(cover.first_at, timezone)} ({cover.valued} of the "
                f"{cover.expected} {unit} of {asked}); the numbers here are over that part only.")
    if cover.one_run and _stopped(cover):
        return (f"{who} {has} data only until {moment(cover.last_at, timezone)} ({cover.valued} of the "
                f"{cover.expected} {unit} of {asked}); the numbers here are over that part only.")
    return (f"{who} {has} data for only {cover.valued} of the {cover.expected} {unit} of {asked} (between "
            f"{_times([cover.first_at, cover.last_at], timezone)}); the numbers here are over those only.")


def same_samples(first: Sequence[Sequence[Any]], second: Sequence[Sequence[Any]]) -> int | None:
    """How many samples two series share value for value at the same times; None unless every sample matches and
    they are neither too few nor flat."""
    one = [(int(point[0]), point[1]) for point in first if is_number(point[1])]
    other = [(int(point[0]), point[1]) for point in second if is_number(point[1])]
    if len(one) < SAME_SAMPLES or one != other or len({value for _at, value in one}) < SAME_VALUES:
        return None
    return len(one)


@dataclass
class _Read:
    """One object's series as a claim of the answer read it."""

    obj: ObjectRef
    result: Result
    points: list[list[Any]]
    cover: WindowCover | None
    measure: Any
    window: tuple[Any, ...]
    parts: list[Part]


def _series_read(env: ComposeEnv, obj_ref: Any, result_ref: Any
                 ) -> tuple[ObjectRef, Result, list[list[Any]], Any] | None:
    """One object's samples a claim stands on, with the minutes between them: a course, or the samples a value's
    other statistics were read from."""
    if not is_ref(obj_ref, "o") or not is_ref(result_ref, "r"):
        return None
    try:
        obj = env.store.get_object_ref(env.ctx, str(obj_ref))
        result = env.store.get_result(env.ctx, str(result_ref))
    except Refusal:
        return None
    summary = result.summary if isinstance(result.summary, dict) else {}
    # a stepped read already shows its empty steps; right now is one sample, never a window
    beside = result.tool == "read_metrics"
    if ((result.tool != "read_series" or result.shape != "series") and not beside) or summary.get("step") \
            or result.window is None or result.window.kind == "latest":
        return None
    read = checked_read(env, result.ref)
    if isinstance(read, Refusal):
        return None
    data = read[1] if isinstance(read[1], dict) else {}
    held = rows_of(data, "beside_series") if beside else rows_of(data, "series")
    series = next((row for row in held if row.get("item_id") == obj.item_id), None)
    if series is None:
        return None
    minutes = data.get("beside_minutes") if beside else (result.window.bucket_minutes
                                                         or summary.get("bucket_minutes"))
    return obj, result, points_of(series), minutes


def _reads_of(env: ComposeEnv, part: Part) -> list[tuple[ObjectRef, Result, list[list[Any]], Any]]:
    claim = part.claim
    refs = list(claim["source"]["result_refs"])
    if not refs:
        return []
    if claim["kind"] == "value":
        pairs = [(ref, refs[0]) for ref in claim["subject"]["object_refs"][:1]]
    else:
        sides = [side for side in claim.get("sides") or [] if isinstance(side, dict)]
        pairs = [(side.get("object_ref"), refs[index] if index < len(refs) else refs[0])
                 for index, side in enumerate(sides)]
    found = [_series_read(env, obj_ref, result_ref) for obj_ref, result_ref in pairs]
    return [one for one in found if one is not None]


def _groups(parts: list[Part]) -> list[list[Part]]:
    """Parts drawn as one block: charts of one read share their merge key; any other part stands alone."""
    groups: dict[Any, list[Part]] = {}
    for part in parts:
        claim = part.claim
        if (not claim["verification"]["passed"] or claim["kind"] not in ("value", "comparison")
                or claim.get("values_mode") not in OVER_WINDOW):
            continue
        key = part.merge if part.block == "timeseries" and part.merge else ("alone", id(part))
        groups.setdefault(key, []).append(part)
    return list(groups.values())


def _note(part: Part, text: str) -> None:
    badge = {"kind": "note", "text": text}
    if badge not in part.badges:
        part.badges.append(badge)


def _check(parts: Sequence[Part], line: str) -> None:
    for part in parts:
        checks = part.claim["verification"]["checks"]
        if line not in checks:
            checks.append(line)


def thin(cover: WindowCover | None) -> bool:
    return cover is not None and cover.valued < HEADLINE_SHARE * cover.expected


def _fact(env: ComposeEnv, one: _Read) -> dict[str, Any] | None:
    read = checked_read(env, one.result.ref)
    return fact_for(read[1], one.obj.item_id) if not isinstance(read, Refusal) else None


def _explains_stop(cover: WindowCover | None, fact: dict[str, Any]) -> bool:
    """Whether the course stops because no data comes now, with nothing NG holds coming after it."""
    if cover is None or fact.get("situation") not in NOT_COMING or not _stopped(cover):
        return False
    last, since = fact.get("last_good_at"), fact.get("since")
    return ((not is_number(last) or last <= cover.last_at + cover.spacing_ms)
            and (not is_number(since) or since <= cover.end))


def _why(env: ComposeEnv, fact: dict[str, Any] | None, names: Sequence[str], timezone: str | None, now: bool
         ) -> tuple[str, str] | None:
    """Why these objects have little data, and what NG record that stands on."""
    if not fact:
        return None
    held = {**fact, "name": listed_names(list(names))}
    said, source = outages_sentence(held, timezone), "NG's outages in the window"
    if said is None and now:
        # the chart already shows when its last sample came
        said, source = why_sentence({**held, "last_good_at": None}, timezone), "NG's data status now"
    if said is None:
        return None
    env.title_names.update(names_said([fact]))
    return said, source


def _headline(env: ComposeEnv, one: _Read, name: str, period: str | None) -> None:
    """Little data of one object is said in the answer's own sentence, with why NG has so little of it."""
    assert one.cover is not None
    zone = one.window[3] or env.timezone
    fact = _fact(env, one)
    why = _why(env, fact, [name], zone, bool(fact) and _explains_stop(one.cover, fact))
    said = " ".join(text for text in (cover_sentence([name], one.cover, zone, period), why and why[0]) if text)
    recipe = one.result.recipe
    other = other_reading(recipe.period_asked or recipe.args.get("period"))
    # data up to the calendar window's end means counting back from now would find more of it
    offered = other is not None and one.cover.end - one.cover.last_at <= 2 * one.cover.spacing_ms
    if offered:
        said += f" This is the calendar {other.unit}; ask for {other.words} to count back from now instead."
    for part in one.parts:
        part.claim["text"] = f"{end_sentence(part.claim['text'])} {said}"
        if part.short:
            part.short = f"{end_sentence(part.short)} {said}"
    _check(one.parts, f"R-COVERAGE: {one.cover.valued} of the {one.cover.expected} samples of {one.obj.name} in "
                      f"{one.result.ref} have a value; said in the answer's own sentence, after its checks"
                      + (f", with {why[1]}" if why else "")
                      + (f", with {other.words} offered beside the calendar {other.unit}" if offered else ""))


def _cause(fact: dict[str, Any], item_id: str) -> tuple[Any, ...]:
    """What makes two objects' little data one story: the same NG record, the same situation and the same outages."""
    outages = tuple((one.get("type"), one.get("started"), one.get("ended"), one.get("reason"))
                    for one in fact.get("outages") or [] if isinstance(one, dict))
    holder = fact.get("connection") or fact.get("recorded_for") or item_id
    return (holder, fact.get("situation"), fact.get("since"), fact.get("since_at_least"), fact.get("why"), outages)


def _causes_beside(env: ComposeEnv, first: Part, reads: list[_Read], names_of: dict[str, str]) -> None:
    """Why several objects of one chart have little data, said once for the objects that share it."""
    causes: dict[tuple[Any, ...], tuple[dict[str, Any], list[str], list[_Read]]] = {}
    for one in reads:
        fact = _fact(env, one)
        if not fact:
            continue
        zone = one.window[3] or env.timezone
        recorded = outages_sentence(fact, zone) is not None
        now = not recorded and _explains_stop(one.cover, fact)
        if not recorded and not now:
            continue
        held = causes.setdefault((_cause(fact, one.obj.item_id), zone, now), (fact, [], []))
        if names_of[one.obj.ref] not in held[1]:
            held[1].append(names_of[one.obj.ref])
        held[2].append(one)
    said = []
    for (_key, zone, now), (fact, names, members) in causes.items():
        why = _why(env, fact, names, zone, now)
        if why is not None:
            said.append((why, names, members))
    for why, names, members in said[:COVERS_SAID]:
        _note(first, why[0])
        env.title_names.update(names)
        _check([part for one in members for part in one.parts],
               f"R-COVERAGE: why {listed_names(names)} have little data is said beside the answer, from {why[1]}")
    rest = list(dict.fromkeys(name for _why_said, names, _members in said[COVERS_SAID:] for name in names))
    if rest:
        _note(first, f"NG also holds a reason why {listed_names(rest)} {'has' if len(rest) == 1 else 'have'} "
                     "little data.")
        env.title_names.update(rest)
        _check([part for _why_said, _names, members in said[COVERS_SAID:] for one in members for part in one.parts],
               f"R-COVERAGE: why {listed_names(rest)} have little data is counted, not said: more than "
               f"{COVERS_SAID} reasons stand beside one chart")


def _group_notes(env: ComposeEnv, group: list[Part]) -> None:
    reads: dict[tuple[str, str], _Read] = {}
    for part in group:
        for obj, result, points, bucket in _reads_of(env, part):
            held = reads.get((obj.item_id, result.ref))
            if held is not None:
                held.parts.append(part)
                continue
            window = result.window.to_json()
            reads[(obj.item_id, result.ref)] = _Read(
                obj=obj, result=result, points=points,
                cover=window_cover(points, window, bucket, env.clock(), spans=stretches_of(result.window)),
                measure=part.claim.get("measure_ref"),
                window=(window.get("label"), window.get("from"), window.get("to"), window.get("timezone")),
                parts=[part])
    if not reads:
        return
    held = list(reads.values())
    names_of = shown_names([one.obj for one in held], env.names)
    first = group[0]
    # a chart of several windows says which one a sentence is about
    several = len({one.window for one in held}) > 1
    short: dict[tuple[Any, ...], list[_Read]] = {}
    alone = len({one.obj.item_id for one in held}) == 1
    for one in held:
        if alone and thin(one.cover):
            label = one.window[0]
            if all(sentence_shown(part) for part in one.parts):
                _headline(env, one, names_of[one.obj.ref], str(label) if several and label else None)
                env.title_names.add(names_of[one.obj.ref])
                continue
            # a card or a comparison shows no sentence of its own: why stands beside it, with the cover
            fact = _fact(env, one)
            why = _why(env, fact, [names_of[one.obj.ref]], one.window[3] or env.timezone,
                       bool(fact) and _explains_stop(one.cover, fact))
            if why:
                _note(first, why[0])
        if falls_short(one.cover):
            short.setdefault((one.window, one.cover.key), []).append(one)
            _check(one.parts, f"R-COVERAGE: {one.cover.valued} of the {one.cover.expected} samples of "
                              f"{one.obj.name} in {one.result.ref} have a value; said beside the answer")
    if len(short) > COVERS_SAID:
        objects = list(dict.fromkeys(names_of[one.obj.ref] for members in short.values() for one in members))
        total = len({one.obj.item_id for one in held})
        _note(first, f"{len(objects)} of the {total} objects have data for only part of the period asked: "
                     f"{listed_names(objects)}; the numbers here are over those samples only.")
        env.title_names.update(objects)
    else:
        for members in short.values():
            who = list(dict.fromkeys(names_of[one.obj.ref] for one in members))
            label, _start, _end, zone = members[0].window
            _note(first, cover_sentence(who, members[0].cover, zone or env.timezone,
                                        str(label) if several and label else None))
            env.title_names.update(who)
    if not alone:
        _causes_beside(env, first, [one for one in held if thin(one.cover)], names_of)
    for index, one in enumerate(held):
        for other in held[index + 1:]:
            if one.obj.item_id == other.obj.item_id or one.measure != other.measure or one.window != other.window:
                continue
            count = same_samples(one.points, other.points)
            if count is None:
                continue
            pair = [names_of[one.obj.ref], names_of[other.obj.ref]]
            _note(first, f"{listed_names(pair)} have exactly the same value at every one of their {count} samples.")
            env.title_names.update(pair)
            _check(one.parts + other.parts, f"R-SAME-SAMPLES: {one.obj.name} and {other.obj.name} have the same "
                                            f"{count} samples ({one.result.ref}, {other.result.ref}); said beside the "
                                            "answer")


def gaps_beside(env: ComposeEnv, composed: Composed) -> None:
    """R-COVERAGE / R-SAME-SAMPLES: said beside the chart or card whose numbers stand on the samples; the claims stay
    as they are (passed), with a check line saying what was said."""
    for group in _groups(composed.parts):
        _group_notes(env, group)


__all__ = ["NOT_COMING", "WindowCover", "cover_sentence", "falls_short", "gaps_beside", "same_samples", "thin",
           "window_cover"]
