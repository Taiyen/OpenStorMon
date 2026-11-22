"""'Critical events on <cluster> last week' reads the cluster's own events and says none honestly."""

from __future__ import annotations

from pyxbotagent.core.period import window_of
from pyxbotagent.testing import SAMPLE_NOW_MS
from pyxbotagent.tools.state import ALERT_PAGE, iso_time

from .conftest import CLUSTER

ASKED = f"any critical events on {CLUSTER} in the last 7 days?"
LAST_WEEK = {"kind": "rolling", "rolling": "lastWeek"}


def no_alert_rule_fired(events_ng, item_id: str) -> None:
    window = window_of(LAST_WEEK, timezone="Europe/Prague", now_ms=SAMPLE_NOW_MS)
    events_ng.add("GET", "alerting/events", params={"from": iso_time(window.from_), "to": iso_time(window.to),
                                                    "level": "critical", "item_ref": item_id, "page": 1,
                                                    "limit": ALERT_PAGE},
                  response={"count": 0, "events": []})


def test_the_night_calls_point_past_the_alert_rules_and_the_cluster_events_are_read(lab, events_ng, run, hold,
                                                                                     compose):
    lab.nutanix("2026-09-18T10:16:35", "kCritical",
                "Host NTNX-Block-1B disk NXB3F6F7C7-D3 reported predictive failure.")
    lab.nutanix("2026-09-18T10:15:05", "kWarning", "Storage container SQL-Container-RF3 latency above SLA (4.2ms).")
    lab.nutanix("2026-09-17T12:00:00", "kCritical", 'Host NTNX-Block-1B CVM service "stargate" restarted unexpectedly.')
    lab.nutanix("2026-09-10T08:00:00", "kCritical", "Disk bad sectors.")
    cluster = hold("ntnx-1")
    no_alert_rule_fired(events_ng, "ntnx-1")

    # the alert read a model makes first, then the read its empty result points to
    alerts = run("alert_events", {"subject": {"object_ref": cluster}, "period": LAST_WEEK, "level": "critical"},
                 sentence=ASKED)
    assert alerts.answer.empty is not None
    assert any("platform_events" in note for note in alerts.answer.notes)
    events = run("platform_events", {"subject": {"object_ref": cluster}, "period": LAST_WEEK,
                                     "severity": ["critical"]}, sentence=ASKED)

    answer = events.answer
    assert answer is not None, events.refusal
    assert answer.summary["count"] == 2 and answer.summary["severity_read_as"] == ["kCritical"]
    assert [row["message"] for row in answer.rows] == [
        "Host NTNX-Block-1B disk NXB3F6F7C7-D3 reported predictive failure.",
        'Host NTNX-Block-1B CVM service "stargate" restarted unexpectedly.']
    assert all(row["severity"] == "kCritical" for row in answer.rows)
    [source] = answer.summary["sources"]
    assert source["source"] == "Nutanix Cluster events" and source["kept"] == 4 and source["matched"] == 2
    assert "not NG's alert rules" in answer.summary["source"]

    alert_claim, count_claim = compose(
        {"kind": "absence", "result_refs": [alerts.answer.refs_out.result_ref], "subject": {"object_refs": [cluster]}},
        {"kind": "count", "result_refs": [answer.refs_out.result_ref]})
    # NG's own rules keep their scoped sentence; the cluster's own events are counted beside it
    assert alert_claim["text"].startswith(f"No alert from XorMon rules of level critical was recorded for {CLUSTER}")
    assert count_claim["verification"]["passed"] and count_claim["count"] == 2
    assert count_claim["text"].startswith("2 vendor events of severity critical")


def test_none_in_the_window_says_what_ng_keeps_and_the_newest_matching_one(lab, run, hold, compose):
    lab.nutanix("2026-09-10T08:00:00", "kCritical", "Disk bad sectors.")
    lab.nutanix("2026-09-12T08:00:00", "kWarning", "Latency above SLA.")
    lab.nutanix("2026-09-02T00:01:38", "kWarning", "Cluster upgrade prechecks completed with 2 warnings.")
    cluster = hold("ntnx-1")

    events = run("platform_events", {"subject": {"object_ref": cluster}, "period": LAST_WEEK,
                                     "severity": ["critical"]}, sentence=ASKED)

    answer = events.answer
    assert answer.rows == [] and answer.summary["count"] == 0 and answer.empty is not None
    [claim] = compose({"kind": "absence", "result_refs": [answer.refs_out.result_ref],
                       "subject": {"object_refs": [cluster]}})
    assert claim["verification"]["passed"], claim
    text = claim["text"]
    assert text.startswith(f"XorMon keeps no event of severity critical for {CLUSTER} in the last 7 days")
    assert "XorMon keeps 3 Nutanix Cluster events from Sep 2 02:01 to Sep 12 10:00" in text
    assert "the newest matching one is from Sep 10 10:00" in text
    assert "healthy" in claim["does_not_mean"]


def test_a_warning_never_answers_for_a_critical_event(lab, run, hold):
    lab.nutanix("2026-09-18T10:15:05", "kWarning", "Latency above SLA.")
    cluster = hold("ntnx-1")
    lab.nutanix("2026-09-01T10:00:00", "kCritical", "Old disk failure.")

    answer = run("platform_events", {"subject": {"object_ref": cluster}, "period": LAST_WEEK,
                                     "severity": ["critical"]}).answer
    assert answer.rows == [] and answer.summary["count"] == 0
    assert answer.summary["sources"][0]["kept"] == 2


def test_a_severity_the_cluster_never_reported_is_refused_with_the_values_ng_holds(lab, run, hold):
    lab.nutanix("2026-09-18T10:15:05", "kWarning", "Latency above SLA.")
    lab.nutanix("2026-09-18T10:16:35", "kCritical", "Disk failure.")
    cluster = hold("ntnx-1")

    outcome = run("platform_events", {"subject": {"object_ref": cluster}, "period": LAST_WEEK, "severity": ["fatal"]})

    assert outcome.answer is None and outcome.refusal.code == "malformed_request"
    assert "kWarning" in outcome.refusal.detail["values"] and "kCritical" in outcome.refusal.detail["values"]


def test_without_a_period_every_event_ng_keeps_is_read_newest_first(lab, run, hold):
    lab.nutanix("2026-09-02T00:01:38", "kWarning", "First.")
    lab.nutanix("2026-09-18T10:16:35", "kCritical", "Last.")
    cluster = hold("ntnx-1")

    answer = run("platform_events", {"subject": {"object_ref": cluster}}).answer

    assert [row["message"] for row in answer.rows] == ["Last.", "First."]
    assert answer.summary["window"] == "every event NG keeps" and answer.summary["count"] == 2


def test_a_severity_held_only_by_a_later_call_of_the_same_table_is_still_resolved(lab, run, hold, monkeypatch):
    from pyxbotagent.tools import events

    from .conftest import at

    monkeypatch.setattr(events, "MAX_ASKED", 1)
    lab.objects["ntnx-2"] = ("NTNX-OTHER-2", "nutanix", "cluster", None)
    lab.nutanix("2026-09-18T10:15:05", "kWarning", "Latency above SLA.")
    lab.table.append(("nutanix_event", "ntnx-2", at("2026-09-18T10:16:35"), ["kCritical", "Disk failure."]))

    answer = run("platform_events", {"subject": {"object_refs": [hold("ntnx-1"), hold("ntnx-2")]},
                                     "period": LAST_WEEK, "severity": ["critical"]}).answer

    assert answer.summary["count"] == 1 and answer.summary["severity_read_as"] == ["kCritical"]


def test_a_column_ng_lists_only_in_part_is_never_said_to_lack_the_severity(lab, run, hold):
    for minute in range(51):
        lab.nutanix(f"2026-09-18T10:{minute:02d}:00", "kWarning", f"Message {minute}.")
    cluster = hold("ntnx-1")

    outcome = run("platform_events", {"subject": {"object_ref": cluster}, "period": LAST_WEEK, "severity": ["fatal"]})

    assert outcome.refusal.code == "malformed_request"
    assert outcome.refusal.message == (f"No event NG keeps for {CLUSTER} carries the severity fatal in Severity; of "
                                       "Message NG lists only the most frequent values, none of them fatal; read in "
                                       "NG's Nutanix Cluster event table and its stored properties (no records with a "
                                       "time); events NG keeps as objects of their own kind were not read; they are "
                                       "read by naming that kind.")
