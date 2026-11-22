"""K16: a line said beside a value (another line of XorMon's chart, a size of XorMon's capacity row) is shown by this answer,
though read by XorMon's key instead of its own measure ref. The notes that offer what an answer left out (a chart's other
lines, the other measures a word covers) never offer it again; when XorMon failed to read it, they still do. Every name
here is made up."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.catalog.metadata import grain_path, version_path
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.period import periods_said, window_of
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, ObjectRef, Origin, PageChart
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import identity, measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.measure import AGGREGATE_PATH, SERIES_PATH
from pyxbotagent.tools.registry import REGISTRY
from pyxbotagent.tools.state import CAPACITY_PATH

ZONE = "Europe/Prague"
TIB = 1024 ** 4
GIB = 1024 ** 3
FAILED = {"status": 502, "body": "Bad Gateway"}
CLASS_OF = {"quantumscalar": "tape", "ibmts4500": "tape", "vmware": "virtualization", "compellent": "storage",
            "3par": "storage"}


def _metric(key: str, label: str, unit: str, shortcut: str) -> dict[str, Any]:
    return {"metric": key, "label": label, "unit": unit, "shortcut": shortcut}


DRIVES = [_metric("drives_with_cartridge", "Used Drives", "count", "count"),
          _metric("drives_total", "Total Drives", "count", "count")]
MEMORY = [_metric("mem_consumed", "Consumed", "bytes", "B"), _metric("mem_granted", "Granted", "bytes", "B")]
CAPACITY = [_metric("capacity_total", "Capacity total", "bytes", "B"),
            _metric("capacity_used", "Capacity used", "bytes", "B"),
            _metric("capacity_free", "Capacity free", "bytes", "B"),
            _metric("capacity_used_percent", "Capacity used %", "percent", "%")]
METRICS = {("quantumscalar", "device"): DRIVES, ("ibmts4500", "device"): DRIVES, ("vmware", "vm"): MEMORY,
           ("compellent", "pool"): CAPACITY, ("3par", "pool"): CAPACITY}


def _chart(title: str, kind: str, *keys: str) -> dict[str, Any]:
    return {"title": title, "within": None, "place": "overview", "children": False, "total": False,
            "metrics": [{"metric": key, "subsystem": kind} for key in keys]}


CHARTS = {("quantumscalar", "device"): [_chart("Drive Statistics", "device", "drives_total", "drives_with_cartridge")],
          ("ibmts4500", "device"): [_chart("Drive Statistics", "device", "drives_total", "drives_with_cartridge")],
          ("vmware", "vm"): [_chart("Memory", "vm", "mem_consumed", "mem_granted")]}


@pytest.fixture
def page_definitions(clock):
    # NG states its page definitions only under a revision the cache checks
    cache = NgMetadataCache(clock=clock, revision_every_s=60)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


def _installation(ng, platform: str, kind: str) -> None:
    class_ = CLASS_OF[platform]
    if (platform, kind) in CHARTS:
        ng.add("GET", version_path(), response={"definitions_revision": "r1"})
        ng.add("GET", grain_path(class_, platform, kind, "charts"),
               response={"statusCode": 200, "data": CHARTS[(platform, kind)]})
    ng.add("GET", "architecture/classes", response=[{"class": class_, "label": class_, "active": True}])
    ng.add("GET", f"architecture/class/{class_}/hw_types", response=[{"hw_type": platform, "label": platform}])
    ng.add("GET", grain_path(class_, platform, kind, "metrics"), response=METRICS[(platform, kind)])


def _object(store, ctx, platform: str, kind: str, item_id: str, name: str) -> str:
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_=CLASS_OF[platform], platform=platform,
                    kind=kind, name=name, verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase=name))
    store.put_object_ref(ctx, ref)
    return ref.ref


def _measure(store, ctx, platform: str, kind: str, key: str, *, word: str | None = None,
             chart: str | None = None) -> str:
    """A measure the conversation holds: offered under the person's word, or under a chart of XorMon's page."""
    row = next(one for one in METRICS[(platform, kind)] if one["metric"] == key)
    page_chart = PageChart(title=chart, children=False, total=False) if chart else None
    ref = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric", grain=Grain(platform=platform, kind=kind),
                     key=key, unit=row["unit"], shortcut=row["shortcut"], label=row["label"], source="ng-metadata",
                     origin=MeasureOrigin(turn_seq=1, how="capabilities", offered_under=word or chart, phrase=word,
                                          page_chart=page_chart))
    store.put_measure_ref(ctx, ref)
    return ref.ref


def _iso(ms: int) -> str:
    return datetime.fromtimestamp(ms / 1000, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")


def _week_with_a_line(ng, platform: str, kind: str, key: str, values: list[float], line: str, line_value: float,
                      unit: str, *, fails: bool) -> None:
    """A week's course of `key` on one object, and the average of the chart's other line XorMon answers (or fails)."""
    window = window_of({"kind": "rolling", "rolling": "lastWeek"}, timezone=ZONE, now_ms=SAMPLE_NOW_MS)
    ng.add("POST", SERIES_PATH, body={"uuids": ["obj-1"], "metric": [key], "start": window.from_ // 1000,
                                      "end": window.to // 1000, "overrideInterval": 60, "format": "json"},
           response={"metadata": {"start": window.from_ // 1000, "end": window.to // 1000},
                     "items": [{"item_id": "obj-1", "label": "obj", "timeseries": {
                         _iso(window.from_ + index * 3_600_000): value for index, value in enumerate(values)}}]})
    body = {"values": "avg", "metric": [line], "scope": {"kind": kind, "platforms": [platform], "item_ids": ["obj-1"]},
            "start": window.from_, "end": window.to}
    if fails:
        ng.add("POST", AGGREGATE_PATH, body=body, error=FAILED)
        return
    ng.add("POST", AGGREGATE_PATH, body=body, response={
        "metadata": {"total": 1, "returned": 1, "interval": 1, "metric": [line],
                     "coverage": [{"platform": platform, "key": line, "items_count": 1}]},
        "items": [{"item_id": "obj-1", "label": "obj", "hw_type": platform, "subsystem": kind, "contributed_key": line,
                   "unit": unit, "value": line_value}]})


def _free_space_now(ng, platform: str, *, fails: bool) -> None:
    """Free space right now, and XorMon's capacity row of the pool (or XorMon failing on it)."""
    window = window_of({"kind": "latest"}, timezone=ZONE, now_ms=SAMPLE_NOW_MS)
    ng.add("POST", AGGREGATE_PATH, body={"values": "last", "metric": ["capacity_free"],
                                         "scope": {"kind": "pool", "platforms": [platform], "item_ids": ["obj-1"]},
                                         "start": window.from_, "end": window.to},
           response={"metadata": {"total": 1, "returned": 1, "interval": 1, "metric": ["capacity_free"],
                                  "coverage": [{"platform": platform, "key": "capacity_free", "items_count": 1}]},
                     "items": [{"item_id": "obj-1", "label": "array_total", "hw_type": platform, "subsystem": "pool",
                                "contributed_key": "capacity_free", "unit": "bytes", "value": 1.2 * TIB}]})
    ng.add("POST", AGGREGATE_PATH, body={"uuids": ["obj-1"], "metric": ["capacity_free"], "values": "last",
                                         "start": window.from_, "end": window.to}, response={"items": []})
    body = {"format": "json", "include_analyzer_state": True, "uuids": ["obj-1"],
            "subject": {"hw_type": platform, "subsystem": "pool"}, "subsystem": "pool"}
    if fails:
        ng.add("POST", CAPACITY_PATH, body=body, error=FAILED)
        return
    ng.add("POST", CAPACITY_PATH, body=body, response={"analyzer_active": True, "items": [
        {"item_id": "obj-1", "label": "array_total", "parent": "array01",
         "data": {"capacity_total": 6.0 * TIB, "capacity_used": 2.9 * TIB, "capacity_free": 1.2 * TIB,
                  "capacity_used_percent": 48.3, "days_to_90%": 120}}]})


def _answer(store, ctx, ng, clock, tool: str, sentence: str, obj: str, metric: str,
            period: dict[str, Any]) -> tuple[dict[str, Any], list[str]]:
    """The composed claim of one value read by `tool`, and the notes said with it."""
    outcome = REGISTRY.call(tool, tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(), clock=clock), store,
                            ng, {"subject": {"object_ref": obj}, "measure_ref": metric, "period": period})
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    assert outcome.ok, outcome.to_json()
    result = outcome.answer.refs_out.result_ref
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={result}, said=periods_said(sentence))
    draft = {"kind": "value", "subject": {"object_refs": [obj], "selection_ref": None}, "result_refs": [result],
             "measure_ref": metric, "row": {"object_ref": obj}}
    message = build_message(compose_answer([draft], env), thread_id=ctx.thread_id, turn_seq=1, created_at=clock(),
                            trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    [claim] = message["claims"]
    notes = [badge["text"] for block in message["blocks"] for badge in block.get("badges") or []
             if badge["kind"] == "note"]
    return claim, notes


WEEK = {"kind": "rolling", "rolling": "lastWeek"}
# platform, kind, the measure read, NG's other line of its chart, their labels, that line's value and unit, and
# the line's name when offered under the chart
CHART_CASES = [("quantumscalar", "device", "drives_with_cartridge", "drives_total", "Drive Statistics",
                "Total Drives", 4.0, "count", "4", "Total Drives"),
               ("ibmts4500", "device", "drives_with_cartridge", "drives_total", "Drive Statistics",
                "Total Drives", 4.0, "count", "4", "Total Drives"),
               ("vmware", "vm", "mem_consumed", "mem_granted", "Memory", "Granted", 8.0 * GIB, "bytes", "8 GiB",
                "Memory granted")]


@pytest.mark.parametrize(("platform", "kind", "key", "line", "chart", "label", "value", "unit", "text", "told"),
                         CHART_CASES)
def test_a_measure_offered_under_ngs_chart_is_not_told_to_miss_the_line_said_beside_it(
        store, ctx, fake_ng, clock, page_definitions, platform, kind, key, line, chart, label, value, unit, text, told):
    _installation(fake_ng, platform, kind)
    obj = _object(store, ctx, platform, kind, "obj-1", "obj")
    metric = _measure(store, ctx, platform, kind, key, chart=chart)
    _measure(store, ctx, platform, kind, line, chart=chart)
    _week_with_a_line(fake_ng, platform, kind, key, [3.0, 2.0, 3.0] * 56, line, value, unit, fails=False)

    claim, notes = _answer(store, ctx, fake_ng, clock, "read_series", f"Show the {chart} of obj for the last week",
                           obj, metric, WEEK)

    assert claim["text"].endswith(f"XorMon's {chart} chart also shows {label}: average {text}.")
    assert [(one["what"], one.get("key")) for one in claim["beside"]] == [("shown_with", line)]
    assert not [note for note in notes if "not in this answer" in note], notes


@pytest.mark.parametrize(("platform", "kind", "key", "line", "chart", "label", "value", "unit", "text", "told"),
                         CHART_CASES)
def test_a_line_ng_failed_to_read_beside_is_still_offered_under_its_chart(
        store, ctx, fake_ng, clock, page_definitions, platform, kind, key, line, chart, label, value, unit, text, told):
    _installation(fake_ng, platform, kind)
    obj = _object(store, ctx, platform, kind, "obj-1", "obj")
    metric = _measure(store, ctx, platform, kind, key, chart=chart)
    _measure(store, ctx, platform, kind, line, chart=chart)
    _week_with_a_line(fake_ng, platform, kind, key, [3.0, 2.0, 3.0] * 56, line, value, unit, fails=True)

    claim, notes = _answer(store, ctx, fake_ng, clock, "read_series", f"Show the {chart} of obj for the last week",
                           obj, metric, WEEK)

    assert label not in claim["text"] and not claim.get("beside")
    assert [note for note in notes if note.endswith("not in this answer.")] == [
        f"XorMon's {chart} chart also shows {told}; it is not in this answer."]


@pytest.mark.parametrize("platform", ["quantumscalar", "ibmts4500"])
def test_a_word_covering_a_line_said_beside_the_value_offers_nothing_more(
        store, ctx, fake_ng, clock, page_definitions, platform):
    _installation(fake_ng, platform, "device")
    obj = _object(store, ctx, platform, "device", "obj-1", "obj")
    metric = _measure(store, ctx, platform, "device", "drives_with_cartridge", word="drives")
    _measure(store, ctx, platform, "device", "drives_total", word="drives")
    _week_with_a_line(fake_ng, platform, "device", "drives_with_cartridge", [3.0, 2.0, 3.0] * 56, "drives_total",
                      4.0, "count", fails=False)

    claim, notes = _answer(store, ctx, fake_ng, clock, "read_series", "Show the drives of obj for the last week",
                           obj, metric, WEEK)

    assert claim["text"].endswith("XorMon's Drive Statistics chart also shows Total Drives: average 4.")
    assert not [note for note in notes if note.startswith("Shown:")], notes


@pytest.mark.parametrize("platform", ["quantumscalar", "ibmts4500"])
def test_a_word_still_offers_a_line_ng_failed_to_read_beside_the_value(
        store, ctx, fake_ng, clock, page_definitions, platform):
    _installation(fake_ng, platform, "device")
    obj = _object(store, ctx, platform, "device", "obj-1", "obj")
    metric = _measure(store, ctx, platform, "device", "drives_with_cartridge", word="drives")
    _measure(store, ctx, platform, "device", "drives_total", word="drives")
    _week_with_a_line(fake_ng, platform, "device", "drives_with_cartridge", [3.0, 2.0, 3.0] * 56, "drives_total",
                      4.0, "count", fails=True)

    claim, notes = _answer(store, ctx, fake_ng, clock, "read_series", "Show the drives of obj for the last week",
                           obj, metric, WEEK)

    assert "Total Drives" not in claim["text"]
    assert [note for note in notes if note.startswith("Shown:")] == [
        "Shown: Used Drives (count). XorMon also records Total Drives (count); ask for one of them by name."]


def _capacity_word(store, ctx, platform: str, *keys: str) -> str:
    """Free space read under the word 'capacity', which also covers the other keys; the ref of free space."""
    metric = _measure(store, ctx, platform, "pool", "capacity_free", word="capacity")
    for key in keys:
        _measure(store, ctx, platform, "pool", key, word="capacity")
    return metric


@pytest.mark.parametrize("platform", ["compellent", "3par"])
def test_the_capacity_row_said_beside_free_space_is_not_offered_again(store, ctx, fake_ng, clock, platform):
    _installation(fake_ng, platform, "pool")
    obj = _object(store, ctx, platform, "pool", "obj-1", "array_total")
    metric = _capacity_word(store, ctx, platform, "capacity_total", "capacity_used")
    _free_space_now(fake_ng, platform, fails=False)

    claim, notes = _answer(store, ctx, fake_ng, clock, "read_metrics", "How much capacity is left on array_total?",
                           obj, metric, {"kind": "latest"})

    assert claim["text"].endswith("XorMon also shows Capacity total 6 TiB and Capacity used 2.9 TiB.")
    assert [(one["what"], one.get("key")) for one in claim["beside"]] == [("capacity", "capacity_total"),
                                                                           ("capacity", "capacity_used")]
    assert not [note for note in notes if note.startswith("Shown:")], notes


@pytest.mark.parametrize("platform", ["compellent", "3par"])
def test_a_measure_of_the_word_the_capacity_row_did_not_say_is_still_offered(store, ctx, fake_ng, clock, platform):
    _installation(fake_ng, platform, "pool")
    obj = _object(store, ctx, platform, "pool", "obj-1", "array_total")
    metric = _capacity_word(store, ctx, platform, "capacity_total", "capacity_used", "capacity_used_percent")
    _free_space_now(fake_ng, platform, fails=False)

    _claim, notes = _answer(store, ctx, fake_ng, clock, "read_metrics", "How much capacity is left on array_total?",
                            obj, metric, {"kind": "latest"})

    # the percent is another unit: the row never says it beside a size, so it is the one offered
    assert [note for note in notes if note.startswith("Shown:")] == [
        "Shown: Capacity free (B), Capacity total (B) and Capacity used (B). XorMon also records Capacity used %; "
        "ask for one of them by name."]


@pytest.mark.parametrize("platform", ["compellent", "3par"])
def test_the_capacity_row_ng_failed_to_read_is_still_offered_under_the_word(store, ctx, fake_ng, clock, platform):
    _installation(fake_ng, platform, "pool")
    obj = _object(store, ctx, platform, "pool", "obj-1", "array_total")
    metric = _capacity_word(store, ctx, platform, "capacity_total", "capacity_used")
    _free_space_now(fake_ng, platform, fails=True)

    claim, notes = _answer(store, ctx, fake_ng, clock, "read_metrics", "How much capacity is left on array_total?",
                           obj, metric, {"kind": "latest"})

    assert "Capacity total" not in claim["text"] and not claim.get("beside")
    assert [note for note in notes if note.startswith("Shown:")] == [
        "Shown: Capacity free (B). XorMon also records Capacity total (B) and Capacity used (B); ask for one of them by "
        "name."]
