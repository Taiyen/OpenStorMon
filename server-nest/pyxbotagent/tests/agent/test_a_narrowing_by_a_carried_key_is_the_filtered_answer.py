"""After NG refused a condition key and the population was listed without it, a count over a complete narrowing of
that population by the same condition under a key its members carry is the filtered answer, and the count says the
condition it counted by. Any other change of the predicate (its op, its value, the key the person said) stays refused
with the call that executes it (vmware-2821: snapshot_count gt 0 refused, then snapshot_list neq "" - another key
and another predicate - is never the answer)."""

from __future__ import annotations

import json

from pyxbotagent.adapters.scripted import tool_calls
from tests.agent.test_refused_filter_discovery import SCOPE, DiscoveryWorld, compose, limit
from tests.xbot_aggregate.test_aggregate import chat

DISCOVERY = {"scope": SCOPE, "count_only": False}


def _listed(condition):
    return tool_calls(("list_objects", {"scope": SCOPE, "conditions": [condition], "count_only": True}))


def _narrowed(condition):
    return tool_calls(("narrow_selection", {"selection_ref": "s_1", "conditions": [condition]}))


def _told(model):
    return [json.loads(one["content"]) for request in model.requests for one in request["messages"]
            if one.get("role") == "tool" and "Property discovery is not" in one["content"]]


def _counts(message):
    return [one for one in message["claims"] if one["kind"] == "count"]


def _turn(runtime, sentence, refused, narrowed):
    return chat(runtime, DiscoveryWorld(), sentence, [
        _listed(refused), tool_calls(("list_objects", DISCOVERY)), _narrowed(narrowed), compose("r_2"), limit(),
        tool_calls()])


def test_the_same_condition_under_a_carried_key_is_the_filtered_answer_and_says_the_condition(runtime):
    message, model = _turn(runtime, "is any worker held in reserve?", {"key": "state", "op": "eq", "value": "standby"},
                           {"key": "deployment_band", "op": "eq", "value": "standby"})
    [claim] = _counts(message)
    assert claim["count"] == 2 and claim["verification"]["passed"], message
    assert 'matching "Deployment band is standby"' in claim["text"]
    assert _told(model) == []


def test_counterexample_a_changed_op_and_value_is_never_the_filtered_answer(runtime):
    # the refused predicate was "state gt 0"; "deployment_band eq standby" is another predicate, not its key put right
    message, model = _turn(runtime, "is any worker held in reserve?", {"key": "state", "op": "gt", "value": 0},
                           {"key": "deployment_band", "op": "eq", "value": "standby"})
    assert _counts(message) == [], message
    assert _told(model)


def test_counterexample_the_reversed_op_is_never_the_filtered_answer(runtime):
    # the reviewer's probe: "neq standby" counts exactly the worker that is not in reserve
    message, model = _turn(runtime, "is any worker held in reserve?", {"key": "state", "op": "eq", "value": "standby"},
                           {"key": "deployment_band", "op": "neq", "value": "standby"})
    assert _counts(message) == [], message
    assert _told(model)


def test_counterexample_vmware_2821_another_key_with_another_predicate_stays_refused(runtime):
    # snapshot_count gt 0 refused by NG, then snapshot_list neq "": another key and another op and value
    message, model = _turn(runtime, "is there a leftover snapshot on any worker?",
                           {"key": "state", "op": "gt", "value": 0},
                           {"key": "deployment_band", "op": "neq", "value": ""})
    assert _counts(message) == [], message
    assert _told(model)


def test_counterexample_a_value_the_person_said_is_never_narrowed_by_another(runtime):
    message, model = _turn(runtime, "How many idle workers?", {"key": "state", "op": "eq", "value": "idle"},
                           {"key": "deployment_band", "op": "eq", "value": "standby"})
    assert _counts(message) == [], message
    assert _told(model)


def test_counterexample_the_unfiltered_population_is_refused_with_the_call_that_filters_it(runtime):
    message, model = chat(runtime, DiscoveryWorld(), "is any worker held in reserve?", [
        _listed({"key": "state", "op": "gt", "value": 0}), tool_calls(("list_objects", DISCOVERY)),
        compose("r_1"), limit(), tool_calls()])
    assert _counts(message) == [], message
    [told] = _told(model)[:1]
    assert told["error"]["detail"]["suggested_call"] == {
        "tool": "read_properties", "arguments": {"subject": {"selection_ref": "s_1"}}}
