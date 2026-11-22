"""A condition on the age of a stored date (older_than, newer_than with days or hours) is judged by code from the
date NG stores and the turn's clock: a 3PAR print with the day first read in the person's time zone, epoch seconds
NG types as a number, ISO 8601 with a zone, and a time NG itself types. A value that is no date is said and never
taken as old; a listing, a narrowing and a count judge it alike, and every other operator keeps its law."""

from __future__ import annotations

import pytest

from .conftest import ARRAY, AgeWorld, ago, ng_print

SNAPSHOTS = {"kind": "snapshot", "platform": "3par"}
INSTANCES = {"kind": "instance", "platform": "commvault"}
JOBS = {"kind": "vmbackup", "platform": "veeambr"}


def older(key: str, value=30, unit="days", op="older_than") -> list[dict]:
    return [{"key": key, "op": op, "value": value, "unit": unit}]


def held(run, scope: dict) -> str:
    return run("list_objects", {"scope": scope}).answer.refs_out.selection_ref


def kept(answer) -> list[str]:
    return sorted(row["name"] for row in answer.rows)


def test_a_3par_start_time_printed_day_first_is_aged_on_the_turns_clock(run, fake_ng):
    fake_ng.items = [one for one in fake_ng.items if one["subsystem"] != "snapshot"]
    starts = {"vv_old": ng_print(ago(days=40)), "vv_month": ng_print(ago(days=30, hours=2)),
              "vv_new": ng_print(ago(days=4)), "vv_hour": ng_print(ago(hours=1))}
    fake_ng.items += [AgeWorld.child(f"s-{name}", name, "3par", "snapshot", "storage", "3par-1",
                                     {"start_time": started}) for name, started in starts.items()]
    selection = held(run, SNAPSHOTS)

    answer = run("narrow_selection", {"selection_ref": selection, "conditions": older("start_time")}).answer
    assert kept(answer) == ["vv_month", "vv_old"]
    assert answer.summary["judged"] == {**answer.summary["judged"], "passed": 2, "not_passed": 2, "undecided": 0}
    assert answer.narrowed.by == "Start Time older than 30 days"

    newer = run("narrow_selection", {"selection_ref": selection,
                                     "conditions": older("start_time", 2, "hours", "newer_than")}).answer
    assert kept(newer) == ["vv_hour"]
    assert newer.narrowed.by == "Start Time newer than 2 hours"


def test_a_print_without_a_zone_is_the_persons_local_time(run, fake_ng):
    # 30 days and 30 minutes ago in Prague: read as UTC it would be two hours younger than 30 days
    fake_ng.items = [one for one in fake_ng.items if one["subsystem"] != "snapshot"]
    fake_ng.items.append(AgeWorld.child("s-edge", "vv_edge", "3par", "snapshot", "storage", "3par-1",
                                        {"start_time": ng_print(ago(days=30, hours=0.5))}))
    answer = run("narrow_selection", {"selection_ref": held(run, SNAPSHOTS), "conditions": older("start_time")}).answer
    assert kept(answer) == ["vv_edge"]


def test_commvaults_epoch_seconds_ng_types_as_a_number_are_a_date(run):
    answer = run("narrow_selection", {"selection_ref": held(run, INSTANCES),
                                      "conditions": older("last_backup_time", 7)}).answer
    assert len(answer.rows) == 12 and answer.summary["judged"]["passed"] == 12
    assert answer.narrowed.by == "Last Backup Time older than 7 days"
    within = run("narrow_selection", {"selection_ref": held(run, INSTANCES),
                                      "conditions": older("last_backup_time", 7, "d", "newer_than")}).answer
    assert within.rows == [] and within.summary["judged"]["not_passed"] == 12
    assert within.empty.statement == 'No member of the list matched "Last Backup Time newer than 7 days".'


def test_veeams_iso_last_run_is_aged_and_a_value_that_is_no_date_is_said_never_old(run):
    answer = run("narrow_selection", {"selection_ref": held(run, JOBS), "conditions": older("last_run", 7)}).answer
    # the job that never ran keeps the clock's zero, a date older than any window
    assert kept(answer) == ["Staging-NewSite", "Weekly-Archive"]
    judged = answer.summary["judged"]
    assert (judged["passed"], judged["not_passed"], judged["undecided"]) == (2, 3, 1)
    assert answer.summary["complete"] is False
    assert ("1 object has Last Run N/A, which code does not read as a date, so its age is not known and it is "
            "neither kept nor counted as failing") in answer.notes[0]


def test_a_time_ng_types_itself_is_read_from_its_iso_value(run):
    answer = run("list_objects", {"scope": {"kind": "job", "platform": "netbackup"},
                                  "conditions": older("start_time", 7)}).answer
    assert kept(answer) == ["nightly-full"]
    assert answer.tool == "list_objects" and answer.extras["count"] == 1


def test_a_listing_judges_the_age_in_code_after_ng_lists_by_the_other_conditions(run, fake_ng):
    outcome = run("list_objects", {"scope": JOBS, "conditions": older("last_run", 7)})
    answer = outcome.answer
    assert kept(answer) == ["Staging-NewSite", "Weekly-Archive"]
    assert answer.extras["count"] == 2 and answer.extras["count_only"] is False
    # NG's listing door is never sent the age: it would not read a date it keeps as text
    assert all("conditions" not in body for body in fake_ng.asked("architecture/items"))

    count = run("list_objects", {"scope": INSTANCES, "conditions": [
        *older("last_backup_time", 7), {"key": "last_backup_status", "op": "neq", "value": "completed"}],
        "count_only": True})
    assert count.ok and count.answer.extras == {**count.answer.extras, "count": 0, "count_only": True}
    assert [body["conditions"] for body in fake_ng.asked("architecture/items") if "conditions" in body] == [
        [{"key": "last_backup_status", "op": "ne", "value": "completed"}]]


def test_the_snapshots_of_the_array_listed_by_their_age_in_one_call(run):
    found = run("search_objects", {"query": ARRAY}).answer.refs_out.object_refs[0].ref
    answer = run("list_objects", {"scope": {**SNAPSHOTS, "container_ref": found},
                                  "conditions": older("start_time")}).answer
    assert answer.rows == [] and answer.summary["judged"]["not_passed"] == 35
    assert answer.empty.statement == 'No member of the list matched "Start Time older than 30 days".'


def test_an_aggregate_count_judges_the_age_the_same_way(run):
    answer = run("aggregate_objects", {"operation": "count", "scope": JOBS, "conditions": older("last_run", 7),
                                       "asked": [{"form": "count", "about": []}], "language": "en"}).answer
    assert answer.summary["task"]["conditions"] == older("last_run", 7)
    # the job whose last run is no date is not counted, so the count says it is not complete
    assert answer.summary["count"] == 2 and answer.summary["complete"] is False


@pytest.mark.parametrize("condition, said", [
    ({"key": "last_run", "op": "older_than", "value": 7}, "not 7 without a unit"),
    ({"key": "last_run", "op": "older_than", "value": "7 days"}, "not '7 days' without a unit"),
    ({"key": "last_run", "op": "older_than", "value": 2, "unit": "weeks"}, "not 2 weeks"),
    ({"key": "last_run", "op": "newer_than", "value": "2026-09-01", "unit": "days"}, "not '2026-09-01' days"),
])
def test_an_age_that_is_no_number_of_days_or_hours_is_sent_back_with_its_form(run, condition, said):
    refusal = run("narrow_selection", {"selection_ref": held(run, JOBS), "conditions": [condition]}).refusal
    assert refusal.code == "malformed_request" and said in refusal.message
    assert "op older_than or newer_than" in refusal.detail["next_step"]


def test_a_date_compared_by_order_is_sent_to_the_age_operators(run):
    # replay: the cut-off date the model worked out, then that date as epoch milliseconds of the wrong year
    selection = held(run, SNAPSHOTS)
    refusal = run("narrow_selection", {"selection_ref": selection, "conditions": [
        {"key": "start_time", "op": "lt", "value": "2026-09-03"}]}).refusal
    assert refusal.message == ("The condition on start_time compares with lt, so its value is a number, not "
                               "'2026-09-03'.")
    assert "op older_than or newer_than" in refusal.detail["next_step"]
    epoch = run("narrow_selection", {"selection_ref": selection, "conditions": [
        {"key": "start_time", "op": "lt", "value": 1725379200000}]}).refusal
    assert epoch.code == "malformed_request"
    assert epoch.message.startswith("Start Time holds dates, such as ")
    assert epoch.message.endswith(", which are not compared with the number 1725379200000.")
    assert "op older_than or newer_than" in epoch.detail["next_step"]


def test_counterexample_numbers_and_words_keep_their_law_beside_the_age(run):
    # the same epoch seconds by order, as numbers, and by age, as dates, keep the same instances
    by_order = run("narrow_selection", {"selection_ref": held(run, INSTANCES), "conditions": [
        {"key": "last_backup_time", "op": "lt", "value": ago(days=31, hours=6) // 1000}]}).answer
    by_age = run("narrow_selection", {"selection_ref": held(run, INSTANCES),
                                      "conditions": older("last_backup_time", 750, "hours")}).answer
    assert len(by_order.rows) == 6 and kept(by_age) == kept(by_order)
    word = run("narrow_selection", {"selection_ref": held(run, JOBS), "conditions": [
        {"key": "last_run", "op": "eq", "value": "N/A"}]}).answer
    assert kept(word) == ["Retired-Job"]


def test_counterexample_a_number_with_a_unit_ng_gives_is_a_quantity_never_a_date(run, fake_ng):
    for one in fake_ng.items:
        if one["subsystem"] == "instance":
            one["configuration"]["uptime"] = "99 days"
    fake_ng.metadata()
    answer = run("narrow_selection", {"selection_ref": held(run, INSTANCES), "conditions": older("uptime", 7)}).answer
    assert answer.rows == [] and answer.summary["judged"]["undecided"] == 12
    assert "12 objects have Uptime 99 days, which code does not read as a date" in answer.notes[0]
