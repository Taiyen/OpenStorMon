"""Retries within one call when a model ignores tool_choice (e.g. Ollama) and answers without the tool call asked
for; the loop only ever sees the last answer, with usage/time from every round summed in."""

from __future__ import annotations

import time
from typing import Any, Callable

from .posting import added

#: How many times a model is asked again within one call. Chosen, not measured.
REMINDERS = 2
#: A reminder is sent only when at least this much of the call's time is left.
MIN_REMINDER_S = 2.0

Send = Callable[..., dict[str, Any]]


def missing_call(request: dict[str, Any], response: dict[str, Any]) -> str | None:
    """What the answer left out that the request asked for ("a tool call", "a call of compose_answer"), or None
    when it made the call (or the request asked for none)."""
    if not request.get("tools"):
        return None
    choice = request.get("tool_choice", "required")
    calls = response.get("tool_calls") or []
    if isinstance(choice, dict):
        name = str(choice.get("name") or "")
        return None if any(call.get("name") == name for call in calls) else f"a call of {name}"
    if choice == "required":
        return None if calls else "a tool call"
    return None


def reminder_text(request: dict[str, Any]) -> str:
    choice = request.get("tool_choice", "required")
    if isinstance(choice, dict):
        return (f"Reply by calling the tool {choice.get('name')} now. A reply in plain text or a call of another "
                "tool cannot be used at this point.")
    return "Reply by calling one of the offered tools. A reply in plain text cannot be used here."


def _message(role: str, content: str, provider_extra: dict[str, Any] | None = None) -> dict[str, Any]:
    """A ChatMessage (model-profile.json)."""
    return {"role": role, "content": content, "tool_calls": None, "tool_call_id": None,
            "provider_extra": provider_extra, "cache_boundary": False}


def reminder_request(request: dict[str, Any], response: dict[str, Any]) -> dict[str, Any]:
    """The request asked again: the model's text (with whatever the provider needs back, such as its reasoning) and
    the sentence saying what the reply has to be. A call of another tool is left out - it was not run, so it has no
    result to go with it."""
    messages = list(request["messages"])
    content = response.get("content")
    if isinstance(content, str) and content.strip():
        messages.append(_message("assistant", content, response.get("provider_extra")))
    messages.append(_message("user", reminder_text(request)))
    return {**request, "messages": messages}


def merged(responses: list[dict[str, Any]]) -> dict[str, Any]:
    """The last answer, with the usage, the time and the connections of every round it took added up."""
    last = dict(responses[-1])
    if len(responses) == 1:
        return last
    usage = dict(last.get("usage") or {})
    for field in ("input_tokens", "cached_input_tokens", "output_tokens"):
        usage[field] = sum(int((one.get("usage") or {}).get(field) or 0) for one in responses)
    reasoning = [(one.get("usage") or {}).get("reasoning_tokens") for one in responses]
    counted = [value for value in reasoning if isinstance(value, int)]
    usage["reasoning_tokens"] = sum(counted) if counted else None
    usage["model_calls"] = sum(int((one.get("usage") or {}).get("model_calls") or 1) for one in responses)
    seen: list[str] = []
    for one in responses:
        for model in (one.get("usage") or {}).get("models_seen") or []:
            if model not in seen:
                seen.append(model)
    usage["models_seen"] = seen
    last["usage"] = usage
    last["latency_ms"] = sum(max(0, int(one.get("latency_ms") or 0)) for one in responses)
    connections = added(*(one.get("connection") for one in responses))
    if connections is not None:
        last["connection"] = connections
    return last


def complete_with_reminders(send: Send, request: dict[str, Any], *, timeout_s: float,
                            reminders: int = REMINDERS) -> dict[str, Any]:
    """One call of the loop: `send` answers the request, and while the answer lacks the call it was asked for, the
    model is asked again (at most `reminders` times, and only while the call's time lasts)."""
    started = time.monotonic()
    current = request
    responses = [send(current, timeout_s=timeout_s)]
    for _ in range(max(0, int(reminders))):
        if missing_call(request, responses[-1]) is None:
            break
        left = float(timeout_s) - (time.monotonic() - started)
        if left < MIN_REMINDER_S:
            break
        current = reminder_request(current, responses[-1])
        responses.append(send(current, timeout_s=left))
    return merged(responses)
