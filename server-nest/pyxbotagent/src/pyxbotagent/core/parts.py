"""Small facts an answer and a stored result share (tool-envelope.json): empty meaning, narrowed selection, coverage,
and how a condition judged a set (Judged)."""

from __future__ import annotations

from typing import Any, ClassVar, Literal, TypedDict

from pydantic import Field

from .model import NonNegInt, XbotModel


class EmptyMeaning(XbotModel):
    """An answer without data carries what came back, what that does NOT mean, and a reason only when the backend
    stated one."""

    statement: str
    does_not_mean: list[str]
    reason: str | None = None
    source: Literal["tool", "backend"] = "tool"


#: Summary key for which condition values no object carries vs. which they do; every answer resting on the result shows it.
VALUES_NOT_CARRIED = "values_not_carried"
#: Summary key for how many map cells NG didn't confirm as visible to the caller; shown without a link.
CELLS_NOT_VERIFIED = "cells_not_verified"
#: Summary key for a person-facing fact about the read's set beyond its coverage (tool notes are assistant-only; this isn't).
SET_NOTE = "set_note"
#: Summary key of a reader of records (changes, health problems, log lines, vendor events): what each record is,
#: as an NG kind key, beside the objects its rows are.
RECORDS_ARE = "records_are"
#: Summary key of a reader of records kept as objects: NG's [platform, kind] of the objects those records are rooted in.
RECORDS_OF = "records_of"
#: The facts a result carries in the person's words that the answer first showing it says beside what it says.
SAID_BESIDE = (VALUES_NOT_CARRIED, CELLS_NOT_VERIFIED, SET_NOTE)
#: Summary key for which statistic was assumed when none was named; shown so the assumption isn't silent.
STATISTIC_ASSUMED = "statistic_assumed"
#: Summary key for which unit was assumed when none was named and NG records more than one; shown so the choice isn't silent.
UNIT_ASSUMED = "unit_assumed"
#: Summary key of a narrowing taken as the filtered answer under a key put in place of a refused one: the condition
#: it counted by, in the person's words, which the count's sentence says.
CONDITION_READ = "condition_read"
#: Summary key for a step or a window the read took as sent though the question did not name it; shown as assumed.
READ_AS_SENT = "read_as_sent"
#: The defaults a result carries in the person's words that every answer resting on it shows as assumed.
ASSUMED_BESIDE = (STATISTIC_ASSUMED, UNIT_ASSUMED, READ_AS_SENT)
#: Summary key of the measures a read kept from an earlier question without looking them up in its turn:
#: {"previous": refs the last answer read, "earlier": refs found for an older question}; said by compose.claims.
MEASURE_CARRIED = "measure_carried"


class Narrowed(XbotModel):
    """A ranking or a filter returned part of the asked set on purpose; the rest is neither unknown nor without data."""

    by: str
    asked: NonNegInt
    outside: NonNegInt


#: Why a platform wasn't measured, as a code the composer speaks in words; other_key means NG records other metrics of the family under a different key.
CoverageReason = Literal["no_metric", "no_family", "ambiguous", "unit", "other_key", "other"]


class CoveragePlatform(XbotModel):
    """One platform of a scope and whether the source covered it. `reason` is the tool's sentence for the assistant;
    `reason_code` is the same reason as a code, which the answer says in a person's words (None from an older
    tool: the answer then says only that the platform was not measured)."""

    omit_when_none: ClassVar[frozenset[str]] = frozenset({"reason_code"})

    platform: str
    kind: str | None = None
    status: Literal["covered", "skipped", "ambiguous"]
    reason: str | None = None
    key: str | None = None
    reason_code: CoverageReason | None = None


class ItemsDropped(XbotModel):
    """What the door dropped from the asked set: no value in the window, not visible to the caller, other."""

    no_data: NonNegInt = 0
    acl: NonNegInt = 0
    other: NonNegInt = 0


class Coverage(XbotModel):
    platforms: list[CoveragePlatform] = Field(default_factory=list)
    items_dropped: ItemsDropped = Field(default_factory=ItemsDropped)


class AlsoPlatform(XbotModel):
    """A sibling platform of the same family (veeam -> veeambr) the caller may have meant."""

    platform: str
    name: str


#: Summary key of how a condition judged the set (Judged); the envelope's schema stays as it is.
JUDGED = "judged"


class Judged(TypedDict, total=False):
    """How a condition judged a set (contract 3): each object is counted once. No value or state, a row not
    returned or another key is undecided, never not_passed and never zero."""

    set_size: int | None  # the set before the condition; 0: there was nothing to judge
    passed: int  # shown to meet it
    not_passed: int  # a known value or state that does not meet it
    undecided: int
    ignored: int  # health only: left out of watching (ignored, test), neither ok nor an error
    masked: int  # health only: health NG hides behind a lost connection; judged by the connection, never undecided
    no_state: int  # health only: a held object NG's status page has no row for; no state, never undecided


#: What may be said over a result: complete (a count, none, all), partial (only 'at least' what passed, beside
#: what was not decided), unknown (only why it cannot be said).
Cover = Literal["complete", "partial", "unknown"]

_JUDGED_COUNTS = ("passed", "not_passed", "undecided", "ignored", "masked", "no_state")


def _count(value: Any) -> bool:
    return isinstance(value, int) and not isinstance(value, bool) and value >= 0


def judged_of(summary: Any) -> Judged | None:
    """The Judged counts a result's summary carries, other keys left out; None when it carries none."""
    raw = summary.get(JUDGED) if isinstance(summary, dict) else None
    if not isinstance(raw, dict):
        return None
    out: Judged = {}
    for key in _JUDGED_COUNTS:
        if _count(raw.get(key)):
            out[key] = raw[key]  # type: ignore[literal-required]
    if "set_size" in raw and (raw["set_size"] is None or _count(raw["set_size"])):
        out["set_size"] = raw["set_size"]
    return out
