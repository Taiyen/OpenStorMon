"""Reference ids (kind_number, e.g. o_12) and per-thread/run counters that hand them out; a number, once given, is never reused."""

from __future__ import annotations

import secrets
import uuid
from typing import Annotated, Any, Literal, get_args

from pydantic import AfterValidator

from .model import NonNegInt, XbotModel

RefKind = Literal["o", "s", "r", "m", "p", "c", "q"]
REF_KINDS: tuple[str, ...] = get_args(RefKind)
#: The kinds a tool may take or hand back as a ref (claims and questions belong to the composer).
DATA_REF_KINDS = ("o", "s", "r", "m", "p")
#: Ref kinds a chat window keeps and sends back later (result ref for a table/chart, question id for a click); must never be reassigned.
CLIENT_HELD_KINDS = ("r", "q")
#: The moment the run floor counts from (2026-09-01 00:00 UTC).
RUN_FLOOR_EPOCH_MS = 1_788_220_800_000
REF_KIND_NAMES = {
    "o": "object ref", "s": "selection ref", "r": "result ref", "m": "metric ref", "p": "property ref",
    "c": "claim id", "q": "question id", "b": "block id",
}


def _number_after(value: str, prefix: str) -> int | None:
    """The number after `prefix` when the rest is digits without a leading zero, else None."""
    if not isinstance(value, str) or not value.startswith(prefix):
        return None
    digits = value[len(prefix):]
    if not digits or not digits.isascii() or not digits.isdigit() or digits[0] == "0":
        return None
    return int(digits)


def parse_ref(value: Any) -> tuple[str, int] | None:
    """(kind, number) of a ref such as 'o_12', or None when the value is not one."""
    if not isinstance(value, str) or len(value) < 3 or value[1] != "_" or value[0] not in REF_KINDS:
        return None
    number = _number_after(value, value[:2])
    return (value[0], number) if number is not None else None


def ref_kind_of(value: Any) -> str | None:
    parsed = parse_ref(value)
    return parsed[0] if parsed else None


def is_ref(value: Any, *kinds: str) -> bool:
    """True when `value` is a ref of one of `kinds` (any kind when none is named)."""
    kind = ref_kind_of(value)
    return kind is not None and (not kinds or kind in kinds)


def ref_id(kind: str, number: int) -> str:
    if kind not in REF_KINDS:
        raise ValueError(f"{kind!r} is not a ref kind")
    if isinstance(number, bool) or not isinstance(number, int) or number < 1:
        raise ValueError(f"a ref number starts at 1, not {number!r}")
    return f"{kind}_{number}"


def block_id(number: int) -> str:
    if isinstance(number, bool) or not isinstance(number, int) or number < 1:
        raise ValueError(f"a block number starts at 1, not {number!r}")
    return f"b_{number}"


def is_block_id(value: Any) -> bool:
    return _number_after(value, "b_") is not None


def new_uuid() -> str:
    return str(uuid.uuid4())


def new_mcp_context_id() -> str:
    return "tc_" + secrets.token_hex(16)


def run_floor(now_ms: int) -> int:
    """Floor (seconds since RUN_FLOOR_EPOCH_MS) below which a result/question ref belongs to an earlier run; assumes a thread hands out fewer results than it lives seconds.
    Nest reads result refs of at most 9 digits, which this floor respects until 2058."""
    return max(0, (int(now_ms) - RUN_FLOOR_EPOCH_MS) // 1000)


def mcp_run_floor(now_ms: int) -> int:
    """Floor (milliseconds since RUN_FLOOR_EPOCH_MS) below which an MCP ref belongs to an earlier run; milliseconds because MCP can hand out many refs per second across shared counters.
    These refs never enter a chat window's DataRef, so Nest's 9-digit limit doesn't apply to them."""
    return max(0, int(now_ms) - RUN_FLOOR_EPOCH_MS)


def is_from_earlier_run(ref: Any, floor: int) -> bool:
    """True when `ref` is a result/question number at or below `floor` (handed out before this run; a floor of 0 never says so)."""
    parsed = parse_ref(ref)
    return floor > 0 and parsed is not None and parsed[0] in CLIENT_HELD_KINDS and parsed[1] <= floor


def refs_in(value: Any) -> list[str]:
    """Every ref inside a value (a tool's arguments), in the order met, each once - what a trace step used."""
    found: dict[str, None] = {}

    def walk(part: Any) -> None:
        if isinstance(part, str):
            if parse_ref(part) and part[0] in DATA_REF_KINDS:
                found.setdefault(part, None)
        elif isinstance(part, dict):
            for inner in part.values():
                walk(inner)
        elif isinstance(part, (list, tuple)):
            for inner in part:
                walk(inner)

    walk(value)
    return list(found)


def _checker(*kinds: str, name: str):
    def check(value: str) -> str:
        if not is_ref(value, *kinds):
            raise ValueError(f"{value!r} is not {name}")
        return value

    return check


def _check_block(value: str) -> str:
    if not is_block_id(value):
        raise ValueError(f"{value!r} is not a block id")
    return value


ObjectRefId = Annotated[str, AfterValidator(_checker("o", name="an object ref (o_n)"))]
SelectionRefId = Annotated[str, AfterValidator(_checker("s", name="a selection ref (s_n)"))]
ResultRefId = Annotated[str, AfterValidator(_checker("r", name="a result ref (r_n)"))]
MeasureRefId = Annotated[str, AfterValidator(_checker("m", "p", name="a measure ref (m_n or p_n)"))]
ClaimId = Annotated[str, AfterValidator(_checker("c", name="a claim id (c_n)"))]
QuestionId = Annotated[str, AfterValidator(_checker("q", name="a question id (q_n)"))]
AnyRefId = Annotated[str, AfterValidator(_checker("o", "s", "r", "m", "p", name="a ref (o_, s_, r_, m_ or p_)"))]
BlockId = Annotated[str, AfterValidator(_check_block)]


class RefCounters(XbotModel):
    """The last number handed out per kind (turn.json RefCounters); the next ref is one above it."""

    o: NonNegInt = 0
    s: NonNegInt = 0
    r: NonNegInt = 0
    m: NonNegInt = 0
    p: NonNegInt = 0
    c: NonNegInt = 0
    q: NonNegInt = 0

    def take(self, kind: str) -> str:
        """Hand out the next ref of `kind` and remember that it was taken."""
        if kind not in REF_KINDS:
            raise ValueError(f"{kind!r} is not a ref kind")
        number = getattr(self, kind) + 1
        setattr(self, kind, number)
        return ref_id(kind, number)
