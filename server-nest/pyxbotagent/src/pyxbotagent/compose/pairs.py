"""Directional pairs: two metrics of one kind, family and unit whose keys differ only in the side they name
(in/out, read/write). NG draws such a pair as one chart with a line per side ("WAN Data [b]"), so the answer does
too. Measures offered under one chart of NG's page ("Job Status") are drawn together the same way; a key that names
no side and sits on no such chart, or reads that differ in anything else, stay charts of their own."""

from __future__ import annotations

import re
from dataclasses import dataclass
from typing import Any

from ..core.refs import MeasureRef, ObjectRef

# per axis the words of its first side, then of its second; the first side is drawn first, as NG does
AXES: tuple[tuple[frozenset[str], frozenset[str]], ...] = (
    (frozenset({"in", "input", "inbound", "ingress", "rx", "recv", "receive", "received"}),
     frozenset({"out", "output", "outbound", "egress", "tx", "send", "sent", "transmit", "transmitted"})),
    (frozenset({"read", "reads", "rd"}), frozenset({"write", "writes", "wr"})),
)
# the words of a key: snake_case, kebab-case and camelCase alike
_WORD = re.compile(r"[A-Z]+(?![a-z])|[A-Z]?[a-z]+|[0-9]+")
# two reads of one turn start a moment apart: their windows are one when their bounds are this close
_SAME_SPAN_MS = 5 * 60_000


@dataclass(frozen=True)
class Side:
    """One chart as a side of a pair: what it shares with the other side, which side it is (0 or 1) and the span
    it was drawn over."""

    shared: tuple[Any, ...]
    rank: int
    span: tuple[int, int]
    bucket_ms: int
    #: True for in/out (read/write) sides, drawn first side first; a page chart's measures keep the answer's order.
    by_side: bool = True

    def joins(self, other: "Side") -> bool:
        """True when `other` is the opposite side of the same pair, drawn over the same window."""
        close = max(_SAME_SPAN_MS, self.bucket_ms, other.bucket_ms)
        return (self.shared == other.shared and self.rank != other.rank
                and abs(self.span[0] - other.span[0]) <= close and abs(self.span[1] - other.span[1]) <= close)


def key_side(key: str | None) -> tuple[tuple[str, ...], int] | None:
    """(the key with its last side word blanked, 0 for the first side or 1 for the second), or None when the key
    names no side: bits_data_in -> ((bits, data, <0>), 0). Two keys of one family and unit pair when their blanked
    keys are equal and their sides differ."""
    words = [one.lower() for one in _WORD.findall(key or "")]
    for position in range(len(words) - 1, -1, -1):
        for axis, sides in enumerate(AXES):
            for rank, said in enumerate(sides):
                if words[position] in said:
                    return (*words[:position], f"<{axis}>", *words[position + 1:]), rank
    return None


def side_of(measure: MeasureRef, obj: ObjectRef, config: dict[str, Any], drawn: tuple[Any, ...] = (),
            objects: tuple[str, ...] | None = None, shown: Any = None) -> Side | None:
    """The side of a pair a one-object chart of `measure` is (config as the chart block has it), or None. With
    `objects` (the objects of a read NG's page draws on one chart) the whole read is the side, so the other side's
    read of the same objects joins it. `shown` is the chart of NG's page the measure was offered under (base.OnPage):
    a key naming no side is then one of that chart's lines."""
    metric = measure.measure_kind == "metric"
    found = key_side(measure.key) if metric else None
    window = config.get("window") or {}
    series = config.get("series") or []
    if len(series) != 1 or not isinstance(window.get("from"), int) or not isinstance(window.get("to"), int):
        return None
    unit = (series[0].get("measure") or {}).get("unit")
    minutes = config.get("bucket_minutes")
    span, bucket_ms = (window["from"], window["to"]), int(minutes) * 60_000 if isinstance(minutes, int) else 0
    tail = (objects or obj.ref, window.get("label"), window.get("timezone"), minutes, *drawn)
    if found is not None:
        stem, rank = found
        shared = (measure.grain.platform, measure.grain.kind, measure.family, measure.unit, unit, stem, *tail)
        return Side(shared=shared, rank=rank, span=span, bucket_ms=bucket_ms)
    if not metric or shown is None or measure.key not in shown.keys:
        return None
    shared = (measure.grain.platform, measure.grain.kind, measure.unit, unit, ("chart", shown.title), *tail)
    return Side(shared=shared, rank=sorted(shown.keys).index(measure.key), span=span, bucket_ms=bucket_ms,
                by_side=False)


def _run_on(words: str) -> str:
    """Words run on after 'and': a capitalized first word lowered, one in capitals ('CPU') kept."""
    first = words.split(" ", 1)[0]
    if len(first) > 1 and first[0].isupper() and first[1:].islower():
        return first.lower() + words[len(first):]
    return words


def _listed(words: list[str]) -> str:
    return words[0] if len(words) == 1 else f"{', '.join(words[:-1])} and {words[-1]}"


def pair_title(names: list[str]) -> str:
    """Title of a chart from its lines' names: 'Data in' and 'Data out' -> 'Data in and out'; 'Jobs success',
    'Jobs failed' and 'Jobs warning' -> 'Jobs success, failed and warning'."""
    names = [one for one in dict.fromkeys(names) if one]
    if len(names) < 2:
        return names[0] if names else ""
    split = [one.split(" ") for one in names]
    first = split[0]
    differ = {index for other in split[1:] for index, (one, word) in enumerate(zip(first, other)) if one != word}
    if all(len(one) == len(first) for one in split) and len(differ) == 1:
        at = differ.pop()
        said = _listed([first[at]] + [_run_on(one[at]) for one in split[1:]])
        return " ".join(first[:at] + [said] + first[at + 1:])
    return _listed([names[0]] + [_run_on(one) for one in names[1:]])
