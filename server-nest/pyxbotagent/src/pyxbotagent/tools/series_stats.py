"""What code computes over the samples of one object's series for a table (read_table series): the profile by hour of
the day, the latest value against the same hour of the days before it, and the trend by least squares. Each says
why when it has too few samples to tell; it never makes a number of too little, and an empty sample is never 0."""

from __future__ import annotations

import math
from collections import Counter
from datetime import date, datetime
from typing import Any
from zoneinfo import ZoneInfo

#: The days with a sample a profile by hour, or a same-hour baseline, needs at the least.
MIN_DAYS = 3
#: The samples a trend needs at the least, and the span they must cover.
MIN_TREND_POINTS = 5
MIN_TREND_DAYS = 1.0
#: The hours with a sample a day needs before its peak hour counts (a part of a day has no peak hour of its own).
DAY_HOURS = 20
#: A line that changes less than this share of its mean over its span is flat.
FLAT_SHARE = 0.01
#: A line that explains less of the samples than this (r squared) shows no clear trend: no direction, no date.
FIT_FLOOR = 0.3
DAY_MS = 86_400_000
PER_DAYS = {"day": 1.0, "week": 7.0, "month": 30.4375}


def _zone(name: str | None) -> ZoneInfo:
    try:
        return ZoneInfo(name or "UTC")
    except Exception:  # noqa: BLE001 - a zone NG or the caller spells unknown reads as UTC
        return ZoneInfo("UTC")


def valued(points: list[list[Any]]) -> list[tuple[int, float]]:
    """The samples that hold a number, in time order."""
    out = []
    for point in points or []:
        if len(point) < 2 or point[1] is None or isinstance(point[1], bool):
            continue
        try:
            value = float(point[1])
        except (TypeError, ValueError):
            continue
        if math.isfinite(value):
            out.append((int(point[0]), value))
    out.sort(key=lambda one: one[0])
    return out


def hour_words(hour: int) -> str:
    return f"{hour:02d}:00-{(hour + 1) % 24:02d}:00"


def _local(at: int, zone: ZoneInfo) -> datetime:
    return datetime.fromtimestamp(at / 1000, tz=zone)


def hour_profile(points: list[list[Any]], timezone: str | None, *, min_days: int = MIN_DAYS) -> dict[str, Any]:
    """The average of each hour of the day over the days read, its busiest and quietest hour, and how many days
    peaked at the same hour (within one hour of the commonest peak hour). `min_days` is 1 for a day the person named
    ('busiest hour today')."""
    zone = _zone(timezone)
    samples = valued(points)
    by_hour: dict[int, list[float]] = {}
    by_day: dict[date, list[tuple[int, float]]] = {}
    for at, value in samples:
        local = _local(at, zone)
        by_hour.setdefault(local.hour, []).append(value)
        by_day.setdefault(local.date(), []).append((local.hour, value))
    if len(by_day) < min_days or not by_day:
        return {"why": f"samples on {len(by_day)} day{'' if len(by_day) == 1 else 's'}; a profile by hour needs at "
                       f"least {min_days}"}
    averages = {hour: sum(values) / len(values) for hour, values in by_hour.items()}
    busiest = max(averages, key=lambda hour: (averages[hour], -hour))
    quietest = min(averages, key=lambda hour: (averages[hour], hour))
    peaks = [max(day, key=lambda one: (one[1], -one[0]))[0] for day in by_day.values()
             if len({hour for hour, _value in day}) >= DAY_HOURS] if len(by_day) > 1 else []
    common = Counter(peaks).most_common(1)[0][0] if peaks else None
    near = sum(1 for hour in peaks if common is not None and min((hour - common) % 24, (common - hour) % 24) <= 1)
    return {"days": len(by_day), "hours": len(averages), "busiest_hour": busiest, "busiest": averages[busiest],
            "quietest_hour": quietest, "quietest": averages[quietest], "peak_hour": common, "peak_days": near,
            "peak_of": len(peaks)}


def same_hour(points: list[list[Any]], timezone: str | None) -> dict[str, Any]:
    """The newest sample against the same hour of the days before it: their average, lowest and highest (one value
    per day, the average of that day's samples in the hour), and whether the newest lies inside that range."""
    zone = _zone(timezone)
    samples = valued(points)
    if not samples:
        return {"why": "no sample in the period"}
    now_at, now = samples[-1]
    local = _local(now_at, zone)
    days: dict[date, list[float]] = {}
    for at, value in samples[:-1]:
        then = _local(at, zone)
        if then.hour == local.hour and then.date() < local.date():
            days.setdefault(then.date(), []).append(value)
    if len(days) < MIN_DAYS:
        return {"why": f"{len(days)} earlier day{'' if len(days) == 1 else 's'} with a sample at "
                       f"{hour_words(local.hour)}; the usual level needs at least {MIN_DAYS}", "now": now,
                "now_at": now_at}
    each = [sum(values) / len(values) for values in days.values()]
    usual, low, high = sum(each) / len(each), min(each), max(each)
    verdict = "above the usual range" if now > high else "below the usual range" if now < low else (
        "within the usual range")
    return {"now": now, "now_at": now_at, "hour": local.hour, "days": len(each), "usual": usual, "low": low,
            "high": high, "deviation": now - usual,
            "deviation_percent": (now - usual) / abs(usual) * 100 if usual else None, "verdict": verdict}


def trend(points: list[list[Any]], *, per: str = "day", threshold: float | None = None,
          crossing: str | None = None) -> dict[str, Any]:
    """The least-squares line through the samples: its change per day (and per week or month), whether it rises,
    falls or stays flat, and, with a threshold, the days from the newest sample until the line crosses it the way
    asked: up (reaches or exceeds it: fills up) or down (drops to it: runs out)."""
    samples = valued(points)
    if len(samples) < MIN_TREND_POINTS:
        return {"why": f"{len(samples)} sample{'' if len(samples) == 1 else 's'}; a trend needs at least "
                       f"{MIN_TREND_POINTS}"}
    first, last = samples[0][0], samples[-1][0]
    span = (last - first) / DAY_MS
    if span < MIN_TREND_DAYS:
        return {"why": "the samples span less than a day"}
    xs = [(at - first) / DAY_MS for at, _value in samples]
    ys = [value for _at, value in samples]
    count = len(samples)
    mean_x, mean_y = sum(xs) / count, sum(ys) / count
    sxx = sum((x - mean_x) ** 2 for x in xs)
    slope = sum((x - mean_x) * (y - mean_y) for x, y in zip(xs, ys)) / sxx
    start = mean_y - slope * mean_x
    total = sum((y - mean_y) ** 2 for y in ys)
    left = sum((y - (start + slope * x)) ** 2 for x, y in zip(xs, ys))
    fit = 1 - left / total if total > 0 else None
    flat = abs(slope * span) < FLAT_SHARE * abs(mean_y) if mean_y else slope == 0
    direction = ("flat" if flat else "no clear trend" if fit is not None and fit < FIT_FLOOR
                 else "rising" if slope > 0 else "falling")
    latest = ys[-1]
    out: dict[str, Any] = {"per_day": slope, "per": per, "per_period": slope * PER_DAYS.get(per, 1.0),
                           "direction": direction, "fit": fit, "span_days": span, "points": count, "latest": latest,
                           "latest_at": last, "days_to": None}
    if threshold is not None:
        out.update(threshold=threshold, way=crossing or "up")
        if crossing is None and direction == "falling" and latest > threshold:
            # falling toward a level below it: a drop to it was maybe meant, but not said; no date is guessed
            out["reaches"] = "falling toward it from above (say crossing down to follow a drop to it)"
            return out
        # crossed only the way asked: a level reached from below while the line rises, or dropped to from above
        # while it falls; a line going the other way, flat or with no clear trend gives no date
        if crossing == "down":
            if latest <= threshold:
                out.update(days_to=0.0, reaches="already at or below it")
            elif direction == "falling":
                days = (latest - threshold) / -slope
                out.update(days_to=days, reaches_at=int(last + days * DAY_MS), crossing="drops to it")
            else:
                out["reaches"] = f"not falling toward it ({direction})"
        elif latest >= threshold:
            out.update(days_to=0.0, reaches="already at or above it")
        elif direction == "rising":
            days = (threshold - latest) / slope
            out.update(days_to=days, reaches_at=int(last + days * DAY_MS), crossing="reaches it")
        else:
            out["reaches"] = f"not rising toward it ({direction})"
    return out


__all__ = ["MIN_DAYS", "MIN_TREND_POINTS", "PER_DAYS", "hour_profile", "hour_words", "same_hour", "trend", "valued"]
