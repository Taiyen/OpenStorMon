"""A cut listing is read whole only through a door that takes its scope as listed; any other door reads the held rows."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS
from pyxbotagent.tools import measure

from .conftest import HELD, ITEMS, POOL_ROWS, only, table_of
from pyxbotagent.testing.ng_rows import root_parent

LAST_DAY = {"kind": "rolling", "rolling": "lastDay"}
END = SAMPLE_NOW_MS // 1000
SERIES_CAP = 16
#: 30 pools of one array: more than the listing holds, fewer than the series cap.
ARRAY_POOLS = [(f"big-{n}", f"CPG_{n:02d}", "3par") for n in range(30)]


def _items(rows: list[tuple[str, str, str]], parent: str | None = None) -> list[dict[str, Any]]:
    return [{"item_id": item_id, "label": name, "hw_type": platform, "class": "storage", "subsystem": "pool",
             **root_parent(parent or f"{platform}-array", parent or f"{platform}-array")}
            for item_id, name, platform in rows]


def _listed(bench, subject: dict[str, Any], scope: dict[str, Any], rows: list[tuple[str, str, str]], *,
            parent: str | None = None, sentence: str = "how many storage pools are there?") -> str:
    items = _items(rows, parent)
    bench.ng.add("POST", ITEMS, body={"subject": subject, "page": 1, "limit": 1000},
                 response={"count": len(items), "page": 1, "limit": 1000, "items": items})
    listed = bench.run("list_objects", {"scope": scope}, sentence=sentence)
    held = bench.store.get_selection(bench.ctx, listed.refs_out.selection_ref)
    assert not held.complete and len(held.item_ids) == HELD and held.total_count == len(rows)
    return held.ref


def _members_on_3par(bench, rows: list[tuple[str, str, str]]) -> None:
    """XorMon's pools of the measure's own platform, as the series door's scope is listed."""
    subject = {"subsystem": "pool", "hw_type": "3par", "class": "storage"}
    items = _items(rows)
    for body in ({"subject": subject, "count": True}, {"subject": subject, "count": True, "page": 1, "limit": 1000}):
        bench.ng.add("POST", ITEMS, body=body, response={"count": len(items)})
    bench.ng.add("POST", ITEMS, body={"subject": subject, "page": 1, "limit": 1000},
                 response={"count": len(items), "page": 1, "limit": 1000, "items": items})


def _series(bench, ids: list[str]) -> None:
    bench.ng.add("POST", measure.SERIES_PATH,
                 body={"uuids": ids, "metric": ["capacity_total"], "start": END - 86_400, "end": END,
                       "overrideInterval": 5, "format": "json"},
                 response={"metadata": {"start": END - 86_400, "end": END, "interval": 5},
                           "items": [{"item_id": one, "label": one, "hw_type": one.split("-")[0], "subsystem": "pool",
                                      "key": "capacity_total", "unit": "bytes",
                                      "timeseries": {"2026-09-24T07:55:00.000Z": 1.0}} for one in ids]})


def _trend(bench, s_1: str):
    return bench.call("read_series", {"subject": {"selection_ref": s_1}, "measure_ref": bench.metric(),
                                      "period": LAST_DAY}, sentence="show their capacity over the last 24 hours")


def _series_asked(bench) -> list[list[str]]:
    return [body["uuids"] for _method, path, body in bench.ng.requests if path == measure.SERIES_PATH]


def test_a_series_over_pools_of_five_platforms_is_refused_as_too_many_not_read_on_one(bench, cut, monkeypatch):
    monkeypatch.setattr(measure, "MAX_SERIES_OBJECTS", SERIES_CAP)
    bench.architecture()
    bench.capacity_metrics()  # every platform records the key, so the whole held set is read
    s_1 = _listed(bench, {"class": "storage", "subsystem": "pool"}, {"class": "storage", "kind": "pool"}, POOL_ROWS)
    bench.next_turn()
    # NG would answer a read of the 3PAR pools alone, so only the tool itself can keep it from standing for all 49
    _members_on_3par(bench, [one for one in POOL_ROWS if one[2] == "3par"])
    _series(bench, [one[0] for one in POOL_ROWS if one[2] == "3par"])

    out = _trend(bench, s_1)

    assert not out.ok, out.to_json()
    assert f"{HELD} objects is too many series" in out.refusal.message
    assert _series_asked(bench) == []


def test_a_series_over_pools_of_five_platforms_reads_the_held_rows_and_says_they_are_not_all(bench, cut):
    bench.architecture()
    bench.capacity_metrics()
    s_1 = _listed(bench, {"class": "storage", "subsystem": "pool"}, {"class": "storage", "kind": "pool"}, POOL_ROWS)
    bench.next_turn()
    held = [one[0] for one in POOL_ROWS[:HELD]]
    _members_on_3par(bench, [one for one in POOL_ROWS if one[2] == "3par"])
    _series(bench, held)

    read = bench.run("read_series", {"subject": {"selection_ref": s_1}, "measure_ref": bench.metric(),
                                     "period": LAST_DAY}, sentence="show their capacity over the last 24 hours")

    assert _series_asked(bench) == [held]
    result = bench.store.get_result(bench.ctx, read.refs_out.result_ref)
    assert result.subject.selection_ref == s_1 and not result.complete
    assert any(note.startswith(f"{s_1} is not the whole set") for note in read.notes), read.notes
    assert not any("read whole" in note for note in read.notes), read.notes


def test_held_pools_of_a_platform_keeping_no_such_metric_are_said_not_drawn_as_without_data(bench, cut):
    # night recheck 11 Oct: the series door reads one key by ids; NetApp's pools keep none, so they are not read
    bench.architecture()
    bench.capacity_metrics(without=("netapp",))
    s_1 = _listed(bench, {"class": "storage", "subsystem": "pool"}, {"class": "storage", "kind": "pool"}, POOL_ROWS)
    bench.next_turn()
    held = [one[0] for one in POOL_ROWS[:HELD] if one[2] != "netapp"]
    _members_on_3par(bench, [one for one in POOL_ROWS if one[2] == "3par"])
    _series(bench, held)

    read = bench.run("read_series", {"subject": {"selection_ref": s_1}, "measure_ref": bench.metric(),
                                     "period": LAST_DAY}, sentence="show their capacity over the last 24 hours")

    assert _series_asked(bench) == [held]
    said = read.summary[measure.SET_NOTE]
    assert "5 of the 20 objects (on netapp) do not record it, so they are not drawn" in said, said


@pytest.mark.parametrize("scope", [{"class": "storage", "kind": "pool", "platform": "3par"},
                                   {"class": "storage", "kind": "pool"}], ids=["platform named", "kind on one"])
def test_counterexample_a_cut_listing_on_the_measures_one_platform_is_read_whole(bench, cut, fake_ng, scope):
    if "platform" in scope:
        bench.architecture()
        subject = {"class": "storage", "subsystem": "pool", "hw_type": "3par"}
    else:
        fake_ng.add("GET", "architecture/classes", response=[{"class": "storage", "label": "Storage", "active": True}])
        fake_ng.add("GET", "architecture/class/storage/hw_types", response=[{"hw_type": "3par", "label": "3PAR"}])
        fake_ng.add("GET", "architecture/class/storage/hw_type/3par/subsystems",
                    response=[{"subsystem": "pool", "label": "Pool"}])
        subject = {"class": "storage", "subsystem": "pool"}
    s_1 = _listed(bench, subject, scope, ARRAY_POOLS, sentence="how many 3PAR pools are there?")
    bench.next_turn()
    _members_on_3par(bench, ARRAY_POOLS)
    whole = [one[0] for one in ARRAY_POOLS]
    _series(bench, whole)

    out = _trend(bench, s_1)

    assert out.ok, out.to_json()
    assert _series_asked(bench) == [whole]
    result = bench.store.get_result(bench.ctx, out.answer.refs_out.result_ref)
    assert result.complete and result.subject.selection_ref is None
    assert any(s_1 in note and "read whole" in note for note in out.answer.notes), out.answer.notes


def _array(bench) -> str:
    ref = ObjectRef(ref=bench.store.allocate_ref(bench.ctx, "o"), item_id="big-array", class_="storage",
                    platform="3par", kind="array", name="BigArray", verified_by="search", verified_at=SAMPLE_NOW_MS,
                    status="determined", candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase="BigArray"))
    bench.store.put_object_ref(bench.ctx, ref)
    return ref.ref


def test_properties_of_a_cut_listing_under_an_array_are_read_for_the_held_rows_not_refused(bench, cut, fake_ng):
    bench.architecture()
    array = _array(bench)
    rows = [(f"big-{n}", f"CPG_{n:02d}", "3par") for n in range(40)]
    s_1 = _listed(bench, {"subsystem": "pool", "class": "storage", "container": {"item_id": "big-array"}},
                  {"class": "storage", "kind": "pool", "container_ref": array}, rows, parent="BigArray",
                  sentence="list the pools of BigArray")
    held = [one[0] for one in rows[:HELD]]
    bench.next_turn()
    fake_ng.add("GET", "exporter/v1/props/3par/pool", response=[{"property_name": "raid", "label": "RAID"}])
    fake_ng.add("POST", "exporter/configuration", body={"uuids": held, "typed": True, "properties": ["raid"]},
                response=[{"item_id": item_id, "label": name, "hw_type": platform, "subsystem": "pool",
                           "parent": "BigArray",
                           "configuration": {"raid": {"raw": "R5", "value": "R5", "type": "text", "label": "RAID"}}}
                          for item_id, name, platform in rows[:HELD]])

    out = bench.call("read_properties", {"subject": {"selection_ref": s_1}, "properties": ["raid"]},
                     sentence="show their raid")

    assert out.ok, out.to_json()
    assert out.answer.page.rows_in_selection == HELD
    result = bench.store.get_result(bench.ctx, out.answer.refs_out.result_ref)
    assert result.subject.selection_ref == s_1 and not result.complete
    raid = out.answer.summary["property_refs"][0]["ref"]
    message = bench.compose({"kind": "property", "result_refs": [result.ref], "property": raid},
                            asked=[{"form": "which", "about": [s_1]}])
    assert only(message)["verification"]["passed"], message["claims"]
    badges = [one["text"] for one in table_of(message)["badges"]]
    assert any("does not cover the whole set" in one and f"XorMon counts {len(rows)}" in one for one in badges), badges
