"""A ranking by one side of an in/out or read/write pair (Data in, Read IOPS) says that it ranked by that side only
and names the other side the kind records, with the ref the thread holds for it; a measure that names no side says
nothing of the kind."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef
from pyxbotagent.testing import SAMPLE_NOW_MS
from pyxbotagent.tools import measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.companions import TIE_LOOK
from pyxbotagent.tools.registry import REGISTRY

HOUR_MS = 3_600_000
PLATFORMS = {"network": [{"hw_type": "fortigate", "label": "FortiGate"}],
             "storage": [{"hw_type": "storwize", "label": "IBM Storwize"}]}
KINDS = {"fortigate": [{"subsystem": "physical", "label": "Interface"}],
         "storwize": [{"subsystem": "volume", "label": "Volume"}]}
CLASS_OF = {"fortigate": "network", "storwize": "storage"}
METRICS = {
    ("fortigate", "physical"): [
        {"metric": "data_in", "label": "Data in", "unit": "bits_per_second", "family": "throughput"},
        {"metric": "data_out", "label": "Data out", "unit": "bits_per_second", "family": "throughput"},
        {"metric": "packets_in", "label": "Packets in", "unit": "per_second", "family": "packets"}],
    ("storwize", "volume"): [
        {"metric": "read_iops", "label": "Read IOPS", "unit": "per_second", "family": "io_rate"},
        {"metric": "write_iops", "label": "Write IOPS", "unit": "per_second", "family": "io_rate"},
        {"metric": "io_rate", "label": "IO rate", "unit": "per_second", "family": "io_total"}],
}


def _architecture(fake_ng) -> None:
    fake_ng.add("GET", "architecture/classes", response=[{"class": one, "label": one.title(), "active": True}
                                                         for one in PLATFORMS])
    for class_, rows in PLATFORMS.items():
        fake_ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
    for platform, rows in KINDS.items():
        base = f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}"
        fake_ng.add("GET", f"{base}/subsystems", response=rows)
    for (platform, kind), rows in METRICS.items():
        fake_ng.add("GET", f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystem/{kind}/metrics",
                    response=rows)


def _metric(store, ctx, platform: str, kind: str, key: str) -> str:
    row = next(one for one in METRICS[(platform, kind)] if one["metric"] == key)
    ref = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                     grain=Grain(class_=CLASS_OF[platform], platform=platform, kind=kind), key=key, unit=row["unit"],
                     label=row["label"], family=row["family"], direction="higher_is_worse", source="ng-metadata",
                     origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, ref)
    return ref.ref


def _ranked(tctx, store, fake_ng, metric: str, platform: str, kind: str, key: str):
    start = SAMPLE_NOW_MS - HOUR_MS
    body = {"values": "avg", "metric": [key], "scope": {"kind": kind, "platforms": [platform]}, "start": start,
            "end": SAMPLE_NOW_MS, "ordering": {"direction": "desc", "limit": 3 + TIE_LOOK}}
    items: list[dict[str, Any]] = [
        {"item_id": f"id-{n}", "label": f"obj{n}", "hw_type": platform, "subsystem": kind, "contributed_key": key,
         "unit": "per_second", "value": 100.0 - n} for n in range(3)]
    fake_ng.add("POST", "exporter/timeseries/aggregate", body=body, response={
        "metadata": {"total": 3, "returned": 3, "interval": 1, "metric": [key],
                     "coverage": [{"platform": platform, "key": key, "items_count": 9}],
                     "windows": [{"label": "custom", "start": start // 1000, "end": SAMPLE_NOW_MS // 1000}]},
        "items": items})
    outcome = REGISTRY.call("read_metrics", tctx, store, fake_ng, {
        "subject": {"scope": {"kind": kind, "platform": platform}}, "measure_ref": metric,
        "period": {"kind": "rolling", "rolling": "lastHour"}, "ordering": {"direction": "desc", "limit": 3}})
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    return outcome.answer


@pytest.mark.parametrize("platform, kind, key, other, label, held", [
    ("fortigate", "physical", "data_in", "data_out", "Data out", True),
    ("storwize", "volume", "read_iops", "write_iops", "Write IOPS", False),
])
def test_a_ranking_by_one_side_names_the_other_side(store, ctx, fake_ng, tctx, platform, kind, key, other, label,
                                                    held):
    _architecture(fake_ng)
    metric = _metric(store, ctx, platform, kind, key)
    other_ref = _metric(store, ctx, platform, kind, other) if held else None
    answer = _ranked(tctx, store, fake_ng, metric, platform, kind, key)
    expected = {"key": other, "label": label, **({"ref": other_ref} if held else {})}
    assert answer.summary["other_side"] == expected
    [note] = [one for one in answer.notes if one.startswith("The ranking is by")]
    assert f"read {label} ({other_ref})" in note if held else "take its ref from capabilities" in note
    assert "say which direction was ranked" in note


def test_counterexample_a_measure_that_names_no_side_says_nothing_of_one(store, ctx, fake_ng, tctx):
    _architecture(fake_ng)
    metric = _metric(store, ctx, "storwize", "volume", "io_rate")
    answer = _ranked(tctx, store, fake_ng, metric, "storwize", "volume", "io_rate")
    assert "other_side" not in answer.summary
    assert not any(one.startswith("The ranking is by") for one in answer.notes)
