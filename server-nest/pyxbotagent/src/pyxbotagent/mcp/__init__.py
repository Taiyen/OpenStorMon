"""The tools of the agent for an external MCP client, served to Nest (GET /v1/mcp/tools, POST /v1/mcp/call).

instructions  what the client's model is told once (initialize, and again by begin_context)
tools         the tool list: begin_context and every agent tool except compose_answer, with input and output schemas
call          one call: its tool context, the caller's NG key, the tool through the registry, the body and is_error
"""

from .call import (CALL_ANSWER_REF, CALL_REF, SERVICE_ERROR_REF, McpCallRequest, McpCaller, answered,
                   implicit_context_id, run_call, service_error)
from .instructions import BEGIN_CONTEXT, INSTRUCTIONS
from .tools import MCP_CONTRACT, TOOL_LIST_REF, mcp_tool_names, tool_list

__all__ = ["BEGIN_CONTEXT", "CALL_ANSWER_REF", "CALL_REF", "INSTRUCTIONS", "MCP_CONTRACT", "McpCallRequest",
           "McpCaller", "SERVICE_ERROR_REF", "TOOL_LIST_REF", "answered", "implicit_context_id", "mcp_tool_names",
           "run_call", "service_error", "tool_list"]
