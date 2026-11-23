"""GET /v1/mcp/tools lists begin_context plus every tool but compose_answer (the chat's own way to end a turn), each
with context_id added to its input schema and an output schema validating under both JSON Schema draft 7 and 2020-12."""

from __future__ import annotations

import re

from jsonschema import Draft7Validator, Draft202012Validator

from pyxbotagent.agent.prompt import COMPOSE_TOOL
from pyxbotagent.agent.runner import default_registry
from pyxbotagent.core import schemas
from pyxbotagent.mcp import BEGIN_CONTEXT, INSTRUCTIONS, TOOL_LIST_REF

CHAT_WORDS = ("compose_answer", "draft", "composer", "claim", "working state")


def test_the_list_needs_the_service_token(mcp):
    refused = mcp.client.get("/v1/mcp/tools")
    assert refused.status_code == 401
    assert refused.json() == {"schema_version": "agent.mcp/1",
                              "error": {"code": "unauthorized", "message": "Missing or wrong bearer token."}}
    wrong = mcp.client.get("/v1/mcp/tools", headers={"Authorization": "Bearer not-the-token"})
    assert wrong.status_code == 401


def test_every_tool_of_the_service_but_compose_answer_and_begin_context_first(mcp):
    listed = mcp.tools()
    assert not schemas.errors(listed, TOOL_LIST_REF)
    names = [tool["name"] for tool in listed["tools"]]
    assert names[0] == BEGIN_CONTEXT
    assert COMPOSE_TOOL not in names
    assert set(names) == {BEGIN_CONTEXT} | (set(schemas.tool_names()) - {COMPOSE_TOOL})
    assert names[1:] == [name for name in default_registry().names() if name != COMPOSE_TOOL]
    assert len(names) == len(set(names))


def test_every_input_schema_takes_the_context_beside_the_tools_own_arguments(mcp):
    for tool in mcp.tools()["tools"]:
        schema = tool["inputSchema"]
        assert schema["type"] == "object", tool["name"]
        Draft7Validator.check_schema(schema)
        Draft202012Validator.check_schema(schema)
        assert "$ref" not in str(schema), tool["name"]  # self-contained
        if tool["name"] == BEGIN_CONTEXT:
            assert set(schema["properties"]) == {"label"}
            continue
        context_id = schema["properties"]["context_id"]
        assert Draft7Validator(context_id).is_valid(None)
        assert Draft7Validator(context_id).is_valid("tc_" + "0123456789abcdef" * 2)
        assert not Draft7Validator(context_id).is_valid("tc_nope")
        own = schemas.inline(schemas.tool_input_ref(tool["name"]))
        # carried and output_unit are the chat's words about its own turns, never offered to a client
        assert set(schema["properties"]) == set(own.get("properties", {})) - {"carried", "output_unit"} | {"context_id"}


def test_every_output_schema_is_an_object_that_is_an_answer_or_a_refusal(mcp):
    for tool in mcp.tools()["tools"]:
        schema = tool["outputSchema"]
        assert schema["type"] == "object" and len(schema["oneOf"]) == 2, tool["name"]
        Draft7Validator.check_schema(schema)
        Draft202012Validator.check_schema(schema)
        answer, error = schema["oneOf"]
        assert set(answer["required"]) == {"answer", "context"}
        assert set(error["required"]) == {"contract", "tool", "error", "context"}
        assert "$ref" not in str(schema), tool["name"]


def test_the_descriptions_say_what_a_tool_is_for_without_the_chats_own_answer(mcp):
    for tool in mcp.tools()["tools"]:
        text = tool["description"].lower()
        assert text.strip(), tool["name"]
        assert not [word for word in CHAT_WORDS if word in text], (tool["name"], tool["description"])


def test_the_instructions_are_the_common_rules_without_the_chats_answer(mcp):
    listed = mcp.tools()
    assert listed["instructions"] == INSTRUCTIONS
    lowered = INSTRUCTIONS.lower()
    assert not [word for word in CHAT_WORDS if word in lowered]
    assert "begin_context" in INSTRUCTIONS and "context_id" in INSTRUCTIONS and "context_expired" in INSTRUCTIONS
    # every tool the instructions name is one the client is offered
    offered = {tool["name"] for tool in listed["tools"]}
    named = {word for word in re.findall(r"\b[a-z]+(?:_[a-z]+)+\b", INSTRUCTIONS) if word in schemas.tool_names()
             or word == BEGIN_CONTEXT}
    assert named and named <= offered


def test_begin_context_repeats_the_same_instructions(mcp):
    answer = mcp.call("begin_context", {"label": "DR cluster"})
    assert answer["body"]["answer"]["instructions"] == mcp.tools()["instructions"]


def test_the_request_models_have_exactly_the_fields_of_their_schema():
    from pyxbotagent.mcp import McpCallRequest, McpCaller

    for model, name in ((McpCaller, "McpCaller"), (McpCallRequest, "McpCallRequest")):
        schema = schemas.documents()[schemas.full_ref("mcp-context")]["$defs"][name]
        assert {field.alias or key for key, field in model.model_fields.items()} == set(schema["properties"]), name


#: The areas a person finds the tools under, in the settings of the chat.
AREAS = ("objects", "metrics", "alerts", "relations", "results", "help")
#: The refs a model reads; a sentence for a person never names them.
REF_MARKS = ("o_", "m_", "s_", "r_", "p_")


def test_every_tool_says_its_area_and_one_sentence_for_a_person(mcp):
    tools = mcp.tools()["tools"]
    for tool in tools:
        assert tool["area"] in AREAS, tool["name"]
        summary = tool["summary"]
        assert 0 < len(summary) <= 140 and summary == summary.strip(), tool["name"]
        assert not [mark for mark in REF_MARKS if mark in summary], (tool["name"], summary)
        # one sentence, not the model's description cut short
        assert summary.endswith(".") and ". " not in summary and summary != tool["description"], tool["name"]
    assert tools[0]["name"] == BEGIN_CONTEXT and tools[0]["area"] == "help"
    # the sentences are the tools' own, so no two tools read alike
    assert len({tool["summary"] for tool in tools}) == len(tools)


def test_counterexample_a_tool_without_its_area_or_sentence_breaks_the_list():
    tool = {"name": "search_objects", "description": "Find it.", "inputSchema": {"type": "object"},
            "outputSchema": {"type": "object", "oneOf": [{}, {}]}}
    assert schemas.errors(tool, "mcp-context#/$defs/McpTool")
    assert schemas.errors({**tool, "area": "objects"}, "mcp-context#/$defs/McpTool")
    assert schemas.errors({**tool, "area": "everything", "summary": "Finds it."}, "mcp-context#/$defs/McpTool")
    assert not schemas.errors({**tool, "area": "objects", "summary": "Finds it."}, "mcp-context#/$defs/McpTool")
