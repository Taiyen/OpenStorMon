"""A measure NG keeps both as a property and as a metric of a kind is offered for the whole kind as the metric."""

from __future__ import annotations

from pyxbotagent.testing import SAMPLE_NOW_MS

from .conftest import GIB, POOLS, POOLS_SCOPE, SAMPLED_AT, TIB, offered

POOLS_ASKED = "Give me a list of all storage pools with capacity (total, used, free)"
CAPACITY_KEYS = {"capacity_total", "capacity_used", "capacity_free"}


def _platforms_of(measures, kind: str, key: str) -> set[str]:
    return {platform for measure_kind, own, platforms in measures if (measure_kind, own) == (kind, key)
            for platform in platforms}


def test_the_pools_question_replayed_offers_capacity_as_metrics_although_properties_were_asked(run, estate, store,
                                                                                                 ctx):
    estate.architecture().pools()
    listed = run("list_objects", {"scope": POOLS_SCOPE}, sentence=POOLS_ASKED)
    assert listed.summary["count"] == len(POOLS)

    answer = run("capabilities", {"scope": POOLS_SCOPE, "kind_of": "properties", "query": "capacity"},
                 sentence=POOLS_ASKED)

    measures = offered(answer, store, ctx)
    assert answer.summary["metrics"] > 0
    for key in CAPACITY_KEYS:
        # never offered as a property on a platform that keeps the same key as a metric
        assert _platforms_of(measures, "property", key) <= {"3par"}
    assert _platforms_of(measures, "metric", "capacity_total") == {"eseries", "unity"}
    assert _platforms_of(measures, "metric", "capacity_used") == {"eseries", "unity"}
    assert _platforms_of(measures, "metric", "capacity_free") == {"3par", "eseries", "unity"}
    assert answer.summary["offered_as_metric"] == sorted(CAPACITY_KEYS)
    said = " ".join(answer.notes)
    assert "period latest" in said and "configuration snapshot" in said


def test_a_property_is_offered_only_where_the_kind_keeps_no_metric_of_its_key(run, estate, store, ctx):
    estate.architecture()
    answer = run("capabilities", {"scope": POOLS_SCOPE, "kind_of": "properties", "query": "capacity"},
                 sentence=POOLS_ASKED)
    measures = offered(answer, store, ctx)
    assert ("property", "capacity_total", ["3par"]) in measures
    assert ("metric", "capacity_allocated", ["3par"]) in measures


def test_the_default_offer_also_reads_a_key_kept_both_ways_as_the_metric(run, estate, store, ctx):
    estate.architecture()
    answer = run("capabilities", {"scope": POOLS_SCOPE, "query": "capacity"}, sentence=POOLS_ASKED)
    measures = offered(answer, store, ctx)
    for key in ("capacity_used", "capacity_free"):
        assert not _platforms_of(measures, "property", key)
    assert _platforms_of(measures, "property", "capacity_total") == {"3par"}
    assert answer.summary["offered_as_metric"] == sorted(CAPACITY_KEYS)


def test_a_word_that_names_only_the_property_of_a_metric_key_is_offered_the_metric(run, estate, store, ctx):
    renamed = {"eseries": [{"property_name": "capacity_total", "label": "Array size", "type": None, "unit": None}],
               "3par": [], "unity": []}
    estate.architecture(properties=renamed)
    answer = run("capabilities", {"scope": POOLS_SCOPE, "kind_of": "properties", "query": "array size"},
                 sentence="How big is each storage pool?")
    measures = offered(answer, store, ctx)
    assert measures == [("metric", "capacity_total", ["eseries"])]
    assert answer.summary["offered_as_metric"] == ["capacity_total"]


def test_the_metric_ref_reads_the_newest_sample_of_every_pool_of_the_scope_with_its_time(run, estate, store, ctx):
    estate.architecture().pools()
    answer = run("capabilities", {"scope": POOLS_SCOPE, "kind_of": "properties", "query": "capacity"},
                 sentence=POOLS_ASKED)
    total = next(one["ref"] for one in answer.extras["measures"]
                 if store.get_measure_ref(ctx, one["ref"]).key == "capacity_total" and one["measure_kind"] == "metric")
    held = store.get_measure_ref(ctx, total)
    assert held.family == "capacity_total"
    values = {item_id: value for item_id, _n, _p, _d, value, _u in POOLS if value is not None}
    estate.latest("capacity_total", "capacity_total", values, start=SAMPLE_NOW_MS - 3_600_000)

    read = run("read_metrics", {"subject": {"scope": POOLS_SCOPE}, "measure_ref": total,
                                "period": {"kind": "latest"}}, sentence=POOLS_ASKED)

    assert read.summary["values"] == "last"
    assert read.summary["objects"]["with_value"] == len(values)
    assert read.summary["sample_time"].startswith("time is when each object's newest sample was taken")
    assert {row["time"] for row in read.rows} == {SAMPLED_AT}
    assert read.summary["measure"]["read_as_family"]["keys_by_platform"] == {"eseries": "capacity_total",
                                                                               "unity": "capacity_total"}
    # the pools whose platform keeps no total metric are said, not silently dropped
    assert any("3par" in note for note in read.notes)
    assert {row["value"] for row in read.rows} == {285.4 * GIB, 373.9 * GIB, 320.0 * TIB, 80.0 * TIB}


def test_counterexample_a_word_only_properties_carry_still_offers_the_properties(run, estate, store, ctx):
    estate.architecture()
    answer = run("capabilities", {"scope": POOLS_SCOPE, "kind_of": "properties", "query": "raid"},
                 sentence="Which RAID level do the storage pools use?")
    measures = offered(answer, store, ctx)
    assert measures == [("property", "raid_level", ["3par", "eseries", "unity"])]
    assert answer.summary["metrics"] == 0
    assert "offered_as_metric" not in answer.summary


def test_counterexample_metrics_asked_are_offered_as_before(run, estate, store, ctx):
    estate.architecture()
    answer = run("capabilities", {"scope": POOLS_SCOPE, "kind_of": "metrics", "query": "capacity"},
                 sentence=POOLS_ASKED)
    measures = offered(answer, store, ctx)
    assert answer.summary["properties"] == 0
    assert _platforms_of(measures, "metric", "capacity_total") == {"eseries", "unity"}
    assert "offered_as_metric" not in answer.summary


def test_counterexample_a_property_list_without_a_word_stays_the_property_list(run, estate, store, ctx):
    estate.architecture()
    answer = run("capabilities", {"scope": POOLS_SCOPE, "kind_of": "properties"}, sentence="What do pools record?")
    assert answer.summary["metrics"] == 0
    assert _platforms_of(offered(answer, store, ctx), "property", "capacity_used") == {"eseries"}
