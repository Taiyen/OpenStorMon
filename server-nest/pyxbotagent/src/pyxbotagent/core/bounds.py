"""Byte bounds every tool answer/refusal must fit; oversized parts become stored markers instead of being cut silently."""

from __future__ import annotations

import hashlib
import json
from typing import Any

#: The hard ceiling of one tool answer or refusal, in bytes of compact UTF-8 JSON.
MAX_ANSWER_BYTES = 24_000
#: A refusal says what went wrong in at most this many characters; a longer sentence is cut where it says so.
MAX_MESSAGE_CHARS = 2_000
#: A part smaller than this stays in an answer even when the answer is too large: its marker would save next to nothing.
STORED_MIN_BYTES = 256
#: When the small fields of a row alone pass the room, the ones that do not fit are counted together under this key.
MORE_FIELDS = "more_fields"


def json_text(value: Any) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), default=str)


def json_bytes(value: Any) -> int:
    """The size of a value as it travels: compact JSON in UTF-8."""
    return len(json_text(value).encode("utf-8"))


def canonical_json(value: Any) -> str:
    """One spelling per value: keys sorted, compact, UTF-8 kept - for keys and digests."""
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), sort_keys=True, default=str)


def sha256_of(value: Any) -> str:
    return hashlib.sha256(canonical_json(value).encode("utf-8")).hexdigest()


def cut_text(text: str, limit: int) -> str:
    """`text` in at most `limit` characters; a cut text ends by saying how many characters were cut."""
    if len(text) <= limit:
        return text
    keep = limit
    for _ in range(4):  # the notice grows with the digits of the number it states
        notice = f" ... [{len(text) - keep} more characters cut]"
        keep = max(0, limit - len(notice))
    notice = f" ... [{len(text) - keep} more characters cut]"
    return (text[:keep] + notice)[:limit]


def stored_marker(value: Any, kept: bool) -> dict[str, Any]:
    """Placeholder for an oversized part: whether it was kept in storage, its element count, and its byte size."""
    return {"stored": kept, "items": len(value) if isinstance(value, (list, dict, str)) else 1,
            "bytes": json_bytes(value)}


def is_stored_marker(value: Any) -> bool:
    return isinstance(value, dict) and set(value) == {"stored", "items", "bytes"}


def holds_stored_marker(value: Any) -> bool:
    """True when a stored marker stands anywhere inside `value` (a part was described to fit the bound)."""
    if is_stored_marker(value):
        return True
    if isinstance(value, dict):
        return any(holds_stored_marker(part) for part in value.values())
    if isinstance(value, list):
        return any(holds_stored_marker(part) for part in value)
    return False


def _describable(part: Any) -> bool:
    return isinstance(part, (dict, list, str)) and not is_stored_marker(part) and json_bytes(part) >= STORED_MIN_BYTES


def fit(value: Any, room: int, kept: bool, *, top: bool = True) -> Any:
    """Fits `value` into `room` bytes, replacing its largest parts with stored markers first; if small fields alone still don't fit, the rest go under more_fields."""
    if json_bytes(value) <= room:
        return value
    if not isinstance(value, dict):
        return stored_marker(value, kept)
    out = dict(value)
    while json_bytes(out) > room:
        large = [key for key, part in out.items() if _describable(part)]
        if not large:
            break
        key = max(large, key=lambda one: json_bytes(out[one]))
        part = out[key]
        target = json_bytes(part) - (json_bytes(out) - room)
        smaller = None
        if isinstance(part, dict) and any(_describable(inner) for inner in part.values()):
            smaller = fit(part, target, kept, top=False)
        out[key] = smaller if smaller is not None and json_bytes(smaller) <= target else stored_marker(part, kept)
    if top and json_bytes(out) > room:
        return _fields_that_fit(out, room, kept)
    return out


def _fields_that_fit(value: dict[str, Any], room: int, kept: bool) -> Any:
    """Keeps a row's fields in order while they fit `room`; the rest go under more_fields."""
    entry = json_bytes({MORE_FIELDS: stored_marker(value, kept)}) - 2 + 1  # the marker's own entry and its comma
    if room < 2 + entry:
        return stored_marker(value, kept)
    out: dict[str, Any] = {}
    rest: dict[str, Any] = {}
    used = 2 + entry
    for key, part in value.items():
        cost = json_bytes({key: part}) - 2 + (1 if out else 0)
        if not rest and used + cost <= room:
            out[key] = part
            used += cost
        else:
            rest[key] = part
    if rest:
        out[MORE_FIELDS] = stored_marker(rest, kept)
    return out


def shown_part(value: Any, room: int) -> Any:
    """Shows `value` within `room` bytes: a list's first items, a text's start, or an object's largest parts shortened first."""
    if json_bytes(value) <= room:
        return value
    if isinstance(value, list):
        told: dict[str, Any] = {"first": [], "items": len(value), "bytes": json_bytes(value)}
        for item in value:
            told["first"].append(item)
            if json_bytes(told) > room:
                told["first"].pop()
                break
        return told if json_bytes(told) <= room else {"items": len(value), "bytes": json_bytes(value)}
    if isinstance(value, str):
        # characters and bytes differ (escapes, accents), so shorten until the quoted text fits
        limit = max(0, room - 2)
        text = cut_text(value, limit)
        while limit > 0 and json_bytes(text) > room:
            limit = max(0, limit - max(1, json_bytes(text) - room))
            text = cut_text(value, limit)
        return text
    if isinstance(value, dict):
        out = dict(value)
        for key in sorted(out, key=lambda one: -json_bytes(out[one])):
            excess = json_bytes(out) - room
            if excess <= 0:
                break
            out[key] = shown_part(out[key], max(0, json_bytes(out[key]) - excess))
        return out if json_bytes(out) <= room else {"items": len(value), "bytes": json_bytes(value)}
    return value
