"""capacity_forecast ranks and filters XorMon's forecast by one level; the composer says the ranking as a prediction."""

from __future__ import annotations

import json
from copy import deepcopy

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.compose.sentences import moment
from pyxbotagent.core import schemas
from pyxbotagent.tools import identity
from tests.xbot_v3_forecast.forecastworld import answer, by_ids, by_scope, row
from pyxbotagent.testing.ng_rows import search_parents

POOLS_OF_THE_CLASS = [
    row("cp-1", "array_total", "Compellent01", "365+", "365+"),
    row("rb-1", "POOL", "Rubrik01", 0, 1),
    row("cp-2", "array_total", "Compellent02", None, None, reason="analyzer_empty"),
    row("os-1", "StoragePool_002", "OceanStor01", 150, 211),
    row("os-2", "StoragePool_001", "OceanStor01", "365+", "365+"),
    row("os-3", "StoragePool_003", "OceanStor01", "120", "300"),
]
#: Item, days to 90 %, days to 100 % and NG's reason when it gives no days; every row holds capacity values.
SIXTEEN = [("p-01", 200, 232, None), ("p-02", 20, 33, None), ("p-03", "365+", "365+", None), ("p-04", 40, 58, None),
           ("p-05", 80, 100, None), ("p-06", 70, 83, None), ("p-07", "365+", "365+", None), ("p-08", 75, 91, None),
           ("p-09", 300, 353, None), ("p-10", None, None, "analyzer_empty"), ("p-11", "365+", "365+", None),
           ("p-12", "41", "58", None), ("p-13", None, None, "no_total"), ("p-14", "365+", "365+", None),
           ("p-15", 2, 7, None), ("p-16", "365+", "365+", None)]
OCEANSTOR_POOLS = {"subject": {"scope": {"kind": "pool", "platform": "oceanstor"}}}


def sixteen(fake_ng, rows=SIXTEEN) -> None:
    fake_ng.add("POST", "exporter/capacity", body=by_scope("oceanstor", "pool"), response=answer(
        *(row(item_id, f"pool-{item_id}", "OceanStor01", to90, to100, reason=reason)
          for item_id, to90, to100, reason in rows)))


def ids_of(rows) -> list[str]:
    return [one["name"].removeprefix("pool-") for one in rows]


def passed(claim, kind="ranking"):
    assert claim["kind"] == kind and claim["verification"]["passed"], claim["text"]
    return claim


def test_the_pools_of_a_class_are_ranked_soonest_first_after_the_calls_the_model_made(turn, world, fake_ng):
    # the calls gpt-4.1 made for 'rank repositories and pools by days until full, soonest first'
    fake_ng.add("POST", "exporter/capacity", body=by_scope(None, "pool", "storage"),
                response=answer(*POOLS_OF_THE_CLASS))
    drafts = {"claims": [{"kind": "ranking", "result_refs": ["r_1"], "top_n": 22}],
              "asked": [{"form": "priority", "about": [], "quantity": "days until full"}], "language": "en"}
    message, _ = turn("rank repositories and pools by days until full, soonest first", [
        tool_calls(("capacity_forecast", {"subject": {"scope": {"class": "storage", "kind": "pool"}}})),
        tool_calls(("compose_answer", drafts)), tool_calls(("compose_answer", drafts))])
    assert not schemas.errors(message, "message")
    [claim] = message["claims"]
    passed(claim)
    assert [one["label"].split(" ")[0] for one in claim["top"]] == [
        "POOL", "StoragePool_002", "StoragePool_003", "array_total", "StoragePool_001"]
    assert [one["value"]["text"] for one in claim["top"]] == [
        "1 day", "211 days", "300 days", "more than 365 days", "more than 365 days"]
    assert claim["top"][3]["value"]["number"] is None and claim["of_total"] == 5
    assert claim["order"]["label"] == "soonest to reach 100 % first"
    text = claim["text"]
    assert "a prediction, not a measurement" in text.lower() and "read " in text
    assert "1 pool has no forecast" in text and "not ranked" in text
    assert "Compellent02" not in " ".join(one["label"] for one in claim["top"])


def test_which_are_full_within_days_after_a_one_object_draft_failed_is_one_ranking(turn, world, fake_ng):
    # as for 'which arrays are going to be full within 30 days?': the forecast draft gpt-4.1 sent, then a ranking
    fake_ng.add("POST", "exporter/capacity", body=by_scope(None, "pool", "storage"),
                response=answer(*POOLS_OF_THE_CLASS))
    asked = [{"form": "which", "about": [], "quantity": "pools that will be full within 30 days"}]
    first = {"claims": [{"kind": "forecast", "result_refs": ["r_1"], "note": "full within 30 days"}], "asked": asked,
             "language": "en"}
    then = {"claims": [{"kind": "ranking", "result_refs": ["r_1"]}], "asked": asked, "language": "en"}
    message, _ = turn("which pools are going to be full within 30 days?", [
        tool_calls(("capacity_forecast", {"subject": {"scope": {"class": "storage", "kind": "pool"}},
                                          "within_days": 30})),
        tool_calls(("compose_answer", first)), tool_calls(("compose_answer", then))])
    assert not schemas.errors(message, "message")
    [claim] = [one for one in message["claims"] if one["verification"]["passed"]]
    assert claim["kind"] == "ranking" and [one["label"] for one in claim["top"]] == ["POOL"]
    assert claim["narrowed"] == {"by": "within 30 days to 100 %", "asked": 5, "outside": 4}
    assert "Listed: those reaching 100 % within 30 days." in claim["text"]


def test_the_first_five_are_the_soonest_and_beyond_the_horizon_comes_after_every_number(run, estate, fake_ng):
    sixteen(fake_ng)
    outcome = run({**OCEANSTOR_POOLS, "ordering": {"direction": "asc", "limit": 5}})
    assert ids_of(outcome.answer.rows[:5]) == ["p-15", "p-02", "p-04", "p-12", "p-06"]
    everything = run(OCEANSTOR_POOLS).answer
    ranked = ids_of(everything.rows)
    assert ranked[:9] == ["p-15", "p-02", "p-04", "p-12", "p-06", "p-08", "p-05", "p-01", "p-09"]
    assert ranked[9:14] == ["p-03", "p-07", "p-11", "p-14", "p-16"]
    # rows without a forecast are listed apart, after the ranked ones, and counted with NG's reasons
    assert ranked[14:] == ["p-10", "p-13"]
    assert everything.summary["ranked"]["without_forecast"] == 2
    assert everything.summary["without_forecast_by_reason"] == {"analyzer_empty": 1, "no_total": 1}


def test_within_days_keeps_only_those_due_by_then_and_more_than_a_year_is_never_within(run, estate, fake_ng, stored):
    sixteen(fake_ng)
    within = run({**OCEANSTOR_POOLS, "within_days": 90}).answer
    assert ids_of(within.rows) == ["p-15", "p-02", "p-04", "p-12", "p-06", "p-10", "p-13"]
    result, _data = stored(within.refs_out.result_ref)
    assert (result.narrowed.asked, result.narrowed.outside) == (14, 9)
    assert "within 90 days" in result.narrowed.by
    year = run({**OCEANSTOR_POOLS, "within_days": 365}).answer
    assert ids_of(year.rows)[:9] == ["p-15", "p-02", "p-04", "p-12", "p-06", "p-08", "p-05", "p-01", "p-09"]
    assert not {"p-03", "p-07", "p-11", "p-14", "p-16"} & set(ids_of(year.rows))


def test_level_ninety_ranks_by_the_days_to_ninety_and_desc_puts_the_furthest_first(run, estate, fake_ng):
    rows = [("a", 50, 60, None), ("b", 10, 300, None), ("c", "365+", "365+", None)]
    sixteen(fake_ng, rows)
    assert ids_of(run(OCEANSTOR_POOLS).answer.rows) == ["a", "b", "c"]
    ninety = run({**OCEANSTOR_POOLS, "level": 90}).answer
    assert ids_of(ninety.rows) == ["b", "a", "c"] and ninety.summary["order"] == "soonest to reach 90 % first"
    furthest = run({**OCEANSTOR_POOLS, "ordering": {"direction": "desc", "limit": 3}}).answer
    assert ids_of(furthest.rows) == ["c", "b", "a"]


def test_a_level_ng_does_not_forecast_is_refused_before_ng_is_asked(run, estate, fake_ng):
    outcome = run({**OCEANSTOR_POOLS, "level": 80})
    assert outcome.refusal_code == "malformed_request"
    assert not [one for one in fake_ng.requests if one[1] == "exporter/capacity"]


def test_a_tie_at_the_cut_is_said_beside_the_ranking(run, estate, fake_ng, compose):
    sixteen(fake_ng)
    outcome = run({**OCEANSTOR_POOLS, "ordering": {"direction": "asc", "limit": 3}})
    assert ids_of(outcome.answer.rows[:3]) == ["p-15", "p-02", "p-04"]
    assert outcome.answer.summary["ties_beyond"]["count"] == 1
    [claim] = compose({"kind": "ranking", "result_refs": [outcome.answer.refs_out.result_ref], "top_n": 3})
    passed(claim)
    assert claim["ties"]["count"] == 1 and claim["ties"]["names"] == ["pool-p-12 on OceanStor01"]
    assert claim["of_total"] == 14
    # the same tie when the draft, not the read, makes the cut
    whole = run(OCEANSTOR_POOLS).answer.refs_out.result_ref
    [cut] = compose({"kind": "ranking", "result_refs": [whole], "top_n": 3})
    assert passed(cut)["ties"]["names"] == ["pool-p-12 on OceanStor01"] and cut["of_total"] == 14


def test_nothing_due_within_the_days_asked_is_said_as_none_never_as_safe(run, estate, fake_ng, compose, clock, ctx):
    sixteen(fake_ng)
    outcome = run({**OCEANSTOR_POOLS, "within_days": 5})
    [claim] = compose({"kind": "ranking", "result_refs": [outcome.answer.refs_out.result_ref]})
    passed(claim)
    text = claim["text"]
    assert claim["top"] == [] and "None of the 14 Pools with a forecast reaches 100 % within 5 days" in text
    assert f"read {moment(clock(), ctx.timezone)}" in text and "2 Pools have no forecast" in text
    for word in ("safe", "no capacity risk", "not filling"):
        assert word not in text.lower()


def test_a_ranking_over_a_forecast_says_the_level_the_read_date_and_the_prediction(run, estate, fake_ng, compose,
                                                                                   clock, ctx):
    sixteen(fake_ng)
    outcome = run({**OCEANSTOR_POOLS, "level": 90, "ordering": {"direction": "asc", "limit": 2}})
    [claim] = compose({"kind": "ranking", "result_refs": [outcome.answer.refs_out.result_ref]})
    text = passed(claim)["text"]
    assert [one["value"]["text"] for one in claim["top"]] == ["2 days", "20 days"]
    assert "90 %" in text and f"read {moment(clock(), ctx.timezone)}" in text and "prediction" in text


def test_days_ng_writes_as_text_are_said_as_days_in_a_single_forecast(run, estate, fake_ng, compose, put_object):
    ref = put_object("os-3", "StoragePool_003", platform="oceanstor", kind="pool")
    fake_ng.add("POST", "exporter/capacity", body=by_ids("oceanstor", "pool", "os-3"),
                response=answer(row("os-3", "StoragePool_003", "OceanStor01", "120", "300")))
    outcome = run({"subject": {"object_ref": ref}})
    [claim] = compose({"kind": "forecast", "result_refs": [outcome.answer.refs_out.result_ref],
                       "row": {"object_ref": ref}})
    text = passed(claim, "forecast")["text"]
    assert "120 days to 90 %" in text and "300 days to 100 %" in text


BLIND = {"values": {}, "reason": "no_total"}
DATASTORES = [row(f"ds-{n}", f"vmfs-prod-0{n}", "vCenter01", None, None, **BLIND) for n in (1, 2, 3)]


def test_a_kind_ng_gives_no_capacity_values_for_is_said_as_no_forecast_for_that_kind(run, estate, fake_ng, compose):
    fake_ng.add("POST", "exporter/capacity", body=by_scope("vmware", "datastore"), response=answer(*DATASTORES))
    outcome = run({"subject": {"scope": {"kind": "datastore", "platform": "vmware"}}})
    assert outcome.answer.summary["kinds_without_forecast"] == [
        {"platform": "vmware", "kind": "datastore", "objects": 3, "said": "VMware Datastores"}]
    assert any("no forecast for that kind" in note for note in outcome.answer.notes)
    [claim] = compose({"kind": "ranking", "result_refs": [outcome.answer.refs_out.result_ref], "top_n": 5})
    text = passed(claim)["text"]
    assert claim["top"] == [] and "XorMon gives no capacity forecast for VMware Datastores" in text
    assert "does not know its total capacity" not in text


def search_answer(*rows):
    return {"metadata": {"start": 0, "end": 199, "max": max(len(rows) - 1, 0), "page": 0}, "items": list(rows)}


def test_one_named_datastore_of_a_kind_without_values_says_ng_has_no_forecast_for_the_kind(turn, world, fake_ng):
    # the calls gpt-4.1 made for 'when will vmfs-prod-03 run out of space?' after the name was settled
    hit = {"item_id": "ds-3", "label": "vmfs-prod-03", "hw_type": "vmware", "subsystem": "datastore",
           "class": "virtualization", **search_parents("vCenter01", "vc-1")}
    fake_ng.add("GET", "architecture/search", params={"search": "vmfs-prod-03", "limit": identity.SEARCH_READ},
                response=search_answer(hit))
    fake_ng.add("POST", "exporter/capacity", body=by_ids("vmware", "datastore", "ds-3"),
                response=answer(DATASTORES[2]))
    fake_ng.add("POST", "exporter/capacity", body=by_scope("vmware", "datastore"), response=answer(*DATASTORES))
    drafts = {"claims": [{"kind": "absence", "result_refs": ["r_2"], "subject": {"object_refs": ["o_1"]}}],
              "asked": [{"form": "forecast", "about": ["o_1"]}], "language": "en"}
    message, _ = turn("when will vmfs-prod-03 run out of space?", [
        tool_calls(("search_objects", {"query": "vmfs-prod-03"})),
        tool_calls(("capacity_forecast", {"subject": {"object_ref": "o_1"}})),
        tool_calls(("compose_answer", drafts)), tool_calls(("compose_answer", drafts))])
    texts = " ".join(claim["text"] for claim in message["claims"])
    assert "XorMon gives no capacity forecast for VMware Datastores" in texts, texts
    assert "none of the 3" in texts


def test_counterexample_one_pool_without_values_beside_pools_with_them_is_said_about_that_pool(run, estate, fake_ng,
                                                                                              compose, put_object):
    ref = put_object("os-9", "StoragePool_009", platform="oceanstor", kind="pool")
    fake_ng.add("POST", "exporter/capacity", body=by_ids("oceanstor", "pool", "os-9"),
                response=answer(row("os-9", "StoragePool_009", "OceanStor01", None, None, **BLIND)))
    fake_ng.add("POST", "exporter/capacity", body=by_scope("oceanstor", "pool"), response=answer(
        row("os-1", "StoragePool_002", "OceanStor01", 150, 211),
        row("os-9", "StoragePool_009", "OceanStor01", None, None, **BLIND)))
    outcome = run({"subject": {"object_ref": ref}})
    assert "kinds_without_forecast" not in outcome.answer.summary
    [claim] = compose({"kind": "absence", "result_refs": [outcome.answer.refs_out.result_ref],
                       "subject": {"object_refs": [ref], "selection_ref": None}})
    assert passed(claim, "absence")["text"].startswith("XorMon has no capacity values for StoragePool_009")
    assert "for that kind" not in claim["text"] and "Pools" not in claim["text"]


def test_counterexample_a_whole_kind_ng_could_not_read_says_nothing_of_the_kind(run, estate, fake_ng, put_object):
    ref = put_object("ds-3", "vmfs-prod-03", platform="vmware", kind="datastore")
    fake_ng.add("POST", "exporter/capacity", body=by_ids("vmware", "datastore", "ds-3"),
                response=answer(DATASTORES[2]))
    fake_ng.add("POST", "exporter/capacity", body=by_scope("vmware", "datastore"), error={"status": 500})
    outcome = run({"subject": {"object_ref": ref}})
    assert outcome.ok and "kinds_without_forecast" not in outcome.answer.summary


def test_the_new_choices_keep_the_forecast_tool_small_in_the_first_request():
    from pyxbotagent.agent import prompt
    from pyxbotagent.agent.prompt import offered_tools, tool_schemas
    from pyxbotagent.agent.runner import default_registry
    from pyxbotagent.core.tokens import estimate_tokens

    registry = default_registry()
    [tool] = [one for one in tool_schemas(registry, offered_tools(registry))
              if one.get("function", one).get("name") == "capacity_forecast"]
    lean = deepcopy(tool)
    for key in ("ordering", "level", "within_days"):
        lean.get("function", lean)["parameters"]["properties"].pop(key)
    # the three choices as the provider receives them, Ordering inlined; measured 167
    assert estimate_tokens(json.dumps(tool)) - estimate_tokens(json.dumps(lean)) <= 170
    assert "ranking" in schemas.tool_signatures()["capacity_forecast"]["x-claims"]
    assert estimate_tokens(prompt.TOOL_PURPOSES["capacity_forecast"]) <= 50
