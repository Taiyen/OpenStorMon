"""A measured column carries NG's unit key so the chat window shows GiB while the cell keeps NG's number."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose.tables import page_of
from pyxbotagent.testing import SAMPLE_NOW_MS
from pyxbotagent.tools.companions import TIE_LOOK
from pyxbotagent.tools.measure import AGGREGATE_PATH

from .conftest import cells, column

HOUR_MS = 3_600_000
LATEST = {"kind": "latest"}
LAST_HOUR = {"kind": "rolling", "rolling": "lastHour"}
SAMPLED_AT = SAMPLE_NOW_MS - 5 * 60_000
#: The top five hosts by active memory in bytes, then five below the cut.
HOSTS = [("esxi-03.production.lab.local", "SIM - vmware", 98566537216),
         ("esxi-03.production.lab.local", "SIM - vmware - 2", 96155639808),
         ("esxi-01.production.lab.local", "SIM - vmware", 89974185984),
         ("esxi-06.dr.lab.local", "SIM - vmware", 88875819008),
         ("esxi-05.dr.lab.local", "SIM - vmware", 86877585408),
         ("esxi-02.production.lab.local", "SIM - vmware", 85899345920),
         ("esxi-04.dr.lab.local", "SIM - vmware", 64424509440),
         ("esxi-01.production.lab.local", "SIM - vmware - 2", 42949672960),
         ("esxi-02.production.lab.local", "SIM - vmware - 2", 21474836480),
         ("esxi-07.dr.lab.local", "SIM - vmware", 10737418240)]


def _item(index: int, name: str, parent: str, value: float | None, *, key: str = "memory_active",
          unit: str = "bytes", shortcut: str = "B") -> dict[str, Any]:
    return {"item_id": f"esxi-{index}", "label": name, "hw_type": "vmware", "subsystem": "esxi", "parent": parent,
            "contributed_key": key, "unit": unit, "unit_shortcut": shortcut, "value": value}


def _answer(items: list[dict[str, Any]], start: int, end: int, *, key: str = "memory_active",
            count: int = 12) -> dict[str, Any]:
    return {"metadata": {"total": count, "returned": len(items), "interval": 1, "metric": [key],
                         "coverage": [{"platform": "vmware", "key": key, "items_count": count}],
                         "windows": [{"label": "custom", "start": start // 1000, "end": end // 1000}]},
            "items": items}


def test_the_top_five_esxi_hosts_by_memory_carry_the_key_of_bytes_and_keep_ngs_order(bench, fake_ng):
    measure = bench.metric("vmware", "esxi", "memory_active", "Active", "bytes", precision=0)
    start = SAMPLE_NOW_MS - HOUR_MS
    items = [_item(index, name, parent, value) for index, (name, parent, value) in enumerate(HOSTS)]
    fake_ng.add("POST", AGGREGATE_PATH, body={"values": "last", "metric": ["memory_active"], "scope": {"kind": "esxi"},
                                              "start": start, "end": SAMPLE_NOW_MS,
                                              "ordering": {"direction": "desc", "limit": 5 + TIE_LOOK}},
                response=_answer(items, start, SAMPLE_NOW_MS))
    iso = "2026-09-24T07:55:00.000Z"
    fake_ng.add("POST", AGGREGATE_PATH, body={"uuids": [one["item_id"] for one in items[:5]],
                                              "metric": ["memory_active"], "values": "last", "start": start,
                                              "end": SAMPLE_NOW_MS},
                response={"metadata": {"total": 5, "interval": 1},
                          "items": [{**one, "metric": "memory_active [B]", "timeseries": {iso: one["value"]}}
                                    for one in items[:5]]})

    answer = bench.run("read_metrics", {"subject": {"scope": {"kind": "esxi"}}, "measure_ref": measure,
                                        "period": LATEST, "ordering": {"direction": "desc", "limit": 5}},
                       sentence="list top 5 esxi hosts by memory")
    message = bench.compose({"kind": "ranking", "result_refs": [answer.refs_out.result_ref], "top_n": 5})

    [table] = [one for one in message["blocks"] if one["type"] == "table"]
    value = column(table, "value")
    assert (value["unit"], value["unit_key"], value["kind"]) == ("B", "bytes", "number")
    # the chat window steps the numbers, so the cells stay NG's own in NG's order
    assert cells(table, "value") == [value for _name, _parent, value in HOSTS[:5]]
    said = message["claims"][0]["text"]
    assert "esxi-03.production.lab.local on SIM - vmware 91.8 GiB" in said and "98566537216" not in said
    stored = bench.store.get_result(bench.ctx, answer.refs_out.result_ref)
    assert next(one for one in stored.columns if one.key == "value").unit_key == "bytes"


def test_a_percent_column_carries_its_own_key_and_is_not_stepped(bench, fake_ng):
    measure = bench.metric("vmware", "esxi", "cpu_percent", "CPU", "percent")
    start = SAMPLE_NOW_MS - HOUR_MS
    items = [_item(index, name, parent, value, key="cpu_percent", unit="percent", shortcut="%")
             for index, (name, parent, value) in enumerate([("esxi-a", "vc", 71.5), ("esxi-b", "vc", 40.25)])]
    fake_ng.add("POST", AGGREGATE_PATH, body={"values": "avg", "metric": ["cpu_percent"],
                                              "scope": {"kind": "esxi", "platforms": ["vmware"]}, "start": start,
                                              "end": SAMPLE_NOW_MS, "ordering": {"direction": "desc",
                                                                                 "limit": 2 + TIE_LOOK}},
                response=_answer(items, start, SAMPLE_NOW_MS, key="cpu_percent", count=2))

    answer = bench.run("read_metrics", {"subject": {"scope": {"platform": "vmware", "kind": "esxi"}},
                                        "measure_ref": measure, "period": LAST_HOUR,
                                        "ordering": {"direction": "desc", "limit": 2}})
    message = bench.compose({"kind": "ranking", "result_refs": [answer.refs_out.result_ref], "top_n": 2})

    [table] = [one for one in message["blocks"] if one["type"] == "table"]
    assert (column(table, "value")["unit"], column(table, "value")["unit_key"]) == ("%", "percent")
    assert cells(table, "value") == [71.5, 40.25]


def test_counterexample_a_unit_ng_already_printed_scaled_gets_no_key_so_it_is_never_stepped_twice(bench, fake_ng):
    measure = bench.metric("vmware", "esxi", "memory_active", "Active", "bytes")
    start = SAMPLE_NOW_MS - HOUR_MS
    # the key says bytes but NG already prints GiB, so the number is in GiB
    items = [_item(0, "esxi-a", "vc", 92.5, shortcut="GiB"), _item(1, "esxi-b", "vc", 80.0, shortcut="GiB")]
    fake_ng.add("POST", AGGREGATE_PATH, body={"values": "avg", "metric": ["memory_active"],
                                              "scope": {"kind": "esxi", "platforms": ["vmware"]}, "start": start,
                                              "end": SAMPLE_NOW_MS},
                response=_answer(items, start, SAMPLE_NOW_MS, count=2))

    answer = bench.run("read_metrics", {"subject": {"scope": {"platform": "vmware", "kind": "esxi"}},
                                        "measure_ref": measure, "period": LAST_HOUR})

    stored = bench.store.get_result(bench.ctx, answer.refs_out.result_ref)
    value = next(one for one in stored.columns if one.key == "value")
    assert (value.unit, value.unit_key) == ("GiB", None)


def test_a_zero_stays_a_number_and_a_missing_value_stays_empty_in_a_column_of_bytes(bench, fake_ng):
    measure = bench.metric("vmware", "esxi", "memory_active", "Active", "bytes")
    start = SAMPLE_NOW_MS - HOUR_MS
    items = [_item(0, "esxi-a", "vc", 1073741824), _item(1, "esxi-b", "vc", 0), _item(2, "esxi-c", "vc", None)]
    fake_ng.add("POST", AGGREGATE_PATH, body={"values": "avg", "metric": ["memory_active"],
                                              "scope": {"kind": "esxi", "platforms": ["vmware"]}, "start": start,
                                              "end": SAMPLE_NOW_MS},
                response=_answer(items, start, SAMPLE_NOW_MS, count=3))

    answer = bench.run("read_metrics", {"subject": {"scope": {"platform": "vmware", "kind": "esxi"}},
                                        "measure_ref": measure, "period": LAST_HOUR})

    page = _page(bench, answer.refs_out.result_ref)
    at = [one["key"] for one in page["columns"]].index("value")
    assert page["columns"][at]["unit_key"] == "bytes"
    assert [row[at] for row in page["rows"]] == [1073741824, 0, None]


def test_the_two_periods_and_their_change_carry_the_key_of_bytes(bench, fake_ng):
    measure = bench.metric("vmware", "esxi", "memory_active", "Active", "bytes")
    today, yesterday = (1790200800, 1790236800), (1790114400, 1790200800)
    items = [{**_item(0, "esxi-a", "vc", None), "values": [2147483648, 1073741824]},
             {**_item(1, "esxi-b", "vc", None), "values": [1073741824, 1073741824]}]
    fake_ng.add("POST", AGGREGATE_PATH, body={
        "values": "avg", "metric": ["memory_active"], "scope": {"kind": "esxi", "platforms": ["vmware"]},
        "windows": [{"start": start, "end": end} for start, end in (today, yesterday)]}, response={
        "metadata": {"total": 2, "returned": 2, "interval": 5, "metric": ["memory_active"],
                     "coverage": [{"platform": "vmware", "key": "memory_active", "items_count": 2}],
                     "windows": [{"label": "custom", "start": start, "end": end} for start, end in (today, yesterday)]},
        "items": items})

    answer = bench.run("read_metrics", {"subject": {"scope": {"platform": "vmware", "kind": "esxi"}},
                                        "measure_ref": measure, "period": {"kind": "calendar", "calendar": "today"},
                                        "compare_period": {"kind": "calendar", "calendar": "yesterday"},
                                        "values": "avg"},
                       sentence="memory of esxi hosts today compared with yesterday")

    page = _page(bench, answer.refs_out.result_ref)
    keys = {one["key"]: one["unit_key"] for one in page["columns"] if one["kind"] == "number"}
    assert keys == {"value": "bytes", "compare_value": "bytes", "change": "bytes"}
    at = [one["key"] for one in page["columns"]].index("change")
    assert sorted(row[at] for row in page["rows"]) == [0, 1073741824]


def _page(bench, ref: str) -> dict[str, Any]:
    """The first page of a stored result, as the chat window reads every page after the first."""
    result = bench.store.get_result(bench.ctx, ref)
    return page_of(result, bench.store.read_result_data(bench.ctx, ref), access_checked_at=SAMPLE_NOW_MS)


def test_a_column_of_hertz_is_read_in_one_prefix_on_every_page(bench, fake_ng):
    # 6 Oct: 'top VMware VMs by CPU Hz, convert to GHz' came back as 2400000000 Hz; NG's own page shows GHz
    measure = bench.metric("vmware", "vm", "cpu_usage", "Usage", "hertz")
    start = SAMPLE_NOW_MS - HOUR_MS
    values = [2_400_000_000, 1_150_000_000, 650_000_000]
    items = [_item(index, f"vm-{index}", "SIM - vmware", value, key="cpu_usage", unit="hertz", shortcut="Hz")
             for index, value in enumerate(values)]
    fake_ng.add("POST", AGGREGATE_PATH, body={"values": "avg", "metric": ["cpu_usage"], "scope": {"kind": "vm"},
                                              "start": start, "end": SAMPLE_NOW_MS,
                                              "ordering": {"direction": "desc", "limit": 3 + TIE_LOOK}},
                response=_answer(items, start, SAMPLE_NOW_MS, key="cpu_usage", count=3))

    answer = bench.run("read_metrics", {"subject": {"scope": {"kind": "vm"}}, "measure_ref": measure,
                                        "period": LAST_HOUR, "ordering": {"direction": "desc", "limit": 3}},
                       sentence="top 3 vmware vms by cpu hz in the last hour, convert to GHz")
    message = bench.compose({"kind": "ranking", "result_refs": [answer.refs_out.result_ref], "top_n": 3})

    [table] = [one for one in message["blocks"] if one["type"] == "table"]
    assert column(table, "value")["unit"] == "GHz"
    assert cells(table, "value") == [2.4, 1.15, 0.65]
    result = bench.store.get_result(bench.ctx, answer.refs_out.result_ref)
    page = page_of(result, bench.store.read_result_data(bench.ctx, answer.refs_out.result_ref),
                   access_checked_at=SAMPLE_NOW_MS)
    value = next(index for index, one in enumerate(page["columns"]) if one["key"] == "value")
    assert page["columns"][value]["unit"] == "GHz" and [row[value] for row in page["rows"]] == [2.4, 1.15, 0.65]
    # the stored value stays NG's own
    assert [row["value"] for row in bench.store.read_result_data(bench.ctx, answer.refs_out.result_ref)["rows"]] \
        == values


def test_a_rescaled_column_drops_ngs_precision_and_keeps_values_apart_from_a_threshold_in_its_own_prefix():
    from types import SimpleNamespace

    from pyxbotagent.compose.tables import SCALE_KEY, _apart_from_threshold, _one_prefix

    # NG's precision 1 is for MHz (memory speed); drawn in GHz it would round 2.666 to 2.7
    made = [{"key": "value", "label": "Speed", "unit": "Hz", "unit_key": "hertz", "kind": "number", "precision": 1}]
    rows = [{"value": 2_666_000_000}, {"value": 2_400_100_000}]
    _one_prefix(rows, made)
    assert made[0]["unit"] == "GHz" and "precision" not in made[0] and made[0][SCALE_KEY]["by"] == 1_000_000_000
    # above 2.4 GHz: 2.4001 GHz needs four decimals to stay apart from the threshold
    result = SimpleNamespace(recipe=SimpleNamespace(args={"filter": {"op": "gt", "value": 2_400_000_000}}))
    assert _apart_from_threshold(result, rows, made[0]) == 4
