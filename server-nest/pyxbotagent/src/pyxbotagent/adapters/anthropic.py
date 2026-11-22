"""The adapter for the Anthropic Messages API (Claude models).

Models that refuse a forced tool choice (Opus 5.5, Sonnet 5.5) get "auto" plus a system-prompt reminder instead, and
are asked once more if their reply skips the tool call. Thinking blocks are kept whole in provider_extra and
replayed unchanged, since a thinking model rejects a request that alters its own last thinking. Strict tool use
(json_schema_output) is off: Anthropic's supported JSON Schema subset would need its own generator and testing.
"""

from __future__ import annotations

import copy
import hashlib
import json
import time
from typing import Any

import httpx

from . import fit, posting
from .anthropic_profiles import messages_options
from .base import AdapterError, ModelChoice

API_VERSION = "2023-06-01"

#: Maps the API's stop reasons onto the loop's finish reasons.
_STOP = {"end_turn": "stop", "stop_sequence": "stop", "tool_use": "tool_calls", "max_tokens": "length",
         "model_context_window_exceeded": "length", "refusal": "content_filter"}
#: Never the error message itself, which can quote what was sent.
_SAFE_ERROR_FIELDS = ("type",)
#: Any other block (thinking, redacted_thinking) is sent back unchanged instead.
_PLAIN_BLOCKS = ("text", "tool_use")
#: Blocks that may carry a cache breakpoint.
_CACHEABLE_BLOCKS = ("text", "tool_use", "tool_result")
#: A request may carry four cache breakpoints; the automatic one takes one of them.
_MAX_EXPLICIT_BREAKPOINTS = 3

#: The rule said to a model that cannot be forced to call a tool, on every call of the turn.
TOOL_RULE = ("Every reply must be a tool call. A reply with text only ends the turn without an answer for the "
             "person.")
#: What a model that cannot be forced is told when it answered with text only; it is asked once more.
NO_TOOL_CALL = "That reply called no tool. Every reply must be a tool call."
#: The least time worth asking once more in; below it the text-only answer is returned as it is. Not measured.
MIN_SECONDS_FOR_ANOTHER_ASK = 5.0


def named_tool_reminder(name: str) -> str:
    """The sentence that follows the last tool result when the loop names the tool of the next reply."""
    return f"Call {name} in this reply."


def named_tool_missed(name: str) -> str:
    """What a model is told when the loop named a tool and the reply did not call it; it is asked once more."""
    return f"That reply did not call {name}. Call {name} now."


def not_run(name: str) -> str:
    """The answer to a call of another tool made where the loop named `name`: it was not run."""
    return f"This call did not run: the reply had to call {name}."


class AnthropicMessagesAdapter:
    def __init__(self, choice: ModelChoice, *, transport: httpx.BaseTransport | None = None) -> None:
        self.choice = choice
        self._transport = transport
        self.options = messages_options(choice.profile_id)
        # reminder sentences added after a message, replayed at the same place on later calls of the turn
        self._reminders: dict[int, tuple[str, str]] = {}
        # a text-only answer plus the retry sentence, kept in the conversation though the loop never sees them
        self._kept: dict[int, tuple[str, list[dict[str, Any]]]] = {}

    def __repr__(self) -> str:  # the key stays out of any repr
        return f"AnthropicMessagesAdapter({self.choice.config.model!r} at {self.choice.endpoint!r})"

    def headers(self) -> dict[str, str]:
        headers = {"Content-Type": "application/json", "anthropic-version": API_VERSION}
        if self.choice.config.api_key:
            headers["x-api-key"] = self.choice.config.api_key
        return headers

    @property
    def forced(self) -> bool:
        """True when the model takes a forced tool choice."""
        return bool(self.options.get("forced_tool_choice"))

    def steered(self, request: dict[str, Any]) -> bool:
        """True when the request wants a tool call from a model that cannot be forced to make one."""
        choice = request.get("tool_choice", "required")
        return bool(request.get("tools")) and not self.forced and (choice == "required" or isinstance(choice, dict))

    def body_of(self, request: dict[str, Any]) -> dict[str, Any]:
        """The API request body for one AdapterRequest."""
        messages = request["messages"]
        tools = request.get("tools") or []
        choice = request.get("tool_choice", "required")
        steered = self.steered(request)
        if steered and isinstance(choice, dict):
            self._remember(messages, named_tool_reminder(str(choice["name"])))
        system, conversation, breakpoints = self._translate(messages, rule=TOOL_RULE if steered else None)

        body: dict[str, Any] = {
            "model": self.choice.config.model,
            "max_tokens": int(request["max_output_tokens"]),
            "messages": conversation,
        }
        if system:
            body["system"] = system
        if tools:
            body["tools"] = [{"name": one["name"], "description": one["description"],
                              "input_schema": one["parameters"]} for one in tools]
            body["tool_choice"] = self._tool_choice(choice)
        if self.choice.profile.get("capabilities", {}).get("prompt_cache"):
            for block in breakpoints[-_MAX_EXPLICIT_BREAKPOINTS:]:
                block["cache_control"] = {"type": "ephemeral"}
            body["cache_control"] = {"type": "ephemeral"}
        if self.options.get("effort"):
            body["output_config"] = {"effort": self.options["effort"]}
        sampling = self.choice.profile.get("sampling") or {}
        if sampling.get("temperature") is not None:
            body["temperature"] = sampling["temperature"]
        return body

    def _tool_choice(self, choice: Any) -> dict[str, Any]:
        if choice == "none":
            return {"type": "none"}
        if isinstance(choice, dict) and self.forced:
            return {"type": "tool", "name": choice["name"], "disable_parallel_tool_use": True}
        if choice == "required" and self.forced:
            return {"type": "any", "disable_parallel_tool_use": True}
        return {"type": "auto", "disable_parallel_tool_use": True}

    def _remember(self, messages: list[dict[str, Any]], text: str) -> None:
        index = len(messages) - 1
        if index < 0 or messages[index].get("role") not in ("user", "tool") or index in self._reminders:
            return
        self._reminders[index] = (_fingerprint(messages[index]), text)

    def _translate(self, messages: list[dict[str, Any]], *, rule: str | None
                   ) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]]]:
        """Splits loop messages into (system, conversation, cache-breakpoint blocks)."""
        system: list[dict[str, Any]] = []
        conversation: list[dict[str, Any]] = []
        breakpoints: list[dict[str, Any]] = []
        for index, message in enumerate(messages):
            role = message.get("role")
            if role == "system":
                text = message.get("content")
                if isinstance(text, str) and text.strip():
                    system.append({"type": "text", "text": text})
                    if message.get("cache_boundary"):
                        breakpoints.append(system[-1])
                continue
            blocks = _blocks_of(message)
            reminder = self._reminders.get(index)
            if reminder is not None and reminder[0] == _fingerprint(message):
                blocks.append({"type": "text", "text": reminder[1]})
            if blocks:
                _append(conversation, "assistant" if role == "assistant" else "user", blocks)
                if message.get("cache_boundary") and blocks[-1].get("type") in _CACHEABLE_BLOCKS:
                    breakpoints.append(blocks[-1])
            kept = self._kept.get(index)
            if kept is not None and kept[0] == _fingerprint(message):
                for one in kept[1]:
                    _append(conversation, one["role"], copy.deepcopy(one["content"]))
        if rule:
            rule_block = {"type": "text", "text": rule}
            marked = next((at for at, block in enumerate(system) if any(block is one for one in breakpoints)), None)
            if marked is None:
                system.append(rule_block)
            else:
                # the rule never changes, so it joins the cached prefix right after the block the loop marked
                system.insert(marked + 1, rule_block)
                breakpoints = [rule_block if one is system[marked] else one for one in breakpoints]
        return system, conversation, breakpoints

    def complete(self, request: dict[str, Any], *, timeout_s: float) -> dict[str, Any]:
        """One model answer; if a steered model skipped the tool call and time allows, asks once more and reports
        combined usage for both calls."""
        started = time.monotonic()
        deadline = started + max(1.0, float(timeout_s))
        data, connection = self._post(self.body_of(request), timeout_s)
        first = _with_connection(parse_response(data, configured_model=self.choice.config.model,
                                                latency_ms=int((time.monotonic() - started) * 1000)), connection)
        choice = request.get("tool_choice", "required")
        wanted = str(choice["name"]) if isinstance(choice, dict) else ""
        if (not self.steered(request) or first["finish_reason"] not in ("stop", "tool_calls")
                or _made(first, wanted)):
            return first
        messages = request["messages"]
        anchor = len(messages) - 1
        left = deadline - time.monotonic()
        answered = [one for one in data.get("content") or [] if isinstance(one, dict)]
        if anchor < 0 or anchor in self._kept or not answered or left < MIN_SECONDS_FOR_ANOTHER_ASK:
            return first
        self._kept[anchor] = (_fingerprint(messages[anchor]), [
            {"role": "assistant", "content": copy.deepcopy(answered)},
            {"role": "user", "content": _asking_again(answered, wanted)}])
        try:
            data, connection = self._post(self.body_of(request), left)
            again = _with_connection(parse_response(data, configured_model=self.choice.config.model,
                                                    latency_ms=int((time.monotonic() - started) * 1000)), connection)
        except AdapterError:
            del self._kept[anchor]
            return first
        if not _made(again, wanted):
            # nothing gained: keep the conversation as the loop knows it
            del self._kept[anchor]
            return _both_calls(first, again, latency_ms=again["latency_ms"])
        return _both_calls(again, first, latency_ms=again["latency_ms"])

    def _post(self, body: dict[str, Any], timeout_s: float) -> tuple[Any, str | None]:
        """POSTs the body, raising AdapterError instead of sending one that doesn't fit the model's context."""
        fit.check(self.choice, body, output_tokens=int(body.get("max_tokens") or 0))
        try:
            posted = posting.post(self.choice.endpoint, body=body, headers=self.headers(), transport=self._transport,
                                  timeout_s=timeout_s, protocol=self.choice.protocol)
        except httpx.TimeoutException:
            raise AdapterError("timeout", f"The language model did not answer within {timeout_s:.0f} s.") from None
        except httpx.HTTPError as exc:
            raise AdapterError("internal_error", f"The language model service could not be reached "
                                                 f"({type(exc).__name__}).") from None
        reply = posted.response
        if reply.status_code >= 400:
            raise AdapterError("internal_error", f"The language model service answered {reply.status_code}"
                                                 f"{_error_words(reply)}.", status=reply.status_code)
        try:
            return reply.json(), posted.connection
        except ValueError:
            raise AdapterError("internal_error", "The language model service answered something that is not "
                                                 "JSON.", status=reply.status_code) from None


def _fingerprint(message: dict[str, Any]) -> str:
    said = {key: message.get(key) for key in ("role", "content", "tool_call_id")}
    return hashlib.sha256(json.dumps(said, sort_keys=True, ensure_ascii=False).encode("utf-8")).hexdigest()


def _blocks_of(message: dict[str, Any]) -> list[dict[str, Any]]:
    """The content blocks of one loop message other than a system one."""
    role = message.get("role")
    content = message.get("content")
    if role == "assistant":
        extra = message.get("provider_extra") if isinstance(message.get("provider_extra"), dict) else {}
        kept = extra.get("content_blocks")
        if isinstance(kept, list) and kept:
            return copy.deepcopy(kept)
        blocks: list[dict[str, Any]] = []
        if isinstance(content, str) and content.strip():
            blocks.append({"type": "text", "text": content})
        for call in message.get("tool_calls") or []:
            arguments = call.get("arguments")
            blocks.append({"type": "tool_use", "id": call["id"], "name": call["name"],
                           "input": arguments if isinstance(arguments, dict) else {}})
        return blocks
    if role == "tool":
        block: dict[str, Any] = {"type": "tool_result", "tool_use_id": message.get("tool_call_id")}
        if isinstance(content, str) and content:
            block["content"] = content
        return [block]
    if role == "user" and isinstance(content, str) and content.strip():
        return [{"type": "text", "text": content}]
    return []


def _made(response: dict[str, Any], wanted: str) -> bool:
    """True when the answer made the call asked for: any tool call, or a call of the tool the loop named."""
    calls = response.get("tool_calls") or []
    return any(one.get("name") == wanted for one in calls) if wanted else bool(calls)


def _asking_again(answered: list[dict[str, Any]], wanted: str) -> list[dict[str, Any]]:
    """The retry message: each call answered as not run (the API requires a result for each), then the ask again."""
    blocks: list[dict[str, Any]] = [
        {"type": "tool_result", "tool_use_id": one.get("id"), "content": not_run(wanted), "is_error": True}
        for one in answered if one.get("type") == "tool_use"]
    blocks.append({"type": "text", "text": named_tool_missed(wanted) if wanted else NO_TOOL_CALL})
    return blocks


def _append(conversation: list[dict[str, Any]], role: str, blocks: list[dict[str, Any]]) -> None:
    """Adds blocks as a message of `role`, joining them to the last message when that one has the same role."""
    if conversation and conversation[-1]["role"] == role:
        _merge(conversation[-1]["content"], blocks)
    else:
        conversation.append({"role": role, "content": blocks})


def _both_calls(answer: dict[str, Any], other: dict[str, Any], *, latency_ms: int) -> dict[str, Any]:
    """`answer` with the usage of both calls it took."""
    usage, spent = dict(answer["usage"]), other["usage"]
    for name in ("input_tokens", "cached_input_tokens", "output_tokens", "model_calls"):
        usage[name] = usage[name] + spent[name]
    usage["models_seen"] = list(dict.fromkeys(usage["models_seen"] + spent["models_seen"]))
    extra = dict(answer["provider_extra"] or {})
    written = sum(_count((one["provider_extra"] or {}).get("cache_creation_input_tokens")) for one in (answer, other))
    if written:
        extra["cache_creation_input_tokens"] = written
    both = {**answer, "usage": usage, "provider_extra": extra or None, "latency_ms": max(0, int(latency_ms))}
    connections = posting.added(answer.get("connection"), other.get("connection"))
    if connections is not None:
        both["connection"] = connections
    return both


def _with_connection(answer: dict[str, Any], connection: str | None) -> dict[str, Any]:
    """The answer with how its request reached the provider, when that is known."""
    connections = posting.counted(connection)
    if connections is not None:
        answer["connection"] = connections
    return answer


def _merge(into: list[dict[str, Any]], blocks: list[dict[str, Any]]) -> None:
    """Adds blocks to a message of the same role; tool results stay ahead of everything else in it."""
    for block in blocks:
        if block.get("type") == "tool_result":
            at = next((position for position, one in enumerate(into) if one.get("type") != "tool_result"),
                      len(into))
            into.insert(at, block)
        else:
            into.append(block)


def _error_words(reply: httpx.Response) -> str:
    """The type of an API error, when it gave one - never its message."""
    try:
        error = reply.json().get("error")
    except (ValueError, AttributeError):
        return ""
    if not isinstance(error, dict):
        return ""
    said = [f"{name} {error[name]}" for name in _SAFE_ERROR_FIELDS
            if isinstance(error.get(name), str) and error[name] and len(error[name]) <= 80]
    return f" ({', '.join(said)})" if said else ""


def _count(value: Any) -> int:
    return value if isinstance(value, int) and not isinstance(value, bool) and value >= 0 else 0


def parse_usage(raw: Any, model: str) -> dict[str, Any]:
    """The loop's usage from the API's: input_tokens there counts only what came after the last cache breakpoint,
    so the input here adds the tokens read from the cache and the tokens written to it."""
    raw = raw if isinstance(raw, dict) else {}
    read = _count(raw.get("cache_read_input_tokens"))
    written = _count(raw.get("cache_creation_input_tokens"))
    return {
        "input_tokens": _count(raw.get("input_tokens")) + read + written,
        "cached_input_tokens": read,
        "output_tokens": _count(raw.get("output_tokens")),
        "reasoning_tokens": None,
        "model_calls": 1,
        "cost_usd": None,
        "priced_by": None,
        "models_seen": [model] if model else [],
    }


def parse_response(data: Any, *, configured_model: str, latency_ms: int) -> dict[str, Any]:
    """An AdapterResponse from a Messages API answer."""
    if not isinstance(data, dict) or not isinstance(data.get("content"), list):
        raise AdapterError("internal_error", "The language model service answered without a message.")
    blocks = [one for one in data["content"] if isinstance(one, dict)]
    stop = str(data.get("stop_reason") or "")
    finish = _STOP.get(stop, "error")
    texts = [one["text"] for one in blocks if one.get("type") == "text" and isinstance(one.get("text"), str)]
    uses = [one for one in blocks if one.get("type") == "tool_use"]
    calls = []
    for position, block in enumerate(uses):
        arguments = block.get("input")
        valid = isinstance(arguments, dict)
        if stop == "max_tokens" and position == len(uses) - 1:
            valid = False  # the output ceiling may have cut this call's arguments short
        calls.append({"id": str(block.get("id") or f"call_{position + 1}"), "name": str(block.get("name") or ""),
                      "arguments": arguments if isinstance(arguments, dict) else {}, "arguments_valid": valid})
    model = str(data.get("model") or configured_model)
    usage = data.get("usage") if isinstance(data.get("usage"), dict) else {}
    extra: dict[str, Any] = {}
    if any(one.get("type") not in _PLAIN_BLOCKS for one in blocks):
        extra["content_blocks"] = copy.deepcopy(blocks)
    if finish in ("content_filter", "error") and stop:
        extra["stop_reason"] = stop
    if isinstance(data.get("stop_details"), dict):
        extra["stop_details"] = copy.deepcopy(data["stop_details"])
    written = _count(usage.get("cache_creation_input_tokens"))
    if written:
        extra["cache_creation_input_tokens"] = written
    return {
        "content": "".join(texts) or None,
        "tool_calls": calls,
        "finish_reason": finish,
        "usage": parse_usage(usage, model),
        "model": model,
        "provider_extra": extra or None,
        "latency_ms": max(0, int(latency_ms)),
    }
