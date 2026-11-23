"""'Any commvault alerts' reads the vendor's own alert objects, beside NG's alert rules."""

from __future__ import annotations

from pyxbotagent.tools.state import ALERT_PAGE

ASKED = "how many unread commvault alerts are there?"
COMMVAULT = {"scope": {"platform": "commvault"}}


def alerts(lab) -> None:
    lab.commvault_alert("al-1", "2026-09-20T08:00:00", "Critical", "Disk library offline")
    lab.commvault_alert("al-2", "2026-09-19T08:00:00", "Critical", "Backup job failed for sql-prod-01")
    lab.commvault_alert("al-3", "2026-09-18T08:00:00", "Warning", "Storage threshold reached")
    lab.commvault_alert("al-4", "2026-09-17T08:00:00", "Warning", "Media agent slow")
    lab.commvault_alert("al-5", "2026-09-16T08:00:00", "Warning", "License expires soon")
    lab.commvault_alert("al-6", "2026-09-15T08:00:00", "Info", "VMware backup completed successfully")


def test_the_empty_alert_rules_read_points_to_the_vendor_alerts_and_they_are_counted(lab, events_ng, run, compose):
    alerts(lab)
    events_ng.add("GET", "alerting/active", params={"hw_type": "commvault", "page": 1, "limit": ALERT_PAGE},
                  response={"as_of": "2026-09-24T08:00:00.000Z", "count": 0, "events": []})

    rules = run("alerts_active", {"subject": COMMVAULT}, sentence=ASKED)
    assert rules.answer.empty is not None
    assert any("platform_events" in note for note in rules.answer.notes)
    asked_kind = run("platform_events", {"subject": COMMVAULT}, sentence=ASKED)
    assert asked_kind.refusal.code == "unsupported" and "Alert (alert)" in asked_kind.refusal.detail["next_step"]
    read = run("platform_events", {"subject": COMMVAULT, "record_kind": "alert"}, sentence=ASKED)

    answer = read.answer
    assert answer.summary["count"] == 6
    assert [row["severity"] for row in answer.rows] == ["Critical", "Critical", "Warning", "Warning", "Warning", "Info"]
    assert all(row["read_status"] == "Unread" for row in answer.rows)
    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]})
    assert claim["verification"]["passed"] and claim["count"] == 6


def test_only_the_critical_alerts_are_counted_when_only_they_are_asked(lab, run):
    alerts(lab)
    answer = run("platform_events", {"subject": COMMVAULT, "record_kind": "alert", "severity": ["critical"],
                                     "count_only": True}).answer
    assert answer.summary["count"] == 2 and answer.rows == []


def test_a_text_keeps_only_the_alerts_that_say_it(lab, run):
    alerts(lab)
    answer = run("platform_events", {"subject": COMMVAULT, "record_kind": "alert", "text": "BACKUP"}).answer
    assert [row["info"] for row in answer.rows] == ["Backup job failed for sql-prod-01",
                                                    "VMware backup completed successfully"]


def test_a_kind_the_platform_does_not_record_is_refused_with_the_kinds_it_has(lab, run):
    alerts(lab)
    outcome = run("platform_events", {"subject": COMMVAULT, "record_kind": "ticket"})
    assert outcome.answer is None and outcome.refusal.code == "unknown_scope_value"


def test_a_limit_keeps_the_newest_and_the_count_stays_the_whole(lab, run, compose):
    alerts(lab)
    answer = run("platform_events", {"subject": COMMVAULT, "record_kind": "alert", "limit": 2}).answer
    assert [row["info"] for row in answer.rows] == ["Disk library offline", "Backup job failed for sql-prod-01"]
    assert answer.summary["count"] == 6 and answer.summary["listed"] == "the 2 newest of 6"
