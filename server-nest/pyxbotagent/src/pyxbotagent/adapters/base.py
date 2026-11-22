"""The common model-adapter shape (AdapterRequest/AdapterResponse) and how a turn's model is chosen from the NG
settings. OpenAI/DeepSeek/Ollama/vLLM speak the OpenAI chat-completions interface; Claude speaks Anthropic Messages;
WatsonX has no adapter yet. A dev-channel-only environment override can stand in for the settings."""

from __future__ import annotations

import os
from dataclasses import dataclass
from urllib.parse import urlsplit, urlunsplit
from typing import Any, Mapping, Protocol, runtime_checkable

from ..core.context import ModelConfig
from . import anthropic_profiles as claude
from .profiles import (PROFILES, REASONING_EFFORTS, carries_reasoning_effort, generic_profile, profile_for,
                       shape_of)

#: Labels the old settings page stored in place of a provider key.
PROVIDER_KEYS = ("openai", "ollama", "deepseek", "watsonx", claude.PROVIDER)
PROVIDER_LABELS = {"OpenAI": "openai", "Ollama (self-hosted)": "ollama", "DeepSeek": "deepseek", "WatsonX": "watsonx",
                   claude.LABEL: claude.PROVIDER}
#: vLLM has no key of its own in NG settings; it's entered as openai with its own server address.
PROTOCOL_OF = {"openai": "openai-chat-completions", "deepseek": "openai-chat-completions",
               "ollama": "openai-chat-completions", claude.PROVIDER: claude.PROTOCOL}
IMPLEMENTED_PROTOCOLS = ("openai-chat-completions", claude.PROTOCOL)
DEFAULT_ENDPOINTS = {
    "openai": "https://api.openai.com/v1/chat/completions",
    "deepseek": "https://api.deepseek.com/chat/completions",
    claude.PROVIDER: claude.DEFAULT_ENDPOINT,
}
PROVIDER_NAMES = {"openai": "OpenAI", "ollama": "Ollama", "deepseek": "DeepSeek", "watsonx": "WatsonX",
                  claude.PROVIDER: claude.LABEL}
OLLAMA_OPENAI_PATH = "/v1/chat/completions"

#: Honoured on the dev channel only.
OVERRIDE_VAR = "PYXBOT_AGENT_MODEL_OVERRIDE"
OVERRIDE_FIELDS = {
    "provider": "PYXBOT_AGENT_MODEL_PROVIDER",
    "model": "PYXBOT_AGENT_MODEL_MODEL",
    "endpoint": "PYXBOT_AGENT_MODEL_ENDPOINT",
    "api_key": "PYXBOT_AGENT_MODEL_API_KEY",
    "project_id": "PYXBOT_AGENT_MODEL_PROJECT_ID",
}
#: Lets a model be measured with thinking on and off without changing its profile; dev channel only.
REASONING_VAR = "PYXBOT_AGENT_MODEL_REASONING_EFFORT"


class AdapterError(Exception):
    """A model request failed (timeout/internal_error/unsupported); the message never quotes a key."""

    def __init__(self, code: str, message: str, *, status: int | None = None) -> None:
        super().__init__(message)
        self.code = code
        self.message = message
        self.status = status


class ModelUnusable(Exception):
    """The configured model cannot be used for this turn; the turn answers unavailable with this sentence."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


@runtime_checkable
class ChatAdapter(Protocol):
    """One provider behind the loop's single shape; raises AdapterError, never answers an error as a response."""

    def complete(self, request: dict[str, Any], *, timeout_s: float) -> dict[str, Any]:
        ...


@dataclass(frozen=True)
class ModelChoice:
    """The model of one turn: its configuration, the profile that covers it, the protocol and the address."""

    config: ModelConfig
    profile: dict[str, Any]
    protocol: str
    endpoint: str
    #: How much the model thinks when the dev channel's override says so; None leaves it to the request shape.
    reasoning_effort: str | None = None

    @property
    def profile_id(self) -> str:
        return str(self.profile["profile_id"])

    @property
    def shape(self) -> dict[str, Any]:
        """How requests to this model are worded (profiles.shape_of), with the override's thinking when it set one."""
        shape = shape_of(self.profile)
        if self.reasoning_effort is not None:
            shape["reasoning_effort"] = self.reasoning_effort
        return shape

    def limit(self, name: str) -> int:
        return int(self.profile["limits"][name])

    def summary(self) -> str:
        """How the run summary names the model."""
        said = f"{self.config.model} via {self.config.provider} ({self.config.source})"
        return said + (f", reasoning_effort {self.reasoning_effort}" if self.reasoning_effort is not None else "")


def _setting(environ: Mapping[str, str], name: str) -> str:
    return (environ.get(name) or "").strip()


def override_from_env(environ: Mapping[str, str] | None = None) -> ModelConfig | None:
    """The model configuration of the environment override, when PYXBOT_AGENT_MODEL_OVERRIDE=1 (else None)."""
    env = os.environ if environ is None else environ
    if _setting(env, OVERRIDE_VAR) != "1":
        return None
    values = {field: _setting(env, name) for field, name in OVERRIDE_FIELDS.items()}
    provider = values["provider"] or "openai"
    endpoint = values["endpoint"] or DEFAULT_ENDPOINTS.get(provider, "")
    if not values["model"] or not endpoint:
        raise ModelUnusable("unsupported", "The model override is on (PYXBOT_AGENT_MODEL_OVERRIDE=1) but "
                                           "PYXBOT_AGENT_MODEL_MODEL or PYXBOT_AGENT_MODEL_ENDPOINT is not set.")
    return ModelConfig(provider=provider, model=values["model"], endpoint=endpoint,
                       api_key=values["api_key"] or None, project_id=values["project_id"] or None, enabled=True,
                       source="env-override")


def reasoning_override(channel: str, environ: Mapping[str, str] | None = None) -> str | None:
    """PYXBOT_AGENT_MODEL_REASONING_EFFORT, read on the dev channel only while the model override is on."""
    env = os.environ if environ is None else environ
    if channel != "dev" or _setting(env, OVERRIDE_VAR) != "1":
        return None
    value = _setting(env, REASONING_VAR).lower()
    if not value:
        return None
    if value not in REASONING_EFFORTS:
        raise ModelUnusable("unsupported", f"{REASONING_VAR} holds '{value}', which is not a reasoning effort a "
                                           f"provider knows ({', '.join(REASONING_EFFORTS)}).")
    return value


def model_config_for(credentials_model: ModelConfig | None, channel: str,
                     environ: Mapping[str, str] | None = None) -> ModelConfig | None:
    """The configuration a turn runs with: the dev-channel override when it's on, else what Nest sent."""
    if channel == "dev":
        override = override_from_env(environ)
        if override is not None:
            return override
    return credentials_model


def _usable_providers() -> str:
    """The providers this version can speak to, as a sentence names them."""
    return ", ".join(PROVIDER_NAMES[key] for key in PROVIDER_KEYS if PROTOCOL_OF.get(key) in IMPLEMENTED_PROTOCOLS)


def endpoint_for(provider: str, configured: str) -> str:
    """LLM_ENDPOINT as given, or the provider's default; for Ollama, a bare server/api address is rewritten to its
    OpenAI-compatible path."""
    endpoint = (configured or "").strip() or DEFAULT_ENDPOINTS.get(provider, "")
    if provider != "ollama" or not endpoint:
        return endpoint
    parts = urlsplit(endpoint)
    path = parts.path.rstrip("/")
    if path in ("", "/api", "/api/chat", "/v1", OLLAMA_OPENAI_PATH):
        return urlunsplit((parts.scheme, parts.netloc, OLLAMA_OPENAI_PATH, parts.query, ""))
    return endpoint


def ollama_address(endpoint: str, path: str) -> str | None:
    """`path` on the Ollama server behind `endpoint`, or None if `endpoint` isn't that interface's own address."""
    parts = urlsplit(endpoint)
    own = parts.path.rstrip("/")
    if not own.endswith(OLLAMA_OPENAI_PATH):
        return None
    return urlunsplit((parts.scheme, parts.netloc, own[:-len(OLLAMA_OPENAI_PATH)] + path, "", ""))


def choose_model(config: ModelConfig | None, *, reasoning_effort: str | None = None) -> ModelChoice:
    """The model of a turn, or ModelUnusable with why not. `reasoning_effort` is the dev-channel override; a model
    whose request can't carry it is refused rather than silently measured without it."""
    if config is None:
        raise ModelUnusable("unsupported", "No chat model is configured for this installation (Settings, XBot AI "
                                           "Chat), so no model was asked.")
    if not config.enabled:
        raise ModelUnusable("unsupported", "The chat model is switched off in Settings (LLM_ENABLED), so no model "
                                           "was asked.")
    provider = config.provider
    if provider in PROVIDER_LABELS:
        raise ModelUnusable("unsupported", f"LLM_PROVIDER holds the label '{provider}' instead of the key "
                                           f"'{PROVIDER_LABELS[provider]}' - fix it in Settings.")
    if provider not in PROVIDER_KEYS:
        raise ModelUnusable("unsupported", f"LLM_PROVIDER holds '{provider}', which is not a provider key "
                                           f"({', '.join(PROVIDER_KEYS)}) - fix it in Settings.")
    protocol = PROTOCOL_OF.get(provider)
    if protocol is None or protocol not in IMPLEMENTED_PROTOCOLS:
        raise ModelUnusable("unsupported", f"The provider '{provider}' is not supported by this version of the "
                                           f"chat yet: {PROVIDER_NAMES.get(provider, provider)} speaks its own "
                                           f"interface, for which there is no adapter. The chat works with "
                                           f"{_usable_providers()} - choose one in Settings, XBot AI Chat.")
    profile = profile_for(provider, config.model) or generic_profile(provider, protocol)
    if profile is None:
        raise ModelUnusable("unsupported", f"No model profile covers the {provider} model '{config.model}'; this "
                                           f"version knows {_known_models(provider)}.")
    endpoint = endpoint_for(provider, config.endpoint)
    if not endpoint:
        raise ModelUnusable("unsupported", f"LLM_ENDPOINT is empty and the provider '{provider}' has no default "
                                           "address - set it in Settings.")
    if reasoning_effort is not None and not carries_reasoning_effort(profile):
        # a measurement would report a setting that never reached the model
        raise ModelUnusable("unsupported", f"{REASONING_VAR} holds '{reasoning_effort}', but a request to the "
                                           f"{PROVIDER_NAMES.get(provider, provider)} model '{config.model}' "
                                           "cannot carry reasoning_effort, so the model would not run with it. "
                                           f"Unset {REASONING_VAR} for this model; it is sent to models of OpenAI "
                                           "and Ollama.")
    return ModelChoice(config=config, profile=profile, protocol=protocol, endpoint=endpoint,
                       reasoning_effort=reasoning_effort)


def _known_models(provider: str) -> str:
    names = [str(one["model_match"]) for one in PROFILES if one["provider"] == provider]
    return ", ".join(names) if names else "no model of it"
