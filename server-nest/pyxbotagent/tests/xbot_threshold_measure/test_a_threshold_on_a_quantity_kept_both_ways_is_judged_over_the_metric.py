"""A threshold on a quantity NG keeps both as a sparsely filled property and as a metric is judged over the metric."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.testing import SAMPLE_NOW_MS, tool_ctx
from pyxbotagent.tools import identity

from .conftest import (AGGREGATE_PATH, CONFIGURATION, LATEST, PLATFORMS, POOLS, POOLS_SCOPE, SAMPLED_ISO, TIB,
                       USED_PERCENT, column, metric_ref, pool, table_of)

ASKED = {"en": "Are any storage pools more than 70% full?", "cs": "Které pooly jsou plné víc než ze 70 %?"}
OVER_70 = {"key": USED_PERCENT, "op": "gt", "value": 70}
MEASURED = [one for one in POOLS if one[4] is not None]
PASSED = sorted((one for one in MEASURED if one[4] > 70), key=lambda one: -one[4])


def _latest(estate, rows: list[tuple], *, threshold: float | None = None, without_value: int = 0) -> None:
    """NG's newest Capacity Used % of the pools over their scope, read by family, optionally above a threshold."""
    start = SAMPLE_NOW_MS - 3_600_000
    body: dict[str, Any] = {"values": "last", "metric_family": "utilization", "unit": "percent",
                            "scope": POOLS_SCOPE, "start": start, "end": SAMPLE_NOW_MS}
    if threshold is not None:
        body["metricFilter"] = {"operator": "gt", "value": threshold, "statistic": "last", "unit": "percent"}
    items = [{"item_id": item_id, "label": name, "hw_type": platform, "subsystem": "pool", "parent": device,
              "contributed_key": USED_PERCENT, "unit": "percent", "unit_shortcut": "%", "value": value}
             for item_id, name, platform, device, value, _snapshot in rows]
    coverage = [{"platform": platform, "items_count": sum(1 for one in POOLS if one[2] == platform),
                 **({"key": USED_PERCENT} if any(one[2] == platform for one in MEASURED) else {"reason": "no_family"})}
                for platform in dict.fromkeys(one[2] for one in POOLS)]
    metadata: dict[str, Any] = {"total": len(items), "returned": len(items), "interval": 1,
                                "metric_family": "utilization", "unit": "percent", "coverage": coverage,
                                "windows": [{"label": "custom", "start": start // 1000, "end": SAMPLE_NOW_MS // 1000}]}
    if threshold is not None:
        metadata["filter"] = {"statistic": "last", "operator": "gt", "value": threshold,
                              "evaluated": len(MEASURED) - without_value, "passed": len(items),
                              "no_data": without_value, "resolution_minutes": 5}
    estate.ng.add("POST", AGGREGATE_PATH, body=body, response={"metadata": metadata, "items": items})
    estate.ng.add("POST", AGGREGATE_PATH,
                  body={"uuids": [one["item_id"] for one in items], "metric": [USED_PERCENT], "values": "last",
                        "start": start, "end": SAMPLE_NOW_MS},
                  response={"metadata": {"total": len(items), "interval": 1},
                            "items": [{**one, "metric": f"{USED_PERCENT} [%]",
                                       "timeseries": {SAMPLED_ISO: one["value"]}} for one in items]})


def _the_turn_before(bench, estate, sentence: str, platform: str | None = None) -> tuple[str, str, Any]:
    """The .40 turn up to its narrowing: the pools listed, capacity offered, Capacity Used % read for the set."""
    estate.architecture()
    ids = estate.listing(platform)
    listed = bench.run("list_objects", {"scope": POOLS_SCOPE if platform is None else {"platform": platform,
                                                                                      "kind": "pool"}},
                       sentence=sentence)
    selection = listed.refs_out.selection_ref
    offer = bench.run("capabilities", {"scope": {"kind": "pool"}, "query": "capacity"}, sentence=sentence)
    used = metric_ref(offer, bench.store, bench.ctx, USED_PERCENT)
    if platform is None:
        _latest(estate, MEASURED)
        read = bench.run("read_metrics", {"subject": {"selection_ref": selection}, "measure_ref": used,
                                          "period": LATEST}, sentence=sentence)
        assert read.summary["objects"]["with_value"] == len(MEASURED)
    estate.configuration(ids, USED_PERCENT)
    return selection, used, offer


@pytest.mark.parametrize("language", ["en", "cs"])
def test_the_pools_threshold_replayed_is_refused_over_the_sparse_property_and_named_as_the_metric_filter(
        bench, estate, language):
    selection, used, _offer = _the_turn_before(bench, estate, ASKED[language])

    narrowed = bench.call("narrow_selection", {"selection_ref": selection, "conditions": [OVER_70]},
                          sentence=ASKED[language])

    assert not narrowed.ok
    refusal = narrowed.refusal
    assert refusal.code == "unsupported"
    detail = refusal.detail
    assert (detail["members"], detail["property_filled"], detail["metric_kept"]) == (len(POOLS), 4, 7)
    assert detail["only_as_property"] == 1 and detail["measure_ref"] == used
    step = detail["next_step"]
    assert f"read_metrics with subject selection_ref {selection}, measure_ref {used}, period latest" in step
    assert "filter {op: gt, value: 70}" in step and "1 object of the set keeps it only as the property" in step
    assert "filled in for 4 of the 10 objects" in refusal.message and "kept for 7 of them" in refusal.message
    assert used not in refusal.message and selection not in refusal.message


def test_the_capacity_offer_says_a_threshold_on_a_key_kept_both_ways_is_the_metric_filter(bench, estate):
    _selection, _used, offer = _the_turn_before(bench, estate, ASKED["en"])

    assert USED_PERCENT in offer.summary["offered_as_metric"]
    said = " ".join(offer.notes)
    assert "test a threshold on it with read_metrics' filter, never by narrowing on the property" in said


@pytest.mark.parametrize("language", ["en", "cs"])
def test_the_metric_filter_named_by_the_refusal_keeps_every_pool_above_70_and_says_which_were_not_measured(
        bench, estate, language):
    selection, used, _offer = _the_turn_before(bench, estate, ASKED[language])
    narrowed = bench.call("narrow_selection", {"selection_ref": selection, "conditions": [OVER_70]},
                          sentence=ASKED[language])
    assert not narrowed.ok and used in narrowed.refusal.detail["next_step"]

    _latest(estate, PASSED, threshold=70)
    read = bench.run("read_metrics", {"subject": {"selection_ref": selection}, "measure_ref": used, "period": LATEST,
                                      "filter": {"op": "gt", "value": 70}}, sentence=ASKED[language])
    message = bench.compose({"kind": "count", "result_refs": [read.refs_out.result_ref]},
                            asked=[{"form": "which", "about": [selection]}])

    assert read.summary["judged"]["passed"] == 3 and read.summary["judged"]["not_passed"] == len(MEASURED) - 3
    [claim] = message["claims"]
    assert claim["verification"]["passed"], claim
    assert claim["count"] == len(PASSED) == 3
    # the condition is said, and the pools NG keeps no such metric for are never counted as not passing
    assert "Capacity Used above 70 %" in claim["text"] and claim["text"].startswith("At least 3")
    table = table_of(message)
    assert "Capacity Used above 70 %" in table["title"]
    assert [cell["text"] for cell in column(table, "name")] == [one[1] for one in PASSED]
    assert any("3PAR and Cohesity were not measured" in badge["text"] for badge in table["badges"])


def _over_70_by_the_metric(bench, estate, language: str, *, without_value: int = 0):
    """The replayed turn after the refusal: the metric filter it names, and the count drafted over that read."""
    selection, used, _offer = _the_turn_before(bench, estate, ASKED[language])
    narrowed = bench.call("narrow_selection", {"selection_ref": selection, "conditions": [OVER_70]},
                          sentence=ASKED[language])
    assert not narrowed.ok and used in narrowed.refusal.detail["next_step"]
    _latest(estate, PASSED, threshold=70, without_value=without_value)
    read = bench.run("read_metrics", {"subject": {"selection_ref": selection}, "measure_ref": used, "period": LATEST,
                                      "filter": {"op": "gt", "value": 70}}, sentence=ASKED[language])
    message = bench.compose({"kind": "count", "result_refs": [read.refs_out.result_ref]},
                            asked=[{"form": "which", "about": [selection]}])
    [claim] = message["claims"]
    assert claim["verification"]["passed"], claim
    return read, claim


@pytest.mark.parametrize("language", ["en", "cs"])
def test_the_pools_threshold_replayed_says_how_many_pools_could_not_be_checked(bench, estate, language):
    read, claim = _over_70_by_the_metric(bench, estate, language)

    unmeasured = len(POOLS) - len(MEASURED)
    assert read.summary["judged"] == {"set_size": len(POOLS), "passed": len(PASSED),
                                      "not_passed": len(MEASURED) - len(PASSED), "undecided": unmeasured}
    # the platforms NG did not read stay in coverage, never as pools NG read without a value
    assert read.coverage.items_dropped.no_data == 0
    assert claim["text"].startswith("At least 3 objects with latest Capacity Used above 70 %")
    assert f"; {unmeasured} more could not be checked." in claim["text"]
    assert "not every object could be checked" not in claim["text"]


def test_counterexample_a_pool_without_a_value_and_the_pools_never_read_are_each_counted_once(bench, estate):
    read, claim = _over_70_by_the_metric(bench, estate, "en", without_value=1)

    left = 1 + len(POOLS) - len(MEASURED)
    assert read.summary["judged"] == {"set_size": len(POOLS), "passed": len(PASSED),
                                      "not_passed": len(MEASURED) - 1 - len(PASSED), "undecided": left}
    assert read.coverage.items_dropped.no_data == 1
    assert f"; {left} more could not be checked." in claim["text"]


def test_counterexample_a_filter_ng_judged_over_every_member_says_the_count_without_a_rest(bench, estate):
    selection, free, refusal = _free_refused(bench, estate, {"key": "capacity_free", "op": "lt", "value": 5,
                                                             "unit": "TiB"}, "bytes")
    kept = _free_below(estate, 5 * TIB)
    read = bench.run("read_metrics", {"subject": {"selection_ref": selection}, "measure_ref": free, "period": LATEST,
                                      "filter": refusal.detail["filter"]}, sentence=UNDER_5_TIB)
    message = bench.compose({"kind": "count", "result_refs": [read.refs_out.result_ref]},
                            asked=[{"form": "which", "about": [selection]}])

    assert read.summary["judged"]["undecided"] == 0
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["text"].startswith(f"{len(kept)} ")
    assert "could not be checked" not in claim["text"]


def test_counterexample_a_quantity_kept_only_as_a_property_still_narrows_by_the_property(bench, estate):
    selection, _used, _offer = _the_turn_before(bench, estate, ASKED["en"], platform="cohesity")

    narrowed = bench.run("narrow_selection", {"selection_ref": selection, "conditions": [OVER_70]},
                         sentence=ASKED["en"])

    assert narrowed.summary["kept"] == 1 and narrowed.summary["undecided"] == 0
    assert [row["name"] for row in narrowed.rows] == ["Archive-Tier"]


def test_counterexample_a_word_condition_on_the_same_key_is_not_a_threshold(bench, estate):
    selection, _used, _offer = _the_turn_before(bench, estate, ASKED["en"], platform="vspg")

    narrowed = bench.run("narrow_selection", {"selection_ref": selection,
                                              "conditions": [{"key": USED_PERCENT, "op": "eq", "value": 71}]},
                         sentence="Which VSP-G pools have capacity used 71?")

    assert narrowed.summary["kept"] == 1


def test_a_threshold_on_a_key_kept_both_ways_names_the_offer_when_no_metric_ref_is_held(bench, estate, ctx, clock,
                                                                                        fake_ng):
    estate.architecture()
    ids = estate.listing("vspg")
    listed = bench.run("list_objects", {"scope": {"platform": "vspg", "kind": "pool"}}, sentence=ASKED["en"])
    for row in PLATFORMS:
        identity.ng_metadata(tool_ctx(call=ctx, clock=clock), fake_ng).view.metrics(row["hw_type"], "pool")
    estate.configuration(ids, USED_PERCENT)

    narrowed = bench.call("narrow_selection", {"selection_ref": listed.refs_out.selection_ref,
                                               "conditions": [OVER_70]}, sentence=ASKED["en"])

    assert not narrowed.ok and narrowed.refusal.code == "unsupported"
    detail = narrowed.refusal.detail
    assert "measure_ref" not in detail
    assert (detail["property_filled"], detail["metric_kept"], detail["only_as_property"]) == (3, 3, 0)
    assert "capabilities offers it for this set with kind_of metrics" in detail["next_step"]


UNDER_5_TIB = "Which VSP-G pools have less than 5 TiB free?"
#: NG's newest free capacity of the VSP-G pools, in bytes as NG keeps the metric
FREE_NOW = {"p-vsp-0": 3.7 * TIB, "p-vsp-1": 4.9 * TIB, "p-vsp-2": 8.2 * TIB}


def _free_configuration(estate, ids: list[str], unit: str) -> None:
    """The configuration snapshot of the free capacity, in TiB or in NG's base unit."""
    rows = [{"item_id": one, "label": pool(one)[1], "hw_type": "vspg", "subsystem": "pool", "parent": pool(one)[3],
             "configuration": {"capacity_free": {"value": FREE_NOW[one] / TIB if unit == "TiB" else FREE_NOW[one],
                                                 "unit": unit, "label": "Free capacity", "raw": "x"}}}
            for one in ids]
    estate.ng.add("POST", CONFIGURATION, body={"uuids": ids, "typed": True, "properties": ["capacity_free"]},
                  response=rows)


def _free_below(estate, threshold: float) -> list[str]:
    """NG's filter of the newest free capacity of the VSP-G pools below a threshold in bytes; the pools it keeps."""
    start = SAMPLE_NOW_MS - 3_600_000
    kept = [one for one, value in FREE_NOW.items() if value < threshold]
    items = [{"item_id": one, "label": pool(one)[1], "hw_type": "vspg", "subsystem": "pool", "parent": pool(one)[3],
              "unit": "bytes", "unit_shortcut": "B", "value": FREE_NOW[one]} for one in kept]
    estate.ng.add("POST", AGGREGATE_PATH,
                  body={"values": "last", "metric": ["capacity_free"],
                        "metricFilter": {"metric": "capacity_free", "operator": "lt", "statistic": "last",
                                         "value": threshold},
                        "scope": {"class": "storage", "kind": "pool", "platforms": ["vspg"]},
                        "start": start, "end": SAMPLE_NOW_MS},
                  response={"metadata": {"total": len(items), "returned": len(items), "interval": 1,
                                         "metric": ["capacity_free"],
                                         "coverage": [{"platform": "vspg", "key": "capacity_free",
                                                       "items_count": len(FREE_NOW)}],
                                         "filter": {"statistic": "last", "operator": "lt", "value": threshold,
                                                    "evaluated": len(FREE_NOW), "passed": len(items), "no_data": 0,
                                                    "resolution_minutes": 5},
                                         "windows": [{"label": "custom", "start": start // 1000,
                                                      "end": SAMPLE_NOW_MS // 1000}]},
                            "items": items})
    estate.ng.add("POST", AGGREGATE_PATH,
                  body={"uuids": kept, "metric": ["capacity_free"], "values": "last", "start": start,
                        "end": SAMPLE_NOW_MS},
                  response={"metadata": {"total": len(items), "interval": 1},
                            "items": [{**one, "metric": "capacity_free [B]",
                                       "timeseries": {SAMPLED_ISO: one["value"]}} for one in items]})
    return kept


def _free_refused(bench, estate, condition: dict[str, Any], unit: str):
    estate.architecture()
    ids = estate.listing("vspg")
    listed = bench.run("list_objects", {"scope": {"platform": "vspg", "kind": "pool"}}, sentence=UNDER_5_TIB)
    offer = bench.run("capabilities", {"scope": {"platform": "vspg", "kind": "pool"}, "query": "free"},
                      sentence=UNDER_5_TIB)
    _free_configuration(estate, ids, unit)
    narrowed = bench.call("narrow_selection", {"selection_ref": listed.refs_out.selection_ref,
                                               "conditions": [condition]}, sentence=UNDER_5_TIB)
    assert not narrowed.ok and narrowed.refusal.code == "unsupported"
    return listed.refs_out.selection_ref, metric_ref(offer, bench.store, bench.ctx, "capacity_free"), narrowed.refusal


@pytest.mark.parametrize(("condition", "unit"), [
    ({"key": "capacity_free", "op": "lt", "value": 5, "unit": "TiB"}, "TiB"),
    ({"key": "capacity_free", "op": "lt", "value": 5, "unit": "TiB"}, "bytes"),
    ({"key": "capacity_free", "op": "lt", "value": 5}, "TiB"),
])
def test_the_metric_filter_named_for_a_threshold_in_tib_keeps_the_pools_under_it(bench, estate, condition, unit):
    selection, free, refusal = _free_refused(bench, estate, condition, unit)

    detail = refusal.detail
    assert detail["threshold"] == {"op": "lt", "value": 5, "unit": "TiB"}
    # the threshold goes as said: read_metrics puts 5 TiB into the metric's bytes itself
    assert detail["filter"] == {"op": "lt", "value": 5, "unit": "TiB"} and detail["metric_unit"] == "bytes"
    assert "filter {op: lt, value: 5, unit: TiB}, as said (read_metrics puts it into the metric's own unit (B))" \
        in detail["next_step"]

    kept = _free_below(estate, 5 * TIB)
    read = bench.run("read_metrics", {"subject": {"selection_ref": selection}, "measure_ref": free, "period": LATEST,
                                      "filter": detail["filter"]}, sentence=UNDER_5_TIB)
    message = bench.compose({"kind": "count", "result_refs": [read.refs_out.result_ref]},
                            asked=[{"form": "which", "about": [selection]}])

    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["count"] == len(kept) == 2
    assert [cell["text"] for cell in column(table_of(message), "name")] == [pool(one)[1] for one in kept]


def test_counterexample_a_unit_that_does_not_step_to_the_metrics_unit_is_never_turned_into_a_number(bench, estate):
    _selection, _free, refusal = _free_refused(bench, estate, {"key": "capacity_free", "op": "lt", "value": 5,
                                                               "unit": "GHz"}, "bytes")

    detail = refusal.detail
    assert "filter" not in detail and detail["threshold"] == {"op": "lt", "value": 5, "unit": "GHz"}
    assert "filter op lt with 5 GHz put into the metric's own unit (B)" in detail["next_step"]
