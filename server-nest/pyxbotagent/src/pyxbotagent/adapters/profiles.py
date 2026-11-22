"""Model profiles (model-profile.json): capabilities, per-turn limits, pricing and request shape per model. A model
without its own profile gets the careful generic one; the connection check finds out what it can actually do.
Per-turn limits are measured on GPT-4.1 only and marked "not measured" elsewhere."""

from __future__ import annotations

import copy
from typing import Any

from . import anthropic_profiles

AS_OF = "2026-09-25"

#: GPT-4.1's measured per-turn limits; used elsewhere as a starting value until measured.
_MEASURED_TURN = {
    "input_budget_tokens_per_turn": 64_000,
    "max_model_calls_per_turn": 8,
    "max_tool_calls_per_turn": 12,
    "turn_timeout_s": 90,
    "request_timeout_s": 30,
    "state_freshness_s": 900,
}

_OPENAI_PAGE = "https://developers.openai.com/api/docs/models/{model}"
_DEEPSEEK_PRICING = "https://api-docs.deepseek.com/quick_start/pricing"
_OLLAMA_LIBRARY = "https://ollama.com/library/{model}"


def _pricing(input_rate: float, cached_rate: float | None, output_rate: float, source: str) -> dict[str, Any]:
    return {"currency": "USD", "input_per_million": input_rate, "cached_input_per_million": cached_rate,
            "output_per_million": output_rate, "reasoning_per_million": None, "source": source, "as_of": AS_OF}


def _profile(profile_id: str, provider: str, model_match: str, *, context_tokens: int, max_output_tokens: int,
             thinking: bool, parallel: bool, json_schema: bool, prompt_cache: bool, temperature: float | None,
             pricing: dict[str, Any] | None, turn: dict[str, int] | None = None) -> dict[str, Any]:
    return {
        "profile_id": profile_id,
        "provider": provider,
        "protocol": "openai-chat-completions",
        "model_match": model_match,
        "capabilities": {
            "tool_calls": True,
            "parallel_tool_calls": parallel,
            "json_schema_output": json_schema,
            "streaming": True,
            "thinking": thinking,
            "prompt_cache": prompt_cache,
            "system_role": True,
        },
        "limits": {"context_tokens": context_tokens, "max_output_tokens": max_output_tokens,
                   **(turn or _MEASURED_TURN)},
        "pricing": pricing,
        "sampling": {"temperature": temperature, "seed": None},
        "verified": None,
    }


def _openai(profile_id: str, model: str, *, context_tokens: int, rates: tuple[float, float, float],
            reasoning: bool = False) -> dict[str, Any]:
    """An OpenAI model; a reasoning model takes no temperature and gets more output room for its reasoning."""
    source = f"{_OPENAI_PAGE.format(model=model)} (checked {AS_OF})"
    turn = {**_MEASURED_TURN, "request_timeout_s": 60} if reasoning else None
    return _profile(profile_id, "openai", model, context_tokens=context_tokens,
                    max_output_tokens=25_000 if reasoning else 2000, thinking=reasoning, parallel=True,
                    json_schema=True, prompt_cache=True, temperature=None if reasoning else 0,
                    pricing=_pricing(*rates, source=source), turn=turn)


P_GPT41 = _openai("P-GPT41", "gpt-4.1", context_tokens=1_047_576, rates=(2.0, 0.50, 8.0))
P_GPT41_MINI = _openai("P-GPT41-MINI", "gpt-4.1-mini", context_tokens=1_047_576, rates=(0.40, 0.10, 1.60))
P_GPT41_NANO = _openai("P-GPT41-NANO", "gpt-4.1-nano", context_tokens=1_047_576, rates=(0.10, 0.025, 0.40))
P_GPT4O = _openai("P-GPT4O", "gpt-4o", context_tokens=128_000, rates=(2.50, 1.25, 10.0))
P_GPT4O_MINI = _openai("P-GPT4O-MINI", "gpt-4o-mini", context_tokens=128_000, rates=(0.15, 0.075, 0.60))
P_GPT5 = _openai("P-GPT5", "gpt-5", context_tokens=400_000, rates=(1.25, 0.125, 10.0), reasoning=True)
P_GPT5_MINI = _openai("P-GPT5-MINI", "gpt-5-mini", context_tokens=400_000, rates=(0.25, 0.025, 2.0), reasoning=True)
P_GPT5_NANO = _openai("P-GPT5-NANO", "gpt-5-nano", context_tokens=400_000, rates=(0.05, 0.005, 0.40), reasoning=True)


def _deepseek(profile_id: str, model: str, rates: tuple[float, float, float], *, note: str = "") -> dict[str, Any]:
    """A DeepSeek model. Thinking is switched off (shape_of): in thinking mode it refuses a forced tool choice and
    needs every earlier turn's reasoning replayed, which the chat can't do. Prices are peak rates."""
    source = (f"{_DEEPSEEK_PRICING} (peak rates, off-peak is half; checked {AS_OF}){note}; thinking mode and tool "
              f"choice: https://api-docs.deepseek.com/guides/thinking_mode and "
              f"https://api-docs.deepseek.com/api/create-chat-completion")
    return _profile(profile_id, "deepseek", model, context_tokens=1_000_000, max_output_tokens=2000, thinking=False,
                    parallel=False, json_schema=False, prompt_cache=True, temperature=0,
                    pricing=_pricing(*rates, source=source))


P_DEEPSEEK_FLASH = _deepseek("P-DEEPSEEK-FLASH", "deepseek-flash", (0.30, 0.006, 1.20))
#: The older name DeepSeek still accepts; its requests are served by the same model as deepseek-flash.
P_DEEPSEEK_V4_FLASH = _deepseek("P-DEEPSEEK-V4-FLASH", "deepseek-v4-flash", (0.30, 0.006, 1.20),
                                note="; the name is served by DeepSeek-V4.1-Flash")
P_DEEPSEEK_V4_PRO = _deepseek("P-DEEPSEEK-V4-PRO", "deepseek-v4-pro", (1.32, 0.044, 3.96))

#: Model names a provider has announced the end of, with what to say when the connection check fails on them.
RETIRED_NAMES: dict[tuple[str, str], str] = {
    ("deepseek", "deepseek-chat"): "DeepSeek announced the end of the name 'deepseek-chat' for 2026-07-24; its "
                                   "current models are deepseek-flash and deepseek-v4-pro",
    ("deepseek", "deepseek-reasoner"): "DeepSeek announced the end of the name 'deepseek-reasoner' for 2026-07-24; "
                                       "its current models are deepseek-flash and deepseek-v4-pro",
}


#: The real context depends on the server's memory/settings, so the connection check reads it from the server.
_LOCAL_TURN = {**_MEASURED_TURN, "turn_timeout_s": 240, "request_timeout_s": 120}
LOCAL_PROVIDERS = frozenset({"ollama"})


def _ollama(profile_id: str, model: str, *, context_tokens: int, thinking: bool) -> dict[str, Any]:
    turn = {**_LOCAL_TURN, "input_budget_tokens_per_turn": min(64_000, context_tokens * 3 // 4)}
    return _profile(profile_id, "ollama", model, context_tokens=context_tokens,
                    max_output_tokens=8192 if thinking else 2000, thinking=thinking, parallel=False,
                    json_schema=False, prompt_cache=False, temperature=None, pricing=None, turn=turn)


P_OLLAMA_QWEN3 = _ollama("P-OLLAMA-QWEN3", "qwen3", context_tokens=40_000, thinking=True)
P_OLLAMA_GPT_OSS = _ollama("P-OLLAMA-GPT-OSS", "gpt-oss", context_tokens=128_000, thinking=True)
P_OLLAMA_LLAMA31 = _ollama("P-OLLAMA-LLAMA3.1", "llama3.1", context_tokens=128_000, thinking=False)
P_OLLAMA_LLAMA32 = _ollama("P-OLLAMA-LLAMA3.2", "llama3.2", context_tokens=128_000, thinking=False)
P_OLLAMA_LLAMA33 = _ollama("P-OLLAMA-LLAMA3.3", "llama3.3", context_tokens=128_000, thinking=False)
P_OLLAMA_MISTRAL = _ollama("P-OLLAMA-MISTRAL", "mistral", context_tokens=32_000, thinking=False)
P_OLLAMA_MISTRAL_SMALL32 = _ollama("P-OLLAMA-MISTRAL-SMALL3.2", "mistral-small3.2", context_tokens=128_000,
                                   thinking=False)
#: qwen3.5 needs its own profile: on Ollama the name before the colon is the model, and qwen3's doesn't cover it.
P_OLLAMA_QWEN35 = _ollama("P-OLLAMA-QWEN3.5", "qwen3.5", context_tokens=256_000, thinking=True)
P_OLLAMA_GEMMA4 = _ollama("P-OLLAMA-GEMMA4", "gemma4", context_tokens=128_000, thinking=True)
#: The model trained for this chat on the frozen form trained-v1 (training/contracts/trained-v1): asked with that
#: form (_SHAPE_OF_PROFILE), its sampling and output room, under the context it was measured with.
P_OLLAMA_XBOT_TRAINED_V1 = {
    **_ollama("P-OLLAMA-XBOT-TRAINED-V1", "xbot-trained-v1", context_tokens=65_536, thinking=True),
    "sampling": {"temperature": 0, "seed": 7, "top_p": 1, "presence_penalty": 1.5},
}
OLLAMA_SOURCES = {one["profile_id"]: _OLLAMA_LIBRARY.format(model=one["model_match"])
                  for one in (P_OLLAMA_QWEN3, P_OLLAMA_GPT_OSS, P_OLLAMA_LLAMA31, P_OLLAMA_LLAMA32, P_OLLAMA_LLAMA33,
                              P_OLLAMA_MISTRAL, P_OLLAMA_MISTRAL_SMALL32, P_OLLAMA_QWEN35, P_OLLAMA_GEMMA4)}


GENERIC_ID = "P-GENERIC"
GENERIC_PROTOCOLS = ("openai-chat-completions",)

#: For a model nobody has described: conservative limits, nothing assumed beyond calling tools. Not measured.
_GENERIC = _profile(GENERIC_ID, "openai", "*", context_tokens=32_768, max_output_tokens=4096, thinking=False,
                    parallel=False, json_schema=False, prompt_cache=False, temperature=None, pricing=None,
                    turn={"input_budget_tokens_per_turn": 24_000, "max_model_calls_per_turn": 6,
                          "max_tool_calls_per_turn": 8, "turn_timeout_s": 90, "request_timeout_s": 60,
                          "state_freshness_s": 900})

PROFILES: tuple[dict[str, Any], ...] = (
    P_GPT41, P_GPT41_MINI, P_GPT41_NANO, P_GPT4O, P_GPT4O_MINI, P_GPT5, P_GPT5_MINI, P_GPT5_NANO,
    P_DEEPSEEK_FLASH, P_DEEPSEEK_V4_FLASH, P_DEEPSEEK_V4_PRO,
    P_OLLAMA_QWEN3, P_OLLAMA_GPT_OSS, P_OLLAMA_LLAMA31, P_OLLAMA_LLAMA32, P_OLLAMA_LLAMA33, P_OLLAMA_MISTRAL,
    P_OLLAMA_MISTRAL_SMALL32, P_OLLAMA_QWEN35, P_OLLAMA_GEMMA4, P_OLLAMA_XBOT_TRAINED_V1,
) + tuple(anthropic_profiles.CLAUDE_PROFILES)
#: Our own published models: the same model whatever registry or namespace it was pulled from.
_ANY_SOURCE = frozenset({P_OLLAMA_XBOT_TRAINED_V1["profile_id"]})


#: How requests are worded per provider: token_field (output cap field), parallel_tool_calls, tool_choice
#: ("enforced"/"ignored"/"unknown" - the connection check finds out), extra fixed fields, reasoning_effort (None
#: leaves thinking as the model's default), strict_tools (kept off for OpenAI: measured slower and refused more
#: often than loose tool calls; DeepSeek only offers it on a different endpoint the chat doesn't use), and
#: plain_unions (Ollama drops oneOf and const from what the model sees, so they go as anyOf and one-value enums).
_SHAPE_OF_PROVIDER: dict[str, dict[str, Any]] = {
    "openai": {"token_field": "max_completion_tokens", "parallel_tool_calls": True, "tool_choice": "unknown",
               "extra": {}, "reasoning_effort": None, "strict_tools": False},
    "deepseek": {"token_field": "max_tokens", "parallel_tool_calls": False, "tool_choice": "enforced",
                 "extra": {"thinking": {"type": "disabled"}}, "strict_tools": False},
    "ollama": {"token_field": "max_tokens", "parallel_tool_calls": False, "tool_choice": "ignored", "extra": {},
               "reasoning_effort": None, "strict_tools": False, "plain_unions": True},
}
#: qwen3.5 is asked with thinking off (as fast and as correct without it); gemma4 keeps its own default (thinking
#: scored better). The trained model gets its frozen form (prompt_profile, already in the forms Ollama keeps) and is
#: asked after every turn to stay loaded (keep_alive), since its cold start costs ~20 s before the first token.
_SHAPE_OF_PROFILE: dict[str, dict[str, Any]] = {
    **{one["profile_id"]: {"tool_choice": "enforced"}
       for one in (P_GPT41_MINI, P_GPT41_NANO, P_GPT4O, P_GPT4O_MINI)},
    # GPT-5 left at its default (medium) thinking runs past the turn's time limits
    **{one["profile_id"]: {"tool_choice": "enforced", "reasoning_effort": "low"}
       for one in (P_GPT5, P_GPT5_MINI, P_GPT5_NANO)},
    "P-GPT41": {"tool_choice": "enforced", "token_field": "max_tokens"},
    "P-OLLAMA-QWEN3.5": {"reasoning_effort": "none"},
    "P-OLLAMA-GEMMA4": {"reasoning_effort": None},
    "P-OLLAMA-XBOT-TRAINED-V1": {"reasoning_effort": "none", "plain_unions": False, "prompt_profile": "trained-v1",
                                 "keep_alive": "30m"},
}
#: The values of reasoning_effort a provider of the OpenAI interface knows.
REASONING_EFFORTS = ("none", "minimal", "low", "medium", "high")


def shape_of(profile: dict[str, Any]) -> dict[str, Any]:
    """How requests to the model of this profile are worded (see _SHAPE_OF_PROVIDER)."""
    shape = copy.deepcopy(_SHAPE_OF_PROVIDER.get(str(profile.get("provider")), _SHAPE_OF_PROVIDER["openai"]))
    shape.update(copy.deepcopy(_SHAPE_OF_PROFILE.get(str(profile.get("profile_id")), {})))
    return shape


def carries_reasoning_effort(profile: dict[str, Any]) -> bool:
    """True when a request to the model of this profile can carry reasoning_effort: it is worded for the OpenAI
    interface (the Anthropic Messages API has no such field) and its shape has the key (see _SHAPE_OF_PROVIDER)."""
    return profile.get("protocol") == "openai-chat-completions" and "reasoning_effort" in shape_of(profile)


def matches(profile: dict[str, Any], model: str) -> bool:
    """True when `model` is the profile's model, or a dated snapshot of it (gpt-4.1-2025-04-14); on Ollama, the
    part before the tag's colon must match instead, for our own models after any registry or namespace."""
    stem = str(profile["model_match"])
    name = str(model or "").strip()
    if profile.get("provider") == "ollama":
        if profile.get("profile_id") in _ANY_SOURCE:
            name = name.rsplit("/", 1)[-1]
        return name.split(":", 1)[0] == stem
    if name == stem:
        return True
    if not name.startswith(stem + "-"):
        return False
    digits = name[len(stem) + 1:].replace("-", "")
    return len(digits) == 8 and digits.isdigit() and digits.startswith("20")


def profile_for(provider: str, model: str) -> dict[str, Any] | None:
    """A copy of the profile written for this provider's model, or None."""
    for profile in PROFILES:
        if profile["provider"] == provider and matches(profile, model):
            return copy.deepcopy(profile)
    return None


def generic_profile(provider: str, protocol: str) -> dict[str, Any] | None:
    """A copy of the generic profile, or None if the protocol has none; a local model gets the local time limits."""
    if protocol not in GENERIC_PROTOCOLS:
        return None
    profile = copy.deepcopy(_GENERIC)
    profile["provider"] = provider
    profile["protocol"] = protocol
    if provider in LOCAL_PROVIDERS:
        for limit in ("turn_timeout_s", "request_timeout_s"):
            profile["limits"][limit] = _LOCAL_TURN[limit]
    return profile


def is_generic(profile: dict[str, Any]) -> bool:
    return profile.get("profile_id") == GENERIC_ID


def is_local(profile: dict[str, Any]) -> bool:
    """True when the model runs on the installation's own server, and is slower than a hosted one."""
    return profile.get("provider") in LOCAL_PROVIDERS
