"""F7: both sides of an in/out (read/write) pair read for one object over one window are drawn as one chart with a
line per side, the way NG draws "WAN Data [b]"; anything else stays a chart of its own."""

from __future__ import annotations

from typing import Any

from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, Subject

FIVE_MINUTES_MS = 300_000
TODAY = {"kind": "calendar", "calendar": "today"}
LATEST = {"kind": "latest"}
LAST_WEEK = {"kind": "rolling", "rolling": "lastWeek"}


def _metric(world, key: str, label: str, *, family: str | None = "throughput", unit: str = "bits_per_second",
            shortcut: str = "b/s", platform: str = "fortigate", kind: str = "device") -> MeasureRef:
    made = MeasureRef(ref=world.store.allocate_ref(world.ctx, "m"), measure_kind="metric",
                      grain=Grain(platform=platform, kind=kind), key=key, family=family, unit=unit,
                      shortcut=shortcut, label=label, source="ng-metadata",
                      origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    world.store.put_measure_ref(world.ctx, made)
    return made


def _read(world, obj, measure, values: list[float], *, period: dict[str, Any] = TODAY, unit: str = "b/s"):
    window = world.window(period)
    points = [[window.to - (len(values) - index) * FIVE_MINUTES_MS, value] for index, value in enumerate(values)]
    return world.result("read_series", {"series": [{"item_id": obj.item_id, "object_ref": obj.ref, "unit": unit,
                                                    "points": points}]},
                        shape="series", window=window, summary={"bucket_minutes": 5},
                        subject=Subject(object_refs=[obj.ref], measure_refs=[measure.ref]))


def _draft(obj, measure, result, **row) -> dict[str, Any]:
    return {"kind": "value", "subject": {"object_refs": [obj.ref], "selection_ref": None},
            "result_refs": [result.ref], "measure_ref": measure.ref, "row": {"object_ref": obj.ref, **row}}


def _firewall(world, name: str = "FgT1"):
    return world.obj(name, f"fg-{name}", platform="fortigate", kind="device", class_="network")


def _charts(message: dict[str, Any]) -> list[dict[str, Any]]:
    return [block for block in message["blocks"] if block["type"] == "timeseries"]


def test_in_and_out_of_one_firewall_are_one_chart_with_a_line_per_side(world):
    fw = _firewall(world)
    data_in = _metric(world, "bits_data_in", "Data in")
    data_out = _metric(world, "bits_data_out", "Data out")
    read_in = _read(world, fw, data_in, [100.0, 300.0, 200.0])
    read_out = _read(world, fw, data_out, [40.0, 60.0, 50.0])
    message = world.compose(_draft(fw, data_in, read_in), _draft(fw, data_out, read_out))
    [chart] = _charts(message)
    series = chart["config"]["series"]
    assert [one["measure"]["ref"] for one in series] == [data_in.ref, data_out.ref]
    assert {one["subject"]["ref"] for one in series} == {fw.ref}
    # the legend tells the sides apart; the object is said above the chart
    assert len({one["label"] for one in series}) == 2 and all(fw.name not in one["label"] for one in series)
    assert chart["title"].endswith("in and out")
    assert [one["data_ref"]["ref"] for one in series] == [read_in.ref, read_out.ref]
    assert chart["config"]["stats"] is None
    assert chart["claim_ids"] == [claim["id"] for claim in message["claims"]]
    above = message["blocks"][message["blocks"].index(chart) - 1]
    assert above["type"] == "text" and len(above["claim_ids"]) == 2
    # the window is said once: the first side whole, the second without it; each claim keeps its whole sentence
    first, second = message["claims"]
    assert first["text"] in above["config"]["markdown"]
    assert second["text"] not in above["config"]["markdown"]
    assert above["config"]["markdown"].count(first["window"]["label"]) == 1
    assert above["fallback_text"] == f"{first['text']} {second['text']}"
    assert not [block for block in message["blocks"] if block["type"] == "table"]


def test_the_in_side_is_drawn_first_whichever_was_drafted_first(world):
    fw = _firewall(world)
    data_in = _metric(world, "bits_data_in", "Data in")
    data_out = _metric(world, "bits_data_out", "Data out")
    read_in = _read(world, fw, data_in, [1.0, 2.0])
    read_out = _read(world, fw, data_out, [3.0, 4.0])
    message = world.compose(_draft(fw, data_out, read_out), _draft(fw, data_in, read_in))
    [chart] = _charts(message)
    assert [one["measure"]["ref"] for one in chart["config"]["series"]] == [data_in.ref, data_out.ref]


def test_read_and_write_latency_is_one_chart(world):
    lun = world.obj("lun-7", "lun-7", platform="3par", kind="volume", class_="storage")
    read = _metric(world, "read_latency", "Read latency", family="latency", unit="ms", shortcut="ms",
                   platform="3par", kind="volume")
    write = _metric(world, "write_latency", "Write latency", family="latency", unit="ms", shortcut="ms",
                    platform="3par", kind="volume")
    message = world.compose(_draft(lun, read, _read(world, lun, read, [1.0, 2.0], unit="ms")),
                            _draft(lun, write, _read(world, lun, write, [3.0, 4.0], unit="ms")))
    [chart] = _charts(message)
    assert chart["title"] == "Read and write latency"
    assert len(chart["config"]["series"]) == 2


def test_a_right_now_pair_read_a_moment_apart_is_still_one_chart(world):
    fw = _firewall(world)
    data_in = _metric(world, "bits_data_in", "Data in")
    data_out = _metric(world, "bits_data_out", "Data out")
    read_in = _read(world, fw, data_in, [5.0, 6.0], period=LATEST)
    world.clock.advance(20_000)
    read_out = _read(world, fw, data_out, [7.0, 8.0], period=LATEST)
    message = world.compose(_draft(fw, data_in, read_in), _draft(fw, data_out, read_out))
    assert len(_charts(message)) == 1 and len(_charts(message)[0]["config"]["series"]) == 2


def test_counterexample_unrelated_metrics_stay_charts_of_their_own(world):
    fw = _firewall(world)
    data_in = _metric(world, "bits_data_in", "Data in")
    cpu = _metric(world, "cpu_usage", "CPU", family="cpu_utilization", unit="percent", shortcut="%")
    message = world.compose(_draft(fw, data_in, _read(world, fw, data_in, [1.0, 2.0])),
                            _draft(fw, cpu, _read(world, fw, cpu, [3.0, 4.0], unit="%")))
    charts = _charts(message)
    assert len(charts) == 2 and all(len(chart["config"]["series"]) == 1 for chart in charts)
    # a one-line chart keeps its object's name and its own numbers
    assert charts[0]["config"]["series"][0]["label"] == fw.name and charts[0]["config"]["stats"] is not None


def test_counterexample_in_and_out_in_different_units_are_not_one_pair(world):
    fw = _firewall(world)
    bits_in = _metric(world, "bits_data_in", "Data in")
    bytes_out = _metric(world, "data_out", "Data out", unit="bytes_per_second", shortcut="B/s")
    message = world.compose(_draft(fw, bits_in, _read(world, fw, bits_in, [1.0, 2.0])),
                            _draft(fw, bytes_out, _read(world, fw, bytes_out, [3.0, 4.0], unit="B/s")))
    assert len(_charts(message)) == 2


def test_counterexample_in_of_one_object_and_out_of_another_are_not_one_pair(world):
    first, second = _firewall(world, "FgT1"), _firewall(world, "FgT2")
    data_in = _metric(world, "bits_data_in", "Data in")
    data_out = _metric(world, "bits_data_out", "Data out")
    message = world.compose(_draft(first, data_in, _read(world, first, data_in, [1.0, 2.0])),
                            _draft(second, data_out, _read(world, second, data_out, [3.0, 4.0])))
    assert len(_charts(message)) == 2


def test_counterexample_in_and_out_over_different_windows_are_not_one_pair(world):
    fw = _firewall(world)
    data_in = _metric(world, "bits_data_in", "Data in")
    data_out = _metric(world, "bits_data_out", "Data out")
    message = world.compose(_draft(fw, data_in, _read(world, fw, data_in, [1.0, 2.0])),
                            _draft(fw, data_out, _read(world, fw, data_out, [3.0, 4.0], period=LAST_WEEK)))
    assert len(_charts(message)) == 2


def test_counterexample_in_and_out_of_different_families_are_not_one_pair(world):
    fw = _firewall(world)
    data_in = _metric(world, "bits_data_in", "Data in")
    other_out = _metric(world, "bits_data_out", "Data out", family="count")
    message = world.compose(_draft(fw, data_in, _read(world, fw, data_in, [1.0, 2.0])),
                            _draft(fw, other_out, _read(world, fw, other_out, [3.0, 4.0])))
    assert len(_charts(message)) == 2


def test_a_second_read_of_one_side_is_not_drawn_into_the_pair(world):
    fw = _firewall(world)
    data_in = _metric(world, "bits_data_in", "Data in")
    data_out = _metric(world, "bits_data_out", "Data out")
    message = world.compose(_draft(fw, data_in, _read(world, fw, data_in, [1.0, 2.0])),
                            _draft(fw, data_out, _read(world, fw, data_out, [3.0, 4.0])),
                            _draft(fw, data_in, _read(world, fw, data_in, [5.0, 6.0])))
    charts = _charts(message)
    assert [len(chart["config"]["series"]) for chart in charts] == [2, 1]


def test_the_next_object_of_a_read_does_not_fall_into_a_pairs_chart(world):
    first, second = _firewall(world, "FgT1"), _firewall(world, "FgT2")
    data_in = _metric(world, "bits_data_in", "Data in")
    data_out = _metric(world, "bits_data_out", "Data out")
    read_in = _read(world, first, data_in, [1.0, 2.0])
    window = world.window(TODAY)
    both_out = world.result("read_series", {"series": [
        {"item_id": one.item_id, "object_ref": one.ref, "unit": "b/s",
         "points": [[window.to - FIVE_MINUTES_MS, value]]} for one, value in ((first, 3.0), (second, 4.0))]},
        shape="series", window=window, summary={"bucket_minutes": 5},
        subject=Subject(object_refs=[first.ref, second.ref], measure_refs=[data_out.ref]))
    message = world.compose(_draft(first, data_in, read_in), _draft(first, data_out, both_out),
                            _draft(second, data_out, both_out))
    charts = _charts(message)
    assert [[one["subject"]["ref"] for one in chart["config"]["series"]] for chart in charts] == \
        [[first.ref, first.ref], [second.ref]]


def test_the_side_of_a_key_is_read_from_its_last_side_word_in_any_spelling():
    from pyxbotagent.compose.pairs import key_side

    def pair(one: str, other: str) -> bool:
        first, second = key_side(one), key_side(other)
        return first is not None and second is not None and first[0] == second[0] and first[1] != second[1]

    assert pair("bits_data_in", "bits_data_out") and pair("NetworkIn", "NetworkOut")
    assert pair("read_latency", "write_latency") and pair("io_rd", "io_wr")
    assert pair("send_bytes", "received_bytes") and pair("rebuild_writes_in", "rebuild_writes_out")
    assert key_side("bits_data_in")[1] == 0 and key_side("bits_data_out")[1] == 1
    assert key_side("cpu_usage") is None and key_side(None) is None
    assert not pair("bits_data_in", "data_out") and not pair("read_latency", "write_iops")
    assert not pair("bits_data_in", "bits_data_in")
