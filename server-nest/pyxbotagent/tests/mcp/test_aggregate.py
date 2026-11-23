"""MCP and chat share the same task execution and caller-scoped references."""

from tests.xbot_aggregate.test_aggregate import AggregateWorld, args
from pyxbotagent.catalog import load_catalog
from pyxbotagent.core import schemas


def test_aggregate_is_public_and_uses_the_callers_credentials(mcp):
    mcp.ng = AggregateWorld(missing=(1,))
    mcp.runtime.catalog = load_catalog(None)
    context = mcp.begin()
    listed = next(tool for tool in mcp.tools()["tools"] if tool["name"] == "aggregate_objects")
    assert listed["area"] == "metrics"
    result = mcp.call("aggregate_objects", {"context_id": context, **args()})
    assert not result["is_error"], result
    assert not schemas.errors(result["body"], "mcp-context#/$defs/McpToolAnswer")
    answer = result["body"]["answer"]
    assert answer["summary"]["set"]["value"] == 80
    assert answer["summary"]["set"]["without_value"] == 1
    assert not answer["summary"]["task_complete"]
    assert all(creds.ng_api_key == mcp.CALLER_KEY for creds in mcp.credentials)
    assert mcp.CALLER_KEY not in str(result)
    other = mcp.begin()
    refused = mcp.call("aggregate_objects", {"context_id": other, "operation": "count", "language": "en",
                      "selection_ref": answer["refs_out"]["selection_ref"]})
    assert refused["is_error"] and "same-name" not in str(refused)
