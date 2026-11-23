"""A stand-in Messages server refusing what Claude Sonnet 5.5's documentation refuses; all ids are placeholders."""

from __future__ import annotations

import json
from dataclasses import dataclass, field
from typing import Any

import httpx
import pytest

from pyxbotagent.core.context import ModelConfig

KEY = "placeholder-model-key-0123456789abcdef"
ENDPOINT = "https://llm.invalid/anthropic/v1/messages"
SONNET_55 = "claude-sonnet-5-5"
#: platform.claude.com/docs/en/models/sonnet-5-5/overview and .../whats-new-sonnet-5-5
MAX_OUTPUT = 128_000
EFFORTS = ("low", "medium", "high", "xhigh", "max")
FORCED_REFUSED = 'tool_choice: type "tool" and "any" are not supported for this model.'


def settings(model: str = SONNET_55, **overrides: Any) -> ModelConfig:
    """What NG Settings > XBot AI Chat hands the chat for provider Anthropic (Claude)."""
    fields = {"provider": "anthropic", "model": model, "endpoint": ENDPOINT, "api_key": KEY, "project_id": None,
              "enabled": True, "source": "ng-settings"}
    fields.update(overrides)
    return ModelConfig(**fields)


def documented_refusal(body: dict[str, Any]) -> str | None:
    """The 400 message the documentation gives for this request body, or None when the model takes it."""
    if (body.get("tool_choice") or {}).get("type") in ("any", "tool"):
        return FORCED_REFUSED
    thinking = body.get("thinking")
    if thinking is not None and thinking.get("type") not in ("adaptive", "between_tools"):
        return f'"thinking.type.{thinking.get("type")}" is not supported for this model.'
    if body.get("temperature", 1) != 1 or "top_p" in body or "top_k" in body:
        return "temperature, top_p and top_k take only their default values on this model."
    effort = (body.get("output_config") or {}).get("effort")
    if effort is not None and effort not in EFFORTS:
        return f"output_config.effort '{effort}' is not a level of this model."
    if not 0 < int(body.get("max_tokens") or 0) <= MAX_OUTPUT:
        return f"max_tokens must be at most {MAX_OUTPUT} for this model."
    return None


def tool_use(name: str, arguments: dict[str, Any], call_id: str) -> dict[str, Any]:
    return {"type": "tool_use", "id": call_id, "name": name, "input": arguments}


def message(*content: dict[str, Any]) -> dict[str, Any]:
    return {"id": "msg_placeholder", "type": "message", "role": "assistant", "model": SONNET_55,
            "content": list(content), "stop_reason": "tool_use", "stop_sequence": None,
            "usage": {"input_tokens": 120, "cache_creation_input_tokens": 0, "cache_read_input_tokens": 0,
                      "output_tokens": 30}}


@dataclass
class SonnetServer:
    """Answers the connection check (find_host, then give_answer) and a turn (alerts_active, then compose_answer)."""

    bodies: list[dict[str, Any]] = field(default_factory=list)
    refused: list[str] = field(default_factory=list)

    def calls_made(self, body: dict[str, Any]) -> int:
        return sum(1 for one in body["messages"] if one["role"] == "assistant"
                   and any(block.get("type") == "tool_use" for block in one["content"]))

    def reply(self, request: httpx.Request) -> httpx.Response:
        body = json.loads(request.content)
        self.bodies.append(body)
        refusal = documented_refusal(body) or (None if body.get("model") == SONNET_55 else "not this model")
        if refusal is not None:
            self.refused.append(refusal)
            return httpx.Response(400, json={"type": "error", "error": {"type": "invalid_request_error",
                                                                         "message": refusal}})
        made = self.calls_made(body)
        thought = {"type": "thinking", "thinking": "", "signature": f"sig-{len(self.bodies)}"}
        offered = [one["name"] for one in body.get("tools") or []]
        if "find_host" in offered:
            call = (tool_use("find_host", {"name": "app01"}, "toolu_c1") if made == 0
                    else tool_use("give_answer", {"host": "app01", "cpu_percent": 42.5}, "toolu_c2"))
        elif made == 0:
            call = tool_use("alerts_active", {}, "toolu_t1")
        else:
            call = tool_use("compose_answer", {"claims": [
                {"kind": "unavailable", "result_refs": [], "unavailable_reason": "no_access"}]}, f"toolu_t{made + 1}")
        return httpx.Response(200, json=message(thought, call))

    @property
    def transport(self) -> httpx.MockTransport:
        return httpx.MockTransport(self.reply)


@pytest.fixture
def sonnet_server() -> SonnetServer:
    return SonnetServer()
