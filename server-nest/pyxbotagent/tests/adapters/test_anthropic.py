"""Anthropic Messages adapter tests, over a mock transport (no network). Every key, address and id is a
placeholder."""

from __future__ import annotations

import copy
import hashlib
import json

import httpx
import pytest

from pyxbotagent.adapters import base as adapter_base
from pyxbotagent.adapters.anthropic import (API_VERSION, NO_TOOL_CALL, TOOL_RULE, AnthropicMessagesAdapter,
                                      named_tool_missed, named_tool_reminder, not_run, parse_response)
from pyxbotagent.adapters.anthropic_profiles import (CLAUDE_PROFILES, DEFAULT_ENDPOINT, LABEL, P_CLAUDE_HAIKU_45,
                                               P_CLAUDE_OPUS_55, P_CLAUDE_SONNET_5, P_CLAUDE_SONNET_55, PROTOCOL,
                                               PROVIDER, messages_options)
from pyxbotagent.adapters.base import AdapterError, ModelChoice, ModelUnusable
from pyxbotagent.adapters.profiles import matches
from pyxbotagent.agent.prompt import chat_message
from pyxbotagent.core import schemas
from pyxbotagent.core.context import ModelConfig

KEY = "placeholder-model-key-0123456789abcdef"
ENDPOINT = "https://llm.invalid/anthropic/v1/messages"
EPHEMERAL = {"type": "ephemeral"}

TOOLS = [
    {"name": "search_objects", "description": "Find objects.",
     "parameters": {"type": "object", "properties": {"query": {"type": "string"}}, "required": ["query"]}},
    {"name": "compose_answer", "description": "End the turn.",
     "parameters": {"type": "object", "properties": {"claims": {"type": "array"}}, "required": ["claims"]}},
]


def choice_for(profile: dict, **overrides) -> ModelChoice:
    fields = {"provider": PROVIDER, "model": profile["model_match"], "endpoint": ENDPOINT, "api_key": KEY,
              "project_id": None, "enabled": True, "source": "ng-settings"}
    fields.update(overrides)
    return ModelChoice(config=ModelConfig(**fields), profile=copy.deepcopy(profile), protocol=PROTOCOL,
                       endpoint=fields["endpoint"])


def opening() -> list[dict]:
    return [
        chat_message("system", "rules", cache_boundary=True),
        chat_message("system", "working state"),
        chat_message("user", "Which VMs run on cluster-a?"),
        chat_message("assistant", "app01 and app02."),
        chat_message("system", "state of this turn"),
        chat_message("user", "CPU of app01?"),
    ]


def request(messages: list[dict], tool_choice="required", *, profile_id: str = "P-CLAUDE-OPUS-5-5",
            max_output_tokens: int = 16_000) -> dict:
    return {"profile_id": profile_id, "messages": messages, "tools": TOOLS, "tool_choice": tool_choice,
            "max_output_tokens": max_output_tokens, "stream": False,
            "metadata": {"thread_id": None, "turn_seq": 1, "call_no": 1}}


def answer(*content: dict, stop_reason: str = "tool_use", model: str = "claude-opus-5-5", **extra) -> dict:
    return {"id": "msg_placeholder", "type": "message", "role": "assistant", "model": model,
            "content": list(content), "stop_reason": stop_reason, "stop_sequence": None,
            "usage": {"input_tokens": 120, "cache_creation_input_tokens": 300, "cache_read_input_tokens": 9000,
                      "output_tokens": 45}, **extra}


def tool_use(name: str, arguments: dict, call_id: str = "toolu_01") -> dict:
    return {"type": "tool_use", "id": call_id, "name": name, "input": arguments}


def thinking(signature: str = "sig-placeholder-1") -> dict:
    return {"type": "thinking", "thinking": "", "signature": signature}


def texts(system: list[dict]) -> list[str]:
    return [one["text"] for one in system]


def test_every_system_message_goes_into_the_system_and_one_tool_call_is_asked_for():
    adapter = AnthropicMessagesAdapter(choice_for(P_CLAUDE_SONNET_5))
    sent = request(opening(), profile_id="P-CLAUDE-SONNET-5")
    assert not schemas.errors(sent, "model-profile#/$defs/AdapterRequest")
    body = adapter.body_of(sent)
    assert texts(body["system"]) == ["rules", "working state", "state of this turn"]
    assert body["system"][0]["cache_control"] == EPHEMERAL
    assert all("cache_control" not in one for one in body["system"][1:])
    assert body["messages"] == [
        {"role": "user", "content": [{"type": "text", "text": "Which VMs run on cluster-a?"}]},
        {"role": "assistant", "content": [{"type": "text", "text": "app01 and app02."}]},
        {"role": "user", "content": [{"type": "text", "text": "CPU of app01?"}]},
    ]
    assert body["tools"][0] == {"name": "search_objects", "description": "Find objects.",
                                "input_schema": TOOLS[0]["parameters"]}
    assert body["tool_choice"] == {"type": "any", "disable_parallel_tool_use": True}
    assert body["cache_control"] == EPHEMERAL and body["output_config"] == {"effort": "medium"}
    assert body["model"] == "claude-sonnet-5" and body["max_tokens"] == 16_000
    # Sonnet 5 refuses a temperature and thinks on its own; nothing asks for either
    assert "temperature" not in body and "thinking" not in body
    assert TOOL_RULE not in json.dumps(body)
    named = adapter.body_of(request(opening(), {"name": "compose_answer"}, profile_id="P-CLAUDE-SONNET-5"))
    assert named["tool_choice"] == {"type": "tool", "name": "compose_answer", "disable_parallel_tool_use": True}
    assert "Call compose_answer" not in json.dumps(named)
    assert KEY not in json.dumps(body) and KEY not in json.dumps(named)


def test_haiku_runs_at_temperature_zero_without_effort():
    body = AnthropicMessagesAdapter(choice_for(P_CLAUDE_HAIKU_45)).body_of(
        request(opening(), profile_id="P-CLAUDE-HAIKU-4-5", max_output_tokens=2000))
    assert body["temperature"] == 0 and "output_config" not in body and body["max_tokens"] == 2000
    assert body["tool_choice"] == {"type": "any", "disable_parallel_tool_use": True}


@pytest.mark.parametrize("profile", [P_CLAUDE_OPUS_55, P_CLAUDE_SONNET_55])
def test_a_model_that_cannot_be_forced_gets_auto_and_the_rule_inside_the_cached_prefix(profile):
    adapter = AnthropicMessagesAdapter(choice_for(profile))
    body = adapter.body_of(request(opening(), profile_id=profile["profile_id"]))
    assert body["tool_choice"] == {"type": "auto", "disable_parallel_tool_use": True}
    assert texts(body["system"]) == ["rules", TOOL_RULE, "working state", "state of this turn"]
    assert "cache_control" not in body["system"][0] and body["system"][1]["cache_control"] == EPHEMERAL
    assert "temperature" not in body


def test_tool_results_come_first_and_a_named_tool_is_said_once_and_stays_where_it_was_put():
    adapter = AnthropicMessagesAdapter(choice_for(P_CLAUDE_OPUS_55))
    messages = opening() + [
        chat_message("assistant", None, tool_calls=[{"id": "toolu_01", "name": "search_objects",
                                                     "arguments": {"query": "app01"}}]),
        chat_message("tool", '{"tool": "search_objects"}', tool_call_id="toolu_01"),
    ]
    first = adapter.body_of(request(messages, {"name": "compose_answer"}))
    assert first["messages"][-2] == {"role": "assistant", "content": [
        {"type": "tool_use", "id": "toolu_01", "name": "search_objects", "input": {"query": "app01"}}]}
    assert first["messages"][-1] == {"role": "user", "content": [
        {"type": "tool_result", "tool_use_id": "toolu_01", "content": '{"tool": "search_objects"}'},
        {"type": "text", "text": named_tool_reminder("compose_answer")}]}
    # the model was told to fix its drafts and gets one more call: the conversation only grows at its end
    messages += [
        chat_message("assistant", None, tool_calls=[{"id": "toolu_02", "name": "compose_answer",
                                                     "arguments": {"claims": []}}]),
        chat_message("tool", "compose_answer refused (malformed_request): fix the drafts", tool_call_id="toolu_02"),
    ]
    second = adapter.body_of(request(messages, "required"))
    assert second["system"] == first["system"]
    assert second["messages"][:len(first["messages"])] == first["messages"]
    assert second["messages"][-1] == {"role": "user", "content": [
        {"type": "tool_result", "tool_use_id": "toolu_02",
         "content": "compose_answer refused (malformed_request): fix the drafts"}]}
    assert json.dumps(second).count(named_tool_reminder("compose_answer")) == 1


def test_a_call_goes_to_the_address_as_given_and_comes_back_in_the_loops_shape():
    seen = {}

    def reply(req: httpx.Request) -> httpx.Response:
        seen["url"], seen["headers"], seen["body"] = str(req.url), dict(req.headers), req.content.decode()
        return httpx.Response(200, json=answer({"type": "text", "text": "Looking app01 up."},
                                               tool_use("search_objects", {"query": "app01"})))

    adapter = AnthropicMessagesAdapter(choice_for(P_CLAUDE_OPUS_55), transport=httpx.MockTransport(reply))
    response = adapter.complete(request(opening()), timeout_s=30)
    assert not schemas.errors(response, "model-profile#/$defs/AdapterResponse")
    assert seen["url"] == ENDPOINT
    assert seen["headers"]["x-api-key"] == KEY and seen["headers"]["anthropic-version"] == API_VERSION == "2023-06-01"
    assert "authorization" not in seen["headers"] and KEY not in seen["body"]
    assert response["tool_calls"] == [{"id": "toolu_01", "name": "search_objects", "arguments": {"query": "app01"},
                                       "arguments_valid": True}]
    assert response["content"] == "Looking app01 up." and response["finish_reason"] == "tool_calls"
    assert response["model"] == "claude-opus-5-5"
    usage = response["usage"]
    assert usage["input_tokens"] == 120 + 300 + 9000 and usage["cached_input_tokens"] == 9000
    assert usage["output_tokens"] == 45 and usage["reasoning_tokens"] is None
    assert usage["models_seen"] == ["claude-opus-5-5"]
    assert response["provider_extra"] == {"cache_creation_input_tokens": 300}
    assert KEY not in json.dumps(response) and KEY not in repr(adapter)


def test_thinking_goes_back_exactly_as_it_came():
    blocks = [thinking(), {"type": "text", "text": "Reading app01."}, thinking("sig-placeholder-2"),
              tool_use("search_objects", {"query": "app01"})]
    response = parse_response(answer(*blocks), configured_model="claude-opus-5-5", latency_ms=5)
    assert response["provider_extra"]["content_blocks"] == blocks
    # the loop keeps the answer as one assistant message and answers its call
    messages = opening() + [
        chat_message("assistant", response["content"], provider_extra=response["provider_extra"],
                     tool_calls=[{"id": one["id"], "name": one["name"], "arguments": one["arguments"]}
                                 for one in response["tool_calls"]]),
        chat_message("tool", '{"rows": []}', tool_call_id="toolu_01"),
    ]
    body = AnthropicMessagesAdapter(choice_for(P_CLAUDE_OPUS_55)).body_of(request(messages))
    assert body["messages"][-2] == {"role": "assistant", "content": blocks}
    assert body["messages"][-1]["content"][0]["type"] == "tool_result"


@pytest.mark.parametrize("content, stop, finish, calls_valid", [
    ([{"type": "text", "text": "Done."}], "end_turn", "stop", []),
    ([{"type": "text", "text": "Done."}], "stop_sequence", "stop", []),
    ([tool_use("search_objects", {"query": "app"})], "max_tokens", "length", [False]),
    ([{"type": "text", "text": "..."}], "model_context_window_exceeded", "length", []),
    ([], "pause_turn", "error", []),
])
def test_why_the_model_stopped(content, stop, finish, calls_valid):
    response = parse_response(answer(*content, stop_reason=stop), configured_model="claude-sonnet-5", latency_ms=1)
    assert not schemas.errors(response, "model-profile#/$defs/AdapterResponse")
    assert response["finish_reason"] == finish
    assert [one["arguments_valid"] for one in response["tool_calls"]] == calls_valid


def test_a_refusal_is_a_content_filter_with_the_providers_details():
    details = {"type": "refusal", "category": "cyber", "explanation": None}
    response = parse_response(answer(stop_reason="refusal", stop_details=details), configured_model="claude-opus-5-5",
                              latency_ms=1)
    assert response["finish_reason"] == "content_filter" and response["tool_calls"] == []
    assert response["content"] is None
    assert response["provider_extra"]["stop_reason"] == "refusal"
    assert response["provider_extra"]["stop_details"] == details


def scripted(*answers: dict) -> tuple[httpx.MockTransport, list[dict]]:
    """A transport that answers the requests in order and keeps the bodies it got."""
    bodies: list[dict] = []

    def reply(req: httpx.Request) -> httpx.Response:
        bodies.append(json.loads(req.content))
        return httpx.Response(200, json=answers[len(bodies) - 1])

    return httpx.MockTransport(reply), bodies


def test_a_text_only_answer_is_asked_once_more_and_the_exchange_stays_in_the_conversation():
    said = [thinking("sig-text"), {"type": "text", "text": "app01 runs at 25 %."}]
    transport, bodies = scripted(answer(*said, stop_reason="end_turn"),
                                 answer(thinking("sig-call"), tool_use("search_objects", {"query": "app01"})))
    adapter = AnthropicMessagesAdapter(choice_for(P_CLAUDE_OPUS_55), transport=transport)
    messages = opening()
    response = adapter.complete(request(messages), timeout_s=30)
    assert [one["name"] for one in response["tool_calls"]] == ["search_objects"]
    assert response["usage"]["model_calls"] == 2 and response["usage"]["output_tokens"] == 90
    assert not schemas.errors(response, "model-profile#/$defs/AdapterResponse")
    assert bodies[1]["messages"][:len(bodies[0]["messages"])] == bodies[0]["messages"]
    assert bodies[1]["messages"][-2:] == [{"role": "assistant", "content": said},
                                          {"role": "user", "content": [{"type": "text", "text": NO_TOOL_CALL}]}]
    # the loop goes on with the call it got; the exchange it never saw stays where the model saw it
    call = {"id": "toolu_01", "name": "search_objects", "arguments": {"query": "app01"}}
    messages += [chat_message("assistant", response["content"], provider_extra=response["provider_extra"],
                              tool_calls=[call]),
                 chat_message("tool", '{"rows": []}', tool_call_id="toolu_01")]
    later = adapter.body_of(request(messages))
    assert later["messages"][:len(bodies[1]["messages"])] == bodies[1]["messages"]
    assert later["messages"][-2]["content"] == [thinking("sig-call"), tool_use("search_objects", {"query": "app01"})]


def test_a_second_text_only_answer_ends_the_turn_and_leaves_the_conversation_as_the_loop_knows_it():
    transport, bodies = scripted(answer({"type": "text", "text": "Hello."}, stop_reason="end_turn"),
                                 answer({"type": "text", "text": "Hello again."}, stop_reason="end_turn"))
    adapter = AnthropicMessagesAdapter(choice_for(P_CLAUDE_OPUS_55), transport=transport)
    response = adapter.complete(request(opening()), timeout_s=30)
    assert response["tool_calls"] == [] and response["content"] == "Hello."
    assert response["usage"]["model_calls"] == 2 and len(bodies) == 2
    assert NO_TOOL_CALL not in json.dumps(adapter.body_of(request(opening())))


def test_a_call_of_another_tool_where_one_was_named_is_answered_as_not_run_and_asked_once_more():
    other = [tool_use("search_objects", {"query": "app02"}, "toolu_x")]
    named = tool_use("compose_answer", {"claims": []}, "toolu_y")
    transport, bodies = scripted(answer(*other), answer(named))
    adapter = AnthropicMessagesAdapter(choice_for(P_CLAUDE_OPUS_55), transport=transport)
    response = adapter.complete(request(opening(), {"name": "compose_answer"}), timeout_s=30)
    assert [one["name"] for one in response["tool_calls"]] == ["compose_answer"]
    assert bodies[1]["messages"][-2:] == [
        {"role": "assistant", "content": other},
        {"role": "user", "content": [
            {"type": "tool_result", "tool_use_id": "toolu_x", "content": not_run("compose_answer"), "is_error": True},
            {"type": "text", "text": named_tool_missed("compose_answer")}]}]
    # the sentence naming the tool was already there, after the person's sentence
    assert bodies[0]["messages"][-1]["content"][-1] == {"type": "text", "text": named_tool_reminder("compose_answer")}


@pytest.mark.parametrize("profile, timeout_s", [(P_CLAUDE_SONNET_5, 30), (P_CLAUDE_OPUS_55, 3)])
def test_no_second_ask_for_a_model_that_was_forced_or_without_the_time_for_it(profile, timeout_s):
    transport, bodies = scripted(answer({"type": "text", "text": "Hello."}, stop_reason="end_turn"))
    adapter = AnthropicMessagesAdapter(choice_for(profile), transport=transport)
    response = adapter.complete(request(opening(), profile_id=profile["profile_id"]), timeout_s=timeout_s)
    assert response["tool_calls"] == [] and response["finish_reason"] == "stop" and len(bodies) == 1


@pytest.mark.parametrize("status, kind", [(401, "authentication_error"), (400, "invalid_request_error"),
                                          (429, "rate_limit_error"), (529, "overloaded_error")])
def test_an_error_never_repeats_its_message_or_the_key(status, kind):
    def refuse(req: httpx.Request) -> httpx.Response:
        return httpx.Response(status, json={"type": "error", "request_id": "req_placeholder", "error": {
            "type": kind, "message": f"invalid x-api-key: {req.headers['x-api-key']}"}})

    adapter = AnthropicMessagesAdapter(choice_for(P_CLAUDE_SONNET_5), transport=httpx.MockTransport(refuse))
    with pytest.raises(AdapterError) as caught:
        adapter.complete(request(opening(), profile_id="P-CLAUDE-SONNET-5"), timeout_s=30)
    assert caught.value.code == "internal_error" and caught.value.status == status
    assert kind in caught.value.message and KEY not in caught.value.message and KEY not in str(caught.value)


@pytest.mark.parametrize("reply, said", [
    (httpx.Response(200, text="<html>gateway</html>"), "not JSON"),
    (httpx.Response(200, json={"type": "message", "model": "claude-opus-5-5"}), "without a message"),
    (httpx.Response(502, text="bad gateway"), "answered 502"),
])
def test_an_answer_that_is_not_a_message_is_an_error(reply, said):
    adapter = AnthropicMessagesAdapter(choice_for(P_CLAUDE_OPUS_55), transport=httpx.MockTransport(lambda req: reply))
    with pytest.raises(AdapterError) as caught:
        adapter.complete(request(opening()), timeout_s=30)
    assert caught.value.code == "internal_error" and said in caught.value.message


def test_a_provider_that_does_not_answer_in_time_is_a_timeout_and_one_out_of_reach_an_error():
    def slow(req: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("slow", request=req)

    def away(req: httpx.Request) -> httpx.Response:
        raise httpx.ConnectError(f"refused for {req.headers['x-api-key']}", request=req)

    with pytest.raises(AdapterError) as caught:
        AnthropicMessagesAdapter(choice_for(P_CLAUDE_OPUS_55), transport=httpx.MockTransport(slow)).complete(
            request(opening()), timeout_s=12)
    assert caught.value.code == "timeout" and "12 s" in caught.value.message
    with pytest.raises(AdapterError) as caught:
        AnthropicMessagesAdapter(choice_for(P_CLAUDE_OPUS_55), transport=httpx.MockTransport(away)).complete(
            request(opening()), timeout_s=12)
    assert caught.value.code == "internal_error" and "ConnectError" in caught.value.message
    assert KEY not in caught.value.message


def test_the_claude_profiles_match_the_schema_and_the_documentation():
    for profile in CLAUDE_PROFILES:
        assert not schemas.errors(profile, "model-profile#/$defs/ModelProfile"), profile["profile_id"]
        assert profile["provider"] == "anthropic" and profile["protocol"] == "anthropic-messages"
        assert profile["verified"] is None
    # context window and output ceiling from the models overview
    assert P_CLAUDE_OPUS_55["limits"]["context_tokens"] == P_CLAUDE_SONNET_5["limits"]["context_tokens"] == 1_000_000
    assert P_CLAUDE_SONNET_55["limits"]["context_tokens"] == 1_000_000
    assert P_CLAUDE_HAIKU_45["limits"]["context_tokens"] == 200_000
    for profile in CLAUDE_PROFILES:
        ceiling = 64_000 if profile is P_CLAUDE_HAIKU_45 else 128_000
        assert profile["limits"]["max_output_tokens"] <= ceiling
    rates = {one["profile_id"]: (one["pricing"]["input_per_million"], one["pricing"]["cached_input_per_million"],
                                 one["pricing"]["output_per_million"]) for one in CLAUDE_PROFILES}
    assert rates == {"P-CLAUDE-OPUS-5-5": (4.0, 0.20, 20.0), "P-CLAUDE-SONNET-5": (2.0, 0.20, 10.0),
                     "P-CLAUDE-HAIKU-4-5": (1.0, 0.10, 5.0), "P-CLAUDE-SONNET-5-5": (2.0, 0.20, 10.0)}


def test_each_profile_covers_its_model_and_its_pinned_name_only():
    assert matches(P_CLAUDE_HAIKU_45, "claude-haiku-4-5") and matches(P_CLAUDE_HAIKU_45, "claude-haiku-4-5-20251001")
    assert matches(P_CLAUDE_OPUS_55, "claude-opus-5-5") and not matches(P_CLAUDE_OPUS_55, "claude-opus-5")
    assert not matches(P_CLAUDE_SONNET_5, "claude-sonnet-4-6") and not matches(P_CLAUDE_OPUS_55, "claude-opus-4-8")


def test_only_the_models_that_refuse_a_forced_tool_choice_are_asked_without_one():
    assert not messages_options("P-CLAUDE-OPUS-5-5")["forced_tool_choice"]
    assert not messages_options("P-CLAUDE-SONNET-5-5")["forced_tool_choice"]
    assert messages_options("P-CLAUDE-SONNET-5")["forced_tool_choice"]
    assert messages_options("P-CLAUDE-HAIKU-4-5")["forced_tool_choice"]
    assert messages_options("P-SOMETHING-NEW") == {"forced_tool_choice": False, "effort": None}


needs_registration = pytest.mark.skipif(
    PROVIDER not in adapter_base.PROVIDER_KEYS,
    reason="the anthropic provider is not registered in adapters/base.py and adapters/profiles.py yet")


def settings(**overrides) -> ModelConfig:
    fields = {"provider": PROVIDER, "model": "claude-opus-5-5", "endpoint": ENDPOINT, "api_key": KEY,
              "project_id": None, "enabled": True, "source": "ng-settings"}
    fields.update(overrides)
    return ModelConfig(**fields)


@needs_registration
def test_claude_is_chosen_from_the_settings_and_spoken_to_by_its_adapter():
    from pyxbotagent.adapters import make_adapter

    choice = adapter_base.choose_model(settings())
    assert choice.protocol == PROTOCOL and choice.profile_id == "P-CLAUDE-OPUS-5-5" and choice.endpoint == ENDPOINT
    assert isinstance(make_adapter(choice), AnthropicMessagesAdapter)
    haiku = adapter_base.choose_model(settings(model="claude-haiku-4-5-20251001"))
    assert haiku.profile_id == "P-CLAUDE-HAIKU-4-5"
    override = adapter_base.model_config_for(None, "dev", {
        "PYXBOT_AGENT_MODEL_OVERRIDE": "1", "PYXBOT_AGENT_MODEL_PROVIDER": PROVIDER, "PYXBOT_AGENT_MODEL_MODEL": "claude-sonnet-5",
        "PYXBOT_AGENT_MODEL_API_KEY": KEY})
    assert override.endpoint == DEFAULT_ENDPOINT


@needs_registration
@pytest.mark.parametrize("overrides, said", [
    ({"provider": LABEL}, "instead of the key 'anthropic'"),
    ({"model": "claude-opus-5"}, "No model profile covers the anthropic model 'claude-opus-5'"),
])
def test_a_claude_setting_that_cannot_be_used_is_refused_with_a_sentence(overrides, said):
    with pytest.raises(ModelUnusable) as caught:
        adapter_base.choose_model(settings(**overrides))
    assert said in caught.value.message and KEY not in caught.value.message


@needs_registration
def test_the_connection_check_admits_a_model_that_thinks_and_changes_nothing_it_saw():
    """The check's second request extends the first unchanged, so the model's earlier thinking block replays
    validly."""
    from pyxbotagent.adapters import make_adapter
    from pyxbotagent.adapters.verify import VerificationCache

    transport, bodies = scripted(
        answer(thinking("sig-check-1"), tool_use("find_host", {"name": "app01"}, "toolu_c1")),
        answer(thinking("sig-check-2"), tool_use("give_answer", {"host": "app01", "cpu_percent": 42.5}, "toolu_c2")),
        answer(thinking("sig-turn-1"), tool_use("search_objects", {"query": "app01"})),
    )
    choice = adapter_base.choose_model(settings())
    adapter = make_adapter(choice, transport=transport, cache=VerificationCache())
    assert isinstance(adapter, AnthropicMessagesAdapter)
    response = adapter.complete(request(opening()), timeout_s=30)
    assert [one["name"] for one in response["tool_calls"]] == ["search_objects"] and len(bodies) == 3
    first, second = bodies[0], bodies[1]
    assert first["tool_choice"]["type"] == "auto" and TOOL_RULE in texts(first["system"])
    assert [one["name"] for one in first["tools"]] == ["find_host", "give_answer"]
    assert second["tools"] == first["tools"] and second["system"] == first["system"]
    assert second["messages"][:len(first["messages"])] == first["messages"]
    assert second["messages"][len(first["messages"])]["content"][0] == thinking("sig-check-1")
    assert second["messages"][-1]["content"][0]["type"] == "tool_result"
    verified = choice.profile["verified"]
    assert verified["admitted"] is True
    checks = {one["name"]: one for one in verified["checks"]}
    assert checks["tool_call_roundtrip"]["ok"] and checks["final_output_validates"]["ok"]
    assert checks["thinking_passthrough"]["ok"] and "content_blocks" in checks["thinking_passthrough"]["note"]
    assert KEY not in json.dumps(verified)


def test_a_whole_turn_with_a_claude_model_that_thinks(clock, store, fake_ng):
    from pyxbotagent.agent.runner import run_turn
    from pyxbotagent.core.config import Config
    from pyxbotagent.core.envelope import ToolAnswer
    from pyxbotagent.core.runtime import Runtime
    from pyxbotagent.testing import StaticCatalog, ask_request, credentials
    from pyxbotagent.tools.registry import Registry

    registry = Registry()

    @registry.tool("alerts_active")
    def alerts_active(tctx, store_, ng, args):
        return ToolAnswer(tool="alerts_active")

    bodies: list[dict] = []
    headers: list[dict] = []
    first = [thinking("sig-turn-1"), tool_use("alerts_active", {}, "toolu_a")]
    compose = tool_use("compose_answer", {"claims": [
        {"kind": "unavailable", "result_refs": [], "unavailable_reason": "no_access"}]}, "toolu_b")

    def reply(req: httpx.Request) -> httpx.Response:
        bodies.append(json.loads(req.content))
        headers.append(dict(req.headers))
        if len(bodies) == 1:
            return httpx.Response(200, json=answer(*first))
        return httpx.Response(200, json=answer(thinking(f"sig-turn-{len(bodies)}"),
                                               {**compose, "id": f"toolu_{len(bodies)}"}))

    def claude(choice: ModelChoice) -> AnthropicMessagesAdapter:
        # settings name GPT-4.1 so the runner picks it before Claude is registered; the adapter still speaks Claude
        return AnthropicMessagesAdapter(choice_for(P_CLAUDE_OPUS_55), transport=httpx.MockTransport(reply))

    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=StaticCatalog(),
                      ng_factory=lambda ctx, creds: fake_ng)
    gpt = ModelConfig(provider="openai", model="gpt-4.1", endpoint="https://llm.invalid/v1/chat/completions",
                      api_key=KEY, project_id=None, enabled=True, source="ng-settings")
    message = run_turn(ask_request("What is firing right now?", credentials=credentials(model=gpt),
                                   turn_token="turn-claude-1"),
                       runtime, adapter_factory=claude, registry=registry, environ={})

    assert message["claims"][0]["kind"] == "unavailable"
    assert len(bodies) >= 2
    second = bodies[1]
    # the first answer went back whole, thinking included, and its call was answered first in the next message
    assert second["messages"][-2] == {"role": "assistant", "content": first}
    assert second["messages"][-1]["content"][0]["type"] == "tool_result"
    assert second["messages"][-1]["content"][0]["tool_use_id"] == "toolu_a"
    # nothing the model already read changed between the calls of the turn
    for later in bodies[1:]:
        assert later["system"] == bodies[0]["system"] and later["tools"] == bodies[0]["tools"]
        assert later["messages"][:len(bodies[0]["messages"])] == bodies[0]["messages"]
    assert all(one["tool_choice"]["type"] == "auto" for one in bodies)
    assert all(one["x-api-key"] == KEY for one in headers)
    assert KEY not in json.dumps(bodies) and KEY not in json.dumps(message)


#: A fixed request and its expected body digest, to catch accidental changes to what's sent.
PINNED_COMPOSE = {"type": "object", "properties": {"claims": {"type": "array", "minItems": 1, "items": {
    "type": "object", "properties": {"kind": {"enum": ["value", "count"]}, "note": {"type": ["string", "null"],
                                                                                  "maxLength": 300}},
    "required": ["kind"], "additionalProperties": False}}}, "required": ["claims"], "additionalProperties": False}


def pinned_request() -> dict:
    tools = [{"name": "search_objects", "description": "Find objects.",
              "parameters": {"type": "object", "properties": {"query": {"type": "string"}}, "required": ["query"]}},
             {"name": "compose_answer", "description": "End the turn.", "parameters": PINNED_COMPOSE}]
    return {"profile_id": "P-X", "tools": tools, "tool_choice": "required", "max_output_tokens": 2000,
            "stream": False, "metadata": {"thread_id": None, "turn_seq": 1, "call_no": 1},
            "messages": [chat_message("system", "rules", cache_boundary=True), chat_message("user", "CPU of app01?")]}


def digest(body: dict) -> str:
    return hashlib.sha256(json.dumps(body, sort_keys=True).encode()).hexdigest()


def test_counterexample_claude_gets_the_body_it_got_before():
    choice = choice_for(P_CLAUDE_SONNET_5, endpoint="https://api.anthropic.invalid/v1/messages")
    body = AnthropicMessagesAdapter(choice).body_of(pinned_request())
    assert digest(body) == "ef4c3263d9a056ecc318c3f412bd298189e559a8ceb3c8f9a7a457318a14d4e0", \
        json.dumps(body, sort_keys=True)
