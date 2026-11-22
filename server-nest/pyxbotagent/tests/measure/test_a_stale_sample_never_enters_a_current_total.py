"""A set total over newest values where one object's newest sample is two days old (its array unreachable): the row
is marked stale, the total says it holds a stale value and is no current total, and the read is incomplete."""

from __future__ import annotations

from datetime import datetime, timezone

from pyxbotagent.compose import ComposeEnv, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.period import parse_period, window_of
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog
from pyxbotagent.tools import measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.measure import AGGREGATE_PATH
from pyxbotagent.tools.registry import REGISTRY

WEEK = {"kind": "rolling", "rolling": "lastWeek"}
WINDOW = window_of(parse_period(WEEK), timezone="UTC", now_ms=SAMPLE_NOW_MS)
SCOPE = {"kind": "vm", "platforms": ["vmware"]}
GIB = 2 ** 30
#: (item id, name, used, newest sample's age)
VMS = [("vm-1", "app01", 40 * GIB, 300_000), ("vm-2", "app02", 60 * GIB, 600_000),
       ("vm-3", "app03", 100 * GIB, 2 * 86_400_000)]


def iso(at: int) -> str:
    return datetime.fromtimestamp(at / 1000, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def used_space(store, ctx) -> str:
    ref = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric", grain=Grain(platform="vmware", kind="vm"),
                     key="used_space", unit="bytes", label="Used space", direction="higher_is_worse",
                     source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, ref)
    return ref.ref


def door(fake_ng, vms=VMS, frame=WINDOW) -> None:
    window = {"start": frame.from_, "end": frame.to}
    rows = [{"item_id": item_id, "label": name, "hw_type": "vmware", "subsystem": "vm", "parent": "cluster-a",
             "contributed_key": "used_space", "unit": "bytes", "unit_shortcut": "B", "value": used}
            for item_id, name, used, _age in vms]
    total = {"label": "vm", "value": float(sum(one[2] for one in vms)), "unit": "bytes", "unit_shortcut": "B",
             "items_count": len(vms), "items_dropped": {"acl": 0, "no_data": 0}}
    fake_ng.add("POST", AGGREGATE_PATH, body={"values": "last", "metric": ["used_space"], "scope": SCOPE, **window,
                                              "set_aggregate": "sum"},
                response={"metadata": {"total": len(rows), "returned": len(rows), "metric": ["used_space"],
                                       "coverage": [{"platform": "vmware", "key": "used_space",
                                                     "items_count": len(rows)}],
                                       "windows": [{"label": "custom", "start": frame.from_ // 1000,
                                                    "end": frame.to // 1000}]},
                          "items": rows, "set": total})
    fake_ng.add("POST", AGGREGATE_PATH, body={"uuids": [one[0] for one in vms], "metric": ["used_space"],
                                              "values": "last", **window},
                response={"items": [{**row, "metric": "used_space [B]",
                                     "timeseries": {iso(SAMPLE_NOW_MS - age): row["value"]}}
                                    for row, (_id, _name, _used, age) in zip(rows, vms)]})


def total_of(tctx, store, fake_ng, period=WEEK):
    outcome = REGISTRY.call("read_metrics", tctx, store, fake_ng, {
        "subject": {"scope": {"kind": "vm", "platform": "vmware"}}, "measure_ref": used_space(store, tctx.call),
        "period": period, "values": "last", "set_aggregate": "sum"})
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    assert outcome.ok, outcome.to_json()
    return outcome.answer


def test_the_total_says_it_holds_a_stale_value_and_the_read_is_incomplete(store, ctx, fake_ng, tctx):
    door(fake_ng)
    answer = total_of(tctx, store, fake_ng)
    result = store.get_result(ctx, answer.refs_out.result_ref)
    rows = {row["name"]: row for row in store.read_result_data(ctx, result.ref)["rows"]}
    assert rows["app03"]["sample_state"] == "stale"
    assert "sample_state" not in rows["app01"] and "sample_state" not in rows["app02"]
    assert result.complete is False and result.summary["set"]["stale"] == 1
    note = result.summary["set_note"]
    assert "Stale: app03's newest sample is from " in note and ", 2 days before the end of the period, so that " in note
    assert note.endswith("not current and marked stale; the set total includes it, so it is no current total.")
    assert "no sample" not in note


def test_the_composed_total_carries_the_stale_sentence_and_is_not_whole(store, ctx, fake_ng, tctx, clock):
    door(fake_ng)
    answer = total_of(tctx, store, fake_ng)
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={answer.refs_out.result_ref})
    composed = compose_answer([{"kind": "value", "result_refs": [answer.refs_out.result_ref]}], env)
    badges = [badge["text"] for part in composed.parts for badge in part.badges]
    assert any("Stale: app03" in text and "no current total" in text for text in badges), badges


def test_counterexample_fresh_samples_give_a_current_total(store, ctx, fake_ng, tctx):
    door(fake_ng, [one[:3] + (300_000,) for one in VMS])
    answer = total_of(tctx, store, fake_ng)
    result = store.get_result(ctx, answer.refs_out.result_ref)
    assert result.complete is True and "stale" not in result.summary["set"]
    assert "Stale" not in str(result.summary.get("set_note"))


def test_counterexample_an_hourly_fed_object_is_never_stale_over_a_day(store, ctx, fake_ng, tctx):
    day = {"kind": "rolling", "rolling": "lastDay"}
    frame = window_of(parse_period(day), timezone="UTC", now_ms=SAMPLE_NOW_MS)
    # a collector fetched every 60 minutes: its newest sample lags the others by about an hour
    door(fake_ng, [one[:3] + (300_000 if one[0] != "vm-3" else 70 * 60_000,) for one in VMS], frame)
    answer = total_of(tctx, store, fake_ng, day)
    result = store.get_result(ctx, answer.refs_out.result_ref)
    assert result.complete is True and "stale" not in result.summary["set"]


def test_counterexample_a_long_window_read_on_coarse_complete_buckets_is_current(store, ctx, fake_ng, tctx):
    # 200 days back NG reads 6-hour buckets and keeps complete ones only: the newest is hours behind now
    long = {"kind": "explicit", "start": SAMPLE_NOW_MS - 200 * 86_400_000, "end": SAMPLE_NOW_MS}
    frame = window_of(parse_period(long), timezone="UTC", now_ms=SAMPLE_NOW_MS)
    door(fake_ng, [one[:3] + (10 * 3_600_000,) for one in VMS], frame)
    answer = total_of(tctx, store, fake_ng, long)
    result = store.get_result(ctx, answer.refs_out.result_ref)
    assert result.complete is True and "stale" not in result.summary["set"]


def test_one_object_days_behind_the_rest_of_a_long_window_is_stale(store, ctx, fake_ng, tctx):
    long = {"kind": "explicit", "start": SAMPLE_NOW_MS - 200 * 86_400_000, "end": SAMPLE_NOW_MS}
    frame = window_of(parse_period(long), timezone="UTC", now_ms=SAMPLE_NOW_MS)
    door(fake_ng, [one[:3] + ((10 if one[0] != "vm-3" else 82) * 3_600_000,) for one in VMS], frame)
    answer = total_of(tctx, store, fake_ng, long)
    result = store.get_result(ctx, answer.refs_out.result_ref)
    assert result.summary["set"]["stale"] == 1 and ", 3 days before the end of the period" in result.summary["set_note"]
