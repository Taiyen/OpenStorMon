"""The lab's age questions replayed with a scripted model over the real tools: the dates are aged by code from what
NG stores, and the answer lists the objects that are that old - never a cut-off date or an epoch the model worked
out. Replays of turn d00926a3 (storage-block-1716) and of the Commvault part of turn 8fea13cc (backup-tape-hw-0095)
from their first read of the objects, and the one listing (or count) the Veeam part of backup-tape-hw-0092 needs."""

from __future__ import annotations

from typing import Any

from pyxbotagent.adapters.scripted import tool_calls

from .conftest import ARRAY, replies, step

SNAPSHOTS = {"kind": "snapshot", "platform": "3par"}
INSTANCES = {"kind": "instance", "platform": "commvault"}
OLDER_THAN_30_DAYS = [{"key": "start_time", "op": "older_than", "value": 30, "unit": "days"}]


def ref_of(reply: dict[str, Any], key: str) -> str:
    return next(one["ref"] for one in reply["refs_out"]["measure_refs"] if one["key"] == key)


def test_snapshots_older_than_30_days_on_the_array_are_aged_by_code(ask):
    held: dict[str, Any] = {}

    def keep(name: str, reply: dict[str, Any], args: dict[str, Any]) -> dict[str, Any]:
        held[name] = reply
        return args

    def listed() -> str:
        return held["listed"]["refs_out"]["selection_ref"]

    def narrow(conditions: list[dict[str, Any]]):
        return step("narrow_selection", lambda reply: {"selection_ref": listed(), "conditions": conditions})

    steps = [
        tool_calls(("search_objects", {"query": ARRAY})),
        step("list_objects", lambda reply: {"scope": {**SNAPSHOTS,
                                                      "container_ref": reply["refs_out"]["object_refs"][0]["ref"]}}),
        step("capabilities", lambda reply: keep("listed", reply, {"scope": SNAPSHOTS, "query": "creation date age"})),
        step("read_properties", lambda reply: {"subject": {"selection_ref": listed()},
                                               "property_refs": [ref_of(reply, "start_time")]}),
        step("read_result", lambda reply: {"result_ref": reply["refs_out"]["result_ref"],
                                           "paging": {"offset": 20, "page_size": 20}}),
        # the lab's try: a cut-off date the model worked out
        narrow([{"key": "start_time", "op": "lt", "value": "2026-09-03"}]),
        # where the lab sent that date as epoch milliseconds of another year, the steer asks for the person's days
        narrow(OLDER_THAN_30_DAYS),
        step("compose_answer", lambda reply: {"language": "en", "claims": [
            {"kind": "none_passed", "result_refs": [reply["refs_out"]["result_ref"]]}]}),
    ]
    message, adapter = ask("list snapshots older than 30 days on SIM - 3par", steps)

    by_date, aged = replies(adapter)[5:]
    assert by_date["error"]["code"] == "malformed_request"
    assert "op older_than or newer_than" in by_date["error"]["detail"]["next_step"]
    assert aged["summary"]["judged"]["passed"] == 0 and aged["summary"]["judged"]["not_passed"] == 35
    [claim] = message["claims"]
    assert claim["kind"] == "none_passed" and claim["verification"]["passed"], claim
    assert "older than 30 days" in claim["text"] and "35" in claim["text"], claim["text"]


def test_the_epoch_the_lab_sent_next_is_sent_back_as_dates_never_judged_undecided(ask):
    steps = [
        tool_calls(("list_objects", {"scope": SNAPSHOTS})),
        step("narrow_selection", lambda reply: {"selection_ref": reply["refs_out"]["selection_ref"], "conditions": [
            {"key": "start_time", "op": "lt", "value": 1725379200000}]}),
        step("compose_answer", lambda reply: {"language": "en", "claims": [
            {"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported"}]}),
    ]
    _message, adapter = ask("list snapshots older than 30 days on SIM - 3par", steps)
    refused = replies(adapter)[1]["error"]
    assert refused["message"].startswith("Start Time holds dates, such as ")
    assert refused["message"].endswith(", which are not compared with the number 1725379200000.")
    assert "op older_than or newer_than" in refused["detail"]["next_step"]


def test_commvault_instances_backed_up_a_month_ago_are_all_older_than_7_days(ask):
    held: dict[str, Any] = {}

    def keep(name: str, reply: dict[str, Any], args: dict[str, Any]) -> dict[str, Any]:
        held[name] = reply
        return args

    steps = [
        tool_calls(("capabilities", {"scope": INSTANCES, "query": "last backup"})),
        step("list_objects", lambda reply: keep("offer", reply, {"scope": INSTANCES})),
        step("read_properties", lambda reply: keep("listed", reply, {
            "subject": {"selection_ref": reply["refs_out"]["selection_ref"]},
            "property_refs": [ref_of(held["offer"], "last_backup_status"),
                              ref_of(held["offer"], "last_backup_time")]})),
        step("narrow_selection", lambda reply: {"selection_ref": held["listed"]["refs_out"]["selection_ref"],
                                                "conditions": [{"key": "last_backup_time", "op": "older_than",
                                                                "value": 7, "unit": "days"}]}),
        step("compose_answer", lambda reply: {"language": "en", "claims": [
            {"kind": "count", "result_refs": [reply["refs_out"]["result_ref"]]}],
            "asked": [{"form": "which", "about": [reply["refs_out"]["selection_ref"]]}]}),
    ]
    message, adapter = ask("Monday morning check: list every Commvault instance whose last backup is older than 7 "
                           "days or whose last backup status is not completed.", steps)

    aged = replies(adapter)[3]
    # the lab's answer said every instance was backed up within the last 7 days; each was a month before
    assert aged["narrowed"]["by"] == "Last Backup Time older than 7 days"
    assert aged["summary"]["judged"]["passed"] == 12 and aged["summary"]["complete"] is True
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["text"].startswith("12 "), claim
    [table] = [block for block in message["blocks"] if block["type"] == "table"]
    assert sorted(row[0]["text"] for row in table["config"]["rows_inline"]) == [f"Instance-{n:02}" for n in
                                                                                 range(1, 13)]


def test_veeam_jobs_not_run_in_the_last_7_days_are_listed_in_one_call(ask):
    steps = [
        tool_calls(("list_objects", {"scope": {"kind": "vmbackup", "platform": "veeambr"},
                                     "conditions": [{"key": "last_run", "op": "older_than", "value": 7,
                                                     "unit": "days"}]})),
        step("compose_answer", lambda reply: {"language": "en", "claims": [
            {"kind": "count", "result_refs": [reply["refs_out"]["result_ref"]]}],
            "asked": [{"form": "which", "about": [reply["refs_out"]["selection_ref"]]}]}),
    ]
    message, adapter = ask("which backup jobs have not run in the last 7 days?", steps)

    listed = replies(adapter)[0]
    assert listed["tool"] == "list_objects"
    assert sorted(row["name"] for row in listed["rows"]) == ["Staging-NewSite", "Weekly-Archive"]
    [claim] = message["claims"]
    assert claim["verification"]["passed"], claim
    text = " ".join([claim["text"], *(str(block) for block in message["blocks"])])
    assert "Staging-NewSite" in text and "Weekly-Archive" in text and "Daily-VMware-Prod" not in text
    # the job whose last run is no date is said, never counted as old
    assert "N/A, which code does not read as a date" in text, text


def test_a_count_of_jobs_not_run_in_7_days_is_one_aggregate(ask):
    task = {"operation": "count", "scope": {"kind": "vmbackup", "platform": "veeambr"},
            "conditions": [{"key": "last_run", "op": "older_than", "value": 7, "unit": "days"}],
            "asked": [{"form": "count", "about": []}], "language": "en"}
    message, _adapter = ask("how many Veeam jobs have not run in the last 7 days?",
                            [tool_calls(("aggregate_objects", task))])
    [claim] = message["claims"]
    assert claim["verification"]["passed"], claim
    # the job whose last run is no date leaves the count open: at least, never exactly
    assert claim["text"] == ('At least 2 veeambr Vmbackups matching "Last Run older than 7 days"; not every object '
                             'could be checked.')
