"""A FortiGate keeps its data traffic twice, in bits and in bytes per second. When an answer holds both units of one
object's traffic for one window and NG marks the bits metric as the family's usual one, only the bits cards (both
sides, in and out) are shown, with one note that bytes exist too. A default the answer assumed (no period named) is
said once for the whole answer, not on every card."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose.display import grains_in, names_from
from pyxbotagent.core.model import Grain
from pyxbotagent.core.period import window_of
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, Subject
from pyxbotagent.core.turnlog import rules_fired

LATEST = {"kind": "latest"}
NO_PERIOD = "no period was read from the question, so the newest sample was read"
BYTES_TOO = "Also available in bytes per second."
FIVE_MINUTES_MS = 300_000
#: NG's metric rows of fortigate/device: key, unit, family (the usual marks are added per test).
DEVICE = [("bits_data_in", "bits_per_second", "throughput"), ("bits_data_out", "bits_per_second", "throughput"),
          ("data_in", "bytes_per_second", "throughput"), ("data_out", "bytes_per_second", "throughput"),
          ("packets_in", "packets_per_second", "throughput"), ("cpu_usage", "percent", "cpu_utilization")]
SHORT = {"bits_per_second": "b/s", "bytes_per_second": "B/s", "packets_per_second": "packets/s", "percent": "%"}
LABELS = {"bits_data_in": "Bits data in", "bits_data_out": "Bits data out", "data_in": "Data in",
          "data_out": "Data out", "packets_in": "Packets in", "cpu_usage": "CPU usage"}


class _Metadata:
    """NG's definitions as the metadata cache holds them, with the usual metric of each family marked or not. An NG
    that says the kind's usual measure apart (`grain`) marks the family's with family_default; an older one marked
    both with grain_default."""

    def __init__(self, usual: tuple[str, ...], grain: tuple[str, ...] | None = None) -> None:
        self.usual = usual
        self.grain = grain

    def classes(self) -> list[dict[str, Any]]:
        return [{"class": "network", "label": "Network"}]

    def platforms(self) -> list[dict[str, Any]]:
        return [{"hw_type": "fortigate", "label": "FortiGate", "class": "network"}]

    def kind_label(self, platform: str, kind: str) -> str | None:
        return "Device"

    def metrics(self, platform: str, kind: str) -> list[dict[str, Any]]:
        if self.grain is None:
            return [{"metric": key, "label": LABELS[key], "unit": unit, "shortcut": SHORT[unit], "family": family,
                     "grain_default": key in self.usual} for key, unit, family in DEVICE]
        return [{"metric": key, "label": LABELS[key], "unit": unit, "shortcut": SHORT[unit], "family": family,
                 "grain_default": key in self.grain, "family_default": key in self.usual}
                for key, unit, family in DEVICE]


def _names(world, usual: tuple[str, ...] = ("bits_data_in", "cpu_usage"), grain: tuple[str, ...] | None = None):
    return names_from(_Metadata(usual, grain), grains_in(world.store, world.ctx),
                      measures=world.store.list_measure_refs(world.ctx))


def _metric(world, key: str) -> MeasureRef:
    unit, family = next((unit, family) for one, unit, family in DEVICE if one == key)
    made = MeasureRef(ref=world.store.allocate_ref(world.ctx, "m"), measure_kind="metric",
                      grain=Grain(platform="fortigate", kind="device"), key=key, family=family, unit=unit,
                      shortcut=SHORT[unit], label=LABELS[key], source="ng-metadata",
                      origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    world.store.put_measure_ref(world.ctx, made)
    return made


def _firewall(world):
    return world.obj("FgT1", "fg-1", platform="fortigate", kind="device", class_="network")


def _latest(world, fw, measure, value: float):
    """One newest-sample read of one measure, for a question that named no period."""
    window = window_of(LATEST, timezone=world.ctx.timezone, now_ms=world.clock(), note=NO_PERIOD)
    row = {"item_id": fw.item_id, "object_ref": fw.ref, "name": fw.name, "platform": "fortigate", "kind": "device",
           "value": value, "unit": SHORT[measure.unit]}
    return world.result("read_metrics", {"rows": [row]}, window=window, values_mode="last", rows=1,
                        subject=Subject(object_refs=[fw.ref], measure_refs=[measure.ref]))


def _series(world, fw, measure, values: list[float]):
    window = window_of({"kind": "rolling", "rolling": "lastHour"}, timezone=world.ctx.timezone, now_ms=world.clock())
    points = [[window.to - (len(values) - index) * FIVE_MINUTES_MS, value] for index, value in enumerate(values)]
    return world.result("read_series", {"series": [{"item_id": fw.item_id, "object_ref": fw.ref,
                                                    "unit": SHORT[measure.unit], "points": points}]},
                        shape="series", window=window, summary={"bucket_minutes": 5},
                        subject=Subject(object_refs=[fw.ref], measure_refs=[measure.ref]))


def _draft(obj, measure, result) -> dict[str, Any]:
    return {"kind": "value", "subject": {"object_refs": [obj.ref], "selection_ref": None},
            "result_refs": [result.ref], "measure_ref": measure.ref, "row": {"object_ref": obj.ref}}


def _reads(world, fw, keys: tuple[str, ...], read=None) -> tuple[list[dict[str, Any]], dict[str, MeasureRef]]:
    measures = {key: _metric(world, key) for key in keys}
    drafts = []
    for number, key in enumerate(keys):
        result = read(world, fw, measures[key]) if read else _latest(world, fw, measures[key], float(number))
        drafts.append(_draft(fw, measures[key], result))
    return drafts, measures


def _notes(message: dict[str, Any], kind: str) -> list[str]:
    return [badge["text"] for block in message["blocks"] for badge in block["badges"] if badge["kind"] == kind]


def _keys_shown(message: dict[str, Any], measures: dict[str, MeasureRef]) -> list[str]:
    by_ref = {one.ref: key for key, one in measures.items()}
    return [by_ref[claim["measure_ref"]] for claim in message["claims"]]


def test_fgt1_traffic_in_bits_and_bytes_shows_the_bits_cards_and_one_note(world):
    fw = _firewall(world)
    drafts, measures = _reads(world, fw, ("bits_data_in", "bits_data_out", "data_in", "data_out"))
    message = world.compose(*drafts, names=_names(world))
    assert _keys_shown(message, measures) == ["bits_data_in", "bits_data_out"]
    assert [block["type"] for block in message["blocks"]] == ["value", "value"]
    assert all(block["config"]["measure"]["unit_key"] == "bits_per_second" for block in message["blocks"])
    assert _notes(message, "note").count(BYTES_TOO) == 1 and BYTES_TOO in message["blocks"][0]["badges"][-1]["text"]
    assert rules_fired(message["claims"]) == ["R-ONE-UNIT"]


def test_fgt1_traffic_charts_become_one_chart_in_bits_with_the_note(world):
    fw = _firewall(world)
    drafts, measures = _reads(world, fw, ("data_in", "bits_data_in", "data_out", "bits_data_out"),
                              read=lambda world, fw, measure: _series(world, fw, measure, [1.0, 2.0, 3.0]))
    message = world.compose(*drafts, names=_names(world))
    charts = [block for block in message["blocks"] if block["type"] == "timeseries"]
    assert len(charts) == 1
    assert [one["measure"]["ref"] for one in charts[0]["config"]["series"]] == \
        [measures["bits_data_in"].ref, measures["bits_data_out"].ref]
    assert _notes(message, "note").count(BYTES_TOO) == 1


def test_the_usual_unit_is_the_familys_even_where_it_is_not_the_kinds_usual_measure(world):
    fw = _firewall(world)
    drafts, measures = _reads(world, fw, ("bits_data_in", "bits_data_out", "data_in", "data_out"))
    message = world.compose(*drafts, names=_names(world, grain=("cpu_usage",)))
    assert _keys_shown(message, measures) == ["bits_data_in", "bits_data_out"]
    assert _notes(message, "note").count(BYTES_TOO) == 1


def test_counterexample_a_family_without_its_own_usual_metric_keeps_both_units(world):
    fw = _firewall(world)
    drafts, measures = _reads(world, fw, ("bits_data_in", "bits_data_out", "data_in", "data_out"))
    message = world.compose(*drafts, names=_names(world, usual=("cpu_usage",), grain=("cpu_usage",)))
    assert _keys_shown(message, measures) == ["bits_data_in", "bits_data_out", "data_in", "data_out"]
    assert rules_fired(message["claims"]) == []


def test_counterexample_without_a_usual_mark_nothing_is_left_out(world):
    fw = _firewall(world)
    drafts, measures = _reads(world, fw, ("bits_data_in", "bits_data_out", "data_in", "data_out"))
    message = world.compose(*drafts, names=_names(world, usual=()))
    assert _keys_shown(message, measures) == ["bits_data_in", "bits_data_out", "data_in", "data_out"]
    assert BYTES_TOO not in _notes(message, "note") and rules_fired(message["claims"]) == []


def test_counterexample_other_families_and_other_quantities_stay(world):
    fw = _firewall(world)
    drafts, measures = _reads(world, fw, ("cpu_usage", "bits_data_in", "data_in", "packets_in"))
    message = world.compose(*drafts, names=_names(world))
    assert _keys_shown(message, measures) == ["cpu_usage", "bits_data_in", "packets_in"]
    assert _notes(message, "note").count(BYTES_TOO) == 1


def test_counterexample_a_side_the_usual_unit_does_not_show_stays(world):
    fw = _firewall(world)
    drafts, measures = _reads(world, fw, ("bits_data_in", "data_out"))
    message = world.compose(*drafts, names=_names(world))
    assert _keys_shown(message, measures) == ["bits_data_in", "data_out"]
    assert BYTES_TOO not in _notes(message, "note")


def test_the_no_period_note_and_its_mark_are_said_once_for_the_whole_answer(world):
    fw = _firewall(world)
    drafts, measures = _reads(world, fw, ("bits_data_in", "bits_data_out", "cpu_usage"))
    message = world.compose(*drafts, names=_names(world))
    assert len(message["blocks"]) == 3
    assert _notes(message, "assumed") == [NO_PERIOD]
    assert [block["badges"][0]["text"] if block["badges"] else None for block in message["blocks"]][0] == NO_PERIOD
    assert [block["config"]["window"]["assumed"] for block in message["blocks"]] == [True, False, False]
    # the claims keep what was assumed for each of them
    assert all(claim["window"]["note"] == NO_PERIOD for claim in message["claims"])


def test_different_assumptions_are_each_said_once(world):
    fw = _firewall(world)
    cpu, data_in = _metric(world, "cpu_usage"), _metric(world, "bits_data_in")
    today = window_of({"kind": "calendar", "calendar": "today"}, timezone=world.ctx.timezone, now_ms=world.clock(),
                      note="no period was read from the question, so today so far was used")
    row = {"item_id": fw.item_id, "object_ref": fw.ref, "name": fw.name, "platform": "fortigate", "kind": "device",
           "value": 5.0, "unit": "%"}
    averaged = world.result("read_metrics", {"rows": [row]}, window=today, values_mode="avg", rows=1,
                            subject=Subject(object_refs=[fw.ref], measure_refs=[cpu.ref]))
    message = world.compose(_draft(fw, cpu, averaged), _draft(fw, data_in, _latest(world, fw, data_in, 1.0)),
                            _draft(fw, cpu, _latest(world, fw, cpu, 2.0)), names=_names(world))
    assert sorted(_notes(message, "assumed")) == sorted([NO_PERIOD, "no period was read from the question, so today so far "
                                                                    "was used"])
    assert [block["config"]["window"]["assumed"] for block in message["blocks"]] == [True, True, False]
