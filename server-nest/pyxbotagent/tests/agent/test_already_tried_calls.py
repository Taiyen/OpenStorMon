"""A tool call refused or answering nothing is not retried with the same arguments in the same turn - except an NG
hiccup, which gets one retry. Every name, id and number here is a placeholder."""

from __future__ import annotations

import json
from typing import Any

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.loop import ALREADY_TRIED, call_key
from pyxbotagent.core.envelope import EmptyMeaning, RefsOut, ToolAnswer
from pyxbotagent.core.errors import Refusal

TODAY = {"kind": "calendar", "calendar": "today"}


def _told(model, call: int) -> dict[str, Any]:
    return json.loads(model.requests[call - 1]["messages"][-1]["content"])


def _read(obj: str, measure: str) -> Any:
    return tool_calls(("read_metrics", {"subject": {"object_ref": obj}, "measure_ref": measure, "period": TODAY,
                                        "values": "avg"}))


def _unavailable(reason: str):
    return tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "result_refs": [],
                                                       "unavailable_reason": reason}]}))


def _reads(world) -> int:
    return [name for name, _ in world.sentences].count("read_metrics")


def test_the_same_refused_call_is_not_made_again(turn, world, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    world.refuse_metrics = Refusal("unknown_measure", "CPU is not recorded for this object.")
    message, model = turn("What is the average CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        _read("o_1", measure), _read("o_1", measure),
        _unavailable("unknown_measure"),
    ])
    assert _reads(world) == 1
    told = _told(model, 4)["error"]
    assert told["code"] == "unknown_measure" and told["message"] == "CPU is not recorded for this object."
    assert told["detail"]["already_tried"] is True and told["detail"]["next_step"].startswith(ALREADY_TRIED)
    assert message["claims"][0]["reason_code"] == "unknown_measure"
    # counter-example: the note to the model never reaches what the person reads
    assert "already tried" not in json.dumps(message).lower()


def test_the_same_tool_with_other_arguments_runs(turn, world, store, ctx, kit):
    first, second = kit.seed_cpu(store, ctx), kit.seed_cpu(store, ctx)
    world.refuse_metrics = Refusal("unknown_measure", "CPU is not recorded for this object.")
    turn("What is the average CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        _read("o_1", first), _read("o_1", second),
        _unavailable("unknown_measure"),
    ])
    assert _reads(world) == 2


def test_a_call_ng_stumbled_on_is_tried_once_more_and_no_further(turn, world, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    world.refuse_metrics = Refusal("ng_error", "NG answered 500.")
    _message, model = turn("What is the average CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        _read("o_1", measure), _read("o_1", measure), _read("o_1", measure),
        _unavailable("ng_error"),
    ])
    assert _reads(world) == 2
    told = _told(model, 5)["error"]
    assert told["message"] == "NG answered 500." and told["detail"]["next_step"].startswith(ALREADY_TRIED)


def test_a_call_that_answered_nothing_is_not_made_again(turn, world):
    ran: list[dict[str, Any]] = []

    @world.registry.tool("relations")
    def relations(tctx, store, ng, args):
        ran.append(args)
        return ToolAnswer(tool="relations", refs_out=RefsOut(), extras={"available_kinds": []},
                          empty=EmptyMeaning(statement="NG lists no parent of app01.", does_not_mean=["no host"]))

    call = ("relations", {"object_ref": "o_1", "direction": "parents"})
    _message, model = turn("Where does app01 live?", [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(call), tool_calls(call),
        _unavailable("unsupported"),
    ])
    assert len(ran) == 1
    told = _told(model, 4)["error"]
    assert told["message"] == "NG lists no parent of app01."
    assert told["detail"]["next_step"].startswith(ALREADY_TRIED)
    assert "change what the call asks" in told["detail"]["next_step"]


def test_the_order_the_arguments_were_written_in_does_not_make_another_call():
    assert call_key("read_metrics", {"a": 1, "b": {"c": 2, "d": 3}}) == \
        call_key("read_metrics", {"b": {"d": 3, "c": 2}, "a": 1})
    assert call_key("read_metrics", {"a": 1}) != call_key("read_series", {"a": 1})
