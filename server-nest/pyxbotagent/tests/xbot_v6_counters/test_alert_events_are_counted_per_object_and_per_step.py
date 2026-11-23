"""alert_events counted in code: per object over every event of the window, most first with whoever shares place 1
(container-cloud-0551 "which object triggered the most alerts in the last 7 days?"), and per week with NG's own
count of each step (backup-tape-hw-0050's call, refused before as "one answer for the whole window")."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.tools import state

WEEK_FROM, NOW = "2026-09-17T08:00:00.000Z", "2026-09-24T08:00:00.000Z"


def fired(item_id: str, name: str) -> dict[str, Any]:
    return {"item_id": item_id, "label": name, "hw_type": "fwall", "subsystem": "inspection", "overlimit": "9",
            "triggered": None}


def event(event_id: str, level: str, at: str, *items: dict[str, Any]) -> dict[str, Any]:
    return {"alerting_history_id": event_id, "triggered": at, "level": level,
            "metric": {"key": "ips_hits", "label": "IPS hits", "unit": "count"}, "limit": 5, "targets": [],
            "alerting_group": {"alerting_group_id": "g-1", "label": "IPS", "alert_type": "metric"},
            "items": list(items), "items_count": len(items), "items_dropped": 0}


@pytest.fixture
def counted_by_ng(fake_ng, monkeypatch):
    """NG's alert history that counts any window itself: two events in each step asked with count."""
    asked: list[dict[str, Any]] = []
    plain = fake_ng.get

    def get(path: str, params: dict[str, Any] | None = None, **kwargs: Any) -> Any:
        if path.strip("/").endswith("alerting/events") and (params or {}).get("count"):
            asked.append(dict(params or {}))
            return {"from": params["from"], "to": params["to"], "count": 2}
        return plain(path, params, **kwargs)

    monkeypatch.setattr(fake_ng, "get", get)
    return asked


def test_which_object_fired_the_most_is_counted_over_every_event_with_the_tie_said(estate, fake_ng, run, stored):
    fake_ng.add("GET", "alerting/events", params={"from": WEEK_FROM, "to": NOW, "page": 1, "limit": state.ALERT_PAGE},
                response={"from": WEEK_FROM, "to": NOW, "count": 3, "page": 1, "limit": state.ALERT_PAGE, "events": [
                    event("e-3", "warning", "2026-09-23T08:00:00.000Z", fired("c", "fw-c")),
                    event("e-2", "warning", "2026-09-22T08:00:00.000Z", fired("a", "fw-a"), fired("b", "fw-b")),
                    event("e-1", "critical", "2026-09-21T08:00:00.000Z", fired("a", "fw-a"), fired("b", "fw-b"))]})
    outcome = run("alert_events", {"period": {"kind": "rolling", "rolling": "lastWeek"}, "count_only": False,
                                   "order": "newest_first", "group_by": "object"},
                  sentence="which object triggered the most alerts in the last 7 days?")
    assert outcome.ok, outcome.refusal
    answer = outcome.answer
    assert [(row["name"], row["value"]) for row in answer.rows] == [("fw-a", 2), ("fw-b", 2), ("fw-c", 1)]
    assert answer.rows[0]["levels"] == "critical 1, warning 1"
    assert answer.summary["events"] == 3 and answer.summary["count"] == 3
    assert answer.summary["ties_beyond"]["position"] == 1 and answer.summary["ties_beyond"]["count"] == 1
    result, data = stored(answer.refs_out.result_ref)
    assert result.complete and result.narrowed.asked == 3
    assert result.recipe.args["ordering"]["direction"] == "desc" and len(data["events"]) == 3


def test_failed_per_week_over_three_months_is_one_count_of_ngs_per_week(estate, counted_by_ng, run):
    # backup-tape-hw-0050, turn 1512c72f: the call the alert history refused before
    outcome = run("alert_events", {"period": {"kind": "rolling", "rolling": "lastMonth", "count": 3,
                                              "step": {"every": "week", "values": "max"}},
                                   "subject": {"scope": {"class": "backup"}}, "order": "newest_first"},
                  sentence="how many backup jobs failed per week over the last 3 months?")
    assert outcome.ok, outcome.refusal
    answer = outcome.answer
    steps = answer.summary["step"]["steps"]
    assert steps == len(counted_by_ng) and 13 <= steps <= 15
    assert all(one.get("class") == "backup" or one.get("hw_type") for one in counted_by_ng)
    assert answer.summary["events"] == 2 * steps and answer.summary["count"] == 2 * steps
    assert "by week: the alert events of each week" in answer.window.label
    assert answer.rows[0]["step"].endswith("(part of it)") and answer.rows[1]["value"] == 2


def test_a_step_with_counts_per_object_is_two_reads(estate, run):
    outcome = run("alert_events", {"period": {"kind": "rolling", "rolling": "lastMonth", "count": 3,
                                              "step": {"every": "week", "values": "max"}}, "group_by": "object"},
                  sentence="how many alerts per week over the last 3 months?")
    assert not outcome.ok and outcome.refusal.code == "malformed_request"
    assert "two reads" in outcome.refusal.message
