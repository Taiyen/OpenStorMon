"""Recommended model per LLM provider for the AI Chat settings page; only providers with a measured profile get one."""

from __future__ import annotations

from typing import Any

from ..adapters.base import IMPLEMENTED_PROTOCOLS, PROTOCOL_OF, PROVIDER_KEYS
from ..adapters.profiles import PROFILES, profile_for

#: The tag of the answer (Nest's XbotRecommendedModels).
MODELS_CONTRACT = "agent.models/1"

#: provider -> (recommended model, reason)
RECOMMENDED: dict[str, tuple[str, str]] = {
    "openai": ("gpt-4.1", "the model the chat's per-turn limits were measured with"),
    "ollama": ("qwen3:32b", "the local model the chat is set up to run with"),
}


def _providers() -> list[str]:
    """The providers the chat speaks, in the order the settings page lists them."""
    return [key for key in PROVIDER_KEYS if PROTOCOL_OF.get(key) in IMPLEMENTED_PROTOCOLS]


def recommended_models() -> dict[str, Any]:
    """Schema-versioned payload: recommended models plus, per provider, its known models and recommendation (if any)."""
    providers = []
    models = []
    for provider in _providers():
        known = [str(one["model_match"]) for one in PROFILES if one.get("provider") == provider]
        chosen = RECOMMENDED.get(provider)
        recommended = chosen[0] if chosen is not None and profile_for(provider, chosen[0]) is not None else None
        providers.append({"provider": provider, "recommended": recommended, "models": known})
        if recommended is not None:
            models.append({"provider": provider, "model": recommended})
    return {"schema_version": MODELS_CONTRACT, "models": models, "providers": providers}


__all__ = ["MODELS_CONTRACT", "RECOMMENDED", "recommended_models"]
