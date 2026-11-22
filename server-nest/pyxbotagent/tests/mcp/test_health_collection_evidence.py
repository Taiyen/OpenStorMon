"""MCP receives the same collection evidence as chat, under the caller's own context."""

import pytest

from pyxbotagent.core import schemas


@pytest.mark.parametrize("fails", [False, True])
def test_health_verdict_keeps_connection_evidence_without_inventing_a_device(mcp, estate, clock, fails):
    estate.architecture()
    mcp.ng.add("GET", "global_status", response=[
        {"item_id": "vm-1", "label": "app01", "hw_type": "vmware", "subsystem": "vm",
         "status": "ok", "connection_status": "ok", "data_status": "ok", "updatedAt": clock()}])
    row = {"asked_item_ids": [], "connection": {"hostcfg_id": "conn-1", "label": "collector-off-page",
           "hw_type": "vmware", "enabled": True}, "devices": [],
           "state": {"connection": {"status": "error", "updated_at": clock(), "reason": "Unreachable"},
                     "data": None},
           "events": []}
    mcp.ng.add("POST", "data_status", body={"start": clock(), "end": clock(), "problems_only": True},
               response=[row] if not fails else None, error={"status": 503, "body": "unavailable"} if fails else None)
    context = mcp.begin()
    result = mcp.call("health", {"context_id": context, "severity": "trouble"})
    assert not result["is_error"]
    assert not schemas.errors(result["body"], "mcp-context#/$defs/McpToolAnswer")
    answer = result["body"]["answer"]
    verdict = answer["summary"]["verdict"]
    assert verdict["hit_count"] == 0
    assert verdict["collection_unread"] is fails
    assert verdict["collection_problem_count"] == (0 if fails else 1)
    assert verdict["outcome"] == ("undetermined" if fails else "collection_problem")
    assert verdict["complete"] is False
    assert not any(row.get("name") == "collector-off-page" for row in answer.get("rows", []))
    assert mcp.contexts[-1].channel == "mcp"
    assert mcp.contexts[-1].mcp_context_id == context
    assert all(creds.ng_api_key == mcp.CALLER_KEY for creds in mcp.credentials)
    assert mcp.CALLER_KEY not in str(result)


def test_health_all_states_is_explicit_and_keeps_the_problem_verdict(mcp, estate, clock):
    estate.architecture()
    mcp.ng.add("GET", "global_status", response=[
        {"item_id": ident, "label": ident, "hw_type": "vmware", "subsystem": "vm",
         "status": status, "connection_status": "ok", "data_status": "ok", "updatedAt": clock()}
        for ident, status in (("vm-1", "ok"), ("vm-2", "error"), ("vm-3", "unknown"))])
    mcp.ng.add("POST", "data_status", body={"start": clock(), "end": clock(), "problems_only": True}, response=[])
    context = mcp.begin()
    result = mcp.call("health", {"context_id": context, "view": "all_states"})
    assert not result["is_error"]
    answer = result["body"]["answer"]
    assert answer["summary"]["view"] == "all_states"
    assert answer["summary"]["by_status"] == {"ok": 1, "error": 1, "unknown": 1}
    assert answer["summary"]["verdict"]["outcome"] != "healthy"
    assert len(answer["rows"]) == 3


def test_health_all_states_cannot_be_combined_with_a_severity_filter(mcp):
    context = mcp.begin()
    result = mcp.call("health", {"context_id": context, "view": "all_states", "severity": "error"})
    assert result["is_error"]
    assert "malformed_request" in str(result)
    assert not mcp.ng.requests
