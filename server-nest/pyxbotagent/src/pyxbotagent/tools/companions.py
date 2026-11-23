"""What NG shows beside a measured number, read in the same tool call and never by the model: the window's other
statistics from its samples, the other lines of the chart NG's page draws the measure on, the capacity row of a size,
and the rows that tie with the last place of a ranking. Everything is taken from NG at run time; a failed read
leaves the number as it was."""

from __future__ import annotations

import math
from typing import Any, Callable, Iterable

from ..compose.measures import mean_of
from ..compose.pairs import key_side
from ..core.errors import NgError
from ..core.units import quantity_of

#: Named objects whose samples one read takes beside a statistic of the window.
MAX_BESIDE_OBJECTS = 50
#: Statistics of a window whose companions are read (NG's aggregate door has no minimum).
WINDOW_STATISTICS = ("avg", "max")
#: Points this many minutes apart or more hold averages: their highest is no moment.
AVERAGED_MINUTES = 60
#: A chart of NG's page drawing more lines than this is a breakdown, not a companion.
MAX_CHART_LINES = 4
MAX_SHOWN_WITH = 3
#: Named objects whose capacity row a size read also takes.
MAX_CAPACITY_OBJECTS = 10
#: Named objects whose card also reads their health and capacity rows.
MAX_CARD_OBJECTS = 3
#: Rows asked past a ranking's cut, to see a tie at its last place.
TIE_LOOK = 5
MAX_RANKED = 1_000

BESIDE_SAID = ("rows carry beside: what NG shows next to the value (the window's other statistics from its samples, "
               "other lines of NG's chart, the capacity row); the answer says it, never read it again")


def _number(value: Any) -> float | int | None:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    return value if math.isfinite(value) else None


def _text(value: Any) -> str:
    return " ".join(value.split()) if isinstance(value, str) else ""


def same_at(first: Any, second: Any, precision: int | None) -> bool:
    """Two numbers alike at the precision NG shows the measure with (nearly equal where it declares none)."""
    one, other = _number(first), _number(second)
    if one is None or other is None:
        return False
    if isinstance(precision, int) and not isinstance(precision, bool) and precision >= 0:
        return round(one, precision) == round(other, precision)
    return math.isclose(one, other, rel_tol=1e-6, abs_tol=1e-9)


def window_beside(points: list[list[Any]], *, values: str, headline: Any, minutes: int, expected: int,
                  precision: int | None) -> dict[str, Any] | None:
    """The other statistics of one object's window from its samples: average, highest sample with its time, lowest,
    and how many samples hold a value. For NG's maximum the time is kept only when a sample is that maximum."""
    valued = [point for point in points if _number(point[1]) is not None]
    if not valued:
        return None
    top = max(valued, key=lambda point: (point[1], -point[0]))
    low = min(point[1] for point in valued)
    # NG may answer coarser samples than asked: their own spacing says whether they are averages
    gaps = sorted(later[0] - earlier[0] for earlier, later in zip(valued, valued[1:]) if later[0] > earlier[0])
    minutes = max(minutes, gaps[len(gaps) // 2] // 60_000 if gaps else 0)
    averaged = minutes >= AVERAGED_MINUTES
    beside: dict[str, Any] = {"average": mean_of(point[1] for point in valued), "peak": top[1],
                              "peak_at": int(top[0]), "low": low, "sample_minutes": minutes,
                              "samples": {"valued": len(valued), "expected": max(expected, len(points))}}
    if values == "max" and (averaged or not same_at(top[1], headline, precision)):
        beside["peak_at"] = None
        beside["time_dropped"] = ("its samples hold averages, so they do not say when NG's maximum was reached"
                                  if averaged else "no sample equals NG's maximum, so its time is not known")
    return beside


def listed_metrics(rows: Iterable[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    """NG's metric rows of a kind by key."""
    return {_text(row.get("metric")): row for row in rows if isinstance(row, dict) and _text(row.get("metric"))}


def _same_unit(listed: dict[str, dict[str, Any]], key: str, unit: Any) -> bool:
    row = listed.get(key)
    return row is not None and bool(unit) and _text(row.get("unit")) == _text(unit)


def _other_side(key: str, measure_key: str) -> bool:
    """True for the other side of the in/out (read/write) pair the measure is one side of: drawn with it anyway."""
    mine, theirs = key_side(measure_key), key_side(key)
    return mine is not None and theirs is not None and mine[0] == theirs[0]


def _drawn_with(charts: Iterable[dict[str, Any]], measure_key: str, kind: str) -> list[tuple[str, list[str]]]:
    """The charts of NG's page of the object's own kind that draw the measure with one to three other lines there:
    (title, keys drawn)."""
    out = []
    for chart in charts:
        if not isinstance(chart, dict) or chart.get("children") is True or not _text(chart.get("title")):
            continue
        drawn: list[str] = []
        for one in chart.get("metrics") or []:
            key = _text(one.get("metric")) if isinstance(one, dict) else ""
            if key and (_text(one.get("subsystem")) or kind) == kind and key not in drawn:
                drawn.append(key)
        if measure_key in drawn and 2 <= len(drawn) <= MAX_CHART_LINES:
            out.append((_text(chart["title"]), drawn))
    return out


def shown_with(charts: Iterable[dict[str, Any]], metrics: Iterable[dict[str, Any]], measure_key: str,
               kind: str) -> dict[str, Any] | None:
    """The first chart of NG's page of the object's own kind that draws the measure with one to three other lines
    of the same unit: its title and those lines ({key, label, unit, shortcut}). None without such a chart."""
    return _companions(_drawn_with(charts, measure_key, kind), metrics, measure_key)


def _companions(drawn: list[tuple[str, list[str]]], metrics: Iterable[dict[str, Any]],
                measure_key: str) -> dict[str, Any] | None:
    listed = listed_metrics(metrics)
    unit = (listed.get(measure_key) or {}).get("unit")
    for title, keys in drawn:
        kept = [key for key in keys if key != measure_key and _same_unit(listed, key, unit)
                and not _other_side(key, measure_key)][:MAX_SHOWN_WITH]
        if kept:
            return {"chart": title, "lines": [{"key": key, "label": _text(listed[key].get("label")) or key,
                                               "unit": listed[key].get("unit"),
                                               "shortcut": listed[key].get("shortcut")} for key in kept]}
    return None


def page_companions(meta: Any, platform: str, kind: str, measure_key: str) -> dict[str, Any] | None:
    """shown_with over NG's own page definitions, its metrics read only when a chart draws the measure with others;
    an NG that cannot say them gives none."""
    try:
        drawn = _drawn_with(meta.view.charts(platform, kind), measure_key, kind)
        return _companions(drawn, meta.view.metrics(platform, kind), measure_key) if drawn else None
    except NgError:
        return None


def is_size(unit: Any) -> bool:
    """True for a data amount (bytes, GiB): the measures NG's capacity row keeps together."""
    return quantity_of(unit) == "data amount"


def capacity_beside(values: Any, measure_key: str, metrics: Iterable[dict[str, Any]]) -> list[dict[str, Any]]:
    """The other measures of an object's capacity row that NG lists for its kind with the measure's unit; nothing
    when the row does not hold the measure itself. Its forecast fields are no metrics of NG's, so they never pass."""
    if not isinstance(values, dict) or measure_key not in values:
        return []
    listed = listed_metrics(metrics)
    unit = (listed.get(measure_key) or {}).get("unit")
    out = []
    for key, value in values.items():
        if key == measure_key or _number(value) is None or not _same_unit(listed, key, unit):
            continue
        out.append({"key": key, "label": _text(listed[key].get("label")) or key, "value": value,
                    "unit": listed[key].get("unit"), "shortcut": listed[key].get("shortcut")})
    return out


def capacity_said(values: Any, metrics: Iterable[dict[str, Any]]) -> list[dict[str, Any]]:
    """Every value of a capacity row that NG lists as a metric of the kind, in the row's order, with NG's label."""
    listed = listed_metrics(metrics)
    if not isinstance(values, dict):
        return []
    return [{"key": key, "label": _text(listed[key].get("label")) or key, "value": value,
             "unit": listed[key].get("unit"), "shortcut": listed[key].get("shortcut")}
            for key, value in values.items() if key in listed and _number(value) is not None]


def ties_beyond(kept: list[dict[str, Any]], beyond: list[dict[str, Any]], looked: int,
                value_of: Callable[[dict[str, Any]], Any] | None = None) -> dict[str, Any] | None:
    """Rows past a ranking's cut whose value is exactly that of its last place; 'at_least' when every row looked at
    past the cut ties (there may be more). `value_of` reads a row's value in one unit when the rows carry several."""
    read = value_of or (lambda row: _number(row.get("value")))
    last = kept[-1] if kept else None
    value = _number(last.get("value")) if last is not None else None
    held = read(last) if value is not None else None
    if held is None:
        return None
    tied = [row for row in beyond if read(row) is not None and read(row) == held]
    if not tied:
        return None
    return {"position": len(kept), "count": len(tied), "at_least": len(tied) == len(beyond) == looked,
            "value": value, "text": last.get("text"),
            "names": [{"name": row.get("name"), "parent": row.get("parent") if isinstance(row.get("parent"), str)
                       else None} for row in tied]}


__all__ = ["AVERAGED_MINUTES", "BESIDE_SAID", "MAX_BESIDE_OBJECTS", "MAX_CAPACITY_OBJECTS", "MAX_CARD_OBJECTS",
           "MAX_RANKED", "TIE_LOOK", "WINDOW_STATISTICS", "capacity_beside", "capacity_said", "is_size",
           "listed_metrics", "page_companions", "same_at", "shown_with", "ties_beyond", "window_beside"]
