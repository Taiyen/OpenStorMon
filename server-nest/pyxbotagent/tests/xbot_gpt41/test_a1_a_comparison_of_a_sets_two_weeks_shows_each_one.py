"""GPT-4.1 measurement 9 Oct, group A: "Compare storage IOPS this week vs the previous week." read every device over
both weeks, and a comparison drafted over that read named no object; it shows each device's two weeks."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.period import window_of
from pyxbotagent.core.refs import (Freshness, MeasureOrigin, MeasureRef, ObjectRef, Origin, Recipe, Result, Subject,
                                   pending_data)
from pyxbotagent.testing import StaticCatalog

WEEKS = "Compare storage IOPS this week vs the previous week."
DEVICES = [("es-1", "SIM - eseries", "eseries"), ("sc-1", "SIM - compellent", "compellent"),
           ("sc-2", "SIM - compellent - 2", "compellent")]


def read_of(store, ctx, clock, *, weeks: int = 2) -> Result:
    """IO of every storage device this week, against last week when `weeks` is 2."""
    rows = []
    for at, (item, name, platform) in enumerate(DEVICES, 1):
        obj = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item, class_="storage", platform=platform,
                        kind="device", name=name, verified_by="listing", verified_at=clock(), status="determined",
                        candidates_found=1, origin=Origin(turn_seq=1, how="listed", phrase="storage"))
        store.put_object_ref(ctx, obj)
        row = {"item_id": item, "object_ref": obj.ref, "name": name, "unit": "IOPS", "value": 100.0 * at,
               "text": f"{100 * at} IOPS"}
        if weeks == 2:
            row.update({"compare_value": 90.0 * at, "compare_text": f"{90 * at} IOPS", "change": 10.0 * at,
                        "direction": "up"})
        rows.append(row)
    iops = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                      grain=Grain(platform="eseries", kind="device"), key="io_rate", unit="IOPS", label="IO",
                      source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, iops)
    this_week = window_of({"kind": "calendar", "calendar": "this_week"}, timezone=ctx.timezone, now_ms=clock())
    last_week = window_of({"kind": "calendar", "calendar": "last_week"}, timezone=ctx.timezone, now_ms=clock())
    now = clock()
    windows = [this_week.to_json(), last_week.to_json()][:weeks]
    return store.put_result(ctx, Result(
        ref=store.allocate_ref(ctx, "r"), tool="read_metrics",
        recipe=Recipe(tool="read_metrics", args={"measure_ref": iops.ref}),
        subject=Subject(object_refs=[], measure_refs=[iops.ref]), shape="rows", window=this_week, values_mode="avg",
        summary={"reading": "this week so far, against last week" if weeks == 2 else "this week so far"},
        complete=True, freshness=Freshness(read_at=now), data=pending_data(now), created_at=now),
        {"rows": rows, "set": None, "windows": windows})


def composed(store, ctx, clock, fake_ng, result: Result, draft: dict[str, Any]) -> dict[str, Any]:
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={result.ref, *draft["result_refs"]}, sentence=WEEKS)
    message = build_message(compose_answer([draft], env), thread_id=ctx.thread_id, turn_seq=1, created_at=clock(),
                            trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    return message


def test_a_comparison_of_every_devices_two_weeks_shows_each_device_in_both(store, ctx, clock, fake_ng):
    result = read_of(store, ctx, clock)
    message = composed(store, ctx, clock, fake_ng, result, {"kind": "comparison", "result_refs": [result.ref]})
    [claim] = message["claims"]
    assert claim["verification"]["passed"], claim
    [table] = [one for one in message["blocks"] if one["type"] == "table"]
    assert len(table["config"]["rows_inline"]) == 3
    assert "compare_value" in [column["key"] for column in table["config"]["columns"]]


def test_counterexample_a_comparison_over_one_week_of_a_set_still_names_its_sides(store, ctx, clock, fake_ng):
    result = read_of(store, ctx, clock, weeks=1)
    message = composed(store, ctx, clock, fake_ng, result, {"kind": "comparison", "result_refs": [result.ref]})
    assert not message["claims"][0]["verification"]["passed"]


def test_a_comparison_over_the_tools_read_of_two_weeks_shows_both_weeks_of_each(store, ctx, clock, fake_ng, catalog):
    from tests.measure.test_two_windows_own_set import (AGGREGATE, DAY_MS, LAST_WEEK, NOW, NOW_S, _answer, _cpu,
                                                        _object, _vm, call)
    from pyxbotagent.testing import tool_ctx
    refs = [_object(store, ctx, "vm-1", "crm110"), _object(store, ctx, "vm-2", "db103")]
    cpu = _cpu(store, ctx)
    week = {"start": (NOW - 7 * DAY_MS) // 1000, "end": NOW_S}
    before = {"start": (NOW - 14 * DAY_MS) // 1000, "end": (NOW - 7 * DAY_MS) // 1000}
    fake_ng.add("POST", AGGREGATE, body={"values": "avg", "metric": ["cpu_percent"],
                                         "scope": {"kind": "vm", "platforms": ["proxmox"],
                                                   "item_ids": ["vm-1", "vm-2"]}, "windows": [week, before]},
                response=_answer([_vm("vm-1", "crm110", 20.0, 35.0), _vm("vm-2", "db103", 50.0, 40.0)], week, before))
    sentence = "Compare their CPU of the last week against the week before."
    outcome = call("read_metrics", tool_ctx(call=ctx, sentence=sentence, catalog=catalog, clock=clock), store, fake_ng,
                   {"subject": {"object_refs": refs}, "measure_ref": cpu, "period": LAST_WEEK,
                    "compare_period": {"kind": "previous"}})
    assert outcome.ok, outcome.to_json()
    result = store.get_result(ctx, outcome.answer.refs_out.result_ref)
    message = composed(store, ctx, clock, fake_ng, result, {"kind": "comparison", "result_refs": [result.ref]})
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["kind"] == "count", claim
    [table] = [one for one in message["blocks"] if one["type"] == "table"]
    assert len(table["config"]["rows_inline"]) == 2


LATENCY = "Compare average latency on Lenovo vs Compellent yesterday."


def set_read(store, ctx, clock, platform: str, label: str, value: float, *, compare: float | None = None,
             set_total: bool = True) -> Result:
    """Latency of the two devices of one platform yesterday, with their average over the set when `set_total`."""
    latency = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                         grain=Grain(platform=platform, kind="device"), key="resp_t", unit="ms", label="Latency",
                         source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, latency)
    rows = []
    for at in (1, 2):
        obj = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=f"{platform}-{at}", class_="storage",
                        platform=platform, kind="device", name=f"SIM - {platform} - {at}", verified_by="listing",
                        verified_at=clock(), status="determined", candidates_found=1,
                        origin=Origin(turn_seq=1, how="listed", phrase=platform))
        store.put_object_ref(ctx, obj)
        rows.append({"item_id": obj.item_id, "object_ref": obj.ref, "name": obj.name, "platform": platform,
                     "platform_label": label, "kind": "device", "kind_label": "Device", "unit": "ms",
                     "value": value + at - 1.5, "text": f"{value + at - 1.5} ms"})
    yesterday = window_of({"kind": "calendar", "calendar": "yesterday" if compare is None else "this_week"},
                          timezone=ctx.timezone, now_ms=clock())
    windows = [yesterday.to_json()]
    held = {"value": value, "unit": "ms", "items_count": 2, "mode": "avg"} if set_total else None
    if compare is not None:
        before = window_of({"kind": "calendar", "calendar": "last_week"}, timezone=ctx.timezone, now_ms=clock())
        windows.append(before.to_json())
        held["compare_value"] = compare
    now = clock()
    return store.put_result(ctx, Result(
        ref=store.allocate_ref(ctx, "r"), tool="read_metrics",
        recipe=Recipe(tool="read_metrics", args={"measure_ref": latency.ref, "set_aggregate": "avg"}),
        subject=Subject(object_refs=[], measure_refs=[latency.ref], scope={"platform": platform, "kind": "device"}),
        shape="rows", window=yesterday, values_mode="avg", summary={"reading": "yesterday"}, complete=True,
        freshness=Freshness(read_at=now), data=pending_data(now), created_at=now),
        {"rows": rows, "set": held, "windows": windows})


def test_two_platforms_averages_over_their_sets_are_compared(store, ctx, clock, fake_ng):
    lenovo = set_read(store, ctx, clock, "eseries", "E-series", 4.0)
    compellent = set_read(store, ctx, clock, "compellent", "Dell Compellent", 6.0)
    message = composed(store, ctx, clock, fake_ng, lenovo, {"kind": "comparison",
                                                            "result_refs": [lenovo.ref, compellent.ref]})
    [claim] = message["claims"]
    assert claim["kind"] == "comparison" and claim["verification"]["passed"], claim
    assert [side["object_ref"] for side in claim["sides"]] == [None, None]
    assert [side["value"]["number"] for side in claim["sides"]] == [4.0, 6.0]
    assert "2 E-series Devices" in claim["text"] and "2 Dell Compellent Devices" in claim["text"], claim["text"]
    assert "average" in claim["text"]


def test_one_sets_average_in_two_windows_is_compared(store, ctx, clock, fake_ng):
    read = set_read(store, ctx, clock, "eseries", "E-series", 4.0, compare=5.0)
    message = composed(store, ctx, clock, fake_ng, read, {"kind": "comparison", "result_refs": [read.ref]})
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["kind"] == "comparison", claim
    # from the earlier window to the later one
    assert [side["value"]["number"] for side in claim["sides"]] == [5.0, 4.0]


def test_counterexample_sets_without_a_value_over_each_are_told_how_to_compare_them(store, ctx, clock, fake_ng):
    lenovo = set_read(store, ctx, clock, "eseries", "E-series", 4.0, set_total=False)
    compellent = set_read(store, ctx, clock, "compellent", "Dell Compellent", 6.0, set_total=False)
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={lenovo.ref, compellent.ref}, sentence=LATENCY)
    made = compose_answer([{"kind": "comparison", "result_refs": [lenovo.ref, compellent.ref]}], env)
    [part] = made.parts
    assert not part.claim["verification"]["passed"]
    assert "set_aggregate" in " ".join(part.claim["verification"]["failed"]), part.claim["verification"]


def test_counterexample_two_sets_read_for_different_measures_are_not_compared(store, ctx, clock, fake_ng):
    lenovo = set_read(store, ctx, clock, "eseries", "E-series", 4.0)
    compellent = set_read(store, ctx, clock, "compellent", "Dell Compellent", 6.0)
    other = store.get_measure_ref(ctx, compellent.subject.measure_refs[0])
    store.put_measure_ref(ctx, other.model_copy(update={"key": "read_io", "unit": "IOPS", "label": "IO Read"}))
    message = composed(store, ctx, clock, fake_ng, lenovo, {"kind": "comparison",
                                                            "result_refs": [lenovo.ref, compellent.ref]})
    assert not message["claims"][0]["verification"]["passed"]


def a_set(store, ctx, clock, *, calendar: str = "yesterday", compare: str | None = None, objects: int = 2,
          values_mode: str = "avg", platform: str = "eseries", value: float = 4.0, before: float = 5.0,
          under: str | None = None, key: str = "resp_t", label: str = "Latency", family: str | None = None,
          scope: dict[str, Any] | None = None, selection: str | None = None) -> Result:
    """Latency of `objects` devices of one platform over one calendar window (and `compare` before it), with their
    average over the set."""
    latency = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                         grain=Grain(platform=platform, kind="device"), key=key, unit="ms", label=label,
                         family=family, source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, latency)
    rows = []
    for at in range(1, objects + 1):
        obj = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=f"{platform}-{under or 'all'}-{at}", class_="storage",
                        platform=platform, kind="device", name=f"SIM - {platform} - {at}", verified_by="listing",
                        verified_at=clock(), status="determined", candidates_found=1,
                        origin=Origin(turn_seq=1, how="listed", phrase=platform))
        store.put_object_ref(ctx, obj)
        rows.append({"item_id": obj.item_id, "object_ref": obj.ref, "name": obj.name, "platform": platform,
                     "platform_label": "E-series", "kind": "device", "kind_label": "Device", "unit": "ms",
                     "value": value, "text": f"{value} ms",
                     **({"compare_value": before, "compare_text": f"{before} ms"} if compare else {})})
    window = window_of({"kind": "calendar", "calendar": calendar}, timezone=ctx.timezone, now_ms=clock())
    windows = [window.to_json()]
    held = {"value": value, "unit": "ms", "items_count": objects, "mode": "avg"}
    if compare is not None:
        windows.append(window_of({"kind": "calendar", "calendar": compare}, timezone=ctx.timezone,
                                 now_ms=clock()).to_json())
        held["compare_value"] = before
    scope = scope or {"platform": platform, "kind": "device", **({"container_ref": under} if under else {})}
    now = clock()
    return store.put_result(ctx, Result(
        ref=store.allocate_ref(ctx, "r"), tool="read_metrics",
        recipe=Recipe(tool="read_metrics", args={"measure_ref": latency.ref, "set_aggregate": "avg"}),
        subject=Subject(object_refs=[], measure_refs=[latency.ref], scope=None if selection else scope,
                        selection_ref=selection), shape="rows", window=window,
        values_mode=values_mode, summary={"reading": calendar}, complete=True, freshness=Freshness(read_at=now),
        data=pending_data(now), created_at=now), {"rows": rows, "set": held, "windows": windows})


def compared(store, ctx, clock, fake_ng, *reads: Result) -> dict[str, Any]:
    [claim] = composed(store, ctx, clock, fake_ng, reads[0], {"kind": "comparison",
                                                              "result_refs": [one.ref for one in reads]})["claims"]
    return claim


def test_one_two_week_read_named_twice_is_its_two_weeks_not_no_change(store, ctx, clock, fake_ng):
    read = a_set(store, ctx, clock, calendar="this_week", compare="last_week")
    claim = compared(store, ctx, clock, fake_ng, read, read)
    assert claim["verification"]["passed"] and [side["value"]["number"] for side in claim["sides"]] == [5.0, 4.0]


def test_one_set_read_over_two_weeks_in_two_reads_is_its_two_weeks(store, ctx, clock, fake_ng):
    this_week = a_set(store, ctx, clock, calendar="this_week", value=4.0)
    last_week = a_set(store, ctx, clock, calendar="last_week", value=5.0)
    claim = compared(store, ctx, clock, fake_ng, this_week, last_week)
    assert claim["verification"]["passed"] and [side["value"]["number"] for side in claim["sides"]] == [5.0, 4.0]
    assert "→" in claim["text"], claim["text"]


@pytest.mark.parametrize("second", [
    {"calendar": "yesterday"},  # the same set over the same window
    {"values_mode": "max", "platform": "compellent"},  # the peak of each device, not its average
    {"platform": "compellent", "compare": "today"},  # a second window beside two sets
    {"platform": "compellent", "key": "resp_t_w", "label": "Latency Write", "family": "latency"},
])
def test_counterexample_sets_that_are_not_one_comparison_are_refused(store, ctx, clock, fake_ng, second):
    first = a_set(store, ctx, clock, family="latency")
    claim = compared(store, ctx, clock, fake_ng, first, a_set(store, ctx, clock, **second))
    assert not claim["verification"]["passed"], claim["text"]


def test_two_sets_said_alike_are_told_apart_by_what_they_are_under(store, ctx, clock, fake_ng):
    first, second = (ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item, class_="storage", platform="eseries",
                               kind="device", name=name, verified_by="search", verified_at=clock(),
                               status="determined", candidates_found=1,
                               origin=Origin(turn_seq=1, how="named", phrase=name))
                     for item, name in (("dev-a", "array-a"), ("dev-b", "array-b")))
    store.put_object_ref(ctx, first)
    store.put_object_ref(ctx, second)
    claim = compared(store, ctx, clock, fake_ng, a_set(store, ctx, clock, under=first.ref),
                     a_set(store, ctx, clock, under=second.ref, value=6.0))
    assert claim["verification"]["passed"] and "under array-a" in claim["text"] and "under array-b" in claim["text"]
    alike = compared(store, ctx, clock, fake_ng, a_set(store, ctx, clock), a_set(store, ctx, clock, platform="eseries",
                                                                                  value=6.0, calendar="yesterday"))
    assert not alike["verification"]["passed"]


def test_one_object_read_with_a_set_total_in_two_weeks_is_still_that_object(store, ctx, clock, fake_ng):
    read = a_set(store, ctx, clock, calendar="this_week", compare="last_week", objects=1)
    claim = compared(store, ctx, clock, fake_ng, read)
    assert claim["verification"]["passed"] and "SIM - eseries - 1" in claim["text"], claim["text"]
    assert claim["subject"]["object_refs"], claim


def test_one_set_read_once_by_its_scope_and_once_otherwise_is_its_two_weeks(store, ctx, clock, fake_ng):
    # the same devices, asked by another scope: one set, so its two weeks are compared
    this_week = a_set(store, ctx, clock, calendar="this_week", value=4.0)
    last_week = a_set(store, ctx, clock, calendar="last_week", value=5.0, scope={"class": "storage", "kind": "device"})
    claim = compared(store, ctx, clock, fake_ng, this_week, last_week)
    assert claim["verification"]["passed"] and [side["value"]["number"] for side in claim["sides"]] == [5.0, 4.0]


def selection_named(store, ctx, clock, phrase: str, item_ids: list[str]) -> str:
    from pyxbotagent.core.refs import GrainCount, Order, Selection, SelectionOrigin
    ref = store.allocate_ref(ctx, "s")
    store.put_selection(ctx, Selection(
        ref=ref, recipe=Recipe(tool="tags", args={}), item_ids=item_ids,
        grains=[GrainCount(platform="eseries", kind="device", count=len(item_ids))],
        order=Order(label="in the order NG listed them"), filters=[], complete=True, total_count=len(item_ids),
        origin=SelectionOrigin(turn_seq=1, phrase=phrase, operation="tool"), result_ref=None, created_at=clock()))
    return ref


def test_counterexample_two_sets_said_alike_are_never_compared_as_if_they_could_be_told_apart(store, ctx, clock,
                                                                                               fake_ng):
    # one kind and count, different objects, nothing NG records to tell them apart: the comparison is refused
    production = selection_named(store, ctx, clock, "Production", ["eseries-p-1", "eseries-p-2"])
    test = selection_named(store, ctx, clock, "Test", ["eseries-t-1", "eseries-t-2"])
    claim = compared(store, ctx, clock, fake_ng, a_set(store, ctx, clock, under="p", selection=production),
                     a_set(store, ctx, clock, under="t", value=6.0, selection=test))
    assert not claim["verification"]["passed"], claim["text"]


def test_one_scope_over_two_weeks_is_one_set_though_a_device_had_no_row_last_week(store, ctx, clock, fake_ng):
    this_week = a_set(store, ctx, clock, calendar="this_week", value=4.0, objects=3)
    last_week = a_set(store, ctx, clock, calendar="last_week", value=5.0, objects=2)
    claim = compared(store, ctx, clock, fake_ng, this_week, last_week)
    assert claim["verification"]["passed"] and "→" in claim["text"], claim["text"]


def test_the_charts_of_a_ranked_set_keep_its_rank_order():
    from pyxbotagent.compose.measures import _read_objects
    from types import SimpleNamespace
    from unittest.mock import patch
    rows = {"series": [{"object_ref": ref} for ref in ("o_12", "o_2", "o_1", "o_2")]}
    with patch("pyxbotagent.compose.measures.checked_read", lambda env, ref: (None, rows)):
        assert _read_objects(SimpleNamespace(), SimpleNamespace(ref="r_1"), ordered=True) == ("o_12", "o_2", "o_1")
        assert _read_objects(SimpleNamespace(), SimpleNamespace(ref="r_1")) == ("o_1", "o_12", "o_2")
