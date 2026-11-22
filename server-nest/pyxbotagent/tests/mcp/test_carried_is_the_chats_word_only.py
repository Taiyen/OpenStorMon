"""carried is the chat's word about its own turns: an MCP client is never offered it, and a call that sends it anyway
runs and is kept without it."""

from __future__ import annotations

from tests.measure.test_table import record_table


def test_no_tool_offers_carried_to_a_client(mcp):
    tools = {one["name"]: one["inputSchema"] for one in mcp.tools()["tools"]}
    assert "read_metrics" in tools and not [name for name, schema in tools.items()
                                            if "carried" in schema.get("properties", {})]


def test_a_call_sending_carried_runs_and_is_kept_without_it(mcp):
    scope = record_table(mcp.ng)
    context = mcp.begin()
    listing = mcp.call("list_objects", {"context_id": context, "scope": scope})["body"]["answer"]
    offered = mcp.call("capabilities", {"context_id": context, "scope": scope})["body"]["answer"]
    refs = {one["key"]: one["ref"] for one in offered["refs_out"]["measure_refs"]}
    reply = mcp.call("read_table", {"context_id": context, "selection_ref": listing["refs_out"]["selection_ref"],
                                    "columns": [[refs["capacity_total"]]], "values": "last",
                                    "period": {"kind": "latest"}, "carried": True})
    assert not reply["is_error"]
    kept = [record.args for records in mcp.store._tool_calls.values() for record in records
            if record.tool == "read_table"]
    assert kept and "carried" not in kept[-1]
