"""A kind or platform written into asked.about is read the way compose_answer reads it: dropped, never a refusal."""

from __future__ import annotations

from copy import deepcopy
import json
from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent import runner
from pyxbotagent.catalog import load_catalog
from tests.xbot_aggregate.test_aggregate import SCOPE, AggregateWorld, args, chat
from tests.xbot_aggregate.test_execution_lock import FirstConfigurationReadFails

#: Twelve ESXi hosts of 40 cores and 80 threads each, as the stand-in for the lab's twelve.
HOSTS = ("poweredOn",) * 12
ESXI = {"kind": "esxi", "platform": "vmware"}


@pytest.fixture
def agent_catalog():
    return load_catalog(None)


@pytest.fixture
def loops(monkeypatch):
    """What each agent loop of the turn ended with."""
    found = []
    original = runner.run_loop

    def recorded(**kwargs):
        result = original(**kwargs)
        found.append(deepcopy(result))
        return result

    monkeypatch.setattr(runner, "run_loop", recorded)
    return found


def _aggregate_result(request: dict[str, Any]) -> str | None:
    for message in reversed(request["messages"]):
        if message.get("role") != "tool":
            continue
        try:
            body = json.loads(message.get("content") or "")
        except ValueError:
            continue
        if isinstance(body, dict) and body.get("tool") == "aggregate_objects":
            return (body.get("refs_out") or {}).get("result_ref")
    return None


def _value_from_the_aggregate(request: dict[str, Any]) -> dict[str, Any]:
    """The model drafts the value of the aggregate it was answered, when it was answered one."""
    ref = _aggregate_result(request)
    if ref is None:
        return tool_calls()
    return tool_calls(("compose_answer", {"claims": [{"kind": "value", "result_refs": [ref]}], "language": "en"}))


def _said(message: dict[str, Any]) -> str:
    return " ".join(step["summary"] for step in message["trace"])


def test_the_esxi_threads_turn_answers_the_sum_of_threads(runtime, loops):
    first = {"subject": {"scope": ESXI}, "operation": "sum", "quantity": "CPU threads", "language": "en",
             "asked": [{"form": "total", "about": ["CPU threads"], "quantity": "CPU threads"}]}
    second = {"scope": ESXI, "operation": "sum", "quantity": "CPU threads", "language": "en",
              "asked": [{"form": "total", "about": ["esxi"], "quantity": "CPU threads"}]}
    message, model = chat(runtime, AggregateWorld(states=HOSTS),
                          "How many CPU threads do the VMware ESXi servers have in total?", [
        tool_calls(("aggregate_objects", first)), tool_calls(("aggregate_objects", second)),
        _value_from_the_aggregate, tool_calls(),
    ])
    said = _said(message)
    assert "'esxi' does not match" not in said and "original conditions" not in said, said
    [claim] = [one for one in message["claims"] if one["kind"] == "value"]
    assert claim["value"]["number"] == 960 and claim["verification"]["passed"], message["claims"]
    assert all(-1 not in loop.task_constraints for loop in loops)
    assert loops[0].task_asked == [{"form": "total", "about": [], "quantity": "CPU threads"}]


def test_the_esxi_memory_turn_is_admitted_and_read_by_the_aggregate(runtime, loops):
    first = {"subject": {"scope": ESXI}, "operation": "sum", "quantity": "memory", "language": "en",
             "asked": [{"form": "total", "about": ["memory"], "quantity": "memory"}]}
    second = {"scope": ESXI, "operation": "sum", "quantity": "memory", "language": "en",
              "asked": [{"form": "total", "about": ["ESXi servers"], "quantity": "memory"}]}
    message, model = chat(runtime, AggregateWorld(states=HOSTS),
                          "How much memory do all VMware ESXi servers have in total?", [
        tool_calls(("aggregate_objects", first)), tool_calls(("aggregate_objects", second)),
        _value_from_the_aggregate, tool_calls(),
    ])
    said = _said(message)
    assert "'ESXi servers' does not match" not in said, said
    assert all(-1 not in loop.task_constraints for loop in loops)
    assert loops[0].task_constraints[0]["quantity_key"] == "memory_bytes"
    [claim] = [one for one in message["claims"] if one["kind"] == "value"]
    assert claim["value"]["number"] == 12 * 256 * 1024 ** 3 and claim["verification"]["passed"], claim


def test_the_chat_admits_every_other_declared_field_as_sent(runtime, loops):
    task = args(quantity="CPU threads")
    sent = {"form": "total", "about": ["ESXi servers", "esxi"], "quantity": "(" * 75 + "  CPU   threads ",
            "evidence": None, "in_state": None}
    task["asked"] = [sent]
    message, model = chat(runtime, AggregateWorld(), "How many CPU threads do the VMware ESXi hosts have in total?",
                          [tool_calls(("aggregate_objects", task)), tool_calls()])
    assert loops[0].task_asked == [{**sent, "about": []}], _said(message)
    [claim] = [one for one in message["claims"] if one["kind"] == "value"]
    assert claim["value"]["number"] == 240 and claim["verification"]["passed"], message["claims"]


@pytest.mark.parametrize("about", [["storage pools"], ["vmware esxi", "esxi"], ["r_2"]])
def test_a_whole_kind_count_with_words_in_about_finishes_in_one_round(runtime, loops, about):
    task = args("count")
    task["asked"][0]["about"] = about
    message, model = chat(runtime, AggregateWorld(), "How many VMware ESXi hosts?",
                          [tool_calls(("aggregate_objects", task)), tool_calls()])
    assert len(model.requests) == 1, _said(message)
    assert any(one.get("count") == 3 and one["verification"]["passed"] for one in message["claims"]), message
    assert loops[0].asked == [{"form": "count", "about": []}]
    assert f"{json.dumps(about)} in asked.about names no held object or set" in _said(message), _said(message)


def test_a_filtered_count_with_a_kind_in_about_answers_with_its_condition(runtime, loops):
    vms = {**SCOPE, "kind": "vm"}
    task = args("count", scope=vms, conditions=[{"key": "power_state", "op": "eq", "value": "poweredOn"}])
    task["asked"][0]["about"] = ["vm"]
    message, model = chat(runtime, AggregateWorld(kind="vm"), "How many VMware VMs are powered on?", [
        tool_calls(("aggregate_objects", task)), tool_calls(),
    ])
    assert len(model.requests) == 1, _said(message)
    assert any(one.get("count") == 2 and one["verification"]["passed"] for one in message["claims"]), message
    assert loops[0].task_constraints[0]["conditions"] == task["conditions"]


def test_a_later_unfiltered_count_is_still_refused_as_a_changed_task(runtime):
    vms = {**SCOPE, "kind": "vm"}
    task = args("count", scope=vms, conditions=[{"key": "state", "op": "eq", "value": "running"}])
    task["asked"][0]["about"] = ["vm"]
    message, model = chat(runtime, AggregateWorld(kind="vm"), "How many VMware VMs are running?", [
        tool_calls(("aggregate_objects", task)), tool_calls(("aggregate_objects", args("count", scope=vms))),
        tool_calls(),
    ])
    said = _said(message)
    assert "Keep the aggregate subject, quantity and conditions unchanged" in said, said
    assert not any(one["kind"] == "count" for one in message["claims"]), message


def test_a_retry_that_adds_words_to_about_keeps_the_declared_request(runtime, loops):
    plain = args(quantity="CPU threads")
    worded = deepcopy(plain)
    worded["asked"][0]["about"] = ["ESXi servers"]
    message, model = chat(runtime, FirstConfigurationReadFails(), "Total CPU threads of the VMware ESXi hosts?", [
        tool_calls(("aggregate_objects", plain)), tool_calls(("aggregate_objects", worded)),
        _value_from_the_aggregate, tool_calls(),
    ])
    said = _said(message)
    assert "Keep the complete request declared" not in said and "do not match its signature" not in said, said
    [claim] = [one for one in message["claims"] if one["kind"] == "value"]
    assert claim["value"]["number"] == 240 and claim["verification"]["passed"], message["claims"]
    assert loops[0].task_asked == plain["asked"]


def test_a_declaration_invalid_in_another_field_is_still_refused_and_keeps_its_sum(runtime, loops):
    task = args(quantity="CPU threads")
    task["asked"][0].update(about=["ESXi servers"], form="ranking")
    message, model = chat(runtime, AggregateWorld(), "Total CPU threads of the VMware ESXi hosts?", [
        tool_calls(("aggregate_objects", task)), tool_calls(),
    ])
    assert "asked/0/form" in _said(message), _said(message)
    assert loops[0].task_constraints[-1]["quantity"] == "CPU threads"


def test_a_declaration_invalid_in_another_field_still_keeps_its_filter_from_a_changed_task(runtime):
    vms = {**SCOPE, "kind": "vm"}
    first = args("count", scope=vms, conditions=[{"key": "power_state", "op": "eq", "value": "running"}])
    first["asked"][0].update(about=["vm"], form="ranking")
    message, model = chat(runtime, AggregateWorld(kind="vm"), "How many VMware VMs are running?", [
        tool_calls(("aggregate_objects", first)), tool_calls(("aggregate_objects", args("count", scope=vms))),
        tool_calls(),
    ])
    assert len(model.requests) == 3, _said(message)
    assert not any(one["kind"] == "count" for one in message["claims"]), message
    assert "without changing the aggregate" in _said(message), _said(message)


def test_a_sum_sent_with_no_declaration_holds_nothing_and_compose_declares_the_ask(runtime, loops):
    # live 11 Oct (ECS buckets): an undeclared sum held the turn to itself and every answer after it was refused until
    # the turn ended with none; the ask is declared in compose instead, and a count is not taken for the total
    core = {key: value for key, value in args(quantity="CPU threads").items() if key != "asked"}
    count = {"claims": [{"kind": "count", "result_refs": ["r_1"]}], "language": "en"}
    asked = [{"form": "total", "about": [], "quantity": "CPU threads", "evidence": "property"}]
    message, model = chat(runtime, AggregateWorld(), "Total CPU threads of the VMware ESXi hosts?", [
        tool_calls(("aggregate_objects", core)), tool_calls(("list_objects", {"scope": SCOPE})),
        tool_calls(("compose_answer", count)), tool_calls(("compose_answer", {**count, "asked": asked})),
        tool_calls()])
    assert -1 not in loops[0].task_constraints
    told = [one["content"] for one in model.requests[3]["messages"] if one.get("role") == "tool"][-1]
    assert "sent a sum without declaring the request" in told, told
    told = [one["content"] for one in model.requests[4]["messages"] if one.get("role") == "tool"][-1]
    assert "does not give what the person asked" in told, told
    badges = [badge["text"] for block in message["blocks"] for badge in block.get("badges") or []]
    assert "The requested configuration properties are not shown in this answer." in badges, badges
