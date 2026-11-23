"""A named object that within_days or the limit leaves out of the listing is still said by NG's forecast for it."""

from __future__ import annotations

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core import schemas
from pyxbotagent.tools import identity
from tests.xbot_v3_forecast.forecastworld import answer, by_ids, by_scope, row
from tests.xbot_v3_forecast.test_forecast_ranking import search_answer
from pyxbotagent.testing.ng_rows import search_parents

#: Days to 90 % and to 100 %: one pool due within 30 days, one later, one beyond NG's horizon.
DUE = row("p-1", "pool-1", "OceanStor01", 10, 20)
LATER = row("p-2", "pool-2", "OceanStor01", 40, 60)
BEYOND = row("p-3", "pool-3", "OceanStor01", "365+", "365+")


def named(put_object, *numbers: int) -> list[str]:
    return [put_object(f"p-{n}", f"pool-{n}", platform="oceanstor", kind="pool") for n in numbers]


def capacity(fake_ng, *rows) -> None:
    fake_ng.add("POST", "exporter/capacity", body=by_ids("oceanstor", "pool", *(one["item_id"] for one in rows)),
                response=answer(*rows))


def forecast_of(compose, result_ref: str, ref: str) -> dict:
    [claim] = compose({"kind": "forecast", "result_refs": [result_ref],
                       "subject": {"object_refs": [ref], "selection_ref": None}})
    assert claim["kind"] == "forecast" and claim["verification"]["passed"], claim["text"]
    assert "holds nothing" not in claim["text"]
    return claim


def test_a_named_pool_beyond_the_days_asked_is_said_by_its_days_and_as_not_due(run, estate, fake_ng, compose,
                                                                               put_object):
    [ref] = named(put_object, 2)
    capacity(fake_ng, LATER)
    outcome = run({"subject": {"object_ref": ref}, "within_days": 30})
    [kept] = outcome.answer.rows
    assert kept["object_ref"] == ref and kept["outside"] == "within 30 days to 100 %"
    assert outcome.answer.narrowed.outside == 1
    text = forecast_of(compose, outcome.answer.refs_out.result_ref, ref)["text"]
    assert "40 days to 90 %, 60 days to 100 %" in text
    assert "does not reach 100 % within 30 days" in text


def test_beside_a_named_pool_that_is_due_both_are_said_and_only_the_due_one_is_ranked(run, estate, fake_ng,
                                                                                      compose, put_object):
    refs = named(put_object, 1, 2)
    capacity(fake_ng, DUE, LATER)
    outcome = run({"subject": {"object_refs": refs}, "within_days": 30})
    assert [(one["name"], one.get("outside")) for one in outcome.answer.rows] == [
        ("pool-1", None), ("pool-2", "within 30 days to 100 %")]
    result_ref = outcome.answer.refs_out.result_ref
    [ranking] = compose({"kind": "ranking", "result_refs": [result_ref]})
    assert ranking["verification"]["passed"] and [one["object_ref"] for one in ranking["top"]] == [refs[0]]
    assert "pool-2" not in ranking["text"]
    # the absence gpt-4.1 drafts over both named pools is said as each one's forecast
    claims = compose({"kind": "absence", "result_refs": [result_ref],
                      "subject": {"object_refs": refs, "selection_ref": None}})
    assert [claim["kind"] for claim in claims] == ["forecast", "forecast"]
    assert all(claim["verification"]["passed"] for claim in claims)
    assert "reaches 100 % within 30 days" in claims[0]["text"]
    assert "60 days to 100 %" in claims[1]["text"] and "does not reach 100 % within 30 days" in claims[1]["text"]


def test_a_named_pool_past_the_limit_is_said_by_its_forecast(run, estate, fake_ng, compose, put_object):
    refs = named(put_object, 1, 2)
    capacity(fake_ng, DUE, LATER)
    outcome = run({"subject": {"object_refs": refs}, "ordering": {"direction": "asc", "limit": 1}})
    assert [(one["name"], one.get("outside")) for one in outcome.answer.rows] == [
        ("pool-1", None), ("pool-2", "the 1 soonest to reach 100 % first")]
    result_ref = outcome.answer.refs_out.result_ref
    text = forecast_of(compose, result_ref, refs[1])["text"]
    assert "40 days to 90 %, 60 days to 100 %" in text and "within" not in text
    [ranking] = compose({"kind": "ranking", "result_refs": [result_ref]})
    assert [one["object_ref"] for one in ranking["top"]] == [refs[0]] and "ties" not in ranking


def test_a_named_pool_beyond_ngs_horizon_is_never_said_as_due(run, estate, fake_ng, compose, put_object):
    [ref] = named(put_object, 3)
    capacity(fake_ng, BEYOND)
    outcome = run({"subject": {"object_ref": ref}, "within_days": 365})
    text = forecast_of(compose, outcome.answer.refs_out.result_ref, ref)["text"]
    assert "more than 365 days to 100 %" in text and "does not reach 100 % within 365 days" in text


def test_the_level_asked_decides_whether_a_named_pool_is_due(run, estate, fake_ng, compose, put_object):
    [ref] = named(put_object, 2)
    capacity(fake_ng, LATER)
    ninety = run({"subject": {"object_ref": ref}, "within_days": 45, "level": 90}).answer
    assert "outside" not in ninety.rows[0]
    assert "reaches 90 % within 45 days" in forecast_of(compose, ninety.refs_out.result_ref, ref)["text"]
    hundred = run({"subject": {"object_ref": ref}, "within_days": 45}).answer
    assert hundred.rows[0]["outside"] == "within 45 days to 100 %"
    assert "does not reach 100 % within 45 days" in forecast_of(compose, hundred.refs_out.result_ref, ref)["text"]


def test_counterexample_a_forecast_read_without_days_asked_says_no_deadline(run, estate, fake_ng, compose,
                                                                           put_object):
    [ref] = named(put_object, 2)
    capacity(fake_ng, LATER)
    outcome = run({"subject": {"object_ref": ref}})
    assert "outside" not in outcome.answer.rows[0]
    assert "within" not in forecast_of(compose, outcome.answer.refs_out.result_ref, ref)["text"]


def test_counterexample_a_scope_read_keeps_its_cut(run, estate, fake_ng, put_object):
    named(put_object, 2)
    fake_ng.add("POST", "exporter/capacity", body=by_scope("oceanstor", "pool"), response=answer(DUE, LATER, BEYOND))
    outcome = run({"subject": {"scope": {"kind": "pool", "platform": "oceanstor"}}, "within_days": 30})
    assert [one["name"] for one in outcome.answer.rows] == ["pool-1"]
    assert "named_outside" not in outcome.answer.summary["ranked"]


def test_the_turn_over_two_named_pools_read_with_a_limit_says_the_one_past_it(turn, world, fake_ng):
    # two names settled, the read cut to the soonest one, then a ranking and a forecast for the other
    for number in (1, 2):
        hit = {"item_id": f"p-{number}", "label": f"pool-{number}", "hw_type": "oceanstor", "subsystem": "pool",
               "class": "storage", **search_parents("OceanStor01", "os-a")}
        fake_ng.add("GET", "architecture/search", params={"search": hit["label"], "limit": identity.SEARCH_READ},
                    response=search_answer(hit))
    capacity(fake_ng, DUE, LATER)
    drafts = {"claims": [{"kind": "ranking", "result_refs": ["r_3"]},
                         {"kind": "forecast", "result_refs": ["r_3"], "subject": {"object_refs": ["o_2"]}}],
              "asked": [{"form": "forecast", "about": ["o_1", "o_2"]}], "language": "en"}
    message, _ = turn("which of pool-1 and pool-2 fills first?", [
        tool_calls(("search_objects", {"query": "pool-1"}), ("search_objects", {"query": "pool-2"})),
        tool_calls(("capacity_forecast", {"subject": {"object_refs": ["o_1", "o_2"]},
                                          "ordering": {"direction": "asc", "limit": 1}})),
        tool_calls(("compose_answer", drafts)), tool_calls(("compose_answer", drafts))])
    assert not schemas.errors(message, "message")
    ranking, forecast = message["claims"]
    assert ranking["kind"] == "ranking" and [one["object_ref"] for one in ranking["top"]] == ["o_1"]
    assert forecast["kind"] == "forecast" and forecast["verification"]["passed"], forecast["text"]
    assert "60 days to 100 %" in forecast["text"]
