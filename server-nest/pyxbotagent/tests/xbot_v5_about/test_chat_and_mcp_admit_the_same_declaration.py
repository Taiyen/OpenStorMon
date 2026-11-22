"""The chat and an MCP client sending one aggregate call with one declaration get the same admission and answer."""

from __future__ import annotations

from copy import deepcopy
from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.catalog import NgMetadataCache, load_catalog
from pyxbotagent.testing import MemoryStore
from pyxbotagent.tools import identity
from tests.mcp.conftest import McpService
from tests.xbot_aggregate.test_aggregate import SCOPE, AggregateWorld, args, chat

VMS = {**SCOPE, "kind": "vm"}
ON = [{"key": "power_state", "op": "eq", "value": "poweredOn"}]
LONG = "(" * 75
HOSTS = "How many VMware ESXi hosts?"
THREADS = "How many CPU threads do the VMware ESXi hosts have in total?"
RUNNING = "How many VMware VMs are powered on?"

#: Each declaration with what both paths must give it: the refusal code, or the number answered.
DECLARATIONS = {
    "a count whose declared quantity has no words": (HOSTS, args("count"), {"quantity": "-"}, "malformed_request"),
    "a count whose declared quantity is blank": (HOSTS, args("count"), {"quantity": "   "}, "malformed_request"),
    "a sum whose declared quantity is longer than 80 characters": (
        THREADS, args(quantity="CPU threads"), {"quantity": f"{LONG} CPU threads"}, 240),
    "a sum whose declared quantity has extra spaces": (
        THREADS, args(quantity="CPU threads"), {"quantity": "  CPU   threads "}, 240),
    "a filtered count whose declared state has no words": (
        RUNNING, args("count", scope=VMS, conditions=ON), {"in_state": "-"}, "malformed_request"),
    "a filtered count whose declared state is longer than 80 characters": (
        RUNNING, args("count", scope=VMS, conditions=ON), {"in_state": f"{LONG} poweredOn"}, 2),
    "a count whose other declared fields are null": (
        HOSTS, args("count"), {"quantity": None, "evidence": None, "in_state": None}, 3),
    "a sum with a kind name in about": (THREADS, args(quantity="CPU threads"), {"about": ["ESXi servers"]}, 240),
    "a count about an unheld set": (HOSTS, args("count"), {"about": ["esxi", "s_999"]}, "unknown_ref"),
}


@pytest.fixture
def agent_catalog():
    return load_catalog(None)


@pytest.fixture
def mcp(clock, fake_ng):
    identity.use_metadata_cache(NgMetadataCache(clock=clock))
    service = McpService(clock, MemoryStore(clock=clock), fake_ng)
    service.runtime.catalog = load_catalog(None)
    yield service
    identity.use_metadata_cache(None)


def _world(task: dict[str, Any]) -> AggregateWorld:
    return AggregateWorld(kind=task["scope"]["kind"])


def _by_mcp(mcp, task: dict[str, Any]) -> Any:
    mcp.ng = _world(task)
    result = mcp.call("aggregate_objects", {"context_id": mcp.begin(), **deepcopy(task)})
    if result["is_error"]:
        return result["body"]["error"]["code"]
    summary = result["body"]["answer"]["summary"]
    return summary["count"] if task["operation"] == "count" else summary["set"]["value"]


def _by_chat(runtime, sentence: str, task: dict[str, Any]) -> Any:
    message, _model = chat(runtime, _world(task), sentence,
                           [tool_calls(("aggregate_objects", deepcopy(task))), tool_calls()])
    [step] = [one for one in message["trace"] if one.get("tool") == "aggregate_objects"]
    if not step["ok"]:
        return step["refusal_code"]
    [claim] = [one for one in message["claims"] if one["verification"]["passed"]]
    return claim["count"] if task["operation"] == "count" else claim["value"]["number"]


@pytest.mark.parametrize("name", list(DECLARATIONS))
def test_chat_and_mcp_admit_the_same_declaration(runtime, mcp, name):
    sentence, task, change, expected = deepcopy(DECLARATIONS[name])
    task["asked"][0].update(change)
    assert (_by_chat(runtime, sentence, task), _by_mcp(mcp, task)) == (expected, expected)
