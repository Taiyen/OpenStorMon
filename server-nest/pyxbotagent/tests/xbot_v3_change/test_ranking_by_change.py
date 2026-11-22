"""A ranking by change reads both periods of the whole set and ranks the change in code, never NG's level order."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import identity
from pyxbotagent.tools import measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.companions import MAX_RANKED, TIE_LOOK
from pyxbotagent.tools.registry import REGISTRY

NOW = SAMPLE_NOW_MS
DAY_MS = 86_400_000
TIB = 2 ** 40
GIB = 2 ** 30
AGGREGATE = "exporter/timeseries/aggregate"
LAST_WEEK = {"kind": "rolling", "rolling": "lastWeek"}
WEEK = {"start": (NOW - 7 * DAY_MS) // 1000, "end": NOW // 1000}
WEEK_BEFORE = {"start": (NOW - 14 * DAY_MS) // 1000, "end": (NOW - 7 * DAY_MS) // 1000}
SENTENCE = "top 5 pools by growth over the last week"
STORAGE = [{"class": "storage", "label": "Storage", "active": True}]
PLATFORMS = {"compellent": "Dell Compellent", "datadomain": "EMC Datadomain", "unity": "EMC Unity"}
USED = [{"metric": "capacity_used", "label": "Used", "shortcut": "B", "unit": "bytes", "family": "capacity_used",
         "grain_default": True}]


def _storage(fake_ng, ctx) -> None:
    fake_ng.add("GET", "architecture/classes", response=STORAGE)
    fake_ng.add("GET", "architecture/class/storage/hw_types",
                response=[{"hw_type": key, "label": label} for key, label in PLATFORMS.items()])
    for platform in PLATFORMS:
        base = f"architecture/class/storage/hw_type/{platform}"
        fake_ng.add("GET", f"{base}/subsystems", response=[{"subsystem": "pool", "label": "Pool"}])
        fake_ng.add("GET", f"{base}/subsystem/pool/metrics", response=USED)
    identity.ng_metadata(tool_ctx(call=ctx, catalog=StaticCatalog()), fake_ng)


def _used(store, ctx, platform: str = "compellent", *, family: str | None = "capacity_used") -> str:
    ref = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                     grain=Grain(class_="storage", platform=platform, kind="pool"), key="capacity_used",
                     family=family, unit="bytes", label="Used", shortcut="B", direction="higher_is_worse",
                     source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities", phrase="used"))
    store.put_measure_ref(ctx, ref)
    return ref.ref


def _pool(name: str, platform: str, later: float | None, earlier: float | None) -> dict[str, Any]:
    return {"item_id": f"{platform}-{name}", "label": name, "hw_type": platform, "subsystem": "pool",
            "parent": f"{platform}-array", "contributed_key": "capacity_used", "unit": "bytes", "unit_shortcut": "B",
            "values": [later, earlier]}


def _answer(items: list[dict[str, Any]], windows: tuple[dict[str, int], dict[str, int]] = (WEEK, WEEK_BEFORE),
            **said: Any) -> dict[str, Any]:
    counts: dict[str, int] = {}
    for one in items:
        counts[one["hw_type"]] = counts.get(one["hw_type"], 0) + 1
    return {"metadata": {"total": len(items), "returned": len(items), "interval": 60, **said,
                         "coverage": [{"platform": key, "key": "capacity_used", "items_count": count}
                                      for key, count in counts.items()],
                         "windows": [{"label": "a", **windows[0]}, {"label": "b", **windows[1]}]},
            "items": items}


def _read(store, ctx, clock, fake_ng, args: dict[str, Any], sentence: str = SENTENCE):
    outcome = REGISTRY.call("read_metrics", tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(),
                                                     clock=clock), store, fake_ng, args)
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    return outcome


def _ranking(store, ctx, clock, answer, measure_ref: str, top_n: int | None = None) -> dict[str, Any]:
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={answer.refs_out.result_ref})
    draft = {"kind": "ranking", "subject": {"object_refs": [], "selection_ref": answer.refs_out.selection_ref},
             "result_refs": [answer.refs_out.result_ref], "measure_ref": measure_ref}
    if top_n:
        draft["top_n"] = top_n
    message = build_message(compose_answer([draft], env), thread_id=ctx.thread_id, turn_seq=1, created_at=clock(),
                            trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    return message


def _posted(fake_ng) -> list[dict[str, Any]]:
    return [payload for method, path, payload in fake_ng.requests if method == "POST" and path == AGGREGATE]


#: NG answers in the order of the later week's level; the biggest pool shrinks and the true top grows from below.
POOLS = [_pool("dd-pool0", "datadomain", 573.3 * TIB, 573.4 * TIB),
         _pool("nl-pool", "unity", 167.1 * TIB, 167.16 * TIB),
         _pool("sas-pool", "unity", 95.3 * TIB, 95.28 * TIB),
         _pool("ssd-pool", "unity", 60.0 * TIB, 59.5 * TIB),
         _pool("array-total", "compellent", 40.0 * TIB, 33.0 * TIB),
         _pool("tier-2", "compellent", 20.0 * TIB, 19.8 * TIB),
         _pool("tier-3", "compellent", 5.0 * TIB, None)]
FAMILY_BODY = {"values": "avg", "metric_family": "capacity_used", "unit": "bytes",
               "scope": {"class": "storage", "kind": "pool"}, "windows": [WEEK, WEEK_BEFORE]}
#: The call of 'top 5 pools by growth over the last week', with the ordering by change.
REPLAYED = {"subject": {"scope": {"class": "storage", "kind": "pool"}}, "period": LAST_WEEK,
            "compare_period": {"kind": "previous"}, "ordering": {"by": "change", "direction": "desc", "limit": 5}}


def test_replay_top_five_pools_by_growth_ranks_the_change_over_the_whole_scope(store, ctx, clock, fake_ng):
    _storage(fake_ng, ctx)
    used = _used(store, ctx)
    fake_ng.add("POST", AGGREGATE, body=FAMILY_BODY, response=_answer(POOLS, metric_family="capacity_used",
                                                                      unit="bytes"))

    outcome = _read(store, ctx, clock, fake_ng, {**REPLAYED, "measure_ref": used})

    assert outcome.ok, outcome.to_json()
    [body] = _posted(fake_ng)
    assert "ordering" not in body and body["windows"] == [WEEK, WEEK_BEFORE]
    answer = outcome.answer
    assert [row["name"] for row in answer.rows] == ["array-total", "ssd-pool", "tier-2", "sas-pool", "nl-pool"]
    assert [row["direction"] for row in answer.rows] == ["up", "up", "up", "up", "down"]
    assert answer.narrowed.asked == 7 and answer.narrowed.outside == 2
    assert answer.summary["ranked_by_change"]["ranked"] == 6
    assert answer.summary["ranked_by_change"]["without_both_periods"] == 1
    data = store.read_result_data(ctx, answer.refs_out.result_ref)
    assert "dd-pool0" not in [row["name"] for row in data["rows"]]

    message = _ranking(store, ctx, clock, answer, used)
    [claim] = message["claims"]
    later, earlier = (one["label"] for one in answer.extras["windows"])
    text = claim["text"]
    assert text.startswith("Top 5 Pools by change of average Capacity used (highest change first), from ")
    assert text.index(earlier) < text.index(later) < text.index("1. array-total +7 TiB")
    assert "2. ssd-pool +512 GiB" in text and "5. nl-pool -61.4 GiB" in text and "; of 7." in text
    assert text.endswith("1 object has no value in one of the two periods and is not ranked.")
    assert claim["order"] == {"by": "change", "direction": "desc", "label": "highest change first"}
    assert [one["value"]["number"] for one in claim["top"]][0] == pytest.approx(7 * TIB)
    assert message["blocks"][0]["title"] == "Top 5 of 7 Pools by change of Capacity used"


def test_counterexample_ordering_by_value_still_lets_ng_rank_the_level(store, ctx, clock, fake_ng):
    _storage(fake_ng, ctx)
    used = _used(store, ctx)
    looked = {"direction": "desc", "limit": 5 + TIE_LOOK}
    fake_ng.add("POST", AGGREGATE, body={**FAMILY_BODY, "ordering": looked},
                response=_answer(POOLS, metric_family="capacity_used", unit="bytes"))

    outcome = _read(store, ctx, clock, fake_ng, {**REPLAYED, "measure_ref": used,
                                                 "ordering": {"direction": "desc", "limit": 5}})

    assert outcome.ok, outcome.to_json()
    assert _posted(fake_ng)[0]["ordering"] == looked
    assert [row["name"] for row in outcome.answer.rows] == ["dd-pool0", "nl-pool", "sas-pool", "ssd-pool",
                                                            "array-total"]
    assert "ranked_by_change" not in outcome.answer.summary
    [claim] = _ranking(store, ctx, clock, outcome.answer, used)["claims"]
    assert claim["order"]["by"] == "capacity_used" and "highest change" not in claim["text"]


UNITY_BODY = {"values": "avg", "metric": ["capacity_used"], "scope": {"kind": "pool", "platforms": ["unity"]},
              "windows": [WEEK, WEEK_BEFORE]}


def _unity(store, ctx, clock, fake_ng, pools: list[dict[str, Any]], ordering: dict[str, Any],
           compare: dict[str, Any] | None = None, body: dict[str, Any] | None = None,
           windows: tuple[dict[str, int], dict[str, int]] = (WEEK, WEEK_BEFORE), period: dict[str, Any] = LAST_WEEK,
           sentence: str = SENTENCE):
    used = _used(store, ctx, "unity", family=None)
    fake_ng.add("POST", AGGREGATE, body=body or UNITY_BODY, response=_answer(pools, windows, metric=["capacity_used"]))
    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"scope": {"kind": "pool", "platform": "unity"}},
                                                 "measure_ref": used, "period": period,
                                                 "compare_period": compare or {"kind": "previous"},
                                                 "ordering": ordering}, sentence)
    assert outcome.ok, outcome.to_json()
    return used, outcome.answer


def test_a_change_from_zero_gives_no_percent_and_is_said_apart_from_a_pool_missing_a_week(store, ctx, clock, fake_ng):
    pools = [_pool("new-pool", "unity", 10 * GIB, 0.0), _pool("b", "unity", 12 * GIB, 10 * GIB),
             _pool("c", "unity", 30 * GIB, 27 * GIB), _pool("d", "unity", 5 * GIB, None)]
    used, answer = _unity(store, ctx, clock, fake_ng, pools, {"by": "change_percent", "direction": "desc", "limit": 2})

    assert [row["name"] for row in answer.rows] == ["b", "c"]
    assert [round(row["change_percent"], 1) for row in answer.rows] == [20.0, 11.1]
    said = answer.summary["ranked_by_change"]
    assert (said["ranked"], said["from_zero"], said["without_both_periods"]) == (2, 1, 1)
    [claim] = _ranking(store, ctx, clock, answer, used)["claims"]
    assert "by change in percent of average Capacity used (highest change in percent first)" in claim["text"]
    assert "1. b +20 %; 2. c +11.1 %" in claim["text"]
    assert "1 object starts from 0 in the earlier period, which gives no change in percent; it is not ranked." \
        in claim["text"]
    assert "1 object has no value in one of the two periods and is not ranked." in claim["text"]


def test_a_tie_at_the_cut_is_said_and_never_as_at_least_since_every_row_was_ranked(store, ctx, clock, fake_ng):
    pools = [_pool("a", "unity", 15 * GIB, 10 * GIB), _pool("b", "unity", 8 * GIB, 5 * GIB),
             _pool("c", "unity", 23 * GIB, 20 * GIB), _pool("d", "unity", 2 * GIB, 1 * GIB)]
    used, answer = _unity(store, ctx, clock, fake_ng, pools, {"by": "change", "direction": "desc", "limit": 2})

    assert [row["name"] for row in answer.rows] == ["a", "b"]
    assert answer.summary["ties_beyond"]["count"] == 1 and answer.summary["ties_beyond"]["at_least"] is False
    message = _ranking(store, ctx, clock, answer, used)
    [claim] = message["claims"]
    assert claim["ties"]["count"] == 1 and claim["ties"]["at_least"] is False
    notes = [badge["text"] for badge in message["blocks"][0]["badges"] if badge["kind"] == "note"]
    assert "Place 2 is shared: 1 more pool has the same +3 GiB (c on unity-array)." in notes


def test_counterexample_no_equal_change_past_the_cut_keeps_no_tie(store, ctx, clock, fake_ng):
    pools = [_pool("a", "unity", 15 * GIB, 10 * GIB), _pool("b", "unity", 8 * GIB, 5 * GIB),
             _pool("c", "unity", 22 * GIB, 20 * GIB)]
    _used_ref, answer = _unity(store, ctx, clock, fake_ng, pools, {"by": "change", "direction": "desc", "limit": 2})
    assert "ties_beyond" not in answer.summary


def test_lowest_change_first_puts_the_largest_fall_first(store, ctx, clock, fake_ng):
    pools = [_pool("a", "unity", 15 * GIB, 10 * GIB), _pool("b", "unity", 4 * GIB, 9 * GIB),
             _pool("c", "unity", 20 * GIB, 21 * GIB)]
    used, answer = _unity(store, ctx, clock, fake_ng, pools, {"by": "change", "direction": "asc", "limit": 2})

    assert [row["name"] for row in answer.rows] == ["b", "c"]
    [claim] = _ranking(store, ctx, clock, answer, used)["claims"]
    assert "(lowest change first)" in claim["text"] and "1. b -5 GiB; 2. c -1 GiB" in claim["text"]


def test_growth_per_day_is_the_change_over_the_days_between_the_middles_of_the_two_weeks(store, ctx, clock, fake_ng):
    pools = [_pool("a", "unity", 17 * GIB, 10 * GIB), _pool("b", "unity", 24.5 * GIB, 21 * GIB)]
    used, answer = _unity(store, ctx, clock, fake_ng, pools, {"by": "change_per_day", "direction": "desc", "limit": 2})

    assert [row["change_per_day"] for row in answer.rows] == [GIB, 0.5 * GIB]
    assert answer.summary["ranked_by_change"]["days"] == 7
    [claim] = _ranking(store, ctx, clock, answer, used)["claims"]
    assert "per day is the change divided by the 7 days between the middles of the two periods" in claim["text"]
    assert "1. a +1 GiB per day; 2. b +512 MiB per day" in claim["text"]


def test_growth_per_day_from_the_start_to_the_end_of_a_week_divides_by_the_six_days_between_them(
        store, ctx, clock, fake_ng):
    last_day = {"start": (NOW - DAY_MS) // 1000, "end": NOW // 1000}
    first_day = {"start": (NOW - 7 * DAY_MS) // 1000, "end": (NOW - 6 * DAY_MS) // 1000}
    pools = [_pool("a", "unity", 16 * GIB, 10 * GIB)]
    used, answer = _unity(store, ctx, clock, fake_ng, pools, {"by": "change_per_day", "direction": "desc", "limit": 1},
                          compare={"kind": "start_to_end"}, windows=(last_day, first_day),
                          body={**UNITY_BODY, "windows": [last_day, first_day]})

    assert answer.rows[0]["change_per_day"] == GIB
    [claim] = _ranking(store, ctx, clock, answer, used)["claims"]
    assert "divided by the 6 days between the middles" in claim["text"] and "+1 GiB per day" in claim["text"]


@pytest.mark.parametrize("by", ["change", "change_percent", "change_per_day"])
def test_a_ranking_by_change_without_two_periods_is_refused_with_the_comparisons_it_takes(store, ctx, clock, fake_ng,
                                                                                         by):
    used = _used(store, ctx, "unity", family=None)
    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"scope": {"kind": "pool", "platform": "unity"}},
                                                 "measure_ref": used, "period": LAST_WEEK,
                                                 "ordering": {"by": by, "direction": "desc", "limit": 5}})
    assert outcome.refusal_code == "malformed_request" and fake_ng.requests == []
    assert "{kind: previous}" in outcome.refusal.message and "{kind: start_to_end}" in outcome.refusal.message
    assert len(outcome.refusal.detail["allowed"]) == 3


def test_a_set_larger_than_a_ranking_compares_is_refused_as_too_large(store, ctx, clock, fake_ng):
    pools = [_pool(f"p{n}", "unity", float(n), 1.0) for n in range(MAX_RANKED + 1)]
    used = _used(store, ctx, "unity", family=None)
    fake_ng.add("POST", AGGREGATE, body=UNITY_BODY, response=_answer(pools, metric=["capacity_used"]))
    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"scope": {"kind": "pool", "platform": "unity"}},
                                                 "measure_ref": used, "period": LAST_WEEK,
                                                 "compare_period": {"kind": "previous"},
                                                 "ordering": {"by": "change", "direction": "desc", "limit": 5}})
    assert outcome.refusal_code == "unsupported" and outcome.refusal.detail["objects"] == MAX_RANKED + 1


def test_a_czech_question_gets_the_same_ranking_and_the_same_claim(store, ctx, clock, fake_ng):
    pools = [_pool("a", "unity", 15 * GIB, 10 * GIB), _pool("b", "unity", 4 * GIB, 9 * GIB),
             _pool("c", "unity", 22 * GIB, 20 * GIB)]
    used, answer = _unity(store, ctx, clock, fake_ng, pools, {"by": "change", "direction": "desc", "limit": 2},
                          sentence="které 2 pooly za poslední týden nejvíc narostly?")
    assert [row["name"] for row in answer.rows] == ["a", "c"]
    [claim] = _ranking(store, ctx, clock, answer, used)["claims"]
    assert "1. a +5 GiB; 2. c +2 GiB" in claim["text"]


def test_the_ranking_by_change_keeps_the_ordering_small_in_the_first_request():
    from pyxbotagent.agent.prompt import offered_tools, tool_schemas
    from pyxbotagent.agent.runner import default_registry
    from pyxbotagent.core.tokens import estimate_tokens

    registry = default_registry()
    [tool] = [one for one in tool_schemas(registry, offered_tools(registry)) if one["name"] == "read_metrics"]
    ordering = tool["parameters"]["properties"]["ordering"]
    assert ordering["properties"]["by"]["enum"] == ["value", "change", "change_percent", "change_per_day"]
    assert estimate_tokens(json.dumps(ordering["properties"]["by"])) <= 60


def _alone(items: list[dict[str, Any]], window: dict[str, int]) -> dict[str, Any]:
    return {"metadata": {"total": len(items), "returned": len(items), "interval": 60,
                         "windows": [{"label": "custom", **window}]},
            "items": [{**one, "value": one["values"][0], "values": None} for one in items]}


def test_two_periods_answered_without_a_row_say_which_period_has_no_values(store, ctx, clock, fake_ng):
    # 4 Oct: the VMAX pools had Used this month, none in last month's first days; NG answered the pair with no
    # row and the answer said the pools had no Used this month
    _storage(fake_ng, ctx)
    used = _used(store, ctx)
    fake_ng.add("POST", AGGREGATE, body=FAMILY_BODY, response=_answer([], metric_family="capacity_used",
                                                                      unit="bytes"))
    alone = {key: value for key, value in FAMILY_BODY.items() if key != "windows"}
    fake_ng.add("POST", AGGREGATE, body={**alone, "start": WEEK["start"] * 1000, "end": WEEK["end"] * 1000},
                response=_alone(POOLS[:2], WEEK))
    fake_ng.add("POST", AGGREGATE, body={**alone, "start": WEEK_BEFORE["start"] * 1000,
                                         "end": WEEK_BEFORE["end"] * 1000}, response=_alone([], WEEK_BEFORE))

    outcome = _read(store, ctx, clock, fake_ng, {**REPLAYED, "measure_ref": used})

    assert not outcome.ok and outcome.refusal.code == "unsupported", outcome.to_json()
    message = outcome.refusal.message
    assert "so no change between the two periods can be computed" in message
    assert "has values for 2 of them" in message
    assert list(outcome.refusal.detail["values_in"].values()) == [2, 0]


def test_counterexample_two_periods_without_values_in_either_stay_ngs_empty_answer(store, ctx, clock, fake_ng):
    _storage(fake_ng, ctx)
    used = _used(store, ctx)
    fake_ng.add("POST", AGGREGATE, body=FAMILY_BODY, response=_answer([], metric_family="capacity_used",
                                                                      unit="bytes"))
    alone = {key: value for key, value in FAMILY_BODY.items() if key != "windows"}
    for window in (WEEK, WEEK_BEFORE):
        fake_ng.add("POST", AGGREGATE, body={**alone, "start": window["start"] * 1000, "end": window["end"] * 1000},
                    response=_alone([], window))
    outcome = _read(store, ctx, clock, fake_ng, {**REPLAYED, "measure_ref": used})
    assert outcome.ok and outcome.answer.empty is not None, outcome.to_json()
