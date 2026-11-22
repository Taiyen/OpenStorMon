"""The vendor-events lab with NG's alert rules answering, and the live turns of the events class replayed over it."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from tests.xbot_v4_events.conftest import CLASS_OF, CLUSTER, events_ng, hold, lab, labelled  # noqa: F401
from tests.xbot_v4_events.test_a_read_says_where_it_read_and_what_it_left_unread import cluster_alerts
from tests.xbot_v4_fix_evid.conftest import events_turn  # noqa: F401
from pyxbotagent.testing.ng_rows import search_parents

COMMVAULT = {"scope": {"platform": "commvault"}}
COMMVAULT_ASKED = "how many unread commvault alerts are there?"
CLUSTER_ASKED = f"any critical events on {CLUSTER} in the last 7 days?"
WEEK = {"kind": "rolling", "rolling": "lastWeek"}
SENT_BACK = "only NG's alert rules, which found nothing here"
NOT_SHOWN = "The events and alerts the devices report themselves are not shown in this answer."


def history_event(item_id: str, name: str, level: str = "critical") -> dict[str, Any]:
    """One event an NG alert rule recorded on one object, as NG's alerting history answers it."""
    return {"alerting_history_id": "h-1", "triggered": "2026-09-23T08:00:00.000Z", "level": level,
            "metric": {"key": "cpu_util", "label": "CPU utilization", "unit": "%"}, "limit": 90, "targets": [],
            "alerting_group": {"alerting_group_id": "g-1", "label": "Cluster CPU", "alert_type": "metric"},
            "items": [{"item_id": item_id, "label": name, "hw_type": "nutanix", "subsystem": "cluster",
                       "overlimit": "97", "triggered": "2026-09-23T08:00:00.000Z"}],
            "items_count": 1, "items_dropped": 0}


@pytest.fixture
def rules(events_ng, monkeypatch):
    """NG's alert rules: none fires and none recorded anything, unless a test gives them events to answer."""
    answer = events_ng._answer
    recorded: list[dict[str, Any]] = []

    def answered(method: str, clean: str, payload: Any) -> Any:
        if method == "GET" and clean == "alerting/active":
            return {"as_of": "2026-09-24T08:00:00.000Z", "state": "active", "count": 0, "page": 1, "limit": 100,
                    "events": []}
        if method == "GET" and clean == "alerting/events":
            return {"count": len(recorded), "page": 1, "limit": 100, "events": list(recorded)}
        if method == "GET" and clean == "architecture/search":
            return _named(events_ng.lab, str((payload or {}).get("search") or ""))
        return answer(method, clean, payload)

    monkeypatch.setattr(events_ng, "_answer", answered)
    return recorded


def _named(lab, query: str) -> dict[str, Any]:
    """NG's search of a name over the lab's objects: those whose name holds the query."""
    rows = [{"item_id": item_id, "label": name, "hw_type": platform, "class": CLASS_OF[platform], "subsystem": kind,
             **search_parents(lab.objects[parent][0] if parent else None, parent)}
            for item_id, (name, platform, kind, parent) in lab.objects.items()
            if query.casefold() in name.casefold() and item_id not in lab.hidden]
    return {"metadata": {"start": 0, "end": 199, "max": max(len(rows) - 1, 0), "page": 0, "total": len(rows),
                         "limit": 200}, "items": rows}


def commvault_alerts(lab) -> None:
    """The six unread alerts Commvault keeps as objects of its alert kind, two of them critical."""
    lab.commvault_alert("al-1", "2026-09-20T08:00:00", "Critical", "Backup Job Failed")
    lab.commvault_alert("al-2", "2026-09-19T08:00:00", "Critical", "License")
    lab.commvault_alert("al-3", "2026-09-18T08:00:00", "Warning", "Storage Threshold")
    lab.commvault_alert("al-4", "2026-09-17T08:00:00", "Warning", "MediaAgent Offline")
    lab.commvault_alert("al-5", "2026-09-16T08:00:00", "Warning", "SLA Breach")
    lab.commvault_alert("al-6", "2026-09-15T08:00:00", "Info", "Backup Job Completed")


def cluster_keeps_its_critical_alert(lab) -> None:
    """The cluster's event table ends before the week; its stored alerts hold the open critical one."""
    lab.nutanix("2026-09-10T08:00:00", "kCritical", "Disk bad sectors.")
    lab.stored("ntnx-1", alerts=cluster_alerts())


def summaries(message: dict[str, Any], kind: str) -> list[str]:
    """The trace lines of one kind, in order."""
    return [step["summary"] for step in message["trace"] if step["kind"] == kind]


def badges(message: dict[str, Any]) -> list[str]:
    return [one["text"] for block in message["blocks"] for one in block["badges"]]


def composed(claims: list[dict[str, Any]], asked: list[dict[str, Any]] | None = None) -> Any:
    """One compose_answer call of the model, with the declaration only when it sent one."""
    return tool_calls(("compose_answer", {"claims": claims, **({"asked": asked} if asked else {}), "language": "en"}))


def sent_back(message: dict[str, Any]) -> list[str]:
    """The answer-check lines that sent the drafts back for the device's own events."""
    return [one for one in summaries(message, "check") if SENT_BACK in one]


def by_tool(message: dict[str, Any]) -> dict[str, list[dict[str, Any]]]:
    out: dict[str, list[dict[str, Any]]] = {}
    for claim in message["claims"]:
        out.setdefault(claim["source"]["tool"], []).append(claim)
    return out
