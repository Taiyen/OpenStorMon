"""The OpenAI chat completions adapter (mock transport, no network) and how a turn's model is chosen from settings.
Other providers and models are covered in tests/adapters."""

from __future__ import annotations

import json

import httpx
import pytest

from pyxbotagent.adapters import (P_GPT41, AdapterError, ModelUnusable, OpenAIChatAdapter, choose_model, model_config_for,
                            profile_for)
from pyxbotagent.agent.prompt import chat_message
from pyxbotagent.core import schemas
from pyxbotagent.core.context import ModelConfig

KEY = "sk-placeholder-0123456789abcdef"
ENDPOINT = "https://llm.invalid/custom/v1/chat/completions"


def config(**overrides) -> ModelConfig:
    fields = {"provider": "openai", "model": "gpt-4.1-2025-04-14", "endpoint": ENDPOINT, "api_key": KEY,
              "project_id": "proj-1", "enabled": True, "source": "ng-settings"}
    fields.update(overrides)
    return ModelConfig(**fields)


def request(tool_choice="required") -> dict:
    tools = [{"name": "search_objects", "description": "Find objects.",
              "parameters": {"type": "object", "properties": {"query": {"type": "string"}}, "required": ["query"]}}]
    messages = [
        chat_message("system", "rules", cache_boundary=True),
        chat_message("user", "CPU of app01?"),
        chat_message("assistant", None, tool_calls=[{"id": "call_1", "name": "search_objects",
                                                     "arguments": {"query": "app01"}}]),
        chat_message("tool", '{"tool": "search_objects"}', tool_call_id="call_1"),
    ]
    return {"profile_id": "P-GPT41", "messages": messages, "tools": tools, "tool_choice": tool_choice,
            "max_output_tokens": 2000, "stream": False, "metadata": {"thread_id": None, "turn_seq": 1, "call_no": 2}}


def completion(**message) -> dict:
    return {"id": "chatcmpl-1", "model": "gpt-4.1-2025-04-14",
            "choices": [{"index": 0, "finish_reason": "tool_calls", "message": {"role": "assistant", **message}}],
            "usage": {"prompt_tokens": 1200, "completion_tokens": 40,
                      "prompt_tokens_details": {"cached_tokens": 1024},
                      "completion_tokens_details": {"reasoning_tokens": 0}}}


def test_the_request_asks_for_a_tool_call_one_at_a_time():
    adapter = OpenAIChatAdapter(choose_model(config()))
    assert not schemas.errors(request(), "model-profile#/$defs/AdapterRequest")
    body = adapter.body_of(request())
    assert body["tool_choice"] == "required" and body["parallel_tool_calls"] is False
    assert body["temperature"] == 0 and body["max_tokens"] == 2000 and body["model"] == "gpt-4.1-2025-04-14"
    assert body["messages"][2]["tool_calls"][0]["function"] == {"name": "search_objects",
                                                                "arguments": '{"query": "app01"}'}
    assert body["messages"][3] == {"role": "tool", "content": '{"tool": "search_objects"}', "tool_call_id": "call_1"}
    forced = adapter.body_of(request({"name": "compose_answer"}))
    assert forced["tool_choice"] == {"type": "function", "function": {"name": "compose_answer"}}


def test_a_call_goes_to_the_address_as_given_and_comes_back_in_the_loops_shape():
    seen = {}

    def answer(req: httpx.Request) -> httpx.Response:
        seen["url"] = str(req.url)
        seen["headers"] = dict(req.headers)
        return httpx.Response(200, json=completion(content=None, tool_calls=[
            {"id": "call_7", "type": "function",
             "function": {"name": "search_objects", "arguments": '{"query": "db01"}'}},
            {"id": "call_8", "type": "function", "function": {"name": "search_objects", "arguments": "{not json"}},
        ]))

    adapter = OpenAIChatAdapter(choose_model(config()), transport=httpx.MockTransport(answer))
    response = adapter.complete(request(), timeout_s=30)
    assert not schemas.errors(response, "model-profile#/$defs/AdapterResponse")
    assert seen["url"] == ENDPOINT
    assert seen["headers"]["authorization"] == f"Bearer {KEY}" and seen["headers"]["openai-project"] == "proj-1"
    first, second = response["tool_calls"]
    assert first == {"id": "call_7", "name": "search_objects", "arguments": {"query": "db01"}, "arguments_valid": True}
    assert second["arguments"] == {} and second["arguments_valid"] is False
    assert response["finish_reason"] == "tool_calls" and response["model"] == "gpt-4.1-2025-04-14"
    assert response["usage"]["input_tokens"] == 1200 and response["usage"]["cached_input_tokens"] == 1024
    assert KEY not in json.dumps(response) and KEY not in repr(adapter)


def test_an_error_of_the_provider_never_repeats_its_message_or_the_key():
    def refuse(req: httpx.Request) -> httpx.Response:
        return httpx.Response(401, json={"error": {"message": f"Incorrect API key provided: {KEY}",
                                                   "type": "invalid_request_error", "code": "invalid_api_key"}})

    adapter = OpenAIChatAdapter(choose_model(config()), transport=httpx.MockTransport(refuse))
    with pytest.raises(AdapterError) as caught:
        adapter.complete(request(), timeout_s=30)
    assert caught.value.status == 401 and caught.value.code == "internal_error"
    assert "invalid_api_key" in caught.value.message and KEY not in caught.value.message


def test_a_provider_that_does_not_answer_in_time_is_a_timeout():
    def slow(req: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("slow", request=req)

    adapter = OpenAIChatAdapter(choose_model(config()), transport=httpx.MockTransport(slow))
    with pytest.raises(AdapterError) as caught:
        adapter.complete(request(), timeout_s=12)
    assert caught.value.code == "timeout"


def test_the_profile_matches_its_schema_and_its_model_only():
    assert not schemas.errors(P_GPT41, "model-profile#/$defs/ModelProfile")
    assert profile_for("openai", "gpt-4.1")["profile_id"] == "P-GPT41"
    assert profile_for("openai", "gpt-4.1-2025-04-14")["profile_id"] == "P-GPT41"
    assert profile_for("openai", "gpt-4.1-mini")["profile_id"] == "P-GPT41-MINI"
    assert profile_for("openai", "gpt-4.1-turbo") is None
    assert profile_for("deepseek", "gpt-4.1") is None


@pytest.mark.parametrize("overrides, said", [
    ({"provider": "OpenAI"}, "LLM_PROVIDER holds the label 'OpenAI' instead of the key 'openai'"),
    ({"provider": "Ollama (self-hosted)"}, "instead of the key 'ollama'"),
    ({"provider": "open-ai"}, "which is not a provider key"),
    ({"provider": "watsonx"}, "'watsonx' is not supported"),
    ({"enabled": False}, "switched off in Settings (LLM_ENABLED)"),
])
def test_a_model_that_cannot_be_used_is_refused_with_a_sentence(overrides, said):
    with pytest.raises(ModelUnusable) as caught:
        choose_model(config(**overrides))
    assert said in caught.value.message


def test_the_endpoint_is_used_as_given_and_the_protocol_follows_the_provider():
    choice = choose_model(config(endpoint="http://proxy.invalid:8080/whatever"))
    assert choice.endpoint == "http://proxy.invalid:8080/whatever"
    assert choice.protocol == "openai-chat-completions" and choice.profile_id == "P-GPT41"


def test_the_environment_override_applies_to_the_dev_channel_only():
    environ = {"PYXBOT_AGENT_MODEL_OVERRIDE": "1", "PYXBOT_AGENT_MODEL_MODEL": "gpt-4.1", "PYXBOT_AGENT_MODEL_API_KEY": KEY}
    sent = config()
    assert model_config_for(sent, "chat", environ) is sent
    assert model_config_for(sent, "mcp", environ) is sent
    override = model_config_for(sent, "dev", environ)
    assert override.source == "env-override" and override.model == "gpt-4.1"
    assert override.endpoint == "https://api.openai.com/v1/chat/completions"
    assert model_config_for(sent, "dev", {}) is sent


def test_no_offered_tool_has_a_condition_the_provider_refuses_at_the_top_of_its_parameters():
    from pyxbotagent.agent.prompt import TOP_LEVEL_REFUSED, offered_tools, tool_schemas
    from pyxbotagent.agent.runner import default_registry
    registry = default_registry()
    tools = tool_schemas(registry, offered_tools(registry))
    for tool in tools:
        assert tool["parameters"].get("type") == "object", tool["name"]
        assert not set(tool["parameters"]) & set(TOP_LEVEL_REFUSED), tool["name"]
    # a top-level condition is told in words instead, but the registry still checks the full schema
    from pyxbotagent.agent.prompt import provider_parameters
    parameters, said = provider_parameters({"type": "object", "properties": {"a": {"type": "string"},
                                                                             "b": {"type": "string"}},
                                            "anyOf": [{"required": ["a"]}, {"required": ["b"]}]})
    assert "anyOf" not in parameters and parameters["type"] == "object" and said
    assert "anyOf" not in registry.input_schema("read_properties")
