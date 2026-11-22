"""Nest's MCP tests replay tests/fixtures/mcp/calls.json against a real MCP client instead of hand-written shapes, so
this file's tools/bodies must stay exactly what the agent serves; regenerate with PYXBOT_AGENT_RECORD_FIXTURES=1 and review the diff."""

from __future__ import annotations

import json
import os
from pathlib import Path

from pyxbotagent.tools import identity

FIXTURE = Path(__file__).resolve().parents[1] / "fixtures" / "mcp" / "calls.json"
PLACEHOLDER_CONTEXT = "tc_" + "0" * 32


def _recorded(mcp, estate) -> dict:
    listed = {tool["name"]: tool for tool in mcp.tools()["tools"]}
    estate.architecture().search("nosuchvm")
    for part in identity.near_pieces("nosuchvm"):
        # NG knows no name close to it either
        mcp.ng.add("GET", "architecture/search", params={"search": part, "name_op": "contains", "limit": 200},
                   response={"metadata": {"start": 0, "end": 199, "max": 0, "page": 0, "total": 0}, "items": []})
    mcp.ng.add("GET", "architecture/search", params={"search": "app01", "limit": 200},
               error={"status": 500, "body": "Internal Server Error"})
    empty = mcp.call("search_objects", {"query": "nosuchvm"})
    failed = mcp.call("search_objects", {"query": "app01"})
    begun = mcp.call("begin_context", {"label": "DR cluster"})
    begun["body"]["answer"]["context_id"] = begun["body"]["context"]["context_id"] = PLACEHOLDER_CONTEXT
    return {
        "tools": [listed["begin_context"], listed["search_objects"]],
        "calls": [{"tool": "search_objects", "body": empty["body"], "is_error": empty["is_error"]},
                  {"tool": "search_objects", "body": failed["body"], "is_error": failed["is_error"]},
                  {"tool": "begin_context", "body": begun["body"], "is_error": begun["is_error"]}],
    }


def test_the_recorded_tools_and_bodies_are_what_agent_lists_and_serves(mcp, estate):
    document = _recorded(mcp, estate)
    assert [one["is_error"] for one in document["calls"]] == [False, True, False]
    if os.environ.get("PYXBOT_AGENT_RECORD_FIXTURES") == "1":
        FIXTURE.parent.mkdir(parents=True, exist_ok=True)
        FIXTURE.write_text(json.dumps(document, indent=1, ensure_ascii=False) + "\n", encoding="utf-8")
    assert json.loads(FIXTURE.read_text(encoding="utf-8")) == document
