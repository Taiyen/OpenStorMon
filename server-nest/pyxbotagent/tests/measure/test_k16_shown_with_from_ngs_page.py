"""K16: a measure NG's page draws on one chart with a few other lines of the same unit (Used Drives with Total
Drives, Consumed with Granted memory) is said with those lines, read in the same call with the same objects, window
and statistic, and titled by NG's own chart. Read from NG's page definitions at run time: a chart of many lines, of
another unit, the other side of an in/out pair or an NG that states no page definitions adds nothing. Every name here
is made up."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.catalog.metadata import grain_path, version_path
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.period import LATEST_WINDOW_MS, periods_said, window_of
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import identity, measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.measure import AGGREGATE_PATH, SERIES_PATH
from pyxbotagent.tools.registry import REGISTRY

ZONE = "Europe/Prague"
CLASSES = [{"class": "tape", "label": "Tape", "active": True},
           {"class": "virtualization", "label": "Virtualization", "active": True}]
PLATFORMS = {"tape": [{"hw_type": "quantumscalar", "label": "Quantum Scalar"},
                      {"hw_type": "ibmts4500", "label": "TS4500"}],
             "virtualization": [{"hw_type": "vmware", "label": "VMware"}]}
CLASS_OF = {row["hw_type"]: class_ for class_, rows in PLATFORMS.items() for row in rows}


def _metric_row(key: str, label: str, unit: str, shortcut: str | None) -> dict[str, Any]:
    return {"metric": key, "label": label, "unit": unit, "shortcut": shortcut}


DRIVES = [_metric_row("drives_with_cartridge", "Used Drives", "count", "count"),
          _metric_row("drives_total", "Total Drives", "count", "count"),
          _metric_row("temperature", "Temperature", "temperature", "°C")]
METRICS = {("quantumscalar", "device"): DRIVES, ("ibmts4500", "device"): DRIVES,
           ("vmware", "vm"): [_metric_row("network_received", "In", "bytes_per_second", "B/s"),
                              _metric_row("network_transmitted", "Out", "bytes_per_second", "B/s"),
                              _metric_row("mem_consumed", "Consumed", "bytes", "B"),
                              _metric_row("mem_granted", "Granted", "bytes", "B"),
                              _metric_row("cpu_ready", "CPU ready", "percent", "%"),
                              _metric_row("cpu_utilization_percent", "CPU", "percent", "%"),
                              _metric_row("cpu_user", "CPU user", "percent", "%"),
                              _metric_row("cpu_system", "CPU system", "percent", "%"),
                              _metric_row("cpu_wait", "CPU wait", "percent", "%"),
                              _metric_row("vcpu_count", "vCPU", "count", "count")]}


def _chart(title: str, kind: str, *keys: str, children: bool = False) -> dict[str, Any]:
    return {"title": title, "within": None, "place": "overview", "children": children, "total": False,
            "metrics": [{"metric": key, "subsystem": kind} for key in keys]}


DRIVE_CHARTS = [_chart("Drive Statistics", "device", "drives_total", "drives_with_cartridge"),
                _chart("Drives", "drive", "drive_mounts", children=True)]
CHARTS = {("quantumscalar", "device"): DRIVE_CHARTS, ("ibmts4500", "device"): DRIVE_CHARTS,
          ("vmware", "vm"): [_chart("LAN", "vm", "network_received", "network_transmitted"),
                             _chart("Memory", "vm", "mem_consumed", "mem_granted"),
                             _chart("CPU", "vm", "cpu_utilization_percent", "cpu_user", "cpu_system", "cpu_wait",
                                    "cpu_ready"),
                             _chart("CPU ready", "vm", "cpu_ready", "vcpu_count")]}


@pytest.fixture(autouse=True)
def metadata_cache(clock):
    # NG states its page definitions only under a revision the cache checks
    cache = NgMetadataCache(clock=clock, revision_every_s=60)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


def _installation(ng, *, versioned: bool = True) -> None:
    if versioned:
        ng.add("GET", version_path(), response={"definitions_revision": "r1"})
    else:
        ng.add("GET", version_path(), error={"status": 404})
    ng.add("GET", "architecture/classes", response=CLASSES)
    for class_, rows in PLATFORMS.items():
        ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
    for (platform, kind), rows in METRICS.items():
        ng.add("GET", grain_path(CLASS_OF[platform], platform, kind, "metrics"), response=rows)
        ng.add("GET", grain_path(CLASS_OF[platform], platform, kind, "charts"),
               response={"statusCode": 200, "data": CHARTS[(platform, kind)]})


def _object(store, ctx, item_id: str, name: str, platform: str, kind: str = "device") -> str:
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_=CLASS_OF[platform], platform=platform,
                    kind=kind, name=name, verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase=name))
    store.put_object_ref(ctx, ref)
    return ref.ref


def _measure(store, ctx, platform: str, key: str, kind: str = "device") -> str:
    row = next(one for one in METRICS[(platform, kind)] if one["metric"] == key)
    ref = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric", grain=Grain(platform=platform, kind=kind),
                     key=key, unit=row["unit"], shortcut=row["shortcut"], label=row["label"], source="ng-metadata",
                     origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, ref)
    return ref.ref


def _items(platform: str, kind: str, key: str, values: dict[str, tuple[str, float]], unit: str = "count"
           ) -> list[dict[str, Any]]:
    return [{"item_id": one, "label": name, "hw_type": platform, "subsystem": kind, "contributed_key": key,
             "unit": unit, "value": value} for one, (name, value) in values.items()]


def _aggregate(ng, platform: str, kind: str, keys: list[str], values: str, window, items: list[dict[str, Any]]):
    ids = list(dict.fromkeys(item["item_id"] for item in items))
    ng.add("POST", AGGREGATE_PATH, body={"values": values, "metric": keys,
                                         "scope": {"kind": kind, "platforms": [platform], "item_ids": ids},
                                         "start": window.from_, "end": window.to},
           response={"metadata": {"total": len(items), "returned": len(items), "interval": 1, "metric": keys,
                                  "coverage": [{"platform": platform, "key": key, "items_count": len(ids)}
                                               for key in keys],
                                  "windows": [{"label": "custom", "start": window.from_ // 1000,
                                               "end": window.to // 1000}]},
                     "items": items})


def _iso(ms: int) -> str:
    return datetime.fromtimestamp(ms / 1000, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")


def _call(store, ctx, ng, clock, tool: str, sentence: str, args: dict[str, Any]):
    outcome = REGISTRY.call(tool, tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(), clock=clock), store,
                            ng, args)
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    assert outcome.ok, outcome.to_json()
    return outcome.answer


def _compose(store, ctx, clock, sentence: str, *drafts: dict[str, Any]) -> dict[str, Any]:
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={one.ref for one in store.list_results(ctx)}, said=periods_said(sentence))
    message = build_message(compose_answer(list(drafts), env), thread_id=ctx.thread_id, turn_seq=1,
                            created_at=clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    return message


def _draft(obj: str, metric: str, result: str) -> dict[str, Any]:
    return {"kind": "value", "subject": {"object_refs": [obj], "selection_ref": None}, "result_refs": [result],
            "measure_ref": metric, "row": {"object_ref": obj}}


def _requests(ng, path: str) -> list[Any]:
    return [body for _method, one, body in ng.requests if one == path]


@pytest.mark.parametrize(("platform", "name"), [("quantumscalar", "qasar"), ("ibmts4500", "sanadrease")])
def test_used_drives_right_now_are_said_with_the_total_drives_ngs_chart_draws_with_them(
        store, ctx, fake_ng, clock, platform, name):
    _installation(fake_ng)
    obj, metric = _object(store, ctx, "lib-1", name, platform), _measure(store, ctx, platform, "drives_with_cartridge")
    window = window_of({"kind": "latest"}, timezone=ZONE, now_ms=SAMPLE_NOW_MS)
    assert window.to - window.from_ == LATEST_WINDOW_MS
    _aggregate(fake_ng, platform, "device", ["drives_with_cartridge"], "last", window,
               _items(platform, "device", "drives_with_cartridge", {"lib-1": (name, 3.0)}))
    fake_ng.add("POST", AGGREGATE_PATH, body={"uuids": ["lib-1"], "metric": ["drives_with_cartridge"],
                                              "values": "last", "start": window.from_, "end": window.to},
                response={"items": [{"item_id": "lib-1", "metric": "drives_with_cartridge [count]",
                                     "timeseries": {_iso(SAMPLE_NOW_MS - 300_000): 3.0}}]})
    _aggregate(fake_ng, platform, "device", ["drives_total"], "last", window,
               _items(platform, "device", "drives_total", {"lib-1": (name, 4.0)}))
    sentence = f"How many drives are used on {name} right now?"

    answer = _call(store, ctx, fake_ng, clock, "read_metrics", sentence,
                   {"subject": {"object_ref": obj}, "measure_ref": metric, "period": {"kind": "latest"}})

    [row] = store.read_result_data(ctx, answer.refs_out.result_ref)["rows"]
    assert row["beside"]["shown_with"]["chart"] == "Drive Statistics"
    assert [(one["label"], one["value"]) for one in row["beside"]["shown_with"]["lines"]] == [("Total Drives", 4.0)]
    assert answer.rows[0]["beside"] == {"ng_chart": {"Drive Statistics": {"Total Drives": "4"}}}
    message = _compose(store, ctx, clock, sentence, _draft(obj, metric, answer.refs_out.result_ref))
    [claim] = message["claims"]
    assert claim["text"].endswith("XorMon's Drive Statistics chart also shows Total Drives: latest 4.")
    assert [block["type"] for block in message["blocks"]] == ["text", "value"]
    assert [(one["what"], one["label"], one["chart"]) for one in claim["beside"]] == [
        ("shown_with", "Total Drives", "Drive Statistics")]


def _course(fake_ng, platform: str, period: dict[str, Any], series: dict[str, tuple[str, list[float]]],
            minutes: int, key: str = "drives_with_cartridge", kind: str = "device"):
    window = window_of(period, timezone=ZONE, now_ms=SAMPLE_NOW_MS)
    step = minutes * 60_000
    fake_ng.add("POST", SERIES_PATH, body={"uuids": list(series), "metric": [key], "start": window.from_ // 1000,
                                           "end": window.to // 1000, "overrideInterval": minutes, "format": "json"},
                response={"metadata": {"start": window.from_ // 1000, "end": window.to // 1000},
                          "items": [{"item_id": one, "label": name,
                                     "timeseries": {_iso(window.from_ + index * step): value
                                                    for index, value in enumerate(values)}}
                                    for one, (name, values) in series.items()]})
    return window


def test_a_course_of_used_drives_is_said_with_the_average_total_drives_of_the_same_week(store, ctx, fake_ng, clock):
    _installation(fake_ng)
    obj, metric = _object(store, ctx, "lib-1", "qasar", "quantumscalar"), _measure(store, ctx, "quantumscalar",
                                                                                   "drives_with_cartridge")
    period = {"kind": "rolling", "rolling": "lastWeek"}
    window = _course(fake_ng, "quantumscalar", period, {"lib-1": ("qasar", [3.0, 2.0, 3.0] * 56)}, 60)
    _aggregate(fake_ng, "quantumscalar", "device", ["drives_total"], "avg", window,
               _items("quantumscalar", "device", "drives_total", {"lib-1": ("qasar", 4.0)}))
    sentence = "Show a chart of Used Drives on qasar for the last week"

    answer = _call(store, ctx, fake_ng, clock, "read_series", sentence,
                   {"subject": {"object_ref": obj}, "measure_ref": metric, "period": period})

    assert answer.extras["series"][0]["ng_chart"] == {"Drive Statistics": {"Total Drives": "4"}}
    message = _compose(store, ctx, clock, sentence, _draft(obj, metric, answer.refs_out.result_ref))
    [claim] = message["claims"]
    assert claim["text"].endswith("XorMon's Drive Statistics chart also shows Total Drives: average 4.")
    assert [block["type"] for block in message["blocks"]] == ["text", "timeseries"]


def test_two_libraries_compared_get_a_total_drives_column_beside_their_courses(store, ctx, fake_ng, clock):
    _installation(fake_ng)
    first = _object(store, ctx, "lib-a", "Kokos-A", "ibmts4500")
    second = _object(store, ctx, "lib-b", "Kokos-B", "ibmts4500")
    metric = _measure(store, ctx, "ibmts4500", "drives_with_cartridge")
    period = {"kind": "rolling", "rolling": "lastDay"}
    window = _course(fake_ng, "ibmts4500", period, {"lib-a": ("Kokos-A", [44.0, 43.0] * 144),
                                                    "lib-b": ("Kokos-B", [30.0, 31.0] * 144)}, 5)
    _aggregate(fake_ng, "ibmts4500", "device", ["drives_total"], "avg", window,
               _items("ibmts4500", "device", "drives_total", {"lib-a": ("Kokos-A", 60.0), "lib-b": ("Kokos-B", 42.0)}))
    sentence = "Compare Used Drives of Kokos-A and Kokos-B over the last 24 hours"

    answer = _call(store, ctx, fake_ng, clock, "read_series", sentence,
                   {"subject": {"object_refs": [first, second]}, "measure_ref": metric, "period": period})

    ref = answer.refs_out.result_ref
    message = _compose(store, ctx, clock, sentence, _draft(first, metric, ref), _draft(second, metric, ref))
    [table] = [block for block in message["blocks"] if block["type"] == "table"]
    columns = [column["label"] for column in table["config"]["columns"]]
    assert columns[-1] == "Total Drives"
    assert [row[-1] for row in table["config"]["rows_inline"]] == [60.0, 42.0]


def test_an_average_memory_is_said_with_the_granted_memory_ngs_memory_chart_draws(store, ctx, fake_ng, clock):
    _installation(fake_ng)
    obj, metric = _object(store, ctx, "vm-1", "db01", "vmware", "vm"), _measure(store, ctx, "vmware", "mem_consumed",
                                                                                "vm")
    period = {"kind": "calendar", "calendar": "yesterday"}
    window = window_of(period, timezone=ZONE, now_ms=SAMPLE_NOW_MS)
    gib = 1024 ** 3
    _aggregate(fake_ng, "vmware", "vm", ["mem_consumed"], "avg", window,
               _items("vmware", "vm", "mem_consumed", {"vm-1": ("db01", 6.0 * gib)}, unit="bytes"))
    fake_ng.add("POST", SERIES_PATH, body={"uuids": ["vm-1"], "metric": ["mem_consumed"],
                                           "start": window.from_ // 1000, "end": window.to // 1000,
                                           "overrideInterval": 5, "format": "json"}, response={"items": []})
    _aggregate(fake_ng, "vmware", "vm", ["mem_granted"], "avg", window,
               _items("vmware", "vm", "mem_granted", {"vm-1": ("db01", 8.0 * gib)}, unit="bytes"))
    sentence = "What was the average Consumed memory of db01 yesterday?"

    answer = _call(store, ctx, fake_ng, clock, "read_metrics", sentence,
                   {"subject": {"object_ref": obj}, "measure_ref": metric, "period": period})

    message = _compose(store, ctx, clock, sentence, _draft(obj, metric, answer.refs_out.result_ref))
    [claim] = message["claims"]
    assert "average 6 GiB" in claim["text"]
    assert claim["text"].endswith("XorMon's Memory chart also shows Granted: average 8 GiB.")


@pytest.mark.parametrize(("key", "why"), [("network_received", "the other side of its pair"),
                                          ("cpu_utilization_percent", "a chart of five lines"),
                                          ("cpu_ready", "a line of another unit")])
def test_counterexample_a_chart_that_is_no_companion_reads_nothing_more(store, ctx, fake_ng, clock, key, why):
    _installation(fake_ng)
    obj, metric = _object(store, ctx, "vm-1", "db01", "vmware", "vm"), _measure(store, ctx, "vmware", key, "vm")
    window = window_of({"kind": "latest"}, timezone=ZONE, now_ms=SAMPLE_NOW_MS)
    unit = next(one["unit"] for one in METRICS[("vmware", "vm")] if one["metric"] == key)
    _aggregate(fake_ng, "vmware", "vm", [key], "last", window,
               _items("vmware", "vm", key, {"vm-1": ("db01", 12.0)}, unit=unit))
    fake_ng.add("POST", AGGREGATE_PATH, body={"uuids": ["vm-1"], "metric": [key], "values": "last",
                                              "start": window.from_, "end": window.to}, response={"items": []})

    answer = _call(store, ctx, fake_ng, clock, "read_metrics", f"What is the {key} of db01 right now?",
                   {"subject": {"object_ref": obj}, "measure_ref": metric, "period": {"kind": "latest"}})

    assert len(_requests(fake_ng, AGGREGATE_PATH)) == 2, why
    assert "beside" not in answer.rows[0] and "beside" not in answer.summary


def test_counterexample_an_ng_without_page_definitions_reads_no_chart_and_nothing_beside(store, ctx, fake_ng, clock):
    _installation(fake_ng, versioned=False)
    obj, metric = _object(store, ctx, "lib-1", "qasar", "quantumscalar"), _measure(store, ctx, "quantumscalar",
                                                                                   "drives_with_cartridge")
    window = window_of({"kind": "latest"}, timezone=ZONE, now_ms=SAMPLE_NOW_MS)
    _aggregate(fake_ng, "quantumscalar", "device", ["drives_with_cartridge"], "last", window,
               _items("quantumscalar", "device", "drives_with_cartridge", {"lib-1": ("qasar", 3.0)}))
    fake_ng.add("POST", AGGREGATE_PATH, body={"uuids": ["lib-1"], "metric": ["drives_with_cartridge"],
                                              "values": "last", "start": window.from_, "end": window.to},
                response={"items": []})

    answer = _call(store, ctx, fake_ng, clock, "read_metrics", "How many drives are used on qasar right now?",
                   {"subject": {"object_ref": obj}, "measure_ref": metric, "period": {"kind": "latest"}})

    assert not [path for _method, path, _body in fake_ng.requests if path.endswith("/charts")]
    assert len(_requests(fake_ng, AGGREGATE_PATH)) == 2 and "beside" not in answer.rows[0]
