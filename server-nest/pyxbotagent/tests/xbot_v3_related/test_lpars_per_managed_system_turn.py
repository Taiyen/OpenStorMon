"""LPARs per managed system, answered in one turn by aggregate_related over the listed frames."""

from __future__ import annotations

import json
from typing import Any

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import default_registry, run_turn
from pyxbotagent.core import schemas
from pyxbotagent.core.config import Config
from pyxbotagent.core.context import ModelConfig
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.testing import StaticCatalog, ask_request, credentials

from .test_children_counted_per_parent import SERVERS, _frames

ASKED = ("We added new P10 boxes to the HMC last month and I am not sure everything arrived in NG. Can you list all "
         "managed systems and how many LPARs each one has?")
MODEL = ModelConfig(provider="openai", model="gpt-4.1-2025-04-14", endpoint="https://llm.invalid/v1/chat/completions",
                    api_key="sk-placeholder-000000", project_id=None, enabled=True, source="ng-settings")


def _told(request: dict[str, Any]) -> dict[str, Any]:
    message = next(one for one in reversed(request["messages"]) if one.get("role") == "tool")
    return json.loads(message["content"])


def test_the_frames_and_their_lpars_are_one_table_with_every_frame(clock, store, metadata_cache):
    world = _frames({"p10-srv-01": 12, "p10-srv-02": 12, "Power10": 8})
    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=StaticCatalog(),
                      ng_factory=lambda ctx, creds: world)
    asked = [{"form": "count", "about": [], "quantity": "LPARs per managed system"}]

    def per_frame(request: dict[str, Any]) -> dict[str, Any]:
        listed = _told(request)["refs_out"]["selection_ref"]
        return tool_calls(("aggregate_related", {"parent": {"selection_ref": listed}, "child_kind": "vm",
                                                 "statistic": "count"}))

    def drafted(request: dict[str, Any]) -> dict[str, Any]:
        told = _told(request)
        assert "error" not in told, told
        return tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": [
            told["refs_out"]["result_ref"]]}], "asked": asked, "language": "en"}))

    model = ScriptedAdapter([tool_calls(("list_objects", {"scope": SERVERS})), per_frame, drafted, tool_calls()])
    message = run_turn(ask_request(ASKED, credentials=credentials(model=MODEL), turn_token="turn-lpars"), runtime,
                       adapter_factory=lambda choice: model, registry=default_registry(), environ={})

    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["verification"]["passed"], message
    assert claim["text"].startswith("Number of LPARs per Server: p10-srv-01 12; p10-srv-02 12; Power10 8.")
    [table] = [block for block in message["blocks"] if block["type"] == "table"]
    keys = [one["key"] for one in table["config"]["columns"]]
    name, count = keys.index("name"), keys.index("children")
    assert [(row[name]["text"], row[count]) for row in table["config"]["rows_inline"]] == [
        ("p10-srv-01", 12), ("p10-srv-02", 12), ("Power10", 8)]
    offered = [one["name"] for one in model.requests[0]["tools"]]
    assert "aggregate_related" in offered

