from __future__ import annotations

import json
from typing import Any

from pyxbotagent.compose import page_of
from pyxbotagent.compose.display import STRUCTURE_TEXT, names_cell, schedule_cell, status_cell
from pyxbotagent.compose.plain import raw_json_cell
from pyxbotagent.compose.schedule import schedule_words
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import Column, Result

REPORT_UUID = "0f3c2a10-5b1e-4c9a-9d2e-1a2b3c4d5e6f"
PRAGUE = "Europe/Prague"
COLUMNS = [
    Column(key="report_id", label="Id", kind="id"),
    Column(key="name", label="Report", kind="text"),
    Column(key="schedule", label="Schedule", kind="schedule"),
    Column(key="status", label="Status", kind="status", palette="switch"),
    Column(key="recipients", label="Recipient groups", kind="names"),
    Column(key="last_run_at", label="Last run", kind="time", empty_text="No record"),
    Column(key="time_range", label="Period", kind="json"),
    Column(key="shared", label="Shared", kind="text", show="detail"),
]


def _rows() -> list[dict[str, Any]]:
    groups = [{"name": name, "note": "1 address", "mail_group_id": number}
              for number, name in enumerate(["Ops", "lukas", "night", "storage", "db"], start=1)]
    return [
        {"report_id": REPORT_UUID, "name": "Repo_01", "status": "enabled",
         "schedule": {"freq": "daily", "hour": [14], "rrule": "every day at 14", "tzid": PRAGUE},
         "recipients": [{"name": "Test_mail", "note": "1 address", "mail_group_id": 2}], "last_run_at": None,
         "time_range": {"from": "-1d", "to": "now"}, "shared": "no", "ui_path": "/reports/report?id=r-1"},
        {"report_id": "1a2b3c4d-5b1e-4c9a-9d2e-1a2b3c4d5e6f", "name": "ReportMorpheus", "status": "disabled",
         "schedule": {"freq": "daily", "hour": [1], "tzid": PRAGUE}, "recipients": groups,
         "last_run_at": 1_790_150_400_000, "time_range": {"from": "-7d"}, "shared": "yes"},
    ]


def _reports(world) -> Result:
    rows = _rows()
    return world.result("reports", {"rows": rows}, args={"op": "list"}, columns=COLUMNS,
                        summary={"count": len(rows)}, rows=len(rows))


def _table(message: dict[str, Any]) -> dict[str, Any]:
    [block] = [one for one in message["blocks"] if one["type"] == "table"]
    return block["config"]


def test_a_report_table_says_schedules_states_and_recipients_in_words(world):
    result = _reports(world)
    table = _table(world.compose({"kind": "count", "result_refs": [result.ref]}))
    columns = {one["key"]: one for one in table["columns"]}
    assert list(columns) == ["name", "schedule", "status", "recipients", "last_run_at", "time_range", "shared"]
    assert columns["status"]["palette"] == "switch" and columns["last_run_at"]["empty_text"] == "No record"
    assert columns["time_range"]["show"] == "export" and columns["shared"]["show"] == "detail"
    assert "show" not in columns["schedule"]
    first, second = table["rows_inline"]
    # the report id is never drawn; it only rides along as the name cell's key
    assert first[0] == {"text": "Repo_01", "link": "/reports/report?id=r-1", "key": REPORT_UUID}
    assert first[1]["text"] == f"every day at 14:00 ({PRAGUE})" and first[1]["timezone"] == PRAGUE
    assert first[1]["raw"]["hour"] == [14]
    assert first[2] == {"text": "Enabled", "status": "enabled"} and second[2]["text"] == "Disabled"
    assert first[3]["text"] == "Test_mail" and first[3]["items"] == [{"text": "Test_mail", "note": "1 address"}]
    assert second[3]["text"] == "Ops, lukas + 3 more" and second[3]["more"] == 3 and len(second[3]["items"]) == 5
    assert first[4] is None and second[4]["time"] == 1_790_150_400_000
    assert first[5] == {"text": STRUCTURE_TEXT, "raw": {"from": "-1d", "to": "now"}}
    assert not any(raw_json_cell(cell) for row in table["rows_inline"] for cell in row)
    said = [cell.get("text") if isinstance(cell, dict) else cell for row in table["rows_inline"] for cell in row]
    assert REPORT_UUID not in json.dumps(table["columns"]) + json.dumps(said)
    # paging must render the same cells the first page did
    page = page_of(world.store.get_result(world.ctx, result.ref), world.store.read_result_data(world.ctx, result.ref),
                   offset=0, limit=20, timezone=world.ctx.timezone, access_checked_at=world.clock())
    assert page["rows"] == table["rows_inline"] and page["columns"] == table["columns"]
    assert not schemas.errors(page, "data-ref#/$defs/DataPage")


def test_counterexample_a_structure_in_a_plain_column_goes_to_the_export_never_into_the_cell(world):
    columns = [Column(key="name", label="Report", kind="text"), Column(key="schedule", label="Schedule", kind="text"),
               Column(key="note", label="Note", kind="text")]
    rows = [{"name": "db{01}", "schedule": {"freq": "daily", "hour": [2]},
             "note": '{"freq": "daily", "hour": [2]}'}]
    result = world.result("reports", {"rows": rows}, args={"op": "list"}, columns=columns, summary={"count": 1},
                          rows=1)
    table = _table(world.compose({"kind": "count", "result_refs": [result.ref]}))
    name, schedule, note = table["rows_inline"][0]
    # a text-typed column never guesses at structure; it is kept for export only
    assert schedule == {"text": STRUCTURE_TEXT, "raw": {"freq": "daily", "hour": [2]}}
    assert note["text"] == STRUCTURE_TEXT and not raw_json_cell(note)
    page = page_of(world.store.get_result(world.ctx, result.ref), world.store.read_result_data(world.ctx, result.ref),
                   access_checked_at=world.clock())
    assert page["rows"][0][2]["text"] == STRUCTURE_TEXT
    # braces alone don't make a value JSON
    assert name == "db{01}"


def test_the_old_shape_of_a_column_stays_the_same_when_the_tool_says_nothing_new():
    # backward compatibility: a column with none of the newer fields set must dump exactly as before
    assert Column(key="value", label="CPU", unit="%", kind="number").to_json() == {
        "key": "value", "label": "CPU", "unit": "%", "kind": "number", "unit_key": None}
    told = Column(key="value", label="CPU", kind="number", precision=1, show="row").to_json()
    assert (told["precision"], told["show"]) == (1, "row")
    assert not schemas.errors(told, "result#/$defs/Column")


def test_cells_of_the_new_kinds_are_valid_cells():
    for cell in (schedule_cell({"freq": "weekly", "weekday": ["MO"], "hour": [8], "tzid": PRAGUE}),
                 names_cell(["a", "b", "c", "d"]), status_cell("paused", palette="switch"),
                 schedule_cell({"freq": "daily", "year_day": 40})):
        assert not schemas.errors(cell, "data-ref#/$defs/Cell"), cell
    assert names_cell(["a", "b", "c"])["text"] == "a, b, c"
    assert names_cell(["a", "b", "c", "d"])["text"] == "a, b + 2 more"
    assert status_cell("warning", palette="health") == {"text": "warning", "status": "warning"}


def test_a_schedule_is_said_as_ng_runs_it():
    assert schedule_words({"freq": "daily", "hour": [14], "tzid": PRAGUE}) == (f"every day at 14:00 ({PRAGUE})", PRAGUE)
    assert schedule_words({"freq": "weekly", "weekday": ["MO", "FR"], "hour": [8]})[0] == \
        "every Monday and Friday at 08:00"
    assert schedule_words({"freq": "monthly", "setpos": 1, "weekday": ["MO"]})[0] == \
        "on the first Monday of every month at 00:00"
    assert schedule_words({"freq": "monthly", "month_day": 1, "hour": [18, 6]})[0] == \
        "on day 1 of every month at 06:00 and 18:00"
    assert schedule_words({"freq": "yearly", "month": [1], "month_day": 1, "hour": [3]})[0] == \
        "every year on 1 January at 03:00"
    assert schedule_words(None) == ("not scheduled", None) and schedule_words({"freq": "once"})[0] == "once"


def test_counterexample_the_fields_the_scheduler_reads_are_said_as_before():
    assert schedule_words({"freq": "weekly", "weekday": ["FR", "MO"], "hour": [8, 20], "tzid": PRAGUE}) == \
        (f"every Friday and Monday at 08:00 and 20:00 ({PRAGUE})", PRAGUE)
    assert schedule_words({"freq": "monthly", "setpos": -1, "weekday": ["FR"], "hour": [22]})[0] == \
        "on the last Friday of every month at 22:00"
    assert schedule_words({"freq": "monthly", "month_day": 15, "hour": [6]})[0] == "on day 15 of every month at 06:00"
    assert schedule_words({"freq": "daily", "weekday": ["MO", "TU"], "hour": [7]})[0] == \
        "every Monday and Tuesday at 07:00"
    assert schedule_words({"freq": "daily", "hour": [9], "month": [3, 9]})[0] == \
        "every day at 09:00 in March and September"
    assert schedule_words({"freq": "yearly", "month": [6], "hour": [1]})[0] == "every year in June at 01:00"
    assert schedule_words({"freq": "hourly"})[0] == "every hour"


def test_counterexample_a_stored_step_is_not_run_so_it_is_not_said():
    # NG's scheduler runs on freq + the by-fields + tzid only; interval/rrule text is stored but never runs
    assert schedule_words({"freq": "daily", "rrule": "FREQ=DAILY;INTERVAL=2", "hour": [6]})[0] == \
        "every day at 06:00"
    assert schedule_words({"freq": "daily", "interval": 2, "hour": [6]})[0] == "every day at 06:00"
    assert schedule_words({"freq": "weekly", "interval": 3, "weekday": ["MO"], "hour": [8]})[0] == \
        "every Monday at 08:00"
    assert schedule_words({"freq": "monthly", "rrule": "FREQ=MONTHLY;INTERVAL=2", "setpos": 1, "weekday": ["MO"]})[0] \
        == "on the first Monday of every month at 00:00"
    assert schedule_words({"freq": "minutely", "rrule": "FREQ=MINUTELY;INTERVAL=5"})[0] == "every minute"
    assert schedule_words({"freq": "daily", "rrule": "FREQ=WEEKLY", "hour": [6]})[0] == "every day at 06:00"
    assert schedule_words({"rrule": "FREQ=WEEKLY;BYDAY=MO", "hour": [8]})[0] == "not scheduled"
    # combinations that can't be said in words are left unsaid rather than guessed at
    assert schedule_words({"freq": "daily", "month_day": 5, "hour": [6]})[0] is None
    assert schedule_words({"freq": "yearly", "year_day": 40})[0] is None
    assert schedule_cell({"freq": "daily", "year_day": 40})["text"] != STRUCTURE_TEXT
