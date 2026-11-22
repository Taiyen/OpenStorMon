"""Checks whether a request fits the model's context before it is sent, so a server never silently truncates the
conversation. Uses the server-measured token count for the fixed instructions+tools part when the connection check
found one (small models estimate that part badly), a careful estimate for the rest, and a ratio learned from any
provider request-count that ran higher than estimated."""

from __future__ import annotations

import math
import threading
from dataclasses import dataclass
from typing import Any, Callable
from urllib.parse import urlsplit

from ..core.bounds import MAX_ANSWER_BYTES
from ..core.tokens import REQUEST_RESERVE, Room, request_tokens
from .base import PROVIDER_NAMES, AdapterError, ModelChoice
from .profiles import is_generic, is_local, profile_for

#: Ollama's own recommendation for a model working as an agent (https://docs.ollama.com/context-length).
OLLAMA_AGENT_CONTEXT = 64_000
#: A tool answer is at most MAX_ANSWER_BYTES of JSON, and the estimate never counts a byte as more than one token.
ONE_ANSWER_TOKENS = MAX_ANSWER_BYTES
#: Below this, a provider's count is mostly template overhead and would over-teach the ratio.
LEARN_FROM_TOKENS = 4_096

_Key = tuple[str, str, str]
_RATIOS: dict[_Key, float] = {}
_MEASURED: dict[_Key, "FixedPart"] = {}
_LOCK = threading.Lock()


def _key(choice: ModelChoice) -> _Key:
    return (choice.config.provider, choice.endpoint, choice.config.model)


def forget_counts() -> None:
    """Forget what the providers reported (for tests)."""
    with _LOCK:
        _RATIOS.clear()
        _MEASURED.clear()


class Tokens(int):
    """A token count that also keeps the request body it counted, so the server can be asked to count that body."""

    body: dict[str, Any]

    def __new__(cls, value: int, body: dict[str, Any]) -> "Tokens":
        made = super().__new__(cls, value)
        made.body = body
        return made


def counted_body(tokens: Any) -> dict[str, Any] | None:
    """The request body a number of tokens counts, when it keeps one (Tokens)."""
    body = getattr(tokens, "body", None)
    return body if isinstance(body, dict) else None


@dataclass(frozen=True)
class FixedPart:
    """The instructions+tools part every request begins with, and its token count from the model's own tokenizer."""

    tools: Any
    system: Any
    lead: tuple[Any, ...]
    tokens: int

    @classmethod
    def of(cls, body: dict[str, Any], tokens: int) -> "FixedPart":
        """`body` without its last (user) message, counted `tokens` by the model's server."""
        messages = list(body.get("messages") or [])
        if messages and isinstance(messages[-1], dict) and messages[-1].get("role") == "user":
            messages = messages[:-1]
        return cls(tools=body.get("tools"), system=body.get("system"), lead=tuple(messages), tokens=int(tokens))

    def rest_of(self, body: dict[str, Any]) -> dict[str, Any] | None:
        """The messages of `body` after this part, or None when `body` doesn't begin with exactly this part."""
        if body.get("tools") != self.tools or body.get("system") != self.system:
            return None
        messages = body.get("messages") if isinstance(body.get("messages"), list) else []
        size = len(self.lead)
        if len(messages) < size or tuple(messages[:size]) != self.lead:
            return None
        return {"messages": messages[size:]}


@dataclass(frozen=True)
class Counted:
    """What a request takes of the model's context: the measured part (0 if none) plus the estimated rest."""

    measured: int
    estimated: int
    ratio: float = 1.0

    @property
    def tokens(self) -> int:
        return self.measured + math.ceil(self.estimated * self.ratio)


def use_measured(choice: ModelChoice, fixed: FixedPart | None) -> None:
    """Records (or clears) this model's server-measured fixed part, for later requests to count against."""
    with _LOCK:
        if fixed is None:
            _MEASURED.pop(_key(choice), None)
        else:
            _MEASURED[_key(choice)] = fixed


def estimate(body: dict[str, Any]) -> Tokens:
    """The careful estimate of a provider's request body (pyxbotagent.core.tokens.request_tokens), keeping the body."""
    return Tokens(request_tokens(body), body)


def ratio(choice: ModelChoice) -> float:
    """How much the provider's own count of a request ran above the estimate, at most (1 until it ran higher)."""
    with _LOCK:
        return _RATIOS.get(_key(choice), 1.0)


def count(choice: ModelChoice, body: dict[str, Any]) -> Counted:
    """What `body` takes of the model's context, using the measured fixed part where it applies."""
    with _LOCK:
        fixed = _MEASURED.get(_key(choice))
    rest = fixed.rest_of(body) if fixed is not None else None
    if rest is None:
        return Counted(measured=0, estimated=request_tokens(body), ratio=ratio(choice))
    return Counted(measured=fixed.tokens, estimated=request_tokens(rest), ratio=ratio(choice))


def estimated_need(choice: ModelChoice, body: dict[str, Any]) -> int:
    """The estimate alone, raised by the learned ratio - used when the server counted nothing."""
    return math.ceil(request_tokens(body) * ratio(choice))


def needed(choice: ModelChoice, estimated: int) -> int:
    """The estimate raised by the learned ratio; re-counted properly if it still carries its request body."""
    body = counted_body(estimated)
    if body is not None:
        return Tokens(count(choice, body).tokens, body)
    return math.ceil(estimated * ratio(choice))


def learn(choice: ModelChoice, counted: Counted, reported: Any) -> None:
    """If the provider's own count came in higher than `counted`, raise this model's ratio to match."""
    if not isinstance(reported, int) or isinstance(reported, bool) or counted.estimated < LEARN_FROM_TOKENS:
        return
    rest = reported - counted.measured
    if rest <= counted.estimated:
        return
    with _LOCK:
        key = _key(choice)
        _RATIOS[key] = max(_RATIOS.get(key, 1.0), rest / counted.estimated)


def context_declared(profile: dict[str, Any]) -> bool:
    """True when the connection check found the model's context declared (the check of that name passed)."""
    verified = profile.get("verified") if isinstance(profile.get("verified"), dict) else {}
    return any(isinstance(one, dict) and one.get("name") == "context_size_declared" and one.get("ok")
               for one in verified.get("checks") or [])


def context_tokens(choice: ModelChoice) -> int | None:
    """The model's context, or None when nobody knows it (a generic profile the server didn't declare)."""
    profile = choice.profile
    if is_generic(profile) and not context_declared(profile):
        return None
    return int(profile["limits"]["context_tokens"])


def check(choice: ModelChoice, body: dict[str, Any], *, output_tokens: int) -> Counted:
    """Raises AdapterError budget_exceeded if `body` plus `output_tokens` doesn't fit the model's context."""
    counted = count(choice, body)
    context = context_tokens(choice)
    if context is None:
        return counted
    need = counted.tokens
    if need + max(0, int(output_tokens)) > context:
        raise AdapterError("budget_exceeded", too_big(choice, need, int(output_tokens), context))
    return counted


def room(choice: ModelChoice, request: dict[str, Any],
         body_of: Callable[[dict[str, Any]], dict[str, Any]] | None = None) -> Room | None:
    """The room for `request`'s messages in the model's context, counted the same way check() would; None if the
    context isn't known."""
    context = context_tokens(choice)
    if context is None:
        return None
    shape = body_of or (lambda one: one)
    template = {key: value for key, value in request.items() if key != "messages"}

    def counted(messages: Any) -> int:
        return count(choice, shape({**template, "messages": list(messages)})).tokens

    return Room(tokens=context - int(request["max_output_tokens"]), count=counted, ratio=ratio(choice))


def one_answer(choice: ModelChoice) -> int:
    """What one tool answer at its largest takes of the model's context, with the reserve and the learned ratio."""
    return needed(choice, math.ceil(ONE_ANSWER_TOKENS * (1 + REQUEST_RESERVE)))


def wanted_context(choice: ModelChoice, need: int, output_tokens: int) -> int:
    """The context to ask for: smallest power of two holding `need` + the answer + one more tool call's worth."""
    total = max(1, int(need) + max(0, int(output_tokens)) + one_answer(choice))
    return max(OLLAMA_AGENT_CONTEXT, 2 ** math.ceil(math.log2(total)))


def _who(choice: ModelChoice) -> str:
    provider = PROVIDER_NAMES.get(choice.config.provider, choice.config.provider)
    host = urlsplit(choice.endpoint).netloc.rsplit("@", 1)[-1] or "its server"
    return f"The model '{choice.config.model}' ({provider} at {host})"


def too_big(choice: ModelChoice, need: int, output_tokens: int, context: int, *, first: bool = False) -> str:
    """Message for a request that doesn't fit; `first` is for the connection check's own bare request."""
    if first:
        said = (f"{_who(choice)} has a context of {context:,} tokens, and every question of the chat needs about "
                f"{need:,} of them for its instructions and tools alone, and {output_tokens:,} more for the model's "
                f"answer, before anything it reads. Nothing was cut off: the chat does not ask the model what it "
                f"cannot hold.")
    else:
        said = (f"{_who(choice)} has a context of {context:,} tokens, and this question needs about {need:,} of them "
                f"for the instructions, the tools, the conversation so far and what was read, and "
                f"{output_tokens:,} more for the model's answer. Nothing was cut off or sent to the model.")
    return said + _what_to_do(choice, need, output_tokens, measured=False)


def fixed_too_big(choice: ModelChoice, counted: int, output_tokens: int, context: int) -> str:
    """Message when the server's own measured count already leaves no room for the model's answer."""
    said = (f"{_who(choice)} has a context of {context:,} tokens, and every question of the chat needs {counted:,} of "
            f"them for its instructions and tools alone, as its server counted them with the model's own tokenizer, "
            f"and {output_tokens:,} more for the model's answer, before anything it reads. Nothing was cut off: the "
            f"chat does not ask the model what it cannot hold.")
    return said + _what_to_do(choice, counted, output_tokens, measured=True)


def _what_to_do(choice: ModelChoice, need: int, output_tokens: int, *, measured: bool) -> str:
    """Advice for the person: raise num_ctx on Ollama, or use a bigger model. Only a measured need (never the
    estimate, which overshoots) is checked against the model's documented context."""
    if is_local(choice.profile):
        own = _documented_context(choice)
        if measured and own is not None and int(need) + max(0, int(output_tokens)) > own:
            return (f" The model's documentation gives it a context of {own:,} tokens, and no setting of its server "
                    f"goes beyond that: choose a model with a larger context in Settings, XBot AI Chat.")
        wanted = wanted_context(choice, need, output_tokens)
        if own is not None and wanted > own:
            return (f" Give the model more context on the Ollama server: a model made with the parameter num_ctx of "
                    f"{own:,} (the most its documentation gives), or OLLAMA_CONTEXT_LENGTH set that high; if the "
                    f"chat still does not fit, choose a model with a larger context in Settings, XBot AI Chat.")
        return (f" Give the model more context on the Ollama server: a model made with the parameter num_ctx of "
                f"{wanted:,} or more, or OLLAMA_CONTEXT_LENGTH set that high.")
    return " Start a new conversation, or choose a model with a larger context in Settings, XBot AI Chat."


def _documented_context(choice: ModelChoice) -> int | None:
    """The context documented in the model's own profile; None for a model with no profile of its own."""
    own = profile_for(choice.config.provider, choice.config.model)
    return None if own is None or is_generic(own) else int(own["limits"]["context_tokens"])


__all__ = ["Counted", "FixedPart", "LEARN_FROM_TOKENS", "OLLAMA_AGENT_CONTEXT", "ONE_ANSWER_TOKENS", "Tokens", "check",
           "context_declared", "context_tokens", "count", "counted_body", "estimate", "estimated_need",
           "fixed_too_big", "forget_counts", "learn", "needed", "one_answer", "ratio", "room", "too_big",
           "use_measured", "wanted_context"]
