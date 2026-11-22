"""Reports as a person reads them: a schedule in words, status as enabled/disabled, never raw JSON."""

from __future__ import annotations

import json
from typing import Any

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.parts import SET_NOTE
from pyxbotagent.testing import StaticCatalog
from pyxbotagent.tools import relations  # noqa: F401  (registers the relation tools)

DAILY = {"report_id": "0b2c7a1e-1111-4000-8000-000000000001", "label": "Repo_01", "disabled": False,
         "schedule": {"freq": "daily", "hour": [14], "rrule": "FREQ=DAILY;INTERVAL=1", "tzid": "Europe/Prague"},
         "last_run_at": None, "shared": True, "group_id": None,
         "recipients": [{"mail_group_id": 2, "label": "Test_mail", "mails_count": 1}], "items_count": 1}
OFF = {**DAILY, "report_id": "0b2c7a1e-1111-4000-8000-000000000002", "label": "Old_daily", "disabled": True,
       "recipients": []}
WEEKLY = {**DAILY, "report_id": "0b2c7a1e-1111-4000-8000-000000000003", "label": "Weekly",
          "schedule": {"freq": "weekly", "weekday": ["MO"], "hour": [8], "tzid": "Europe/Prague"}}


def _compose(ctx, store, fake_ng, clock, ref: str) -> dict[str, Any]:
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={ref})
    message = build_message(compose_answer([{"kind": "count", "result_refs": [ref]}], env), thread_id=ctx.thread_id,
                            turn_seq=1, created_at=clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    return message


def test_runs_every_day_counts_the_enabled_daily_reports_and_says_the_disabled_apart(run, estate, store, ctx,
                                                                                    fake_ng, clock):
    estate.ng.add("GET", "reports", params={"schedule": "daily"}, response=[DAILY, OFF])
    estate.ng.add("GET", "reports", response=[DAILY, OFF, WEEKLY])
    answer = run("reports", {"op": "list", "schedule": "daily"},
                 sentence="Which reports run every day?").answer
    assert [row["name"] for row in answer.rows] == ["Repo_01"]
    assert answer.summary[SET_NOTE] == "1 more report has a daily schedule but is disabled, so it does not run."
    assert answer.summary["judged"]["on_schedule_but_disabled"] == 1
    assert answer.narrowed.by == "schedule is daily and the report is enabled"
    message = _compose(ctx, store, fake_ng, clock, answer.refs_out.result_ref)
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["count"] == 1
    assert "1 more report has a daily schedule but is disabled" in json.dumps(message)


def test_without_a_disabled_one_nothing_is_said_beside_the_count(run, estate, store, ctx, fake_ng, clock):
    estate.ng.add("GET", "reports", params={"schedule": "daily"}, response=[DAILY])
    estate.ng.add("GET", "reports", response=[DAILY, WEEKLY])
    answer = run("reports", {"op": "list", "schedule": "daily"}).answer
    assert SET_NOTE not in answer.summary and answer.narrowed.by == "schedule is daily"


def test_a_report_table_says_every_column_by_its_kind_and_never_raw_json(run, estate, store, ctx, fake_ng, clock):
    estate.ng.add("GET", "reports", params={"schedule": "daily"}, response=[DAILY])
    estate.ng.add("GET", "reports", response=[DAILY, WEEKLY])
    answer = run("reports", {"op": "list", "schedule": "daily"}).answer
    result = store.get_result(ctx, answer.refs_out.result_ref)
    kinds = {one.key: (one.kind, one.show, one.palette, one.empty_text) for one in result.columns}
    assert kinds["schedule"] == ("schedule", "row", None, "Not scheduled")
    assert kinds["status"] == ("status", "row", "switch", None)
    assert kinds["recipients"] == ("names", "row", None, None)
    assert kinds["last_run_at"] == ("time", "row", None, "No record")
    assert kinds["report_id"][0] == "id" and kinds["items_count"][1] == "detail"
    stored = [row for row in answer.rows]
    assert stored[0]["status"] == "enabled"
    table = next(block for block in _compose(ctx, store, fake_ng, clock, answer.refs_out.result_ref)["blocks"]
                 if block["type"] == "table")
    keys = [one["key"] for one in table["config"]["columns"]]
    assert "report_id" not in keys
    cells = dict(zip(keys, table["config"]["rows_inline"][0]))
    assert cells["schedule"]["text"] == "every day at 14:00 (Europe/Prague)"
    assert cells["recipients"]["text"] == "Test_mail"
    assert cells["recipients"]["items"][0]["note"] == "1 address"
    for cell in cells.values():
        said = cell.get("text") if isinstance(cell, dict) else cell
        assert not (isinstance(said, str) and said.lstrip().startswith(("{", "[")))


def test_a_recipient_group_without_a_count_carries_no_note():
    assert relations._recipients([{"mail_group_id": 3, "label": "Ops"}]) == [
        {"mail_group_id": 3, "name": "Ops", "addresses": None}]
    assert relations._recipients([{"mail_group_id": 3, "label": "Ops", "mails_count": 4}])[0]["note"] == \
        "4 addresses"


def test_the_cells_of_a_map_ng_did_not_confirm_are_said_in_one_short_sentence():
    named = relations._Named(rows={}, not_confirmed={"Storage": 3}, not_checked={"Volume": 2})
    assert relations.cells_not_verified(named) == ("5 cells of this map are shown without a link: NG did not "
                                                   "confirm them as objects you may see.")
    one = relations._Named(rows={}, not_confirmed={"Storage": 1})
    assert relations.cells_not_verified(one) == ("1 cell of this map is shown without a link: NG did not confirm "
                                                 "it as an object you may see.")
    assert relations.cells_not_verified(relations._Named(rows={})) is None
