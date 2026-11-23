"""A row's kind is set once by the reading tool and carried through every pick, page, narrowing or combination of it."""

from __future__ import annotations

from typing import Any

from pyxbotagent.core import schemas
from pyxbotagent.core.refs import HOUR_MS, Freshness, Order, Recipe, Result, Selection, SelectionOrigin, Subject, pending_data
from pyxbotagent.testing import SAMPLE_NOW_MS
from pyxbotagent.tools.identity import ROW_KINDS

EVENTS = [{"item_id": "id-1", "label": "array-1", "severity": "warning", "time": SAMPLE_NOW_MS - 60_000},
          {"item_id": "id-1", "label": "array-1", "severity": "warning", "time": SAMPLE_NOW_MS - 120_000}]
SERIES = [{"item_id": "id-1", "label": "app01", "unit": "%", "points": [[1_000, 10.0], [2_000, 42.5]]}]


def _read(store, ctx, *, tool: str, rows: list[dict[str, Any]], summary: dict[str, Any],
          shape: str = "rows") -> tuple[Selection, Result]:
    result_ref = store.allocate_ref(ctx, "r")
    selection_ref = store.allocate_ref(ctx, "s")
    recipe = Recipe(tool=tool, args={"subject": {"selection_ref": selection_ref}})
    result = store.put_result(ctx, Result(
        ref=result_ref, tool=tool, recipe=recipe, subject=Subject(selection_ref=selection_ref), shape=shape,
        row_count=len(rows), summary=summary, complete=True, freshness=Freshness(read_at=SAMPLE_NOW_MS),
        data=pending_data(SAMPLE_NOW_MS), created_at=SAMPLE_NOW_MS), {"rows": rows})
    ids = list(dict.fromkeys(row["item_id"] for row in rows))
    selection = Selection(ref=selection_ref, recipe=recipe, item_ids=ids, complete=True, total_count=len(ids),
                          order=Order(label="as NG listed them"), origin=SelectionOrigin(turn_seq=1, operation="tool"),
                          result_ref=result_ref, created_at=SAMPLE_NOW_MS)
    store.put_selection(ctx, selection)
    return selection, result


def test_a_picked_event_stays_an_event_and_never_becomes_a_value(call, allow, store, ctx):
    _sel, events = _read(store, ctx, tool="alert_events", rows=EVENTS,
                         summary={"row_kind": "event", "rows_are": "alert events"})
    for rule in ("first", "last"):
        allow(["id-1"])
        answer = call("pick_from_result", {"result_ref": events.ref, "rule": rule}).answer
        kept = store.get_result(ctx, answer.refs_out.result_ref)
        schemas.validate(kept.to_json(), "result")
        for said in (kept.summary, answer.summary):
            assert said["row_kind"] == "event"
            assert events.ref in said["rows_are"] and "alert events" in said["rows_are"]


def test_a_sample_a_bin_and_a_whole_series_are_each_said_as_what_they_are(call, allow, make_set, store, ctx):
    _sel, series = _read(store, ctx, tool="read_series", rows=SERIES, shape="series",
                         summary={"row_kind": "series", "rows_are": "cpu series"})
    allow(["id-1"])
    peak = call("pick_from_result", {"result_ref": series.ref, "rule": "max", "series_index": 0}).answer
    assert peak.summary["row_kind"] == "sample"
    allow(["id-1"])
    whole = call("pick_from_result", {"result_ref": series.ref, "rule": "first"}).answer
    assert whole.summary["row_kind"] == "series"  # a row rule over series picks a whole series, as its source says

    spread = {"histograms": [{"key": "cpu", "unit": "%", "bins": [{"lower": 0, "upper": 50, "count": 3}]}],
              "rows": [{"item_id": "id-5", "name": "vm5", "value": 21.0}], "windows": []}
    _s, dist = make_set(["id-5"], tool="distribution", shape="distribution", data=spread)
    allow(["id-5"])
    fullest = call("pick_from_result", {"result_ref": dist.ref, "rule": "bin_with_most"}).answer
    assert fullest.summary["row_kind"] == "bin"


def test_a_source_that_says_nothing_about_its_rows_is_named_not_guessed(call, allow, store, ctx):
    _sel, events = _read(store, ctx, tool="alert_events", rows=EVENTS, summary={})
    allow(["id-1"])
    answer = call("pick_from_result", {"result_ref": events.ref, "rule": "first"}).answer
    assert "row_kind" not in answer.summary
    assert events.ref in answer.summary["rows_are"] and "alert_events" in answer.summary["rows_are"]


def test_a_page_of_a_selection_keeps_what_its_stored_rows_are_until_they_are_gone(call, allow, store, ctx, clock,
                                                                               fake_ng):
    rows = [{"item_id": f"id-{n}", "object_ref": None, "name": f"vm{n}", "platform": "vmware", "kind": "vm"}
            for n in range(3)]
    related, _r = _read(store, ctx, tool="relations", rows=rows,
                        summary={"row_kind": "related_object", "rows_are": "children of host-1"})
    words_only, _r = _read(store, ctx, tool="custom_groups", rows=rows, summary={"rows_are": "members of the group"})
    ids = [row["item_id"] for row in rows]
    allow(ids)
    allow(ids)
    first = call("read_selection", {"selection_ref": related.ref}).answer
    assert (first.summary["row_kind"], first.summary["rows_are"]) == ("related_object", "children of host-1")
    second = call("read_selection", {"selection_ref": words_only.ref}).answer
    assert "row_kind" not in second.summary and second.summary["rows_are"] == "members of the group"

    clock.advance(25 * HOUR_MS)  # the rows expire; the members are still held
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True, "properties": []},
                response=[{"item_id": one, "label": f"ng {one}"} for one in ids])
    later = call("read_selection", {"selection_ref": related.ref}).answer
    assert later.summary["row_kind"] == "object" and related.ref in later.summary["rows_are"]


def test_a_page_of_a_result_passes_its_row_kind_on(call, allow, store, ctx):
    _sel, events = _read(store, ctx, tool="alert_events", rows=EVENTS,
                         summary={"row_kind": "event", "rows_are": "alert events"})
    allow(["id-1"])
    page = call("read_result", {"result_ref": events.ref}).answer
    assert (page.summary["row_kind"], page.summary["rows_are"]) == ("event", "alert events")


def test_the_members_of_a_set_made_here_are_objects(call, allow, make_set, make_object, store, ctx):
    held = make_object("id-01", "app-one")
    a, _ = make_set(["id-00", "id-01", "id-02"])
    b, _ = make_set(["id-01", "id-02", "id-03"])
    allow(["id-01", "id-02"])
    both = call("combine_selections", {"op": "intersect", "a": a.ref, "b": b.ref}).answer
    allow(["id-00", "id-01", "id-02"])
    narrowed = call("narrow_selection", {"selection_ref": a.ref, "object_refs": [held.ref]}).answer
    for answer in (both, narrowed):
        kept = store.get_result(ctx, answer.refs_out.result_ref)
        assert kept.summary["row_kind"] == answer.summary["row_kind"] == "object"
        assert kept.summary["row_kind"] in ROW_KINDS
