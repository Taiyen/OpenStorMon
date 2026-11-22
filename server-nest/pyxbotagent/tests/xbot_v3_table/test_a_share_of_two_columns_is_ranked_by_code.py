"""A share of two read columns is computed and ranked by code over the whole set, never by the model."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.compose import ComposeEnv, compose_answer
from pyxbotagent.testing import StaticCatalog

from .conftest import LAST_WEEK, Estate, call_with

#: Average rollbacks and commits per second of 13 PostgreSQL databases over a week, as NG holds them.
DATABASES = [
    ("pg-prod-payments", "payments", "pg-prod-01.corp.local", 16.652208436724568, 3025.8387096774227),
    ("pg-prod-analytics", "analytics_prod", "pg-prod-01.corp.local", 15.384466501240693, 2784.0011910669973),
    ("pg-prod-auth", "auth_service", "pg-prod-01.corp.local", 14.443275434243176, 2599.911042183621),
    ("pg-stg-auth", "auth_service", "pg-staging-01.corp.local", 8.751960297766743, 1445.8432009925557),
    ("pg-prod-inventory", "inventory", "pg-prod-01.corp.local", 7.998908188585608, 1300.5922580645156),
    ("pg-prod-logging", "logging", "pg-prod-01.corp.local", 7.736873449131511, 1247.7252605459055),
    ("pg-stg-payments", "payments", "pg-staging-01.corp.local", 6.774193548387094, 1056.3104218362275),
    ("pg-stg-analytics", "analytics_stg", "pg-staging-01.corp.local", 6.739751861042181, 1047.580024813895),
    ("pg-prod-config", "config_store", "pg-prod-01.corp.local", 3.1482878411910664, 336.122258064516),
    ("pg-sim-auth", "auth_service", "SIM - postgres", 3.147493796526054, 335.85602977667503),
    ("pg-sim-sandbox", "sandbox", "SIM - postgres", 2.918610421836228, 289.8177667493797),
    ("pg-stg-config", "config_store", "pg-staging-01.corp.local", 2.802183622828784, 263.4937965260547),
    ("pg-sim-experiments", "experiments", "SIM - postgres", 2.5, 236.0),
]
SCOPE = {"platform": "postgres", "kind": "db"}
SHARE = [{"op": "sum", "a": "column_1", "b": "column_2"}, {"op": "percent_of", "a": "column_1", "b": "derived_1"}]


def _estate(ng) -> Estate:
    return Estate(ng, class_="database", platform="postgres", kind="db",
                  members=[one[:3] for one in DATABASES],
                  metrics={"xactrollback": ("Rollbacks", "quantity", {one[0]: one[3] for one in DATABASES}),
                           "xactcommit": ("Commits", "quantity", {one[0]: one[4] for one in DATABASES})},
                  labels=("Database", "PostgreSQL", "Instance"))


def _share(item: tuple[Any, ...]) -> float:
    return item[3] / (item[3] + item[4]) * 100


def _night_reads(run) -> dict[str, str]:
    """The replayed reads in their order: two offers, a ranking by rollbacks and the commits of all."""
    rollback = run("capabilities", {"scope": SCOPE, "query": "rollback"}).refs_out.measure_refs[0].ref
    commit = run("capabilities", {"scope": SCOPE, "query": "commit"}).refs_out.measure_refs[0].ref
    ranked = run("read_metrics", {"subject": {"scope": SCOPE}, "measure_ref": rollback, "period": LAST_WEEK,
                                  "ordering": {"direction": "desc", "limit": 20}})
    run("read_metrics", {"subject": {"scope": SCOPE}, "measure_ref": commit, "period": LAST_WEEK})
    return {"rollback": rollback, "commit": commit, "selection": ranked.refs_out.selection_ref}


def _env(ctx, store, ng, clock, *refs: str, asked: list[dict[str, Any]] | None = None) -> ComposeEnv:
    return ComposeEnv(ctx=ctx, store=store, ng=ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                      fresh_results=set(refs), asked=asked)


def test_the_night_runs_reads_with_the_share_computed_rank_it_and_not_rollbacks(fake_ng, run, ctx, store, clock):
    estate = _estate(fake_ng)
    estate.ranked("xactrollback", direction="desc", limit=20)
    estate.measured("xactcommit")
    estate.table()
    held = _night_reads(run)
    answer = run("read_table", {"selection_ref": held["selection"], "columns": [[held["rollback"]], [held["commit"]]],
                                "period": LAST_WEEK, "values": "avg", "derived": SHARE,
                                "order_by": {"column": "derived_2", "direction": "desc", "limit": 13}})
    expected = sorted(DATABASES, key=_share, reverse=True)
    assert [row["name"] for row in answer.rows][:3] == [one[1] for one in expected[:3]]
    assert answer.rows[0]["parent"] == "pg-staging-01.corp.local"
    assert answer.rows[-1]["name"] == "payments" and answer.rows[-1]["parent"] == "pg-prod-01.corp.local"
    assert answer.rows[0]["derived_2"]["value"] == pytest.approx(_share(expected[0]))
    assert answer.rows[0]["derived_2"]["unit"] == "%"
    result = answer.refs_out.result_ref
    composed = compose_answer([{"kind": "ranking", "result_refs": [result], "top_n": 13}],
                              _env(ctx, store, fake_ng, clock, result))
    assert not composed.failed, composed.failed
    claim = composed.parts[0].claim
    assert claim["kind"] == "ranking" and claim["order"]["direction"] == "desc"
    assert claim["top"][0]["value"]["number"] == pytest.approx(_share(expected[0]))
    assert "1.05 %" in claim["text"] and "Rollbacks" in claim["text"] and "Commits" in claim["text"]
    assert claim["text"].index("config_store") < claim["text"].index("payments")


def test_a_count_drafted_over_a_top_n_the_code_cut_is_said_as_that_ranking(fake_ng, run, ctx, store, clock):
    # 9 Oct: "show me 8 servers with highest uptime" read the top 8 right and was refused as a count of a part
    estate = _estate(fake_ng)
    estate.ranked("xactrollback", direction="desc", limit=20)
    estate.measured("xactcommit")
    estate.table()
    held = _night_reads(run)
    answer = run("read_table", {"selection_ref": held["selection"], "columns": [[held["rollback"]], [held["commit"]]],
                                "period": LAST_WEEK, "values": "avg", "derived": SHARE,
                                "order_by": {"column": "derived_2", "direction": "desc", "limit": 5}})
    result = answer.refs_out.result_ref
    composed = compose_answer([{"kind": "count", "result_refs": [result], "note": "top 5 by rollback share"}],
                              _env(ctx, store, fake_ng, clock, result))
    assert not composed.failed, composed.failed
    [part] = composed.parts
    assert (part.claim["kind"], part.block, part.config["total_rows"]) == ("ranking", "table", 5)
    # beside a ranking of the same read it is not said twice
    both = compose_answer([{"kind": "ranking", "result_refs": [result], "top_n": 3}, {"kind": "count",
                                                                                     "result_refs": [result]}],
                          _env(ctx, store, fake_ng, clock, result))
    assert [part.claim["kind"] for part in both.parts] == ["ranking"] and not both.failed


def test_an_unordered_table_never_backs_a_ranking(fake_ng, run, ctx, store, clock):
    estate = _estate(fake_ng)
    estate.ranked("xactrollback", direction="desc", limit=20)
    estate.measured("xactcommit")
    estate.table()
    held = _night_reads(run)
    answer = run("read_table", {"selection_ref": held["selection"], "columns": [[held["rollback"]], [held["commit"]]],
                                "period": LAST_WEEK, "values": "avg"})
    result = answer.refs_out.result_ref
    composed = compose_answer([{"kind": "ranking", "result_refs": [result], "top_n": 13}],
                              _env(ctx, store, fake_ng, clock, result))
    assert composed.failed and not any(part.claim["kind"] == "ranking" for part in composed.parts)
    assert composed.parts[0].claim["verification"]["rule"] == "R-ORDER"


def test_the_whole_turn_ranks_by_the_computed_share(fake_ng, turn):
    estate = _estate(fake_ng)
    estate.ranked("xactrollback", direction="desc", limit=20)
    estate.measured("xactcommit")
    estate.table()
    refs: dict[str, str] = {}

    def keep(name: str, answer: dict[str, Any]) -> None:
        refs[name] = answer["refs_out"]["measure_refs"][0]["ref"] if name in ("m1", "m2") else (
            answer["refs_out"]["selection_ref"])

    steps = [
        tool_calls(("capabilities", {"scope": {"platform": "postgres", "kind": "database"}, "query": "rollback"})),
        tool_calls(("capabilities", {"scope": SCOPE, "query": "rollback"})),
        call_with("capabilities", lambda answer: (keep("m1", answer), {"scope": SCOPE, "query": "commit"})[1]),
        call_with("read_metrics", lambda answer: (keep("m2", answer), {
            "subject": {"scope": SCOPE}, "measure_ref": refs["m1"], "period": LAST_WEEK,
            "ordering": {"direction": "desc", "limit": 20}})[1]),
        call_with("read_metrics", lambda answer: (keep("s1", answer), {
            "subject": {"scope": SCOPE}, "measure_ref": refs["m2"], "period": LAST_WEEK})[1]),
        lambda request: tool_calls(("read_table", {
            "selection_ref": refs["s1"], "columns": [[refs["m1"]], [refs["m2"]]], "period": LAST_WEEK,
            "values": "avg", "derived": SHARE, "order_by": {"column": "derived_2", "direction": "desc", "limit": 13}})),
        call_with("compose_answer", lambda answer: {
            "claims": [{"kind": "ranking", "result_refs": [answer["refs_out"]["result_ref"]], "top_n": 13}],
            "asked": [{"form": "which", "about": [answer["refs_out"]["selection_ref"]],
                       "quantity": "rollback share"}], "language": "en"}),
    ]
    message, _model = turn("rank postgres databases by rollback share over the last 7 days", steps)
    ranking = [claim for claim in message["claims"] if claim["kind"] == "ranking"]
    assert ranking and ranking[0]["verification"]["passed"], message["claims"]
    text = ranking[0]["text"]
    assert text.index("config_store") < text.index("experiments") < text.index("payments")
