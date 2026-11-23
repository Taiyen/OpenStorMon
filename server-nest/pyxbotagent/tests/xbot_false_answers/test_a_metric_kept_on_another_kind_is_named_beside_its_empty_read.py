"""A read that found no value at all of a metric XorMon declares for other kinds of the platform too (Paging 'Usage
Device' declared for the Linux Server, its samples kept on the server's Paging Device objects) names those kinds
in the tool's note and in the answer, never "XorMon has no Usage Device for oracle-lpar-04" alone (4 Oct)."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.registry import REGISTRY

NOW_S = SAMPLE_NOW_MS // 1000
SERIES = "exporter/timeseries"
PAGING = {"metric": "paging_usage_percent", "label": "Usage Device", "unit": "percent", "shortcut": "%"}
CPU = {"metric": "cpu_util", "label": "CPU", "unit": "percent", "shortcut": "%"}


def _estate(fake_ng, *, device_metrics: list[dict[str, Any]]) -> None:
    fake_ng.add("GET", "architecture/classes", response=[{"class": "os", "label": "OS Agent", "active": True}])
    fake_ng.add("GET", "architecture/class/os/hw_types", response=[{"hw_type": "linux", "label": "OS Agent"}])
    fake_ng.add("GET", "architecture/class/os/hw_type/linux/subsystems",
                response=[{"subsystem": "server", "label": "Server"},
                          {"subsystem": "pgs_device", "label": "Paging Device"}])
    fake_ng.add("GET", "architecture/class/os/hw_type/linux/subsystem/server/metrics", response=[CPU, PAGING])
    fake_ng.add("GET", "architecture/class/os/hw_type/linux/subsystem/pgs_device/metrics", response=device_metrics)


def _read(store, ctx, fake_ng, catalog, clock):
    obj = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="srv-1", class_="os", platform="linux", kind="server",
                    name="oracle-lpar-04", verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase="oracle-lpar-04",
                                                      from_ref=None, matched_words=None))
    store.put_object_ref(ctx, obj)
    usage = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                       grain=Grain(class_="os", platform="linux", kind="server"), key="paging_usage_percent",
                       unit="percent", label="Usage Device", direction="higher_is_worse", source="ng-metadata",
                       origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, usage)
    start_s = (SAMPLE_NOW_MS - 3_600_000) // 1000
    fake_ng.add("POST", SERIES, body={"uuids": ["srv-1"], "metric": ["paging_usage_percent"], "start": start_s,
                                      "end": NOW_S, "overrideInterval": 5, "format": "json"},
                response={"metadata": {"start": start_s, "end": NOW_S},
                          "items": [{"item_id": "srv-1", "label": "oracle-lpar-04", "timeseries": {}}]})
    outcome = REGISTRY.call("read_series", tool_ctx(call=ctx, sentence="did paging space grow in the last hour?",
                                                    catalog=catalog, clock=clock), store, fake_ng,
                            {"subject": {"object_refs": [obj.ref]}, "measure_ref": usage.ref,
                             "period": {"kind": "rolling", "rolling": "lastHour"}})
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    assert outcome.ok, outcome.to_json()
    return outcome.answer, obj.ref


def test_an_empty_read_names_the_kind_ng_also_declares_the_metric_for(store, ctx, fake_ng, catalog, clock):
    _estate(fake_ng, device_metrics=[PAGING])
    answer, obj = _read(store, ctx, fake_ng, catalog, clock)
    assert answer.summary["kept_on_other_kinds"] == [{"kind": "pgs_device", "label": "Paging Device"}]
    assert any("Paging Device (pgs_device)" in note for note in answer.notes or [])
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={answer.refs_out.result_ref})
    message = build_message(compose_answer([{"kind": "absence", "result_refs": [answer.refs_out.result_ref],
                                             "subject": {"object_refs": [obj]}}], env),
                            thread_id=ctx.thread_id, turn_seq=1, created_at=clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message")
    [claim] = message["claims"]
    assert claim["text"].endswith("XorMon keeps this measure also for Paging Device objects, which were not read."), claim


def test_counterexample_a_metric_no_other_kind_declares_is_a_plain_empty_read(store, ctx, fake_ng, catalog, clock):
    _estate(fake_ng, device_metrics=[CPU])
    answer, _obj = _read(store, ctx, fake_ng, catalog, clock)
    assert "kept_on_other_kinds" not in answer.summary
