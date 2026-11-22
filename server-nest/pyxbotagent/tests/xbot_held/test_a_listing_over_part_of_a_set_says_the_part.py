"""A listing over a read of part of a set NG counted is said as that part beside NG's count, never as the whole."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.translation import SAY_TOOL, translate
from pyxbotagent.core.parts import Coverage, CoveragePlatform
from pyxbotagent.testing import SAMPLE_NOW_MS
from pyxbotagent.tools import identity
from pyxbotagent.tools.companions import TIE_LOOK
from pyxbotagent.tools.measure import AGGREGATE_PATH

from .conftest import column, only
from pyxbotagent.testing.ng_rows import root_parent

HOUR_MS = 3_600_000
START = SAMPLE_NOW_MS - HOUR_MS
LATEST = {"kind": "latest"}
ITEMS = "architecture/items"
POOLS = {"class": "storage", "kind": "pool"}
TIB = 1024 ** 4
#: 23 pools on three platforms; Cohesity records no metric of the capacity family, so its 2 pools are not measured.
MEASURED = [(f"3par-pool-{n}", f"CPG_{n:02d}", "3par") for n in range(12)] + \
           [(f"unity-pool-{n}", f"Pool {n}", "unity") for n in range(9)]
UNMEASURED = [("cohesity-pool-0", "DefaultStoragePool", "cohesity"), ("cohesity-pool-1", "Archive", "cohesity")]


def _metrics(fake_ng) -> None:
    """NG's metric lists of the three pool kinds: Cohesity keeps no metric of the capacity family."""
    total = {"metric": "capacity_total", "label": "Total", "shortcut": "B", "unit": "bytes",
             "family": "capacity_total", "grain_default": True}
    for platform, metrics in (("3par", [total]), ("unity", [total]),
                              ("cohesity", [{"metric": "data_reduction", "label": "Data reduction", "shortcut": "",
                                             "unit": "ratio", "family": "data_reduction", "grain_default": True}])):
        fake_ng.add("GET", f"architecture/class/storage/hw_type/{platform}/subsystem/pool/metrics", response=metrics)


def _listing(bench, fake_ng) -> Any:
    """'how many storage pools are there?': NG lists all 23, the model is shown the first 20."""
    rows = [{"item_id": item_id, "label": name, "hw_type": platform, "class": "storage", "subsystem": "pool",
             **root_parent(f"{platform}-array", f"{platform}-array")}
            for item_id, name, platform in MEASURED + UNMEASURED]
    fake_ng.add("POST", ITEMS, body={"subject": {"class": "storage", "subsystem": "pool"}, "page": 1, "limit": 1000},
                response={"count": len(rows), "page": 1, "limit": 1000, "items": rows})
    listed = bench.run("list_objects", {"scope": POOLS}, sentence="how many storage pools are there?")
    first = only(bench.compose({"kind": "count", "result_refs": [listed.refs_out.result_ref]},
                               asked=[{"form": "which", "about": [listed.refs_out.selection_ref]}]))
    assert first["verification"]["passed"] and first["count"] == 23, first
    return listed


def _capacity(bench, fake_ng, listed, *, values: dict[str, float | None] | None = None,
              ordering: dict[str, Any] | None = None) -> Any:
    """'show them with capacity': the capacity family read over the listed set, right now."""
    measure = bench.metric("3par", "pool", "capacity_total", "Total", "bytes", family="capacity_total", precision=1)
    values = values if values is not None else {item_id: (n + 1) * TIB for n, (item_id, _name, _platform)
                                                in enumerate(MEASURED)}
    items = [{"item_id": item_id, "label": name, "hw_type": platform, "subsystem": "pool",
              **root_parent(f"{platform}-array", f"{platform}-array"), "contributed_key": "capacity_total",
              "unit": "bytes", "unit_shortcut": "B", "value": values.get(item_id)}
             for item_id, name, platform in MEASURED]
    body: dict[str, Any] = {"values": "last", "metric_family": "capacity_total", "unit": "bytes", "scope": POOLS,
                            "start": START, "end": SAMPLE_NOW_MS}
    if ordering is not None:
        items = sorted(items, key=lambda one: one["value"] or 0, reverse=True)[:ordering["limit"] + TIE_LOOK]
        body["ordering"] = {**ordering, "limit": ordering["limit"] + TIE_LOOK}
    bench.next_turn()
    _metrics(fake_ng)
    fake_ng.add("POST", AGGREGATE_PATH, body=body, response=_aggregate(items))
    stamped = [one for one in items if one["value"] is not None][:ordering["limit"] if ordering else None]
    if stamped:
        # the newest sample's time of each value shown is read once more, by the ids
        fake_ng.add("POST", AGGREGATE_PATH, body={"uuids": [one["item_id"] for one in stamped],
                                                  "metric": ["capacity_total"], "values": "last", "start": START,
                                                  "end": SAMPLE_NOW_MS},
                    response=_aggregate(stamped, sampled=True))
    args: dict[str, Any] = {"subject": {"selection_ref": listed.refs_out.selection_ref}, "measure_ref": measure,
                            "period": LATEST}
    if ordering is not None:
        args["ordering"] = ordering
    return bench.run("read_metrics", args, sentence="show them with capacity")


def _aggregate(items: list[dict[str, Any]], *, sampled: bool = False,
               coverage: list[dict[str, Any]] | None = None) -> dict[str, Any]:
    coverage = coverage or [{"platform": "3par", "key": "capacity_total", "items_count": 12},
                            {"platform": "unity", "key": "capacity_total", "items_count": 9},
                            {"platform": "cohesity", "key": None, "items_count": 2, "reason": "no_family"}]
    return {"metadata": {"total": len(items), "returned": len(items), "interval": 1, "coverage": coverage,
                         "windows": [{"label": "custom", "start": START // 1000, "end": SAMPLE_NOW_MS // 1000}]},
            "items": [{**one, "timeseries": {"2026-09-24T07:55:00.000Z": one["value"]}} if sampled else one
                      for one in items]}


def test_the_capacity_of_the_pools_listed_before_is_said_as_the_part_measured_of_the_whole(bench, fake_ng):
    bench.architecture()
    listed = _listing(bench, fake_ng)
    read = _capacity(bench, fake_ng, listed)
    assert read.page.rows_in_page == 20 and read.page.rows_in_selection == 21

    message = bench.compose({"kind": "count", "result_refs": [read.refs_out.result_ref]},
                            asked=[{"form": "which", "about": [listed.refs_out.selection_ref]}])

    claim = only(message)
    assert claim["kind"] == "count" and claim["verification"]["passed"], claim
    assert claim["count"] == 21 and claim["complete"] is False
    assert claim["text"].startswith("21 objects with a value of Capacity total (of the 23 objects asked)")
    [table] = [one for one in message["blocks"] if one["type"] == "table"]
    # every row the read holds is behind the table; the chat window shows the first page and offers the rest
    assert table["config"]["data_ref"]["total"] == 21 and len(table["config"]["rows_inline"]) == 20
    assert table["title"] == "21 objects with a value of Capacity total, of 23 asked"
    assert column(table, "value")[:2] == [TIB, 2 * TIB]
    notes = " ".join(one["text"] for one in table["badges"])
    assert "Cohesity" in notes and "not measured" in notes


def _in_czech(message: dict[str, Any], czech: str) -> Any:
    english = only(message)["text"]

    def model(request: dict[str, Any]) -> dict[str, Any]:
        asked = json.loads(request["messages"][-1]["content"])["texts"]
        return tool_calls((SAY_TOOL, {"texts": [czech if one == english else f"Česky: {one}" for one in asked]}))

    return translate(message, "cs", adapter=ScriptedAdapter([model]), profile_id="P-TEST", max_output_tokens=8000,
                     timeout_s=10.0, metadata={"thread_id": None, "turn_seq": 2, "call_no": 3})


def test_the_part_asked_in_czech_is_said_in_czech_with_both_numbers(bench, fake_ng):
    bench.architecture()
    listed = _listing(bench, fake_ng)
    read = _capacity(bench, fake_ng, listed)
    message = bench.compose({"kind": "count", "result_refs": [read.refs_out.result_ref]},
                            asked=[{"form": "which", "about": [listed.refs_out.selection_ref]}])

    said = _in_czech(message, "21 objektů s hodnotou Capacity total (z 23 dotázaných objektů) za poslední hodinu "
                              "(Sep 24 09:00-10:00, Europe/Prague).")

    assert said.ok, said.note
    [table] = [one for one in said.message["blocks"] if one["type"] == "table"]
    assert table["fallback_text"].startswith("21 objektů") and "z 23" in table["fallback_text"]
    assert table["title"] == "Česky: 21 objects with a value of Capacity total, of 23 asked"


def test_counterexample_a_czech_answer_that_drops_the_total_is_never_said(bench, fake_ng):
    bench.architecture()
    listed = _listing(bench, fake_ng)
    read = _capacity(bench, fake_ng, listed)
    message = bench.compose({"kind": "count", "result_refs": [read.refs_out.result_ref]})

    said = _in_czech(message, "21 objektů s hodnotou Capacity total za poslední hodinu (Sep 24 09:00-10:00, "
                              "Europe/Prague).")

    assert not said.ok and said.note == "answer kept in English: saying it in cs changed a number"
    [table] = [one for one in said.message["blocks"] if one["type"] == "table"]
    assert "(of the 23 objects asked)" in table["fallback_text"]


def test_counterexample_nothing_with_a_value_over_part_of_the_set_is_still_not_none(bench, fake_ng):
    bench.architecture()
    listed = _listing(bench, fake_ng)
    read = _capacity(bench, fake_ng, listed, values={})

    claim = only(bench.compose({"kind": "count", "result_refs": [read.refs_out.result_ref]}))

    assert not claim["verification"]["passed"]
    assert claim["verification"]["failed"][0].startswith(("R-COMPLETE", "R-COUNT-ZERO"))
    assert "0" not in claim["text"].split() and "none" not in claim["text"].lower().split()


def test_counterexample_a_ranking_over_part_of_the_set_is_never_counted(bench, fake_ng):
    bench.architecture()
    listed = _listing(bench, fake_ng)
    read = _capacity(bench, fake_ng, listed, ordering={"direction": "desc", "limit": 5})

    counted = only(bench.compose({"kind": "count", "result_refs": [read.refs_out.result_ref]}))
    assert not counted["verification"]["passed"]
    assert counted["verification"]["failed"][0].startswith("R-COMPLETE")

    message = bench.compose({"kind": "ranking", "result_refs": [read.refs_out.result_ref], "top_n": 5})
    assert only(message)["verification"]["passed"]
    assert any("Cohesity" in one["text"] for block in message["blocks"] for one in block["badges"])


def test_counterexample_a_whole_read_keeps_its_exact_count(bench, fake_ng):
    bench.architecture()
    listed = _listing(bench, fake_ng)
    measure = bench.metric("3par", "pool", "capacity_total", "Total", "bytes", family="capacity_total")
    selection = bench.store.get_selection(bench.ctx, listed.refs_out.selection_ref)
    rows = [{"item_id": item_id, "object_ref": None, "name": name, "platform": platform, "kind": "pool",
             "parent": None, "key": "capacity_total", "unit": "B", "value": TIB, "text": "1 TiB"}
            for item_id, name, platform in MEASURED]
    whole = bench.result("read_metrics", {"rows": rows, "set": None}, measures=[measure], selection=selection)

    claim = only(bench.compose({"kind": "count", "result_refs": [whole.ref]}))

    assert claim["verification"]["passed"] and claim["count"] == 21 and claim["complete"] is True
    assert " of the " not in claim["text"]


def test_counterexample_a_part_whose_whole_ng_never_counted_is_still_refused(bench, fake_ng):
    bench.architecture()
    measure = bench.metric("3par", "pool", "capacity_total", "Total", "bytes", family="capacity_total")
    rows = [{"item_id": item_id, "object_ref": None, "name": name, "platform": platform, "kind": "pool",
             "parent": None, "key": "capacity_total", "unit": "B", "value": TIB, "text": "1 TiB"}
            for item_id, name, platform in MEASURED]
    coverage = Coverage(platforms=[CoveragePlatform(platform="3par", kind="pool", status="covered"),
                                   CoveragePlatform(platform="cohesity", kind="pool", status="skipped",
                                                    reason_code="no_family")])
    part = bench.result("read_metrics", {"rows": rows, "set": None}, measures=[measure], complete=False,
                        coverage=coverage, scope={"kind": "pool"})

    claim = only(bench.compose({"kind": "count", "result_refs": [part.ref]}))

    assert not claim["verification"]["passed"]
    assert claim["verification"]["failed"][0].startswith("R-COMPLETE")


def _cut_listing(bench, fake_ng, monkeypatch) -> Any:
    """'list the online storage pools': NG counts 44, the listing keeps only the first 20 it is allowed to hold."""
    monkeypatch.setattr(identity, "MAX_SELECTION_ROWS", 20)
    pools = [(f"3par-pool-{n}", f"CPG_{n:02d}", "3par") for n in range(42)] + UNMEASURED
    rows = [{"item_id": item_id, "label": name, "hw_type": platform, "class": "storage", "subsystem": "pool",
             **root_parent(f"{platform}-array", f"{platform}-array")} for item_id, name, platform in pools]
    # a condition NG's measure door cannot take, so the rest of the set cannot be read by its scope
    online = [{"key": "status", "op": "eq", "value": "online"}]
    fake_ng.add("POST", ITEMS, body={"subject": {"class": "storage", "subsystem": "pool"}, "conditions": online,
                                     "page": 1, "limit": 1000},
                response={"count": len(rows), "page": 1, "limit": 1000, "items": rows})
    listed = bench.run("list_objects", {"scope": POOLS, "conditions": online}, sentence="list the online storage pools")
    held = bench.store.get_selection(bench.ctx, listed.refs_out.selection_ref)
    assert not held.complete and held.total_count == 44 and len(held.item_ids) == 20
    return listed


@pytest.mark.parametrize("without_value", [0, 2])
def test_counterexample_a_read_of_the_held_page_of_a_set_is_never_said_beside_the_whole(bench, fake_ng, monkeypatch,
                                                                                    without_value):
    bench.architecture()
    listed = _cut_listing(bench, fake_ng, monkeypatch)
    held = bench.store.get_selection(bench.ctx, listed.refs_out.selection_ref).item_ids
    measure = bench.metric("3par", "pool", "capacity_total", "Total", "bytes", family="capacity_total")
    bench.next_turn()
    _metrics(fake_ng)
    items = [{"item_id": item_id, "label": f"CPG_{n:02d}", "hw_type": "3par", "subsystem": "pool",
              **root_parent("3par-array", "3par-array"), "contributed_key": "capacity_total", "unit": "bytes",
              "unit_shortcut": "B", "value": None if n < without_value else TIB} for n, item_id in enumerate(held)]
    fake_ng.add("POST", AGGREGATE_PATH, body={"values": "last", "metric": ["capacity_total"], "start": START,
                                              "end": SAMPLE_NOW_MS,
                                              "scope": {"kind": "pool", "platforms": ["3par"], "item_ids": held}},
                response=_aggregate(items, coverage=[{"platform": "3par", "key": "capacity_total",
                                                      "items_count": len(held)}]))
    stamped = [one for one in items if one["value"] is not None]
    fake_ng.add("POST", AGGREGATE_PATH, body={"uuids": [one["item_id"] for one in stamped],
                                              "metric": ["capacity_total"], "values": "last", "start": START,
                                              "end": SAMPLE_NOW_MS},
                response=_aggregate(stamped, sampled=True))
    read = bench.run("read_metrics", {"subject": {"selection_ref": listed.refs_out.selection_ref},
                                      "measure_ref": measure, "period": LATEST}, sentence="show them with capacity")

    claim = only(bench.compose({"kind": "count", "result_refs": [read.refs_out.result_ref]},
                               asked=[{"form": "which", "about": [listed.refs_out.selection_ref]}]))

    assert not claim["verification"]["passed"]
    assert claim["verification"]["failed"][0].startswith("R-COMPLETE")
    assert "of the 44" not in claim["text"] and "of the 20" not in claim["text"]
