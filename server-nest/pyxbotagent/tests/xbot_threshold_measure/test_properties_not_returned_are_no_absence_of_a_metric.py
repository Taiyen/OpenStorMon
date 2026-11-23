"""Properties NG did not return are no absence of a quantity the kind keeps as a metric or in its capacity row."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.testing import SAMPLE_NOW_MS

from .conftest import (AGGREGATE_PATH, CAPACITY, LATEST, PROPERTIES, SAMPLED_ISO, THREE_PAR, THREE_PAR_AT,
                       THREE_PAR_BYTE_CAPACITY, THREE_PAR_CAPACITY, USED_PERCENT, column, metric_ref, pool)

ASKED = "Give me a list of all 3PAR pools with capacity (total, used, free)"


def _offered(answer, store, ctx) -> set[tuple[str, str]]:
    return {(one["measure_kind"], store.get_measure_ref(ctx, one["ref"]).key) for one in answer.extras["measures"]}


def _the_turn_before(bench, estate) -> tuple[str, Any]:
    """The .40 turn up to its read: the 3PAR pools listed and capacity asked of the first one as properties."""
    estate.architecture()
    estate.listing("3par")
    listed = bench.run("list_objects", {"scope": THREE_PAR}, sentence=ASKED)
    first = listed.refs_out.object_refs[0].ref
    offer = bench.run("capabilities", {"object_ref": first, "kind_of": "properties", "query": "capacity"},
                      sentence=ASKED)
    return listed.refs_out.selection_ref, offer


def _property_refs(offer, store, ctx) -> list[str]:
    """The property refs the offer gave, in the order the model sent them on .40."""
    refs = {store.get_measure_ref(ctx, one["ref"]).key: one["ref"] for one in offer.extras["measures"]
            if one["measure_kind"] == "property"}
    return [refs[key] for key in CAPACITY]


def _read_unreturned(bench, estate, store, ctx, selection: str, offer) -> Any:
    estate.properties_not_set("3par", CAPACITY)
    return bench.run("read_properties", {"subject": {"selection_ref": selection},
                                         "property_refs": _property_refs(offer, store, ctx)}, sentence=ASKED)


def _refused(bench, read, **subject: Any) -> tuple[dict[str, Any], str]:
    draft = {"kind": "absence", "result_refs": [read.refs_out.result_ref], **({"subject": subject} if subject else {})}
    [claim] = bench.compose(draft)["claims"]
    assert not claim["verification"]["passed"]
    [failed] = claim["verification"]["failed"]
    assert failed.startswith("R-EMPTY-STATEMENT:")
    return claim, failed


def test_capacity_asked_as_properties_of_a_3par_pool_also_offers_the_metrics_it_keeps(bench, estate, store, ctx):
    _selection, offer = _the_turn_before(bench, estate)

    measures = _offered(offer, store, ctx)
    assert {("property", key) for key in CAPACITY} <= measures
    assert {("metric", key) for key in THREE_PAR_BYTE_CAPACITY} | {("metric", "sum_capacity_used_percent")} <= measures
    # NG keeps none of the three under the same key, so each stays the property it is
    assert not {("metric", key) for key in CAPACITY} & measures and "offered_as_metric" not in offer.summary
    assert "also names metrics NG keeps for 3PAR Pool" in " ".join(offer.notes)


def test_the_3par_capacity_replayed_names_ngs_capacity_row_instead_of_an_absence(bench, estate, store, ctx,
                                                                                 row_counted):
    row_counted(True)
    selection, offer = _the_turn_before(bench, estate)
    ids = store.get_selection(ctx, selection).item_ids
    read = _read_unreturned(bench, estate, store, ctx, selection, offer)
    assert read.empty is not None and read.summary["not_returned"] == {key: len(ids) for key in CAPACITY}

    claim, failed = _refused(bench, read, selection_ref=selection)

    assert "capacity_total, capacity_used, capacity_free are sizes NG names as capacity" in failed
    assert f"Read capacity_forecast over subject selection_ref {selection} and draft one count over that read" in failed
    # a metric in bytes beside the free capacity may be another size: NG's Free of a 3PAR pool is its user free
    assert not any(metric_ref(offer, store, ctx, key) in failed for key in THREE_PAR_BYTE_CAPACITY)
    assert "read_metrics" not in failed
    assert "no configuration" not in claim["text"]
    assert "XorMon's capacity row may hold Total capacity, Used capacity and Free capacity, and that was not read" in \
        claim["text"]


def test_the_capacity_row_the_refusal_names_gives_every_3par_pool_the_free_of_ngs_capacity_page(bench, estate, store,
                                                                                               ctx, row_counted):
    row_counted(True)
    selection, offer = _the_turn_before(bench, estate)
    _claim, failed = _refused(bench, _read_unreturned(bench, estate, store, ctx, selection, offer))
    assert "capacity_forecast" in failed

    estate.capacity_row(by_ids=False)
    row = bench.run("capacity_forecast", {"subject": {"selection_ref": selection}}, sentence=ASKED)

    sizes = {one["name"]: one["capacity"] for one in row.rows}
    for item_id, allocated, used, free, user_free in THREE_PAR_CAPACITY:
        held = sizes[pool(item_id)[1]]
        assert (held["capacity_total"], held["capacity_used"], held["capacity_free"]) == (allocated, used, free)
        assert held["capacity_total"] - held["capacity_used"] == held["capacity_free"] != user_free


def test_a_block_size_in_bytes_the_word_did_not_offer_is_not_named(bench, estate, store, ctx, row_counted):
    row_counted(False)
    selection, offer = _the_turn_before(bench, estate)
    first = store.get_selection(ctx, selection).item_ids[0]
    obj = next(one for one in store.list_object_refs(ctx) if one.item_id == first)
    bench.run("capabilities", {"object_ref": obj.ref, "kind_of": "metrics", "query": "block size"}, sentence=ASKED)
    block = next(one for one in store.list_measure_refs(ctx) if one.key == "block_size")
    read = _read_unreturned(bench, estate, store, ctx, selection, offer)

    _claim, failed = _refused(bench, read)

    assert block.ref not in failed and metric_ref(offer, store, ctx, "capacity_allocated") in failed


def test_without_a_count_of_ngs_capacity_row_the_metrics_beside_are_named_as_maybe_the_same_quantity(
        bench, estate, store, ctx, row_counted):
    row_counted(False)
    selection, offer = _the_turn_before(bench, estate)
    read = _read_unreturned(bench, estate, store, ctx, selection, offer)

    claim, failed = _refused(bench, read, selection_ref=selection)

    assert "for capacity_total, capacity_used, capacity_free, the same capabilities word 'capacity' offered" in failed
    assert "which may be the same quantity under another key" in failed
    for key in THREE_PAR_BYTE_CAPACITY:
        assert f"(measure_ref {metric_ref(offer, store, ctx, key)})" in failed, key
    assert "Read with read_metrics the ones that give what the person asked" in failed
    assert "period latest" in failed and selection in failed and "capacity_forecast" not in failed
    # a percent is no amount of capacity in bytes, though the same word offered it
    assert metric_ref(offer, store, ctx, "sum_capacity_used_percent") not in failed
    assert "XorMon may measure Total capacity, Used capacity and Free capacity as metrics under other keys" in claim["text"]


def _latest_3par(estate, key: str) -> None:
    """NG's newest sample of one 3PAR pool metric for the pools."""
    start = SAMPLE_NOW_MS - 3_600_000
    items = [{"item_id": row[0], "label": pool(row[0])[1], "hw_type": "3par", "subsystem": "pool",
              "parent": pool(row[0])[3], "unit": "bytes", "unit_shortcut": "B", "value": row[THREE_PAR_AT[key]]}
             for row in THREE_PAR_CAPACITY]
    estate.ng.add("POST", AGGREGATE_PATH,
                  body={"values": "last", "metric": [key],
                        "scope": {"class": "storage", "kind": "pool", "platforms": ["3par"]},
                        "start": start, "end": SAMPLE_NOW_MS},
                  response={"metadata": {"total": len(items), "returned": len(items), "interval": 1,
                                         "metric": [key],
                                         "coverage": [{"platform": "3par", "key": key, "items_count": len(items)}],
                                         "windows": [{"label": "custom", "start": start // 1000,
                                                      "end": SAMPLE_NOW_MS // 1000}]},
                            "items": items})
    estate.ng.add("POST", AGGREGATE_PATH,
                  body={"uuids": [one["item_id"] for one in items], "metric": [key], "values": "last",
                        "start": start, "end": SAMPLE_NOW_MS},
                  response={"metadata": {"total": len(items), "interval": 1},
                            "items": [{**one, "metric": f"{key} [B]", "timeseries": {SAMPLED_ISO: one["value"]}}
                                      for one in items]})


def test_without_a_count_of_ngs_capacity_row_the_free_the_metrics_give_is_ngs_user_free(bench, estate, store, ctx,
                                                                                        row_counted):
    row_counted(False)
    selection, offer = _the_turn_before(bench, estate)
    _claim, failed = _refused(bench, _read_unreturned(bench, estate, store, ctx, selection, offer))

    estate.capacity_row()
    reads = []
    for key in THREE_PAR_AT:
        named = metric_ref(offer, store, ctx, key)
        assert f"(measure_ref {named})" in failed
        _latest_3par(estate, key)
        reads.append(bench.run("read_metrics", {"subject": {"selection_ref": selection}, "measure_ref": named,
                                                "period": LATEST}, sentence=ASKED))
    message = bench.compose(*({"kind": "count", "result_refs": [one.refs_out.result_ref]} for one in reads),
                            asked=[{"form": "which", "about": [selection]}])

    assert all(claim["verification"]["passed"] for claim in message["claims"])
    tables = [one for one in message["blocks"] if one["type"] == "table"]
    assert len(tables) == 3
    for key, table in zip(THREE_PAR_AT, tables):
        assert [cell["text"] for cell in column(table, "name")] == [pool(row[0])[1] for row in THREE_PAR_CAPACITY]
        assert column(table, "value") == [row[THREE_PAR_AT[key]] for row in THREE_PAR_CAPACITY]
        assert {cell["time"] for cell in column(table, "time")} == {SAMPLE_NOW_MS - 5 * 60_000}
    # NG's metric labelled Free, long label Capacity User Free, is not the free of NG's Capacity page
    assert column(tables[2], "value") != [row[3] for row in THREE_PAR_CAPACITY]
    assert [row[1] - row[2] for row in THREE_PAR_CAPACITY] == [row[3] for row in THREE_PAR_CAPACITY]


@pytest.mark.parametrize("counted", [False, True])
def test_one_pool_that_came_back_without_a_capacity_property_is_no_absence_either(bench, estate, store, ctx,
                                                                                  row_counted, counted):
    row_counted(counted)
    selection, offer = _the_turn_before(bench, estate)
    read = _read_unreturned(bench, estate, store, ctx, selection, offer)
    first = store.get_selection(ctx, selection).item_ids[0]
    obj = next(one for one in store.list_object_refs(ctx) if one.item_id == first)

    _claim, failed = _refused(bench, read, object_refs=[obj.ref])

    if counted:
        assert f"Read capacity_forecast over subject selection_ref {selection}" in failed
    else:
        assert metric_ref(offer, store, ctx, "user_capacity_free") in failed


@pytest.mark.parametrize("counted", [False, True])
def test_a_property_kept_under_the_same_key_as_a_metric_names_that_metric(bench, estate, store, ctx, row_counted,
                                                                          counted):
    row_counted(counted)
    estate.architecture()
    estate.listing("vspg")
    listed = bench.run("list_objects", {"scope": {"platform": "vspg", "kind": "pool"}},
                       sentence="What is the capacity used and the total capacity of the VSP-G pools?")
    offer = bench.run("capabilities", {"object_ref": listed.refs_out.object_refs[0].ref, "kind_of": "properties",
                                       "query": "capacity"})
    assert USED_PERCENT in offer.summary["offered_as_metric"]
    keys = [USED_PERCENT, "capacity_total"]
    estate.properties_not_set("vspg", keys)
    read = bench.run("read_properties", {"subject": {"selection_ref": listed.refs_out.selection_ref},
                                         "properties": keys})

    _claim, failed = _refused(bench, read)

    used, free = (metric_ref(offer, store, ctx, key) for key in (USED_PERCENT, "capacity_free"))
    assert f"vspg/pool keeps {USED_PERCENT} under the same key as a metric (measure_ref {used})" in failed
    assert failed.count(used) == 1
    if counted:
        # the total in bytes is a size of NG's capacity row; the percent stays the metric of its own key
        assert "capacity_total is a size NG names as capacity" in failed and free not in failed
        assert "read_metrics" in failed and "capacity_forecast" in failed
    else:
        # the total in bytes points at the byte metric the same word offered, never at the percent
        assert "for capacity_total, the same capabilities word 'capacity' offered" in failed
        assert f"(measure_ref {free})" in failed


@pytest.mark.parametrize("counted", [False, True])
def test_counterexample_a_property_the_kind_keeps_under_no_metric_is_still_an_honest_absence(bench, estate, store,
                                                                                             ctx, row_counted,
                                                                                             counted):
    row_counted(counted)
    estate.architecture()
    estate.listing("unity")
    listed = bench.run("list_objects", {"scope": {"platform": "unity", "kind": "pool"}},
                       sentence="Which RAID level do the Unity pools use?")
    bench.run("capabilities", {"object_ref": listed.refs_out.object_refs[0].ref, "query": "raid"})
    estate.properties_not_set("unity", ["raid_level"])
    read = bench.run("read_properties", {"subject": {"selection_ref": listed.refs_out.selection_ref},
                                         "properties": ["raid_level"]})

    message = bench.compose({"kind": "absence", "result_refs": [read.refs_out.result_ref]})

    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["kind"] == "absence"
    assert claim["text"] == "XorMon does not show RAID level for the objects asked."


@pytest.mark.parametrize("counted", [False, True])
def test_counterexample_a_text_property_offered_beside_metrics_is_still_an_honest_absence(bench, estate, store, ctx,
                                                                                          monkeypatch, row_counted,
                                                                                          counted):
    row_counted(counted)
    monkeypatch.setitem(PROPERTIES, "unity", [{"property_name": "capacity_policy", "label": "Capacity policy",
                                               "type": None, "unit": None}])
    estate.architecture()
    estate.listing("unity")
    listed = bench.run("list_objects", {"scope": {"platform": "unity", "kind": "pool"}},
                       sentence="Which capacity policy do the Unity pools have?")
    offer = bench.run("capabilities", {"object_ref": listed.refs_out.object_refs[0].ref, "query": "capacity"})
    assert {("metric", "capacity_free"), ("property", "capacity_policy")} <= _offered(offer, store, ctx)
    estate.properties_not_set("unity", ["capacity_policy"])
    read = bench.run("read_properties", {"subject": {"selection_ref": listed.refs_out.selection_ref},
                                         "properties": ["capacity_policy"]})

    message = bench.compose({"kind": "absence", "result_refs": [read.refs_out.result_ref]})

    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["kind"] == "absence"


def test_counterexample_a_word_covering_only_text_properties_reads_no_metric_definitions(bench, estate, fake_ng):
    estate.architecture()
    estate.listing("unity")
    listed = bench.run("list_objects", {"scope": {"platform": "unity", "kind": "pool"}},
                       sentence="Which RAID level do the Unity pools use?")

    offer = bench.run("capabilities", {"object_ref": listed.refs_out.object_refs[0].ref, "kind_of": "properties",
                                       "query": "raid"})

    assert offer.summary["metrics"] == 0 and offer.summary["properties"] == 1
    assert not any(path.endswith("/unity/subsystem/pool/metrics") for _method, path, _params in fake_ng.requests)


@pytest.mark.parametrize("counted", [False, True])
def test_counterexample_every_property_read_empty_is_an_absence_of_configuration(bench, estate, store, ctx,
                                                                                 row_counted, counted):
    row_counted(counted)
    selection, _offer = _the_turn_before(bench, estate)
    keys = [one["property_name"] for one in PROPERTIES["3par"]]
    estate.properties_not_set("3par", keys)
    estate.capacity_row()
    for item_id, *_sizes in THREE_PAR_CAPACITY:
        estate.ng.add("GET", "global_status", params={"item_id": item_id}, error={"status": 404, "body": "none"})
    read = bench.run("read_properties", {"subject": {"selection_ref": selection}})

    message = bench.compose({"kind": "absence", "result_refs": [read.refs_out.result_ref]})

    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["kind"] == "absence"
