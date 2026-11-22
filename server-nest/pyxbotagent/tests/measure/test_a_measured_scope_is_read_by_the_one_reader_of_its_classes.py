"""Measurement tools read a scope's classes through the same identity.scope_classes/several_classes_said as every
other tool (their own copy of that logic is gone), so a kind held under several classes reads all of them, unrefused,
unless a class or platform beside it already decides the set."""

from __future__ import annotations

from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import identity, measure
from pyxbotagent.tools.companions import TIE_LOOK
from pyxbotagent.tools.registry import REGISTRY

PRAGUE = ZoneInfo("Europe/Prague")
NOW_S = SAMPLE_NOW_MS // 1000
TODAY_MS = int(datetime(2026, 9, 24, tzinfo=PRAGUE).timestamp() * 1000)
TODAY = {"kind": "calendar", "calendar": "today"}
AGGREGATE = "exporter/timeseries/aggregate"

CLASSES = [{"class": "virtualization", "label": "Virtualization", "active": True},
           {"class": "storage", "label": "Storage", "active": True}]
PLATFORMS = {"virtualization": [{"hw_type": "nutanix", "label": "Nutanix"}],
             "storage": [{"hw_type": "ds8k", "label": "IBM DS8k"}]}
KINDS = {"nutanix": [{"subsystem": "host", "label": "Host"}, {"subsystem": "vm", "label": "VM"}],
         "ds8k": [{"subsystem": "host", "label": "Host"}, {"subsystem": "volume", "label": "Volume"}]}
CLASS_OF = {row["hw_type"]: class_ for class_, rows in PLATFORMS.items() for row in rows}


def _architecture(fake_ng, ctx) -> None:
    """NG's metadata, read once first the way a chat holds it by the time it reads a measure it was offered."""
    fake_ng.add("GET", "architecture/classes", response=CLASSES)
    for class_, rows in PLATFORMS.items():
        fake_ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
    for platform, rows in KINDS.items():
        fake_ng.add("GET", f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystems", response=rows)
    identity.ng_metadata(tool_ctx(call=ctx, catalog=StaticCatalog()), fake_ng)


def _measure(store, ctx, platform: str = "nutanix") -> str:
    made = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                      grain=Grain(class_=CLASS_OF[platform], platform=platform, kind="host"), key="cpu_usage_percent",
                      unit="percent", label="CPU usage", shortcut="%", source="ng-metadata",
                      origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, made)
    return made.ref


def _answer(platform: str) -> dict[str, Any]:
    return {"metadata": {"total": 0, "returned": 0, "interval": 1, "metric": ["cpu_usage_percent"],
                         "coverage": [{"platform": platform, "key": "cpu_usage_percent", "items_count": 0}],
                         "windows": [{"label": "custom", "start": TODAY_MS // 1000, "end": NOW_S}]},
            "items": []}


def _read(store, ctx, clock, fake_ng, scope: dict[str, Any], measure_ref: str):
    tctx = tool_ctx(call=ctx, sentence="show the busiest 5 hosts by CPU today", catalog=StaticCatalog(), clock=clock)
    outcome = REGISTRY.call("read_metrics", tctx, store, fake_ng, {
        "subject": {"scope": scope}, "measure_ref": measure_ref, "period": TODAY,
        "ordering": {"direction": "desc", "limit": 5}})
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    return outcome


def _posted(fake_ng) -> list[Any]:
    return [payload for method, path, payload in fake_ng.requests if method == "POST"]


def _body(scope: dict[str, Any]) -> dict[str, Any]:
    return {"values": "avg", "metric": ["cpu_usage_percent"], "scope": scope, "start": TODAY_MS,
            "end": SAMPLE_NOW_MS, "ordering": {"direction": "desc", "limit": 5 + TIE_LOOK}}


def test_the_measurement_tools_read_the_classes_of_a_scope_through_the_one_reader():
    assert measure.scope_classes is identity.scope_classes
    assert not hasattr(measure, "_class_of_scope")  # the copy is gone


def test_a_scope_reaches_the_platforms_the_one_reader_names(store, ctx, clock, fake_ng):
    _architecture(fake_ng, ctx)
    tctx = tool_ctx(call=ctx, catalog=StaticCatalog(), clock=clock)

    def reached(scope: dict[str, Any]) -> tuple[str, ...]:
        return measure._covered_platforms(tctx, fake_ng, measure._scope_of(tctx, store, scope))

    assert reached({"kind": "host"}) == ("ds8k", "nutanix")
    assert reached({"kind": "host", "class": "storage"}) == ("ds8k",)
    assert reached({"kind": "host", "platform": "nutanix"}) == ("nutanix",)
    assert measure._scope_of(tctx, store, {"kind": "host", "class": "storage", "platform": "nutanix"}).class_ == (
        "virtualization")


def test_counterexample_what_a_scope_reaches_is_not_guessed_without_ngs_metadata(store, ctx, clock, fake_ng):
    fake_ng.add("GET", "architecture/classes", error={"status": 503, "body": "unavailable"})
    tctx = tool_ctx(call=ctx, catalog=StaticCatalog(), clock=clock)
    assert measure._covered_platforms(tctx, fake_ng, measure._scope_of(tctx, store, {"kind": "host"})) == ()


def _classes_said(outcome) -> list[str]:
    return [note for note in outcome.answer.notes if "under 2 classes" in note]


def test_a_measured_kind_ng_keeps_under_two_classes_is_read_and_says_its_classes_like_every_read_of_a_scope(
        store, ctx, clock, fake_ng):
    _architecture(fake_ng, ctx)
    usage = _measure(store, ctx)
    fake_ng.add("POST", AGGREGATE, body=_body({"kind": "host"}), response=_answer("nutanix"))
    outcome = _read(store, ctx, clock, fake_ng, {"kind": "host"}, usage)
    assert outcome.ok, outcome.to_json()
    assert _posted(fake_ng) == [_body({"kind": "host"})]
    tctx = tool_ctx(call=ctx, catalog=StaticCatalog(), clock=clock)
    meta = identity.ng_metadata(tctx, fake_ng)
    assert _classes_said(outcome) == [identity.several_classes_said(meta, "host", identity.scope_classes(meta, "host"))]
    assert "Storage (IBM DS8k) and Virtualization (Nutanix)" in _classes_said(outcome)[0]


def test_counterexample_a_class_beside_the_kind_decides_the_measured_set(store, ctx, clock, fake_ng):
    _architecture(fake_ng, ctx)
    usage = _measure(store, ctx, "ds8k")
    scope = {"class": "storage", "kind": "host"}
    fake_ng.add("POST", AGGREGATE, body=_body(scope), response=_answer("ds8k"))
    outcome = _read(store, ctx, clock, fake_ng, scope, usage)
    assert outcome.ok, outcome.to_json()
    assert _posted(fake_ng) == [_body(scope)]
    assert _classes_said(outcome) == []


def test_counterexample_a_platform_beside_the_kind_decides_the_measured_set(store, ctx, clock, fake_ng):
    _architecture(fake_ng, ctx)
    usage = _measure(store, ctx)
    fake_ng.add("POST", AGGREGATE, body=_body({"class": "virtualization", "kind": "host", "platforms": ["nutanix"]}),
                response=_answer("nutanix"))
    outcome = _read(store, ctx, clock, fake_ng, {"kind": "host", "platform": "nutanix"}, usage)
    assert outcome.ok, outcome.to_json()
    assert len(_posted(fake_ng)) == 1
    assert _classes_said(outcome) == []
