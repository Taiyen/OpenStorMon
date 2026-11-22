"""The unit a person asks an answer in ("in MB", "convert to GHz"): checked against the sentence, held for a
follow-up like the conversation's period, and kept in the result's recipe (output_unit). Stored numbers stay
NG's; the answer converts them when it shows them, from the one unit table (core.units), so NG is never asked for
another unit."""

from __future__ import annotations

from typing import Any, Iterable, Sequence

from .errors import Refusal
from .ids import parse_ref
from .units import (OutputUnit, conversion_from, key_of_unit, output_unit_of, printable_unit,
                    same_family, same_unit, unit_in_words, unit_refusal, units_in)

#: The argument of a read that asks for a unit.
OUTPUT_UNIT = "output_unit"
#: What a stored read carries when the unit asked of it was refused (its family), said beside a read again without it.
UNIT_REFUSED = "unit_refused"
#: The reads that take output_unit.
UNIT_TOOLS = frozenset({"read_metrics", "read_series", "distribution", "read_table", "read_capacity_table",
                        "read_properties", "aggregate_objects", "aggregate_related"})
#: Reads drawn as a graph or as value bins: they keep XorMon's own scale.
GRAPH_TOOLS = frozenset({"read_series", "distribution"})
#: Said once when a graph was asked in another unit; it names no unit, since the window picks the axis's step.
GRAPH_KEPT = "Graphs keep XorMon's own scale; I cannot convert a graph to another unit."
#: Said once when a value read from a graph's series is shown without its graph.
NOT_CONVERTED = "Not converted to {unit}; XorMon keeps it in {kept}."
#: Said once when the unit of what was asked is one XorMon has not confirmed.
NOT_CONFIRMED = "Not converted to {unit}: XorMon has not confirmed the unit of this measure."


def standing_unit(results: Sequence[Any]) -> str | None:
    """The unit of the newest read the conversation holds (by result number, which only grows in a thread); None
    when that read asked none. A read whose unit was refused is passed over."""
    best: tuple[int, str | None] | None = None
    for result in results:
        recipe = getattr(result, "recipe", None)
        parsed = parse_ref(str(getattr(result, "ref", "")))
        if getattr(result, "tool", None) not in UNIT_TOOLS or recipe is None or parsed is None:
            continue
        unit = (getattr(recipe, "args", None) or {}).get(OUTPUT_UNIT)
        if unit and UNIT_REFUSED in (getattr(result, "summary", None) or {}):
            continue
        if best is None or parsed[1] > best[0]:
            best = (parsed[1], unit if isinstance(unit, str) and unit.strip() else None)
    return best[1] if best is not None else None


class TurnUnit:
    """A turn's asked unit: one the sentence names, written as it names it, else the one the conversation already
    reads (standing_unit)."""

    def __init__(self, sentence: str | None, *, standing: str | None = None) -> None:
        self.said = units_in(sentence)
        self.standing = standing
        #: The last unit checked came from the conversation, not from the sentence.
        self.carried = False

    def check(self, sent: Any) -> str:
        """The spelling the answer writes for `sent`; refuses a unit the sentence names otherwise ("Mb" for MB), and
        one it does not name unless the conversation already reads it."""
        self.carried = False
        output = output_unit_of(sent)
        if output is None:
            raise Refusal("malformed_request", f"{sent!r} is not a unit XorMon knows.",
                          detail={"sent": sent, "why": "unit_unknown"}, next_step=_NO_UNIT_STEP)
        said = next((spelling for spelling, found in self.said if same_unit(found, output)), None)
        if said is not None:
            return said
        other = list(dict.fromkeys(spelling for spelling, found in self.said if same_family(found, output)))
        if other:
            raise Refusal("malformed_request", f"The sentence asks for {' or '.join(other)}, not {sent}.",
                          detail={"sent": sent, "offer": other, "why": "unit_mismatch"},
                          next_step=f"Send output_unit as the sentence names it: {other[0]}.")
        held = output_unit_of(self.standing) if self.standing else None
        if held is not None and same_unit(held, output):
            self.carried = True
            return str(self.standing)
        raise Refusal("malformed_request", f"The sentence names no unit to convert to, and {sent} was sent.",
                      detail={"sent": sent, "why": "unit_not_said",
                              **({"offer": [self.standing]} if self.standing else {})}, next_step=_NO_UNIT_STEP)


_NO_UNIT_STEP = "Send no output_unit: the values are shown in XorMon's own unit."


def asked_unit(result: Any) -> tuple[OutputUnit, str] | None:
    """The unit a stored read is shown in and the spelling the answer writes for it; None for XorMon's own unit, a
    graph, or a measure whose unit XorMon has not confirmed."""
    sent = _sent(result)
    if sent is None or getattr(result, "tool", None) in GRAPH_TOOLS or not_confirmed(result):
        return None
    output = output_unit_of(sent)
    return (output, sent) if output is not None else None


#: A result made from a read that keeps the unit the read was asked in (pick_from_result copies it).
_KEEPS_UNIT = UNIT_TOOLS | {"pick_from_result"}


def _sent(result: Any) -> str | None:
    recipe = getattr(result, "recipe", None)
    sent = (getattr(recipe, "args", None) or {}).get("output_unit") if recipe is not None else None
    if getattr(result, "tool", None) not in _KEEPS_UNIT or not isinstance(sent, str) or not sent.strip():
        return None
    return sent


def not_confirmed(result: Any) -> bool:
    return "unit_evidence" in (getattr(result, "summary", None) or {})


def kept_notes(result: Any, *, graph_shown: bool = True, fresh: bool = True) -> list[str]:
    """What the answer says once about a read asked in a unit it does not show it in: a graph (or a value of its
    series shown without it), an unconfirmed unit, and, in the turn that read (`fresh`), a unit of another family
    refused before this read."""
    refused = (getattr(result, "summary", None) or {}).get(UNIT_REFUSED) if fresh else None
    out = [refused] if isinstance(refused, str) and refused else []
    sent = _sent(result)
    if sent is None:
        return out
    if getattr(result, "tool", None) in GRAPH_TOOLS:
        kept = [_recorded_words(one) for one in shown_units(getattr(result, "columns", None) or [], [])[0]]
        return out + [GRAPH_KEPT if graph_shown else NOT_CONVERTED.format(
            unit=sent, kept=" and ".join(kept) or "its own unit")]
    return out + ([NOT_CONFIRMED.format(unit=sent)] if not_confirmed(result) else [])


def converted_note(shown: str, output: OutputUnit, recorded: Iterable[str]) -> str:
    """What the answer says beside the first converted number: what was converted, and what XorMon records it in."""
    units = list(dict.fromkeys(_recorded_words(one) for one in recorded))
    taken = f"{shown} taken as {output.taken}; " if output.assumed and output.taken else ""
    return f"{taken}converted to {shown} as asked; XorMon records it in {' and '.join(units)}"


def _recorded_words(unit: str) -> str:
    """A unit XorMon records a value in, in words where it has some ("bytes"), else as XorMon prints it ("Hz")."""
    key = key_of_unit(unit)
    return unit_in_words(key) or printable_unit(key) or str(unit)


def shown_units(columns: Sequence[Any], rows: Sequence[Any]) -> tuple[list[str], list[str]]:
    """The units of a read's numbers: (each number column's own, each row's own where a column holds several)."""
    own: list[str] = []
    by_row: list[str] = []
    for one in columns:
        if getattr(one, "kind", None) != "number":
            continue
        if one.unit_key or one.unit:
            own += [one.unit_key or one.unit] if (one.unit_key or one.unit) not in own else []
        elif one.key in ("value", "compare_value", "change"):
            by_row += [row["unit"] for row in rows if isinstance(row, dict) and isinstance(row.get("unit"), str)
                       and row["unit"] and row["unit"] not in by_row]
    return own, by_row


def converted_units(output: OutputUnit, columns: Sequence[Any], rows: Sequence[Any]) -> tuple[list[str], list[str]]:
    """(the units of the read's numbers the asked unit converts, the units of rows beside them it does not)."""
    own, by_row = shown_units(columns, rows)
    converted = [one for one in own + by_row if conversion_from(one, output) is not None]
    return converted, ([one for one in by_row if conversion_from(one, output) is None] if converted else [])


def unit_refused(result: Any, columns: Sequence[Any], label: str | None = None,
                 rows: Sequence[Any] = ()) -> Refusal | None:
    """The refusal of an output_unit none of the read's numbers converts to ("CPU % in MB"), in the words of
    NG's unitRefusal, naming the measure by `label` when given; None when one converts (a row of several units
    counts), when the read holds no number, or for a graph, which is drawn as it is."""
    sent = _sent(result)
    output = output_unit_of(sent) if sent is not None else None
    numbers = [one for one in columns if getattr(one, "kind", None) == "number"]
    if output is None or getattr(result, "tool", None) in GRAPH_TOOLS or not numbers:
        return None
    converted, _other = converted_units(output, columns, rows)
    if converted:
        return None
    first = next((one for one in numbers if one.unit_key or one.unit), numbers[0])
    unit = first.unit_key or first.unit or next(iter(shown_units(columns, rows)[1]), None)
    return refused_unit(unit_refusal(label or first.label, unit, output), sent)


def refused_unit(said: str, sent: Any) -> Refusal:
    return Refusal("unsupported", said, for_person=True, detail={"sent": sent, "why": "unit_family"},
                   next_step="Read it again without output_unit; the answer says that it is not convertible to the "
                             "unit asked.")


__all__ = ["GRAPH_KEPT", "GRAPH_TOOLS", "NOT_CONFIRMED", "NOT_CONVERTED", "OUTPUT_UNIT", "TurnUnit", "UNIT_REFUSED",
           "UNIT_TOOLS", "asked_unit", "converted_note", "converted_units", "kept_notes", "not_confirmed",
           "refused_unit", "shown_units", "standing_unit", "unit_refused"]
