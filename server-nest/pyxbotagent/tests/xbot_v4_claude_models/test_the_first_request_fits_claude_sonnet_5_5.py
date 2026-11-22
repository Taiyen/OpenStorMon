"""The chat's first request fits Claude Sonnet 5.5's context and carries the instructions and tools Sonnet 5 gets."""

from __future__ import annotations

import pytest

from pyxbotagent.adapters import base as adapter_base
from pyxbotagent.adapters import fit
from pyxbotagent.adapters.anthropic import TOOL_RULE
from pyxbotagent.agent.prompt import chat_message, instructions, offered_tools, tool_schemas
from pyxbotagent.agent.runner import body_of_model, chat_request_tokens, default_registry, first_request
from pyxbotagent.compose import COMPOSED_KINDS

from .conftest import settings

PROFILES = ("full", "compact-v1")


def first_body(model: str, profile: str) -> dict:
    choice = adapter_base.choose_model(settings(model))
    registry = default_registry()
    tools = tool_schemas(registry, offered_tools(registry), profile=profile)
    request = {**first_request(tools, choice),
               "messages": [chat_message("system", instructions(COMPOSED_KINDS, profile=profile), cache_boundary=True),
                            chat_message("user", "")]}
    return body_of_model(choice)(request)


@pytest.mark.parametrize("profile", PROFILES)
def test_the_first_request_and_the_answer_fit_the_context(profile):
    fit.forget_counts()
    choice = adapter_base.choose_model(settings())
    registry = default_registry()
    tools = tool_schemas(registry, offered_tools(registry), profile=profile)
    needed = chat_request_tokens(choice, tools, profile=profile)
    output = choice.limit("max_output_tokens")
    assert 0 < needed and needed + output <= choice.limit("context_tokens")
    fit.check(choice, first_body("claude-sonnet-5-5", profile), output_tokens=output)


@pytest.mark.parametrize("profile", PROFILES)
def test_the_instructions_and_tools_are_the_ones_sonnet_5_gets(profile):
    new, old = first_body("claude-sonnet-5-5", profile), first_body("claude-sonnet-5", profile)
    assert new["tools"] == old["tools"] and new["messages"] == old["messages"]
    said = [one["text"] for one in new["system"] if one["text"] != TOOL_RULE]
    assert said == [one["text"] for one in old["system"]]
    assert new["system"][0]["text"] == instructions(COMPOSED_KINDS, profile=profile)


def test_the_compact_profile_stays_the_smaller_request():
    full, compact = first_body("claude-sonnet-5-5", "full"), first_body("claude-sonnet-5-5", "compact-v1")
    assert fit.estimate(compact) < fit.estimate(full)
