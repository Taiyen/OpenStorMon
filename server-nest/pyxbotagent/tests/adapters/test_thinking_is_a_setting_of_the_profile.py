"""Thinking (reasoning_effort) as a per-model profile setting, sent over the OpenAI interface; unmeasured models keep
their provider default. All addresses and keys are placeholders."""

from __future__ import annotations

import pytest

from pyxbotagent.adapters import ModelUnusable, OpenAIChatAdapter, choose_model, model_config_for, profiles
from pyxbotagent.adapters.base import REASONING_VAR, reasoning_override
from pyxbotagent.agent.prompt import chat_message
from pyxbotagent.core.context import ModelConfig

OVERRIDE = {"PYXBOT_AGENT_MODEL_OVERRIDE": "1", "PYXBOT_AGENT_MODEL_PROVIDER": "ollama", "PYXBOT_AGENT_MODEL_MODEL": "qwen3.5:9b-ctx32k",
            "PYXBOT_AGENT_MODEL_ENDPOINT": "http://ollama.invalid:11434"}


def request() -> dict:
    tools = [{"name": "search_objects", "description": "Find objects.",
              "parameters": {"type": "object", "properties": {"query": {"type": "string"}}}}]
    return {"profile_id": "P-X", "tools": tools, "tool_choice": "required", "max_output_tokens": 2000,
            "stream": False, "metadata": {"thread_id": None, "turn_seq": 1, "call_no": 1},
            "messages": [chat_message("user", "CPU of app01?")]}


def ollama(model: str) -> ModelConfig:
    return ModelConfig(provider="ollama", model=model, endpoint="http://ollama.invalid:11434/v1/chat/completions",
                       api_key=None, project_id=None, enabled=True, source="ng-settings")


GPT41 = ModelConfig(provider="openai", model="gpt-4.1", endpoint="https://llm.invalid/v1/chat/completions",
                    api_key="placeholder-model-key-0123456789abcdef", project_id=None, enabled=True,
                    source="ng-settings")


@pytest.mark.parametrize("config", [GPT41, ollama("gemma4:12b-ctx64k"), ollama("qwen3:32b")])
def test_a_model_is_sent_no_thinking_setting_unless_its_measurement_chose_one(config):
    choice = choose_model(config)
    assert choice.shape.get("reasoning_effort") is None
    assert "reasoning_effort" not in OpenAIChatAdapter(choice).body_of(request())


@pytest.mark.parametrize("model", ["qwen3.5:9b-ctx64k", "qwen3.5:9b-ctx32k", "qwen3.5"])
def test_qwen35_is_asked_with_thinking_off_as_its_measurement_chose(model):
    choice = choose_model(ollama(model))
    assert choice.profile_id == "P-OLLAMA-QWEN3.5"
    assert OpenAIChatAdapter(choice).body_of(request())["reasoning_effort"] == "none"
    # a setting of the profile, not of the override: the run summary names only what an override set
    assert "reasoning_effort" not in choice.summary()


def test_the_local_profiles_say_what_their_measurement_chose():
    qwen = profiles.shape_of(profiles.profile_for("ollama", "qwen3.5"))
    gemma = profiles.shape_of(profiles.profile_for("ollama", "gemma4"))
    assert qwen["reasoning_effort"] == "none"
    # gemma4 thinks by default and was measured better so: its setting stays the model's own
    assert "reasoning_effort" in gemma and gemma["reasoning_effort"] is None
    assert profiles.carries_reasoning_effort(profiles.profile_for("ollama", "gemma4"))


def test_counterexample_the_dev_override_still_measures_qwen35_thinking():
    environ = {**OVERRIDE, REASONING_VAR: "high"}
    choice = choose_model(model_config_for(None, "dev", environ), reasoning_effort=reasoning_override("dev", environ))
    assert OpenAIChatAdapter(choice).body_of(request())["reasoning_effort"] == "high"


@pytest.mark.parametrize("value", ["none", "low", "high"])
def test_the_dev_override_sends_the_setting_it_names(value):
    environ = {**OVERRIDE, REASONING_VAR: value}
    config = model_config_for(None, "dev", environ)
    choice = choose_model(config, reasoning_effort=reasoning_override("dev", environ))
    body = OpenAIChatAdapter(choice).body_of(request())
    assert body["reasoning_effort"] == value
    assert f"reasoning_effort {value}" in choice.summary()


def test_the_setting_is_read_only_on_the_dev_channel_with_the_override_on():
    assert reasoning_override("chat", {**OVERRIDE, REASONING_VAR: "none"}) is None
    assert reasoning_override("dev", {REASONING_VAR: "none"}) is None
    assert reasoning_override("dev", dict(OVERRIDE)) is None


def test_a_setting_the_providers_do_not_know_is_refused_with_the_ones_they_do():
    with pytest.raises(ModelUnusable) as refused:
        reasoning_override("dev", {**OVERRIDE, REASONING_VAR: "off"})
    said = refused.value.message
    assert "'off'" in said and "none" in said and REASONING_VAR in said


def test_a_whole_dev_turn_asks_the_model_with_the_setting_on_every_request(clock, store, fake_ng):
    import json

    import httpx

    from pyxbotagent.adapters import VerificationCache, make_adapter
    from pyxbotagent.agent.runner import run_turn
    from pyxbotagent.core.config import Config
    from pyxbotagent.core.runtime import Runtime
    from pyxbotagent.testing import StaticCatalog, ask_request, chat_context, credentials
    from pyxbotagent.tools.registry import Registry

    bodies: list[dict] = []
    counted: list[dict] = []

    def answer(name: str, arguments: dict) -> dict:
        return {"id": "c", "model": "m", "usage": {"prompt_tokens": 10, "completion_tokens": 5},
                "choices": [{"index": 0, "finish_reason": "tool_calls", "message": {
                    "role": "assistant", "content": None,
                    "tool_calls": [{"id": "call_1", "type": "function",
                                    "function": {"name": name, "arguments": json.dumps(arguments)}}]}}]}

    script = [answer("find_host", {"name": "app01"}), answer("give_answer", {"host": "app01", "cpu_percent": 42.5}),
              answer("compose_answer", {"claims": [{"kind": "unavailable", "result_refs": [],
                                                    "unavailable_reason": "no_access"}]})]

    def service(request: httpx.Request) -> httpx.Response:
        if request.method == "GET":
            return httpx.Response(200, json={"models": [{"name": "qwen3.5:9b-ctx32k", "context_length": 262_144}]})
        body = json.loads(request.content)
        if request.url.path.endswith("/api/chat"):  # the check has the server count the instructions and tools
            counted.append(body)
            return httpx.Response(200, json={"model": "m", "message": {"role": "assistant", "content": ""},
                                             "done": True, "done_reason": "length"})
        bodies.append(body)
        return httpx.Response(200, json=script[min(len(bodies) - 1, len(script) - 1)])

    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=StaticCatalog(),
                      ng_factory=lambda ctx, creds: fake_ng)
    environ = {**OVERRIDE, REASONING_VAR: "none"}
    message = run_turn(ask_request("Anything firing?", context=chat_context(channel="dev"),
                                   credentials=credentials(model=None), turn_token="dev-1"), runtime,
                       adapter_factory=lambda choice: make_adapter(choice, transport=httpx.MockTransport(service),
                                                                   cache=VerificationCache()),
                       registry=Registry(), environ=environ)
    # every request carries the setting; on Ollama's own interface, reasoning_effort none is sent as think false
    assert message["state"] == "ready" and len(bodies) >= 3 and len(counted) == 1
    assert all(one["reasoning_effort"] == "none" for one in bodies)
    assert counted[0]["think"] is False and "reasoning_effort" not in counted[0]
    assert any("reasoning_effort none" in step["summary"] for step in message["trace"])


@pytest.mark.parametrize("provider, model, endpoint", [
    ("anthropic", "claude-haiku-4-5", "https://llm.invalid/v1/messages"),
    ("deepseek", "deepseek-flash", "https://llm.invalid/chat/completions"),
])
def test_the_setting_is_refused_where_the_request_cannot_carry_it(provider, model, endpoint):
    # Anthropic has no reasoning_effort field, and DeepSeek's own thinking switch is kept off - neither could honor this
    environ = {"PYXBOT_AGENT_MODEL_OVERRIDE": "1", "PYXBOT_AGENT_MODEL_PROVIDER": provider, "PYXBOT_AGENT_MODEL_MODEL": model,
               "PYXBOT_AGENT_MODEL_ENDPOINT": endpoint, "PYXBOT_AGENT_MODEL_API_KEY": "placeholder-model-key-0123456789",
               REASONING_VAR: "none"}
    config = model_config_for(None, "dev", environ)
    with pytest.raises(ModelUnusable) as refused:
        choose_model(config, reasoning_effort=reasoning_override("dev", environ))
    said = refused.value.message
    assert REASONING_VAR in said and "'none'" in said and model in said
    assert "placeholder-model-key" not in said


@pytest.mark.parametrize("model", ["gpt-5", "gpt-5-mini", "gpt-5-nano"])
def test_gpt5_is_asked_with_low_thinking_so_a_turn_fits_its_time(model):
    config = ModelConfig(provider="openai", model=model, endpoint="https://llm.invalid/v1/chat/completions",
                         api_key="placeholder-model-key-0123456789abcdef", project_id=None, enabled=True,
                         source="ng-settings")
    assert OpenAIChatAdapter(choose_model(config)).body_of(request())["reasoning_effort"] == "low"
