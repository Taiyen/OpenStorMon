"""The two lab turns through the loop with a scripted model: count the storage pools, then show their capacity."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import run_turn
from pyxbotagent.testing import ask_request, credentials, tool_ctx, turn_world
from pyxbotagent.tools import identity, measure
from pyxbotagent.tools.registry import Registry

from .conftest import LATEST, POOL_ROWS, POOLS, coverage_of
from pyxbotagent.testing.ng_rows import root_parent

WHOLE = {"kind": "pool", "class": "storage"}


def _last_answer(request: dict[str, Any]) -> dict[str, Any]:
    """What the tool called last answered, as the model reads it."""
    told = [one for one in request["messages"] if one.get("role") == "tool"][-1]["content"]
    held = json.loads(told)
    return held.get("answer") or held


def _compose_over_last(request: dict[str, Any], about: str) -> dict[str, Any]:
    refs = _last_answer(request)["refs_out"]
    return tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": [refs["result_ref"]]}],
                                          "asked": [{"form": "which", "about": [about]}]}))


@pytest.fixture
def ask(runtime, world, bench, clock, ctx, fake_ng):
    world.registry = Registry()
    for name, fn in (("list_objects", identity.list_objects), ("read_metrics", measure.read_metrics)):
        world.registry.tool(name)(fn)
    bench.architecture()
    identity.ng_metadata(tool_ctx(call=ctx, clock=clock), fake_ng).all_kinds()
    counter = {"n": 0}

    def run(message: str, steps: list[Any]) -> dict[str, Any]:
        counter["n"] += 1
        adapter = ScriptedAdapter(steps, language="en")
        request = ask_request(message, credentials=credentials(model=turn_world.model_config()),
                              turn_token=f"turn-{counter['n']}")
        return run_turn(request, runtime, adapter_factory=lambda choice: adapter, registry=world.registry,
                        environ={})

    return run


@pytest.mark.parametrize("follow_up", ["show them with capacity", "vypiš je s kapacitou"])
def test_the_pools_counted_are_then_shown_with_their_capacity(ask, bench, cut, store, ctx, follow_up):
    items = [{"item_id": item_id, "label": name, "hw_type": platform, "class": "storage", "subsystem": "pool",
              **root_parent(f"{platform}-array", f"{platform}-array")} for item_id, name, platform in POOL_ROWS]
    bench.ng.add("POST", "architecture/items", body={"subject": {"class": "storage", "subsystem": "pool"}, "page": 1,
                                                     "limit": 1000},
                 response={"count": len(items), "page": 1, "limit": 1000, "items": items})
    first = ask("how many storage pools are there?", [
        tool_calls(("list_objects", {"scope": POOLS})),
        lambda request: _compose_over_last(request, "s_1")])
    [counted] = first["claims"]
    assert counted["verification"]["passed"] and counted["count"] == len(POOL_ROWS)
    assert not store.get_selection(ctx, "s_1").complete

    # the capacity metric is made in the follow-up's own turn, as the lookup of its word 'capacity' would make it
    metric = bench.metric(turn_seq=2)
    bench.capacity_metrics()
    bench.aggregate(WHOLE, POOL_ROWS, family=True, coverage=coverage_of(POOL_ROWS))
    second = ask(follow_up, [
        tool_calls(("read_metrics", {"subject": {"selection_ref": "s_1"}, "measure_ref": metric,
                                     "period": LATEST})),
        lambda request: _compose_over_last(request, "s_1")])

    [claim] = second["claims"]
    assert claim["verification"]["passed"], claim
    assert claim["kind"] == "count" and claim["count"] == len(POOL_ROWS) and claim["complete"] is True
    [table] = [one for one in second["blocks"] if one["type"] == "table"]
    assert table["config"]["data_ref"]["total"] == len(POOL_ROWS)
