"""A pick answers the question of the turn that asked it: the set that turn built for the question (the ESXi hosts
listed before asking which fabric, network-1098) is this work's own and is read after the pick. An object that turn
only came across is still not taken as picked, and the same set read in a turn that answers no question stays refused."""

from __future__ import annotations

from pyxbotagent.agent.loop import TurnBinding
from pyxbotagent.core.refs import Order, Recipe, Selection, SelectionOrigin
from pyxbotagent.core.threads import working_state
from pyxbotagent.testing import SAMPLE_NOW_MS
from tests.agent.test_turn_binding import _hold, _object, refusal_of

TOPOLOGY = {"type": "Fabric A", "subject": {"selection_ref": "s_1"}}


def _hosts(store, ctx) -> Selection:
    assert store.allocate_ref(ctx, "s") == "s_1"
    hosts = Selection(ref="s_1", recipe=Recipe(tool="list_objects", args={"scope": {"kind": "esxi"}}),
                      item_ids=["esxi-1", "esxi-2"], order=Order(label="as listed"), complete=True, total_count=2,
                      origin=SelectionOrigin(turn_seq=1, operation="tool"), result_ref=None, created_at=SAMPLE_NOW_MS)
    store.put_selection(ctx, hosts)
    return hosts


def test_the_set_the_asked_turn_built_is_read_after_the_pick(store, ctx, tctx):
    hosts = _hosts(store, ctx)
    state = working_state([], turn_seq=2, selections=[hosts])
    binding = TurnBinding(None, state, turn_seq=2, answering=1)
    binding.check("topology", TOPOLOGY, store=store, tctx=tctx, made_now=set())


def test_counterexample_the_same_set_in_a_turn_that_answers_no_question_stays_refused(store, ctx, tctx):
    hosts = _hosts(store, ctx)
    state = working_state([], turn_seq=2, selections=[hosts])
    binding = TurnBinding("and are they zoned?", state, turn_seq=2)
    refused = refusal_of(lambda: binding.check("topology", TOPOLOGY, store=store, tctx=tctx, made_now=set()))
    assert refused is not None and refused.code == "ambiguous_subject"


def test_counterexample_an_object_the_asked_turn_came_across_is_not_taken_as_picked(store, ctx, tctx):
    listed = _object("o_1", "esxi-01", kind="esxi", how="listed")
    _hold(store, ctx, listed)
    state = working_state([], turn_seq=2, objects=[listed])
    binding = TurnBinding(None, state, turn_seq=2, answering=1)
    refused = refusal_of(lambda: binding.check("relations", {"object_ref": "o_1", "direction": "children"},
                                               store=store, tctx=tctx, made_now=set()))
    assert refused is not None and refused.code == "ambiguous_subject"
