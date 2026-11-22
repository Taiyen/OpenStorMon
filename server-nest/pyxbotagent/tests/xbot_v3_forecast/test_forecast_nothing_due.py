"""A forecast read cut by within_days that keeps nothing: said as none due by then, never as no value from NG."""

from __future__ import annotations

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.compose.sentences import moment
from pyxbotagent.core import schemas
from tests.xbot_v3_forecast.forecastworld import answer, by_ids, by_scope, row

OCEANSTOR_POOLS = {"subject": {"scope": {"kind": "pool", "platform": "oceanstor"}}}
#: Every pool has a forecast and none reaches 100 % within 30 days.
NOT_DUE = [row("p-1", "pool-1", "OceanStor01", 40, 60), row("p-2", "pool-2", "OceanStor01", "365+", "365+"),
           row("p-3", "pool-3", "OceanStor01", 100, 200)]


def pools(fake_ng, *rows) -> None:
    fake_ng.add("POST", "exporter/capacity", body=by_scope("oceanstor", "pool"), response=answer(*rows))


def test_every_pool_with_a_forecast_and_none_due_within_the_days_is_said_as_none(run, estate, fake_ng, compose,
                                                                                 clock, ctx):
    pools(fake_ng, *NOT_DUE)
    outcome = run({**OCEANSTOR_POOLS, "within_days": 30})
    assert outcome.answer.rows == []
    assert any("a ranking over this result says so" in note for note in outcome.answer.notes)
    [claim] = compose({"kind": "ranking", "result_refs": [outcome.answer.refs_out.result_ref]})
    assert claim["kind"] == "ranking" and claim["verification"]["passed"], claim["text"]
    text = claim["text"]
    assert text.startswith("None of the 3 Pools with a forecast reaches 100 % within 30 days.")
    assert f"read {moment(clock(), ctx.timezone)}" in text and "a prediction, not a measurement" in text
    assert "returned no value" not in text and "no forecast and" not in text
    assert claim["top"] == [] and claim["of_total"] == 3


def test_the_one_pool_with_a_forecast_and_not_due_is_said_in_the_singular(run, estate, fake_ng, compose):
    pools(fake_ng, NOT_DUE[2], row("p-4", "pool-4", "OceanStor01", None, None, reason="analyzer_empty"))
    outcome = run({**OCEANSTOR_POOLS, "within_days": 30, "level": 90})
    [claim] = compose({"kind": "ranking", "result_refs": [outcome.answer.refs_out.result_ref]})
    text = claim["text"]
    assert claim["verification"]["passed"], text
    assert text.startswith("The one Pool with a forecast does not reach 90 % within 30 days.")
    assert "1 Pool has no forecast and is not ranked" in text


def test_named_pools_none_due_take_their_noun_from_the_read(run, estate, fake_ng, compose, put_object):
    refs = [put_object(item_id, name, platform="oceanstor", kind="pool") for item_id, name in
            (("p-1", "pool-1"), ("p-3", "pool-3"))]
    fake_ng.add("POST", "exporter/capacity", body=by_ids("oceanstor", "pool", "p-1", "p-3"),
                response=answer(NOT_DUE[0], NOT_DUE[2]))
    outcome = run({"subject": {"object_refs": refs}, "within_days": 7})
    [claim] = compose({"kind": "ranking", "result_refs": [outcome.answer.refs_out.result_ref]})
    assert claim["verification"]["passed"], claim["text"]
    assert claim["text"].startswith("None of the 2 Pools with a forecast reaches 100 % within 7 days.")


def test_the_turn_for_pools_full_within_days_when_none_is_due_ends_in_the_ranking(turn, world, fake_ng):
    # 'which oceanstor pools will be full within 30 days?' over pools that all have a forecast
    pools(fake_ng, *NOT_DUE)
    drafts = {"claims": [{"kind": "ranking", "result_refs": ["r_1"]}],
              "asked": [{"form": "which", "about": [], "quantity": "pools full within 30 days"}], "language": "en"}
    message, _ = turn("which oceanstor pools will be full within 30 days?", [
        tool_calls(("capacity_forecast", {**OCEANSTOR_POOLS, "within_days": 30})),
        tool_calls(("compose_answer", drafts)), tool_calls(("compose_answer", drafts))])
    assert not schemas.errors(message, "message")
    [claim] = message["claims"]
    assert claim["kind"] == "ranking" and claim["verification"]["passed"], claim["text"]
    assert "None of the 3 Pools with a forecast reaches 100 % within 30 days." in claim["text"]


def test_counterexample_ng_returning_no_row_is_never_said_as_none_due(run, estate, fake_ng, compose):
    pools(fake_ng)
    outcome = run({**OCEANSTOR_POOLS, "within_days": 30})
    [claim] = compose({"kind": "ranking", "result_refs": [outcome.answer.refs_out.result_ref]})
    assert claim["kind"] == "unavailable" and not claim["verification"]["passed"]
    assert "None of the" not in claim["text"] and "within 30 days" not in claim["text"]
    assert not any("a ranking over this result says so" in note for note in outcome.answer.notes)
