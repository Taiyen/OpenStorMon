"""A fully evaluated filter with no matches is an answered count, never a broader absence or an unread sum."""

from __future__ import annotations

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.catalog import load_catalog
from tests.xbot_aggregate.test_aggregate import AggregateWorld, SCOPE, args, call


def _composed(ctx, store, clock, catalog, ref, kind="count"):
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=catalog,
                     fresh_results={one.ref for one in store.list_results(ctx)})
    message = build_message(compose_answer([{"kind": kind, "result_refs": [ref]}], env),
                            thread_id=ctx.thread_id, turn_seq=1, created_at=clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message")
    return message


@pytest.mark.parametrize("kind", ["count", "absence", "none_passed"])
def test_fully_checked_empty_filter_says_none_passed(ctx, store, clock, kind):
    catalog = load_catalog()
    world = AggregateWorld(kind="vm", states=("poweredOff",) * 3)
    task = args("count", scope={**SCOPE, "kind": "vm"}, conditions=[
        {"key": "power_state", "op": "eq", "value": "running"}])
    answer = call(world, ctx, store, clock, catalog, task).answer
    assert answer.summary["count"] == 0 and answer.summary["task_complete"]
    message = _composed(ctx, store, clock, catalog, answer.refs_out.result_ref, kind)
    [claim] = message["claims"]
    assert claim["kind"] == "none_passed" and claim["verification"]["passed"]
    assert claim["set_size"] == 3 and claim["narrowed"]["outside"] == 3
    assert "running" in claim["text"].lower() and "None of the 3 objects" in claim["text"]
    assert claim["text"] in message["blocks"][0]["fallback_text"]


def test_unknown_filter_values_do_not_become_a_verified_zero(ctx, store, clock):
    catalog = load_catalog()
    world = AggregateWorld(kind="vm", states=("poweredOff", "unknown", None))
    task = args("count", scope={**SCOPE, "kind": "vm"}, conditions=[
        {"key": "power_state", "op": "eq", "value": "running"}])
    answer = call(world, ctx, store, clock, catalog, task).answer
    assert not answer.summary["task_complete"]
    message = _composed(ctx, store, clock, catalog, answer.refs_out.result_ref)
    [claim] = message["claims"]
    assert claim["kind"] != "none_passed"
    assert not claim["verification"]["passed"] or claim.get("complete") is False


def test_a_positive_filtered_count_still_counts_only_matching_objects(ctx, store, clock):
    catalog = load_catalog()
    task = args("count", scope={**SCOPE, "kind": "vm"}, conditions=[
        {"key": "power_state", "op": "eq", "value": "running"}])
    answer = call(AggregateWorld(kind="vm"), ctx, store, clock, catalog, task).answer
    message = _composed(ctx, store, clock, catalog, answer.refs_out.result_ref)
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["verification"]["passed"] and claim["count"] == 2


def test_an_empty_unfiltered_population_is_still_a_real_zero_count(ctx, store, clock):
    catalog = load_catalog()
    world = AggregateWorld()
    world.items.clear()
    outcome = call(world, ctx, store, clock, catalog, args("count"))
    assert outcome.ok, outcome.to_json()
    answer = outcome.answer
    assert answer.summary["count"] == 0 and answer.summary["task_complete"]
    message = _composed(ctx, store, clock, catalog, answer.refs_out.result_ref)
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["verification"]["passed"] and claim["count"] == 0


def test_an_empty_filter_is_not_presented_as_a_measured_sum(ctx, store, clock):
    catalog = load_catalog()
    task = args("sum", scope={**SCOPE, "kind": "vm"}, conditions=[
        {"key": "power_state", "op": "eq", "value": "running"}])
    answer = call(AggregateWorld(kind="vm", states=("poweredOff",) * 3), ctx, store, clock, catalog, task).answer
    assert not answer.summary["task_complete"] and "set" not in answer.summary
    message = _composed(ctx, store, clock, catalog, answer.refs_out.result_ref)
    [claim] = message["claims"]
    assert claim["kind"] == "none_passed" and claim["verification"]["passed"] and "value" not in claim
