"""Records one object keeps under more than one stored property are read, counted and listed once."""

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

LAST_WEEK = {"kind": "rolling", "rolling": "lastWeek"}
LAST_MONTH = {"kind": "rolling", "rolling": "lastMonth"}
WEEK_SAID = "in the last 7 days, ending now (Sep 17 10:00 - Sep 24 10:00, Europe/Prague)"
OBJECTS_NOT_READ = "events NG keeps as objects of their own kind were not read; they are read by naming that kind"
BOTH_READ_ONCE = ("read in the records with a time in its stored properties alarms/items and conf/alarms, each record "
                  "read once")


def alarm(status: str, when: str, name: str) -> dict[str, Any]:
    return {"status": status, "repeatCount": 1, "triggeredTime": when, "name": name,
            "alarmAssignment": {"objectId": 1, "objectName": "DC1_DB_VMs", "objectType": "VbrInfrastructure"}}


def job(status: str, last_run: str, name: str) -> dict[str, Any]:
    return {"status": status, "name": name, "lastRun": last_run, "lastRunDurationSec": 2536, "scheduleEnabled": True}


WARNING = alarm("Warning", "2026-09-22T00:36:10.029Z", "Job finished with warnings")
ERROR = alarm("Error", "2026-09-23T09:12:00.000Z", "Repository offline")


def test_probe_x_one_alarm_list_kept_under_two_properties_is_counted_once(lab, run, hold, compose):
    # the vendor's alarm list stored at the top and again inside its configuration dump, as Veeam's is on .40
    lab.stored("vm-1", alarms={"items": [WARNING, ERROR]}, conf={"alarms": [WARNING, ERROR], "version": "12.2"})
    vm = hold("vm-1")

    answer = run("platform_events", {"subject": {"object_ref": vm}, "period": LAST_WEEK,
                                     "severity": ["warning"]}).answer

    assert answer.summary["count"] == 1 and [row["name"] for row in answer.rows] == ["vm01"]
    assert answer.rows[0]["event_name"] == "Job finished with warnings"
    [source] = answer.summary["sources"]
    assert source["source"] == "records in vm01's stored property alarms/items" and source["kept"] == 2
    assert source["copies"] == "2 of them also kept under conf/alarms, read once"
    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]})
    assert claim["verification"]["passed"] and claim["count"] == 1, claim
    assert claim['text'] == shown(f'1 vendor event of severity warning {WEEK_SAID}, {BOTH_READ_ONCE}; {OBJECTS_NOT_READ}.')


def test_a_backup_servers_alarms_and_jobs_each_kept_twice_are_counted_once_each(lab, run, hold, compose):
    # .40 vbr-prod-01: alarms/items equals conf/alarms and jobs/items equals conf/jobs
    alarms = [WARNING, ERROR, alarm("Warning", "2026-08-01T00:00:00.000Z", "License expiring")]
    jobs = [job("Warning", "2026-09-20T04:08:21.677Z", "DC1_DB_VMs"),
            job("Success", "2026-09-21T04:08:21.677Z", "DC1_Web")]
    lab.stored("vm-1", alarms={"items": alarms, "state": "ok"},
               conf={"backupServer": {"id": 1, "status": "Connected", "state": "ok"}, "jobs": jobs, "alarms": alarms},
               jobs={"items": jobs, "state": "ok"})
    vm = hold("vm-1")

    answer = run("platform_events", {"subject": {"object_ref": vm}, "period": LAST_MONTH, "count_only": True}).answer

    assert answer.summary["count"] == 4
    assert sorted((one["source"], one["kept"], one["matched"]) for one in answer.summary["sources"]) == [
        ("records in vm01's stored property alarms/items", 3, 2), ("records in vm01's stored property conf/jobs", 2, 2)]
    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]})
    assert claim["verification"]["passed"] and claim["count"] == 4, claim
    assert claim["text"].startswith("XorMon counts 4 vendor events in the last 30 days")
    assert ("read in the records with a time in its stored properties alarms/items, conf/alarms, conf/jobs and "
            "jobs/items, each record read once;") in claim["text"]


def test_an_absence_over_copied_records_says_what_ng_keeps_once_and_where_else(lab, run, hold, compose):
    old = [alarm("Warning", "2026-09-01T00:36:10.029Z", "Job finished with warnings"),
           alarm("Error", "2026-09-02T09:12:00.000Z", "Repository offline")]
    lab.stored("vm-1", alarms={"items": old}, conf={"alarms": old})
    vm = hold("vm-1")

    answer = run("platform_events", {"subject": {"object_ref": vm}, "period": LAST_WEEK}).answer

    assert answer.summary["count"] == 0
    [claim] = compose({"kind": "absence", "result_refs": [answer.refs_out.result_ref]})
    assert claim["verification"]["passed"], claim
    assert claim['text'] == shown(f"XorMon keeps no event for vm01 {WEEK_SAID}, {BOTH_READ_ONCE}; XorMon keeps 2 records in vm01's stored property alarms/items from Sep 1 02:36 to Sep 2 11:12, timed by triggered time, 2 of them also kept under conf/alarms, read once; the newest one is from Sep 2 11:12; {OBJECTS_NOT_READ}.")
    assert "records in vm01's stored property conf/alarms" not in claim["text"]


def test_a_list_holding_some_copies_reads_only_its_own_records(lab, run, hold, compose):
    other = alarm("Warning", "2026-09-23T10:00:00.000Z", "Proxy slow")
    lab.stored("vm-1", alarms={"items": [WARNING, ERROR]}, conf={"alarms": [WARNING, other]})
    vm = hold("vm-1")

    answer = run("platform_events", {"subject": {"object_ref": vm}, "period": LAST_WEEK,
                                     "severity": ["warning"]}).answer

    assert answer.summary["count"] == 2
    assert [row["event_name"] for row in answer.rows] == ["Proxy slow", "Job finished with warnings"]
    by_source = {one["source"]: one for one in answer.summary["sources"]}
    first = by_source["records in vm01's stored property alarms/items"]
    second = by_source["records in vm01's stored property conf/alarms"]
    assert (first["kept"], first["copies"]) == (2, "1 of them also kept under conf/alarms, read once")
    assert (second["kept"], second["copies"]) == (1, "besides 1 copy of records read under alarms/items")


def test_a_severity_refusal_offers_the_values_of_copied_records_once(lab, run, hold):
    lab.stored("vm-1", alarms={"items": [WARNING, ERROR]}, conf={"alarms": [WARNING, ERROR]})
    vm = hold("vm-1")

    outcome = run("platform_events", {"subject": {"object_ref": vm}, "period": LAST_WEEK, "severity": ["fatal"]})

    assert outcome.answer is None and outcome.refusal.code == "malformed_request"
    said = outcome.refusal.message
    assert said.startswith(f"No event NG keeps for vm01 carries the severity fatal; {BOTH_READ_ONCE};"), said
    values = outcome.refusal.detail["values"]
    assert values.count("status: Warning, Error") == 1 and "conf/alarms" not in values


def test_counter_a_list_without_a_time_kept_twice_is_still_named_under_both_properties(lab, run, hold, compose):
    lab.nutanix("2026-09-10T08:00:00", "kCritical", "Disk bad sectors.")
    disks = [{"name": "disk-1", "status": "kCritical"}]
    lab.stored("ntnx-1", disks=disks, hs={"disks": disks})
    cluster = hold("ntnx-1")

    answer = run("platform_events", {"subject": {"object_ref": cluster}, "period": LAST_WEEK,
                                     "severity": ["critical"]}).answer

    [claim] = compose({"kind": "absence", "result_refs": [answer.refs_out.result_ref]})
    assert claim["text"].endswith("; lists without a time in its stored properties were not read: disks and hs/disks.")


def test_counter_equal_records_of_one_list_stay_apart(lab, run, hold):
    # a vendor may log the same event twice; only a copy under another property is the same record
    lab.stored("vm-1", alarms={"items": [WARNING, WARNING, ERROR]})
    vm = hold("vm-1")

    answer = run("platform_events", {"subject": {"object_ref": vm}, "period": LAST_WEEK,
                                     "severity": ["warning"]}).answer

    assert answer.summary["count"] == 2 and len(answer.rows) == 2
    [source] = answer.summary["sources"]
    assert source["kept"] == 3 and "copies" not in source


def test_counter_the_same_records_of_two_objects_are_each_objects_own(lab, run, hold):
    lab.stored("vm-1", alarms={"items": [WARNING, ERROR]})
    lab.stored("vc-1", alarms={"items": [WARNING, ERROR]})

    answer = run("platform_events", {"subject": {"object_refs": [hold("vm-1"), hold("vc-1")]}, "period": LAST_WEEK,
                                     "severity": ["warning"]}).answer

    assert answer.summary["count"] == 2
    assert sorted(row["name"] for row in answer.rows) == ["SIM - vmware", "vm01"]


def test_counter_a_copy_kept_twice_under_the_later_property_is_read_once_more(lab, run, hold):
    # two equal records under the second property match one under the first: one copy, one record of its own
    lab.stored("vm-1", alarms={"items": [WARNING]}, conf={"alarms": [WARNING, WARNING]})
    vm = hold("vm-1")

    answer = run("platform_events", {"subject": {"object_ref": vm}, "period": LAST_WEEK}).answer

    assert answer.summary["count"] == 2
    by_source = {one["source"]: one for one in answer.summary["sources"]}
    assert by_source["records in vm01's stored property conf/alarms"]["kept"] == 1


def test_any_warning_alarms_on_the_backup_server_is_answered_with_each_alarm_once(lab, events_ng, clock, store,
                                                                                   labelled, hold):
    lab.stored("vm-1", alarms={"items": [WARNING, ERROR]}, conf={"alarms": [WARNING, ERROR], "version": "12.2"})
    vm = hold("vm-1")
    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=StaticCatalog(),
                      ng_factory=lambda ctx, creds: events_ng)

    def drafted(request: dict[str, Any]) -> dict[str, Any]:
        told = json.loads(next(one for one in reversed(request["messages"]) if one.get("role") == "tool")["content"])
        assert "error" not in told, told
        return tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": [
            told["refs_out"]["result_ref"]]}], "language": "en"}))

    model = ScriptedAdapter([tool_calls(("platform_events", {"subject": {"object_ref": vm}, "period": LAST_WEEK,
                                                             "severity": ["warning"]})),
                             drafted, tool_calls()])
    message = run_turn(ask_request("any warning alarms on vm01 in the last 7 days?",
                                   credentials=credentials(model=turn_world.model_config()), turn_token="turn-veeam"),
                       runtime, adapter_factory=lambda choice: model, registry=default_registry(), environ={})

    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["verification"]["passed"] and claim["count"] == 1, message
    assert BOTH_READ_ONCE in claim["text"]
