"""Ollama keeps anyOf and enum of a tool schema for the model but drops oneOf and const (measured: the branches of
period and every const were gone), so its requests carry those two in the forms it keeps; other providers get the
schemas as before and the registry still checks the full ones."""

from __future__ import annotations

from typing import Any, Iterator

import pytest
from jsonschema import Draft202012Validator

from pyxbotagent.adapters import choose_model
from pyxbotagent.adapters.openai_chat import OpenAIChatAdapter
from pyxbotagent.agent.prompt import chat_message, offered_tools, tool_schemas
from pyxbotagent.agent.runner import default_registry
from pyxbotagent.core.context import ModelConfig

OLLAMA = ModelConfig(provider="ollama", model="qwen3:32b", endpoint="http://ollama.invalid:11434/v1/chat/completions",
                     api_key=None, project_id=None, enabled=True, source="ng-settings")
OPENAI = ModelConfig(provider="openai", model="gpt-4.1", endpoint="https://llm.invalid/v1/chat/completions",
                     api_key="sk-placeholder", project_id=None, enabled=True, source="ng-settings")
NAMED = ("properties", "patternProperties", "$defs", "definitions", "dependentSchemas")
PROFILES = ("full", "compact-v1")


def sent(config: ModelConfig, profile: str) -> tuple[list[dict[str, Any]], list[dict[str, Any]]]:
    registry = default_registry()
    tools = tool_schemas(registry, offered_tools(registry), profile=profile)
    request = {"messages": [chat_message("system", "rules"), chat_message("user", "IOPS of the pools last week?")],
               "tools": tools, "tool_choice": "required", "max_output_tokens": 500}
    body = OpenAIChatAdapter(choose_model(config)).body_of(request)
    return tools, [one["function"] for one in body["tools"]]


def keywords(schema: Any, path: str = "") -> Iterator[tuple[str, str, Any]]:
    """(path, keyword, value) of every schema keyword; property names are names, never keywords."""
    if isinstance(schema, list):
        for position, one in enumerate(schema):
            yield from keywords(one, f"{path}/{position}")
        return
    if not isinstance(schema, dict):
        return
    for key, value in schema.items():
        yield path, key, value
        if key in ("const", "enum", "default", "examples"):
            continue
        if key in NAMED and isinstance(value, dict):
            for name, inner in value.items():
                yield from keywords(inner, f"{path}/{key}/{name}")
        else:
            yield from keywords(value, f"{path}/{key}")


def nodes_of(schema: Any) -> Iterator[dict[str, Any]]:
    """Every schema node of `schema`, itself included."""
    if isinstance(schema, list):
        for one in schema:
            yield from nodes_of(one)
        return
    if not isinstance(schema, dict):
        return
    yield schema
    for key, value in schema.items():
        if key in ("const", "enum", "default", "examples"):
            continue
        if key in NAMED and isinstance(value, dict):
            yield from nodes_of(list(value.values()))
        elif isinstance(value, (dict, list)):
            yield from nodes_of(value)


def expressed(original: Any, projected: Any, path: str = "") -> None:
    """Every oneOf branch of `original` is a branch of the same anyOf, each const a one-value enum, all else equal."""
    if isinstance(original, list):
        assert isinstance(projected, list) and len(projected) == len(original), path
        for position, (one, other) in enumerate(zip(original, projected)):
            expressed(one, other, f"{path}/{position}")
        return
    if not isinstance(original, dict):
        assert projected == original, path
        return
    renamed = {"oneOf": "anyOf", "const": "enum"}
    assert set(projected) == {renamed.get(key, key) for key in original}, path
    for key, value in original.items():
        if key == "const":
            assert projected["enum"] == [value], path
        elif key in ("enum", "default", "examples"):
            assert projected[key] == value, path
        elif key in NAMED and isinstance(value, dict):
            assert set(projected[key]) == set(value), path
            for name, inner in value.items():
                expressed(inner, projected[key][name], f"{path}/{key}/{name}")
        else:
            expressed(value, projected[renamed.get(key, key)], f"{path}/{key}")


@pytest.mark.parametrize("profile", PROFILES)
def test_the_ollama_request_holds_no_oneof_and_no_const(profile):
    tools, functions = sent(OLLAMA, profile)
    assert any(key == "oneOf" for tool in tools for _path, key, _value in keywords(tool["parameters"]))
    found = [(function["name"], path, key) for function in functions
             for path, key, _value in keywords(function["parameters"]) if key in ("oneOf", "const")]
    assert found == []


@pytest.mark.parametrize("profile", PROFILES)
def test_every_former_branch_and_literal_is_still_expressible(profile):
    tools, functions = sent(OLLAMA, profile)
    assert [one["name"] for one in functions] == [one["name"] for one in tools]
    for tool, function in zip(tools, functions):
        expressed(tool["parameters"], function["parameters"], tool["name"])
        assert function["description"] == tool["description"]


def test_each_kind_of_period_is_still_accepted_and_still_told_apart():
    tools, functions = sent(OLLAMA, "full")
    original = next(one for one in tools if one["name"] == "read_metrics")["parameters"]["properties"]["period"]
    projected = next(one for one in functions if one["name"] == "read_metrics")["parameters"]["properties"]["period"]
    periods = [{"kind": "latest"}, {"kind": "calendar", "calendar": "this_week"},
               {"kind": "rolling", "rolling": "lastDay", "count": 2}, {"kind": "date", "date": "2026-09-20"},
               {"kind": "explicit", "start": 1, "end": 2}, {"kind": "previous"}, {"kind": "start_to_end"}]
    for period in periods:
        assert Draft202012Validator(original).is_valid(period), period
        assert Draft202012Validator(projected).is_valid(period), period
    kinds = {branch["properties"]["kind"]["enum"][0] for branch in projected["anyOf"]}
    assert kinds == {one["kind"] for one in periods}
    # the registry's own check keeps the full schema: a kind with another kind's field is still refused there
    registry = default_registry()
    assert "oneOf" in str(registry.input_schema("read_metrics"))
    assert not Draft202012Validator(original).is_valid({"kind": "latest", "calendar": "today"})


def test_no_offered_schema_mixes_the_forms_the_projection_merges():
    for profile in PROFILES:
        tools, _functions = sent(OLLAMA, profile)
        for tool in tools:
            nodes = list(nodes_of(tool["parameters"]))
            assert any("oneOf" in one for one in nodes) or tool["name"] != "read_metrics"
            assert not any("oneOf" in one and "anyOf" in one for one in nodes), tool["name"]
            assert not any("const" in one and "enum" in one for one in nodes), tool["name"]


@pytest.mark.parametrize("profile", PROFILES)
def test_counterexample_openai_gets_the_schemas_unchanged(profile):
    tools, functions = sent(OPENAI, profile)
    assert [one["parameters"] for one in functions] == [one["parameters"] for one in tools]
