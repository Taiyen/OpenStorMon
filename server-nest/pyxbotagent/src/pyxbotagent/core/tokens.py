"""Estimates how many tokens a model request takes, before sending it. Since the chat has no tokenizer for every
model it might talk to (e.g. Ollama keeps its own server-side), it uses a character-based estimate that's checked
to never come out under a real tokenizer's count, plus a reserve (REQUEST_RESERVE) for what it can't see (chat
templates, unfamiliar tokenizers). Where the server can count directly, that count wins instead (pyxbotagent.adapters.fit).
"""

from __future__ import annotations

import json
import math
from dataclasses import dataclass
from functools import lru_cache
from typing import Any, Callable, Sequence

#: Letters one token stands for at most, in a run of plain letters.
LETTERS_PER_TOKEN = 4
#: Margin added on top of the per-part estimate, for what it can't see.
REQUEST_RESERVE = 0.10
#: The parts of a provider's request body that reach the model's prompt; the rest (the model's name, the output cap,
#: the temperature) are settings.
PROMPT_FIELDS = ("system", "messages", "tools")


@lru_cache(maxsize=256)
def estimate_tokens(text: str) -> int:
    """Careful token estimate for `text`; cached since instructions/tools repeat on every call of a turn."""
    count = 0
    letters = 0
    for char in text:
        if char.isascii():
            if char.isalpha():
                letters += 1
                continue
            if letters:
                count += math.ceil(letters / LETTERS_PER_TOKEN)
                letters = 0
            if not char.isspace():
                count += 1
            continue
        if letters:
            count += math.ceil(letters / LETTERS_PER_TOKEN)
            letters = 0
        count += len(char.encode("utf-8"))
    if letters:
        count += math.ceil(letters / LETTERS_PER_TOKEN)
    return count


def json_tokens(value: Any) -> int:
    """The estimate of a value as the provider receives it, as JSON."""
    return estimate_tokens(value if isinstance(value, str) else json.dumps(value, ensure_ascii=False))


def request_tokens(body: dict[str, Any]) -> int:
    """Estimates a whole request body (messages, tools, system prompt) plus the reserve."""
    count = 0
    for field in PROMPT_FIELDS:
        value = body.get(field)
        if field == "messages" and isinstance(value, list):
            count += sum(json_tokens(one) for one in value)
        elif value:
            count += json_tokens(value)
    return math.ceil(count * (1 + REQUEST_RESERVE))


@dataclass(frozen=True)
class Room:
    """What one request may take of a model's context (`tokens`), and how a request is counted against it
    (`count`); `ratio` tracks how far a provider's own count has run above the plain-text estimate."""

    tokens: int
    count: Callable[[Sequence[dict[str, Any]]], int]
    ratio: float = 1.0

    def fits(self, messages: Sequence[dict[str, Any]]) -> bool:
        return self.count(messages) <= self.tokens

    def plain(self, tokens: int) -> int:
        """How much text (by estimate_tokens) fits in `tokens`, after the reserve and ratio are applied."""
        return max(0, math.floor(max(0, int(tokens)) / ((1 + REQUEST_RESERVE) * max(1.0, self.ratio))))

    @classmethod
    def of_request(cls, tokens: int, tools: Sequence[dict[str, Any]] = ()) -> "Room":
        """A room that counts requests in the loop's own shape, for a model with no adapter of its own."""
        offered = list(tools)
        return cls(tokens=int(tokens), count=lambda messages: request_tokens({"messages": list(messages),
                                                                              "tools": offered}))


__all__ = ["LETTERS_PER_TOKEN", "PROMPT_FIELDS", "REQUEST_RESERVE", "Room", "estimate_tokens", "json_tokens",
           "request_tokens"]
