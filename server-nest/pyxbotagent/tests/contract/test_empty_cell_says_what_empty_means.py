"""An empty cell says what empty means for its column: a report without a schedule is 'not scheduled' (NG runs only
reports with a recurrence), any other empty configuration value is 'not set' - never a placeholder."""

from __future__ import annotations

import json

from pyxbotagent.compose.schedule import schedule_sentence
from pyxbotagent.compose.tables import declared_columns
from pyxbotagent.core.refs import Column
from pyxbotagent.tools.relations import REPORT_DETAIL_COLUMNS


def _report(world, name: str, schedule):
    rows = [{"report_id": f"rep-{name}", "name": name, "schedule": schedule, "status": "enabled", "recipients": [],
             "last_run_at": None, "disabled": False}]
    return world.result("reports", {"rows": rows}, args={"op": "detail", "report": name},
                        columns=declared_columns(REPORT_DETAIL_COLUMNS, rows), summary={"count": 1}, rows=1)


def _schedule_of(world, result):
    return world.compose({"kind": "property", "result_refs": [result.ref], "property": "schedule",
                          "row": {"position": 0}})


def test_a_report_without_a_schedule_keeps_its_schedule_column_and_says_ng_does_not_run_it(world):
    result = _report(world, "eegeg", None)
    [column] = [one for one in result.columns if one.key == "schedule"]
    assert (column.kind, column.empty_text) == ("schedule", "Not scheduled")
    message = _schedule_of(world, result)
    [claim] = message["claims"]
    assert claim["verification"]["passed"], claim
    assert claim["text"] == "eegeg has no schedule, so XorMon does not run it on its own."
    assert message["blocks"][0]["config"]["value"]["text"] == "Not scheduled"
    assert "(empty)" not in json.dumps(message)


def test_a_scheduled_report_says_when_it_runs(world):
    daily = _report(world, "Weekly capacity", {"freq": "daily", "hour": 6})
    [claim] = _schedule_of(world, daily)["claims"]
    assert claim["text"] == "Weekly capacity runs every day at 06:00."
    weekly = _report(world, "Mondays", {"freq": "weekly", "weekday": ["MO"], "hour": [7], "tzid": "Europe/Prague"})
    [said] = _schedule_of(world, weekly)["claims"]
    assert said["text"] == "Mondays runs every Monday at 07:00 (Europe/Prague)."


def test_a_schedule_this_chat_cannot_put_in_words_is_said_by_its_fields_never_guessed():
    assert schedule_sentence("Odd", {"freq": "yearly", "year_day": [100]}) is None
    assert schedule_sentence("None", None) == "None has no schedule, so NG does not run it on its own."


def test_another_empty_configuration_value_is_said_as_not_set(world):
    host = world.obj("hvehost7", "vm-7")
    rows = [{"item_id": host.item_id, "object_ref": host.ref, "name": host.name,
             "properties": {"notes": {"value": "", "label": "Notes"}, "owner": {"value": None, "label": "Owner"}}}]
    result = world.result("read_properties", {"rows": rows, "read_at": world.clock()},
                          columns=[Column(key="properties.notes", label="Notes", kind="text"),
                                   Column(key="properties.owner", label="Owner", kind="text")],
                          args={"properties": ["notes", "owner"]}, summary={"properties": ["notes", "owner"]}, rows=1)
    message = world.compose(*[{"kind": "property", "result_refs": [result.ref], "property": key,
                               "subject": {"object_refs": [host.ref], "selection_ref": None}}
                              for key in ("notes", "owner")])
    texts = [claim["text"] for claim in message["claims"]]
    assert texts[0].startswith("hvehost7 Notes: not set (as read ") and texts[1].startswith("hvehost7 Owner: not set")
    assert "(empty)" not in json.dumps(message)


def test_a_column_that_declares_its_empty_words_says_them_for_an_empty_cell(world):
    rows = [{"name": "Nightly", "last_run_at": None}]
    result = world.result("reports", {"rows": rows}, args={"op": "detail"},
                          columns=[Column(key="name", label="Report", kind="text"),
                                   Column(key="last_run_at", label="Last run", kind="time", empty_text="No record")])
    [claim] = world.compose({"kind": "property", "result_refs": [result.ref], "property": "last_run_at",
                             "row": {"position": 0}})["claims"]
    assert claim["text"].startswith("Nightly Last run at: No record (as read ")
