"""A vendor events read says where it read, reads a named object's stored records, never speaks for what it left."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.testing.shown import shown
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import default_registry, run_turn
from pyxbotagent.core import schemas
from pyxbotagent.core.config import Config
from pyxbotagent.core.period import window_of
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, ask_request, credentials, turn_world
from pyxbotagent.tools.state import ALERT_PAGE, iso_time

from . import conftest as lab_world
from .conftest import CLUSTER, COMMCELL, at

LAST_WEEK = {"kind": "rolling", "rolling": "lastWeek"}
ASKED = f"any critical events on {CLUSTER} in the last 7 days?"
OBJECTS_NOT_READ = "events NG keeps as objects of their own kind were not read; they are read by naming that kind"
STORED_NOT_READ = ("records kept inside the objects' own stored properties were not read; they are read by naming "
                   "the object")
TABLE_AND_EMPTY_STORE = "read in NG's Nutanix Cluster event table and its stored properties (no records with a time)"
TABLE_AND_ALERTS = "read in NG's Nutanix Cluster event table and the records with a time in its stored property alerts"
BOTH_CLUSTER_TABLES = "the Nutanix Cluster and Red Hat OpenShift Cluster objects"
WEEK_SAID = "in the last 7 days, ending now (Sep 17 10:00 - Sep 24 10:00, Europe/Prague)"


def usecs(text: str) -> int:
    return at(text) * 1000


def cluster_alerts(*, critical_at: str = "2026-09-23T23:17:39") -> list[dict[str, Any]]:
    """The cluster's own alert list as NG stores it on .40: the vendor's layout, times in microseconds."""
    def alert(alert_id: str, severity: str, title: str, when: str) -> dict[str, Any]:
        return {"id": alert_id, "created_time_stamp_in_usecs": usecs(when),
                "last_occurrence_time_stamp_in_usecs": usecs(when), "severity": severity,
                "cluster": "b3f6f7c7-8b3a-4f60-a410-2e8a9d712041", "resolved_time_stamp_in_usecs": 0,
                "message": f"{title} on the cluster.", "alert_title": title}
    return [alert("A1003", "kWarning", "VM CPU Usage High", "2026-09-24T00:17:39"),
            alert("A1002", "kCritical", "Disk Bad Sectors", critical_at),
            alert("A1001", "kWarning", "Cluster space utilization above 75%", "2026-09-23T20:47:39")]


@pytest.fixture
def vmware_records_clusters(monkeypatch):
    """VMware records a Cluster kind without an event table, as 8 of the 11 platforms recording cluster do on .40."""
    monkeypatch.setitem(lab_world.KINDS, "vmware", [*lab_world.KINDS["vmware"],
                                                    {"subsystem": "cluster", "label": "Cluster"}])
    monkeypatch.setitem(lab_world.OBJECTS, "vmc-1", ("SIM - vmware cluster", "vmware", "cluster", "vc-1"))


def no_alert_rule_fired(events_ng, item_id: str) -> None:
    window = window_of(LAST_WEEK, timezone="Europe/Prague", now_ms=SAMPLE_NOW_MS)
    events_ng.add("GET", "alerting/events", params={"from": iso_time(window.from_), "to": iso_time(window.to),
                                                    "level": "critical", "item_ref": item_id, "page": 1,
                                                    "limit": ALERT_PAGE},
                  response={"count": 0, "events": []})


def test_probe_k_virt_other_2560_a_table_read_never_speaks_for_what_it_did_not_read(lab, run, hold, compose):
    lab.nutanix("2026-09-10T08:00:00", "kCritical", "Disk bad sectors.")
    lab.nutanix("2026-09-12T08:00:00", "kWarning", "Latency above SLA.")
    cluster = hold("ntnx-1")

    answer = run("platform_events", {"subject": {"object_ref": cluster}, "period": LAST_WEEK,
                                     "severity": ["critical"]}, sentence=ASKED).answer

    assert answer.summary["count"] == 0 and answer.summary["not_read"] == [OBJECTS_NOT_READ]
    absence, count = compose({"kind": "absence", "result_refs": [answer.refs_out.result_ref],
                              "subject": {"object_refs": [cluster]}},
                             {"kind": "count", "result_refs": [answer.refs_out.result_ref]})
    assert absence["verification"]["passed"] and count["verification"]["passed"] and count["count"] == 0
    assert absence["text"].startswith(f"XorMon keeps no event of severity critical for {CLUSTER} in the last 7 days")
    for claim in (absence, count):
        assert shown(TABLE_AND_EMPTY_STORE) in claim['text'], claim['text']
        assert claim['text'].endswith(shown(f'; {OBJECTS_NOT_READ}.')), claim['text']


def test_virt_other_2560_replayed_finds_the_open_critical_alert_the_cluster_keeps_in_its_own_properties(
        lab, events_ng, clock, store, labelled, hold):
    # .40: the event table ends days before the window; the cluster's own 'alerts' property holds the open alert
    lab.nutanix("2026-09-10T08:00:00", "kCritical", "Disk bad sectors.")
    lab.nutanix("2026-09-12T08:00:00", "kWarning", "Latency above SLA.")
    lab.stored("ntnx-1", alerts=cluster_alerts(), cluster_uuid="b3f6f7c7-8b3a-4f60-a410-2e8a9d712041",
               hs={"vms": {"b3f6f7c7-4000": {"status": "Good"}}})
    cluster = hold("ntnx-1")
    no_alert_rule_fired(events_ng, "ntnx-1")
    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=StaticCatalog(),
                      ng_factory=lambda ctx, creds: events_ng)

    def then_vendor_events(request: dict[str, Any]) -> dict[str, Any]:
        told = _told(request)
        assert told["summary"]["events"] == 0 and any("platform_events" in note for note in told["notes"]), told
        return tool_calls(("platform_events", {"subject": {"object_ref": cluster}, "period": LAST_WEEK,
                                               "severity": ["critical"]}))

    def drafted(request: dict[str, Any]) -> dict[str, Any]:
        told = _told(request)
        assert "error" not in told, told
        return tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": [
            told["refs_out"]["result_ref"]]}], "language": "en"}))

    model = ScriptedAdapter([tool_calls(("alert_events", {"subject": {"object_ref": cluster}, "period": LAST_WEEK,
                                                          "level": "critical"})),
                             then_vendor_events, drafted, tool_calls()])
    message = run_turn(ask_request(ASKED, credentials=credentials(model=turn_world.model_config()),
                                   turn_token="turn-2560"), runtime, adapter_factory=lambda choice: model,
                       registry=default_registry(), environ={})

    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["verification"]["passed"] and claim["count"] == 1, message
    assert claim["text"].startswith("1 vendor event of severity critical in the last 7 days")
    assert shown(TABLE_AND_ALERTS) in claim['text'] and claim['text'].endswith(shown(f'; {OBJECTS_NOT_READ}.'))
    [table] = [block for block in message["blocks"] if block["type"] == "table"]
    assert "Disk Bad Sectors" in json.dumps(table)


def test_the_stored_alert_comes_with_its_vendor_fields_and_its_time(lab, run, hold):
    lab.stored("ntnx-1", alerts=cluster_alerts())
    cluster = hold("ntnx-1")

    answer = run("platform_events", {"subject": {"object_ref": cluster}, "period": LAST_WEEK,
                                     "severity": ["critical"]}).answer

    assert answer.summary["count"] == 1 and answer.summary["severity_read_as"] == ["kCritical"]
    [row] = answer.rows
    assert row["alert_title"] == "Disk Bad Sectors" and row["severity"] == "kCritical"
    assert row["time"] == at("2026-09-23T23:17:39")
    assert row["source"] == f"records in {CLUSTER}'s stored property alerts"
    [source] = [one for one in answer.summary["sources"] if one["source"] == row["source"]]
    assert source["kept"] == 3 and source["matched"] == 1 and source["time_from"] == "created time stamp in usecs"


def test_a_severity_only_the_stored_records_hold_is_read_from_them_never_refused(lab, run, hold, compose):
    lab.nutanix("2026-09-18T08:00:00", "kWarning", "Latency above SLA.")
    lab.stored("ntnx-1", alerts=cluster_alerts())
    cluster = hold("ntnx-1")

    answer = run("platform_events", {"subject": {"object_ref": cluster}, "period": LAST_WEEK,
                                     "severity": ["critical"]}).answer

    assert answer is not None and answer.summary["count"] == 1
    table = next(one for one in answer.summary["sources"] if one["source"] == "Nutanix Cluster events")
    assert table["matched"] == 0 and table["severity_not_held"] is True
    assert [row["alert_title"] for row in answer.rows] == ["Disk Bad Sectors"]


def test_none_in_the_window_names_the_stored_records_it_read_and_their_newest_match(lab, run, hold, compose):
    lab.nutanix("2026-09-10T08:00:00", "kCritical", "Disk bad sectors.")
    lab.stored("ntnx-1", alerts=cluster_alerts(critical_at="2026-09-15T08:00:00"))
    cluster = hold("ntnx-1")

    answer = run("platform_events", {"subject": {"object_ref": cluster}, "period": LAST_WEEK,
                                     "severity": ["critical"]}).answer

    [claim] = compose({"kind": "absence", "result_refs": [answer.refs_out.result_ref]})
    assert claim["verification"]["passed"], claim
    text = claim["text"]
    assert text.startswith(shown(f'XorMon keeps no event of severity critical for {CLUSTER} {WEEK_SAID}, {TABLE_AND_ALERTS};'))
    assert shown(f"XorMon keeps 3 records in {CLUSTER}'s stored property alerts from Sep 15 10:00 to Sep 24 02:17, timed by created time stamp in usecs; the newest matching one is from Sep 15 10:00;") in text
    assert text.endswith(shown(f'; {OBJECTS_NOT_READ}.'))


def test_an_object_without_an_event_table_is_read_from_its_stored_records(lab, run, hold, compose):
    lab.stored("vm-1", events=[{"time": "2026-09-22T09:45:15.226Z", "severity": "CRITICAL",
                                "description": "Datastore heartbeat lost."},
                               {"time": "2026-09-01T09:45:15.226Z", "severity": "INFO", "description": "Started."}])
    vm = hold("vm-1")

    answer = run("platform_events", {"subject": {"object_ref": vm}, "period": LAST_WEEK,
                                     "severity": ["critical"]}).answer

    assert answer.summary["count"] == 1 and [row["description"] for row in answer.rows] == ["Datastore heartbeat lost."]
    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]})
    assert claim["verification"]["passed"] and claim["count"] == 1
    assert "read in the records with a time in its stored property events" in claim["text"]
    assert "NG's" not in claim["text"].split("; ")[0]


def test_an_object_with_no_table_and_no_timed_record_is_refused_as_read_nothing_for(lab, run, hold):
    lab.stored("vm-1", disks=[{"name": "disk-1", "status": "critical"}])
    vm = hold("vm-1")

    outcome = run("platform_events", {"subject": {"object_ref": vm}, "period": LAST_WEEK})

    assert outcome.answer is None and outcome.refusal.code == "unsupported"
    assert outcome.refusal.message == ("NG declares no event table for vm01 and none of its stored properties holds "
                                       "records with a time, so no event of its own was read.")


def test_a_list_without_a_time_is_never_read_as_events_and_is_named_as_not_read(lab, run, hold, compose):
    lab.nutanix("2026-09-10T08:00:00", "kCritical", "Disk bad sectors.")
    # an id, a count or a size is no instant, so no list carries a time
    lab.stored("ntnx-1", disks=[{"name": "disk-1", "status": "kCritical"}],
               counters=[{"id": 1, "errors": 5, "severity": "kCritical"}, {"id": 2, "errors": 0, "severity": "ok"}],
               relations=[{"name": "orders", "size": 998_545_100_000, "state": "kCritical"},
                          {"name": "audit", "size": 1_492_503_500_000, "state": "ok"}])
    cluster = hold("ntnx-1")

    answer = run("platform_events", {"subject": {"object_ref": cluster}, "period": LAST_WEEK,
                                     "severity": ["critical"]}).answer

    assert answer.summary["count"] == 0
    [claim] = compose({"kind": "absence", "result_refs": [answer.refs_out.result_ref]})
    assert shown(TABLE_AND_EMPTY_STORE) in claim['text']
    assert "lists without a time in its stored properties were not read: disks, counters and relations" in claim["text"]


def test_without_a_period_a_stored_record_with_no_time_is_counted_and_listed_last(lab, run, hold):
    lab.stored("vm-1", alerts={"alerts": [
        {"state": "NEW", "severity": "major", "description": "FC port link is down", "acknowledged": ""},
        {"state": "NEW", "severity": "minor", "description": "Volume above 85%",
         "acknowledged": "2026-09-20T16:20:12Z"}]})
    vm = hold("vm-1")

    answer = run("platform_events", {"subject": {"object_ref": vm}}).answer

    assert answer.summary["count"] == 2
    assert [row["description"] for row in answer.rows] == ["Volume above 85%", "FC port link is down"]
    assert answer.rows[1]["time"] is None
    [source] = answer.summary["sources"]
    assert source["source"] == "records in vm01's stored property alerts/alerts" and source["kept_with_time"] == 1


def test_in_a_period_a_stored_record_with_no_time_is_left_out_and_said(lab, run, hold):
    lab.stored("vm-1", alerts=[{"severity": "major", "description": "FC port link is down", "acknowledged": ""},
                               {"severity": "minor", "description": "Volume above 85%",
                                "acknowledged": "2026-09-20 16:20:12"}])
    vm = hold("vm-1")

    answer = run("platform_events", {"subject": {"object_ref": vm}, "period": LAST_WEEK}).answer

    assert answer.summary["count"] == 1
    assert any("1 record in vm01's stored property alerts carries no time under acknowledged" in note
               for note in answer.notes)
    assert any("without a zone were read as UTC" in note for note in answer.notes)


def test_a_text_is_looked_for_in_the_stored_records_too(lab, run, hold):
    lab.stored("ntnx-1", alerts=cluster_alerts())
    cluster = hold("ntnx-1")

    answer = run("platform_events", {"subject": {"object_ref": cluster}, "text": "cpu usage"}).answer

    assert [row["alert_title"] for row in answer.rows] == ["VM CPU Usage High"]


def test_a_read_of_no_named_object_never_reads_stored_properties_and_says_so(lab, events_ng, run, compose):
    lab.nutanix("2026-09-02T08:00:00", "kCritical", "Disk bad sectors.")
    lab.stored("ntnx-1", alerts=cluster_alerts())

    answer = run("platform_events", {"subject": {"scope": {"platform": "nutanix", "kind": "cluster"}},
                                     "period": LAST_WEEK}).answer

    assert not any(path == "exporter/configuration" for _method, path, _body in events_ng.requests)
    [claim] = compose({"kind": "absence", "result_refs": [answer.refs_out.result_ref]})
    assert claim["text"].startswith(f"XorMon keeps no event for the Nutanix Cluster objects {WEEK_SAID}, read in XorMon's "
                                    "Nutanix Cluster event table;")
    assert claim['text'].endswith(shown(f'; {OBJECTS_NOT_READ}; {STORED_NOT_READ}.'))
    assert "was not read" not in claim["text"]


def test_probe_a_a_kind_scope_names_only_the_platforms_whose_tables_it_read(vmware_records_clusters, lab, run,
                                                                            compose):
    lab.nutanix("2026-09-02T08:00:00", "kCritical", "Disk bad sectors.")
    lab.openshift("2026-09-02T09:00:00", "BackOff", "Back-off restarting failed container.")

    answer = run("platform_events", {"subject": {"scope": {"kind": "cluster"}}, "period": LAST_WEEK,
                                     "severity": ["critical"]}).answer

    assert answer.summary["read_for"] == BOTH_CLUSTER_TABLES
    coverage = {one.platform: one for one in answer.coverage.platforms}
    assert coverage["vmware"].status == "skipped" and coverage["nutanix"].status == "covered"
    assert coverage["openshift"].status == "covered"
    assert coverage["vmware"].reason == "NG declares no event table for its Cluster objects"
    [claim] = compose({"kind": "absence", "result_refs": [answer.refs_out.result_ref]})
    lead = claim["text"].split(";")[0]
    assert lead.startswith(f"XorMon keeps no event of severity critical for {BOTH_CLUSTER_TABLES} in the last 7 days")
    assert "VMware" not in lead
    assert "VMware was not read: XorMon declares no event table for its Cluster objects" in claim["text"]


def test_probe_b_a_kind_scope_count_says_whom_it_counted_and_what_it_did_not_read(vmware_records_clusters, lab, run,
                                                                                compose):
    lab.nutanix("2026-09-18T08:00:00", "kCritical", "Disk bad sectors.")
    lab.openshift("2026-09-18T09:00:00", "BackOff", "Back-off restarting failed container.")

    answer = run("platform_events", {"subject": {"scope": {"kind": "cluster"}}, "period": LAST_WEEK,
                                     "severity": ["critical"]}).answer

    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]})
    assert claim["verification"]["passed"] and claim["count"] == 1
    assert claim["text"].startswith(f"1 vendor event of severity critical for {BOTH_CLUSTER_TABLES}")
    assert "VMware was not read: XorMon declares no event table for its Cluster objects" in claim["text"]
    assert claim['text'].endswith(shown(f'; {OBJECTS_NOT_READ}; {STORED_NOT_READ}.'))


def test_probe_c_a_kind_scope_of_two_platforms_one_without_a_table(vmware_records_clusters, lab, run, compose):
    lab.nutanix("2026-09-02T08:00:00", "kCritical", "Disk bad sectors.")

    answer = run("platform_events", {"subject": {"scope": {"kind": "cluster", "platforms": ["nutanix", "vmware"]}},
                                     "period": LAST_WEEK}).answer

    assert {one.platform: one.status for one in answer.coverage.platforms} == {"nutanix": "covered",
                                                                               "vmware": "skipped"}
    [claim] = compose({"kind": "absence", "result_refs": [answer.refs_out.result_ref]})
    lead = claim["text"].split(";")[0]
    assert lead.startswith("XorMon keeps no event for the Nutanix Cluster objects in the last 7 days")
    assert "VMware" not in lead and "VMware was not read" in claim["text"]


def test_probe_d_a_kind_scope_severity_refusal_names_only_what_it_read(vmware_records_clusters, lab, run):
    lab.nutanix("2026-09-18T08:00:00", "kWarning", "Latency above SLA.")
    lab.openshift("2026-09-18T09:00:00", "BackOff", "Back-off restarting failed container.")

    outcome = run("platform_events", {"subject": {"scope": {"kind": "cluster"}}, "severity": ["error"]})

    message = outcome.refusal.message
    assert message.startswith(f"No event NG keeps for {BOTH_CLUSTER_TABLES} carries the severity error")
    assert "VMware" not in message.split(";")[0]
    assert "VMware was not read: NG declares no event table for its Cluster objects" in message
    assert OBJECTS_NOT_READ in message and STORED_NOT_READ in message


def test_a_kind_scope_where_every_platform_has_a_table_covers_them_all(lab, run, compose):
    lab.nutanix("2026-09-02T08:00:00", "kCritical", "Disk bad sectors.")
    lab.openshift("2026-09-02T09:00:00", "BackOff", "Back-off restarting failed container.")

    answer = run("platform_events", {"subject": {"scope": {"kind": "cluster"}}, "period": LAST_WEEK}).answer

    assert "read_for" not in answer.summary
    assert all(one.status == "covered" for one in answer.coverage.platforms)
    [claim] = compose({"kind": "absence", "result_refs": [answer.refs_out.result_ref]})
    assert "was not read" not in claim["text"]


def test_an_event_kind_scope_marks_a_platform_without_that_kind_as_not_read(lab, run, compose):
    lab.commvault_alert("al-1", "2026-09-20T08:00:00", "Critical", "Disk library offline")

    answer = run("platform_events", {"subject": {"scope": {"kind": "device", "platforms": ["commvault", "ibmts4500"]}},
                                     "record_kind": "alert"}).answer

    assert {one.platform: one.status for one in answer.coverage.platforms} == {"commvault": "covered",
                                                                               "ibmts4500": "skipped"}
    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]})
    assert claim["count"] == 1 and "IBM TS4500 was not read: IBM TS4500 records no kind alert" in claim["text"]
    assert "read in the Commvault Alert objects" in claim["text"]
    assert claim["text"].endswith("; XorMon's event tables and records kept inside the objects' own stored properties "
                                  "were not read; they are read without naming an event kind.")


def test_an_absence_of_event_objects_says_the_tables_and_stored_records_were_not_read(lab, run, hold, compose):
    lab.commvault_alert("al-1", "2026-09-01T08:00:00", "Critical", "Disk library offline")

    answer = run("platform_events", {"subject": {"object_ref": hold("cv-1")}, "record_kind": "alert",
                                     "period": LAST_WEEK}).answer

    [claim] = compose({"kind": "absence", "result_refs": [answer.refs_out.result_ref]})
    assert claim["verification"]["passed"], claim
    assert claim["text"].startswith(f"XorMon keeps no event for {COMMCELL} {WEEK_SAID}, read in the Commvault Alert "
                                    "objects;")
    assert "XorMon's event tables and records kept inside the objects' own stored properties were not read" in claim["text"]


def _told(request: dict[str, Any]) -> dict[str, Any]:
    message = next(one for one in reversed(request["messages"]) if one.get("role") == "tool")
    return json.loads(message["content"])
