"""platform_events is offered to the model and to MCP, and a whole turn over it ends in a checked answer."""

from __future__ import annotations

import json
from typing import Any

from pyxbotagent.adapters import ScriptedAdapter, choose_model
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent import prompt
from pyxbotagent.agent.runner import chat_request_tokens, default_registry, run_turn
from pyxbotagent.core import schemas
from pyxbotagent.core.config import Config
from pyxbotagent.core.context import ModelConfig
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.mcp.tools import mcp_tool_names
from pyxbotagent.testing import StaticCatalog, ask_request, credentials, turn_world
from pyxbotagent.tools import about

from .conftest import CLUSTER

ASKED = f"any critical events on {CLUSTER} in the last 7 days?"
OFFLINE = ModelConfig(provider="ollama", model="qwen3.5:9b-ctx64k",
                      endpoint="http://ollama.invalid:11434/v1/chat/completions", api_key=None, project_id=None,
                      enabled=True, source="ng-settings")
#: The most the tool may add to the first request, by the estimate the context check uses; its period alone is half.
MOST_ADDED_TOKENS = 3_600


def _told(request: dict[str, Any]) -> dict[str, Any]:
    message = next(one for one in reversed(request["messages"]) if one.get("role") == "tool")
    return json.loads(message["content"])


def test_a_turn_reads_the_cluster_events_and_ends_in_a_checked_count(lab, events_ng, clock, store, labelled, hold):
    lab.nutanix("2026-09-18T10:16:35", "kCritical",
                "Host NTNX-Block-1B disk NXB3F6F7C7-D3 reported predictive failure.")
    lab.nutanix("2026-09-18T10:15:05", "kWarning", "Latency above SLA.")
    cluster = hold("ntnx-1")
    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=StaticCatalog(),
                      ng_factory=lambda ctx, creds: events_ng)

    def drafted(request: dict[str, Any]) -> dict[str, Any]:
        told = _told(request)
        assert "error" not in told, told
        return tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": [
            told["refs_out"]["result_ref"]]}], "language": "en"}))

    model = ScriptedAdapter([tool_calls(("platform_events", {"subject": {"object_ref": cluster},
                                                             "period": {"kind": "rolling", "rolling": "lastWeek"},
                                                             "severity": ["critical"]})), drafted, tool_calls()])
    message = run_turn(ask_request(ASKED, credentials=credentials(model=turn_world.model_config()),
                                   turn_token="turn-events"), runtime, adapter_factory=lambda choice: model,
                       registry=default_registry(), environ={})

    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["verification"]["passed"] and claim["count"] == 1, message
    [table] = [block for block in message["blocks"] if block["type"] == "table"]
    labels = [one["label"] for one in table["config"]["columns"]]
    assert "Severity" in labels and "Message" in labels
    offered = {one["name"]: one for one in model.requests[0]["tools"]}
    assert "platform_events" in offered
    assert "Not NG's alert rules" in offered["platform_events"]["description"]
    assert "Backs claims: count, absence." in offered["platform_events"]["description"]


def test_the_tool_is_offered_to_mcp_said_by_about_and_kept_small():
    registry = default_registry()
    assert "platform_events" in mcp_tool_names(registry)
    assert "platform_events" in {tool for kind in about.QUESTION_KINDS for tool in kind.tools}
    names = prompt.offered_tools(registry)
    choice = choose_model(OFFLINE)
    full = chat_request_tokens(choice, prompt.tool_schemas(registry, names), None)
    without = chat_request_tokens(choice, prompt.tool_schemas(
        registry, [name for name in names if name != "platform_events"]), None)
    assert 0 < full - without < MOST_ADDED_TOKENS, full - without
