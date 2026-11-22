"""K7: a capacity read without a forecast says the fill NG's row holds now (under NG's labels and units where the
cache holds them), never only offers it; a read that came back without values for named objects points at the
configuration properties NG keeps for their kind that may hold the same fact. Every name here is made up."""

from __future__ import annotations

from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import identity
from pyxbotagent.tools import measure  # noqa: F401 - registers read_metrics
from pyxbotagent.tools.registry import REGISTRY

GRAIN_PATH = "architecture/class/{class_}/hw_type/{platform}/subsystem/{kind}/{what}"
CAPACITY_METRICS = [{"metric": "capacity_used", "label": "Capacity used", "unit": "TiB"},
                    {"metric": "capacity_total", "label": "Capacity total", "unit": "TiB"},
                    {"metric": "capacity_free", "label": "Capacity free", "unit": "TiB"},
                    {"metric": "read_iops", "label": "Read IO", "unit": "IOPS"}]
POOL_PROPERTIES = [{"property_name": "used_percent", "label": "Used (%)"},
                   {"property_name": "capacity_gb", "label": "Capacity (GB)"},
                   {"property_name": "free_space_gb", "label": "Free space (GB)"},
                   {"property_name": "raid_level", "label": "RAID level"}]


def _held(estate, fake_ng, ctx, clock, *, platform: str, kind: str, metrics: list[dict[str, Any]] | None = None,
          properties: list[dict[str, Any]] | None = None, class_: str = "storage") -> None:
    """NG's definitions of one kind as earlier reads left them in the cache."""
    estate.architecture()
    view = identity.ng_metadata(tool_ctx(call=ctx, clock=clock), fake_ng).view
    if metrics is not None:
        fake_ng.add("GET", GRAIN_PATH.format(class_=class_, platform=platform, kind=kind, what="metrics"),
                    response=metrics)
        view.metrics(platform, kind)
    if properties is not None:
        fake_ng.add("GET", GRAIN_PATH.format(class_=class_, platform=platform, kind=kind, what="properties"),
                    params={"typed": True}, response=properties)
        view.properties(platform, kind)


def _capacity(run, fake_ng, put_object, *, kind: str, data: dict[str, Any] | None, item_id: str = "p-1",
              name: str = "array_total") -> tuple[str, Any]:
    ref = put_object(item_id, name, platform="3par", kind=kind)
    items = [{"item_id": item_id, "label": name, "parent": "array01", "data": data}] if data is not None else []
    fake_ng.add("POST", "exporter/capacity", body={
        "format": "json", "include_analyzer_state": True, "uuids": [item_id],
        "subject": {"hw_type": "3par", "subsystem": kind}, "subsystem": kind},
        response={"analyzer_active": False, "items": items})
    return ref, run("capacity_forecast", {"subject": {"object_ref": ref}}).answer


@pytest.fixture
def compose(ctx, store, clock):
    def claims(*drafts: dict[str, Any]) -> list[dict[str, Any]]:
        env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                         fresh_results={one.ref for one in store.list_results(ctx)})
        message = build_message(compose_answer(list(drafts), env), thread_id=ctx.thread_id, turn_seq=1,
                                created_at=clock(), trace=[], usage=None, turn_ms=0)
        assert not schemas.errors(message, "message")
        return message["claims"]

    return claims


@pytest.mark.parametrize(("kind", "name"), [("pool", "array_total"), ("volume", "vol_backup")])
def test_no_forecast_says_the_fill_held_now_under_ngs_labels(run, estate, fake_ng, put_object, ctx, clock, compose,
                                                             kind, name):
    _held(estate, fake_ng, ctx, clock, platform="3par", kind=kind, metrics=CAPACITY_METRICS)
    ref, answer = _capacity(run, fake_ng, put_object, kind=kind, name=name,
                            data={"capacity_used": 83, "capacity_total": 100, "capacity_free": 17})
    [claim] = compose({"kind": "forecast", "result_refs": [answer.refs_out.result_ref], "row": {"object_ref": ref}})
    assert claim["verification"]["passed"] and claim["days_to_threshold"] is None
    assert claim["text"].endswith("Its capacity now, as XorMon last read it: Capacity used 83 TiB, Capacity total "
                                  "100 TiB, Capacity free 17 TiB.")
    assert "You can ask" not in claim["text"]
    assert claim["capacity_now"]["capacity_used"] == "Capacity used 83 TiB"


def test_a_named_pool_without_capacity_values_points_at_the_properties_that_hold_its_fill(
        run, estate, fake_ng, put_object, ctx, clock):
    _held(estate, fake_ng, ctx, clock, platform="3par", kind="pool", metrics=CAPACITY_METRICS,
          properties=POOL_PROPERTIES)
    _ref, answer = _capacity(run, fake_ng, put_object, kind="pool", data=None)
    [note] = [one for one in answer.notes if "configuration properties" in one]
    assert "(Used (%), Capacity (GB), Free space (GB))" in note and "RAID level" not in note
    assert "read_properties" in note


def test_counterexample_without_held_definitions_the_road_is_named_without_names(run, estate, fake_ng, put_object):
    estate.architecture()
    _ref, answer = _capacity(run, fake_ng, put_object, kind="pool", data=None)
    [note] = [one for one in answer.notes if "configuration properties" in one]
    assert note.startswith("NG may keep their capacity as configuration properties of these objects: read them")


PRAGUE = ZoneInfo("Europe/Prague")
TODAY_MS = int(datetime(2026, 9, 24, tzinfo=PRAGUE).timestamp() * 1000)


def _empty_read(store, ctx, fake_ng, estate, clock, put_object, *, key: str, label: str,
                properties: list[dict[str, Any]] | None) -> Any:
    """A read of one named VM's measure that NG answers with no value."""
    if properties is not None:
        _held(estate, fake_ng, ctx, clock, platform="vmware", kind="vm", class_="virtualization",
              properties=properties)
    else:
        estate.architecture()
    obj = put_object("vm-1", "app01")
    metric = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                        grain=Grain(platform="vmware", kind="vm"), key=key, unit="GiB", label=label,
                        source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, metric)
    fake_ng.add("POST", "exporter/timeseries/aggregate", body={
        "values": "avg", "metric": [key],
        "scope": {"kind": "vm", "platforms": ["vmware"], "item_ids": ["vm-1"]}, "start": TODAY_MS,
        "end": SAMPLE_NOW_MS}, response={
        "metadata": {"total": 0, "returned": 0, "interval": 1, "metric": [key],
                     "coverage": [{"platform": "vmware", "key": key, "items_count": 0}],
                     "windows": [{"label": "custom", "start": TODAY_MS // 1000, "end": SAMPLE_NOW_MS // 1000}]},
        "items": []})
    tctx = tool_ctx(call=ctx, sentence=f"average {label} of app01 today", catalog=StaticCatalog(), clock=clock)
    return REGISTRY.call("read_metrics", tctx, store, fake_ng, {
        "subject": {"object_ref": obj}, "measure_ref": metric.ref, "values": "avg",
        "period": {"kind": "calendar", "calendar": "today"}}).answer


def _pointers(answer: Any) -> list[str]:
    return [one for one in answer.notes if "configuration properties" in one]


def test_a_measure_without_a_value_for_a_named_object_points_at_its_properties(store, ctx, fake_ng, estate, clock,
                                                                                put_object):
    answer = _empty_read(store, ctx, fake_ng, estate, clock, put_object, key="disk_free", label="Disk free",
                         properties=[{"property_name": "disk_free_gb", "label": "Disk free (GB)"},
                                     {"property_name": "os", "label": "Operating system"}])
    [note] = _pointers(answer)
    assert "NG may keep Disk free as configuration properties" in note and "(Disk free (GB))" in note


def test_a_key_that_abbreviates_still_finds_the_property_that_says_it_whole(store, ctx, fake_ng, estate, clock,
                                                                              put_object):
    answer = _empty_read(store, ctx, fake_ng, estate, clock, put_object, key="mem_total", label="Memory total",
                         properties=[{"property_name": "total_memory_mb", "label": "Total memory (MB)"}])
    [note] = _pointers(answer)
    assert "(Total memory (MB))" in note


@pytest.mark.parametrize("properties", [
    [{"property_name": "cpu_count", "label": "CPU count"}, {"property_name": "os", "label": "Operating system"}],
    [],
    None,
])
def test_counterexample_a_shared_family_word_or_no_property_leaves_the_empty_read_as_it_is(
        store, ctx, fake_ng, estate, clock, put_object, properties):
    answer = _empty_read(store, ctx, fake_ng, estate, clock, put_object, key="cpu_util", label="CPU utilization",
                         properties=properties)
    assert answer.rows == [] and _pointers(answer) == []
