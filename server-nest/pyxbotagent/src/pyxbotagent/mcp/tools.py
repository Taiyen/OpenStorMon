"""The tools an MCP client lists: begin_context plus every service tool except compose_answer (the chat writes its
own answer here). Each has a self-contained input/output schema; the output is either McpToolAnswer (or
McpBeginContextAnswer) or McpToolError."""

from __future__ import annotations

from typing import Any

from ..agent.prompt import COMPOSE_TOOL, TOOL_PURPOSES, provider_parameters
from ..core import schemas
from ..core.asked_unit import OUTPUT_UNIT
from ..tools.registry import CARRIED, Registry
from .instructions import BEGIN_CONTEXT, INSTRUCTIONS

#: The contract of the MCP routes of the service (mcp-context.json).
MCP_CONTRACT = "agent.mcp/1"
ANSWER_REF = "mcp-context#/$defs/McpToolAnswer"
BEGIN_ANSWER_REF = "mcp-context#/$defs/McpBeginContextAnswer"
ERROR_REF = "mcp-context#/$defs/McpToolError"
BEGIN_INPUT_REF = "mcp-context#/$defs/BeginContextInput"
CONTEXT_ARG_REF = "mcp-context#/$defs/ContextArg/properties/context_id"
TOOL_LIST_REF = "mcp-context#/$defs/McpToolList"
#: The argument every tool but begin_context takes on top of its own.
CONTEXT_ARG = "context_id"

#: The area and the sentence a person reads of begin_context; every other tool has its own in tools.json.
BEGIN_CONTEXT_AREA = "help"
BEGIN_CONTEXT_SUMMARY = "Starts the context of one conversation; every later call of that conversation names it."

BEGIN_CONTEXT_DESCRIPTION = (
    "Start the tool context of one conversation. Answers its context_id - send it with every later call - when it "
    "expires if nothing uses it, and the instructions again. Call it once at the start of every conversation: the "
    "refs the later calls hand out live in this context and only there.")

#: Purposes rewritten for an MCP client: without the chat's own composer wording or working-state context.
MCP_PURPOSES: dict[str, str] = {
    "read_table": "Read metric and configuration columns together over an exact selection. Each columns entry "
                  "holds metric/property refs from capabilities for one output column. Metrics use the requested "
                  "period and statistic; configuration stays current. Missing columns and coverage remain explicit.",
    "read_properties": "Configuration properties (p_ refs or property names) of objects as they are now, not over "
                       "a period; for 'what is X', every property ref capabilities offers for X - or no property "
                       "named at all, which reads every property NG defines for X, in NG's order. It hands out a p_ "
                       "ref for every property it read (refs_out.measure_refs, with NG's key and label).",
    "narrow_selection": "The part of one whole selection that passes a name part, a platform, explicit objects, "
                        "conditions or a container. A condition reads a configuration property (no axis), or with "
                        "axis 'column' a column of the rows the set was read with: kind, platform, name, or what its "
                        "read gave (change, direction). A word no member carries is judged as asked, and the answer "
                        "says which values the members have; a word that is no value of a column's closed list (a "
                        "direction, a kind) is refused with that list. When nothing is kept, the answer is empty and "
                        "its statement says why.",
    "search_docs": "Passages of the XorMon product manual: how to use, set up or configure the product, or what a "
                   "feature or term means - never this installation's data. Send the person's question whole, in "
                   "English (query). Answer only from band accept: quote the passage of a hit (the first is the "
                   "best) and name its page. clarify: ask which of the pages is meant; after the person picks, call "
                   "again with the same query and page = that file. nothing: the manual has no passage - say so, "
                   "and never answer it from general knowledge.",
    "read_result": "A page of the rows (or of one series' samples) of a stored result. 'show more', 'show all', "
                   "'next', 'the rest' after a list an earlier answer showed is this tool on that list's result (its "
                   "r_ ref), with paging.offset = the number of rows you already have: the page.next_offset of the "
                   "answer that gave you the last of them (null there means nothing is left); nothing is read "
                   "anew.",
    "about": "What the person can ask here: the areas and platforms the caller's key sees with their devices, the "
             "kinds NG records for one platform, the kinds of questions this service answers and what it does not "
             "do. Call it for 'what can you do?' or 'what can I ask about <a platform or an area>?', with platform "
             "or class when the sentence names one (NG keys).",
}


def mcp_tool_names(registry: Registry) -> list[str]:
    """begin_context first, then the service's tools in the registry's order; never compose_answer."""
    return [BEGIN_CONTEXT] + [name for name in registry.names() if name != COMPOSE_TOOL]


def purpose_of(name: str) -> str:
    if name == BEGIN_CONTEXT:
        return BEGIN_CONTEXT_DESCRIPTION
    return MCP_PURPOSES.get(name) or TOOL_PURPOSES.get(name) or f"The tool {name}."


def input_schema(registry: Registry, name: str) -> tuple[dict[str, Any], str | None]:
    """The tool's input schema as an MCP client sees it, plus context_id; also the condition sentence, if any."""
    if name == BEGIN_CONTEXT:
        return schemas.inline(BEGIN_INPUT_REF), None
    schema, condition = provider_parameters(registry.input_schema(name))
    # carried is the chat's word about its own turns, output_unit the chat's conversion: an MCP client has neither
    properties = {key: value for key, value in (schema.get("properties") or {}).items()
                  if key not in (CARRIED, OUTPUT_UNIT)}
    if CONTEXT_ARG in properties:
        raise ValueError(f"the tool {name} has an argument named {CONTEXT_ARG} of its own")
    properties[CONTEXT_ARG] = schemas.inline(CONTEXT_ARG_REF)
    return {**schema, "type": "object", "properties": properties}, condition


def output_schema(name: str) -> dict[str, Any]:
    """The output schema of one tool: an object that is either its answer or a refusal."""
    answer = BEGIN_ANSWER_REF if name == BEGIN_CONTEXT else ANSWER_REF
    return {"type": "object", "oneOf": [schemas.inline(answer), schemas.inline(ERROR_REF)]}


def answer_ref_of(name: str) -> str:
    """The schema of what a tool answers when it answers."""
    return BEGIN_ANSWER_REF if name == BEGIN_CONTEXT else ANSWER_REF


def listed_for_a_person(name: str) -> tuple[str, str]:
    """(area, summary) of a tool for a person, from tools.json's own x-area/x-summary."""
    if name == BEGIN_CONTEXT:
        return BEGIN_CONTEXT_AREA, BEGIN_CONTEXT_SUMMARY
    signature = schemas.tool_signatures()[name]
    return signature["x-area"], signature["x-summary"]


def mcp_tool(registry: Registry, name: str) -> dict[str, Any]:
    schema, condition = input_schema(registry, name)
    purpose = purpose_of(name)
    area, summary = listed_for_a_person(name)
    return {"name": name, "description": f"{purpose} {condition}" if condition else purpose, "area": area,
            "summary": summary, "inputSchema": schema, "outputSchema": output_schema(name)}


def tool_list(registry: Registry) -> dict[str, Any]:
    """GET /v1/mcp/tools: the instructions and every tool (McpToolList)."""
    return {"schema_version": MCP_CONTRACT, "instructions": INSTRUCTIONS,
            "tools": [mcp_tool(registry, name) for name in mcp_tool_names(registry)]}


__all__ = ["ANSWER_REF", "BEGIN_ANSWER_REF", "BEGIN_CONTEXT", "CONTEXT_ARG", "ERROR_REF", "MCP_CONTRACT",
           "MCP_PURPOSES", "TOOL_LIST_REF", "answer_ref_of", "input_schema", "listed_for_a_person", "mcp_tool",
           "mcp_tool_names", "output_schema", "purpose_of", "tool_list"]
