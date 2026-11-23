from __future__ import annotations

from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.companions import TIE_LOOK
from pyxbotagent.tools.registry import REGISTRY

PRAGUE = ZoneInfo("Europe/Prague")
NOW_S = SAMPLE_NOW_MS // 1000
TODAY_MS = int(datetime(2026, 9, 24, tzinfo=PRAGUE).timestamp() * 1000)
YESTERDAY_MS = int(datetime(2026, 9, 23, tzinfo=PRAGUE).timestamp() * 1000)
TODAY = {"kind": "calendar", "calendar": "today"}


def put_object(store, ctx, item_id: str, name: str) -> str:
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_="virtualization", platform="vmware",
                    kind="vm", name=name, verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase=name))
    store.put_object_ref(ctx, ref)
    return ref.ref


def put_metric(store, ctx) -> str:
    ref = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric", grain=Grain(platform="vmware", kind="vm"),
                     key="cpu_usage_proc", unit="%", label="Usage", source="ng-metadata",
                     origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, ref)
    return ref.ref


def row(item_id: str, name: str, value: float | None, **extra: Any) -> dict[str, Any]:
    return {"item_id": item_id, "label": name, "hw_type": "vmware", "subsystem": "vm", "parent": "cluster-a",
            "contributed_key": "cpu_usage_proc", "unit": "percent", "unit_shortcut": "%", "value": value, **extra}


def aggregate_answer(items, *, start_s, end_s, count=None, windows=None, **extra):
    return {"metadata": {"total": len(items), "returned": len(items), "interval": 1, "metric": ["cpu_usage_proc"],
                         "coverage": [{"platform": "vmware", "key": "cpu_usage_proc",
                                       "items_count": len(items) if count is None else count}],
                         "windows": windows or [{"label": "custom", "start": start_s, "end": end_s}]},
            "items": items, **extra}


@pytest.fixture
def read(store, ctx, fake_ng, clock):
    """Call a tool the way the loop does; answers the refs it made."""
    tctx = tool_ctx(call=ctx, sentence="How are the VMs today?", catalog=StaticCatalog(), clock=clock)
    made: set[str] = set()

    def call(name: str, args: dict[str, Any]):
        outcome = REGISTRY.call(name, tctx, store, fake_ng, args)
        assert outcome.ok, outcome.refusal
        made.update(outcome.refs_out())
        return outcome.answer

    call.made = made
    return call


def compose(store, ctx, clock, fake_ng, made: set[str], *drafts: dict[str, Any]) -> dict[str, Any]:
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={ref for ref in made if ref.startswith("r_")})
    composed = compose_answer(list(drafts), env)
    message = build_message(composed, thread_id=ctx.thread_id, turn_seq=1, created_at=clock(), trace=[], usage=None,
                            turn_ms=0)
    assert not schemas.errors(message, "message")
    for claim in message["claims"]:
        assert claim["verification"]["passed"], claim
    return message


def test_a_ranking_over_a_scope_is_composed_from_what_read_metrics_kept(store, ctx, clock, fake_ng, read):
    metric = put_metric(store, ctx)
    body = {"values": "avg", "metric": ["cpu_usage_proc"], "scope": {"kind": "vm", "platforms": ["vmware"]},
            "start": TODAY_MS, "end": SAMPLE_NOW_MS, "ordering": {"direction": "desc", "limit": 2 + TIE_LOOK}}
    fake_ng.add("POST", "exporter/timeseries/aggregate", body=body, response=aggregate_answer(
        [row("vm-4", "db04", 91.0), row("vm-2", "app02", 77.0)], start_s=TODAY_MS // 1000, end_s=NOW_S, count=5))
    answer = read("read_metrics", {"subject": {"scope": {"kind": "vm", "platform": "vmware"}}, "measure_ref": metric,
                                   "period": TODAY, "ordering": {"direction": "desc", "limit": 2}})
    message = compose(store, ctx, clock, fake_ng, read.made,
                      {"kind": "ranking",
                       "subject": {"object_refs": [], "selection_ref": answer.refs_out.selection_ref},
                       "result_refs": [answer.refs_out.result_ref]})
    claim = message["claims"][0]
    assert claim["of_total"] == 5 and claim["order"]["label"] == "highest average CPU usage first"
    assert claim["text"].endswith(": 1. db04 91 %; 2. app02 77 %; of 5.")
    assert [one["object_ref"] for one in claim["top"]] == [one.ref for one in answer.refs_out.object_refs]


def test_one_object_over_two_periods_is_a_change_from_the_earlier(store, ctx, clock, fake_ng, read):
    obj = put_object(store, ctx, "vm-1", "app01")
    metric = put_metric(store, ctx)
    today = {"start": TODAY_MS // 1000, "end": NOW_S}
    yesterday = {"start": YESTERDAY_MS // 1000, "end": TODAY_MS // 1000}
    body = {"values": "avg", "metric": ["cpu_usage_proc"],
            "scope": {"kind": "vm", "platforms": ["vmware"], "item_ids": ["vm-1"]}, "windows": [today, yesterday]}
    fake_ng.add("POST", "exporter/timeseries/aggregate", body=body, response=aggregate_answer(
        [row("vm-1", "app01", None, values=[40.0, 55.0])], start_s=today["start"], end_s=NOW_S,
        windows=[{"label": "a", **today}, {"label": "b", **yesterday}]))
    answer = read("read_metrics", {"subject": {"object_ref": obj}, "measure_ref": metric, "period": TODAY,
                                   "compare_period": {"kind": "calendar", "calendar": "yesterday"}})
    message = compose(store, ctx, clock, fake_ng, read.made,
                      {"kind": "comparison", "subject": {"object_refs": [obj], "selection_ref": None},
                       "result_refs": [answer.refs_out.result_ref], "measure_ref": metric,
                       "row": {"object_ref": obj}, "row_b": {"object_ref": obj}})
    claim = message["claims"][0]
    assert [one["value"]["number"] for one in claim["sides"]] == [55.0, 40.0]
    assert claim["delta"]["direction"] == "down" and claim["delta"]["text"] == "-15 percentage points"
    assert claim["text"].startswith("CPU usage of app01: yesterday, midnight to midnight (")


def test_a_filter_nothing_passed_is_composed_as_none_passed(store, ctx, clock, fake_ng, read):
    first, second = put_object(store, ctx, "vm-1", "app01"), put_object(store, ctx, "vm-2", "app02")
    metric = put_metric(store, ctx)
    # no statistic named: above tests the peak, and the peak is what is shown
    body = {"values": "max", "metric": ["cpu_usage_proc"],
            "scope": {"kind": "vm", "platforms": ["vmware"], "item_ids": ["vm-1", "vm-2"]},
            "start": TODAY_MS, "end": SAMPLE_NOW_MS,
            "metricFilter": {"operator": "gt", "value": 90, "statistic": "max", "metric": "cpu_usage_proc"}}
    fake_ng.add("POST", "exporter/timeseries/aggregate", body=body,
                response=aggregate_answer([], start_s=TODAY_MS // 1000, end_s=NOW_S, count=2))
    answer = read("read_metrics", {"subject": {"object_refs": [first, second]}, "measure_ref": metric,
                                   "period": TODAY, "filter": {"op": "gt", "value": 90}})
    message = compose(store, ctx, clock, fake_ng, read.made,
                      {"kind": "none_passed", "subject": {"object_refs": [first, second], "selection_ref": None},
                       "result_refs": [answer.refs_out.result_ref]})
    claim = message["claims"][0]
    assert claim["kind"] == "none_passed" and claim["set_size"] == 2
    assert claim["text"].startswith('None of the 2 objects matched "peak CPU usage above 90 %", today so far (')


@pytest.mark.parametrize("sample", [{"sample": "any"}, {"any_sample": True}])
def test_an_average_named_is_said_as_the_average_whatever_sample_was_sent(store, ctx, clock, fake_ng, sample):
    first, second = put_object(store, ctx, "vm-1", "app01"), put_object(store, ctx, "vm-2", "app02")
    metric = put_metric(store, ctx)
    body = {"values": "avg", "metric": ["cpu_usage_proc"],
            "scope": {"kind": "vm", "platforms": ["vmware"], "item_ids": ["vm-1", "vm-2"]},
            "start": TODAY_MS, "end": SAMPLE_NOW_MS,
            "metricFilter": {"operator": "gt", "value": 25, "statistic": "avg", "metric": "cpu_usage_proc"}}
    fake_ng.add("POST", "exporter/timeseries/aggregate", body=body,
                response=aggregate_answer([], start_s=TODAY_MS // 1000, end_s=NOW_S, count=2))
    tctx = tool_ctx(call=ctx, sentence="Which of these VMs had an average CPU above 25 % today?",
                    catalog=StaticCatalog(), clock=clock)
    outcome = REGISTRY.call("read_metrics", tctx, store, fake_ng,
                            {"subject": {"object_refs": [first, second]}, "measure_ref": metric, "period": TODAY,
                             "filter": {"op": "gt", "value": 25, **sample}})
    assert outcome.ok, outcome.refusal
    message = compose(store, ctx, clock, fake_ng, set(outcome.refs_out()),
                      {"kind": "none_passed", "subject": {"object_refs": [first, second], "selection_ref": None},
                       "result_refs": [outcome.answer.refs_out.result_ref]})
    assert message["claims"][0]["text"].startswith(
        'None of the 2 objects matched "average CPU usage above 25 %", today so far (')


def test_a_set_total_and_a_distribution_are_composed_from_what_the_tools_kept(store, ctx, clock, fake_ng, read):
    metric = put_metric(store, ctx)
    body = {"values": "avg", "metric": ["cpu_usage_proc"], "scope": {"kind": "vm", "platforms": ["vmware"]},
            "start": TODAY_MS, "end": SAMPLE_NOW_MS, "set_aggregate": "sum"}
    total = {"label": "vm", "value": 120.0, "unit": "percent", "unit_shortcut": "%", "items_count": 2,
             "items_dropped": {"acl": 0, "no_data": 1}}
    fake_ng.add("POST", "exporter/timeseries/aggregate", body=body, response=aggregate_answer(
        [row("vm-1", "app01", 50.0), row("vm-2", "app02", 70.0), row("vm-3", "app03", None)],
        start_s=TODAY_MS // 1000, end_s=NOW_S, set=total))
    summed = read("read_metrics", {"subject": {"scope": {"kind": "vm", "platform": "vmware"}}, "measure_ref": metric,
                                   "period": TODAY, "set_aggregate": "sum"})
    # the second read's scope now names its platform's class, learned from the first read
    body = {"values": "avg", "metric": ["cpu_usage_proc"],
            "scope": {"class": "virtualization", "kind": "vm", "platforms": ["vmware"]},
            "start": TODAY_MS, "end": SAMPLE_NOW_MS, "bins": 2}
    histogram = {"platform": "vmware", "kind": "vm", "key": "cpu_usage_proc", "label": "Usage", "unit": "percent",
                 "unit_shortcut": "%", "item_count": 3, "measured_count": 2, "missing_count": 1,
                 "bins": [{"lower": 10.0, "upper": 50.0, "upper_inclusive": False, "count": 1},
                          {"lower": 50.0, "upper": 90.0, "upper_inclusive": True, "count": 1}]}
    fake_ng.add("POST", "exporter/timeseries/distribution", body=body, response={
        **aggregate_answer([row("vm-1", "app01", 10.0), row("vm-2", "app02", 90.0), row("vm-3", "app03", None)],
                           start_s=TODAY_MS // 1000, end_s=NOW_S),
        "distribution": {"axis": "items", "bins_requested": 2, "histograms": [histogram]}})
    spread = read("distribution", {"subject": {"scope": {"kind": "vm", "platform": "vmware"}}, "measure_ref": metric,
                                   "period": TODAY, "bins": 2})
    message = compose(store, ctx, clock, fake_ng, read.made,
                      {"kind": "value", "subject": {"object_refs": [], "selection_ref": summed.refs_out.selection_ref},
                       "result_refs": [summed.refs_out.result_ref], "measure_ref": metric, "row": {}},
                      {"kind": "distribution", "subject": {"object_refs": [], "selection_ref": None},
                       "result_refs": [spread.refs_out.result_ref]})
    total_claim, spread_claim = message["claims"]
    assert total_claim["value"]["number"] == 120.0 and "total 120 %" in total_claim["text"]
    assert spread_claim["missing_count"] == 1
    assert spread_claim["text"].endswith(": of the 2 with a value, 1 vm (50 %) is at 10\u201350 % and 1 vm (50 %) at "
                                         "50\u201390 %; 1 vm has no value.")
    # the set was not read whole (one object had no value): both blocks say so
    assert any(badge["kind"] == "note" for badge in message["blocks"][0]["badges"])
    assert message["blocks"][1]["config"]["items_data_ref"]["total"] == 3


def test_a_ranking_of_what_passed_a_threshold_says_the_threshold_and_how_many_passed(store, ctx, clock, fake_ng):
    # live, 4 Oct 2026 (admin template T04): "VMs with average CPU% above 35%" was said "Top 3 of 12 VMs by CPU", as
    # if three of twelve were picked, while exactly those three passed the threshold
    refs = [put_object(store, ctx, f"vm-{n}", f"app0{n}") for n in (1, 2, 3)]
    metric = put_metric(store, ctx)
    body = {"values": "avg", "metric": ["cpu_usage_proc"],
            "scope": {"kind": "vm", "platforms": ["vmware"], "item_ids": ["vm-1", "vm-2", "vm-3"]},
            "start": TODAY_MS, "end": SAMPLE_NOW_MS, "ordering": {"direction": "desc", "limit": 10 + TIE_LOOK},
            "metricFilter": {"operator": "gt", "value": 25, "statistic": "avg", "metric": "cpu_usage_proc"}}
    answer = aggregate_answer([row("vm-1", "app01", 41.3), row("vm-2", "app02", 30.2)], start_s=TODAY_MS // 1000,
                              end_s=NOW_S, count=3)
    answer["metadata"]["filter"] = {"evaluated": 3, "passed": 2, "no_data": 0, "statistic": "avg"}
    fake_ng.add("POST", "exporter/timeseries/aggregate", body=body, response=answer)
    tctx = tool_ctx(call=ctx, sentence="Which of these VMs had an average CPU above 25 % today?",
                    catalog=StaticCatalog(), clock=clock)
    outcome = REGISTRY.call("read_metrics", tctx, store, fake_ng,
                            {"subject": {"object_refs": refs}, "measure_ref": metric, "period": TODAY,
                             "filter": {"op": "gt", "value": 25}, "ordering": {"direction": "desc", "limit": 10}})
    assert outcome.ok, outcome.refusal
    message = compose(store, ctx, clock, fake_ng, set(outcome.refs_out()),
                      {"kind": "ranking", "result_refs": [outcome.answer.refs_out.result_ref]})
    text = message["claims"][0]["text"]
    assert 'matching "average CPU usage above 25 %"' in text, text
    assert "of 2" in text and "of 3" not in text, text
    # the table's title says it too, so the condition is on screen whatever block shows the ranking
    assert 'matching "average CPU usage above 25 %"' in message["blocks"][0]["title"], message["blocks"][0]
