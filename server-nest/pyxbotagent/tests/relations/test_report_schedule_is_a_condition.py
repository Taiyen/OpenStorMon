"""A schedule condition narrows the listing; a count is never taken of the whole list."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.testing import StaticCatalog
from pyxbotagent.tools import relations  # noqa: F401  (registers the relation tools)

DAILY = {"report_id": "r-1", "label": "ReportMorpheus", "disabled": False, "schedule": {"freq": "DAILY"},
         "last_run_at": "2026-09-12T20:36:00.000Z", "shared": True, "group_id": None, "recipients": [],
         "items_count": 1}
NONE = {"report_id": "r-2", "label": "dumla_powerstore", "disabled": False, "schedule": None, "last_run_at": None,
        "shared": True, "group_id": None, "recipients": [], "items_count": 3}


def _compose(ctx, store, fake_ng, clock, kind: str, ref: str) -> dict[str, Any]:
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={ref})
    message = build_message(compose_answer([{"kind": kind, "result_refs": [ref]}], env), thread_id=ctx.thread_id,
                            turn_seq=1, created_at=clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    return message


def test_the_reports_that_run_daily_are_counted_of_those_judged(run, estate, store, ctx, fake_ng, clock):
    estate.ng.add("GET", "reports", params={"schedule": "daily"}, response=[DAILY])
    estate.ng.add("GET", "reports", response=[DAILY, NONE])
    answer = run("reports", {"op": "list", "schedule": "daily"}).answer
    assert [row["name"] for row in answer.rows] == ["ReportMorpheus"]
    assert answer.narrowed.asked == 2 and answer.narrowed.outside == 1
    [claim] = _compose(ctx, store, fake_ng, clock, "count", answer.refs_out.result_ref)["claims"]
    assert claim["kind"] == "count" and claim["count"] == 1
    assert claim["text"] == '1 of the 2 reports matches "schedule is daily".'


def test_no_report_on_a_schedule_is_none_passed(run, estate, store, ctx, fake_ng, clock):
    estate.ng.add("GET", "reports", params={"schedule": "yearly"}, response=[])
    estate.ng.add("GET", "reports", response=[DAILY, NONE])
    answer = run("reports", {"op": "list", "schedule": "yearly"}).answer
    for kind in ("count", "none_passed", "absence"):
        [claim] = _compose(ctx, store, fake_ng, clock, kind, answer.refs_out.result_ref)["claims"]
        assert claim["kind"] == "none_passed" and claim["verification"]["passed"], claim
        assert claim["text"].startswith('None of the 2 reports matched "schedule is yearly"')


def test_a_schedule_ng_does_not_know_is_refused_with_the_ones_it_does(run, estate):
    estate.ng.add("GET", "reports", params={"schedule": "every day"},
                  error={"status": 400, "body": "Unknown schedule 'every day'."})
    outcome = run("reports", {"op": "list", "schedule": "every day"})
    assert outcome.refusal_code == "unknown_scope_value"
    assert "daily" in outcome.refusal.detail["vocabulary"] and "Unknown schedule" not in outcome.refusal.message
    assert "every <N> minutes, hours, days, weeks, months or years" in outcome.refusal.message


def test_a_cadence_of_two_weeks_that_nothing_runs_on_is_none_passed(run, estate, store, ctx, fake_ng, clock):
    # NG only runs reports on a step of one, so "every 2 weeks" matches none - a result, not a refusal
    estate.ng.add("GET", "reports", params={"schedule": "every 2 weeks"}, response=[])
    estate.ng.add("GET", "reports", response=[DAILY, NONE])
    answer = run("reports", {"op": "list", "schedule": "every 2 weeks"}).answer
    assert answer.rows == [] and answer.summary["schedule_asked"] == "every 2 weeks"
    assert answer.narrowed.asked == 2 and answer.narrowed.outside == 2
    [claim] = _compose(ctx, store, fake_ng, clock, "none_passed", answer.refs_out.result_ref)["claims"]
    assert claim["kind"] == "none_passed" and claim["verification"]["passed"], claim
    assert claim["text"].startswith('None of the 2 reports matched "schedule is every 2 weeks"')


def test_a_cadence_ng_refuses_before_it_takes_weeks_is_refused_with_the_units_it_does(run, estate):
    # an older NG that doesn't accept weeks/months/years answers 400; the refusal names the forms itself
    estate.ng.add("GET", "reports", params={"schedule": "every 2 weeks"},
                  error={"status": 400, "body": "Unknown schedule 'every 2 weeks'."})
    outcome = run("reports", {"op": "list", "schedule": "every 2 weeks"})
    assert outcome.refusal_code == "unknown_scope_value"
    assert outcome.refusal.detail["schedule"] == "every 2 weeks"
    assert "weeks, months or years" in outcome.refusal.message


def test_counterpart_the_list_without_a_schedule_is_the_whole_list(run, estate, store, ctx, fake_ng, clock):
    estate.ng.add("GET", "reports", response=[DAILY, NONE])
    answer = run("reports", {"op": "list"}).answer
    assert answer.narrowed is None and len(answer.rows) == 2
    [claim] = _compose(ctx, store, fake_ng, clock, "count", answer.refs_out.result_ref)["claims"]
    assert claim["count"] == 2 and "schedule" not in claim["text"]
