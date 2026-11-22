"""A forecast read cut by within_days or a limit holds every row it read, so no answer says only what the cut kept."""

from __future__ import annotations

from pyxbotagent.adapters.scripted import tool_calls
from tests.xbot_v3_forecast.forecastworld import absence_then_count, answer, by_scope, row

OCEANSTOR_POOLS = {"subject": {"scope": {"kind": "pool", "platform": "oceanstor"}}}
#: One pool due within 30 days, one later, one beyond NG's horizon, two NG gives no forecast for.
ONE_DUE = [row("p-1", "pool-1", "OceanStor01", 10, 20), row("p-2", "pool-2", "OceanStor01", 40, 60),
           row("p-3", "pool-3", "OceanStor01", "365+", "365+"),
           *(row(f"p-{n}", f"pool-{n}", "OceanStor01", None, None, reason="analyzer_empty") for n in (4, 5))]
#: More rows than refs are made for: 13 with a forecast, none due within 30 days, and 12 without one.
MANY = ([row(f"p-{n:02}", f"pool-{n:02}", "OceanStor01", 100 + n, 200 + n) for n in range(13)]
        + [row(f"q-{n:02}", f"pool-q{n:02}", "OceanStor01", None, None, reason="analyzer_empty") for n in range(12)])
SENTENCE = "which oceanstor pools are going to be full within 30 days?"


def pools(fake_ng, *rows) -> None:
    fake_ng.add("POST", "exporter/capacity", body=by_scope("oceanstor", "pool"), response=answer(*rows))


def passed_texts(claims) -> list[str]:
    return [one["text"] for one in claims if one["verification"]["passed"]]


def test_the_rows_the_cut_leaves_out_are_held_after_the_listing_and_marked(run, estate, fake_ng, stored):
    pools(fake_ng, *ONE_DUE)
    outcome = run({**OCEANSTOR_POOLS, "within_days": 30})
    assert [one["name"] for one in outcome.answer.rows] == ["pool-1", "pool-4", "pool-5"]
    result, data = stored(outcome.answer.refs_out.result_ref)
    held = [(one["name"], one.get("outside")) for one in data["rows"]]
    assert held == [("pool-1", None), ("pool-4", None), ("pool-5", None),
                    ("pool-2", "within 30 days to 100 %"), ("pool-3", "within 30 days to 100 %")]
    assert result.row_count == 5 and (result.narrowed.asked, result.narrowed.outside) == (3, 2)
    assert all(one.get("object_ref") for one in data["rows"])
    assert any("also holds the 2 rows the cut leaves out" in note for note in outcome.answer.notes)


def test_an_absence_over_a_cut_that_keeps_one_due_pool_says_every_pool_read(turn, world, fake_ng):
    pools(fake_ng, *ONE_DUE)
    claims = absence_then_count(turn, SENTENCE, {**OCEANSTOR_POOLS, "within_days": 30})
    texts = passed_texts(claims)
    assert len(texts) == 5 and all(one["kind"] == "forecast" for one in claims), texts
    said = " ".join(texts)
    assert "pool-1 reaches 100 % within 30 days" in said
    assert "pool-2 does not reach 100 % within 30 days" in said and "60 days to 100 %" in said
    assert "pool-3 does not reach 100 % within 30 days" in said and "more than 365 days to 100 %" in said
    assert "no capacity forecast for pool-4" in said and "no capacity forecast for pool-5" in said


def test_beside_that_absence_the_ranking_still_lists_only_the_due_pool(run, estate, fake_ng, compose):
    pools(fake_ng, *ONE_DUE)
    outcome = run({**OCEANSTOR_POOLS, "within_days": 30})
    [ranking] = compose({"kind": "ranking", "result_refs": [outcome.answer.refs_out.result_ref]})
    assert ranking["verification"]["passed"] and [one["label"] for one in ranking["top"]] == ["pool-1"]
    assert "pool-2" not in ranking["text"] and "pool-3" not in ranking["text"]
    assert "2 Pools have no forecast and are not ranked" in ranking["text"]


def test_the_ranking_table_pages_only_the_listing(turn, world, fake_ng):
    pools(fake_ng, *ONE_DUE)
    drafts = {"claims": [{"kind": "ranking", "result_refs": ["r_1"]}],
              "asked": [{"form": "which", "about": [], "quantity": "pools full within 30 days"}], "language": "en"}
    message, _ = turn(SENTENCE, [tool_calls(("capacity_forecast", {**OCEANSTOR_POOLS, "within_days": 30})),
                                 tool_calls(("compose_answer", drafts)), tool_calls(("compose_answer", drafts))])
    [table] = [block for block in message["blocks"] if block["type"] == "table"]
    assert table["config"]["total_rows"] == 3 and table["config"]["data_ref"]["total"] == 3


def test_an_absence_over_a_limit_says_the_pools_past_it_by_their_days(turn, world, fake_ng):
    pools(fake_ng, *ONE_DUE)
    claims = absence_then_count(turn, "which oceanstor pool fills first?",
                                {**OCEANSTOR_POOLS, "ordering": {"direction": "asc", "limit": 1}})
    said = " ".join(passed_texts(claims))
    assert len(passed_texts(claims)) == 5, said
    assert "60 days to 100 %" in said and "more than 365 days to 100 %" in said and "within" not in said


def test_a_pool_the_cut_left_out_of_a_whole_kind_read_is_said_by_its_days(run, estate, fake_ng, compose):
    pools(fake_ng, *ONE_DUE)
    outcome = run({**OCEANSTOR_POOLS, "within_days": 30})
    refs = {one.name: one.ref for one in outcome.answer.refs_out.object_refs}
    [claim] = compose({"kind": "forecast", "result_refs": [outcome.answer.refs_out.result_ref],
                       "subject": {"object_refs": [refs["pool-2"]], "selection_ref": None}})
    assert claim["verification"]["passed"] and "holds nothing" not in claim["text"], claim["text"]
    assert "60 days to 100 %" in claim["text"] and "does not reach 100 % within 30 days" in claim["text"]


def test_more_pools_than_refs_with_none_due_are_never_said_as_only_those_without_a_forecast(turn, world, fake_ng):
    # the read of 13 devices with a forecast beyond 30 days and 12 without one, cut by within_days
    pools(fake_ng, *MANY)
    texts = passed_texts(absence_then_count(turn, SENTENCE, {**OCEANSTOR_POOLS, "within_days": 30}))
    assert not texts or any("with a forecast" in one for one in texts), texts


def test_counterexample_a_draft_by_position_points_at_the_row_listed_there(run, estate, fake_ng, compose):
    pools(fake_ng, *ONE_DUE)
    outcome = run({**OCEANSTOR_POOLS, "within_days": 30})
    result_ref = outcome.answer.refs_out.result_ref
    for position, listed in enumerate(outcome.answer.rows):
        [claim] = compose({"kind": "forecast", "result_refs": [result_ref], "row": {"position": position}})
        assert claim["verification"]["passed"] and claim["subject"]["object_refs"] == [listed["object_ref"]]


def test_counterexample_a_read_without_a_cut_holds_its_rows_unmarked(run, estate, fake_ng, stored):
    pools(fake_ng, *ONE_DUE)
    outcome = run(OCEANSTOR_POOLS)
    _result, data = stored(outcome.answer.refs_out.result_ref)
    assert [one["name"] for one in data["rows"]] == [one["name"] for one in outcome.answer.rows]
    assert not any("outside" in one for one in data["rows"])
