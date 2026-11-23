"""Windows built from named pieces: decreases, per-day peaks, step-vs-window length, and short windows with no sample."""

from __future__ import annotations

from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, tool_ctx
from pyxbotagent.tools import measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.registry import REGISTRY

PRAGUE = ZoneInfo("Europe/Prague")
NOW = SAMPLE_NOW_MS  # Thursday 24 September 2026, 10:00 in Prague
NOW_S = NOW // 1000
HOUR_MS = 3_600_000
DAY_MS = 24 * HOUR_MS
AGGREGATE = "exporter/timeseries/aggregate"
SERIES = "exporter/timeseries"
DECREASE = "Which Proxmox VMs had a decrease in CPU over the last week?"
PEAK_PER_DAY = "Give me the peak IOPS of NIMBLE-AF40-PROD01 per day this week."
LAST_WEEK = {"kind": "rolling", "rolling": "lastWeek"}
THIS_WEEK = {"kind": "calendar", "calendar": "this_week"}
DAILY_PEAK = {"every": "day", "values": "max"}


def _local_ms(year, month, day, hour=0, minute=0) -> int:
    return int(datetime(year, month, day, hour, minute, tzinfo=PRAGUE).timestamp() * 1000)


def _utc_ms(stamp: str) -> int:
    return int(datetime.fromisoformat(stamp).replace(tzinfo=timezone.utc).timestamp() * 1000)


def put_object(store, ctx, item_id, name, *, platform, kind):
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, platform=platform, kind=kind, name=name,
                    verified_by="search", verified_at=NOW, status="determined", candidates_found=1,
                    origin=Origin(turn_seq=1, how="named", phrase=name, from_ref=None, matched_words=None))
    store.put_object_ref(ctx, ref)
    return ref.ref


def put_metric(store, ctx, *, platform, kind, key, unit, label):
    ref = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric", grain=Grain(platform=platform, kind=kind),
                     key=key, unit=unit, label=label, direction="higher_is_worse", source="ng-metadata",
                     origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, ref)
    return ref.ref


def _door_reads(ng) -> list:
    """NG requests, excluding the classes lookup used for row labels and NG's data status asked beside no data."""
    return [one for one in ng.requests if one[1] not in ("architecture/classes", "data_status")]


def call(name, tctx, store, fake_ng, args):
    outcome = REGISTRY.call(name, tctx, store, fake_ng, args)
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    return outcome


def _vm(item_id, name, first, second):
    return {"item_id": item_id, "label": name, "hw_type": "proxmox", "subsystem": "vm", "parent": "pve001",
            "contributed_key": "cpu_percent", "unit": "percent", "unit_shortcut": "%", "values": [first, second]}


def _two_windows(items, first, second):
    return {"metadata": {"total": len(items), "returned": len(items), "interval": 60, "metric": ["cpu_percent"],
                         "coverage": [{"platform": "proxmox", "key": "cpu_percent", "items_count": len(items)}],
                         "windows": [{"label": "a", **first}, {"label": "b", **second}]},
            "items": items}


PROXMOX_VMS = {"scope": {"kind": "vm", "platform": "proxmox"}}
VMS = [_vm("vm-1", "crm110", 20.0, 35.0), _vm("vm-2", "db103", 50.0, 40.0), _vm("vm-3", "web7", None, 10.0)]


def test_a_decrease_over_the_last_week_against_the_week_before_is_one_read_with_the_change_of_every_row(
        store, ctx, fake_ng, catalog, clock):
    cpu = put_metric(store, ctx, platform="proxmox", kind="vm", key="cpu_percent", unit="%", label="CPU")
    week = {"start": (NOW - 7 * DAY_MS) // 1000, "end": NOW_S}
    before = {"start": (NOW - 14 * DAY_MS) // 1000, "end": (NOW - 7 * DAY_MS) // 1000}
    fake_ng.add("POST", AGGREGATE, body={"values": "avg", "metric": ["cpu_percent"],
                                         "scope": {"kind": "vm", "platforms": ["proxmox"]}, "windows": [week, before]},
                response=_two_windows(VMS, week, before))
    tctx = tool_ctx(call=ctx, sentence=DECREASE, catalog=catalog, clock=clock)

    outcome = call("read_metrics", tctx, store, fake_ng, {"subject": PROXMOX_VMS, "measure_ref": cpu,
                                                          "period": LAST_WEEK, "compare_period": {"kind": "previous"}})

    answer = outcome.answer
    # one read of the door; beside it only NG's list of classes, for the labels of the rows kept
    assert outcome.ok and len(_door_reads(fake_ng)) == 1 and not fake_ng.unplayed()
    assert [(row["name"], row["change"], row["direction"]) for row in answer.rows] == [
        ("crm110", -15.0, "down"), ("db103", 10.0, "up"), ("web7", None, None)]
    assert answer.summary["reading"] == ("the last 7 days, ending now, against the 7 days before the last 7 days")
    assert [one["label"] for one in answer.extras["windows"]] == ["the last 7 days, ending now",
                                                                  "the 7 days before the last 7 days"]
    result = store.get_result(ctx, answer.refs_out.result_ref)
    assert "change" in [one.key for one in result.columns]


def test_a_decrease_from_the_start_of_the_week_to_its_end_reads_its_last_day_against_its_first(
        store, ctx, fake_ng, catalog, clock):
    cpu = put_metric(store, ctx, platform="proxmox", kind="vm", key="cpu_percent", unit="%", label="CPU")
    end = {"start": (NOW - DAY_MS) // 1000, "end": NOW_S}
    start = {"start": (NOW - 7 * DAY_MS) // 1000, "end": (NOW - 6 * DAY_MS) // 1000}
    fake_ng.add("POST", AGGREGATE, body={"values": "avg", "metric": ["cpu_percent"],
                                         "scope": {"kind": "vm", "platforms": ["proxmox"]}, "windows": [end, start]},
                response=_two_windows(VMS, end, start))
    tctx = tool_ctx(call=ctx, sentence=DECREASE, catalog=catalog, clock=clock)

    outcome = call("read_metrics", tctx, store, fake_ng, {"subject": PROXMOX_VMS, "measure_ref": cpu,
                                                          "period": LAST_WEEK,
                                                          "compare_period": {"kind": "start_to_end"}})

    answer = outcome.answer
    assert outcome.ok and answer.rows[0]["direction"] == "down"
    assert answer.summary["reading"] == ("the last 24 hours of the last 7 days, against the first 24 hours of the "
                                         "last 7 days")


def test_an_earlier_period_sent_first_still_says_the_change_from_the_earlier_to_the_later(
        store, ctx, fake_ng, catalog, clock):
    cpu = put_metric(store, ctx, platform="proxmox", kind="vm", key="cpu_percent", unit="%", label="CPU")
    last_week = {"start": _local_ms(2026, 9, 14) // 1000, "end": _local_ms(2026, 9, 21) // 1000}
    this_week = {"start": _local_ms(2026, 9, 21) // 1000, "end": NOW_S}
    fake_ng.add("POST", AGGREGATE, body={"values": "avg", "metric": ["cpu_percent"],
                                         "scope": {"kind": "vm", "platforms": ["proxmox"]},
                                         "windows": [last_week, this_week]},
                response=_two_windows([_vm("vm-1", "crm110", 20.0, 35.0)], last_week, this_week))
    tctx = tool_ctx(call=ctx, sentence="How did CPU of Proxmox VMs change last week compared to this week?",
                    catalog=catalog, clock=clock)

    outcome = call("read_metrics", tctx, store, fake_ng, {
        "subject": PROXMOX_VMS, "measure_ref": cpu, "period": {"kind": "calendar", "calendar": "last_week"},
        "compare_period": THIS_WEEK})

    assert outcome.answer.rows[0]["change"] == 15.0 and outcome.answer.rows[0]["direction"] == "up"


def test_one_period_alone_carries_no_change_and_no_reading(store, ctx, fake_ng, catalog, clock):
    cpu = put_metric(store, ctx, platform="proxmox", kind="vm", key="cpu_percent", unit="%", label="CPU")
    item = {**_vm("vm-1", "crm110", None, None), "value": 20.0}
    del item["values"]
    fake_ng.add("POST", AGGREGATE, body={"values": "avg", "metric": ["cpu_percent"],
                                         "scope": {"kind": "vm", "platforms": ["proxmox"]},
                                         "start": NOW - 7 * DAY_MS, "end": NOW},
                response={"metadata": {"total": 1, "returned": 1, "interval": 60, "coverage": [],
                                       "windows": [{"label": "a", "start": (NOW - 7 * DAY_MS) // 1000,
                                                    "end": NOW_S}]}, "items": [item]})
    tctx = tool_ctx(call=ctx, sentence="CPU of Proxmox VMs over the last week", catalog=catalog, clock=clock)

    outcome = call("read_metrics", tctx, store, fake_ng, {"subject": PROXMOX_VMS, "measure_ref": cpu,
                                                          "period": LAST_WEEK})

    assert outcome.ok and "change" not in outcome.answer.rows[0] and "reading" not in outcome.answer.summary


def test_two_periods_that_overlap_are_put_to_the_person_before_ng_is_asked(store, ctx, fake_ng, catalog, clock):
    cpu = put_metric(store, ctx, platform="proxmox", kind="vm", key="cpu_percent", unit="%", label="CPU")
    tctx = tool_ctx(call=ctx, sentence="compare RAM for last hour vs last 5 hours", catalog=catalog, clock=clock)

    outcome = call("read_metrics", tctx, store, fake_ng, {
        "subject": PROXMOX_VMS, "measure_ref": cpu, "period": {"kind": "rolling", "rolling": "lastHour"},
        "compare_period": {"kind": "rolling", "rolling": "lastHour", "count": 5}})

    assert outcome.refusal_code == "period_mismatch" and fake_ng.requests == []
    assert outcome.refusal.detail["why"] == "overlap"
    assert {"kind": "previous", "count": 4} in [one["compare_period"] for one in outcome.refusal.detail["offer"]]


def _nimble(store, ctx):
    obj = put_object(store, ctx, "n-1", "NIMBLE-AF40-PROD01", platform="nimble", kind="volume")
    iops = put_metric(store, ctx, platform="nimble", kind="volume", key="iops", unit="IOPS", label="IOPS")
    return obj, iops


def test_the_peak_of_each_day_is_the_highest_sample_of_each_local_day_with_its_time(
        store, ctx, fake_ng, catalog, clock):
    obj, iops = _nimble(store, ctx)
    monday = _local_ms(2026, 9, 21)
    samples = {"2026-09-21T02:00:00.000Z": 1000.0, "2026-09-21T10:00:00.000Z": 3000.0,
               # Monday in UTC, Tuesday 00:30 in Prague: it belongs to Tuesday
               "2026-09-21T22:30:00.000Z": 7000.0,
               "2026-09-22T06:00:00.000Z": 100.0, "2026-09-22T06:05:00.000Z": 100.0,
               "2026-09-22T12:30:00.000Z": 19000.0, "2026-09-23T08:00:00.000Z": 500.0,
               "2026-09-24T06:00:00.000Z": 800.0, "2026-09-24T06:05:00.000Z": None}
    fake_ng.add("POST", SERIES, body={"uuids": ["n-1"], "metric": ["iops"], "start": monday // 1000, "end": NOW_S,
                                      "overrideInterval": 5, "format": "json"},
                response={"metadata": {"start": monday // 1000, "end": NOW_S},
                          "items": [{"item_id": "n-1", "label": "NIMBLE-AF40-PROD01", "metric": "iops [IOPS]",
                                     "unit": "IOPS", "unit_shortcut": "IOPS", "timeseries": samples}]})
    tctx = tool_ctx(call=ctx, sentence=PEAK_PER_DAY, catalog=catalog, clock=clock)

    outcome = call("read_series", tctx, store, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": iops,
                                                         "period": {**THIS_WEEK, "step": DAILY_PEAK}})

    answer = outcome.answer
    assert outcome.ok and not fake_ng.unplayed()
    assert [(row["step"], row["value"], row["at"], row["partial"]) for row in answer.rows] == [
        ("Mon 21 Sep", 3000.0, _utc_ms("2026-09-21T10:00:00"), False),
        ("Tue 22 Sep", 19000.0, _utc_ms("2026-09-22T12:30:00"), False),
        ("Wed 23 Sep", 500.0, _utc_ms("2026-09-23T08:00:00"), False),
        ("Thu 24 Sep", 800.0, _utc_ms("2026-09-24T06:00:00"), True)]
    # one object over a few days is read in 5-minute samples, and the peak is said as the highest of those
    assert answer.window.bucket_minutes == 1440 and "the highest 5-minute sample of each day" in answer.window.label
    assert answer.extras["series"][0]["peak"] == {"value": 19000.0, "at": _utc_ms("2026-09-22T12:30:00")}
    assert answer.summary["step"]["every"] == "day" and answer.summary["step"]["values"] == "max"
    result = store.get_result(ctx, answer.refs_out.result_ref)
    data = store.read_result_data(ctx, answer.refs_out.result_ref)
    assert result.values_mode == "max" and len(data["series"][0]["steps"]) == 4
    assert data["series"][0]["points"][1] == [_utc_ms("2026-09-22T12:30:00"), 19000.0]


def test_per_day_is_never_answered_with_one_value_for_the_week(store, ctx, fake_ng, catalog, clock):
    obj, iops = _nimble(store, ctx)
    tctx = tool_ctx(call=ctx, sentence=PEAK_PER_DAY, catalog=catalog, clock=clock)

    left_out = call("read_metrics", tctx, store, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": iops,
                                                           "period": THIS_WEEK, "values": "max"})
    one_value = call("read_metrics", tctx, store, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": iops,
                                                            "period": {**THIS_WEEK, "step": DAILY_PEAK},
                                                            "values": "max"})
    spread = call("distribution", tctx, store, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": iops,
                                                         "period": {**THIS_WEEK, "step": DAILY_PEAK}})

    assert left_out.refusal_code == "period_mismatch" and left_out.refusal.detail["why"] == "step_left_out"
    assert one_value.refusal_code == "unsupported" and spread.refusal_code == "unsupported"
    assert "read_series" in one_value.refusal.detail["next_step"]
    assert fake_ng.requests == []


def test_a_week_without_per_day_is_read_by_the_step_sent_and_says_so(store, ctx, fake_ng, catalog, clock):
    # a step is a way to a trend or a usual value: read as sent, and the answer says the question named no step
    obj, iops = _nimble(store, ctx)
    monday = _local_ms(2026, 9, 21)
    fake_ng.add("POST", SERIES, body={"uuids": ["n-1"], "metric": ["iops"], "start": monday // 1000, "end": NOW_S,
                                      "overrideInterval": 5, "format": "json"},
                response={"metadata": {"start": monday // 1000, "end": NOW_S},
                          "items": [{"item_id": "n-1", "label": "NIMBLE-AF40-PROD01", "metric": "iops [IOPS]",
                                     "unit": "IOPS", "unit_shortcut": "IOPS",
                                     "timeseries": {"2026-09-22T12:30:00.000Z": 19000.0}}]})
    tctx = tool_ctx(call=ctx, sentence="Show the IOPS of NIMBLE-AF40-PROD01 this week", catalog=catalog,
                    clock=clock)

    outcome = call("read_series", tctx, store, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": iops,
                                                         "period": {**THIS_WEEK, "step": DAILY_PEAK}})

    assert outcome.ok, outcome.to_json()
    assert outcome.answer.summary["read_as_sent"] == "shown for each day, though the question named no step"
    assert outcome.answer.summary["read_as_sent_why"] == ["step_not_asked"]
    stored = store.get_result(ctx, outcome.answer.refs_out.result_ref)
    assert stored.summary["read_as_sent"] == "shown for each day, though the question named no step"


def test_a_bucket_longer_than_the_window_is_refused_and_none_follows_the_window(store, ctx, fake_ng, catalog, clock):
    obj = put_object(store, ctx, "p-1", "pve001", platform="proxmox", kind="node")
    cpu = put_metric(store, ctx, platform="proxmox", kind="node", key="cpu_percent", unit="%", label="CPU")
    half_hour = {"kind": "explicit", "start": NOW - HOUR_MS // 2, "end": NOW}
    tctx = tool_ctx(call=ctx, sentence="Show the CPU graph of pve001 for the last half hour.", catalog=catalog,
                    clock=clock)

    hourly = call("read_series", tctx, store, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": cpu,
                                                        "period": half_hour, "bucket": "hour"})
    assert hourly.refusal_code == "period_mismatch" and hourly.refusal.detail["why"] == "step_longer_than_window"
    assert fake_ng.requests == []

    fake_ng.add("POST", SERIES, body={"uuids": ["p-1"], "metric": ["cpu_percent"], "start": (NOW - HOUR_MS // 2) // 1000,
                                      "end": NOW_S, "overrideInterval": 5, "format": "json"},
                response={"items": [{"item_id": "p-1", "label": "pve001", "unit_shortcut": "%",
                                     "timeseries": {"2026-09-24T07:35:00.000Z": 12.0,
                                                    "2026-09-24T07:40:00.000Z": 14.0}}]})
    default = call("read_series", tctx, store, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": cpu,
                                                         "period": half_hour})
    assert default.ok and default.answer.window.bucket_minutes == 5 and not fake_ng.unplayed()


ESXI = "esxi-04.dr.lab.local"


def _esxi(store, ctx):
    obj = put_object(store, ctx, "h-4", ESXI, platform="vmware", kind="esxi_host")
    cpu = put_metric(store, ctx, platform="vmware", kind="esxi_host", key="cpu_percent", unit="%", label="CPU")
    return obj, cpu


def _empty_read(fake_ng, start_ms):
    fake_ng.add("POST", AGGREGATE, body={"values": "avg", "metric": ["cpu_percent"],
                                         "scope": {"kind": "esxi_host", "platforms": ["vmware"], "item_ids": ["h-4"]},
                                         "start": start_ms, "end": NOW},
                response={"metadata": {"total": 1, "returned": 1, "interval": 1, "coverage": [],
                                       "windows": [{"label": "a", "start": start_ms // 1000, "end": NOW_S}]},
                          "items": [{"item_id": "h-4", "label": ESXI, "hw_type": "vmware", "subsystem": "esxi_host",
                                     "contributed_key": "cpu_percent", "unit_shortcut": "%", "value": None}]})


def test_a_window_shorter_than_the_sampling_offers_the_newest_sample_at_its_own_time(
        store, ctx, fake_ng, catalog, clock):
    obj, cpu = _esxi(store, ctx)
    _empty_read(fake_ng, NOW - 30_000)
    fake_ng.add("POST", AGGREGATE, body={"uuids": ["h-4"], "metric": ["cpu_percent"], "values": "last",
                                         "start": NOW - HOUR_MS, "end": NOW},
                response={"items": [{"item_id": "h-4", "label": ESXI, "metric": "cpu_percent [%]",
                                     "unit_shortcut": "%", "timeseries": {"2026-09-24T07:50:00.000Z": 30.0,
                                                                          "2026-09-24T07:55:00.000Z": 31.5}}]})
    tctx = tool_ctx(call=ctx, sentence=f"show the average cpu usage of {ESXI} for the last 30 seconds", catalog=catalog,
                    clock=clock)

    outcome = call("read_metrics", tctx, store, fake_ng, {
        "subject": {"object_ref": obj}, "measure_ref": cpu,
        "period": {"kind": "explicit", "start": NOW - 30_000, "end": NOW}})

    answer = outcome.answer
    assert outcome.ok and not fake_ng.unplayed()
    # the window's own answer stays empty: the offered sample is beside it, never its value
    assert answer.rows[0]["value"] is None and answer.empty is not None
    offered = answer.summary["newest_before_window"]
    assert offered["samples"] == [{"object_ref": obj, "name": ESXI, "value": 31.5, "unit": "%", "text": "31.5 %",
                                   "time": _utc_ms("2026-09-24T07:55:00")}]
    assert "5 minutes apart" in offered["said"] and "not the value of the window" in offered["said"]
    data = store.read_result_data(ctx, answer.refs_out.result_ref)
    assert data["rows"][0]["value"] is None and data["newest_before_window"]["samples"][0]["value"] == 31.5


def test_a_longer_window_without_a_value_offers_nothing_else(store, ctx, fake_ng, catalog, clock):
    obj, cpu = _esxi(store, ctx)
    _empty_read(fake_ng, NOW - 2 * HOUR_MS)
    tctx = tool_ctx(call=ctx, sentence=f"show the average cpu usage of {ESXI} for the last 2 hours", catalog=catalog,
                    clock=clock)

    outcome = call("read_metrics", tctx, store, fake_ng, {
        "subject": {"object_ref": obj}, "measure_ref": cpu,
        "period": {"kind": "rolling", "rolling": "lastHour", "count": 2}})

    assert outcome.ok and len(_door_reads(fake_ng)) == 1
    assert "newest_before_window" not in outcome.answer.summary


def test_a_series_without_the_step_the_question_named_never_gives_one_value_for_the_window(
        store, ctx, fake_ng, catalog, clock):
    # the step the person said and the read left out stays refused for read_series too, before NG is read
    obj, iops = _nimble(store, ctx)
    tctx = tool_ctx(call=ctx, sentence=PEAK_PER_DAY, catalog=catalog, clock=clock)

    outcome = call("read_series", tctx, store, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": iops,
                                                         "period": THIS_WEEK})

    assert outcome.refusal_code == "period_mismatch" and outcome.refusal.detail["why"] == "step_left_out"
    assert outcome.refusal.detail["offer"][0]["step"] == DAILY_PEAK
    assert fake_ng.requests == []
