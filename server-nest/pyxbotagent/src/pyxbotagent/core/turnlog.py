"""The per-turn trace in the service log: one compact INFO line when a turn starts, one per tool call, one when it
ends. Every line hides the turn's own keys before anything is cut, and the log handler hides every registered one."""

from __future__ import annotations

import json
import logging
import time
from contextlib import contextmanager
from contextvars import ContextVar
from dataclasses import dataclass, field
from typing import Any, Iterable, Iterator, Mapping

from .logs import HIDDEN, MIN_SECRET_CHARS, hidden_in

LOG = logging.getLogger("pyxbotagent.trace")
#: The longest string value a line says whole; the rest is cut.
VALUE_CHARS = 300
#: The longest line written.
LINE_CHARS = 2400
#: How many items of one list a line says.
LIST_ITEMS = 12


@dataclass
class TurnTrace:
    """The turn under way in this thread of work: its short id, its own keys and when it started."""

    tag: str
    secrets: tuple[str, ...] = ()
    started: float = field(default_factory=time.monotonic)
    tool_calls: int = 0

    def ms(self) -> int:
        return int((time.monotonic() - self.started) * 1000)


_CURRENT: ContextVar[TurnTrace | None] = ContextVar("pyxbotagent_turn_trace", default=None)


def current() -> TurnTrace | None:
    return _CURRENT.get()


#: A piece of a turn's key this long is hidden too: a message that quotes an argument may have cut the key in it.
KEY_PIECE_CHARS = 10


def _pieces_hidden(text: str, secret: str) -> str:
    """The text with every cut start or cut end of `secret` (KEY_PIECE_CHARS or longer) hidden."""
    if len(secret) <= KEY_PIECE_CHARS:
        return text
    head, tail, at = secret[:KEY_PIECE_CHARS], secret[-KEY_PIECE_CHARS:], 0
    while (at := text.find(head, at)) >= 0:
        end = at + KEY_PIECE_CHARS
        while end < len(text) and end - at < len(secret) and text[end] == secret[end - at]:
            end += 1
        text, at = text[:at] + HIDDEN + text[end:], at + len(HIDDEN)
    at = 0
    while (at := text.find(tail, at)) >= 0:
        start, left = at, len(secret) - KEY_PIECE_CHARS
        while start > 0 and left > 0 and text[start - 1] == secret[left - 1]:
            start, left = start - 1, left - 1
        text, at = text[:start] + HIDDEN + text[at + KEY_PIECE_CHARS:], start + len(HIDDEN)
    return text


def _hidden(text: str, secrets: Iterable[str] = ()) -> str:
    for secret in sorted((one for one in secrets if len(one) >= MIN_SECRET_CHARS), key=len, reverse=True):
        text = _pieces_hidden(text.replace(secret, HIDDEN), secret)
    return hidden_in(text)


def _cut(text: str, limit: int) -> str:
    return text if len(text) <= limit else text[:limit - 1] + "…"


def said(text: Any, limit: int = VALUE_CHARS) -> str:
    """A text on one line, its keys hidden first, then cut."""
    trace = current()
    one = " ".join(str(text if text is not None else "").split())
    return _cut(_hidden(one, trace.secrets if trace else ()), limit)


def _short(value: Any, depth: int = 0) -> Any:
    if isinstance(value, str):
        return said(value)
    if isinstance(value, Mapping):
        return {str(key): _short(one, depth + 1) for key, one in value.items()} if depth < 6 else "{…}"
    if isinstance(value, (list, tuple)):
        items = [_short(one, depth + 1) for one in list(value)[:LIST_ITEMS]] if depth < 6 else ["…"]
        return items + ([f"… {len(value) - LIST_ITEMS} more"] if len(value) > LIST_ITEMS else [])
    if value is None or isinstance(value, (bool, int, float)):
        return value
    return said(repr(value))


def compact(value: Any) -> str:
    """Arguments as one line of JSON, every long string cut to VALUE_CHARS."""
    try:
        return json.dumps(_short(value), ensure_ascii=False, separators=(",", ":"))
    except (TypeError, ValueError):
        return said(repr(value))


def _write(line: str) -> None:
    LOG.info("%s", _cut(line, LINE_CHARS))


def _tag() -> str:
    trace = current()
    return f"turn {trace.tag}" if trace is not None else "call"


@contextmanager
def turn_traced(*, tag: str, thread_id: str | None, seq: int, question: str | None, model: str | None,
                page: str | None, secrets: Iterable[str | None] = ()) -> Iterator[TurnTrace]:
    """Writes the turn's start line and holds the turn for the lines of its tool calls; a turn that leaves by an
    exception writes its end here, a finished one by `turn_ended`."""
    trace = TurnTrace(tag=tag, secrets=tuple(one for one in secrets if isinstance(one, str) and one))
    token = _CURRENT.set(trace)
    try:
        _write(f"turn {tag} start: thread={thread_id} seq={seq} model={said(model or 'none')} "
               f"page={said(page or 'none')} question={json.dumps(said(question or ''), ensure_ascii=False)}")
        yield trace
    except BaseException as exc:
        why = getattr(exc, "reason", None) or getattr(exc, "code", None) or type(exc).__name__
        _write(f"turn {tag} end: {trace.ms()} ms, left early ({said(why, 80)}), {trace.tool_calls} tool call(s)")
        raise
    finally:
        _CURRENT.reset(token)


def tool_called(name: str, args: Any, outcome: str) -> None:
    """One tool call: its name, its arguments on one line and what came of it."""
    trace = current()
    if trace is not None:
        trace.tool_calls += 1
    _write(f"{_tag()} tool {said(name, 80)} {compact(args)} -> {said(outcome, 600)}")


def _counted(words: Iterable[str]) -> str:
    counts: dict[str, int] = {}
    for one in words:
        counts[one] = counts.get(one, 0) + 1
    return ", ".join(f"{one} x{count}" if count > 1 else one for one, count in counts.items()) or "none"


def _rule_codes(text: Any) -> list[str]:
    return [one for one in str(text or "").replace(":", " ").split() if one.startswith("R-")]


def rules_fired(claims: Iterable[Mapping[str, Any]]) -> list[str]:
    """The rules that failed a claim, refused it (an honest refusal names its reason code) or changed the answer."""
    fired: list[str] = []
    for claim in claims:
        check = claim.get("verification") if isinstance(claim.get("verification"), Mapping) else {}
        if not check.get("passed"):
            fired += [code for line in check.get("failed") or [] for code in _rule_codes(line)[:1]]
        elif claim.get("kind") == "unavailable":
            code = claim.get("reason_code")
            fired += [f"{one}({code})" if code else one for one in _rule_codes(check.get("rule"))[:1]]
        fired += [code for line in check.get("checks") or [] if str(line).startswith(ANSWER_RULES)
                  for code in _rule_codes(line)[:1]]
    return list(dict.fromkeys(fired))


#: Rules that change what the answer shows, said in the end line whenever they fired.
ANSWER_RULES = ("R-ONE-UNIT", "R-COVERAGE", "R-SAME-SAMPLES")


def turn_ended(message: Mapping[str, Any], *, rounds: int, end: str | None, notes: Iterable[str] = ()) -> None:
    """The turn's last line: how long, how many model rounds and tool calls, what went into the answer, which rules
    fired."""
    trace = current()
    if trace is None:
        return
    claims = [one for one in message.get("claims") or [] if isinstance(one, Mapping)]
    blocks = [one for one in message.get("blocks") or [] if isinstance(one, Mapping)]
    fired = rules_fired(claims)
    said_notes = "; ".join(dict.fromkeys(str(one) for one in notes))
    _write(f"turn {trace.tag} end: {trace.ms()} ms, {rounds} model round(s), {trace.tool_calls} tool call(s), "
           f"ended {end or message.get('state')}; claims {_counted(str(one.get('kind')) for one in claims)}; "
           f"blocks {_counted(str(one.get('type')) for one in blocks)}; rules {', '.join(fired) or 'none'}"
           + (f"; notes {said(said_notes, 400)}" if said_notes else ""))


__all__ = ["ANSWER_RULES", "LOG", "TurnTrace", "compact", "current", "rules_fired", "said", "tool_called",
           "turn_ended", "turn_traced"]
