"""A call refused only because its ref wasn't held yet is not "already tried" once the turn holds that ref - the same
arguments make a fresh call. A call refused for what it asks, though, is not retried. Every name, id and number here
is a placeholder."""

from __future__ import annotations

import json
from typing import Any

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.loop import ALREADY_TRIED
from pyxbotagent.core.envelope import RefsOut, ToolAnswer
from pyxbotagent.core.errors import Refusal
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef


def _told(model, call: int) -> dict[str, Any]:
    return json.loads(model.requests[call - 1]["messages"][-1]["content"])


def _property_tools(world, *, refuse_always: bool = False) -> list[dict[str, Any]]:
    ran: list[dict[str, Any]] = []

    @world.registry.tool("capabilities")
    def capabilities(tctx, store, ng, args):
        ref = store.allocate_ref(tctx.call, "p")
        store.put_measure_ref(tctx.call, MeasureRef(
            ref=ref, measure_kind="property", grain=Grain(platform="vmware", kind="vm"), key="ip_address",
            label="IP Address", source="ng-metadata",
            origin=MeasureOrigin(turn_seq=tctx.call.turn_seq, how="capabilities")))
        return ToolAnswer(tool="capabilities", refs_out=RefsOut(), summary={"properties": 1}, extras={})

    @world.registry.tool("read_properties")
    def read_properties(tctx, store, ng, args):
        ran.append(args)
        if refuse_always:
            raise Refusal("malformed_request", "properties are named by their refs.")
        for ref in args.get("property_refs") or []:
            store.get_measure_ref(tctx.call, ref)  # the store refuses a ref it does not hold (unknown_ref)
        return ToolAnswer(tool="read_properties", refs_out=RefsOut(), summary={"read": 1}, extras={})

    return ran


def _read(ref: str):
    return tool_calls(("read_properties", {"subject": {"object_ref": "o_1"}, "property_refs": [ref]}))


def _done():
    return tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "result_refs": [],
                                                       "unavailable_reason": "unsupported"}]}))


def test_a_ref_refused_before_it_was_held_is_read_once_the_turn_holds_it(turn, world):
    ran = _property_tools(world)
    _message, model = turn("What is app01?", [
        tool_calls(("search_objects", {"query": "app01"})),
        _read("p_1"),
        tool_calls(("capabilities", {"object_ref": "o_1"})),
        _read("p_1"),
        _done(),
    ])
    assert len(ran) == 2
    assert _told(model, 3)["error"]["code"] == "unknown_ref"
    # the second read ran: nothing told the model it was already tried
    assert "already_tried" not in json.dumps(_told(model, 5))


def test_counterexample_a_call_refused_for_what_it_asks_is_not_made_again(turn, world):
    ran = _property_tools(world, refuse_always=True)
    _message, model = turn("What is app01?", [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("capabilities", {"object_ref": "o_1"})),
        _read("p_1"), _read("p_1"),
        _done(),
    ])
    assert len(ran) == 1
    told = _told(model, 5)["error"]
    assert told["code"] == "malformed_request" and told["detail"]["next_step"].startswith(ALREADY_TRIED)


def test_counterexample_a_ref_never_held_is_not_asked_again(turn, world):
    ran = _property_tools(world)
    _message, model = turn("What is app01?", [
        tool_calls(("search_objects", {"query": "app01"})),
        _read("p_7"), _read("p_7"),
        _done(),
    ])
    assert len(ran) == 1
    assert _told(model, 4)["error"]["detail"]["already_tried"] is True
