"""A sum whose quantity the tool could not bind is not locked on those words: the model restates it, or reads
the one property it found; a bound or ambiguous quantity keeps the lock."""

import json

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from tests.xbot_aggregate.test_aggregate import AggregateWorld, SCOPE, args, chat
from tests.xbot_aggregate.test_execution_lock import FirstConfigurationReadFails


def compose_last_result(asked):
    def reply(request):
        replies = [json.loads(one["content"]) for one in request["messages"] if one["role"] == "tool"]
        refs = [reply["refs_out"]["result_ref"] for reply in replies
                if reply.get("refs_out", {}).get("result_ref")]
        claims = ([{"kind": "value", "result_refs": [refs[-1]]}] if refs
                  else [{"kind": "unavailable", "result_refs": [], "unavailable_reason": "unknown_measure"}])
        return tool_calls(("compose_answer", {"claims": claims, "asked": asked, "language": "en"}))
    return reply


def first_refusal(model):
    reply = next(json.loads(one["content"]) for one in model.requests[1]["messages"] if one["role"] == "tool")
    return reply["error"]


def value_claims(message):
    return [one for one in message["claims"] if one["kind"] == "value" and one["verification"]["passed"]]


def test_an_ambiguous_quantity_is_offered_and_its_pick_runs(runtime):
    task = args(quantity="CPU")
    pick = args(quantity="hw_numCpuCores")
    message, model = chat(runtime, AggregateWorld(), "Total CPU of VMware ESXi hosts?", [
        tool_calls(("aggregate_objects", task)), tool_calls(("aggregate_objects", pick)),
        compose_last_result(pick["asked"]), tool_calls(),
    ])
    error = first_refusal(model)
    assert error["code"] == "unknown_measure" and "hw_numCpuCores" in error["detail"]["matches"], error
    assert "hw_numCpuCores" in error["detail"]["next_step"], error
    claims = value_claims(message)
    assert len(claims) == 1, message["trace"]
    assert claims[0]["value"]["number"] == 120
    steps = [step.get("refusal_code") for step in message["trace"] if step.get("tool") == "aggregate_objects"]
    assert steps == ["unknown_measure", None], message["trace"]


def test_an_ambiguous_quantity_cannot_be_restated_as_a_property_not_offered(runtime):
    task = args(quantity="CPU")
    other = args(quantity="memory_bytes")
    message, model = chat(runtime, AggregateWorld(), "Total CPU of VMware ESXi hosts?", [
        tool_calls(("aggregate_objects", task)), tool_calls(("aggregate_objects", other)),
        compose_last_result(other["asked"]), tool_calls(),
    ])
    assert not value_claims(message), message["claims"]
    assert any("Keep the complete request declared" in step["summary"] for step in message["trace"]), message["trace"]


def test_words_the_tool_knows_no_property_for_are_answered_by_the_one_property_read(runtime):
    task = args(quantity="vCPU cores")
    message, model = chat(runtime, AggregateWorld(), "Total vCPU cores of VMware ESXi hosts?", [
        tool_calls(("aggregate_objects", task)),
        tool_calls(("read_properties", {"subject": {"scope": SCOPE}, "properties": ["hw_numCpuCores"],
                                        "set_aggregate": "sum"})),
        compose_last_result(task["asked"]), tool_calls(),
    ])
    assert first_refusal(model)["detail"]["matches"] == []
    claims = value_claims(message)
    assert len(claims) == 1, message["trace"]
    assert claims[0]["value"]["number"] == 120
    assert not any("original conditions" in step["summary"] for step in message["trace"]), message["trace"]


def test_words_the_tool_knows_no_property_for_may_be_restated_as_a_property_ng_holds(runtime):
    task = args(quantity="vCPU cores")
    again = args(quantity="Cores")
    message, _ = chat(runtime, AggregateWorld(), "Total vCPU cores of VMware ESXi hosts?", [
        tool_calls(("aggregate_objects", task)),
        tool_calls(("read_properties", {"subject": {"scope": SCOPE}, "properties": ["hw_numCpuCores"]})),
        tool_calls(("aggregate_objects", again)),
        compose_last_result(again["asked"]), tool_calls(),
    ])
    claims = value_claims(message)
    assert len(claims) == 1 and claims[0]["value"]["number"] == 120, message["trace"]
    steps = [step.get("refusal_code") for step in message["trace"] if step.get("tool") == "aggregate_objects"]
    assert steps == ["unknown_measure", None], message["trace"]


def test_words_the_tool_knows_no_property_for_cannot_be_restated_as_a_property_nobody_offered(runtime):
    task = args(quantity="vCPU cores")
    again = args(quantity="CPU frequency")
    message, _ = chat(runtime, AggregateWorld(), "Total vCPU cores of VMware ESXi hosts?", [
        tool_calls(("aggregate_objects", task)), tool_calls(("aggregate_objects", again)),
        compose_last_result(again["asked"]), tool_calls(),
    ])
    assert not value_claims(message), message["claims"]
    assert any("Keep the complete request declared" in step["summary"] for step in message["trace"]), message["trace"]


def test_a_bound_quantity_stays_locked_against_a_restatement(runtime):
    task = args(quantity="CPU cores")
    other = args(quantity="CPU threads")
    message, _ = chat(runtime, FirstConfigurationReadFails(), "Total CPU cores of VMware ESXi hosts?", [
        tool_calls(("aggregate_objects", task)), tool_calls(("aggregate_objects", other)),
        compose_last_result(other["asked"]), tool_calls(),
    ])
    assert not value_claims(message), message["claims"]
    assert any("Keep the complete request declared" in step["summary"] for step in message["trace"]), message["trace"]


def test_a_restatement_may_not_change_the_conditions_beside_the_quantity(runtime):
    task = args(quantity="CPU", conditions=[{"key": "power_state", "op": "eq", "value": "poweredOn"}])
    changed = args(quantity="hw_numCpuCores")
    message, _ = chat(runtime, AggregateWorld(), "Total CPU of powered-on VMware ESXi hosts?", [
        tool_calls(("aggregate_objects", task)), tool_calls(("aggregate_objects", changed)),
        compose_last_result(changed["asked"]), tool_calls(),
    ])
    assert not value_claims(message), message["claims"]
    assert any("Keep the" in step["summary"] for step in message["trace"]), message["trace"]
