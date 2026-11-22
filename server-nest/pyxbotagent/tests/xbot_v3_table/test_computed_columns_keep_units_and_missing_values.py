"""Computed columns, and filters on any column, follow units and never turn a missing value into zero."""

from __future__ import annotations

import pytest

from pyxbotagent.compose import ComposeEnv, compose_answer
from pyxbotagent.testing import StaticCatalog
from pyxbotagent.tools.measure import AGGREGATE_PATH
from pyxbotagent.tools import tabular

from .conftest import LAST_WEEK, Estate

GIB = 2 ** 30
SCOPE = {"class": "storage", "platform": "eseries", "kind": "pool"}
#: Item, name, total GiB, used GiB and used % of each pool: one total missing, one pool of no size.
POOLS = [("pool-a", "pool_a", 1000, 900, 90.0), ("pool-b", "pool_b", 1000, 500, 50.0),
         ("pool-c", "pool_c", None, 300, 30.0), ("pool-d", "pool_d", 0, 0, None),
         ("pool-e", "pool_e", 2000, 1900, 95.0)]
USED_SHARE = [{"op": "percent_of", "a": "column_2", "b": "column_1"}]


def _estate(ng, pools=POOLS, properties: dict | None = None) -> Estate:
    return Estate(ng, class_="storage", platform="eseries", kind="pool",
                  members=[(one[0], one[1], "SIM - eseries") for one in pools],
                  metrics={"capacity_total": ("Total", "bytes", {one[0]: None if one[2] is None else one[2] * GIB
                                                                  for one in pools}),
                           "capacity_used": ("Used", "bytes", {one[0]: one[3] * GIB for one in pools}),
                           "used_pct": ("Used %", "percent", {one[0]: one[4] for one in pools})},
                  properties={"state": ("State", None, "string", {one[0]: "online" for one in pools}),
                              **(properties or {})},
                  labels=("Storage", "E-Series", "Pool"))


def _table(run, extra: dict, columns: tuple[str, ...] = ("capacity_total", "capacity_used")) -> object:
    selection = run("list_objects", {"scope": SCOPE}).refs_out.selection_ref
    refs = {one.key: one.ref for one in run("capabilities", {"scope": SCOPE}).refs_out.measure_refs}
    return run("read_table", {"selection_ref": selection, "columns": [[refs[key]] for key in columns],
                              "period": LAST_WEEK, "values": "avg", **extra})


def _args(run, extra: dict, columns: tuple[str, ...] = ("capacity_total", "capacity_used")) -> dict:
    selection = run("list_objects", {"scope": SCOPE}).refs_out.selection_ref
    refs = {one.key: one.ref for one in run("capabilities", {"scope": SCOPE}).refs_out.measure_refs}
    return {"selection_ref": selection, "columns": [[refs[key]] for key in columns], "period": LAST_WEEK,
            "values": "avg", **extra}


def _composed(ctx, store, ng, clock, result: str, kind: str = "count"):
    env = ComposeEnv(ctx=ctx, store=store, ng=ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={result})
    return compose_answer([{"kind": kind, "result_refs": [result]}], env)


def test_a_missing_input_or_a_zero_divisor_leaves_the_cell_empty_with_its_reason(fake_ng, run):
    _estate(fake_ng).table()
    answer = _table(run, {"derived": USED_SHARE})
    cells = {row["name"]: row for row in answer.rows}
    assert cells["pool_a"]["derived_1"]["value"] == pytest.approx(90.0)
    assert cells["pool_a"]["derived_1"]["unit"] == "%"
    assert cells["pool_c"]["derived_1"] is None and cells["pool_c"]["derived_1_status"] == "operand_missing"
    assert cells["pool_d"]["derived_1"] is None and cells["pool_d"]["derived_1_status"] == "zero_divisor"
    computed = answer.summary["computed"]["derived_1"]
    assert computed["with_value"] == 3
    assert computed["without_value"] == {"operand_missing": 1, "zero_divisor": 1}
    assert "an input has no value" in answer.notes[0] and "the divisor is zero" in answer.notes[0]


@pytest.mark.parametrize("derived", [
    [{"op": "difference", "a": "column_2", "b": "column_3"}],
    [{"op": "percent_of", "a": "column_3", "b": "column_1"}],
    [{"op": "sum", "a": "column_1", "b": 5, "unit": "%"}],
])
def test_values_of_different_units_are_not_combined_and_no_value_is_read(fake_ng, run, refused, derived):
    _estate(fake_ng)
    args = _args(run, {"derived": derived}, ("capacity_total", "capacity_used", "used_pct"))
    outcome = refused("read_table", args)
    assert outcome.refusal_code == "malformed_request"
    assert "one unit" in outcome.refusal.message or "does not convert" in outcome.refusal.message
    assert not any(path == AGGREGATE_PATH for _method, path, _body in fake_ng.requests)


@pytest.mark.parametrize("extra", [
    {"derived": [{"op": "ratio", "a": "column_9", "b": "column_1"}]},
    {"derived": [{"op": "ratio", "a": "column_1", "b": "derived_1"}]},
    {"filter": [{"column": "derived_1", "op": "gt", "value": 1}]},
    {"order_by": {"column": "column_3", "direction": "desc", "limit": 3}},
])
def test_a_key_that_names_no_column_of_the_call_is_refused_before_any_read(fake_ng, run, refused, extra):
    _estate(fake_ng)
    args = _args(run, extra)
    asked = len(fake_ng.requests)
    outcome = refused("read_table", args)
    assert outcome.refusal_code == "malformed_request" and "no column of this call" in outcome.refusal.message
    assert len(fake_ng.requests) == asked


def test_a_number_operand_is_read_in_its_unit_and_said_in_the_label(fake_ng, run):
    _estate(fake_ng).table()
    answer = _table(run, {"derived": [{"op": "difference", "a": "column_1", "b": 100, "unit": "GiB"}]})
    cells = {row["name"]: row for row in answer.rows}
    assert cells["pool_a"]["derived_1"]["value"] == 900 * GIB
    assert "minus 100 GiB" in answer.summary["computed"]["derived_1"]["label"]


def test_a_filter_on_a_computed_share_keeps_what_passed_and_counts_the_undecided(fake_ng, run, ctx, store, clock):
    _estate(fake_ng).table()
    answer = _table(run, {"derived": USED_SHARE, "filter": [{"column": "derived_1", "op": "gt", "value": 80}]})
    assert sorted(row["name"] for row in answer.rows) == ["pool_a", "pool_e"]
    assert answer.summary["judged"] == {"set_size": 5, "passed": 2, "not_passed": 1, "undecided": 2}
    assert answer.narrowed.asked == 5 and answer.narrowed.outside == 1
    composed = _composed(ctx, store, fake_ng, clock, answer.refs_out.result_ref)
    assert not composed.failed, composed.failed
    text = composed.parts[0].claim["text"]
    assert text.startswith("At least 2") and "2 more could not be checked" in text


def test_a_filter_that_judged_every_row_says_how_many_of_the_set_matched(fake_ng, run, ctx, store, clock):
    pools = [POOLS[0], POOLS[1], POOLS[4]]
    _estate(fake_ng, pools).table()
    answer = _table(run, {"derived": USED_SHARE, "filter": [{"column": "derived_1", "op": "ge", "value": 90}]})
    assert sorted(row["name"] for row in answer.rows) == ["pool_a", "pool_e"]
    composed = _composed(ctx, store, fake_ng, clock, answer.refs_out.result_ref)
    assert not composed.failed, composed.failed
    claim = composed.parts[0].claim
    assert claim["count"] == 2
    assert claim["text"].startswith("2 of the 3") and "at least 90 %" in claim["text"]
    shown = [column["key"] for column in composed.parts[0].config["columns"]]
    assert "derived_1" in shown


def test_nothing_passing_a_judged_filter_is_said_as_none_passed(fake_ng, run, ctx, store, clock):
    pools = [POOLS[0], POOLS[1], POOLS[4]]
    _estate(fake_ng, pools).table()
    answer = _table(run, {"derived": USED_SHARE, "filter": [{"column": "derived_1", "op": "gt", "value": 99}]})
    assert answer.rows == [] and answer.empty is not None
    composed = _composed(ctx, store, fake_ng, clock, answer.refs_out.result_ref)
    assert not composed.failed, composed.failed
    claim = composed.parts[0].claim
    assert claim["kind"] == "none_passed" and claim["text"].startswith("None of the 3")


def test_a_threshold_in_a_step_of_the_columns_unit_is_converted_and_another_unit_refused(fake_ng, run, refused):
    _estate(fake_ng).table()
    answer = _table(run, {"filter": [{"column": "column_1", "op": "ge", "value": 1.5, "unit": "TiB"}]})
    assert [row["name"] for row in answer.rows] == ["pool_e"]
    args = _args(run, {"derived": USED_SHARE, "filter": [{"column": "derived_1", "op": "gt", "value": 80,
                                                          "unit": "GiB"}]})
    assert refused("read_table", args).refusal_code == "malformed_request"


def test_a_text_column_is_filtered_by_its_words_and_rows_without_it_are_undecided(fake_ng, run):
    pools = POOLS[:3]
    estate = _estate(fake_ng, pools)
    estate.properties["state"] = ("State", None, "string", {"pool-a": "online", "pool-b": "Degraded"})
    estate.table()
    answer = _table(run, {"filter": [{"column": "column_3", "op": "ne", "value": "degraded"}]},
                    ("capacity_total", "capacity_used", "state"))
    assert [row["name"] for row in answer.rows] == ["pool_a"]
    assert answer.summary["judged"]["undecided"] == 1


@pytest.mark.parametrize("extra", [
    {"derived": [{"op": "divide", "a": "column_1", "b": "column_2"}]},
    {"derived": [{"op": "ratio", "a": "column_1"}]},
    {"derived": [{"op": "ratio", "a": "column_1", "b": "column_2", "label": "share"}]},
    {"derived": [{"op": "ratio", "a": "column_1", "b": True}]},
    {"derived": [{"op": "ratio", "a": 1, "b": "column_2"}]},
    {"derived": [{"op": "ratio", "a": "column_1", "b": "column_2", "unit": 5}]},
    {"derived": [{"op": "sum", "a": "column_1", "b": "column_2"}] * 5},
    {"derived": {"op": "ratio", "a": "column_1", "b": "column_2"}},
    {"filter": [{"column": "column_1", "op": "between", "value": 1}]},
    {"filter": [{"column": "column_1", "op": "gt", "value": [1, 2]}]},
    {"filter": [{"column": "column_1", "op": "gt"}]},
    {"order_by": {"column": "column_1", "direction": "down", "limit": 3}},
    {"order_by": {"column": "column_1", "direction": "desc", "limit": 101}},
    {"order_by": {"column": "column_1", "direction": "desc", "limit": True}},
    {"order_by": {"column": "column_1", "direction": "desc"}},
    {"order_by": {"column": "column_1", "direction": "desc", "limit": 3, "unit": "%"}},
    {"order_by": [{"column": "column_1", "direction": "desc", "limit": 3}]},
])
def test_an_option_of_another_shape_is_refused_with_its_shape_before_any_read(fake_ng, run, refused, extra):
    _estate(fake_ng)
    args = _args(run, extra)
    asked = len(fake_ng.requests)
    outcome = refused("read_table", args)
    assert outcome.refusal_code == "malformed_request"
    assert all(tabular.SHAPES[name] in outcome.refusal.message for name in extra)
    assert len(fake_ng.requests) == asked


def test_a_number_ng_keeps_as_text_is_never_computed(fake_ng, run):
    _estate(fake_ng, POOLS[:2], {
        "disks": ("Disks", None, "integer", {"pool-a": 4, "pool-b": 8}),
        "label_no": ("Label number", None, "string", {"pool-a": "16", "pool-b": "32"})}).table()
    answer = _table(run, {"derived": [{"op": "ratio", "a": "column_2", "b": "column_1"}]}, ("disks", "label_no"))
    assert [row["derived_1"] for row in answer.rows] == [None, None]
    assert {row["derived_1_status"] for row in answer.rows} == {"operand_not_number"}


def test_a_metric_set_against_configuration_says_the_two_times(fake_ng, run):
    _estate(fake_ng, POOLS[:2], {"size": ("Size", "bytes", "number", {"pool-a": 1000 * GIB,
                                                                      "pool-b": 2000 * GIB})}).table()
    answer = _table(run, {"derived": [{"op": "percent_of", "a": "column_1", "b": "column_2"}]},
                    ("capacity_used", "size"))
    assert [row["derived_1"]["value"] for row in answer.rows] == pytest.approx([90.0, 25.0])
    assert "against configuration as read now" in answer.notes[0]
