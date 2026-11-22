"""An equality whose word no object carries, while its letters are those of exactly one value the objects do carry
('powered on' of poweredOn), is refused with the values recorded and the call put right with NG's spelling, in a
listing and in a narrowing alike. A word that matches no value, or only part of one, stays a plain 'none passed'."""

from __future__ import annotations

import pytest

from pyxbotagent.catalog import load_catalog
from pyxbotagent.testing import tool_ctx
from pyxbotagent.tools.registry import call_tool
from tests.xbot_aggregate.test_aggregate import SCOPE, AggregateWorld


class StateWorld(AggregateWorld):
    """NG's listing keeps the objects whose stored value is the word, exactly as written."""

    def _generated(self, method, path, payload):
        if method == "POST" and path == "architecture/items" and isinstance(payload, dict) and payload.get("conditions"):
            every = self.items
            self.items = [row for row in every if all(
                cond["op"] == "eq" and row["configuration"].get(cond["key"]) == cond["value"]
                for cond in payload["conditions"])]
            try:
                return super()._generated(method, path, {key: value for key, value in payload.items()
                                                          if key != "conditions"})
            finally:
                self.items = every
        return super()._generated(method, path, payload)


@pytest.fixture
def agent_catalog():
    return load_catalog(None)


def _state(value):
    return [{"key": "power_state", "op": "eq", "value": value}]


def _run(world, ctx, store, clock, catalog, name, args):
    return call_tool(name, tool_ctx(call=ctx, clock=clock, catalog=catalog), store, world, args)


def test_a_listing_with_the_value_written_otherwise_is_put_right_with_ngs_spelling(ctx, store, clock, catalog):
    world = StateWorld()
    refused = _run(world, ctx, store, clock, catalog, "list_objects", {"scope": SCOPE, "conditions": _state("powered on")})
    assert refused.refusal is not None and refused.refusal.code == "unknown_scope_value"
    assert "poweredOn" in refused.refusal.message
    fixed = refused.refusal.detail["retry_with"]
    assert fixed == {"scope": SCOPE, "conditions": _state("poweredOn")}
    listed = _run(world, ctx, store, clock, catalog, "list_objects", fixed)
    assert listed.ok and listed.answer.summary["count"] == 2


@pytest.mark.parametrize("word", ["suspended", "on"])
def test_counterexample_a_word_that_is_no_value_written_otherwise_stays_none_passed(ctx, store, clock, catalog, word):
    world = StateWorld()
    outcome = _run(world, ctx, store, clock, catalog, "list_objects", {"scope": SCOPE, "conditions": _state(word)})
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.summary["count"] == 0
    assert outcome.answer.empty is not None


def test_a_narrowing_with_the_value_written_otherwise_is_put_right_too(ctx, store, clock, catalog):
    world = StateWorld()
    listed = _run(world, ctx, store, clock, catalog, "list_objects", {"scope": SCOPE})
    selection = listed.answer.refs_out.selection_ref
    refused = _run(world, ctx, store, clock, catalog, "narrow_selection",
                   {"selection_ref": selection, "conditions": _state("Powered Off")})
    assert refused.refusal is not None and refused.refusal.code == "unknown_scope_value"
    assert refused.refusal.detail["retry_with"]["conditions"] == _state("poweredOff")


def _total(value):
    return {"scope": SCOPE, "operation": "sum", "quantity": "memory total", "language": "en",
            "conditions": _state(value), "asked": [{"form": "total", "about": [], "quantity": "memory total"}]}


def _resend_retry_with(request):
    import json

    from pyxbotagent.adapters.scripted import tool_calls

    reply = json.loads(request["messages"][-1]["content"])
    return tool_calls(("aggregate_objects", reply["error"]["detail"]["retry_with"]))


def test_the_sum_sent_again_exactly_as_its_refusal_put_it_right_passes_the_lock(runtime):
    from pyxbotagent.adapters.scripted import tool_calls
    from tests.xbot_aggregate.test_aggregate import chat
    from tests.xbot_aggregate.test_an_unbound_quantity_may_be_restated import compose_last_result, value_claims

    asked = _total("powered on")["asked"]
    message, _model = chat(runtime, StateWorld(), "How much memory do the powered on ESXi hosts have in total?", [
        tool_calls(("aggregate_objects", _total("powered on"))), _resend_retry_with, compose_last_result(asked),
        tool_calls()])
    steps = [step.get("refusal_code") for step in message["trace"] if step.get("tool") == "aggregate_objects"]
    assert steps == ["unknown_scope_value", None], message["trace"]
    [claim] = value_claims(message)
    assert claim["value"]["number"] == 2 * 256 * 1024 ** 3


def test_counterexample_another_value_than_the_put_right_one_is_still_a_changed_task(runtime):
    from pyxbotagent.adapters.scripted import tool_calls
    from tests.xbot_aggregate.test_aggregate import chat
    from tests.xbot_aggregate.test_an_unbound_quantity_may_be_restated import compose_last_result

    asked = _total("powered on")["asked"]
    message, _model = chat(runtime, StateWorld(), "How much memory do the powered on ESXi hosts have in total?", [
        tool_calls(("aggregate_objects", _total("powered on"))), tool_calls(("aggregate_objects", _total("poweredOff"))),
        compose_last_result(asked), tool_calls()])
    steps = [step.get("refusal_code") for step in message["trace"] if step.get("tool") == "aggregate_objects"]
    assert steps == ["unknown_scope_value", "malformed_request"], message["trace"]
