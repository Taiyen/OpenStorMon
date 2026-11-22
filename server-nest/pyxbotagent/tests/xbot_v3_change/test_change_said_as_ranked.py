"""A ranking by change says ties at the precision shown, one place in the singular, and why nothing could be ranked."""

from __future__ import annotations

from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef

from .test_ranking_by_change import (AGGREGATE, GIB, LAST_WEEK, UNITY_BODY, _answer, _pool, _ranking, _read,
                                     _unity)

BY_CHANGE = {"by": "change", "direction": "desc", "limit": 1}


def test_a_tie_at_the_precision_said_is_said_at_the_cut_in_the_singular(store, ctx, clock, fake_ng):
    pools = [_pool("a", "unity", 15.3 * GIB, 10.1 * GIB), _pool("b", "unity", 8.4 * GIB, 3.2 * GIB),
             _pool("c", "unity", 2 * GIB, 1 * GIB)]
    used, answer = _unity(store, ctx, clock, fake_ng, pools, BY_CHANGE)

    assert answer.rows[0]["change"] != pools[1]["values"][0] - pools[1]["values"][1]
    assert answer.summary["ties_beyond"]["count"] == 1 and answer.summary["ties_beyond"]["at_least"] is False
    message = _ranking(store, ctx, clock, answer, used)
    [claim] = message["claims"]
    assert claim["text"].startswith("Top 1 pool by change of average Capacity used")
    assert "1. a +5.2 GiB; of 3." in claim["text"]
    notes = [badge["text"] for badge in message["blocks"][0]["badges"] if badge["kind"] == "note"]
    assert "Place 1 is shared: 1 more pool has the same +5.2 GiB (b on unity-array)." in notes


def test_counterexample_changes_apart_at_the_precision_said_keep_no_tie(store, ctx, clock, fake_ng):
    pools = [_pool("a", "unity", 15.3 * GIB, 10.1 * GIB), _pool("b", "unity", 8.5 * GIB, 3.2 * GIB)]
    used, answer = _unity(store, ctx, clock, fake_ng, pools, BY_CHANGE)

    assert [row["name"] for row in answer.rows] == ["b"] and "ties_beyond" not in answer.summary
    [claim] = _ranking(store, ctx, clock, answer, used)["claims"]
    assert "1. b +5.3 GiB; of 2." in claim["text"]


def test_when_no_pool_has_a_value_in_both_periods_the_answer_says_that_and_not_a_missing_sample(
        store, ctx, clock, fake_ng):
    pools = [_pool("a", "unity", 15 * GIB, None), _pool("b", "unity", None, 3 * GIB)]
    used, answer = _unity(store, ctx, clock, fake_ng, pools, BY_CHANGE)

    assert answer.rows == [] and answer.summary["ranked_by_change"]["without_both_periods"] == 2
    [claim] = _ranking(store, ctx, clock, answer, used)["claims"]
    assert claim["kind"] == "unavailable" and claim["verification"]["passed"] is False
    assert "no object has a change to rank: 2 have a value in only one of the two periods" in claim["text"]
    assert "a missing sample is not zero" not in claim["text"]


def test_a_percentage_ranked_by_its_change_in_percent_says_the_change_is_relative(store, ctx, clock, fake_ng):
    ref = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                     grain=Grain(class_="storage", platform="unity", kind="pool"), key="capacity_used",
                     unit="percent", label="Used", shortcut="%", direction="higher_is_worse", source="ng-metadata",
                     origin=MeasureOrigin(turn_seq=1, how="capabilities", phrase="used"))
    store.put_measure_ref(ctx, ref)
    pools = [{**_pool("a", "unity", 60.0, 40.0), "unit": "percent", "unit_shortcut": "%"},
             {**_pool("b", "unity", 90.0, 80.0), "unit": "percent", "unit_shortcut": "%"}]
    fake_ng.add("POST", AGGREGATE, body=UNITY_BODY, response=_answer(pools, metric=["capacity_used"]))

    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"scope": {"kind": "pool", "platform": "unity"}},
                                                 "measure_ref": ref.ref, "period": LAST_WEEK,
                                                 "compare_period": {"kind": "previous"},
                                                 "ordering": {"by": "change_percent", "direction": "desc",
                                                              "limit": 2}})

    assert outcome.ok, outcome.to_json()
    [claim] = _ranking(store, ctx, clock, outcome.answer, ref.ref)["claims"]
    assert claim["text"].startswith("Top 2 pools by relative change in percent of average ")
    assert "1. a +50 %; 2. b +12.5 %" in claim["text"]
