"""K16: a size NG's capacity row keeps (free, used, total space), read right now for a few named objects, is said
with the other sizes of that row, each under NG's label of its metric - so 1.2 TiB free says of how much. The row is
read from NG in the same call; its forecast fields are no measures and never pass; a measure that is no size, a size
that is no capacity, or a row without the measure adds nothing. Every name here is made up."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.catalog.metadata import grain_path
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.period import periods_said, window_of
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.measure import AGGREGATE_PATH
from pyxbotagent.tools.registry import REGISTRY
from pyxbotagent.tools.state import CAPACITY_PATH

ZONE = "Europe/Prague"
TIB = 1024 ** 4
CAPACITY = [{"metric": "capacity_total", "label": "Capacity total", "unit": "bytes", "shortcut": "B"},
            {"metric": "capacity_used", "label": "Capacity used", "unit": "bytes", "shortcut": "B"},
            {"metric": "capacity_free", "label": "Capacity free", "unit": "bytes", "shortcut": "B"},
            {"metric": "capacity_used_percent", "label": "Capacity used %", "unit": "percent", "shortcut": "%"},
            {"metric": "io_rate", "label": "IO", "unit": "IOPS", "shortcut": "IOPS"},
            {"metric": "cache_size", "label": "Cache size", "unit": "bytes", "shortcut": "B"}]


def _installation(ng, platform: str) -> None:
    ng.add("GET", "architecture/classes", response=[{"class": "storage", "label": "Storage", "active": True}])
    ng.add("GET", "architecture/class/storage/hw_types", response=[{"hw_type": platform, "label": platform}])
    ng.add("GET", grain_path("storage", platform, "pool", "metrics"), response=CAPACITY)


def _object(store, ctx, platform: str) -> str:
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="pool-1", class_="storage", platform=platform,
                    kind="pool", name="array_total", verified_by="search", verified_at=SAMPLE_NOW_MS,
                    status="determined", candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase="array"))
    store.put_object_ref(ctx, ref)
    return ref.ref


def _measure(store, ctx, platform: str, key: str) -> str:
    row = next(one for one in CAPACITY if one["metric"] == key)
    ref = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                     grain=Grain(platform=platform, kind="pool"), key=key, unit=row["unit"], shortcut=row["shortcut"], label=row["label"], source="ng-metadata",
                     origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, ref)
    return ref.ref


def _latest(ng, platform: str, key: str, value: float, unit: str = "bytes"):
    window = window_of({"kind": "latest"}, timezone=ZONE, now_ms=SAMPLE_NOW_MS)
    ng.add("POST", AGGREGATE_PATH, body={"values": "last", "metric": [key],
                                         "scope": {"kind": "pool", "platforms": [platform], "item_ids": ["pool-1"]},
                                         "start": window.from_, "end": window.to},
           response={"metadata": {"total": 1, "returned": 1, "interval": 1, "metric": [key],
                                  "coverage": [{"platform": platform, "key": key, "items_count": 1}]},
                     "items": [{"item_id": "pool-1", "label": "array_total", "hw_type": platform, "subsystem": "pool",
                                "contributed_key": key, "unit": unit, "value": value}]})
    ng.add("POST", AGGREGATE_PATH, body={"uuids": ["pool-1"], "metric": [key], "values": "last",
                                         "start": window.from_, "end": window.to}, response={"items": []})


def _capacity(ng, platform: str, data: dict[str, Any] | None = None, error: dict[str, Any] | None = None) -> None:
    body = {"format": "json", "include_analyzer_state": True, "uuids": ["pool-1"],
            "subject": {"hw_type": platform, "subsystem": "pool"}, "subsystem": "pool"}
    if error is not None:
        ng.add("POST", CAPACITY_PATH, body=body, error=error)
        return
    ng.add("POST", CAPACITY_PATH, body=body, response={"analyzer_active": True, "items": [
        {"item_id": "pool-1", "label": "array_total", "parent": "array01", "data": data}]})


def _read(store, ctx, ng, clock, sentence: str, obj: str, metric: str):
    outcome = REGISTRY.call("read_metrics", tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(), clock=clock),
                            store, ng, {"subject": {"object_ref": obj}, "measure_ref": metric,
                                        "period": {"kind": "latest"}})
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    assert outcome.ok, outcome.to_json()
    return outcome.answer


def _said(store, ctx, clock, sentence: str, obj: str, metric: str, result: str) -> dict[str, Any]:
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={result}, said=periods_said(sentence))
    draft = {"kind": "value", "subject": {"object_refs": [obj], "selection_ref": None}, "result_refs": [result],
             "measure_ref": metric, "row": {"object_ref": obj}}
    message = build_message(compose_answer([draft], env), thread_id=ctx.thread_id, turn_seq=1, created_at=clock(),
                            trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    return message


ROW = {"capacity_total": 6.0 * TIB, "capacity_used": 2.9 * TIB, "capacity_free": 1.2 * TIB,
       "capacity_used_percent": 48.3, "days_to_90%": 120, "days_to_100%": "365+", "days_reason": None}


@pytest.mark.parametrize(("platform", "key", "value", "others"), [
    ("compellent", "capacity_free", 1.2 * TIB, [("Capacity total", "6 TiB"), ("Capacity used", "2.9 TiB")]),
    ("3par", "capacity_used", 2.9 * TIB, [("Capacity total", "6 TiB"), ("Capacity free", "1.2 TiB")])])
def test_free_or_used_space_right_now_is_said_with_the_rest_of_ngs_capacity_row(
        store, ctx, fake_ng, clock, platform, key, value, others):
    _installation(fake_ng, platform)
    obj, metric = _object(store, ctx, platform), _measure(store, ctx, platform, key)
    _latest(fake_ng, platform, key, value)
    _capacity(fake_ng, platform, ROW)
    sentence = "How much free space is left on array_total?"

    answer = _read(store, ctx, fake_ng, clock, sentence, obj, metric)

    [row] = store.read_result_data(ctx, answer.refs_out.result_ref)["rows"]
    # the percent is another unit and the forecast is no measure: neither is said beside a size
    assert [(one["label"], one["text"]) for one in row["beside"]["capacity"]] == others
    message = _said(store, ctx, clock, sentence, obj, metric, answer.refs_out.result_ref)
    [claim] = message["claims"]
    said = " and ".join(f"{label} {text}" for label, text in others)
    assert claim["text"].endswith(f"XorMon also shows {said}.")
    assert [one["what"] for one in claim["beside"]] == ["capacity", "capacity"]
    assert [block["type"] for block in message["blocks"]] == ["text", "value"]


def test_counterexample_a_capacity_row_without_the_measure_adds_nothing(store, ctx, fake_ng, clock):
    _installation(fake_ng, "compellent")
    obj, metric = _object(store, ctx, "compellent"), _measure(store, ctx, "compellent", "capacity_free")
    _latest(fake_ng, "compellent", "capacity_free", 1.2 * TIB)
    _capacity(fake_ng, "compellent", {"capacity_total": 6.0 * TIB, "days_to_90%": None})

    answer = _read(store, ctx, fake_ng, clock, "How much free space is left on array_total?", obj, metric)

    assert "beside" not in answer.rows[0]


@pytest.mark.parametrize("key", ["io_rate", "cache_size"])
def test_counterexample_a_measure_that_is_no_capacity_size_reads_no_capacity_row(store, ctx, fake_ng, clock, key):
    _installation(fake_ng, "compellent")
    obj, metric = _object(store, ctx, "compellent"), _measure(store, ctx, "compellent", key)
    _latest(fake_ng, "compellent", key, 5.0, unit="bytes" if key == "cache_size" else "IOPS")

    _read(store, ctx, fake_ng, clock, f"What is the {key} of array_total right now?", obj, metric)

    assert not [path for _method, path, _body in fake_ng.requests if path == CAPACITY_PATH]


def test_ng_failing_on_the_capacity_row_leaves_the_size_standing_with_a_note(store, ctx, fake_ng, clock):
    _installation(fake_ng, "compellent")
    obj, metric = _object(store, ctx, "compellent"), _measure(store, ctx, "compellent", "capacity_free")
    _latest(fake_ng, "compellent", "capacity_free", 1.2 * TIB)
    _capacity(fake_ng, "compellent", error={"status": 502, "body": "Bad Gateway"})

    answer = _read(store, ctx, fake_ng, clock, "How much free space is left on array_total?", obj, metric)

    assert answer.rows[0]["value"] == 1.2 * TIB and "beside" not in answer.rows[0]
    assert any("NG did not answer its capacity row" in note for note in answer.notes)
