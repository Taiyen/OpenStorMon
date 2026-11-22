"""The new operation is the same public tool under an MCP caller's credentials."""

from tests.xbot_capacity.test_capacity_table import world

from pyxbotagent.core import schemas


def test_capacity_table_is_public_and_keeps_missing_columns(mcp):
    args = world(mcp.ng, unavailable=["total"])
    context = mcp.begin()
    listed = next(tool for tool in mcp.tools()["tools"] if tool["name"] == "read_capacity_table")
    assert listed["area"] == "metrics"
    result = mcp.call("read_capacity_table", {"context_id": context, **args})
    assert not result["is_error"], result
    assert not schemas.errors(result["body"], "mcp-context#/$defs/McpToolAnswer")
    answer = result["body"]["answer"]
    assert answer["rows"][0]["total"] is None
    assert answer["rows"][0]["used"]["value"] == 2048
    assert not answer["summary"]["task_complete"]
    assert all(creds.ng_api_key == mcp.CALLER_KEY for creds in mcp.credentials)
    assert mcp.CALLER_KEY not in str(result)
    other = mcp.begin()
    refused = mcp.call("read_result", {"context_id": other, "result_ref": answer["refs_out"]["result_ref"]})
    assert refused["is_error"]
    assert "same-name" not in str(refused)
