"""A model server that refuses a schema keyword in a tool (vLLM's guidance backend and uniqueItems) still gets every
tool, and what a server says when it refuses a request lands in the log without the key. All keys and addresses are
placeholders."""

from __future__ import annotations

import json
import logging

import httpx
import pytest

from pyxbotagent.adapters import VerificationCache, choose_model, make_adapter, posting
from pyxbotagent.adapters.base import AdapterError
from pyxbotagent.agent import compact_prompt, declared
from pyxbotagent.agent.prompt import SERVER_REFUSED_KEYWORDS, offered_tools, tool_schemas, without_refused_keywords
from pyxbotagent.agent.runner import default_registry
from pyxbotagent.core.context import ModelConfig

KEY = "placeholder-model-key-0123456789abcdef"
VLLM = "https://llm.invalid/v1/chat/completions"
#: The tools whose source schema says uniqueItems.
WITH_UNIQUE_ITEMS = ("read_table", "read_capacity_table", "health_history")


def vllm() -> ModelConfig:
    return ModelConfig(provider="openai", model="llama-placeholder", endpoint=f"{VLLM}?tenant=a", api_key=KEY,
                       project_id=None, enabled=True, source="ng-settings")


def turn_request() -> dict:
    return {"profile_id": "P-X", "tool_choice": "required", "max_output_tokens": 2000, "stream": False,
            "tools": [{"name": "compose_answer", "description": "End the turn.",
                       "parameters": {"type": "object", "properties": {}}}],
            "metadata": {"thread_id": None, "turn_seq": 1, "call_no": 1},
            "messages": [{"role": "user", "content": "CPU of app01?"}]}


@pytest.mark.parametrize("profile", ["full", compact_prompt.PROFILE])
def test_no_offered_tool_carries_a_keyword_a_server_refuses(profile):
    registry = default_registry()
    tools = declared.offered(tool_schemas(registry, offered_tools(registry), profile=profile), profile=profile)
    assert {"read_table", "read_capacity_table", "health_history", declared.DECLARE_TOOL} <= {t["name"] for t in tools}
    for keyword in SERVER_REFUSED_KEYWORDS:
        assert f'"{keyword}"' not in json.dumps(tools)


def test_the_registry_still_checks_what_the_model_is_not_told():
    registry = default_registry()
    for name in WITH_UNIQUE_ITEMS:
        assert '"uniqueItems"' in json.dumps(registry.input_schema(name)), name


def test_a_property_or_a_value_that_happens_to_be_named_so_is_kept():
    schema = {"type": "object",
              "properties": {"uniqueItems": {"type": "array", "uniqueItems": True, "items": {"enum": ["uniqueItems"]}}},
              "anyOf": [{"type": "array", "uniqueItems": True}], "default": {"uniqueItems": True}}
    assert without_refused_keywords(schema) == {
        "type": "object", "properties": {"uniqueItems": {"type": "array", "items": {"enum": ["uniqueItems"]}}},
        "anyOf": [{"type": "array"}], "default": {"uniqueItems": True}}


def test_what_the_server_said_is_logged_without_the_key(caplog):
    said = {"error": {"message": f'Grammar error: Unimplemented keys: ["uniqueItems"] (key {KEY})',
                      "type": "BadRequestError", "code": 400}}
    transport = httpx.MockTransport(lambda request: httpx.Response(400, json=said))
    with caplog.at_level(logging.WARNING, logger="pyxbotagent.adapters"), pytest.raises(AdapterError) as caught:
        make_adapter(choose_model(vllm()), transport=transport, cache=VerificationCache()).complete(turn_request(),
                                                                                                      timeout_s=30)
    assert "400" in caught.value.message and "Unimplemented" not in caught.value.message
    [line] = [record.getMessage() for record in caplog.records if record.name == "pyxbotagent.adapters"]
    assert "https://llm.invalid/v1/chat/completions answered 400" in line
    assert "Unimplemented keys" in line and "uniqueItems" in line
    assert KEY not in line and "tenant" not in line and "[hidden]" in line


def test_a_long_answer_is_cut(caplog):
    transport = httpx.MockTransport(lambda request: httpx.Response(503, text="busy " * 400))
    adapter = make_adapter(choose_model(vllm()), transport=transport, cache=VerificationCache())
    with caplog.at_level(logging.WARNING, logger="pyxbotagent.adapters"), pytest.raises(AdapterError):
        adapter.complete(turn_request(), timeout_s=30)
    [line] = [record.getMessage() for record in caplog.records if record.name == "pyxbotagent.adapters"]
    assert len(line.split(" answered 503: ", 1)[1]) == posting.REFUSAL_CHARS
