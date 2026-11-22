"""Model adapters: OpenAI-chat-completions and Anthropic-Messages, plus the connection check run once per model."""

from __future__ import annotations

from typing import Any, Callable

import httpx

from .anthropic import AnthropicMessagesAdapter
from .anthropic_profiles import PROTOCOL as ANTHROPIC_PROTOCOL
from .base import (AdapterError, ChatAdapter, ModelChoice, ModelUnusable, choose_model, model_config_for,
                   override_from_env)
from .openai_chat import OpenAIChatAdapter
from .profiles import P_GPT41, PROFILES, generic_profile, profile_for
from .scripted import ScriptedAdapter
from .verify import CACHE, VerificationCache, attach_check, verification_of

ADAPTERS: dict[str, Callable[..., Any]] = {
    "openai-chat-completions": OpenAIChatAdapter,
    ANTHROPIC_PROTOCOL: AnthropicMessagesAdapter,
}


def make_adapter(choice: ModelChoice, *, transport: httpx.BaseTransport | None = None,
                 cache: VerificationCache | None = None) -> ChatAdapter:
    """The adapter for the protocol of a chosen model, with the connection check in front of its first call."""
    make = ADAPTERS.get(choice.protocol)
    if make is None:
        raise ModelUnusable("unsupported", f"No adapter speaks {choice.protocol} in this version.")
    return attach_check(make(choice, transport=transport), choice, make, cache=cache or CACHE, transport=transport)


__all__ = [
    "ADAPTERS", "AdapterError", "AnthropicMessagesAdapter", "CACHE", "ChatAdapter", "ModelChoice", "ModelUnusable",
    "OpenAIChatAdapter", "P_GPT41", "PROFILES", "ScriptedAdapter", "VerificationCache", "choose_model",
    "generic_profile", "make_adapter", "model_config_for", "override_from_env", "profile_for", "verification_of",
]
