"""An MCP client's aggregate goes through the same registry: a kind name in about is no ref, an unheld ref is named."""

from __future__ import annotations

import pytest

from pyxbotagent.catalog import NgMetadataCache, load_catalog
from pyxbotagent.core.config import Config
from pyxbotagent.mcp.call import CONTEXT_GONE_NEXT, REF_ELSEWHERE_NEXT, REF_UNKNOWN_NEXT
from pyxbotagent.store.memory import open_memory_store
from pyxbotagent.testing import MemoryStore
from pyxbotagent.tools import identity
from tests.mcp.conftest import TOKEN, McpService
from tests.xbot_aggregate.test_aggregate import AggregateWorld, args


def _service(clock, fake_ng, store) -> McpService:
    identity.use_metadata_cache(NgMetadataCache(clock=clock))
    service = McpService(clock, store, fake_ng)
    service.ng = AggregateWorld()
    service.runtime.catalog = load_catalog(None)
    return service


@pytest.fixture
def mcp(clock, fake_ng):
    yield _service(clock, fake_ng, MemoryStore(clock=clock))
    identity.use_metadata_cache(None)


@pytest.fixture
def served(clock, fake_ng):
    """A store floored at its start as the service's is, so a low ref number is one from before a restart."""
    yield _service(clock, fake_ng, open_memory_store(Config(service_token=TOKEN), clock, sweep_every_s=None))
    identity.use_metadata_cache(None)


def _count_about(about: list[str]) -> dict:
    task = args("count")
    task["asked"][0]["about"] = about
    return task


def _reads(world) -> list[str]:
    return [path for _method, path, _body in world.requests if path.startswith(("architecture/items", "exporter/"))]


def test_an_mcp_sum_with_a_kind_name_in_about_runs(mcp):
    task = args(quantity="CPU threads")
    task["asked"][0]["about"] = ["ESXi servers"]
    result = mcp.call("aggregate_objects", {"context_id": mcp.begin(), **task})
    assert not result["is_error"], result
    assert result["body"]["answer"]["summary"]["set"]["value"] == 240


@pytest.mark.parametrize("unheld", ["s_999", "o_999"])
def test_an_mcp_count_about_a_ref_the_context_does_not_hold_is_refused_by_name_before_any_read(mcp, unheld):
    result = mcp.call("aggregate_objects", {"context_id": mcp.begin(), **_count_about(["ESXi servers", unheld])})
    assert result["is_error"], result
    error = result["body"]["error"]
    assert error["code"] == "unknown_ref" and unheld in error["message"] and error["detail"]["about"] == unheld, error
    # MCP places an unheld ref as it places any ref, so the next step is its own, not the chat's about advice
    assert error["detail"]["next_step"] == REF_UNKNOWN_NEXT, error
    assert not _reads(mcp.ng)


def test_an_about_ref_another_context_of_the_caller_holds_is_refused_as_not_in_this_context(mcp):
    first, second = mcp.begin("first"), mcp.begin("second")
    listed = mcp.call("list_objects", {"context_id": first, "scope": args("count")["scope"]})
    held = listed["body"]["answer"]["refs_out"]["selection_ref"]
    mcp.ng.requests.clear()
    refused = mcp.call("aggregate_objects", {"context_id": second, **_count_about([held])})
    error = refused["body"]["error"]
    assert error["code"] == "ref_not_in_context" and error["detail"]["refs"] == {held: [first]}, error
    assert error["detail"]["next_step"] == REF_ELSEWHERE_NEXT and not _reads(mcp.ng), error
    own = mcp.call("aggregate_objects", {"context_id": first, **_count_about([held])})
    assert not own["is_error"] and own["body"]["answer"]["summary"]["count"] == 3, own


def test_an_about_ref_from_before_a_restart_in_the_implicit_context_is_refused_as_expired(served):
    result = served.call("aggregate_objects", _count_about(["s_1"]))
    error = result["body"]["error"]
    assert error["code"] == "context_expired" and error["detail"]["refs"] == ["s_1"], error
    assert error["detail"]["next_step"] == CONTEXT_GONE_NEXT and not _reads(served.ng), error
