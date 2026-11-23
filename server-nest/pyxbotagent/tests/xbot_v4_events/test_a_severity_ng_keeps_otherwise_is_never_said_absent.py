"""A severity no event object carries in words is refused with what NG keeps, never said to be absent."""

from __future__ import annotations

COMMVAULT = {"scope": {"platform": "commvault"}}
LAST_WEEK = {"kind": "rolling", "rolling": "lastWeek"}


def numbered(lab) -> None:
    lab.commvault_event("ev-1", "2026-09-18T08:26:40", 3, "Job failed", "oracle-prod-01.corp.local")
    lab.commvault_event("ev-2", "2026-09-17T08:00:00", 5, "Job failed", "esx01.corp.local")
    lab.commvault_event("ev-3", "2026-09-16T08:00:00", 4, "Job failed", "fsprod01.corp.local")


def test_a_severity_word_over_numbered_severities_is_not_compared_and_never_absent(lab, run):
    numbered(lab)

    outcome = run("platform_events", {"subject": COMMVAULT, "record_kind": "event", "severity": ["critical"]})

    assert outcome.answer is None and outcome.refusal.code == "malformed_request"
    message = outcome.refusal.message
    assert message.startswith("No Commvault Event object NG keeps for")
    assert "carries the severity critical as a word" in message and "Severity" in message
    assert "Severity: 3, 5, 4" in outcome.refusal.detail["values"]
    assert "never a word for it" in outcome.refusal.detail["next_step"]


def test_the_same_in_a_window_is_refused_too(lab, run):
    numbered(lab)

    outcome = run("platform_events", {"subject": COMMVAULT, "record_kind": "event", "severity": ["warning"],
                                      "period": LAST_WEEK})

    assert outcome.answer is None and outcome.refusal.code == "malformed_request"


def test_a_severity_word_ng_never_keeps_is_refused_with_the_words_it_keeps(lab, run):
    lab.commvault_alert("al-1", "2026-09-20T08:00:00", "Critical", "Disk library offline")
    lab.commvault_alert("al-2", "2026-09-18T08:00:00", "Warning", "Storage threshold reached")

    outcome = run("platform_events", {"subject": COMMVAULT, "record_kind": "alert", "severity": ["fatal"],
                                      "period": LAST_WEEK})

    assert outcome.answer is None and outcome.refusal.code == "malformed_request"
    assert "Severity: Critical, Warning" in outcome.refusal.detail["values"]
    assert "as numbers" not in outcome.refusal.message


def test_a_severity_held_only_before_the_window_is_an_honest_none_with_the_newest_one(lab, run, compose):
    lab.commvault_alert("al-1", "2026-09-10T08:00:00", "Critical", "Disk library offline")
    lab.commvault_alert("al-2", "2026-09-20T08:00:00", "Warning", "Storage threshold reached")

    answer = run("platform_events", {"subject": COMMVAULT, "record_kind": "alert", "severity": ["critical"],
                                     "period": LAST_WEEK}).answer

    assert answer.summary["count"] == 0
    [claim] = compose({"kind": "absence", "result_refs": [answer.refs_out.result_ref]})
    assert claim["verification"]["passed"] and "the newest matching one is from Sep 10 10:00" in claim["text"]


def test_no_event_object_at_all_is_said_as_none_kept(lab, run, compose):
    answer = run("platform_events", {"subject": COMMVAULT, "record_kind": "event", "severity": ["critical"],
                                     "period": LAST_WEEK}).answer

    assert answer.summary["count"] == 0
    [claim] = compose({"kind": "absence", "result_refs": [answer.refs_out.result_ref]})
    assert "its Commvault Event objects hold none at all" in claim["text"]


def test_without_a_severity_the_numbered_events_are_listed_with_the_number_ng_keeps(lab, run):
    numbered(lab)

    answer = run("platform_events", {"subject": COMMVAULT, "record_kind": "event"}).answer

    assert answer.summary["count"] == 3 and [row["severity"] for row in answer.rows] == [3, 5, 4]


def test_a_value_the_refusal_offers_reads_back_and_no_time_is_offered_as_one(lab, run):
    for item_id, severity in (("ev-1", "3"), ("ev-2", "5")):
        lab.record(item_id, "commvault", "event", "cv-1", event_id=item_id, severity=severity,
                   description="Job failed", time_source="1789720000", timestamp="1789720000")

    refused = run("platform_events", {"subject": COMMVAULT, "record_kind": "event", "severity": ["critical"]}).refusal
    answer = run("platform_events", {"subject": COMMVAULT, "record_kind": "event", "severity": ["3"]}).answer

    assert "Severity: 3, 5" in refused.detail["values"] and "Timestamp" not in refused.detail["values"]
    assert answer.summary["count"] == 1 and answer.summary["severity_read_as"] == ["3"]


def test_an_id_or_a_description_is_offered_as_what_the_objects_carry_never_as_a_severity(lab, run):
    lab.commvault_alert("al-1", "2026-09-20T08:00:00", "Critical", "Disk library offline")

    step = run("platform_events", {"subject": COMMVAULT, "record_kind": "alert",
                                   "severity": ["fatal"]}).refusal.detail["next_step"]

    assert step.startswith("The objects carry these values: ") and "Alert Message: Disk library offline" in step
    assert "Send as severity only a value of the property that holds their severity" in step
    assert "Send severity as one of the values" not in step
