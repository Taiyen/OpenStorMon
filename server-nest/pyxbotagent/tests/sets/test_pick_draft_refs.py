"""A pick says the refs a claim draft over it must name, so the model copies them instead of making one up."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose import ComposeEnv, compose_answer
from pyxbotagent.core.model import Grain
from pyxbotagent.core.period import window_of
from pyxbotagent.core.refs import (Column, Freshness, MeasureOrigin, MeasureRef, Order, Recipe, Result, Selection,
                             SelectionOrigin, Subject, pending_data)
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog

LAST_DAY = {"kind": "rolling", "rolling": "lastDay"}


def _stored(store, ctx, *, tool: str, rows: list[dict[str, Any]], measure_refs: list[str],
            columns: list[Column] | None = None) -> Result:
    window = window_of(LAST_DAY, timezone="Europe/Prague", now_ms=SAMPLE_NOW_MS)
    result_ref = store.allocate_ref(ctx, "r")
    selection_ref = store.allocate_ref(ctx, "s")
    recipe = Recipe(tool=tool, args={"subject": {"selection_ref": selection_ref}, "period": LAST_DAY}, window=window)
    result = store.put_result(ctx, Result(
        ref=result_ref, tool=tool, recipe=recipe,
        subject=Subject(selection_ref=selection_ref, measure_refs=measure_refs), shape="rows",
        columns=columns or [], row_count=len(rows), window=window, values_mode="avg" if measure_refs else None,
        complete=True, freshness=Freshness(read_at=SAMPLE_NOW_MS), data=pending_data(SAMPLE_NOW_MS),
        created_at=SAMPLE_NOW_MS), {"rows": rows})
    ids = [row["item_id"] for row in rows if row.get("item_id")]
    store.put_selection(ctx, Selection(
        ref=selection_ref, recipe=recipe, item_ids=list(dict.fromkeys(ids)), complete=True,
        order=Order(by="name", direction="asc", label="by name"),
        total_count=len(set(ids)), origin=SelectionOrigin(turn_seq=1, operation="tool"), result_ref=result_ref,
        created_at=SAMPLE_NOW_MS))
    return result


def _metric(store, ctx) -> MeasureRef:
    measure = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                         grain=Grain(platform="vmware", kind="vm"), key="cpu_usage_proc", unit="%", label="Usage",
                         source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, measure)
    return measure


def _compose(store, ctx, clock, fake_ng, fresh: set[str], *drafts: dict[str, Any]):
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results=fresh)
    return compose_answer(list(drafts), env)


def test_a_pick_names_the_measure_its_value_was_read_for_and_a_draft_copying_it_is_verified(
        call, allow, make_object, store, ctx, clock, fake_ng):
    measure = _metric(store, ctx)
    top = make_object("id-9", "db9")
    rows = [{"item_id": "id-3", "label": "db3", "value": 55.0, "unit": "%"},
            {"item_id": "id-9", "label": "db9", "value": 91.0, "unit": "%"}]
    source = _stored(store, ctx, tool="read_metrics", rows=rows, measure_refs=[measure.ref],
                     columns=[Column(key="value", label="Usage", unit="%", kind="number")])
    allow(["id-3", "id-9"])

    outcome = call("pick_from_result", {"result_ref": source.ref, "rule": "max"})
    assert outcome.ok, outcome.to_json()
    answer = outcome.answer
    assert answer.extras["measure_ref"] == measure.ref and answer.summary["measure_ref"] == measure.ref
    assert not any("no measure" in note for note in answer.notes)
    pick = answer.refs_out.result_ref
    assert store.get_result(ctx, pick).summary["measure_refs"] == [measure.ref]

    composed = _compose(store, ctx, clock, fake_ng, {source.ref, pick},
                        {"kind": "value", "subject": {"object_refs": [top.ref], "selection_ref": None},
                         "result_refs": [pick], "measure_ref": answer.extras["measure_ref"],
                         "row": {"object_ref": top.ref}})
    assert composed.verified == 1 and composed.failed == 0
    claim = composed.parts[0].claim
    assert claim["measure_ref"] == measure.ref and claim["value"]["number"] == 91.0
    assert claim["source"]["derived"] == {"operation": "max", "from_result": source.ref}


def test_a_pick_of_a_row_read_for_no_measure_says_it_holds_no_measured_value(call, allow, store, ctx, clock,
                                                                             fake_ng, make_object):
    target = make_object("id-1", "array-1", platform="nimble", kind="array")
    events = [{"item_id": "id-1", "label": "array-1", "severity": "warning", "time": SAMPLE_NOW_MS - 60_000,
               "value": 3.0},
              {"item_id": "id-1", "label": "array-1", "severity": "warning", "time": SAMPLE_NOW_MS - 120_000,
               "value": 4.0}]
    source = _stored(store, ctx, tool="alert_events", rows=events, measure_refs=[])
    allow(["id-1"])

    answer = call("pick_from_result", {"result_ref": source.ref, "rule": "first"}).answer
    assert answer.extras["measure_ref"] is None and answer.summary["measure_refs"] == []
    pick = answer.refs_out.result_ref
    said = [note for note in answer.notes if "no measure" in note]
    assert len(said) == 1 and pick in said[0] and "not a measured value" in said[0]

    composed = _compose(store, ctx, clock, fake_ng, {source.ref, pick},
                        {"kind": "value", "subject": {"object_refs": [target.ref], "selection_ref": None},
                         "result_refs": [pick], "measure_ref": None, "row": {"object_ref": target.ref}})
    assert composed.verified == 0
