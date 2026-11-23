"""Objects whose events NG cannot place in a period are named as not read, never said to keep none."""

from __future__ import annotations

from .conftest import COMMCELL, LIBRARY, SCALAR

THIS_WEEK = {"kind": "calendar", "calendar": "this_week"}
LAST_DAY = {"kind": "rolling", "rolling": "lastDay"}


def test_a_scalar_beside_the_ts4500_is_named_as_not_read(lab, run, hold, compose):
    lab.ts4500("ev-1", "2026-09-10T08:22:00", "error", "Drive communication lost")
    lab.record("ras-1", "quantumscalar", "event", "lib-2", ticketId=7, severity=2, severityText="error",
               lastUpdate="2026-09-23 10:00:00")

    answer = run("platform_events", {"subject": {"object_refs": [hold("lib-1"), hold("lib-2")]},
                                     "record_kind": "event", "period": THIS_WEEK, "severity": ["error"]}).answer

    assert answer.summary["count"] == 0 and answer.summary["read_for"] == LIBRARY
    [claim] = compose({"kind": "absence", "result_refs": [answer.refs_out.result_ref]})
    assert claim["verification"]["passed"], claim
    assert SCALAR not in claim["text"].split(";")[0]
    assert f"{SCALAR} was not read: XorMon declares no time for Quantum Scalar RAS Event objects" in claim["text"]


def test_the_scalar_alone_in_a_period_is_refused(lab, run, hold):
    lab.record("ras-1", "quantumscalar", "event", "lib-2", ticketId=7, severity=2, severityText="error")

    outcome = run("platform_events", {"subject": {"object_ref": hold("lib-2")}, "record_kind": "event",
                                      "period": THIS_WEEK})

    assert outcome.answer is None and outcome.refusal.code == "unsupported"
    assert "NG declares no time for Quantum Scalar RAS Event objects" in outcome.refusal.message
    assert "Leave period out" in outcome.refusal.detail["next_step"]


def test_the_scalar_without_a_period_reads_every_ras_event_ng_keeps(lab, run, hold):
    lab.record("ras-1", "quantumscalar", "event", "lib-2", ticketId=7, severity=2, severityText="error")

    answer = run("platform_events", {"subject": {"object_ref": hold("lib-2")}, "record_kind": "event"}).answer

    assert answer.summary["count"] == 1 and answer.rows[0]["severityText"] == "error"
    assert answer.rows[0]["time"] is None


def test_a_platform_that_records_no_such_kind_is_named_as_not_read(lab, run, hold, compose):
    lab.commvault_alert("al-1", "2026-09-10T08:00:00", "Critical", "Disk library offline")

    answer = run("platform_events", {"subject": {"object_refs": [hold("lib-1"), hold("cv-1")]},
                                     "record_kind": "alert", "period": LAST_DAY}).answer

    assert answer.summary["count"] == 0
    [claim] = compose({"kind": "absence", "result_refs": [answer.refs_out.result_ref]})
    assert claim["text"].startswith(f"XorMon keeps no event for {COMMCELL} in the last 24 hours")
    assert f"{LIBRARY} was not read: IBM TS4500 records no kind alert" in claim["text"]
