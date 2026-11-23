"""The frozen form trained-v1 the offline model xbot-trained-v1 was trained on (training/contracts/trained-v1): its
one system message, its tools exactly as it saw them, its message layout and the hash over what it sees. Registry,
evidence checks and MCP keep their full contracts; only what this model is sent changes."""

from __future__ import annotations

import hashlib
import json
from functools import lru_cache
from pathlib import Path
from typing import Any, Sequence

PROFILE = "trained-v1"
#: system-prompt.txt and tools.json of the contract, byte for byte.
FOLDER = Path(__file__).with_name("trained_v1")
#: model_visible_sha256 of contract.json: the identity its training data carries.
FROZEN_SHA256 = "cd4c86aac2bc35e7ce3df9d6742f605eb865a79571b2a6123b75ed8bec27533d"
MESSAGE_LAYOUT = ("system(instructions); earlier turns as user(sentence) + assistant(answer_text); the current turn as "
                  "user(<state>working_state + turn_state</state> + sentence), then assistant(tool_calls) / tool(results)")
RENDER = "ollama qwen3.5 renderer (RENDERER qwen3.5, PARSER qwen3.5), think false"
#: The request fields the hash covers (contract.json request_shape).
REQUEST_FIELDS = ("max_tokens", "tool_choice", "reasoning_effort", "temperature", "top_p", "seed", "presence_penalty")
STATE_OPEN, STATE_CLOSE = "<state>", "</state>"


@lru_cache(maxsize=1)
def instructions() -> str:
    return (FOLDER / "system-prompt.txt").read_text(encoding="utf-8")


@lru_cache(maxsize=1)
def _tools_text() -> str:
    return (FOLDER / "tools.json").read_text(encoding="utf-8")


def frozen_tools() -> list[dict[str, Any]]:
    """tools.json: the tools in the OpenAI shape, as the model saw them in training."""
    return json.loads(_tools_text())


def tools(names: Sequence[str]) -> list[dict[str, Any]]:
    """ToolSchema entries of the offered tools as the model saw them: no description, the frozen parameters. A tool
    the form lacks is not offered, since the model never saw it."""
    frozen = {one["function"]["name"]: one["function"]["parameters"] for one in frozen_tools()}
    return [{"name": name, "description": "", "parameters": frozen[name]} for name in names if name in frozen]


def user_message(working: str, turn: str, sentence: str, *, older: str | None = None,
                 examples: str | None = None) -> str:
    """The current turn's user message: both state texts between the markers, then the sentence. What the form has
    no place for goes inside the block where the other layout says it: older turns in one line before the turn state
    (which says they are above), examples after it."""
    state = "\n\n".join([working, *([older] if older else []), turn, *([examples] if examples else [])])
    return f"{STATE_OPEN}\n{state}\n{STATE_CLOSE}\n\n{sentence}"


def _number(value: Any) -> Any:
    # 0.0 and 0 are one sampling value
    return int(value) if isinstance(value, float) and value.is_integer() else value


def model_visible_sha256(body: dict[str, Any]) -> str:
    """The hash of what a provider body shows the model, computed as the contract computes it: the system message,
    the tools and the request shape, with the form's message layout and renderer."""
    system = next((one.get("content") for one in body.get("messages") or [] if one.get("role") == "system"), None)
    seen = {"system_prompt": system, "tools": body.get("tools") or [],
            "request_shape": {key: _number(body.get(key)) for key in REQUEST_FIELDS},
            "message_layout": MESSAGE_LAYOUT, "render": RENDER}
    canonical = json.dumps(seen, sort_keys=True, separators=(",", ":"), ensure_ascii=False).encode("utf-8")
    return hashlib.sha256(canonical).hexdigest()
