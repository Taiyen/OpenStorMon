"""begin_context passes NG's UI base through so the model can link object pages; a long call is refused inside the
service before an MCP client or Nest gives up on it."""

from __future__ import annotations

from pyxbotagent.mcp import BEGIN_CONTEXT
from pyxbotagent.mcp.call import CALL_BUDGET_S

#: DEFAULT_REQUEST_TIMEOUT_MSEC of @modelcontextprotocol/sdk
SDK_CLIENT_WAITS_S = 60
#: XBOT_MCP_CALL_TIMEOUT_MS in pyxbot-mcp.service.ts
NEST_WAITS_S = 55


def test_begin_context_passes_on_the_ui_base_nest_sends(mcp):
    answer = mcp.call(BEGIN_CONTEXT, {}, ui_base="https://xormon.example.test")
    assert answer["is_error"] is False
    assert answer["body"]["answer"]["ui_base"] == "https://xormon.example.test"


def test_begin_context_without_a_ui_base_says_null(mcp):
    answer = mcp.call(BEGIN_CONTEXT, {})
    assert answer["body"]["answer"]["ui_base"] is None


def test_a_call_ends_inside_the_service_before_nest_or_the_client_gives_up():
    assert CALL_BUDGET_S < NEST_WAITS_S < SDK_CLIENT_WAITS_S
