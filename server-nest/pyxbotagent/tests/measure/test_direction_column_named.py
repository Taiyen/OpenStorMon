"""A period comparison gets a "Direction of the change" column with fixed values; a read of one period has none."""

from __future__ import annotations

from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef
from pyxbotagent.testing import SAMPLE_NOW_MS, tool_ctx
from pyxbotagent.tools import measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.registry import REGISTRY

NOW = SAMPLE_NOW_MS
NOW_S = NOW // 1000
DAY_MS = 86_400_000
AGGREGATE = "exporter/timeseries/aggregate"
SENTENCE = "Which Proxmox VMs had a decrease in CPU over the last week?"


def _cpu(store, ctx) -> str:
    ref = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric", grain=Grain(platform="proxmox",
                                                                                         kind="vm"),
                     key="cpu_percent", unit="%", label="CPU", direction="higher_is_worse", source="ng-metadata",
                     origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, ref)
    return ref.ref


def _vm(item_id, name, first, second):
    return {"item_id": item_id, "label": name, "hw_type": "proxmox", "subsystem": "vm", "parent": "pve001",
            "contributed_key": "cpu_percent", "unit": "percent", "unit_shortcut": "%", "values": [first, second]}


def test_the_direction_column_is_named_and_carries_its_values(store, ctx, fake_ng, catalog, clock):
    cpu = _cpu(store, ctx)
    week = {"start": (NOW - 7 * DAY_MS) // 1000, "end": NOW_S}
    before = {"start": (NOW - 14 * DAY_MS) // 1000, "end": (NOW - 7 * DAY_MS) // 1000}
    items = [_vm("vm-1", "crm110", 20.0, 35.0), _vm("vm-2", "db103", 50.0, 40.0)]
    fake_ng.add("POST", AGGREGATE, body={"values": "avg", "metric": ["cpu_percent"],
                                         "scope": {"kind": "vm", "platforms": ["proxmox"]}, "windows": [week, before]},
                response={"metadata": {"total": 2, "returned": 2, "interval": 60, "metric": ["cpu_percent"],
                                       "coverage": [{"platform": "proxmox", "key": "cpu_percent", "items_count": 2}],
                                       "windows": [{"label": "a", **week}, {"label": "b", **before}]},
                          "items": items})
    outcome = REGISTRY.call("read_metrics", tool_ctx(call=ctx, sentence=SENTENCE, catalog=catalog, clock=clock),
                            store, fake_ng, {"subject": {"scope": {"kind": "vm", "platform": "proxmox"}},
                                             "measure_ref": cpu, "period": {"kind": "rolling", "rolling": "lastWeek"},
                                             "compare_period": {"kind": "previous"}})
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    result = store.get_result(ctx, outcome.answer.refs_out.result_ref)
    labels = {one.key: one.label for one in result.columns}
    assert labels["direction"] == "Direction of the change"
    assert result.summary["column_values"] == {"direction": ["down", "up", "same"]}


def test_counterpart_a_read_of_one_period_has_no_direction(store, ctx, fake_ng, catalog, clock):
    cpu = _cpu(store, ctx)
    week = {"start": (NOW - 7 * DAY_MS) // 1000, "end": NOW_S}
    # a read of one window asks NG in epoch milliseconds
    fake_ng.add("POST", AGGREGATE, body={"values": "avg", "metric": ["cpu_percent"],
                                         "scope": {"kind": "vm", "platforms": ["proxmox"]},
                                         "start": NOW - 7 * DAY_MS, "end": NOW},
                response={"metadata": {"total": 1, "returned": 1, "interval": 60, "coverage": [],
                                       "windows": [{"label": "a", **week}]},
                          "items": [dict(_vm("vm-1", "crm110", 20.0, None), value=20.0)]})
    outcome = REGISTRY.call("read_metrics", tool_ctx(call=ctx, sentence="CPU of Proxmox VMs over the last week",
                                                     catalog=catalog, clock=clock),
                            store, fake_ng, {"subject": {"scope": {"kind": "vm", "platform": "proxmox"}},
                                             "measure_ref": cpu, "period": {"kind": "rolling", "rolling": "lastWeek"}})
    assert outcome.ok, outcome.to_json()
    result = store.get_result(ctx, outcome.answer.refs_out.result_ref)
    assert "direction" not in [one.key for one in result.columns] and "column_values" not in result.summary
