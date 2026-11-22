"""POST /v1/mcp/call: an answer without data is still is_error false; any refusal is a McpToolError; NG is read with
the caller's own key, which never comes back in an answer or a record."""

from __future__ import annotations

import pytest
from jsonschema import Draft7Validator, Draft202012Validator

from pyxbotagent.core import schemas
from pyxbotagent.core.errors import Refusal
from pyxbotagent.mcp import answered
from pyxbotagent.tools import identity


def _nothing_close(ng, query: str) -> None:
    """NG knows no name close to the one searched either."""
    for part in identity.near_pieces(query):
        ng.add("GET", "architecture/search", params={"search": part, "name_op": "contains",
                                                     "limit": identity.SEARCH_READ},
               response={"metadata": {"start": 0, "end": 199, "max": 0, "page": 0, "total": 0}, "items": []})


def valid(mcp, tool: str, body: dict) -> None:
    schema = next(one for one in mcp.tools()["tools"] if one["name"] == tool)["outputSchema"]
    for validator in (Draft7Validator(schema), Draft202012Validator(schema)):
        problems = [error.message for error in validator.iter_errors(body)]
        assert not problems, problems[:3]
    assert not schemas.errors({"schema_version": "agent.mcp/1", "body": body, "is_error": "error" in body},
                              "mcp-context#/$defs/McpCallAnswer")


def test_an_answer_without_data_is_an_answer_not_an_error(mcp, estate):
    estate.architecture().search("nosuchvm")
    _nothing_close(mcp.ng, "nosuchvm")
    answer = mcp.call("search_objects", {"query": "nosuchvm", "context_id": mcp.begin()})
    assert answer["is_error"] is False
    body = answer["body"]
    assert body["answer"]["empty"] is not None and body["answer"]["empty"]["statement"]
    assert body["answer"]["tool"] == "search_objects" and body["answer"]["contract"] == "agent.tools/1"
    valid(mcp, "search_objects", body)


def test_ng_failing_is_an_error_with_a_body_the_schema_takes(mcp, estate):
    estate.architecture()
    mcp.ng.add("GET", "architecture/search", params={"search": "app01", "limit": 200},
               error={"status": 500, "body": "Internal Server Error"})
    answer = mcp.call("search_objects", {"query": "app01", "context_id": mcp.begin()})
    assert answer["is_error"] is True
    body = answer["body"]
    assert body["error"]["code"] == "ng_error" and body["tool"] == "search_objects"
    assert body["context"]["implicit"] is False
    valid(mcp, "search_objects", body)


def test_is_error_is_read_off_the_body_and_nothing_else():
    assert answered({"answer": {}, "context": {}})["is_error"] is False
    assert answered({"contract": "agent.tools/1", "tool": "x", "error": {}, "context": None})["is_error"] is True


@pytest.mark.parametrize("tool", ["compose_answer", "no_such_tool", "Not A Tool"])
def test_compose_answer_and_unknown_names_are_no_tools_here(mcp, tool):
    answer = mcp.call(tool, {"drafts": []})
    assert answer["is_error"] is True
    assert answer["body"]["error"]["code"] == "unknown_tool"
    assert "compose_answer" not in answer["body"]["error"]["detail"]["tools"]
    assert not schemas.errors(answer["body"], "mcp-context#/$defs/McpToolError")


def test_arguments_the_signature_does_not_take_are_refused_before_the_tool_runs(mcp):
    answer = mcp.call("search_objects", {"query": "app01", "surprise": 1})
    assert answer["is_error"] is True and answer["body"]["error"]["code"] == "malformed_request"
    assert answer["body"]["context"]["implicit"] is True
    assert mcp.ng.requests == []
    valid(mcp, "search_objects", answer["body"])


def test_ng_is_read_with_the_callers_own_key_which_never_comes_back(mcp, estate):
    estate.architecture().search("app01", estate.vm("vm-1", "app01"))
    answer = mcp.call("search_objects", {"query": "app01"})
    assert [one.ng_api_key for one in mcp.credentials] == [mcp.CALLER_KEY]
    assert [one.ng_base_url for one in mcp.credentials] == [None]
    ctx = mcp.contexts[0]
    assert (ctx.channel, ctx.thread_id, ctx.turn_seq, ctx.user_id) == ("mcp", None, None, 7)
    assert ctx.mcp_context_id == answer["body"]["context"]["context_id"]
    assert mcp.CALLER_KEY not in str(answer)
    assert mcp.CALLER_KEY not in str(mcp.store.describe())


def test_the_metric_offer_is_capabilities_over_ngs_metadata(mcp, estate):
    context_id = mcp.begin()
    estate.architecture().search("app01", estate.vm("vm-1", "app01"))
    ref = mcp.call("search_objects", {"query": "app01", "context_id": context_id})["body"]["answer"]["extras"][
        "candidates"][0]["ref"]
    answer = mcp.call("capabilities", {"object_ref": ref, "kind_of": "metrics", "context_id": context_id})
    assert answer["is_error"] is False
    measures = answer["body"]["answer"]["extras"]["measures"]
    assert {one["label"] for one in measures} == {"CPU utilization", "Memory used"}
    assert all(one["ref"].startswith("m_") for one in measures)
    valid(mcp, "capabilities", answer["body"])


def test_no_ng_client_is_an_error_that_still_names_the_context(mcp):
    mcp.runtime.ng_factory = None
    answer = mcp.call("search_objects", {"query": "app01"})
    assert answer["is_error"] is True and answer["body"]["error"]["code"] == "ng_not_configured"
    assert answer["body"]["context"]["implicit"] is True
    valid(mcp, "search_objects", answer["body"])


def test_an_address_the_ng_client_refuses_is_an_error(mcp):
    def refuse(ctx, creds):
        raise Refusal("ng_not_configured", "The public API address of this installation is not known.")

    mcp.runtime.ng_factory = refuse
    answer = mcp.call("search_objects", {"query": "app01"})
    assert answer["body"]["error"]["code"] == "ng_not_configured"


def test_a_service_without_tool_contexts_says_so(mcp):
    mcp.runtime.store = None
    answer = mcp.call("search_objects", {"query": "app01"})
    assert answer["is_error"] is True and answer["body"]["error"]["code"] == "unsupported"
    assert answer["body"]["context"] is None


def test_a_caller_nest_issued_long_ago_is_refused(mcp, clock):
    now = int(clock())
    answer = mcp.call("search_objects", {"query": "app01"}, issued_at=now - 600_000, expires_at=now - 300_000)
    assert answer["is_error"] is True and answer["body"]["error"]["code"] == "context_expired"


def test_requests_the_route_cannot_take_are_service_errors_that_never_quote_the_key(mcp):
    body = mcp.request("search_objects", {"query": "app01"})
    assert mcp.client.post("/v1/mcp/call", json=body).status_code == 401
    wrong = dict(body, credentials={"ng_api_key": "short", "ng_base_url": None, "model": None})
    refused = mcp.client.post("/v1/mcp/call", json=wrong, headers={"Authorization": "Bearer service-token-for-mcp-tests"})
    assert refused.status_code == 400
    assert refused.json()["error"]["code"] == "malformed_request" and "short" not in refused.text
    assert not schemas.errors(refused.json(), "mcp-context#/$defs/McpServiceError")
    not_json = mcp.client.post("/v1/mcp/call", content=b"{", headers={"Authorization": "Bearer service-token-for-mcp-tests"})
    assert not_json.status_code == 400
    missing = mcp.client.post("/v1/mcp/call", json={k: v for k, v in body.items() if k != "caller"},
                              headers={"Authorization": "Bearer service-token-for-mcp-tests"})
    assert missing.status_code == 400
