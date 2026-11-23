"""Errors a device logged and alerts a product keeps are platform_events, never stood in for by OS-agent logs."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent import prompt
from pyxbotagent.agent.runner import default_registry
from pyxbotagent.tools.state import ALERT_PAGE
from tests.xbot_v4_events.conftest import LIBRARY
from tests.xbot_v4_events.test_commvault_alerts_come_from_its_alert_objects import alerts
from tests.xbot_v4_events.test_errors_a_tape_library_logged_come_from_its_event_objects import libraries

TAPE_ASKED = f"what errors did the tape library {LIBRARY} log this week"
THIS_WEEK = {"kind": "calendar", "calendar": "this_week"}
COMMVAULT_ASKED = "how many unread commvault alerts are there?"
COMMVAULT = {"scope": {"platform": "commvault"}}


def _summaries(message: dict[str, Any], kind: str) -> list[str]:
    return [step["summary"] for step in message["trace"] if step["kind"] == kind]


def _compose(claims: list[dict[str, Any]], asked: list[dict[str, Any]]) -> Any:
    return tool_calls(("compose_answer", {"claims": claims, "asked": asked, "language": "en"}))


def _no_rule_fires_on_commvault(events_ng) -> None:
    events_ng.add("GET", "alerting/active", params={"hw_type": "commvault", "page": 1, "limit": ALERT_PAGE},
                  response={"as_of": "2026-09-24T08:00:00.000Z", "count": 0, "events": []})


@pytest.mark.parametrize("evidence", ["device_events", "events"])
def test_the_tape_library_night_calls_end_with_what_ng_keeps_of_its_errors(lab, hold, events_turn, no_log_lines,
                                                                           evidence):
    libraries(lab)
    library = hold("lib-1")
    asked = [{"form": "count", "about": [library], "quantity": "error events this week", "evidence": evidence}]
    absence = {"kind": "absence", "subject": {"object_refs": [library]}}

    message, _model = events_turn(TAPE_ASKED, [
        tool_calls(("platform_events", {"subject": {"object_ref": library}, "severity": ["error"],
                                        "period": THIS_WEEK})),
        tool_calls(("platform_events", {"subject": {"object_ref": library}, "record_kind": "event",
                                        "severity": ["error"], "period": THIS_WEEK})),
        _compose([{**absence, "result_refs": ["r_1"]}], asked),
        tool_calls(("logs", {"subject": {"object_ref": library}, "period": THIS_WEEK, "severity": "error"})),
        _compose([{**absence, "result_refs": ["r_2"]}], asked),
        tool_calls()])

    assert not any("broke compose_answer" in one for one in _summaries(message, "tool"))
    assert not any("part(s) of the question not given" in one for one in _summaries(message, "check"))
    [claim] = message["claims"]
    assert claim["source"]["tool"] == "platform_events" and claim["verification"]["passed"]
    assert claim["text"].startswith(f"XorMon keeps no event of severity error for {LIBRARY} this week so far")
    assert "the newest matching one is from Sep 18 10:22" in claim["text"]
    assert "log lines" not in json.dumps(message["claims"])


def test_counterexample_a_request_for_os_agent_log_lines_still_wants_the_logs(lab, hold, events_turn):
    libraries(lab)
    library = hold("lib-1")
    asked = [{"form": "count", "about": [library], "quantity": "error log lines this week", "evidence": "logs"}]

    message, _model = events_turn(TAPE_ASKED, [
        tool_calls(("platform_events", {"subject": {"object_ref": library}, "record_kind": "event",
                                        "severity": ["error"], "period": THIS_WEEK})),
        _compose([{"kind": "absence", "result_refs": ["r_1"], "subject": {"object_refs": [library]}}], asked),
        tool_calls()])

    checks = _summaries(message, "check")
    assert any("the request needs OS-agent log lines" in one for one in checks), checks


def test_alerts_of_ng_rules_point_to_the_alerts_a_product_or_device_keeps_itself():
    offered = {one["name"]: one for one in prompt.tool_schemas(default_registry(),
                                                               ["alerts_active", "alert_events", "logs"])}
    assert offered["alerts_active"]["description"].startswith(
        "Alerts of NG's rules firing now, for an object, a set, an area or the whole estate. A product's or "
        "device's own alerts are platform_events; unless the person says whose, read both.")
    assert offered["alert_events"]["description"].startswith("Alert events of NG's rules recorded in a period")
    assert offered["logs"]["description"].startswith("OS-agent log lines of a set in a period")


@pytest.mark.parametrize("evidence", ["events", "device_events"])
def test_unread_commvault_alerts_read_both_sources_and_say_both(lab, events_ng, events_turn, evidence):
    alerts(lab)
    _no_rule_fires_on_commvault(events_ng)
    asked = [{"form": "count", "about": [], "quantity": "unread Commvault alerts", "evidence": evidence}]

    message, _model = events_turn(COMMVAULT_ASKED, [
        tool_calls(("alerts_active", {"subject": COMMVAULT}),
                   ("platform_events", {"subject": COMMVAULT, "record_kind": "alert"})),
        _compose([{"kind": "absence", "result_refs": ["r_1"]}, {"kind": "count", "result_refs": ["r_2"]}], asked),
        tool_calls()])

    assert not any("broke compose_answer" in one for one in _summaries(message, "tool"))
    assert not any("part(s) of the question not given" in one for one in _summaries(message, "check"))
    by_tool = {one["source"]["tool"]: one for one in message["claims"]}
    assert set(by_tool) == {"alerts_active", "platform_events"}
    assert by_tool["platform_events"]["count"] == 6 and by_tool["platform_events"]["verification"]["passed"]


def test_the_night_read_of_ng_rules_alone_is_sent_to_the_products_own_alerts(lab, events_ng, events_turn):
    alerts(lab)
    _no_rule_fires_on_commvault(events_ng)
    asked = [{"form": "count", "about": [], "quantity": "unread Commvault alerts", "evidence": "device_events"}]

    message, _model = events_turn(COMMVAULT_ASKED, [
        tool_calls(("alerts_active", {"subject": COMMVAULT})),
        _compose([{"kind": "absence", "result_refs": ["r_1"]}], asked),
        tool_calls(("platform_events", {"subject": COMMVAULT, "record_kind": "alert"})),
        _compose([{"kind": "absence", "result_refs": ["r_1"]}, {"kind": "count", "result_refs": ["r_2"]}], asked),
        tool_calls()])

    checks = _summaries(message, "check")
    assert any("the request needs device-reported events" in one and "platform_events" in one
               for one in checks), checks
    counted = [one for one in message["claims"] if one["source"]["tool"] == "platform_events"]
    assert counted and counted[0]["count"] == 6


def test_counterexample_alerts_of_ng_rules_asked_by_name_are_answered_by_the_rule_readers(lab, events_ng,
                                                                                          events_turn):
    alerts(lab)
    _no_rule_fires_on_commvault(events_ng)
    asked = [{"form": "count", "about": [], "quantity": "NG alert rules firing", "evidence": "rule_events"}]

    message, _model = events_turn("how many NG alert rules fire on commvault now?", [
        tool_calls(("alerts_active", {"subject": COMMVAULT})),
        _compose([{"kind": "absence", "result_refs": ["r_1"]}], asked),
        tool_calls()])

    assert not any("part(s) of the question not given" in one for one in _summaries(message, "check"))
    [claim] = message["claims"]
    assert claim["source"]["tool"] == "alerts_active" and claim["verification"]["passed"]
