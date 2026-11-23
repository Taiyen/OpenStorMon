"""A read of NG's event tables states and counts only whom it read; what it did not read is named as not read."""

from __future__ import annotations

import json
from typing import Any

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.testing.shown import shown
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import default_registry, run_turn
from pyxbotagent.core import schemas
from pyxbotagent.core.config import Config
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.testing import StaticCatalog, ask_request, credentials, turn_world

from .conftest import CLIENT, CLUSTER, COMMCELL, LIBRARY

LAST_WEEK = {"kind": "rolling", "rolling": "lastWeek"}
TABLES_READ = "the Nutanix Cluster objects"
OBJECTS_NOT_READ = "events NG keeps as objects of their own kind were not read"


def two_critical_commvault_alerts(lab) -> None:
    lab.commvault_alert("al-1", "2026-09-20T08:00:00", "Critical", "Disk library offline")
    lab.commvault_alert("al-2", "2026-09-19T08:00:00", "Critical", "Backup job failed", client="sql-prod-01.corp.local")
    lab.commvault_alert("al-3", "2026-09-18T08:00:00", "Warning", "Storage threshold reached", client=CLIENT)


def test_a_library_beside_the_cluster_is_named_as_not_read_never_as_keeping_no_critical_event(lab, run, hold,
                                                                                              compose):
    lab.nutanix("2026-09-10T08:00:00", "kCritical", "Disk bad sectors.")
    lab.nutanix("2026-09-12T08:00:00", "kWarning", "Latency above SLA.")
    lab.ts4500("ev-1", "2026-09-19T08:22:00", "critical", "The library reported a general system error")

    answer = run("platform_events", {"subject": {"object_refs": [hold("ntnx-1"), hold("lib-1")]},
                                     "period": LAST_WEEK, "severity": ["critical"]}).answer

    assert answer.summary["count"] == 0 and answer.summary["read_for"] == CLUSTER
    [claim] = compose({"kind": "absence", "result_refs": [answer.refs_out.result_ref]})
    assert claim["verification"]["passed"], claim
    lead = claim["text"].split(";")[0]
    assert lead.startswith(f"XorMon keeps no event of severity critical for {CLUSTER} in the last 7 days")
    assert LIBRARY not in lead
    assert f"{LIBRARY} was not read: XorMon declares no event table for its kind" in claim["text"]
    assert "read by naming that kind" in claim["text"] and "keeps none" not in claim["text"]


def test_a_library_beside_the_cluster_is_not_read_as_quiet_without_a_severity_either(lab, run, hold, compose):
    lab.nutanix("2026-09-02T08:00:00", "kCritical", "Disk bad sectors.")
    lab.ts4500("ev-1", "2026-09-19T08:22:00", "error", "The library reported a general system error")

    answer = run("platform_events", {"subject": {"object_refs": [hold("ntnx-1"), hold("lib-1")]},
                                     "period": LAST_WEEK}).answer

    [claim] = compose({"kind": "absence", "result_refs": [answer.refs_out.result_ref]})
    lead = claim["text"].split(";")[0]
    assert lead.startswith(f"XorMon keeps no event for {CLUSTER} in the last 7 days") and LIBRARY not in lead
    assert f"{LIBRARY} was not read" in claim["text"] and "keeps none" not in claim["text"]
    # one event a table keeps is said as one
    assert "XorMon keeps 1 Nutanix Cluster event from Sep 2 10:00;" in claim["text"]


def test_a_count_beside_a_library_counts_only_the_cluster_and_names_the_library_as_not_read(lab, run, hold,
                                                                                            compose):
    lab.nutanix("2026-09-18T08:00:00", "kCritical", "Disk bad sectors.")
    lab.ts4500("ev-1", "2026-09-19T08:22:00", "critical", "The library reported a general system error")

    answer = run("platform_events", {"subject": {"object_refs": [hold("ntnx-1"), hold("lib-1")]},
                                     "period": LAST_WEEK, "severity": ["critical"]}).answer

    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]})
    assert claim["verification"]["passed"] and claim["count"] == 1
    assert claim["text"].startswith(f"1 vendor event of severity critical for {CLUSTER} in the last 7 days")
    assert f"{LIBRARY} was not read: XorMon declares no event table for its kind" in claim["text"]


def test_no_subject_names_the_kinds_whose_tables_were_read_never_every_object_you_see(lab, run, compose):
    lab.nutanix("2026-09-10T08:00:00", "kCritical", "Disk bad sectors.")
    two_critical_commvault_alerts(lab)

    answer = run("platform_events", {"period": LAST_WEEK, "severity": ["critical"]},
                 sentence="were there any critical events in the last 7 days?").answer

    assert answer.summary["count"] == 0 and answer.summary["read_for"] == TABLES_READ
    assert any("record_kind" in note and "never says they are none" in note for note in answer.notes)
    [claim] = compose({"kind": "absence", "result_refs": [answer.refs_out.result_ref]})
    assert claim["verification"]["passed"], claim
    assert claim["text"].startswith(f"XorMon keeps no event of severity critical for {TABLES_READ} in the last 7 days")
    assert "objects you see" not in claim["text"]
    assert shown(OBJECTS_NOT_READ) in claim['text']


def test_a_count_with_no_subject_says_whom_it_counted_and_what_it_did_not_read(lab, run, compose):
    lab.nutanix("2026-09-18T08:00:00", "kCritical", "Disk bad sectors.")
    two_critical_commvault_alerts(lab)

    answer = run("platform_events", {"period": LAST_WEEK, "severity": ["critical"]}).answer

    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]})
    assert claim["verification"]["passed"] and claim["count"] == 1
    assert claim["text"].startswith(f"1 vendor event of severity critical for {TABLES_READ} in the last 7 days")
    assert claim['text'].endswith(shown(f"; {OBJECTS_NOT_READ}; they are read by naming that kind; records kept inside the objects' own stored properties were not read; they are read by naming the object."))


def test_a_count_only_read_with_no_subject_says_the_same(lab, run, compose):
    lab.nutanix("2026-09-18T08:00:00", "kCritical", "Disk bad sectors.")
    two_critical_commvault_alerts(lab)

    answer = run("platform_events", {"period": LAST_WEEK, "severity": ["critical"], "count_only": True}).answer

    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]})
    assert claim["verification"]["passed"] and claim["count"] == 1
    assert claim["text"].startswith(f"XorMon counts 1 vendor event of severity critical for {TABLES_READ}")
    assert shown(OBJECTS_NOT_READ) in claim['text']


def test_a_severity_no_table_holds_is_refused_for_the_tables_read_never_for_every_object_you_see(lab, run):
    lab.nutanix("2026-09-18T08:00:00", "kCritical", "Disk bad sectors.")
    lab.nutanix("2026-09-18T09:00:00", "kWarning", "Latency above SLA.")
    lab.ts4500("ev-1", "2026-09-18T08:22:00", "error", "The library reported a general system error")

    outcome = run("platform_events", {"severity": ["error"]})

    assert outcome.answer is None and outcome.refusal.code == "malformed_request"
    message = outcome.refusal.message
    assert message.startswith(f"No event NG keeps for {TABLES_READ} carries the severity error")
    assert "objects you see" not in message and OBJECTS_NOT_READ in message
    assert "record_kind" in outcome.refusal.detail["next_step"]


def test_a_severity_no_table_holds_beside_a_library_names_the_library_as_not_read(lab, run, hold):
    lab.nutanix("2026-09-18T08:00:00", "kWarning", "Latency above SLA.")
    lab.ts4500("ev-1", "2026-09-18T08:22:00", "error", "The library reported a general system error")

    outcome = run("platform_events", {"subject": {"object_refs": [hold("ntnx-1"), hold("lib-1")]},
                                      "severity": ["error"]})

    message = outcome.refusal.message
    assert message.startswith(f"No event NG keeps for {CLUSTER} carries the severity error")
    assert f"{LIBRARY} was not read: NG declares no event table for its kind" in message
    assert "record_kind" in outcome.refusal.detail["next_step"]


def test_an_area_names_only_the_kinds_with_a_table_and_a_platform_without_one_as_not_read(lab, run, compose):
    lab.nutanix("2026-09-02T08:00:00", "kCritical", "Disk bad sectors.")

    answer = run("platform_events", {"subject": {"scope": {"platforms": ["nutanix", "vmware"]}},
                                     "period": LAST_WEEK}).answer

    [claim] = compose({"kind": "absence", "result_refs": [answer.refs_out.result_ref]})
    lead = claim["text"].split(";")[0]
    assert lead.startswith(f"XorMon keeps no event for {TABLES_READ} in the last 7 days") and "VMware" not in lead
    assert "VMware was not read: XorMon declares no event table for its objects" in claim["text"]
    assert shown(OBJECTS_NOT_READ) in claim['text']


def test_a_class_names_only_the_kinds_with_a_table_never_its_other_platforms(lab, run, compose):
    lab.nutanix("2026-09-02T08:00:00", "kCritical", "Disk bad sectors.")

    answer = run("platform_events", {"subject": {"scope": {"class": "virtualization"}}, "period": LAST_WEEK}).answer

    [claim] = compose({"kind": "absence", "result_refs": [answer.refs_out.result_ref]})
    assert claim["text"].startswith(f"XorMon keeps no event for {TABLES_READ} in the last 7 days")
    assert 'VMware' not in claim['text'] and shown(OBJECTS_NOT_READ) in claim['text']


def test_no_table_at_all_with_no_subject_is_refused_as_no_table_read_and_points_to_event_objects(lab, run):
    two_critical_commvault_alerts(lab)

    outcome = run("platform_events", {"period": LAST_WEEK, "severity": ["critical"]})

    assert outcome.answer is None and outcome.refusal.code == "unsupported"
    assert outcome.refusal.message == ("No object you see is of a kind NG declares an event table for, so no event "
                                       "table was read.")
    assert "record_kind" in outcome.refusal.detail["next_step"]


def test_a_cluster_asked_alone_is_said_as_read_with_nothing_left_out(lab, run, hold, compose):
    lab.nutanix("2026-09-10T08:00:00", "kCritical", "Disk bad sectors.")
    lab.nutanix("2026-09-18T08:00:00", "kCritical", "Disk failure.")

    answer = run("platform_events", {"subject": {"object_ref": hold("ntnx-1")}, "period": LAST_WEEK,
                                     "severity": ["critical"]}).answer

    assert "read_for" not in answer.summary
    assert answer.summary["not_read"] == [f"{OBJECTS_NOT_READ}; they are read by naming that kind"]
    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]})
    assert claim["text"].startswith("1 vendor event of severity critical in the last 7 days")
    assert 'was not read' not in claim['text'] and shown(f'{OBJECTS_NOT_READ};') in claim['text']
    assert " for " not in claim["text"].split(" in the last")[0]


def test_a_scope_of_a_kind_with_a_table_is_said_as_read_with_nothing_left_out(lab, run, compose):
    lab.nutanix("2026-09-02T08:00:00", "kCritical", "Disk bad sectors.")

    answer = run("platform_events", {"subject": {"scope": {"platform": "nutanix", "kind": "cluster"}},
                                     "period": LAST_WEEK}).answer

    [claim] = compose({"kind": "absence", "result_refs": [answer.refs_out.result_ref]})
    assert claim["text"].startswith(f"XorMon keeps no event for {TABLES_READ} in the last 7 days")
    assert 'was not read' not in claim['text'] and shown(OBJECTS_NOT_READ) in claim['text']


def test_a_count_of_the_commcells_alerts_beside_a_client_names_the_client_as_not_read(lab, run, hold, compose):
    two_critical_commvault_alerts(lab)

    answer = run("platform_events", {"subject": {"object_refs": [hold("cv-1"), hold("cl-1")]},
                                     "record_kind": "alert"}).answer

    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]})
    assert claim["verification"]["passed"] and claim["count"] == 3
    assert claim["text"].startswith(f"3 vendor events for {COMMCELL}")
    assert f"{CLIENT} was not read: XorMon relates no Commvault Alert object to it" in claim["text"]
    # the chat counted these objects itself, so the check never calls it NG's own count
    assert not any("NG's own count" in check for check in claim["verification"]["checks"])


def _told(request: dict[str, Any]) -> dict[str, Any]:
    message = next(one for one in reversed(request["messages"]) if one.get("role") == "tool")
    return json.loads(message["content"])


def test_a_turn_over_every_object_ends_in_an_absence_of_the_tables_read(lab, events_ng, clock, store, labelled):
    lab.nutanix("2026-09-10T08:00:00", "kCritical", "Disk bad sectors.")
    two_critical_commvault_alerts(lab)
    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=StaticCatalog(),
                      ng_factory=lambda ctx, creds: events_ng)

    def drafted(request: dict[str, Any]) -> dict[str, Any]:
        told = _told(request)
        assert "error" not in told, told
        return tool_calls(("compose_answer", {"claims": [{"kind": "absence", "result_refs": [
            told["refs_out"]["result_ref"]]}], "language": "en"}))

    model = ScriptedAdapter([tool_calls(("platform_events", {"period": LAST_WEEK, "severity": ["critical"]})),
                             drafted, tool_calls()])
    message = run_turn(ask_request("were there any critical events in the last 7 days?",
                                   credentials=credentials(model=turn_world.model_config()),
                                   turn_token="turn-events-all"), runtime, adapter_factory=lambda choice: model,
                       registry=default_registry(), environ={})

    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    [claim] = message["claims"]
    assert claim["verification"]["passed"], message
    assert claim["text"].startswith(f"XorMon keeps no event of severity critical for {TABLES_READ}")
    assert 'objects you see' not in claim['text'] and shown(OBJECTS_NOT_READ) in claim['text']
