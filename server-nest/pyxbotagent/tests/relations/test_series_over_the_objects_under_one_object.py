"""The series of the objects under one object ("show a graph of the interfaces of FgT1"): a scope of a kind under a
container is read in one series call. When the thread already holds exactly that set (the children relations
listed), it is read as that set and not listed again; otherwise the scope is counted and listed once. A scope of
more objects than one answer draws is refused with the way forward."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

import pytest

from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef
from pyxbotagent.testing import SAMPLE_NOW_MS
from pyxbotagent.tools import measure, relations  # noqa: F401 - registers the tools
from pyxbotagent.tools.measure import MAX_SERIES_OBJECTS
from pyxbotagent.testing.ng_rows import root_parent

HOUR_MS = 3_600_000
LAST_HOUR = {"kind": "rolling", "rolling": "lastHour"}
ITEMS = "architecture/items"
SERIES = "exporter/timeseries"
#: (the container's platform and kind, the kind of its children, the metric read on them)
CASES = [("vmware", "esxi", "vm", "cpu_percent"), ("sanbrcd", "switch", "sanport", "port_in")]


def _metric(store, ctx, platform: str, kind: str, key: str) -> str:
    ref = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric", grain=Grain(platform=platform, kind=kind),
                     key=key, unit="percent", label=key, source="ng-metadata",
                     origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, ref)
    return ref.ref


def _children(platform: str, kind: str, count: int, prefix: str = "id") -> list[dict[str, Any]]:
    return [{"item_id": f"{prefix}-{kind}-{n}", "label": f"{kind}{n}", "hw_type": platform, "subsystem": kind,
             "depth": 1, "is_root": False} for n in range(count)]


def _series(estate, ids: list[str], key: str) -> None:
    start, end = (SAMPLE_NOW_MS - HOUR_MS) // 1000, SAMPLE_NOW_MS // 1000
    at = datetime.fromtimestamp((SAMPLE_NOW_MS - 10 * 60_000) / 1000, tz=timezone.utc).isoformat()
    estate.ng.add("POST", SERIES, body={"uuids": ids, "metric": [key], "start": start, "end": end,
                                        "overrideInterval": 5, "format": "json"},
                  response={"metadata": {"total": len(ids), "interval": 5, "start": start, "end": end},
                            "items": [{"item_id": one, "label": one, "unit": "percent",
                                       "timeseries": {at: float(n)}} for n, one in enumerate(ids)]})


@pytest.mark.parametrize("platform, box, kind, key", CASES)
def test_the_set_relations_listed_is_read_as_that_set_in_one_series_call(run, estate, store, ctx, platform, box,
                                                                         kind, key):
    container = estate.architecture().hold("box-1", "Box1", platform, box)
    rows = _children(platform, kind, 15)
    estate.relations("box-1", {"direction": "children", "kind": kind}, rows)
    listed = run("relations", {"object_ref": container.ref, "direction": "children", "kind": kind}).answer
    ids = [row["item_id"] for row in rows]
    _series(estate, ids, key)

    outcome = run("read_series", {"subject": {"scope": {"kind": kind, "container_ref": container.ref}},
                                  "measure_ref": _metric(store, ctx, platform, kind, key), "period": LAST_HOUR})
    assert outcome.ok, outcome.to_json()
    # no listing: the one series call over exactly the held set (NG's data status is asked beside a thin course)
    assert [path for method, path in [(one[0], one[1]) for one in estate.ng.requests]
            if method == "POST" and path != "data_status"] == [SERIES]
    assert estate.bodies(SERIES)[0]["uuids"] == ids
    assert ITEMS not in estate.paths()
    result = store.get_result(ctx, outcome.answer.refs_out.result_ref)
    assert result.subject.selection_ref == listed.refs_out.selection_ref
    assert len(outcome.answer.extras["series"]) == 15


@pytest.mark.parametrize("platform, box, kind, key", CASES)
def test_counterexample_a_held_set_of_another_container_is_not_taken_for_this_one(run, estate, store, ctx, platform,
                                                                                  box, kind, key):
    other = estate.architecture().hold("box-2", "Box2", platform, box)
    container = estate.hold("box-1", "Box1", platform, box)
    estate.relations("box-2", {"direction": "children", "kind": kind}, _children(platform, kind, 3, prefix="other"))
    run("relations", {"object_ref": other.ref, "direction": "children", "kind": kind})
    subject = {"subsystem": kind, "hw_type": platform, "container": {"item_id": "box-1"}}
    ids = [f"id-{kind}-{n}" for n in range(4)]
    estate.ng.add("POST", ITEMS, body={"subject": subject, "count": True}, response={"count": 4, "items": []})
    estate.ng.add("POST", ITEMS, body={"subject": subject, "page": 1, "limit": 1000},
                  response={"count": 4, "page": 1, "limit": 1000,
                            "items": [{"item_id": one, "label": one, "hw_type": platform, "subsystem": kind,
                                       **root_parent("Box1", "box-1")} for one in ids]})
    _series(estate, ids, key)

    outcome = run("read_series", {"subject": {"scope": {"kind": kind, "container_ref": container.ref}},
                                  "measure_ref": _metric(store, ctx, platform, kind, key), "period": LAST_HOUR})
    assert outcome.ok, outcome.to_json()
    assert estate.bodies(SERIES)[0]["uuids"] == ids
    assert estate.bodies(ITEMS)[0]["count"] is True
    assert store.get_result(ctx, outcome.answer.refs_out.result_ref).subject.scope["container_ref"] == container.ref


def test_counterexample_more_objects_than_one_answer_draws_are_refused_with_the_way_forward(run, estate, store, ctx):
    container = estate.architecture().hold("box-1", "Box1", "vmware", "esxi")
    subject = {"subsystem": "vm", "hw_type": "vmware", "container": {"item_id": "box-1"}}
    estate.ng.add("POST", ITEMS, body={"subject": subject, "count": True},
                  response={"count": MAX_SERIES_OBJECTS + 1, "items": []})
    outcome = run("read_series", {"subject": {"scope": {"kind": "vm", "container_ref": container.ref}},
                                  "measure_ref": _metric(store, ctx, "vmware", "vm", "cpu_percent"),
                                  "period": LAST_HOUR})
    assert outcome.refusal_code == "unsupported"
    assert outcome.refusal.detail["objects"] == MAX_SERIES_OBJECTS + 1
    assert "selection_ref" in outcome.refusal.detail["next_step"]
