"""A platform NG lists no kinds of is said in words when a kind of it is asked for, and never fails a read."""

from __future__ import annotations

from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef
from pyxbotagent.testing import SAMPLE_NOW_MS
from pyxbotagent.tools import identity, measure, sets  # noqa: F401 - registers the tools
from pyxbotagent.tools.companions import TIE_LOOK
from pyxbotagent.tools.registry import REGISTRY

AGGREGATE = "exporter/timeseries/aggregate"
KINDS_PATH = "architecture/class/virtualization/hw_type/linux/subsystems"
AGENTS = [("lnx-a1", "agent-01", 24.3), ("lnx-a2", "agent-02", 23.4), ("lnx-a3", "agent-03", 22.9)]
#: The lab's call for the top 5 of a platform's kind by CPU this week; the measure ref is the one the test makes.
CALL = {"subject": {"scope": {"kind": "server", "platform": "linux"}}, "measure_ref": "m_1",
        "period": {"kind": "calendar", "calendar": "this_week"}, "ordering": {"direction": "desc", "limit": 5}}
MONDAY_MS = int(datetime(2026, 9, 21, tzinfo=ZoneInfo("Europe/Prague")).timestamp() * 1000)
BODY = {"values": "avg", "metric": ["cpu_util"], "scope": {"kind": "server", "platforms": ["linux"],
                                                           "class": "virtualization"},
        "start": MONDAY_MS, "end": SAMPLE_NOW_MS, "ordering": {"direction": "desc", "limit": 5 + TIE_LOOK}}


def _names(fake_ng, kinds: list[dict[str, str]]) -> None:
    fake_ng.add("GET", "architecture/classes", response=[{"class": "virtualization", "label": "Server",
                                                          "active": True}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_types", response=[{"hw_type": "linux",
                                                                                "label": "OS Agent"}])
    fake_ng.add("GET", KINDS_PATH, response=kinds)


def _devices(store, fake_ng, tctx) -> None:
    rows = [{"item_id": item_id, "label": name, "hw_type": "linux", "subsystem": "server", "class": "virtualization"}
            for item_id, name, _ in AGENTS]
    fake_ng.add("POST", "architecture/items", body={"subject": {"devices": True, "class": "virtualization"},
                                                    "page": 1, "limit": 1000},
                response={"count": len(rows), "page": 1, "limit": 1000, "items": rows})
    listing = REGISTRY.call("devices", tctx, store, fake_ng, {"class": "virtualization"})
    assert listing.ok, listing.refusal


def _ranking(store, ctx, fake_ng, tctx):
    metric = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                        grain=Grain(platform="linux", kind="server"), key="cpu_util", unit="%", label="Usage",
                        direction="higher_is_worse", source="ng-metadata",
                        origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, metric)
    items = [{"item_id": item_id, "label": name, "hw_type": "linux", "subsystem": "server", "parent": None,
              "contributed_key": "cpu_util", "unit": "percent", "unit_shortcut": "%", "value": value,
              "metric_label": "Usage"} for item_id, name, value in AGENTS]
    fake_ng.add("POST", AGGREGATE, body=BODY, response={
        "metadata": {"total": len(items), "returned": len(items), "interval": 3600, "metric": ["cpu_util"],
                     "coverage": [{"platform": "linux", "key": "cpu_util", "items_count": len(items)}],
                     "windows": [{"label": "this_week", "start": BODY["start"] // 1000, "end": BODY["end"] // 1000}]},
        "items": items})
    outcome = REGISTRY.call("read_metrics", tctx, store, fake_ng, {**CALL, "measure_ref": metric.ref})
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    return outcome


def _refused_listing(store, fake_ng, tctx) -> Any:
    outcome = REGISTRY.call("list_objects", tctx, store, fake_ng, {"scope": {"platform": "linux", "kind": "server"}})
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    assert not outcome.ok
    return outcome.refusal


def test_a_ranking_after_a_listing_read_no_kinds_of_the_platform_is_read_from_ng(store, ctx, fake_ng, tctx):
    # the device listing reads NG's kinds of the platform to label its rows, and NG lists none
    _names(fake_ng, [])
    _devices(store, fake_ng, tctx)
    outcome = _ranking(store, ctx, fake_ng, tctx)
    assert outcome.ok, outcome.refusal
    data = store.read_result_data(ctx, outcome.answer.refs_out.result_ref)
    assert [row["name"] for row in data["rows"]] == [name for _, name, _ in AGENTS]


def test_a_kind_asked_of_a_platform_ng_lists_no_kinds_of_is_refused_in_words(store, fake_ng, tctx):
    _names(fake_ng, [])
    refusal = _refused_listing(store, fake_ng, tctx)
    assert refusal.code == "unknown_scope_value", refusal
    assert "NG lists no kinds of OS Agent" in refusal.detail["next_step"]
    assert refusal.detail["platform_kinds"] == []


def test_counterexample_a_platform_with_kinds_names_them_when_another_is_asked(store, fake_ng, tctx):
    _names(fake_ng, [{"subsystem": "job", "label": "Job"}, {"subsystem": "fs", "label": "Filesystem"}])
    for kind in ("job", "fs"):
        fake_ng.add("GET", f"{KINDS_PATH[:-1]}/{kind}/properties", params={"typed": "true"}, response=[])
    refusal = _refused_listing(store, fake_ng, tctx)
    assert refusal.code == "unknown_scope_value", refusal
    assert "OS Agent records Job (job) and Filesystem (fs)." in refusal.detail["next_step"]
    assert "no kinds" not in refusal.detail["next_step"]
