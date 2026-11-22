"""compose_answer's strict-mode schema variant (for providers that enforce tool-argument schemas), derived from the
source schema, and which models actually get it. All names here are placeholders."""

from __future__ import annotations

import copy
import dataclasses
import json
from typing import Any, Iterator

import pytest

from pyxbotagent.adapters import choose_model, strict
from pyxbotagent.adapters.anthropic import AnthropicMessagesAdapter
from pyxbotagent.adapters.openai_chat import OpenAIChatAdapter, plain_unions
from pyxbotagent.adapters.verify import ANSWER_TOOL
from pyxbotagent.agent.prompt import COMPOSE_TOOL, chat_message, tool_schemas
from pyxbotagent.core.context import ModelConfig
from pyxbotagent.tools.registry import Registry

#: What the strict form never carries.
LEFT_OUT = ("minLength", "maxLength", "pattern", "format", "minimum", "maximum", "exclusiveMinimum",
            "exclusiveMaximum", "multipleOf", "minItems", "maxItems", "uniqueItems", "minProperties", "maxProperties",
            "patternProperties", "unevaluatedProperties", "unevaluatedItems", "contains", "minContains", "maxContains",
            "propertyNames", "default", "examples", "deprecated", "readOnly", "writeOnly", "$comment", "const",
            "oneOf", "allOf", "not", "if", "then", "else", "$ref", "$defs")


def config(**overrides: Any) -> ModelConfig:
    fields: dict[str, Any] = {"provider": "openai", "model": "gpt-4.1", "endpoint": "https://llm.invalid/v1/chat/"
                              "completions", "api_key": "placeholder-key-0000", "project_id": None, "enabled": True,
                              "source": "ng-settings"}
    fields.update(overrides)
    return ModelConfig(**fields)


def compose_source() -> dict[str, Any]:
    return tool_schemas(Registry(), [COMPOSE_TOOL])[0]["parameters"]


def turn_request(tool_choice: Any = "required") -> dict[str, Any]:
    tools = [{"name": "search_objects", "description": "Find objects.",
              "parameters": {"type": "object", "properties": {"query": {"type": "string", "minLength": 1}},
                             "required": ["query"]}},
             {"name": COMPOSE_TOOL, "description": "End the turn.", "parameters": compose_source()}]
    return {"profile_id": "P-X", "tools": tools, "tool_choice": tool_choice, "max_output_tokens": 2000,
            "stream": False, "metadata": {"thread_id": None, "turn_seq": 1, "call_no": 1},
            "messages": [chat_message("system", "rules", cache_boundary=True), chat_message("user", "CPU of app01?")]}


def nodes(schema: Any, path: str = "") -> Iterator[tuple[str, dict[str, Any]]]:
    """Every schema inside `schema`, with where it is."""
    if not isinstance(schema, dict):
        return
    yield path or "(root)", schema
    for name, inner in (schema.get("properties") or {}).items():
        yield from nodes(inner, f"{path}/{name}")
    if isinstance(schema.get("items"), dict):
        yield from nodes(schema["items"], f"{path}/items")
    for key in ("anyOf", "oneOf", "allOf"):
        for position, inner in enumerate(schema.get(key) or []):
            yield from nodes(inner, f"{path}/{key}/{position}")


def without_strict(choice):
    # same model minus schema enforcement, to build the "before" request for comparison
    capabilities = {**choice.profile["capabilities"], "json_schema_output": False}
    return dataclasses.replace(choice, profile={**choice.profile, "capabilities": capabilities})


def test_the_strict_form_of_compose_answer_closes_every_object_and_leaves_out_what_strict_mode_cannot_carry():
    source = compose_source()
    made = strict.variant(source)
    for where, node in nodes(made):
        if node.get("type") == "object" or "properties" in node:
            assert node.get("additionalProperties") is False, where
            assert node.get("required") == list(node.get("properties") or {}), where
        assert not set(node) & set(LEFT_OUT), (where, sorted(set(node) & set(LEFT_OUT)))
    # the empty measure hint the source allows is kept, as a value of its own
    hint = made["properties"]["claims"]["items"]["properties"]["measure_ref"]["anyOf"]
    assert {"type": "string", "enum": [""]} in hint
    assert strict.looseness(source) == []
    sizes = strict.size(made)
    print(f"strict compose_answer: {sizes}")
    assert sizes["depth"] == 4, sizes
    assert sizes["properties_total"] > 0 and sizes["enum_values_total"] > 0, sizes


def test_the_ask_restated_is_one_flat_list_strict_mode_asks_for_or_takes_as_null():
    from jsonschema import Draft202012Validator

    source = compose_source()
    assert "asked" not in source["required"]  # the model may leave it out
    made = strict.variant(source)
    asked = made["properties"]["asked"]
    assert "asked" in made["required"] and Draft202012Validator(asked).is_valid(None)
    item = asked["items"]
    assert Draft202012Validator(asked).is_valid([
        {"form": "count", "about": [], "quantity": None, "evidence": None, "in_state": None}])
    assert not Draft202012Validator(asked).is_valid("count")
    assert item["required"] == ["form", "about", "quantity", "evidence", "in_state"] and "yes_no" in item["properties"]["form"]["enum"]
    assert strict.size(made)["depth"] == 4  # no deeper than the claim drafts already are


def test_the_strict_form_is_made_the_same_every_time_and_never_changes_its_source():
    source = compose_source()
    kept = copy.deepcopy(source)
    first, second = strict.variant(source), strict.variant(copy.deepcopy(source))
    assert json.dumps(first) == json.dumps(second)
    assert source == kept
    first["properties"].clear()
    assert strict.variant(source) == second  # what one caller does with its copy reaches no other


@pytest.mark.parametrize("schema, name", [(compose_source(), "compose_answer"),
                                          (ANSWER_TOOL["parameters"], "give_answer")])
def test_every_key_that_may_be_left_out_already_takes_null_in_the_source(schema, name):
    # every optional key must already allow null in the source, since strict mode can't add one itself
    assert strict.optional_without_null(schema) == [], name


def test_the_rules_of_the_strict_form_on_a_small_schema():
    source = {"type": "object", "properties": {
        "kind": {"enum": ["a", "b"]},
        "note": {"type": "string", "maxLength": 10},
        "count": {"type": ["integer", "null"], "minimum": 1},
        "mode": {"oneOf": [{"const": "x"}, {"type": "null"}]},
        "both": {"allOf": [{"type": "string"}], "description": "said"},
        "free": {"type": "object", "properties": {"k": {"type": "string"}}, "additionalProperties": True},
    }, "required": ["kind"], "additionalProperties": False}
    made = strict.variant(source)
    properties = made["properties"]
    assert made["required"] == ["kind", "note", "count", "mode", "both", "free"]
    assert made["additionalProperties"] is False
    assert properties["kind"] == {"enum": ["a", "b"], "type": "string"}
    # an optional key whose schema does not take null takes it now
    assert properties["note"] == {"type": ["string", "null"]}
    assert properties["count"] == {"type": ["integer", "null"]}
    assert properties["mode"] == {"anyOf": [{"enum": ["x"], "type": "string"}, {"type": "null"}]}
    # what the strict form had to leave out, or to close, is said
    assert strict.looseness(source) == ["mode: oneOf is sent as anyOf", "both: allOf is left out",
                                        "free: keys beyond its properties are refused"]


def test_gpt41_is_asked_as_before_because_the_chat_keeps_strict_off():
    # strict drafts measured longer, slower and more often refused, so the switch defaults off
    choice = choose_model(config())
    body = OpenAIChatAdapter(choice).body_of(turn_request())
    assert "strict" not in json.dumps(body)
    assert body["tools"] == OpenAIChatAdapter(without_strict(choice)).body_of(turn_request())["tools"]


@pytest.mark.usefixtures("openai_strict_on")
def test_gpt41_is_asked_with_compose_answer_in_its_strict_form_and_nothing_else_changes():
    choice = choose_model(config())
    request = turn_request()
    body = OpenAIChatAdapter(choice).body_of(request)
    before = OpenAIChatAdapter(without_strict(choice)).body_of(request)
    assert "strict" not in json.dumps(before)
    compose = next(one for one in body["tools"] if one["function"]["name"] == COMPOSE_TOOL)
    assert compose["function"]["strict"] is True
    assert compose["function"]["parameters"] == strict.variant(request["tools"][1]["parameters"])
    # the other tool and every other field of the body are exactly as before
    rest = {key: value for key, value in body.items() if key != "tools"}
    assert json.dumps(rest, sort_keys=True) == json.dumps({key: value for key, value in before.items()
                                                           if key != "tools"}, sort_keys=True)
    assert body["tools"][0] == before["tools"][0]
    assert {**compose["function"], "parameters": None, "strict": None} == \
        {**before["tools"][1]["function"], "parameters": None, "strict": None}
    assert body["parallel_tool_calls"] is False


@pytest.mark.usefixtures("openai_strict_on")
def test_a_reasoning_model_of_openai_is_asked_strict_and_worded_as_before():
    choice = choose_model(config(model="gpt-5"))
    body = OpenAIChatAdapter(choice).body_of(turn_request({"name": COMPOSE_TOOL}))
    compose = body["tools"][1]["function"]
    assert compose["strict"] is True
    assert body["max_completion_tokens"] == 2000 and "max_tokens" not in body and "temperature" not in body


@pytest.mark.parametrize("model", [
    config(provider="deepseek", model="deepseek-flash", endpoint="https://deepseek.invalid/chat/completions"),
    config(provider="ollama", model="qwen3:8b", endpoint="http://ollama.invalid:11434/v1/chat/completions",
           api_key=None),
    config(model="Qwen/Qwen3-8B", endpoint="http://vllm.invalid:8000/v1/chat/completions", api_key=None),
    config(model="gpt-6-astra"),
], ids=["deepseek", "ollama", "vllm-as-openai", "openai-without-a-profile"])
def test_counterexample_every_other_model_of_the_openai_interface_gets_the_request_it_got_before(model):
    choice = choose_model(model)
    assert not strict.enabled_for(choice)
    request = turn_request()
    body = OpenAIChatAdapter(choice).body_of(request)
    assert "strict" not in json.dumps(body)
    sent = [one["parameters"] for one in request["tools"]]
    if model.provider == "ollama":
        # Ollama drops oneOf and const, so they go in the forms it keeps
        sent = [plain_unions(one) for one in sent]
    assert [one["function"]["parameters"] for one in body["tools"]] == sent
    assert json.dumps(body, sort_keys=True) == json.dumps(OpenAIChatAdapter(without_strict(choice)).body_of(request),
                                                          sort_keys=True)


def test_counterexample_claude_gets_the_request_it_got_before():
    choice = choose_model(config(provider="anthropic", model="claude-sonnet-5",
                                 endpoint="https://api.anthropic.invalid/v1/messages"))
    assert not strict.enabled_for(choice)
    request = turn_request()
    body = AnthropicMessagesAdapter(choice).body_of(request)
    assert "strict" not in json.dumps(body)
    assert [one["input_schema"] for one in body["tools"]] == [one["parameters"] for one in request["tools"]]
