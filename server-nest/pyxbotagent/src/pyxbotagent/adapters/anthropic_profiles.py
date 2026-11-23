"""Claude model profiles for the Anthropic Messages API. No import from the rest of adapters, to avoid a cycle with
base.py/profiles.py. Per-turn limits are carried over from GPT-4.1 measurements, not yet verified on Claude."""

from __future__ import annotations

from typing import Any

PROVIDER = "anthropic"
LABEL = "Anthropic (Claude)"
PROTOCOL = "anthropic-messages"
DEFAULT_ENDPOINT = "https://api.anthropic.com/v1/messages"

#: Carried over from GPT-4.1's measured limits; not yet measured on Claude.
_TURN_LIMITS: dict[str, int] = {
    "input_budget_tokens_per_turn": 64_000,
    "max_model_calls_per_turn": 8,
    "max_tool_calls_per_turn": 12,
    "turn_timeout_s": 90,
    "request_timeout_s": 30,
    "state_freshness_s": 900,
}

#: Thinking counts against this ceiling, so GPT-4.1's 2 000 tokens would cut a thinking model off. Not measured.
_THINKING_CALL_OUTPUT = 16_000


def _profile(profile_id: str, model_match: str, *, context_tokens: int, max_output_tokens: int, thinking: bool,
             temperature: float | None, input_rate: float, cached_rate: float, output_rate: float,
             page: str, as_of: str = "2026-09-25") -> dict[str, Any]:
    return {
        "profile_id": profile_id,
        "provider": PROVIDER,
        "protocol": PROTOCOL,
        "model_match": model_match,
        "capabilities": {
            "tool_calls": True,
            "parallel_tool_calls": True,
            # strict tool use exists, but this adapter does not ask for it: the loop checks the arguments itself
            "json_schema_output": False,
            "streaming": True,
            "thinking": thinking,
            "prompt_cache": True,
            "system_role": True,
        },
        "limits": {"context_tokens": context_tokens, "max_output_tokens": max_output_tokens, **_TURN_LIMITS},
        "pricing": {
            "currency": "USD",
            "input_per_million": input_rate,
            "cached_input_per_million": cached_rate,
            "output_per_million": output_rate,
            # thinking is billed as output and reported inside output_tokens
            "reasoning_per_million": None,
            "source": f"{page} and https://platform.claude.com/docs/en/about-claude/models/overview, checked "
                      f"{as_of}; writing to the cache costs 1.25x the input rate, which this pricing cannot "
                      "say, so the tokens written to the cache are charged at the input rate",
            "as_of": as_of,
        },
        "sampling": {"temperature": temperature, "seed": None},
        "verified": None,
    }


P_CLAUDE_OPUS_55 = _profile(
    "P-CLAUDE-OPUS-5-5", "claude-opus-5-5", context_tokens=1_000_000, max_output_tokens=_THINKING_CALL_OUTPUT,
    thinking=True, temperature=None, input_rate=4.0, cached_rate=0.20, output_rate=20.0,
    page="https://platform.claude.com/docs/en/models/opus-5-5/overview")

P_CLAUDE_SONNET_5 = _profile(
    "P-CLAUDE-SONNET-5", "claude-sonnet-5", context_tokens=1_000_000, max_output_tokens=_THINKING_CALL_OUTPUT,
    thinking=True, temperature=None, input_rate=2.0, cached_rate=0.20, output_rate=10.0,
    page="https://platform.claude.com/docs/en/models/sonnet-5/overview")

P_CLAUDE_HAIKU_45 = _profile(
    "P-CLAUDE-HAIKU-4-5", "claude-haiku-4-5", context_tokens=200_000, max_output_tokens=2000,
    thinking=False, temperature=0, input_rate=1.0, cached_rate=0.10, output_rate=5.0,
    page="https://platform.claude.com/docs/en/models/haiku-4-5/overview")

#: Refuses a forced tool choice and a non-default temperature; thinks adaptively unless told otherwise.
P_CLAUDE_SONNET_55 = _profile(
    "P-CLAUDE-SONNET-5-5", "claude-sonnet-5-5", context_tokens=1_000_000, max_output_tokens=_THINKING_CALL_OUTPUT,
    thinking=True, temperature=None, input_rate=2.0, cached_rate=0.20, output_rate=10.0,
    page="https://platform.claude.com/docs/en/models/sonnet-5-5/overview, "
         "https://platform.claude.com/docs/en/models/sonnet-5-5/whats-new-sonnet-5-5, "
         "https://platform.claude.com/docs/en/about-claude/pricing, "
         "https://platform.claude.com/docs/en/build-with-claude/effort",
    as_of="2026-10-03")

CLAUDE_PROFILES: tuple[dict[str, Any], ...] = (P_CLAUDE_OPUS_55, P_CLAUDE_SONNET_55, P_CLAUDE_SONNET_5,
                                               P_CLAUDE_HAIKU_45)

#: Effort is not measured; "medium" is picked to keep thinking inside a 30 s request.
MESSAGES_OPTIONS: dict[str, dict[str, Any]] = {
    "P-CLAUDE-OPUS-5-5": {"forced_tool_choice": False, "effort": "medium"},
    "P-CLAUDE-SONNET-5-5": {"forced_tool_choice": False, "effort": "medium"},
    "P-CLAUDE-SONNET-5": {"forced_tool_choice": True, "effort": "medium"},
    "P-CLAUDE-HAIKU-4-5": {"forced_tool_choice": True, "effort": None},
}

#: For a profile this table does not know: no forced tool choice (auto is accepted by every model) and no effort.
UNKNOWN_OPTIONS: dict[str, Any] = {"forced_tool_choice": False, "effort": None}


def messages_options(profile_id: str) -> dict[str, Any]:
    """The Messages API options of a profile."""
    return dict(MESSAGES_OPTIONS.get(profile_id, UNKNOWN_OPTIONS))
