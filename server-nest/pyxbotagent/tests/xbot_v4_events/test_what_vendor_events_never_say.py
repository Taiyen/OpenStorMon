"""What the vendor events read never says: past the caller's access, or for objects NG keeps no events for."""

from __future__ import annotations

import pytest

from pyxbotagent.core.errors import NgError
from pyxbotagent.tools.events import severity_matches
from pyxbotagent.tools.state import ALERT_PAGE

from .conftest import CLUSTER

LAST_WEEK = {"kind": "rolling", "rolling": "lastWeek"}


@pytest.mark.parametrize("asked, held, same", [
    ("critical", "kCritical", True), ("critical", "Critical", True), ("error", "ERROR", True),
    ("warning", "kWarning", True), ("Critical", "critical", True),
    ("error", "Error condition that may affect system operation", False),
    ("failed", "FailedScheduling", False), ("critical", "CRITICAL_ALERT", False), ("critical", "5", False),
    ("", "", False), ("k", "kCritical", False), ("3", "3", True), ("3", 3, False), ("critical", 5, False),
])
def test_a_severity_is_the_asked_word_only_when_ng_writes_the_same_word(asked, held, same):
    assert severity_matches(asked, held) is same


def test_an_object_the_caller_may_not_see_is_refused_and_never_said_to_have_no_events(lab, run, hold):
    lab.nutanix("2026-09-18T10:16:35", "kCritical", "Disk failure.")
    cluster = hold("ntnx-1")
    lab.hidden.add("ntnx-1")

    outcome = run("platform_events", {"subject": {"object_ref": cluster}, "period": LAST_WEEK})

    assert outcome.answer is None and outcome.refusal is not None
    assert outcome.refusal.code not in ("unsupported", "malformed_request")


def test_an_ng_without_the_events_door_says_it_cannot_answer(lab, events_ng, run, hold, monkeypatch):
    cluster = hold("ntnx-1")
    monkeypatch.setattr(events_ng, "_events", lambda body: NgError(404, "platform_events", "status", "Cannot POST"))

    outcome = run("platform_events", {"subject": {"object_ref": cluster}})

    assert outcome.refusal.code == "unsupported" and "cannot answer" in outcome.refusal.detail["next_step"]


def test_an_object_without_an_event_table_is_named_beside_the_cluster_and_never_read_as_quiet(lab, run, hold,
                                                                                              compose):
    lab.nutanix("2026-09-10T08:00:00", "kCritical", "Disk bad sectors.")
    objects = [hold("ntnx-1"), hold("vm-1")]

    answer = run("platform_events", {"subject": {"object_refs": objects}, "period": LAST_WEEK}).answer

    assert answer.summary["count"] == 0
    assert any("no event table for vm01" in note for note in answer.notes)
    [claim] = compose({"kind": "absence", "result_refs": [answer.refs_out.result_ref]})
    lead = claim["text"].split(";")[0]
    assert lead.startswith(f"XorMon keeps no event for {CLUSTER} in the last 7 days") and "vm01" not in lead
    assert "vm01 was not read: XorMon declares no event table for its kind" in claim["text"]
    assert "keeps none" not in claim["text"]


def test_a_kind_without_an_event_table_and_no_record_kind_is_refused_with_its_kinds(lab, run):
    outcome = run("platform_events", {"subject": {"scope": {"platform": "vmware", "kind": "vm"}}, "period": LAST_WEEK})
    assert outcome.refusal.code == "unsupported"
    assert "VMware: vCenter (vcenter), VM (vm)" in outcome.refusal.detail["next_step"]
    assert "say that NG keeps no events" in outcome.refusal.detail["next_step"]


def test_a_kind_is_read_by_ng_over_every_visible_object_of_it(lab, events_ng, run):
    lab.openshift("2026-09-18T10:20:31", "BackOff", "Back-off restarting failed container")
    lab.openshift("2026-09-18T10:00:00", "FailedScheduling", "0/6 nodes are available: 3 Insufficient memory.")

    answer = run("platform_events", {"subject": {"scope": {"platform": "openshift", "kind": "cluster"}},
                                     "text": "insufficient memory"}).answer

    assert [row["reason"] for row in answer.rows] == ["FailedScheduling"]
    bodies = [body for method, path, body in events_ng.requests if path == "platform_events"]
    assert bodies and all(body["subject"] == {"subsystem": "cluster", "hw_type": "openshift"} for body in bodies)
    assert all(body["text"] == "insufficient memory" for body in bodies)


def test_a_severity_is_matched_in_whichever_column_ng_writes_it(lab, run):
    lab.openshift("2026-09-18T10:20:31", "BackOff", "Back-off restarting failed container", kind="Warning")
    lab.openshift("2026-09-18T10:21:31", "Pulled", "Image pulled", kind="Normal")

    answer = run("platform_events", {"subject": {"scope": {"platform": "openshift"}}, "severity": ["warning"]}).answer

    assert [row["reason"] for row in answer.rows] == ["BackOff"]
    assert answer.summary["severity_read_as"] == ["Warning"]


def test_right_now_is_no_window_of_events(lab, run, hold):
    outcome = run("platform_events", {"subject": {"object_ref": hold("ntnx-1")}, "period": {"kind": "latest"}})
    assert outcome.refusal.code == "unsupported"


def test_an_alert_read_that_found_alerts_points_nowhere_else(lab, events_ng, run, hold):
    cluster = hold("ntnx-1")
    events_ng.add("GET", "alerting/active", params={"item_ref": "ntnx-1", "page": 1, "limit": ALERT_PAGE},
                  response={"as_of": "2026-09-24T08:00:00.000Z", "count": 1, "events": [{
                      "alerting_id": "a-1", "state": "active", "level": "critical", "metric": {"key": "cpu"},
                      "limit": 90, "triggered": "2026-09-24T07:00:00.000Z",
                      "alerting_group": {"alerting_group_id": "g-1", "label": "CPU"},
                      "items": [{"item_id": "ntnx-1", "label": CLUSTER, "hw_type": "nutanix", "subsystem": "cluster",
                                 "overlimit": 95, "triggered": "2026-09-24T07:00:00.000Z"}]}]})

    answer = run("alerts_active", {"subject": {"object_ref": cluster}}).answer

    assert answer.empty is None and answer.rows
    assert not any("platform_events" in note for note in answer.notes)


def test_a_long_event_list_is_paged_from_ng_and_its_count_stays_ngs_own(lab, events_ng, run, hold, compose,
                                                                        monkeypatch):
    from pyxbotagent.tools import events

    monkeypatch.setattr(events, "TABLE_PAGE", 2)
    monkeypatch.setattr(events, "MAX_TABLE_ROWS", 4)
    for day in range(10, 15):
        lab.nutanix(f"2026-09-{day}T08:00:00", "kWarning", f"Warning of Sep {day}.")
    cluster = hold("ntnx-1")

    answer = run("platform_events", {"subject": {"object_ref": cluster}}).answer

    pages = [body["page"] for method, path, body in events_ng.requests if path == "platform_events"]
    assert pages == [1, 2]
    assert [row["message"] for row in answer.rows] == [f"Warning of Sep {day}." for day in (14, 13, 12, 11)]
    assert answer.summary["count"] == 5 and "not all there is" in answer.page.shows
    assert "NG counted 5 events; the 4 newest are kept here" in answer.page.note
    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]})
    assert claim["verification"]["passed"] and claim["count"] == 5
