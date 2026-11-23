"""Checks picked spans (UTF-16 code units, not Python chars) match the message text; never searches for names or calls NG."""

from __future__ import annotations

from typing import Any, Sequence

from .errors import BindingRefused

#: What a person reads when a pick does not fit the text any more; the window strikes the pick through beside it.
MISMATCH_SAID = "The selection of '{name}' no longer matches the text. Pick it again, or send the sentence without it."
#: What a person reads when a message is sent with picks and no words.
EMPTY_SAID = ("The message is empty, so the selection of '{name}' stands in nothing. Write the sentence, or send it "
              "without the selection.")
#: At most this much of a picked name is repeated in a sentence.
NAME_CHARS = 60


def utf16_units(message: str) -> bytes:
    """The message as UTF-16 code units, two bytes each. Raises UnicodeEncodeError for a lone surrogate."""
    return message.encode("utf-16-le")


def utf16_len(message: str) -> int:
    """How long the browser measures the message."""
    return len(utf16_units(message)) // 2


def utf16_slice(message: str, start: int, end: int) -> str:
    """The text between two UTF-16 positions (end excluded); raises UnicodeDecodeError on a split surrogate pair."""
    return utf16_units(message)[2 * start:2 * end].decode("utf-16-le")


def is_well_formed(message: str) -> bool:
    """False when the message holds a lone surrogate: a browser can hold one, no database or other client can."""
    try:
        utf16_units(message)
    except UnicodeEncodeError:
        return False
    return True


def _field(binding: Any, *path: str) -> Any:
    value = binding.to_json() if hasattr(binding, "to_json") else binding
    for key in path:
        value = value[key]
    return value


def _refuse(bindings: Sequence[Any], index: int, reason: str, *, said: str = MISMATCH_SAID) -> BindingRefused:
    binding = bindings[index]
    name = " ".join(str(_field(binding, "text")).split())[:NAME_CHARS] or "the selection"
    return BindingRefused("invalid_binding", said.format(name=name),
                          detail={"index": index, "reason": reason, "item_id": _field(binding, "target", "item_id")})


def check_bindings(message: str, bindings: Sequence[Any]) -> None:
    """Raises BindingRefused (index, reason, item) for the first binding that doesn't match `message`; assumes the message is already well-formed."""
    if not bindings:
        return
    if not message.strip():
        raise _refuse(bindings, 0, "empty_message", said=EMPTY_SAID)
    length = utf16_len(message)
    previous: tuple[int, int] | None = None
    for index, binding in enumerate(bindings):
        start, end = _field(binding, "range", "start"), _field(binding, "range", "end")
        if not 0 <= start < end <= length:
            raise _refuse(bindings, index, "out_of_range")
        if previous is not None and start < previous[1]:
            raise _refuse(bindings, index, "duplicate_range" if (start, end) == previous else "overlap")
        previous = (start, end)
        text = _field(binding, "text")
        try:
            there = utf16_slice(message, start, end)
        except UnicodeDecodeError:
            raise _refuse(bindings, index, "split_surrogate") from None
        if there != text:
            raise _refuse(bindings, index, "text_mismatch")
        if not text.strip():
            raise _refuse(bindings, index, "blank")


__all__ = ["check_bindings", "is_well_formed", "utf16_len", "utf16_slice", "utf16_units"]
