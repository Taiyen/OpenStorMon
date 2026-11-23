"""'Any critical events on <cluster> in the last 7 days?' ends with the critical alert the cluster keeps."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from tests.xbot_v4_events.conftest import CLUSTER
from tests.xbot_v4_events.test_a_read_says_where_it_read_and_what_it_left_unread import cluster_alerts

ASKED = f"any critical events on {CLUSTER} in the last 7 days?"
WEEK = {"kind": "rolling", "rolling": "lastWeek", "count": 1, "words": "the last 7 days"}
LOGS_NOT_SHOWN = "The requested OS-agent log lines are not shown in this answer."


def _cluster_keeps_its_open_critical_alert(lab, hold) -> str:
    # the event table ends days before the window; the cluster's own 'alerts' property holds the open alert
    lab.nutanix("2026-09-10T08:00:00", "kCritical", "Disk bad sectors.")
    lab.stored("ntnx-1", alerts=cluster_alerts())
    return hold("ntnx-1")


def _asked(cluster: str, evidence: str | None) -> list[dict[str, Any]]:
    return [{"form": "count", "about": [cluster], "quantity": "critical events in the last 7 days",
             "evidence": evidence}]


def _night_calls(cluster: str, asked: list[dict[str, Any]], repair: list[dict[str, Any]]) -> list[Any]:
    """The calls gpt-4.1 made for this question, in order; the repair runs only when the answer check asks for one."""
    return [tool_calls(("platform_events", {"subject": {"object_ref": cluster}, "period": WEEK,
                                            "severity": ["critical"]})),
            tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_1"]}], "asked": asked,
                                           "language": "en"})),
            tool_calls(("logs", {"subject": {"object_ref": cluster}, "period": WEEK, "severity": "critical"})),
            tool_calls(("compose_answer", {"claims": repair, "asked": asked, "language": "en"})),
            tool_calls()]


def _summaries(message: dict[str, Any], kind: str) -> list[str]:
    return [step["summary"] for step in message["trace"] if step["kind"] == kind]


def _states_the_critical_alert(message: dict[str, Any]) -> None:
    counted = [one for one in message["claims"] if one["source"]["tool"] == "platform_events"]
    assert len(counted) == 1, [one["text"] for one in message["claims"]]
    [claim] = counted
    assert claim["kind"] == "count" and claim["verification"]["passed"] and claim["count"] == 1
    assert claim["text"].startswith("1 vendor event of severity critical in the last 7 days")
    assert "Disk Bad Sectors" in json.dumps([one for one in message["blocks"] if one["type"] == "table"])


@pytest.mark.parametrize("evidence", ["device_events", "events"])
def test_the_night_calls_replayed_end_with_the_critical_alert(lab, hold, events_turn, no_log_lines, evidence):
    cluster = _cluster_keeps_its_open_critical_alert(lab, hold)
    absence_of_logs = [{"kind": "absence", "result_refs": ["r_2"], "subject": {"object_refs": [cluster]}}]

    message, _model = events_turn(ASKED, _night_calls(cluster, _asked(cluster, evidence), absence_of_logs))

    assert not any("broke compose_answer" in one for one in _summaries(message, "tool"))
    assert not any("evidence:" in one for one in _summaries(message, "check")), _summaries(message, "check")
    _states_the_critical_alert(message)
    assert "no log lines" not in json.dumps(message["claims"])


@pytest.mark.parametrize("kept", [True, False])
def test_a_drafted_vendor_event_is_never_lost_when_log_lines_are_asked_too(lab, hold, events_turn, no_log_lines,
                                                                            kept):
    cluster = _cluster_keeps_its_open_critical_alert(lab, hold)
    asked = _asked(cluster, "events") + [{"form": "count", "about": [cluster], "evidence": "logs"}]
    repair = ([{"kind": "count", "result_refs": ["r_1"]}] if kept else []) + [
        {"kind": "absence", "result_refs": ["r_2"], "subject": {"object_refs": [cluster]}}]

    message, _model = events_turn(ASKED, _night_calls(cluster, asked, repair))

    assert not any("broke compose_answer" in one for one in _summaries(message, "tool"))
    checks = _summaries(message, "check")
    assert any("the request needs OS-agent log lines" in one for one in checks), checks
    _states_the_critical_alert(message)
    badges = [one["text"] for block in message["blocks"] for one in block["badges"]]
    if kept:
        # the repair kept the vendor event and added the log lines asked beside it
        assert [one["source"]["tool"] for one in message["claims"]] == ["platform_events", "logs"]
        assert LOGS_NOT_SHOWN not in badges
    else:
        # a repair that drops the vendor event has it kept beside the log lines it read
        assert [one["source"]["tool"] for one in message["claims"]] == ["platform_events", "logs"]
        assert LOGS_NOT_SHOWN not in badges


def test_counterexample_a_refusal_bound_to_no_reader_never_explains_events(lab, hold, events_turn):
    cluster = _cluster_keeps_its_open_critical_alert(lab, hold)
    message, _model = events_turn(ASKED, [
        tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "result_refs": [],
                                                   "unavailable_reason": "unsupported"}],
                                       "asked": _asked(cluster, "events"), "language": "en"})),
        tool_calls()])

    checks = _summaries(message, "check")
    assert any("the request needs events" in one and "platform_events" in one for one in checks), checks
