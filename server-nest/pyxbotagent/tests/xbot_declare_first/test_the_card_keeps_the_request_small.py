"""The question card adds one tool, covers on compose_answer's drafts and one rule to a request, and nothing else:
every other tool goes out as before, the instructions without the switch are the same text, and the compact first
request with the card still fits a 64k offline model."""

from __future__ import annotations

import json

import pytest

from pyxbotagent.adapters import choose_model, fit
from pyxbotagent.agent import prompt
from pyxbotagent.agent.declared import DECLARE_TOOL, offered
from pyxbotagent.agent.prompt import COMPOSE_TOOL, chat_message
from pyxbotagent.agent.runner import body_of_model, default_registry, first_request
from pyxbotagent.compose import COMPOSED_KINDS
from pyxbotagent.core.tokens import estimate_tokens

from tests.adapters.test_request_fits_the_context import ollama

OFFLINE = "qwen3.5:9b-ctx64k"
OFFLINE_CONTEXT = 65_536
#: What the card may add to a request, as the careful estimate counts it (tool, covers and rule together).
MOST_ADDED_TOKENS = 3_500


@pytest.fixture(autouse=True)
def fresh_counts():
    fit.forget_counts()
    yield
    fit.forget_counts()


def _tools(profile: str) -> list[dict]:
    registry = default_registry()
    return prompt.tool_schemas(registry, prompt.offered_tools(registry), profile=profile)


@pytest.mark.parametrize("profile", ["full", "compact-v1"])
def test_the_card_adds_one_tool_and_covers_and_leaves_every_other_tool_as_it_was(profile):
    tools = _tools(profile)
    with_card = offered(tools, profile=profile)
    assert [one["name"] for one in with_card] == [one["name"] for one in tools][:-1] + [DECLARE_TOOL, COMPOSE_TOOL]
    assert with_card[:-2] == tools[:-1]
    compose_before, compose_after = tools[-1], with_card[-1]
    items = compose_after["parameters"]["properties"]["claims"]["items"]["properties"]
    assert set(items) - set(compose_before["parameters"]["properties"]["claims"]["items"]["properties"]) == {"covers"}
    assert items["covers"]["type"] == "array"
    declare = with_card[-2]
    assert declare["description"] == prompt.DECLARE_PURPOSE and declare["parameters"]["type"] == "object"
    added = estimate_tokens(json.dumps(with_card)) - estimate_tokens(json.dumps(tools))
    assert 0 < added + estimate_tokens(prompt.DECLARE_RULE) <= MOST_ADDED_TOKENS


def test_without_the_switch_the_instructions_are_the_same_text():
    assert prompt.instructions(COMPOSED_KINDS) == prompt.INSTRUCTIONS.format(kinds=", ".join(COMPOSED_KINDS))
    assert prompt.DECLARE_RULE not in prompt.instructions(COMPOSED_KINDS)
    assert prompt.DECLARE_RULE not in prompt.instructions(COMPOSED_KINDS, profile="compact-v1")
    for profile in ("full", "compact-v1"):
        said = prompt.instructions(COMPOSED_KINDS, profile=profile, declare_first=True)
        assert said == f"{prompt.instructions(COMPOSED_KINDS, profile=profile).rstrip()}\n{prompt.DECLARE_RULE}"


def test_the_compact_first_request_with_the_card_still_fits_a_64k_offline_model():
    choice = choose_model(ollama(OFFLINE))
    tools = offered(_tools("compact-v1"), profile="compact-v1")
    request = {**first_request(tools, choice), "messages": [
        chat_message("system", prompt.instructions(COMPOSED_KINDS, profile="compact-v1", declare_first=True),
                     cache_boundary=True), chat_message("user", "")]}
    needed = fit.needed(choice, fit.estimate(body_of_model(choice)(request)))
    assert needed + choice.limit("max_output_tokens") <= OFFLINE_CONTEXT
