"""Adapter behavior for OpenAI, DeepSeek, Ollama and vLLM over the OpenAI chat completions interface (mock transport, no network). All keys, addresses and ids are placeholders."""

from __future__ import annotations

import hashlib
import json

import httpx
import pytest

from pyxbotagent.adapters import (ModelUnusable, OpenAIChatAdapter, VerificationCache, choose_model, make_adapter,
                            model_config_for)
from pyxbotagent.adapters import profiles, strict
from pyxbotagent.adapters.base import AdapterError, endpoint_for
from pyxbotagent.adapters.openai_chat import parse_response, split_thinking
from pyxbotagent.adapters.reminders import REMINDERS, missing_call
from pyxbotagent.adapters.verify import (ANSWER_TOOL, FAILURE_TTL_S, LOOKUP_TOOL, MIN_CONTEXT_TOKENS, SUCCESS_TTL_S,
                                   check_model, key_of, verification_of)
from pyxbotagent.agent.prompt import chat_message
from pyxbotagent.core import schemas
from pyxbotagent.core.context import ModelConfig

KEY = "placeholder-model-key-0123456789abcdef"
OPENAI = "https://llm.invalid/v1/chat/completions"
OLLAMA = "http://ollama.invalid:11434/v1/chat/completions"
DEEPSEEK = "https://deepseek.invalid/chat/completions"
PROFILE_SCHEMA = "model-profile#/$defs/ModelProfile"


def config(**overrides) -> ModelConfig:
    fields = {"provider": "openai", "model": "gpt-4.1", "endpoint": OPENAI, "api_key": KEY, "project_id": None,
              "enabled": True, "source": "ng-settings"}
    fields.update(overrides)
    return ModelConfig(**fields)


def ollama(model: str = "qwen3", endpoint: str = OLLAMA) -> ModelConfig:
    return config(provider="ollama", model=model, endpoint=endpoint, api_key=None)


def deepseek(model: str = "deepseek-flash") -> ModelConfig:
    return config(provider="deepseek", model=model, endpoint=DEEPSEEK)


def call(name: str, arguments, call_id: str = "call_1") -> dict:
    return {"id": call_id, "type": "function",
            "function": {"name": name, "arguments": arguments if isinstance(arguments, str) else json.dumps(arguments)}}


def calls(*tool_calls: dict, content=None, **fields) -> dict:
    return {"id": "chatcmpl-1", "model": "served-model",
            "choices": [{"index": 0, "finish_reason": "tool_calls",
                         "message": {"role": "assistant", "content": content, "tool_calls": list(tool_calls),
                                     **fields}}],
            "usage": {"prompt_tokens": 120, "completion_tokens": 12}}


def text(content: str, **fields) -> dict:
    return {"id": "chatcmpl-2", "model": "served-model",
            "choices": [{"index": 0, "finish_reason": "stop",
                         "message": {"role": "assistant", "content": content, **fields}}],
            "usage": {"prompt_tokens": 100, "completion_tokens": 8}}


LOOKED_UP = calls(call("find_host", {"name": "app01"}, "call_a"))
ANSWERED = calls(call("give_answer", {"host": "app01", "cpu_percent": 42.5}, "call_b"))


class Service:
    # /api/chat is Ollama's own connection-check counting call; it's answered separately and kept out of `bodies`

    def __init__(self, *steps, running: list[dict] | None = None, then: dict | None = None) -> None:
        self.steps = list(steps)
        self.then = then
        self.bodies: list[dict] = []
        self.headers: list[dict] = []
        self.gets: list[str] = []
        self.counted: list[dict] = []
        self.running = running

    def __call__(self, request: httpx.Request) -> httpx.Response:
        if request.method == "GET":
            self.gets.append(str(request.url))
            if self.running is None:
                return httpx.Response(404, json={"error": "not found"})
            return httpx.Response(200, json={"models": self.running})
        body = json.loads(request.content)
        if request.url.path.endswith("/api/chat"):
            self.counted.append(body)
            return httpx.Response(200, json={"model": "served-model", "message": {"role": "assistant", "content": ""},
                                             "done": True, "done_reason": "length"})
        self.bodies.append(body)
        self.headers.append(dict(request.headers))
        at = len(self.bodies) - 1
        step = self.steps[at] if at < len(self.steps) or self.then is None else self.then
        if isinstance(step, BaseException):
            raise step
        if isinstance(step, httpx.Response):
            return step
        return httpx.Response(200, json=step)

    @property
    def transport(self) -> httpx.MockTransport:
        return httpx.MockTransport(self)


def turn_request(tool_choice="required", messages=None) -> dict:
    tools = [{"name": "search_objects", "description": "Find objects.",
              "parameters": {"type": "object", "properties": {"query": {"type": "string"}}, "required": ["query"]}},
             {"name": "compose_answer", "description": "End the turn.",
              "parameters": {"type": "object", "properties": {}}}]
    return {"profile_id": "P-X", "tools": tools, "tool_choice": tool_choice, "max_output_tokens": 2000,
            "stream": False, "metadata": {"thread_id": None, "turn_seq": 1, "call_no": 1},
            "messages": messages or [chat_message("system", "rules", cache_boundary=True),
                                     chat_message("user", "CPU of app01?")]}


@pytest.mark.parametrize("provider", ["openai", "deepseek", "ollama"])
def test_openai_deepseek_and_ollama_all_speak_the_openai_interface(provider):
    choice = choose_model(config(provider=provider, model="some-model", endpoint="http://host.invalid:1/v1/chat/completions"))
    assert choice.protocol == "openai-chat-completions"


def test_watsonx_is_refused_with_a_sentence_that_names_what_works():
    with pytest.raises(ModelUnusable) as caught:
        choose_model(config(provider="watsonx", model="granite"))
    said = caught.value.message
    assert "'watsonx' is not supported" in said and "OpenAI" in said and "Ollama" in said and "DeepSeek" in said
    assert KEY not in said


@pytest.mark.parametrize("configured, used", [
    ("http://ollama.invalid:11434", OLLAMA),
    ("http://ollama.invalid:11434/", OLLAMA),
    ("http://ollama.invalid:11434/api/chat", OLLAMA),
    ("http://ollama.invalid:11434/v1", OLLAMA),
    ("http://ollama.invalid:11434/v1/", OLLAMA),
    (OLLAMA, OLLAMA),
    ("https://gateway.invalid/ollama/v1/chat/completions", "https://gateway.invalid/ollama/v1/chat/completions"),
    ("https://gateway.invalid/some/proxy", "https://gateway.invalid/some/proxy"),
])
def test_an_ollama_address_is_completed_to_its_openai_interface(configured, used):
    assert endpoint_for("ollama", configured) == used
    assert choose_model(ollama(endpoint=configured)).endpoint == used


def test_other_providers_use_the_address_as_given_or_their_default():
    assert endpoint_for("openai", "http://vllm.invalid:8000/v1/chat/completions") == \
        "http://vllm.invalid:8000/v1/chat/completions"
    assert endpoint_for("openai", "  ") == "https://api.openai.com/v1/chat/completions"
    assert endpoint_for("deepseek", "") == "https://api.deepseek.com/chat/completions"
    assert endpoint_for("ollama", "") == ""


def test_the_dev_override_can_name_ollama_by_its_bare_address():
    override = model_config_for(None, "dev", {"PYXBOT_AGENT_MODEL_OVERRIDE": "1", "PYXBOT_AGENT_MODEL_PROVIDER": "ollama",
                                              "PYXBOT_AGENT_MODEL_MODEL": "qwen3:8b",
                                              "PYXBOT_AGENT_MODEL_ENDPOINT": "http://ollama.invalid:11434"})
    assert choose_model(override).endpoint == OLLAMA


def test_every_profile_of_the_openai_interface_matches_its_schema():
    ours = [one for one in profiles.PROFILES if one["protocol"] == "openai-chat-completions"]
    assert len(ours) >= 18
    for profile in ours:
        assert not schemas.errors(profile, PROFILE_SCHEMA), profile["profile_id"]
    for provider in ("openai", "deepseek", "ollama"):
        assert not schemas.errors(profiles.generic_profile(provider, "openai-chat-completions"), PROFILE_SCHEMA)
    assert len({one["profile_id"] for one in profiles.PROFILES}) == len(profiles.PROFILES)


@pytest.mark.parametrize("provider, model, profile_id", [
    ("openai", "gpt-4.1", "P-GPT41"),
    ("openai", "gpt-4.1-2025-04-14", "P-GPT41"),
    ("openai", "gpt-4.1-mini", "P-GPT41-MINI"),
    ("openai", "gpt-4.1-nano-2025-04-14", "P-GPT41-NANO"),
    ("openai", "gpt-4o-2024-11-20", "P-GPT4O"),
    ("openai", "gpt-4o-mini", "P-GPT4O-MINI"),
    ("openai", "gpt-5", "P-GPT5"),
    ("openai", "gpt-5-mini-2025-08-07", "P-GPT5-MINI"),
    ("openai", "gpt-5-nano", "P-GPT5-NANO"),
    ("deepseek", "deepseek-flash", "P-DEEPSEEK-FLASH"),
    ("deepseek", "deepseek-v4-flash", "P-DEEPSEEK-V4-FLASH"),
    ("deepseek", "deepseek-v4-pro", "P-DEEPSEEK-V4-PRO"),
    ("ollama", "qwen3", "P-OLLAMA-QWEN3"),
    ("ollama", "qwen3:8b", "P-OLLAMA-QWEN3"),
    ("ollama", "gpt-oss:20b", "P-OLLAMA-GPT-OSS"),
    ("ollama", "llama3.1:70b", "P-OLLAMA-LLAMA3.1"),
    ("ollama", "llama3.2", "P-OLLAMA-LLAMA3.2"),
    ("ollama", "llama3.3:latest", "P-OLLAMA-LLAMA3.3"),
    ("ollama", "mistral:7b", "P-OLLAMA-MISTRAL"),
    ("ollama", "mistral-small3.2:24b", "P-OLLAMA-MISTRAL-SMALL3.2"),
    ("ollama", "qwen3.5:9b", "P-OLLAMA-QWEN3.5"), ("ollama", "gemma4:12b", "P-OLLAMA-GEMMA4"),
])
def test_a_known_model_gets_its_own_profile(provider, model, profile_id):
    assert profiles.profile_for(provider, model)["profile_id"] == profile_id
    assert choose_model(config(provider=provider, model=model, endpoint=OLLAMA)).profile_id == profile_id


@pytest.mark.parametrize("model, stem, matched", [
    ("gpt-4.1-2025-04-14", "gpt-4.1", True), ("gpt-4o-mini-2024-07-18", "gpt-4o-mini", True),
    ("claude-haiku-4-5-20251001", "claude-haiku-4-5", True),
    ("gpt-4.1-mini", "gpt-4.1", False), ("gpt-4.1-nano-2025-04-14", "gpt-4.1", False),
    ("claude-sonnet-5-5", "claude-sonnet-5", False), ("claude-opus-5-5", "claude-opus-5", False),
    ("gpt-5-1", "gpt-5", False), ("gpt-4.1-", "gpt-4.1", False),
])
def test_only_a_dated_snapshot_shares_the_profile_of_its_model(model, stem, matched):
    assert profiles.matches({"provider": "openai", "model_match": stem}, model) is matched


@pytest.mark.parametrize("provider, model", [
    ("openai", "gpt-5.1"), ("openai", "gpt-6-astra"), ("openai", "Qwen/Qwen3-8B"), ("openai", "gpt-4.1-turbo"),
    ("openai", "gpt-5-1"), ("ollama", "qwen3.6:9b"), ("ollama", "phi4"), ("ollama", "gpt-4.1"),
    ("deepseek", "deepseek-chat"), ("deepseek", "gpt-4.1"),
])
def test_any_other_model_runs_by_the_careful_generic_profile(provider, model):
    assert profiles.profile_for(provider, model) is None
    choice = choose_model(config(provider=provider, model=model, endpoint=OLLAMA))
    assert choice.profile_id == profiles.GENERIC_ID and choice.profile["provider"] == provider
    generic, measured = choice.profile["limits"], profiles.P_GPT41["limits"]
    for limit in ("max_model_calls_per_turn", "max_tool_calls_per_turn", "input_budget_tokens_per_turn"):
        assert generic[limit] < measured[limit], limit
    assert generic["context_tokens"] <= MIN_CONTEXT_TOKENS
    assert choice.profile["capabilities"]["tool_calls"] is True
    assert not any(value for name, value in choice.profile["capabilities"].items()
                   if name not in ("tool_calls", "streaming", "system_role"))
    assert choice.profile["pricing"] is None and choice.profile["verified"] is None


def test_the_profiles_carry_the_documented_limits_and_prices():
    assert profiles.P_GPT41["limits"]["context_tokens"] == 1_047_576
    assert profiles.P_GPT41["pricing"]["cached_input_per_million"] == 0.50
    assert profiles.P_GPT4O["limits"]["context_tokens"] == 128_000
    assert profiles.P_GPT5["limits"]["context_tokens"] == 400_000
    assert profiles.P_GPT5["sampling"]["temperature"] is None and profiles.P_GPT5["capabilities"]["thinking"]
    assert profiles.P_DEEPSEEK_FLASH["limits"]["context_tokens"] == 1_000_000
    assert profiles.P_OLLAMA_QWEN3["limits"]["context_tokens"] == 40_000
    assert profiles.P_OLLAMA_MISTRAL["limits"]["context_tokens"] == 32_000
    for profile in profiles.PROFILES:
        if profile["pricing"] is not None:
            assert profile["pricing"]["source"].startswith("https://") and profile["pricing"]["as_of"]
    assert all(one["pricing"] is None for one in profiles.PROFILES if one["provider"] == "ollama")


def test_gpt41_is_asked_exactly_as_it_was_measured():
    body = OpenAIChatAdapter(choose_model(config())).body_of(turn_request())
    assert body["max_tokens"] == 2000 and "max_completion_tokens" not in body
    assert body["temperature"] == 0 and body["parallel_tool_calls"] is False and body["tool_choice"] == "required"


def test_a_reasoning_model_of_openai_gets_the_new_output_field_and_no_temperature():
    body = OpenAIChatAdapter(choose_model(config(model="gpt-5-mini"))).body_of(turn_request({"name": "compose_answer"}))
    assert body["max_completion_tokens"] == 2000 and "max_tokens" not in body and "temperature" not in body
    assert body["tool_choice"] == {"type": "function", "function": {"name": "compose_answer"}}
    assert body["parallel_tool_calls"] is False


def test_deepseek_is_asked_with_thinking_off_so_it_takes_a_forced_tool_choice():
    body = OpenAIChatAdapter(choose_model(deepseek())).body_of(turn_request())
    assert body["thinking"] == {"type": "disabled"} and body["tool_choice"] == "required"
    assert body["max_tokens"] == 2000 and body["temperature"] == 0
    assert "parallel_tool_calls" not in body
    generic = OpenAIChatAdapter(choose_model(deepseek("deepseek-v5-preview"))).body_of(turn_request())
    assert generic["thinking"] == {"type": "disabled"}


def test_ollama_is_asked_with_its_own_defaults_and_the_fields_it_reads():
    body = OpenAIChatAdapter(choose_model(ollama("qwen3:8b"))).body_of(turn_request())
    assert body["max_tokens"] == 2000 and "temperature" not in body and "parallel_tool_calls" not in body
    assert body["model"] == "qwen3:8b" and body["tool_choice"] == "required"


def test_a_vllm_server_entered_as_openai_gets_the_generic_openai_wording():
    choice = choose_model(config(model="Qwen/Qwen3-8B", endpoint="http://vllm.invalid:8000/v1/chat/completions",
                                 api_key=None))
    body = OpenAIChatAdapter(choice).body_of(turn_request())
    assert body["max_completion_tokens"] == 2000 and body["parallel_tool_calls"] is False
    assert "temperature" not in body


def test_deepseek_reasoning_is_kept_apart_and_sent_back_in_its_own_field():
    response = parse_response(calls(call("search_objects", {"query": "app01"}), content="",
                                    reasoning_content="First find the host."),
                              configured_model="deepseek-v4-pro", latency_ms=3)
    assert response["provider_extra"] == {"reasoning_content": "First find the host."}
    assert not schemas.errors(response, "model-profile#/$defs/AdapterResponse")
    assistant = chat_message("assistant", response["content"], provider_extra=response["provider_extra"],
                             tool_calls=[{"id": "call_1", "name": "search_objects", "arguments": {"query": "app01"}}])
    request = turn_request(messages=turn_request()["messages"] + [
        assistant, chat_message("tool", "{}", tool_call_id="call_1")])
    sent = OpenAIChatAdapter(choose_model(deepseek("deepseek-v4-pro"))).body_of(request)["messages"][2]
    assert sent["reasoning_content"] == "First find the host." and "reasoning" not in sent


def test_ollama_reasoning_goes_back_as_reasoning():
    response = parse_response(calls(call("search_objects", {"query": "db"}), content="", reasoning="Look up db."),
                              configured_model="qwen3", latency_ms=1)
    assert response["provider_extra"] == {"reasoning": "Look up db."}
    assistant = chat_message("assistant", "", provider_extra=response["provider_extra"],
                             tool_calls=[{"id": "call_1", "name": "search_objects", "arguments": {"query": "db"}}])
    sent = OpenAIChatAdapter(choose_model(ollama())).body_of(
        turn_request(messages=[chat_message("user", "db?"), assistant]))["messages"][1]
    assert sent["reasoning"] == "Look up db." and "reasoning_content" not in sent


def test_thinking_inside_the_text_is_split_off_and_the_text_goes_back_whole():
    raw = "<think>\nThe user wants CPU.\n</think>\n\nLooking it up."
    response = parse_response(text(raw), configured_model="qwen3", latency_ms=1)
    assert response["content"] == "Looking it up."
    assert response["provider_extra"] == {"content_with_thinking": raw}
    assistant = chat_message("assistant", response["content"], provider_extra=response["provider_extra"])
    sent = OpenAIChatAdapter(choose_model(ollama())).body_of(
        turn_request(messages=[chat_message("user", "cpu?"), assistant]))["messages"][1]
    assert sent["content"] == raw


@pytest.mark.parametrize("content, answer, thought", [
    ("plain answer", "plain answer", None),
    ("<think>a</think>b", "b", "a"),
    ("reasoning only</think>the answer", "the answer", "reasoning only"),
    ("<think>only thinking</think>", None, "only thinking"),
    ("An answer that quotes <think>x</think> later", "An answer that quotes <think>x</think> later", None),
    (None, None, None),
])
def test_split_thinking(content, answer, thought):
    assert split_thinking(content) == (answer, thought)


def test_deepseek_cache_hits_are_read_from_its_own_usage_field():
    data = calls(call("search_objects", {"query": "x"}))
    data["usage"] = {"prompt_tokens": 900, "completion_tokens": 10, "prompt_cache_hit_tokens": 640,
                     "prompt_cache_miss_tokens": 260}
    assert parse_response(data, configured_model="deepseek-flash", latency_ms=1)["usage"]["cached_input_tokens"] == 640


def test_ollama_answering_in_text_is_reminded_within_the_same_call():
    service = Service(text("Sure, let me look."), calls(call("search_objects", {"query": "app01"})))
    adapter = OpenAIChatAdapter(choose_model(ollama()), transport=service.transport)
    response = adapter.complete(turn_request(), timeout_s=30)
    assert [one["name"] for one in response["tool_calls"]] == ["search_objects"]
    assert response["usage"]["model_calls"] == 2 and response["usage"]["input_tokens"] == 220
    second = service.bodies[1]["messages"]
    assert second[-2] == {"role": "assistant", "content": "Sure, let me look."}
    assert second[-1]["role"] == "user" and "calling one of the offered tools" in second[-1]["content"]
    assert not schemas.errors(response, "model-profile#/$defs/AdapterResponse")


def test_a_named_tool_the_model_skipped_is_named_in_the_reminder():
    service = Service(calls(call("search_objects", {"query": "x"})), calls(call("compose_answer", {})))
    adapter = OpenAIChatAdapter(choose_model(ollama()), transport=service.transport)
    response = adapter.complete(turn_request({"name": "compose_answer"}), timeout_s=30)
    assert response["tool_calls"][0]["name"] == "compose_answer"
    assert "compose_answer" in service.bodies[1]["messages"][-1]["content"]
    # the call that was not run is not part of the conversation
    assert all(not one.get("tool_calls") for one in service.bodies[1]["messages"])


def test_after_the_reminders_the_plain_answer_goes_to_the_loop():
    service = Service(*[text(f"no {n}") for n in range(1 + REMINDERS)])
    response = OpenAIChatAdapter(choose_model(ollama()), transport=service.transport).complete(turn_request(),
                                                                                              timeout_s=30)
    assert response["tool_calls"] == [] and response["content"] == f"no {REMINDERS}"
    assert len(service.bodies) == 1 + REMINDERS and response["usage"]["model_calls"] == 1 + REMINDERS


def test_a_provider_that_holds_the_model_to_tool_choice_is_not_reminded():
    service = Service(text("text only"))
    response = OpenAIChatAdapter(choose_model(config()), transport=service.transport).complete(turn_request(),
                                                                                              timeout_s=30)
    assert response["tool_calls"] == [] and len(service.bodies) == 1


def test_missing_call():
    request = turn_request({"name": "compose_answer"})
    assert missing_call(request, {"tool_calls": [{"name": "search_objects"}]}) == "a call of compose_answer"
    assert missing_call(request, {"tool_calls": [{"name": "compose_answer"}]}) is None
    assert missing_call(turn_request(), {"tool_calls": []}) == "a tool call"
    assert missing_call(turn_request("auto"), {"tool_calls": []}) is None


@pytest.mark.usefixtures("openai_strict_on")
def test_a_model_that_passes_is_checked_once_and_then_used():
    cache = VerificationCache()
    turn_answer = calls(call("search_objects", {"query": "app01"}, "call_t"))
    service = Service(LOOKED_UP, ANSWERED, turn_answer, turn_answer)
    choice = choose_model(config(model="gpt-4o"))
    adapter = make_adapter(choice, transport=service.transport, cache=cache)
    response = adapter.complete(turn_request(), timeout_s=30)
    assert response["tool_calls"][0]["id"] == "call_t" and len(service.bodies) == 3
    first, second = service.bodies[0], service.bodies[1]
    assert first["tool_choice"] == "required"
    assert [one["function"]["name"] for one in first["tools"]] == ["find_host", "give_answer"]
    assert second["tool_choice"] == {"type": "function", "function": {"name": "give_answer"}}
    assert second["messages"][-2]["role"] == "tool" and "42.5" in second["messages"][-2]["content"]
    # the second request only adds to the first: same tools, same start of the conversation
    assert second["tools"] == first["tools"] and second["messages"][:len(first["messages"])] == first["messages"]
    # a model that enforces a schema is checked with the answer tool in its strict form, as a turn will send it
    answer_tool = first["tools"][1]["function"]
    assert answer_tool["strict"] is True and answer_tool["parameters"] == strict.variant(ANSWER_TOOL["parameters"])
    assert "strict" not in first["tools"][0]["function"]
    verified = choice.profile["verified"]
    assert verified["admitted"] is True
    assert not schemas.errors(verified, "model-profile#/$defs/Verified")
    assert {one["name"]: one["ok"] for one in verified["checks"]} == {
        "reachable": True, "tool_call_roundtrip": True, "final_output_validates": True,
        "context_size_declared": True, "usage_reported": True}
    # the next turn, with a new adapter, uses what was found
    again = make_adapter(choose_model(config(model="gpt-4o")), transport=service.transport, cache=cache)
    again.complete(turn_request(), timeout_s=30)
    assert len(service.bodies) == 4
    assert verification_of(choice, cache).admitted
    assert all(one["authorization"] == f"Bearer {KEY}" for one in service.headers)


@pytest.mark.usefixtures("openai_strict_on")
@pytest.mark.parametrize("model", ["gpt-4.1", "gpt-4.1-2025-04-14", "gpt-5-mini"])
def test_a_model_that_enforces_a_schema_is_checked_with_the_answer_tool_in_its_strict_form(model):
    service = Service(LOOKED_UP, ANSWERED)
    verification = check_model(choose_model(config(model=model)), OpenAIChatAdapter, budget_s=30,
                               transport=service.transport)
    assert verification.admitted and len(service.bodies) == 2
    for body in service.bodies:
        tools = {one["function"]["name"]: one["function"] for one in body["tools"]}
        assert tools["give_answer"]["strict"] is True and "strict" not in tools["find_host"]
    notes = {one["name"]: one["note"] for one in verification.verified["checks"]}
    assert "strict form" in notes["final_output_validates"]


@pytest.mark.parametrize("model", [
    deepseek(), ollama("qwen3"),
    config(model="Qwen/Qwen3-8B", endpoint="http://vllm.invalid:8000/v1/chat/completions", api_key=None),
    config(model="gpt-6-astra"),
], ids=["deepseek", "ollama", "vllm-as-openai", "openai-without-a-profile"])
def test_counterexample_every_other_model_is_checked_without_a_strict_tool(model):
    service = Service(LOOKED_UP, ANSWERED)
    verification = check_model(choose_model(model), OpenAIChatAdapter, budget_s=30, transport=service.transport)
    assert verification.admitted and len(service.bodies) == 2
    assert "strict" not in json.dumps(service.bodies)
    assert all(one["function"]["parameters"] == tool["parameters"]
               for body in service.bodies for one, tool in zip(body["tools"], (LOOKUP_TOOL, ANSWER_TOOL)))


@pytest.mark.usefixtures("openai_strict_on")
def test_a_provider_that_refuses_the_strict_answer_tool_fails_the_model_and_says_why():
    refused = httpx.Response(400, json={"error": {"type": "invalid_request_error",
                                                  "code": "invalid_function_parameters",
                                                  "message": f"Invalid schema for function 'give_answer' {KEY}"}})
    service = Service(refused)
    cache = VerificationCache()
    choice = choose_model(config())
    with pytest.raises(AdapterError) as caught:
        make_adapter(choice, transport=service.transport, cache=cache).complete(turn_request(), timeout_s=30)
    said = caught.value.message
    assert caught.value.code == "unsupported"
    assert "strict tool schema was refused by the provider" in said and "400" in said and KEY not in said
    # nothing looser was tried after it, and the refusal is kept like any other about the model
    assert len(service.bodies) == 1 and verification_of(choice, cache) is not None


def test_a_model_whose_provider_ignores_tool_choice_passes_after_a_reminder_and_is_reminded_from_then_on():
    cache = VerificationCache()
    running = [{"name": "qwen3:latest", "model": "qwen3:latest", "context_length": 40960}]
    service = Service(text("I will look it up."), LOOKED_UP, ANSWERED, calls(call("search_objects", {"query": "x"})),
                      running=running)
    choice = choose_model(ollama("qwen3", endpoint="http://ollama.invalid:11434/api/chat"))
    adapter = make_adapter(choice, transport=service.transport, cache=cache)
    adapter.complete(turn_request(), timeout_s=30)
    verification = verification_of(choice, cache)
    assert verification.admitted and verification.tool_choice_ignored and verification.served_context == 40960
    assert adapter.reminders == REMINDERS
    assert service.gets == ["http://ollama.invalid:11434/api/ps"]
    notes = {one["name"]: one for one in verification.verified["checks"]}
    assert "reminder" in notes["tool_call_roundtrip"]["note"]
    assert notes["context_size_declared"]["ok"] and "40960" in notes["context_size_declared"]["note"]
    assert all("authorization" not in one for one in service.headers)
    assert choice.profile["limits"]["context_tokens"] == 40_000  # the profile's own is smaller than served


def test_ollama_giving_the_model_too_little_context_is_refused_with_what_to_change():
    cache = VerificationCache()
    service = Service(LOOKED_UP, ANSWERED, running=[{"name": "llama3.1:8b", "context_length": 4096}])
    choice = choose_model(ollama("llama3.1:8b"))
    adapter = make_adapter(choice, transport=service.transport, cache=cache)
    with pytest.raises(AdapterError) as caught:
        adapter.complete(turn_request(), timeout_s=30)
    said = caught.value.message
    assert caught.value.code == "unsupported"
    assert "4096" in said and str(MIN_CONTEXT_TOKENS) in said and "OLLAMA_CONTEXT_LENGTH" in said
    assert len(service.bodies) == 2  # the turn's own request was never sent


def test_an_ollama_server_that_does_not_say_its_context_does_not_stop_the_model():
    service = Service(LOOKED_UP, ANSWERED, calls(call("search_objects", {"query": "x"})))
    choice = choose_model(ollama("mistral"))
    make_adapter(choice, transport=service.transport, cache=VerificationCache()).complete(turn_request(), timeout_s=30)
    checks = {one["name"]: one for one in choice.profile["verified"]["checks"]}
    assert choice.profile["verified"]["admitted"] and checks["context_size_declared"]["ok"] is False
    assert "not checked" in checks["context_size_declared"]["note"]


@pytest.mark.parametrize("step, said", [
    (calls(call("find_host", {"host": "app01"})), "'name' is a required property"),
    (calls(call("find_host", "{not json")), "its arguments were not a JSON object"),
    (calls(call("find_host", {"name": "db07"})), "instead of 'app01'"),
])
def test_a_tool_call_whose_arguments_do_not_fit_is_refused_and_the_refusal_kept(step, said):
    cache = VerificationCache()
    service = Service(step)
    choice = choose_model(config(model="gpt-4.1-mini"))
    with pytest.raises(AdapterError) as caught:
        make_adapter(choice, transport=service.transport, cache=cache).complete(turn_request(), timeout_s=30)
    assert caught.value.code == "unsupported" and said in caught.value.message
    assert "gpt-4.1-mini" in caught.value.message and "llm.invalid" in caught.value.message
    with pytest.raises(AdapterError):
        make_adapter(choose_model(config(model="gpt-4.1-mini")), transport=service.transport,
                     cache=cache).complete(turn_request(), timeout_s=30)
    assert len(service.bodies) == 1  # the kept refusal asked nothing again


def test_a_model_that_never_calls_a_tool_is_refused_with_how_it_answered():
    service = Service(*[text("I think the CPU is fine.") for _ in range(1 + REMINDERS)])
    with pytest.raises(AdapterError) as caught:
        make_adapter(choose_model(ollama("phi4")), transport=service.transport,
                     cache=VerificationCache()).complete(turn_request(), timeout_s=30)
    assert "did not call a tool" in caught.value.message
    assert f"answered in plain text {1 + REMINDERS} times" in caught.value.message


def test_a_final_answer_that_does_not_repeat_the_tool_result_is_refused():
    wrong = calls(call("give_answer", {"host": "app01", "cpu_percent": 99}))
    service = Service(LOOKED_UP, wrong)
    with pytest.raises(AdapterError) as caught:
        make_adapter(choose_model(deepseek()), transport=service.transport,
                     cache=VerificationCache()).complete(turn_request(), timeout_s=30)
    assert "99" in caught.value.message and "42.5" in caught.value.message
    assert service.bodies[1]["thinking"] == {"type": "disabled"}


def test_a_final_answer_through_another_tool_is_refused():
    service = Service(LOOKED_UP, *[calls(call("find_host", {"name": "app01"})) for _ in range(1 + REMINDERS)])
    with pytest.raises(AdapterError) as caught:
        make_adapter(choose_model(ollama("gpt-oss:20b")), transport=service.transport,
                     cache=VerificationCache()).complete(turn_request(), timeout_s=30)
    assert "did not give its final answer" in caught.value.message and "called another tool" in caught.value.message


def test_reasoning_returned_during_the_check_goes_back_and_is_noted():
    thinking = calls(call("find_host", {"name": "app01"}), content="", reasoning="I should look it up.")
    service = Service(thinking, ANSWERED, calls(call("search_objects", {"query": "x"})),
                      running=[{"name": "qwen3:8b", "context_length": 65536}])
    choice = choose_model(ollama("qwen3:8b"))
    make_adapter(choice, transport=service.transport, cache=VerificationCache()).complete(turn_request(), timeout_s=30)
    assert service.bodies[1]["messages"][2]["reasoning"] == "I should look it up."
    checks = {one["name"]: one for one in choice.profile["verified"]["checks"]}
    assert checks["thinking_passthrough"]["ok"]


def test_a_provider_error_about_the_model_is_kept_and_one_about_the_moment_is_not():
    cache = VerificationCache()
    refused = httpx.Response(400, json={"error": {"type": "invalid_request_error", "code": "unsupported_tools",
                                                  "message": f"echo {KEY}"}})
    service = Service(refused)
    choice = choose_model(config(model="gpt-6-astra"))
    with pytest.raises(AdapterError) as caught:
        make_adapter(choice, transport=service.transport, cache=cache).complete(turn_request(), timeout_s=30)
    assert "400" in caught.value.message and "tool calls" in caught.value.message and KEY not in caught.value.message
    assert verification_of(choice, cache) is not None

    busy = Service(httpx.Response(503, json={}), LOOKED_UP, ANSWERED, calls(call("search_objects", {"query": "x"})))
    other = choose_model(config(model="gpt-4o-mini"))
    with pytest.raises(AdapterError) as caught:
        make_adapter(other, transport=busy.transport, cache=cache).complete(turn_request(), timeout_s=30)
    assert caught.value.code == "internal_error" and "503" in caught.value.message
    assert verification_of(other, cache) is None
    make_adapter(choose_model(config(model="gpt-4o-mini")), transport=busy.transport,
                 cache=cache).complete(turn_request(), timeout_s=30)
    assert verification_of(other, cache).admitted


def test_a_refused_key_is_said_without_the_key_and_not_kept():
    cache = VerificationCache()
    service = Service(httpx.Response(401, json={"error": {"message": f"Incorrect API key {KEY}",
                                                          "type": "invalid_request_error"}}))
    choice = choose_model(deepseek())
    with pytest.raises(AdapterError) as caught:
        make_adapter(choice, transport=service.transport, cache=cache).complete(turn_request(), timeout_s=30)
    assert "LLM_API_KEY" in caught.value.message and KEY not in caught.value.message
    assert verification_of(choice, cache) is None


def test_a_retired_deepseek_name_is_said_when_the_check_fails_on_it():
    service = Service(httpx.Response(400, json={"error": {"type": "invalid_request_error",
                                                          "message": "Model Not Exist"}}))
    with pytest.raises(AdapterError) as caught:
        make_adapter(choose_model(deepseek("deepseek-chat")), transport=service.transport,
                     cache=VerificationCache()).complete(turn_request(), timeout_s=30)
    assert "deepseek-flash" in caught.value.message and "2026-07-24" in caught.value.message


def test_a_model_that_does_not_answer_in_time_is_not_kept():
    cache = VerificationCache()

    def slow(request: httpx.Request) -> httpx.Response:
        raise httpx.ReadTimeout("slow", request=request)

    choice = choose_model(ollama("llama3.2"))
    with pytest.raises(AdapterError) as caught:
        make_adapter(choice, transport=httpx.MockTransport(slow), cache=cache).complete(turn_request(), timeout_s=30)
    assert caught.value.code == "timeout" and "ask again" in caught.value.message
    assert verification_of(choice, cache) is None


def test_a_result_is_kept_for_its_time_and_by_provider_address_and_model():
    now = [0.0]
    cache = VerificationCache(clock=lambda: now[0])
    passed = Service(LOOKED_UP, ANSWERED)
    choice = choose_model(config(model="gpt-4.1"))
    good = check_model(choice, OpenAIChatAdapter, budget_s=30, transport=passed.transport)
    cache.put(key_of(choice), good)
    failed = check_model(choose_model(config(model="gpt-5")), OpenAIChatAdapter, budget_s=30,
                         transport=Service(*[text("no")] * (1 + REMINDERS)).transport)
    cache.put(key_of(choose_model(config(model="gpt-5"))), failed)
    assert key_of(choice) == ("openai", OPENAI, "gpt-4.1")
    assert cache.get(key_of(choice)).admitted and not cache.get(("openai", OPENAI, "gpt-5")).admitted
    now[0] = FAILURE_TTL_S + 1
    assert cache.get(("openai", OPENAI, "gpt-5")) is None and cache.get(key_of(choice)) is not None
    now[0] = SUCCESS_TTL_S + 1
    assert cache.get(key_of(choice)) is None
    assert cache.get(("openai", "https://elsewhere.invalid/v1/chat/completions", "gpt-4.1")) is None


def test_nothing_the_check_keeps_or_says_carries_the_key():
    service = Service(LOOKED_UP, ANSWERED)
    choice = choose_model(config(endpoint="https://user:secret-in-url@llm.invalid/v1/chat/completions"))
    verification = check_model(choice, OpenAIChatAdapter, budget_s=30, transport=service.transport)
    assert KEY not in json.dumps(verification.verified) and KEY not in repr(verification)
    failed = check_model(choice, OpenAIChatAdapter, budget_s=30, transport=Service(text("no"), text("no"),
                                                                                    text("no")).transport)
    assert "secret-in-url" not in failed.refusal and "llm.invalid" in failed.refusal


def test_a_whole_turn_with_an_ollama_model_that_ignores_tool_choice(clock, store, fake_ng):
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

    compose = calls(call("compose_answer", {"claims": [{"kind": "unavailable", "result_refs": [],
                                                        "unavailable_reason": "no_access"}]}, "call_c"))
    service = Service(LOOKED_UP, ANSWERED,                      # the connection check
                      text("Let me check the alerts."),         # the turn: plain text first
                      calls(call("alerts_active", {}, "call_x"), reasoning="Alerts first."),
                      then=compose, running=[{"name": "qwen3:14b", "context_length": 40960}])
    cache = VerificationCache()
    runtime = Runtime(config=Config(prompt_profile="compact-v1"), clock=clock, store=store, catalog=StaticCatalog(),
                      ng_factory=lambda ctx, creds: fake_ng)
    model = ollama("qwen3:14b", endpoint="http://ollama.invalid:11434")

    def factory(choice):
        return make_adapter(choice, transport=service.transport, cache=cache)

    message = run_turn(ask_request("What is firing right now?", credentials=credentials(model=model),
                                   turn_token="turn-ollama-1"), runtime, adapter_factory=factory, registry=registry,
                       environ={})
    assert message["claims"][0]["kind"] == "unavailable"
    turn = service.bodies[2:]
    assert all(one["model"] == "qwen3:14b" for one in service.bodies)
    assert turn[0]["messages"][-1]["content"] == "What is firing right now?"
    assert "calling one of the offered tools" in turn[1]["messages"][-1]["content"]
    # the reasoning of the call went back with it on the next request
    assert any(one.get("reasoning") == "Alerts first." for one in turn[2]["messages"])
    assert service.gets == ["http://ollama.invalid:11434/api/ps"]

    checked = sum(1 for one in service.bodies if one["tools"][0]["function"]["name"] == "find_host")
    run_turn(ask_request("And now?", credentials=credentials(model=model), turn_token="turn-ollama-2"), runtime,
             adapter_factory=factory, registry=registry, environ={})
    assert sum(1 for one in service.bodies if one["tools"][0]["function"]["name"] == "find_host") == checked == 2
    assert service.gets == ["http://ollama.invalid:11434/api/ps"]
    assert service.bodies[-1]["messages"][-1]["role"] in ("user", "tool")
    assert KEY not in json.dumps(service.bodies)


def test_a_turn_with_a_model_that_fails_the_check_says_what_it_could_not_do(clock, store, fake_ng):
    from pyxbotagent.agent.runner import run_turn
    from pyxbotagent.core.config import Config
    from pyxbotagent.core.runtime import Runtime
    from pyxbotagent.testing import StaticCatalog, ask_request, credentials
    from pyxbotagent.tools.registry import Registry

    service = Service(*[text("I think it is fine.")] * (1 + REMINDERS))
    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=StaticCatalog(),
                      ng_factory=lambda ctx, creds: fake_ng)
    message = run_turn(ask_request("What is firing right now?", credentials=credentials(model=ollama("phi4")),
                                   turn_token="turn-phi-1"), runtime,
                       adapter_factory=lambda choice: make_adapter(choice, transport=service.transport,
                                                                   cache=VerificationCache()),
                       registry=Registry(), environ={})
    claim = message["claims"][0]
    assert claim["kind"] == "unavailable" and claim["reason_code"] == "unsupported"
    assert "'phi4'" in claim["text"] and "did not call a tool" in claim["text"]
    assert len(service.bodies) == 1 + REMINDERS  # the turn itself never asked the model


# pinned request body: byte-for-byte hashes to catch any accidental wording change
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


@pytest.mark.parametrize("model, before", [
    (deepseek(), "4716a3a46416a694e3b5159decd1b9cdc66dc37500fe6d77aaae9c312ff146bb"),
    (ollama("qwen3:8b"), "56dad956d439e0d01c7f5708b6d6d6142461d817f4225d02b111935bafd8da92"),
    (config(model="Qwen/Qwen3-8B", endpoint="http://vllm.invalid:8000/v1/chat/completions", api_key=None),
     "ab442852159a8ba66c561ce27d824a0cc04a97781eaccafad8fe47e527287511"),
], ids=["deepseek", "ollama", "vllm-as-openai"])
def test_counterexample_the_body_of_a_model_without_the_strict_form_is_the_one_it_got_before(model, before):
    body = OpenAIChatAdapter(choose_model(model)).body_of(pinned_request())
    assert digest(body) == before, json.dumps(body, sort_keys=True)


@pytest.mark.usefixtures("openai_strict_on")
def test_gpt41_gets_the_body_it_got_before_but_for_the_strict_form_of_compose_answer():
    body = OpenAIChatAdapter(choose_model(config())).body_of(pinned_request())
    compose = body["tools"][1]["function"]
    assert compose.pop("strict") is True and compose["parameters"] == strict.variant(PINNED_COMPOSE)
    compose["parameters"] = PINNED_COMPOSE
    assert digest(body) == "cbf5ae15e24da36525ff7ba54ad3bb5e5ae3042f44cadb889039468a652dec67", \
        json.dumps(body, sort_keys=True)
