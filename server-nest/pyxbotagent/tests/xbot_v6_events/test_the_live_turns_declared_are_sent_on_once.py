"""The live turns of the events class, with an ask declared as Haiku sends it in one compose call of five, replayed.

An answer that says events only from NG's alert rules, which found nothing, is sent back once for platform_events
over the same subject and period; the device's own alerts, or the reason they cannot be read, then stand beside it.
"""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from tests.xbot_v6_events.conftest import (CLUSTER, CLUSTER_ASKED, COMMVAULT, COMMVAULT_ASKED, NOT_SHOWN, WEEK, badges,
                                           by_tool, cluster_keeps_its_critical_alert, commvault_alerts, composed,
                                           sent_back)

UNREAD = {"form": "count", "about": [], "quantity": "unread Commvault alerts"}


def _told(model, after: int) -> str:
    """The first correction the model was told in reply to its compose_answer call of model request `after`."""
    reply = [one for one in model.requests[after + 1]["messages"] if one.get("role") == "tool"][-1]
    return json.loads(reply["content"])["error"]["detail"]["errors"][0]


def _the_six_alerts_beside_the_rules(message: dict[str, Any]) -> None:
    tools = by_tool(message)
    [rules] = tools["alerts_active"]
    [own] = tools["platform_events"]
    assert rules["verification"]["passed"] and rules["count"] == 0
    assert own["verification"]["passed"] and own["count"] == 6, own["text"]
    assert NOT_SHOWN not in badges(message)


@pytest.mark.parametrize("evidence", ["events", None])
def test_unread_commvault_alerts_ev2_are_read_from_the_alert_objects_after_one_send_back(lab, rules, events_turn,
                                                                                       evidence):
    commvault_alerts(lab)
    asked = [{**UNREAD, **({"evidence": evidence} if evidence else {})}]

    # ev-2 / backup-tape-hw-0428 (turn be9d5e3b): search, NG's rules, a count of their empty read
    message, model = events_turn(COMMVAULT_ASKED, [
        tool_calls(("search_objects", {"query": "commvault"})),
        tool_calls(("alerts_active", {"subject": COMMVAULT})),
        composed([{"kind": "count", "result_refs": ["r_1"]}], asked),
        tool_calls(("platform_events", {"subject": COMMVAULT})),
        tool_calls(("platform_events", {"subject": COMMVAULT, "record_kind": "alert"})),
        composed([{"kind": "count", "result_refs": ["r_1"]}, {"kind": "count", "result_refs": ["r_2"]}], asked),
        tool_calls()])

    assert len(sent_back(message)) == 1 and len(model.requests) == 6
    told = _told(model, 2)
    assert told.startswith("r_1 (alerts_active) holds only NG's alert rules, which found nothing here")
    assert 'read platform_events with {"subject":{"scope":{"platform":"commvault"}}} and draft' in told
    _the_six_alerts_beside_the_rules(message)


def test_critical_events_on_the_cluster_ev1_end_with_its_critical_alert_after_one_send_back(lab, hold, rules,
                                                                                          events_turn):
    cluster_keeps_its_critical_alert(lab)
    asked = [{"form": "count", "about": ["o_1"], "quantity": "critical events in the last 7 days",
              "evidence": "events"}]
    rule_read = {"subject": {"object_ref": "o_1"}, "period": WEEK, "level": "critical"}
    own_read = {"subject": {"object_ref": "o_1"}, "period": WEEK, "severity": ["critical"]}
    nothing_fired = {"kind": "absence", "result_refs": ["r_2"], "subject": {"object_refs": ["o_1"]}}

    # ev-1 turn 1 (efbb637f): search, NG's rules of level critical in the week, an absence over their empty read
    message, model = events_turn(CLUSTER_ASKED, [
        tool_calls(("search_objects", {"query": CLUSTER})),
        tool_calls(("alert_events", rule_read)),
        composed([nothing_fired], asked),
        tool_calls(("platform_events", own_read)),
        composed([nothing_fired, {"kind": "count", "result_refs": ["r_3"]}], asked),
        tool_calls()])

    assert len(sent_back(message)) == 1 and len(model.requests) == 5
    told = _told(model, 2)
    assert told.startswith("r_2 (alert_events) holds only NG's alert rules")
    assert f"read platform_events with {json.dumps(own_read, separators=(',', ':'))} and draft" in told
    tools = by_tool(message)
    [own] = tools["platform_events"]
    assert own["verification"]["passed"] and own["count"] == 1, own["text"]
    assert "Disk Bad Sectors" in json.dumps([one for one in message["blocks"] if one["type"] == "table"])
    [rules_said] = tools["alert_events"]
    assert rules_said["verification"]["passed"] and "XorMon rules" in rules_said["text"]
    assert NOT_SHOWN not in badges(message)


def test_a_repair_that_reads_nothing_more_leaves_the_first_answer_and_says_what_it_lacks(lab, rules, events_turn):
    commvault_alerts(lab)
    asked = [{**UNREAD, "evidence": "events"}]
    first = [{"kind": "count", "result_refs": ["r_1"]}]

    message, model = events_turn(COMMVAULT_ASKED, [
        tool_calls(("alerts_active", {"subject": COMMVAULT})),
        composed(first, asked),
        composed(first, asked),
        tool_calls()])

    assert len(sent_back(message)) == 1 and len(model.requests) == 3
    [claim] = message["claims"]
    assert claim["source"]["tool"] == "alerts_active" and claim["count"] == 0
    assert NOT_SHOWN in badges(message)


def test_a_platform_events_refusal_said_beside_the_empty_rule_read_is_the_explanation(lab, hold, rules,
                                                                                      events_turn):
    # network-1161 turn 2: platform_events refused for want of an event table, NG's rules empty, only they were said
    vm = hold("vm-1")
    asked = [{"form": "which", "about": [vm], "quantity": "flaps", "evidence": "events"}]
    month = {"kind": "rolling", "rolling": "lastMonth"}
    nothing_fired = {"kind": "absence", "result_refs": ["r_1"], "subject": {"object_refs": [vm]}}

    message, model = events_turn("which of those flapped", [
        tool_calls(("platform_events", {"subject": {"object_refs": [vm]}, "period": None, "text": "flap"})),
        tool_calls(("alert_events", {"subject": {"object_refs": [vm]}, "period": month})),
        composed([nothing_fired], asked),
        composed([nothing_fired, {"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported",
                                  "subject": {"object_refs": [vm]}}], asked),
        tool_calls()])

    assert len(sent_back(message)) == 1 and len(model.requests) == 4
    assert 'read platform_events with {"subject":{"object_refs":["o_1"]},"period":{"kind":"rolling","rolling":' \
           '"lastMonth"}} and draft' in _told(model, 2)
    refused = [one for one in message["claims"] if one["kind"] == "unavailable"]
    assert [one["verification"]["passed"] for one in refused] == [True]
    assert "no event table" in refused[0]["text"], refused[0]["text"]
    assert any(one["source"]["tool"] == "alert_events" for one in message["claims"])
    assert NOT_SHOWN not in badges(message)


@pytest.mark.parametrize("declared", ["rule_events", "rule_config"])
def test_counterexample_an_ask_declared_about_ng_rules_is_not_sent_on(lab, hold, rules, events_turn, declared):
    cluster_keeps_its_critical_alert(lab)
    asked = [{"form": "count", "about": [], "quantity": "NG alert rules fired", "evidence": declared}]

    message, model = events_turn(f"did any NG alert rule fire on {CLUSTER} in the last 7 days?", [
        tool_calls(("search_objects", {"query": CLUSTER})),
        tool_calls(("alert_events", {"subject": {"object_ref": "o_1"}, "period": WEEK})),
        composed([{"kind": "absence", "result_refs": ["r_2"], "subject": {"object_refs": ["o_1"]}}], asked),
        tool_calls()])

    # a declared rule configuration is still asked of alert_rules, never of the device's own events
    assert not sent_back(message) and len(model.requests) == (3 if declared == "rule_events" else 4)
    assert [one["source"]["tool"] for one in message["claims"]] == ["alert_events"]
