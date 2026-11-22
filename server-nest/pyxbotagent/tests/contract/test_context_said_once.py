"""What one answer's sentences share - the window they were read over - is said once: the first sentence says it
whole, the later ones on the same window go without it. Every claim keeps its whole sentence."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose.sentences import window_bounds
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, Subject

FIVE_MINUTES_MS = 300_000
LAST_DAY = {"kind": "rolling", "rolling": "lastDay"}
LAST_WEEK = {"kind": "rolling", "rolling": "lastWeek"}


def _metric(world, key: str, label: str, *, family: str = "throughput", unit: str = "bits_per_second",
            shortcut: str = "b/s") -> MeasureRef:
    made = MeasureRef(ref=world.store.allocate_ref(world.ctx, "m"), measure_kind="metric",
                      grain=Grain(platform="fortigate", kind="device"), key=key, family=family, unit=unit,
                      shortcut=shortcut, label=label, source="ng-metadata",
                      origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    world.store.put_measure_ref(world.ctx, made)
    return made


def _read(world, obj, measure, values: list[float], period: dict[str, Any] = LAST_DAY, unit: str = "b/s"):
    window = world.window(period)
    points = [[window.to - (len(values) - index) * FIVE_MINUTES_MS, value] for index, value in enumerate(values)]
    return world.result("read_series", {"series": [{"item_id": obj.item_id, "object_ref": obj.ref, "unit": unit,
                                                    "points": points}]},
                        shape="series", window=window, summary={"bucket_minutes": 5},
                        subject=Subject(object_refs=[obj.ref], measure_refs=[measure.ref]))


def _draft(obj, measure, result, **row) -> dict[str, Any]:
    return {"kind": "value", "subject": {"object_refs": [obj.ref], "selection_ref": None},
            "result_refs": [result.ref], "measure_ref": measure.ref, "row": {"object_ref": obj.ref, **row}}


def _texts(message: dict[str, Any]) -> str:
    return "\n".join(block["config"]["markdown"] for block in message["blocks"] if block["type"] == "text")


def test_a_pair_and_one_more_series_of_one_object_say_their_window_once(world):
    fw = world.obj("FgT1", "fg-1", platform="fortigate", kind="device", class_="network")
    bits_in, bits_out = _metric(world, "bits_data_in", "Bits data in"), _metric(world, "bits_data_out", "Bits data out")
    packets = _metric(world, "unicast_pkts_in", "Unicast pkts in", family="packets", unit="packets_per_second",
                      shortcut="pkt/s")
    reads = [_read(world, fw, bits_in, [100.0, 300.0, 200.0]), _read(world, fw, bits_out, [40.0, 60.0, 50.0]),
             _read(world, fw, packets, [5.0, 7.0, 6.0], unit="pkt/s")]
    message = world.compose(*[_draft(fw, measure, read) for measure, read in zip((bits_in, bits_out, packets), reads)])
    window = message["claims"][0]["window"]
    said = _texts(message)
    phrase = f"in {window['label']} ({window_bounds(window)})"
    assert said.count(phrase) == 1 and said.count(window["label"]) == 1
    # the later sentences are the short form: the object and measure, never the window again
    assert "Bits data out of FgT1: average " in said and "Unicast pkts in of FgT1: average " in said
    # each claim keeps its whole sentence, and so does every block's plain text
    assert all(phrase in claim["text"] for claim in message["claims"])
    fallback = " ".join(block["fallback_text"] for block in message["blocks"] if block["type"] == "text")
    assert fallback.count(phrase) == 3


def test_a_card_after_a_chart_on_the_same_window_is_said_short_and_another_window_keeps_its_own(world):
    fw = world.obj("FgT1", "fg-1", platform="fortigate", kind="device", class_="network")
    bits_in = _metric(world, "bits_data_in", "Bits data in")
    packets = _metric(world, "unicast_pkts_in", "Unicast pkts in", family="packets", unit="packets_per_second",
                      shortcut="pkt/s")
    day, week = _read(world, fw, bits_in, [100.0, 300.0, 200.0]), _read(world, fw, packets, [5.0, 7.0, 6.0],
                                                                        LAST_WEEK, "pkt/s")
    message = world.compose(_draft(fw, bits_in, day), _draft(fw, packets, week))
    said = _texts(message)
    labels = [claim["window"]["label"] for claim in message["claims"]]
    assert labels[0] != labels[1]
    assert all(said.count(f"in {label} (") == 1 for label in labels)


def test_the_same_object_measured_again_on_one_window_by_a_value_card_is_said_without_the_window(world):
    fw = world.obj("FgT1", "fg-1", platform="fortigate", kind="device", class_="network")
    bits_in = _metric(world, "bits_data_in", "Bits data in")
    course = _read(world, fw, bits_in, [100.0, 300.0, 200.0])
    message = world.compose(_draft(fw, bits_in, course), _draft(fw, bits_in, course, pick="max"))
    assert all(claim["verification"]["passed"] for claim in message["claims"])
    window = message["claims"][0]["window"]
    assert _texts(message).count(window["label"]) == 1
