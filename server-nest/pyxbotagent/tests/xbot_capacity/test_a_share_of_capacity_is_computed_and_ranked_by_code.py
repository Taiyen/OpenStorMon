"""A share of the capacity columns ('free as a percent of total, lowest first') is computed and ordered by code over
the whole table, as read_table does, so the answer ranks every pool by it.

Live, 4 Oct 2026 (Haiku, smoke q20-1): "list the storage pools with their free capacity as a percent of total, lowest
first" read read_capacity_table, which had no derived or order_by, then sent read_table invented p_ refs and
answered a table of bytes with no percent and in no order."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose.base import ComposeEnv
from pyxbotagent.compose.claims import compose_answer
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import capacity  # noqa: F401 - register the shared tool
from pyxbotagent.tools.registry import call_tool

START = SAMPLE_NOW_MS - 3_600_000
PATH = "exporter/timeseries/aggregate"
KEYS = {"total": "capacity_total", "used": "capacity_used", "free": "capacity_free"}
#: Three pools: free is 50 %, 10 % and 25 % of total.
VALUES = {"total": [1000, 2000, 4000], "used": [500, 1800, 3000], "free": [500, 200, 1000]}
PERCENT = {"id-0": 50.0, "id-1": 10.0, "id-2": 25.0}
SHARE = [{"op": "percent_of", "a": "free", "b": "total"}]


def _world(ng) -> dict[str, Any]:
    ng.add("GET", "architecture/classes", response=[{"class": "storage", "label": "Storage", "active": True}])
    ng.add("GET", "architecture/class/storage/hw_types", response=[{"hw_type": "eseries", "label": "E-series"}])
    base = "architecture/class/storage/hw_type/eseries"
    ng.add("GET", f"{base}/subsystems", response=[{"subsystem": "pool", "label": "Pool"}])
    ng.add("GET", f"{base}/subsystem/pool/metrics", response=[
        {"metric": key, "label": role.title(), "unit": "bytes", "shortcut": "B", "unit_state": "stated",
         "capacity_roles": [role]} for role, key in KEYS.items()])
    items = [{"item_id": f"id-{n}", "label": f"pool-{n}", "class": "storage", "hw_type": "eseries",
              "subsystem": "pool"} for n in range(3)]
    ng.add("POST", "architecture/items", body={"subject": {"class": "storage", "hw_type": "eseries",
           "subsystem": "pool"}, "page": 1, "limit": 1000}, response={"count": 3, "items": items, "page": 1,
                                                                      "limit": 1000})
    for role, key in KEYS.items():
        rows = [{**item, "value": VALUES[role][n], "contributed_key": key, "unit": "bytes", "unit_shortcut": "B"}
                for n, item in enumerate(items)]
        body = {"values": "last", "metric": [key], "scope": {"kind": "pool", "platforms": ["eseries"],
                "item_ids": [item["item_id"] for item in items]}, "start": START, "end": SAMPLE_NOW_MS}
        ng.add("POST", PATH, body=body, response={"items": rows, "metadata": {
            "total": 3, "windows": [{"start": START // 1000, "end": SAMPLE_NOW_MS // 1000}]}})
        ng.add("POST", PATH, body={"uuids": [row["item_id"] for row in rows], "metric": [key], "values": "last",
               "start": START, "end": SAMPLE_NOW_MS}, response={"items": [
                   {**row, "metric": f"{key} [B]", "timeseries": {"2026-09-24T07:55:00Z": row["value"]}}
                   for row in rows]})
    return {"scope": {"class": "storage", "platform": "eseries", "kind": "pool"}, "columns": ["total", "used", "free"],
            "values": "last", "period": {"kind": "latest"}}


def _rows(store, ctx, answer) -> list[dict[str, Any]]:
    return store.read_result_data(ctx, answer.refs_out.result_ref)["rows"]


def test_free_as_a_percent_of_total_is_computed_and_ordered_lowest_first(fake_ng, run, ctx, store, clock):
    args = {**_world(fake_ng), "derived": SHARE, "order_by": {"column": "derived_1", "direction": "asc", "limit": 3}}
    answer = run("read_capacity_table", args)
    rows = _rows(store, ctx, answer)
    assert [row["item_id"] for row in rows] == ["id-1", "id-2", "id-0"]
    assert [round(row["derived_1"]["value"], 6) for row in rows] == [10.0, 25.0, 50.0]
    assert rows[0]["derived_1"]["unit"] == "%"
    assert answer.summary["ordered_by"]["column"] == "derived_1" and answer.summary["ordered_by"]["ranked"] == 3
    # an ordered set keeps its members in that order even when nothing was cut
    held = store.get_selection(ctx, answer.refs_out.selection_ref)
    assert held.item_ids == ["id-1", "id-2", "id-0"] and held.order.direction == "asc"
    assert "lowest" in answer.summary["order"]
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={answer.refs_out.result_ref})
    composed = compose_answer([{"kind": "ranking", "result_refs": [answer.refs_out.result_ref], "top_n": 3}], env)
    assert not composed.failed, composed.parts[0].claim.get("verification")
    claim = composed.parts[0].claim
    assert claim["kind"] == "ranking" and claim["order"]["direction"] == "asc"
    assert [one["label"] for one in claim["top"]] == ["pool-1", "pool-2", "pool-0"]
    assert claim["top"][0]["value"]["number"] == 10.0


def test_the_top_pools_by_total_answer_a_priority_ask_and_say_no_health_gap(fake_ng, run, ctx, store, clock):
    # 9 Oct: "Top 5 storage pools by total capacity" was drafted as a count and said a health gap beside it
    from pyxbotagent.compose.asked import coverage_gaps

    answer = run("read_capacity_table", {**_world(fake_ng), "order_by": {"column": "total", "direction": "desc",
                                                                          "limit": 2}})
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={answer.refs_out.result_ref},
                     asked=[{"form": "priority", "about": [], "quantity": "total capacity", "evidence": "metric"}])
    composed = compose_answer([{"kind": "count", "result_refs": [answer.refs_out.result_ref]}], env)
    assert [part.claim["kind"] for part in composed.parts] == ["ranking"] and not composed.failed
    assert [one["label"] for one in composed.parts[0].claim["top"]] == ["pool-2", "pool-1"]
    assert coverage_gaps(composed, env) == []
    # a health or forecast ask is never answered by a capacity ranking
    for quantity in ("total capacity needing attention", "pools that will be full first", "lowest total capacity"):
        env.asked = [{"form": "priority", "about": [], "quantity": quantity, "evidence": "metric"}]
        assert coverage_gaps(compose_answer([{"kind": "count", "result_refs": [answer.refs_out.result_ref]}], env),
                             env), quantity


def test_the_columns_may_be_named_as_read_table_names_them(fake_ng, run, ctx, store):
    args = {**_world(fake_ng), "derived": [{"op": "percent_of", "a": "column_3", "b": "column_1"}],
            "order_by": {"column": "derived_1", "direction": "asc", "limit": 2}}
    answer = run("read_capacity_table", args)
    rows = _rows(store, ctx, answer)
    assert [row["item_id"] for row in rows] == ["id-1", "id-2"]
    assert answer.summary["count"] == 3 and answer.summary["ordered_by"]["cut"]
    result = store.get_result(ctx, answer.refs_out.result_ref)
    assert result.narrowed is not None and result.narrowed.asked == 3 and result.narrowed.outside == 1


def test_a_column_the_table_does_not_hold_is_refused_before_any_read(fake_ng, ctx, store, clock):
    args = {**_world(fake_ng), "derived": [{"op": "percent_of", "a": "capacity", "b": "total"}]}
    outcome = call_tool("read_capacity_table", tool_ctx(call=ctx, clock=clock), store, fake_ng, args)
    assert not outcome.ok and outcome.refusal_code == "malformed_request"
    assert "'capacity'" in outcome.refusal.message and "total" in outcome.refusal.message
    assert outcome.ng_calls == []


def test_a_table_without_derived_or_order_reads_as_before(fake_ng, run, ctx, store):
    answer = run("read_capacity_table", _world(fake_ng))
    rows = _rows(store, ctx, answer)
    assert [row["item_id"] for row in rows] == ["id-0", "id-1", "id-2"]
    assert "ordered_by" not in answer.summary and "derived_1" not in rows[0]


#: Used is 50 %, 90 % and 75 % of total.
USED_SHARE = [{"op": "percent_of", "a": "used", "b": "total"}]


def _env(ctx, store, ng, clock, ref: str) -> ComposeEnv:
    return ComposeEnv(ctx=ctx, store=store, ng=ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                      fresh_results={ref})


def test_a_filter_on_a_share_keeps_the_pools_above_it_and_the_count_says_how_many(fake_ng, run, ctx, store, clock):
    # live, 4 Oct 2026: "which datastores are more than 80 percent full?" listed all 19 datastores
    args = {**_world(fake_ng), "derived": USED_SHARE, "filter": [{"column": "derived_1", "op": "gt", "value": 70}]}
    answer = run("read_capacity_table", args)
    rows = _rows(store, ctx, answer)
    assert [row["item_id"] for row in rows] == ["id-1", "id-2"]
    assert answer.summary["judged"] == {"set_size": 3, "passed": 2, "not_passed": 1, "undecided": 0}
    result = store.get_result(ctx, answer.refs_out.result_ref)
    assert result.narrowed is not None and result.narrowed.asked == 3 and result.narrowed.outside == 1
    composed = compose_answer([{"kind": "count", "result_refs": [result.ref]}], _env(ctx, store, fake_ng, clock,
                                                                                    result.ref))
    assert not composed.failed, composed.parts[0].claim.get("verification")
    assert composed.parts[0].claim["count"] == 2


def test_a_filter_no_pool_passes_answers_none_passed(fake_ng, run, ctx, store, clock):
    args = {**_world(fake_ng), "derived": USED_SHARE, "filter": [{"column": "derived_1", "op": "gt", "value": 95}]}
    answer = run("read_capacity_table", args)
    assert _rows(store, ctx, answer) == [] and answer.summary["judged"]["passed"] == 0
    assert answer.empty is not None and "matched" in answer.empty.statement
    composed = compose_answer([{"kind": "none_passed", "result_refs": [answer.refs_out.result_ref]}],
                              _env(ctx, store, fake_ng, clock, answer.refs_out.result_ref))
    assert not composed.failed, composed.parts[0].claim.get("verification")


def test_a_filter_on_a_column_the_table_does_not_hold_is_refused_before_any_read(fake_ng, ctx, store, clock):
    args = {**_world(fake_ng), "filter": [{"column": "derived_1", "op": "gt", "value": 80}]}
    outcome = call_tool("read_capacity_table", tool_ctx(call=ctx, clock=clock), store, fake_ng, args)
    assert not outcome.ok and outcome.refusal_code == "malformed_request"
    assert "filter[1].column" in outcome.refusal.message and outcome.ng_calls == []
