"""The texts of a Message a person reads, found by where they stand: an answer said in the person's language keeps
its canonical English beside them (Message.english), and code always reads that English (english_of)."""

from __future__ import annotations

from typing import Any, Iterator, Sequence

#: Where one text stands in a Message, as JSON keys and list positions.
Path = tuple[str | int, ...]

ENGLISH = "en"


def language_code(value: Any) -> str | None:
    """A BCP 47 language code as the model named it ('cs', 'pt-BR'), its first part in lower case; None when the
    value is no such code."""
    if not isinstance(value, str):
        return None
    parts = value.strip().split("-")
    primary = parts[0].lower()
    if not (2 <= len(primary) <= 3 and primary.isascii() and primary.isalpha()):
        return None
    if any(not (1 <= len(one) <= 8 and one.isascii() and one.isalnum()) for one in parts[1:]):
        return None
    return "-".join([primary, *parts[1:]])


def is_english(code: str | None) -> bool:
    """True for English, and for no language named (the answer is written in English)."""
    return not code or code.split("-", 1)[0].lower() == ENGLISH


def _window_labels(value: Any, at: Path) -> Iterator[tuple[Path, Any]]:
    """Every window label a block config shows (value, table, chart and comparison windows alike)."""
    if isinstance(value, dict):
        if {"label", "from", "to", "timezone"} <= value.keys():
            yield at + ("label",), value.get("label")
            return
        for key, one in value.items():
            if key != "rows_inline":  # table cells hold data, never a window
                yield from _window_labels(one, at + (key,))
    elif isinstance(value, list):
        for index, one in enumerate(value):
            yield from _window_labels(one, at + (index,))


def text_slots(message: dict[str, Any]) -> list[tuple[Path, str]]:
    """The texts of a message written for the person, where each stands: titles, sentences, badges, window labels,
    questions with their options, and the standing line. Data (names, values, table cells) is never one."""
    slots: list[tuple[Path, str]] = []

    def add(path: Path, value: Any) -> None:
        if isinstance(value, str) and value.strip():
            slots.append((path, value))

    for number, block in enumerate(message.get("blocks") or []):
        if not isinstance(block, dict):
            continue
        at: Path = ("blocks", number)
        add(at + ("title",), block.get("title"))
        add(at + ("fallback_text",), block.get("fallback_text"))
        for index, badge in enumerate(block.get("badges") or []):
            if isinstance(badge, dict):
                add(at + ("badges", index, "text"), badge.get("text"))
        config = block.get("config")
        if not isinstance(config, dict):
            continue
        if block.get("type") == "text":
            add(at + ("config", "markdown"), config.get("markdown"))
        if block.get("type") == "question":
            add(at + ("config", "question"), config.get("question"))
            for index, option in enumerate(config.get("options") or []):
                if isinstance(option, dict):
                    add(at + ("config", "options", index, "label"), option.get("label"))
                    add(at + ("config", "options", index, "hint"), option.get("hint"))
        for path, label in _window_labels(config, at + ("config",)):
            add(path, label)
    standing = message.get("standing")
    if isinstance(standing, dict):
        add(("standing", "text"), standing.get("text"))
    return slots


def _with(value: Any, path: Sequence[str | int], text: str) -> Any:
    """`value` with the text at `path` replaced; only the containers on the way are copied."""
    if not path:
        return text
    head, rest = path[0], path[1:]
    if isinstance(value, dict) and isinstance(head, str) and head in value:
        return {**value, head: _with(value[head], rest, text)}
    if isinstance(value, list) and isinstance(head, int) and not isinstance(head, bool) and 0 <= head < len(value):
        out = list(value)
        out[head] = _with(value[head], rest, text)
        return out
    return value


def said_in(message: dict[str, Any], language: str, texts: Sequence[tuple[Path, str]]) -> dict[str, Any]:
    """The message with each (path, text) put in place, marked as said in `language`, its English kept beside."""
    english = {path: text for path, text in text_slots(message)}
    out = message
    kept: list[dict[str, Any]] = []
    for path, text in texts:
        if path in english and text != english[path]:
            kept.append({"path": list(path), "text": english[path]})
            out = _with(out, path, text)
    if not kept:
        return message
    return {**out, "language": language, "english": kept}


def english_of(message: Any) -> Any:
    """The message as code reads it: its canonical English back in place of what the person read."""
    if not isinstance(message, dict):
        return message
    kept = message.get("english")
    if not isinstance(kept, list) or not kept:
        return message
    out = {key: value for key, value in message.items() if key not in ("english", "language")}
    for one in kept:
        if isinstance(one, dict) and isinstance(one.get("path"), list) and isinstance(one.get("text"), str):
            out = _with(out, one["path"], one["text"])
    return out


__all__ = ["ENGLISH", "Path", "english_of", "is_english", "language_code", "said_in", "text_slots"]
