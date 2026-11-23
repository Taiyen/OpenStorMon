"""aggregate_related is offered in both profiles with its purpose, and keeps the first request small."""

from __future__ import annotations

from pyxbotagent.adapters import choose_model
from pyxbotagent.agent import prompt
from pyxbotagent.agent.runner import chat_request_tokens, default_registry
from pyxbotagent.core.context import ModelConfig

OFFLINE = ModelConfig(provider="ollama", model="qwen3.5:9b-ctx64k",
                      endpoint="http://ollama.invalid:11434/v1/chat/completions", api_key=None, project_id=None,
                      enabled=True, source="ng-settings")

#: The most the tool may add to the first request, by the same estimate the context check uses.
MOST_ADDED_TOKENS = 2_500


def test_aggregate_related_is_offered_in_both_profiles_and_says_what_it_computes():
    registry = default_registry()
    names = prompt.offered_tools(registry)
    assert "aggregate_related" in names
    for profile in ("full", "compact-v1"):
        [one] = [tool for tool in prompt.tool_schemas(registry, names, profile=profile)
                 if tool["name"] == "aggregate_related"]
        assert "One figure per parent" in one["description"] and "Backs claims: count, ranking." in one["description"]
    assert "only maps that disagree are asked about" in prompt.tool_description("relations")


def test_the_tool_adds_less_than_its_budget_to_the_first_request():
    registry = default_registry()
    names = prompt.offered_tools(registry)
    choice = choose_model(OFFLINE)
    full = chat_request_tokens(choice, prompt.tool_schemas(registry, names), None)
    without = chat_request_tokens(choice, prompt.tool_schemas(
        registry, [name for name in names if name != "aggregate_related"]), None)
    assert 0 < full - without < MOST_ADDED_TOKENS, full - without
