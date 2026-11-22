"""The table contract is available to MCP without a chat sentence or model-specific routing."""

from pyxbotagent.core import schemas
from tests.measure.test_table import record_table


def test_mcp_reads_mixed_columns_and_keeps_context_isolation(mcp):
    scope = record_table(mcp.ng)
    context = mcp.begin()
    def call(name, **args):
        reply = mcp.call(name, {"context_id": context, **args})
        assert not reply["is_error"], reply
        assert not schemas.errors(reply["body"], "mcp-context#/$defs/McpToolAnswer")
        return reply["body"]["answer"]
    listing = call("list_objects", scope=scope)
    offered = call("capabilities", scope=scope)
    refs = {one["key"]: one["ref"] for one in offered["refs_out"]["measure_refs"]}
    answer = call("read_table", selection_ref=listing["refs_out"]["selection_ref"],
                  columns=[[refs["capacity_total"]], [refs["state"]]], values="last", period={"kind": "latest"})
    assert answer["summary"]["task_complete"]
    assert answer["rows"][1]["column_1"]["value"] == 6144
    assert answer["rows"][1]["column_2"]["value"] == "online"
    assert all(creds.ng_api_key == mcp.CALLER_KEY for creds in mcp.credentials)
    other = mcp.begin()
    denied = mcp.call("read_result", {"context_id": other, "result_ref": answer["refs_out"]["result_ref"]})
    assert denied["is_error"] and "same-name" not in str(denied)
    assert mcp.CALLER_KEY not in str(answer)
