"""A stand-in model for tests: answers one scripted step per call (a response, a callable, or an exception to
raise), in order. A call past the end of the script raises HarnessError so the test fails loudly. A compose_answer
call scripted without a language names the adapter's `language`, as the schema asks of every model."""

from __future__ import annotations

import copy
from typing import Any, Callable, Iterable, Union

from ..core.errors import HarnessError

Step = Union[dict, Callable[[dict], dict], BaseException]


def usage(input_tokens: int = 100, output_tokens: int = 20, *, cached: int = 0, model: str = "gpt-4.1-scripted",
          reasoning: int | None = None) -> dict[str, Any]:
    return {"input_tokens": input_tokens, "cached_input_tokens": cached, "output_tokens": output_tokens,
            "reasoning_tokens": reasoning, "model_calls": 1, "cost_usd": None, "priced_by": None,
            "models_seen": [model]}


def tool_calls(*calls: tuple[str, dict[str, Any]] | dict[str, Any], model: str = "gpt-4.1-scripted",
               content: str | None = None) -> dict[str, Any]:
    """A response that calls tools: each call is (name, arguments), or a full call dict (to send arguments that are
    not valid, give {"name", "arguments", "arguments_valid": False})."""
    made = []
    for index, call in enumerate(calls, start=1):
        if isinstance(call, dict):
            one = {"id": call.get("id", f"call_{index}"), "name": call["name"], "arguments": call.get("arguments", {}),
                   "arguments_valid": call.get("arguments_valid", True)}
        else:
            name, arguments = call
            one = {"id": f"call_{index}", "name": name, "arguments": arguments, "arguments_valid": True}
        made.append(one)
    return {"content": content, "tool_calls": made, "finish_reason": "tool_calls", "usage": usage(model=model),
            "model": model, "provider_extra": None, "latency_ms": 5}


def text(content: str, *, model: str = "gpt-4.1-scripted") -> dict[str, Any]:
    """A response that stops with text and calls no tool."""
    return {"content": content, "tool_calls": [], "finish_reason": "stop", "usage": usage(model=model),
            "model": model, "provider_extra": None, "latency_ms": 5}


#: The tool whose language a scripted answer names when its script leaves it out.
COMPOSE_TOOL = "compose_answer"


def _with_language(answer: Any, language: str | None) -> Any:
    if language is None or not isinstance(answer, dict):
        return answer
    calls = answer.get("tool_calls")
    if not isinstance(calls, list):
        return answer
    named = [{**one, "arguments": {**one["arguments"], "language": language}}
             if isinstance(one, dict) and one.get("name") == COMPOSE_TOOL and isinstance(one.get("arguments"), dict)
             and "language" not in one["arguments"] else one for one in calls]
    return {**answer, "tool_calls": named}


class ScriptedAdapter:
    def __init__(self, steps: Iterable[Step] = (), *, language: str | None = "en") -> None:
        self.steps: list[Step] = list(steps)
        self.requests: list[dict[str, Any]] = []
        self.timeouts: list[float] = []
        #: What a compose_answer call scripted without a language names; None sends every call as scripted.
        self.language = language

    def add(self, *steps: Step) -> "ScriptedAdapter":
        self.steps.extend(steps)
        return self

    def complete(self, request: dict[str, Any], *, timeout_s: float) -> dict[str, Any]:
        self.requests.append(copy.deepcopy(request))
        self.timeouts.append(timeout_s)
        index = len(self.requests) - 1
        if index >= len(self.steps):
            raise HarnessError(f"the scripted model has {len(self.steps)} answers; call {index + 1} was not scripted")
        step = self.steps[index]
        if isinstance(step, BaseException):
            raise step
        answer = step(copy.deepcopy(request)) if callable(step) else step
        return copy.deepcopy(_with_language(answer, self.language))
