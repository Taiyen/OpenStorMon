"""UX-STARTERS: the chat window's questions of the whole installation are spread over its platforms and kinds of
question. A list and a count are always offered; a question about a metric only over a kind whose usual measure NG
marks and whose platform NG shows collecting data now. Every name and id is made up."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools import starters as starters_tool
from pyxbotagent.tools.identity import reading

REGISTERED = ["list_objects", "devices", "search_objects", "read_metrics", "read_series", "health", "alerts_active"]
# platform -> (class, kind, NG's labels, devices, metric rows of the kind)
ESTATE: dict[str, tuple[str, str, tuple[str, str], int, list[dict[str, Any]]]] = {
    "linux": ("os", "server", ("OS Agent", "Server"), 6,
              [{"metric": "cpu_util", "label": "CPU utilization", "unit": "percent", "grain_default": True}]),
    "3par": ("storage", "pool", ("HPE 3PAR", "Pool"), 3,
             [{"metric": "iops", "label": "IOPS", "unit": "count"},
              {"metric": "used_pct", "label": "Capacity used", "unit": "percent", "grain_default": True}]),
    "fortigate": ("network", "device", ("FortiGate", "Device"), 2,
                  [{"metric": "cpu_usage", "label": "CPU usage", "unit": "percent"}]),
    "vmware": ("virtualization", "vcenter", ("VMware", "vCenter"), 1, []),
}


def _record(ng, *, collecting: dict[str, str] | None) -> None:
    classes = sorted({one[0] for one in ESTATE.values()})
    ng.add("GET", "architecture/classes", response=[{"class": one, "label": one.title(), "active": True}
                                                    for one in classes])
    for class_ in classes:
        ng.add("GET", f"architecture/class/{class_}/hw_types",
               response=[{"hw_type": platform, "label": labels[0]} for platform, (own, _k, labels, _n, _m)
                         in ESTATE.items() if own == class_])
    items = []
    for platform, (class_, kind, labels, count, metrics) in ESTATE.items():
        base = f"architecture/class/{class_}/hw_type/{platform}"
        ng.add("GET", f"{base}/subsystems", response=[{"subsystem": kind, "label": labels[1]}])
        ng.add("GET", f"{base}/subsystem/{kind}/metrics", response=metrics)
        items += [{"item_id": f"{platform}-{number}", "label": f"{platform}-{number}", "hw_type": platform,
                   "subsystem": kind, "class": class_} for number in range(count)]
    ng.add("POST", "architecture/items", body={"subject": {"devices": True}, "page": 1, "limit": 1000},
           response={"count": len(items), "items": items})
    if collecting is None:
        ng.add("GET", "global_status", error={"status": 500, "body": "failed"})
    else:
        ng.add("GET", "global_status", response=[
            {"item_id": f"{platform}-0", "label": f"{platform}-0", "hw_type": platform, "status": "ok",
             "data_status": state} for platform, state in collecting.items()])


def _examples(fake_ng, ctx, clock, collecting):
    _record(fake_ng, collecting=collecting)
    tctx = tool_ctx(call=ctx, catalog=StaticCatalog(), clock=clock)
    answer = starters_tool.starters(tctx, reading(fake_ng), None, REGISTERED)
    return [(one["key"], one["label"]) for one in answer["examples"]]


def _platform_of(label: str) -> str:
    return next(labels[0] for labels in (one[2] for one in ESTATE.values()) if labels[0] in label)


@pytest.mark.parametrize("collecting", [{"3par": "ok", "linux": "error"}, {"3par": "ok", "linux": "ok"}])
def test_a_list_and_a_count_are_offered_each_of_another_platform(fake_ng, ctx, clock, collecting):
    examples = _examples(fake_ng, ctx, clock, collecting)
    keys = [key for key, _label in examples]
    assert keys[:2] == ["list", "count"] and len(examples) <= starters_tool.MAX_PAGE_EXAMPLES
    platforms = [_platform_of(label) for _key, label in examples]
    assert platforms[0] != platforms[1] and len(set(platforms)) >= 3, examples
    # no platform is asked the same kind of question twice
    assert len(set(zip(keys, platforms))) == len(examples)


@pytest.mark.parametrize("collecting, measured", [({"3par": "ok", "linux": "error"}, "HPE 3PAR"),
                                                   ({"linux": "ok", "3par": "error"}, "OS Agent")])
def test_a_metric_is_asked_only_where_its_usual_measure_has_data_now(fake_ng, ctx, clock, collecting, measured):
    examples = dict((key, label) for key, label in _examples(fake_ng, ctx, clock, collecting))
    assert measured in examples["rank"]
    usual = "Capacity used" if measured == "HPE 3PAR" else "CPU utilization"
    assert usual in examples["rank"]


@pytest.mark.parametrize("collecting", [{"3par": "error", "linux": "unknown", "fortigate": "ok"}, None])
def test_counterexample_no_metric_question_without_data_now_or_a_usual_measure(fake_ng, ctx, clock, collecting):
    examples = _examples(fake_ng, ctx, clock, collecting)
    # FortiGate collects, but NG marks no usual measure of its kind; the rest collect nothing now or NG did not say
    assert "rank" not in [key for key, _label in examples]
    assert {"list", "count"} <= {key for key, _label in examples}
