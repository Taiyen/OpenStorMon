"""Events in one metric's samples at NG's resolution; a missing sample is never filled in, so nothing spans one."""

from __future__ import annotations

import bisect
import math
import operator
from dataclasses import dataclass
from functools import reduce
from typing import Any, Callable

KINDS = ("threshold_cross", "jump", "zero", "gap", "flatline", "count_above", "longest_above")
THRESHOLD_KINDS = ("threshold_cross", "count_above", "longest_above")
OPS: dict[str, Callable[[float, float], bool]] = {"gt": operator.gt, "ge": operator.ge, "lt": operator.lt,
                                                  "le": operator.le}
JUMP_SIZES = ("absolute", "percent")
#: Neighbouring samples further apart than this many steps of the resolution have a gap between them.
GAP_STEPS = 1.5
#: Without a minimum asked, a flat stretch holds at least this many samples.
FLAT_SAMPLES = 3
#: Below this many samples, or when no gap is shared by most of them, a series' gaps do not tell its spacing.
FEW_SAMPLES = 4
#: Above this many NG steps a gap one step off a spacing is bucket jitter; else the longer is at least twice the other.
JITTER_STEPS = 3
#: Read through moved stamps, a spacing random stamps would fit more often than this is said as resting on few samples.
CHANCE = 0.001


class SpecError(ValueError):
    """A detect request this module cannot run, said so the caller can refuse it."""


@dataclass(frozen=True)
class Spec:
    kind: str
    op: str | None = None
    value: float | None = None
    jump: str = "absolute"
    min_minutes: int | None = None


def spec_of(raw: Any) -> Spec:
    """The detect argument as a Spec; SpecError names what is missing or wrong."""
    if not isinstance(raw, dict) or raw.get("kind") not in KINDS:
        raise SpecError(f"detect.kind is one of {', '.join(KINDS)}")
    kind = raw["kind"]
    op, value = raw.get("op"), raw.get("value")
    if value is not None and (isinstance(value, bool) or not isinstance(value, (int, float))
                              or not math.isfinite(value)):
        raise SpecError("detect.value is a number")
    if kind in THRESHOLD_KINDS:
        if op not in OPS or value is None:
            raise SpecError(f"detect {kind} needs op ({', '.join(OPS)}) and value: the threshold")
    if kind == "jump":
        if value is None or value <= 0:
            raise SpecError("detect jump needs value: the smallest change between two neighbouring samples, above 0")
        if raw.get("jump", "absolute") not in JUMP_SIZES:
            raise SpecError("detect.jump is absolute or percent")
    minimum = raw.get("min_duration_minutes")
    if minimum is not None and (isinstance(minimum, bool) or not isinstance(minimum, int) or minimum < 1):
        raise SpecError("detect.min_duration_minutes is a whole number of minutes, at least 1")
    return Spec(kind=kind, op=op if kind in THRESHOLD_KINDS else None,
                value=float(value) if value is not None and kind in THRESHOLD_KINDS + ("jump",) else None,
                jump=raw.get("jump") or "absolute", min_minutes=minimum)


@dataclass(frozen=True)
class Spacing:
    """How far apart one series' samples are, and what told it: most_gaps, common_grid, few_samples or read_step."""

    step_ms: int
    by: str


def _valued(value: Any) -> bool:
    return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)


def _between(stamps: list[int]) -> list[int]:
    return [later - earlier for earlier, later in zip(stamps, stamps[1:]) if later > earlier]


def _arc(offsets: set[int], spacing: int) -> int:
    """The shortest stretch of one spacing, read round in a circle, that holds every offset."""
    ordered = sorted(offsets)
    return spacing - max(later - earlier for earlier, later in zip(ordered, ordered[1:] + [ordered[0] + spacing]))


def _lattice(valued: list[int], gaps: list[int], grid: int) -> int | None:
    """The coarsest spacing whose points hold every sample within two neighbouring NG points, at least half filled."""
    for spacing in range((min(gaps) + grid) // grid * grid, JITTER_STEPS * grid, -grid):
        offsets = {(at - valued[0]) % spacing for at in valued}
        if _arc(offsets, spacing) <= grid and 2 * len(valued) > round((valued[-1] - valued[0]) / spacing):
            return spacing
    return None


def spacing_of(points: list[list[Any]], read_step_ms: int) -> Spacing:
    """The gap most samples share; else the coarsest grid all samples sit on, give or take NG's bucket jitter."""
    valued = sorted(int(at) for at, value in points if _valued(value))
    gaps = _between(valued)
    if not gaps:
        return Spacing(int(read_step_ms), "read_step")
    grid = min(_between(sorted({int(at) for at, _value in points})))
    exact = reduce(math.gcd, gaps)
    # gaps all whole multiples of a spacing above NG's step, or samples on neighbouring points, show no moved stamp
    lattice = None if exact > grid or grid in gaps else _lattice(valued, gaps, grid)
    if lattice is not None:
        # random stamps put each sample after the first two on the lattice's two NG points with odds 2 grid / lattice
        if len(valued) < FEW_SAMPLES or (2 * grid / lattice) ** (len(valued) - 2) > CHANCE:
            return Spacing(lattice, "few_samples")
        most = 2 * sum(gap <= lattice + grid for gap in gaps) > len(gaps)
        return Spacing(lattice, "most_gaps" if most else "common_grid")
    middle = sorted(gaps)[len(gaps) // 2]
    # a restart can leave one gap finer than the rest; two or more mean the samples do come that close
    if len(valued) >= FEW_SAMPLES and 2 * gaps.count(middle) > len(gaps) and sum(gap < middle for gap in gaps) < 2:
        return Spacing(middle, "most_gaps")
    # NG's empty points show its grid, so a missing sample on it is never taken for the series' own spacing
    return Spacing(max(grid, exact), "few_samples" if len(valued) < FEW_SAMPLES else "common_grid")


def _nearest(stamps: list[int], moment: int) -> int:
    index = bisect.bisect_left(stamps, moment)
    return min(stamps[max(0, index - 1):index + 1], key=lambda at: (abs(at - moment), at))


def missing_on_grid(points: list[list[Any]], step_ms: int) -> list[int]:
    """NG's empty points at each whole step between, before and after the samples: those missing at that spacing."""
    valued = sorted(int(at) for at, value in points if _valued(value))
    if not valued or step_ms <= 0:
        return []
    stamps = sorted({int(at) for at, _value in points})
    empty = {int(at) for at, value in points if not _valued(value)}
    due = [valued[0] - index * step_ms for index in range(1, (valued[0] - stamps[0]) // step_ms + 1)]
    # a gap of about k steps misses k - 1 samples, spread evenly so a jittered stamp does not move them off NG's points
    for earlier, later in zip(valued, valued[1:]):
        count = round((later - earlier) / step_ms)
        due += [earlier + (later - earlier) * index // count for index in range(1, count)]
    due += [valued[-1] + index * step_ms for index in range(1, (stamps[-1] - valued[-1]) // step_ms + 1)]
    held = {moment: _nearest(stamps, moment) for moment in due}
    return sorted({at for moment, at in held.items() if at in empty and 2 * abs(at - moment) < step_ms})


def bridged(points: list[list[Any]], step_ms: int) -> list[int]:
    """NG's empty points between two samples that one stretch joins at this spacing, where a sample may be missing."""
    empty = sorted(int(at) for at, value in points if not _valued(value))
    return [at for piece in _pieces(points, max(int(step_ms), 60_000))
            for at in empty[bisect.bisect_right(empty, piece[0][0]):bisect.bisect_left(empty, piece[-1][0])]]


def _same(first: float, second: float, precision: int | None) -> bool:
    if isinstance(precision, int) and not isinstance(precision, bool) and precision >= 0:
        return round(first, precision) == round(second, precision)
    return math.isclose(first, second, rel_tol=1e-9, abs_tol=1e-12)


def _pieces(points: list[list[Any]], step_ms: int) -> list[list[tuple[int, float]]]:
    """The valued samples in time order, cut wherever a sample is missing."""
    valued = sorted((int(at), float(value)) for at, value in points if _valued(value))
    pieces: list[list[tuple[int, float]]] = []
    for sample in valued:
        if pieces and sample[0] - pieces[-1][-1][0] <= GAP_STEPS * step_ms:
            pieces[-1].append(sample)
        else:
            pieces.append([sample])
    return pieces


def _stretch(piece: list[tuple[int, float]], first: int, last: int, step_ms: int, bounds: tuple[int, int], *,
             opens: bool, closes: bool, peak: Callable[..., tuple[int, float]] | None = None) -> dict[str, Any]:
    """One stretch of samples first..last of a piece, its time inside the window; neighbours only from the piece."""
    start, end = piece[first][0], piece[last][0]
    held = min(end + step_ms, bounds[1]) - max(start, bounds[0])
    event: dict[str, Any] = {"start": start, "end": end, "minutes": max(0, held) // 60_000,
                             "before": piece[first - 1][1] if first > 0 else None,
                             "after": piece[last + 1][1] if last + 1 < len(piece) else None,
                             "from_start": opens and first == 0, "to_end": closes and last == len(piece) - 1}
    if peak is not None:
        at, value = peak(piece[first:last + 1], key=lambda sample: (sample[1], -sample[0]))
        event.update({"peak": value, "peak_at": at})
    return event


def _runs(pieces: list[list[tuple[int, float]]], holds: Callable[[int, list[tuple[int, float]]], bool],
          step_ms: int, bounds: tuple[int, int],
          peak: Callable[..., tuple[int, float]] | None = None) -> list[dict[str, Any]]:
    """Stretches of neighbouring samples for which `holds(index, piece)` is true, each inside one piece."""
    events: list[dict[str, Any]] = []
    for number, piece in enumerate(pieces):
        first: int | None = None
        for index in range(len(piece) + 1):
            if index < len(piece) and holds(index, piece):
                first = index if first is None else first
                continue
            if first is not None:
                events.append(_stretch(piece, first, index - 1, step_ms, bounds, opens=number == 0,
                                       closes=number == len(pieces) - 1, peak=peak))
                first = None
    return events


def _lowest(samples: list[tuple[int, float]], key: Callable[..., Any]) -> tuple[int, float]:
    return min(samples, key=lambda sample: (sample[1], sample[0]))


def _gaps(pieces: list[list[tuple[int, float]]], step_ms: int, start_ms: int, end_ms: int) -> list[dict[str, Any]]:
    """Stretches without a sample before, between and after the pieces; the newest step may still be filling."""
    if not pieces:
        return [{"start": start_ms, "end": end_ms, "minutes": (end_ms - start_ms) // 60_000, "before": None,
                 "after": None, "from_start": True, "to_end": True}]
    events: list[dict[str, Any]] = []
    first = pieces[0][0]
    if first[0] - start_ms > GAP_STEPS * step_ms:
        events.append({"start": start_ms, "end": first[0], "minutes": (first[0] - start_ms) // 60_000,
                       "before": None, "after": first[1], "from_start": True, "to_end": False})
    for earlier, later in zip(pieces, pieces[1:]):
        (last_at, last_value), (next_at, next_value) = earlier[-1], later[0]
        events.append({"start": last_at + step_ms, "end": next_at, "minutes": (next_at - last_at - step_ms) // 60_000,
                       "before": last_value, "after": next_value, "from_start": False, "to_end": False})
    last_at, last_value = pieces[-1][-1]
    if end_ms - last_at > (GAP_STEPS + 1) * step_ms:
        events.append({"start": last_at + step_ms, "end": end_ms, "minutes": (end_ms - last_at - step_ms) // 60_000,
                       "before": last_value, "after": None, "from_start": False, "to_end": True})
    return events


def _jumps(pieces: list[list[tuple[int, float]]], spec: Spec) -> tuple[list[dict[str, Any]], int]:
    """Changes between neighbouring samples of at least the size asked; a percent of a zero sample is not known."""
    events: list[dict[str, Any]] = []
    from_zero = 0
    size = float(spec.value or 0)
    for piece in pieces:
        for (then, before), (now, after) in zip(piece, piece[1:]):
            change = after - before
            percent = change / abs(before) * 100 if before else None
            if spec.jump == "percent":
                if percent is None:
                    from_zero += 1 if change else 0
                    continue
                if abs(percent) < size:
                    continue
            elif abs(change) < size:
                continue
            events.append({"start": then, "end": now, "minutes": (now - then) // 60_000, "before": before,
                           "after": after, "change": change, "percent": percent,
                           "direction": "up" if change > 0 else "down", "from_start": False, "to_end": False})
    return events, from_zero


def duration_words(minutes: int) -> str:
    """A length in days, hours and minutes: '2 days 5 hours', '1 hour 30 minutes', '10 minutes'."""
    days, rest = divmod(max(0, int(minutes)), 1440)
    hours, minutes = divmod(rest, 60)
    parts = [f"{count} {word}{'s' if count != 1 else ''}"
             for count, word in ((days, "day"), (hours, "hour"), (minutes, "minute")) if count]
    return " ".join(parts) or "0 minutes"


def detect(points: list[list[Any]], spec: Spec, *, step_ms: int, start_ms: int, end_ms: int,
           precision: int | None = None) -> dict[str, Any]:
    """The events of one series, its stretches found, minutes past a threshold and percent jumps from 0."""
    step_ms = max(int(step_ms), 60_000)
    pieces = _pieces(points, step_ms)
    bounds = (start_ms, end_ms)
    from_zero = 0
    if spec.kind in THRESHOLD_KINDS:
        test, limit = OPS[str(spec.op)], float(spec.value or 0)
        peak = max if spec.op in ("gt", "ge") else _lowest
        events = _runs(pieces, lambda index, piece: test(piece[index][1], limit), step_ms, bounds, peak)
    elif spec.kind == "zero":
        events = _runs(pieces, lambda index, piece: piece[index][1] == 0, step_ms, bounds)
    elif spec.kind == "flatline":
        events = _flat_runs(pieces, step_ms, bounds, precision)
    elif spec.kind == "gap":
        events = _gaps(pieces, step_ms, start_ms, end_ms)
    else:
        events, from_zero = _jumps(pieces, spec)
    if spec.kind == "flatline" and spec.min_minutes is None:
        # counted in samples, as said, so a stretch the window's end cuts short still counts
        events = [one for one in events if one["samples"] >= FLAT_SAMPLES]
    elif spec.kind != "jump":
        events = [one for one in events if one["minutes"] >= (spec.min_minutes or 0)]
    stretches = len(events)
    minutes_past = sum(one["minutes"] for one in events) if spec.kind in THRESHOLD_KINDS else None
    if spec.kind == "longest_above" and events:
        events = [max(events, key=lambda one: (one["minutes"], -one["start"]))]
    return {"events": events, "stretches": stretches, "minutes_past": minutes_past, "from_zero": from_zero,
            "samples": sum(len(piece) for piece in pieces)}


def _flat_runs(pieces: list[list[tuple[int, float]]], step_ms: int, bounds: tuple[int, int],
               precision: int | None) -> list[dict[str, Any]]:
    """Stretches of neighbouring samples that all hold the same value as the first of them."""
    events: list[dict[str, Any]] = []
    for number, piece in enumerate(pieces):
        first = 0
        for index in range(1, len(piece) + 1):
            if index < len(piece) and _same(piece[index][1], piece[first][1], precision):
                continue
            if index - first >= 2:
                event = _stretch(piece, first, index - 1, step_ms, bounds, opens=number == 0,
                                 closes=number == len(pieces) - 1)
                event.update({"value": piece[first][1], "samples": index - first})
                events.append(event)
            first = index
    return events


__all__ = ["CHANCE", "FEW_SAMPLES", "FLAT_SAMPLES", "GAP_STEPS", "JITTER_STEPS", "JUMP_SIZES", "KINDS", "OPS",
           "Spacing", "Spec", "SpecError", "THRESHOLD_KINDS", "bridged", "detect", "duration_words", "missing_on_grid",
           "spacing_of", "spec_of"]
