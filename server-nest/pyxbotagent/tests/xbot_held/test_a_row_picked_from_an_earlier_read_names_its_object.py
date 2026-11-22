"""A value over a picked row is about the object of that stored row, as a value read directly is."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.testing import SAMPLE_NOW_MS
from pyxbotagent.tools.companions import TIE_LOOK
from pyxbotagent.tools.measure import AGGREGATE_PATH, CONFIGURATION_PATH

from .conftest import only
from pyxbotagent.testing.ng_rows import root_parent

HOUR_MS = 3_600_000
START = SAMPLE_NOW_MS - HOUR_MS
LATEST = {"kind": "latest"}
SCOPE = {"platform": "postgres", "kind": "db"}
SAMPLED = "2026-09-24T07:55:00.000Z"
GIB = 1024 ** 3
#: The 13 PostgreSQL instances of the lab; two of them are named config_store.
INSTANCES = [("pg_prod_01_db_logging", "logging", "pg_prod_01", 329125134336),
             ("pg_prod_01_db_analytics_prod", "analytics_prod", "pg_prod_01", 254956077056),
             ("pg_prod_01_db_inventory", "inventory", "pg_prod_01", 87747592192),
             ("pg_prod_01_db_payments", "payments", "pg_prod_01", 72277630976),
             ("pg_staging_01_db_analytics_stg", "analytics_stg", "pg_staging_01", 63456751616),
             ("pg_prod_01_db_auth_service", "auth_service", "pg_prod_01", 41 * GIB),
             ("pg_staging_01_db_payments", "payments", "pg_staging_01", 22 * GIB),
             ("pg_prod_01_db_config_store", "config_store", "pg_prod_01", 9 * GIB),
             ("pg_dev_01_db_experiments", "experiments", "pg_dev_01", 7 * GIB),
             ("pg_staging_01_db_auth_service", "auth_service", "pg_staging_01", 5 * GIB),
             ("pg_dev_01_db_auth_service", "auth_service", "pg_dev_01", 3 * GIB),
             ("pg_staging_01_db_config_store", "config_store", "pg_staging_01", 1024759104),
             ("pg_dev_01_db_sandbox", "sandbox", "pg_dev_01", 2 * GIB)]
SMALLEST = "pg_staging_01_db_config_store"


def _item(item_id: str, name: str, parent: str, value: float | None) -> dict[str, Any]:
    return {"item_id": item_id, "label": name, "hw_type": "postgres", "subsystem": "db",
            **root_parent(parent.replace("_", "-") + ".corp.local", parent), "contributed_key": "size",
            "unit": "bytes", "unit_shortcut": "B", "value": value}


def _answer(items: list[dict[str, Any]]) -> dict[str, Any]:
    return {"metadata": {"total": len(INSTANCES), "returned": len(items), "interval": 1, "metric": ["size"],
                        "coverage": [{"platform": "postgres", "key": "size", "items_count": len(INSTANCES)}],
                        "windows": [{"label": "custom", "start": START // 1000, "end": SAMPLE_NOW_MS // 1000}]},
            "items": items}


def _times(items: list[dict[str, Any]]) -> dict[str, Any]:
    # the uuids door answers as it always has: the root parent by its name alone
    return {"metadata": {"total": len(items), "interval": 1},
            "items": [{**{key: value for key, value in one.items() if key != "root_parent"},
                       "parent": one["root_parent"]["label"], "metric": "size [B]", "timeseries": {SAMPLED: one["value"]}}
                      for one in items]}


def _record(fake_ng, items: list[dict[str, Any]], kept: int | None = None, *, known: bool = False,
            **extra: Any) -> None:
    # once NG's definitions are held, the scope is sent with the class of its platform
    scope = {"class": "database", "kind": "db", "platforms": ["postgres"]} if known else {"kind": "db",
                                                                                           "platforms": ["postgres"]}
    body = {"values": "last", "metric": ["size"], "scope": scope, "start": START, "end": SAMPLE_NOW_MS, **extra}
    fake_ng.add("POST", AGGREGATE_PATH, body=body, response=_answer(items))
    shown = items[:kept] if kept is not None else items
    fake_ng.add("POST", AGGREGATE_PATH, body={"uuids": [one["item_id"] for one in shown], "metric": ["size"],
                                              "values": "last", "start": START, "end": SAMPLE_NOW_MS},
                response=_times(shown))
    # the pick checks access again through the same door, asking for no property
    fake_ng.add("POST", CONFIGURATION_PATH, body={"uuids": [one["item_id"] for one in shown], "typed": True,
                                                  "properties": []},
                response=[{key: one[key] for key in ("item_id", "label", "hw_type", "subsystem", "root_parent")}
                          for one in shown])


def _conversation(bench, fake_ng) -> tuple[str, dict[str, Any]]:
    """'show me top 5 databases on Pstgresql by size', then 'and the smallest one?' reads all 13."""
    bench.architecture()
    size = bench.metric("postgres", "db", "size", "Size", "bytes", precision=1)
    items = [_item(*one) for one in INSTANCES]
    ranked = sorted(items, key=lambda one: one["value"], reverse=True)
    _record(fake_ng, ranked[:5 + TIE_LOOK], 5, ordering={"direction": "desc", "limit": 5 + TIE_LOOK})
    top = bench.run("read_metrics", {"subject": {"scope": SCOPE}, "measure_ref": size, "period": LATEST,
                                     "ordering": {"direction": "desc", "limit": 5}},
                    sentence="show me top 5 databases on Pstgresql by size")
    first = only(bench.compose({"kind": "ranking", "result_refs": [top.refs_out.result_ref], "top_n": 5}))
    assert first["verification"]["passed"], first

    bench.next_turn()
    _record(fake_ng, items, known=True)
    read = bench.run("read_metrics", {"subject": {"scope": SCOPE}, "measure_ref": size, "period": LATEST},
                     sentence="and the smallest one?")
    return size, {"read": read, "items": items}


def _pick(bench, result_ref: str, rule: str, **extra: Any):
    return bench.run("pick_from_result", {"result_ref": result_ref, "rule": rule, **extra},
                     sentence="and the smallest one?")


def _held(bench, item_id: str):
    [held] = bench.store.object_refs_for_item(bench.ctx, item_id)
    return held


@pytest.mark.parametrize("row", [None, {"position": 0}])
def test_the_smallest_instance_picked_from_the_whole_read_is_said_with_its_value(bench, fake_ng, row):
    size, turn = _conversation(bench, fake_ng)
    picked = _pick(bench, turn["read"].refs_out.result_ref, "min")
    draft: dict[str, Any] = {"kind": "value", "result_refs": [picked.refs_out.result_ref],
                             "note": "smallest database by Size, right now"}
    if row is not None:
        draft["row"] = row

    claim = only(bench.compose(draft, asked=[{"form": "which", "about": [picked.refs_out.result_ref]}]))

    assert claim["kind"] == "value" and claim["verification"]["passed"], claim
    smallest = _held(bench, SMALLEST)
    assert claim["subject"]["object_refs"] == [smallest.ref]
    assert claim["value"]["number"] == 1024759104 and claim["value"]["text"] == "977 MiB"
    # the read holds two instances named config_store, so the answer says which one it is
    assert "config_store on pg-staging-01.corp.local" in claim["text"] and "977 MiB" in claim["text"]
    assert any(check.startswith(f"R-SUBJECT: the object is read from {picked.refs_out.result_ref}")
               for check in claim["verification"]["checks"])


def test_the_picked_row_carries_the_ref_of_its_object_to_the_model(bench, fake_ng):
    _size, turn = _conversation(bench, fake_ng)
    picked = _pick(bench, turn["read"].refs_out.result_ref, "min")

    smallest = _held(bench, SMALLEST)
    assert picked.extras["picked"]["object_ref"] == smallest.ref
    assert [one.ref for one in picked.refs_out.object_refs] == [smallest.ref]
    assert (smallest.name, smallest.platform, smallest.kind) == ("config_store", "postgres", "db")
    assert smallest.parent is not None and smallest.parent.name == "pg-staging-01.corp.local"
    # a pick proves nothing about the person's words: the ref is listed, never picked by the person
    assert smallest.origin.how == "listed" and smallest.status == "determined"


def test_counterexample_the_largest_keeps_the_ref_the_ranking_gave_it(bench, fake_ng):
    _size, turn = _conversation(bench, fake_ng)
    [logging] = [one for one in bench.store.list_object_refs(bench.ctx) if one.item_id == "pg_prod_01_db_logging"]
    picked = _pick(bench, turn["read"].refs_out.result_ref, "max")

    claim = only(bench.compose({"kind": "value", "result_refs": [picked.refs_out.result_ref]}))

    assert claim["verification"]["passed"] and claim["subject"]["object_refs"] == [logging.ref]
    assert claim["value"]["text"] == "307 GiB" and "logging" in claim["text"]
    assert len(bench.store.object_refs_for_item(bench.ctx, "pg_prod_01_db_logging")) == 1


def test_counterexample_the_second_of_the_ranking_is_its_own_object(bench, fake_ng):
    _size, turn = _conversation(bench, fake_ng)
    [ranking] = [ref for ref in sorted(bench.store.list_results(bench.ctx), key=lambda one: one.created_at)
                 if ref.tool == "read_metrics" and ref.recipe.args.get("ordering")]
    picked = _pick(bench, ranking.ref, "position", position=1)

    claim = only(bench.compose({"kind": "value", "result_refs": [picked.refs_out.result_ref]}))

    [second] = bench.store.object_refs_for_item(bench.ctx, "pg_prod_01_db_analytics_prod")
    assert claim["verification"]["passed"] and claim["subject"]["object_refs"] == [second.ref]
    assert "analytics_prod" in claim["text"]


def test_a_pick_over_a_read_of_two_measures_names_its_object_but_never_guesses_the_measure(bench, fake_ng):
    bench.architecture()
    size = bench.metric("postgres", "db", "size", "Size", "bytes", precision=1)
    used = bench.metric("postgres", "db", "size_used", "Used", "bytes", precision=1)
    items = [_item(*one) for one in INSTANCES[:4]]
    rows = [{"item_id": one["item_id"], "object_ref": None, "name": one["label"], "platform": "postgres",
             "kind": "db", "parent": one["root_parent"]["label"], "key": "size", "unit": "B", "value": one["value"]}
            for one in items]
    source = bench.result("read_metrics", {"rows": rows, "set": None}, measures=[size, used], scope=SCOPE)
    fake_ng.add("POST", CONFIGURATION_PATH, body={"uuids": [one["item_id"] for one in items], "typed": True,
                                                  "properties": []},
                response=[{key: one[key] for key in ("item_id", "label", "hw_type", "subsystem", "root_parent")}
                          for one in items])
    picked = _pick(bench, source.ref, "max")
    assert picked.extras["measure_ref"] is None

    unnamed = only(bench.compose({"kind": "value", "result_refs": [picked.refs_out.result_ref]}))
    named = only(bench.compose({"kind": "value", "result_refs": [picked.refs_out.result_ref], "measure_ref": size}))

    assert unnamed["verification"]["failed"][0].startswith("R-MEASURE")
    logging = _held(bench, "pg_prod_01_db_logging")
    assert named["verification"]["passed"] and named["subject"]["object_refs"] == [logging.ref]
    assert named["measure_ref"] == size and "logging" in named["text"]


def test_counterexample_a_draft_naming_another_object_than_the_picked_one_is_still_refused(bench, fake_ng):
    _size, turn = _conversation(bench, fake_ng)
    picked = _pick(bench, turn["read"].refs_out.result_ref, "min")
    [logging] = bench.store.object_refs_for_item(bench.ctx, "pg_prod_01_db_logging")

    claim = only(bench.compose({"kind": "value", "result_refs": [picked.refs_out.result_ref],
                                "subject": {"object_refs": [logging.ref]}}))

    assert not claim["verification"]["passed"]
    assert claim["verification"]["failed"][0].startswith("R-ROW-FOR-TARGET")
    assert "977" not in claim["text"] and "307" not in claim["text"]


def test_counterexample_a_pick_that_found_no_value_names_no_object(bench, fake_ng):
    bench.architecture()
    size = bench.metric("postgres", "db", "size", "Size", "bytes", precision=1)
    items = [_item(item_id, name, parent, None) for item_id, name, parent, _value in INSTANCES[:3]]
    _record(fake_ng, items)
    read = bench.run("read_metrics", {"subject": {"scope": SCOPE}, "measure_ref": size, "period": LATEST})
    before = {one.ref for one in bench.store.list_object_refs(bench.ctx)}

    picked = _pick(bench, read.refs_out.result_ref, "min")

    assert picked.empty is not None and picked.extras["picked"] == {}
    assert not picked.refs_out.object_refs
    assert {one.ref for one in bench.store.list_object_refs(bench.ctx)} == before
