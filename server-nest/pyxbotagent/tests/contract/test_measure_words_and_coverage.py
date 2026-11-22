from __future__ import annotations

import json
from typing import Any

from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.parts import UNIT_ASSUMED, Coverage, CoveragePlatform, ItemsDropped
from pyxbotagent.core.refs import Freshness, MeasureOrigin, MeasureRef, Recipe, Result, Subject, pending_data


def _measure(world, key: str, *, unit: str | None, label: str = "Usage", precision: int | None = None,
             shortcut: str | None = None) -> MeasureRef:
    made = MeasureRef(ref=world.store.allocate_ref(world.ctx, "m"), measure_kind="metric",
                      grain=Grain(platform="vmware", kind="vm"), key=key, unit=unit, shortcut=shortcut, label=label,
                      precision=precision, source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    world.store.put_measure_ref(world.ctx, made)
    return made


def _value_of(world, measure: MeasureRef, *, complete: bool = True, coverage: Coverage | None = None,
              summary: dict[str, Any] | None = None) -> dict[str, Any]:
    app = world.obj("app01", "vm-1")
    rows = [{"item_id": app.item_id, "object_ref": app.ref, "name": "app01", "platform": "vmware", "kind": "vm",
             "value": 36.3636}]
    window = world.window()
    now = world.clock()
    result = Result(ref=world.store.allocate_ref(world.ctx, "r"), tool="read_metrics",
                    recipe=Recipe(tool="read_metrics", args={}, window=window),
                    subject=Subject(object_refs=[app.ref], measure_refs=[measure.ref]), shape="rows", row_count=1,
                    summary=dict(summary or {}), window=window, values_mode="avg", coverage=coverage,
                    complete=complete, freshness=Freshness(read_at=now), data=pending_data(now), created_at=now)
    kept = world.store.put_result(world.ctx, result, {"rows": rows})
    world.fresh.add(kept.ref)
    return world.compose({"kind": "value", "subject": {"object_refs": [app.ref], "selection_ref": None},
                          "result_refs": [kept.ref], "measure_ref": measure.ref, "row": {"object_ref": app.ref}})


def _badges(message: dict[str, Any]) -> list[str]:
    return [badge["text"] for block in message["blocks"] for badge in block["badges"]]


def test_a_measure_carries_ngs_precision_into_its_label(world):
    cpu = _measure(world, "cpu_usage_proc", unit="percent", precision=1)
    [block] = _value_of(world, cpu)["blocks"]
    assert block["config"]["measure"]["precision"] == 1 and block["config"]["measure"]["unit"] == "%"
    assert cpu.to_json()["precision"] == 1 and not schemas.errors(cpu.to_json(), "measure-ref")


def test_counterexample_a_measure_without_precision_carries_none_and_dumps_as_before(world):
    cpu = _measure(world, "cpu_usage_proc", unit="percent")
    [block] = _value_of(world, cpu)["blocks"]
    assert "precision" not in block["config"]["measure"]
    stored = cpu.to_json()
    assert "precision" not in stored and MeasureRef.model_validate(stored).precision is None
    assert not schemas.errors(stored, "measure-ref")


def test_a_question_between_measures_offers_the_units_a_person_reads(world):
    percent = _measure(world, "cpu_usage_percent", unit="percent", label="CPU usage")
    cores = _measure(world, "cpu_usage_cores", unit="cpu_core", label="CPU usage")
    bare = _measure(world, "cpu_ready", unit=None, label="CPU ready")
    message = world.compose({"kind": "question", "result_refs": [],
                             "question": {"text": "", "why": "missing_measure", "allow_free_text": False,
                                          "options": [{"value": percent.ref}, {"value": cores.ref},
                                                      {"value": bare.ref}]}})
    [block] = message["blocks"]
    labels = [option["label"] for option in block["config"]["options"]]
    assert labels[0].endswith("(%)") and labels[1].endswith("(CPU core)")
    assert "(" not in labels[2]
    assert not any(word in json.dumps(labels) for word in ("percent", "cpu_core"))


def test_what_a_read_left_out_is_said_once_in_ngs_names_and_why(world):
    cpu = _measure(world, "cpu_usage_proc", unit="percent")
    skipped = {"kind": "vm", "status": "skipped", "reason_code": "no_metric"}
    coverage = Coverage(platforms=[CoveragePlatform(platform="vmware", kind="vm", status="covered"),
                                   CoveragePlatform(platform="nutanix", reason="keys: cpu_x", **skipped),
                                   CoveragePlatform(platform="3par", reason="keys: cpu_y", **skipped)],
                        items_dropped=ItemsDropped(acl=2))
    badges = _badges(_value_of(world, cpu, complete=False, coverage=coverage))
    said = ("Objects on Nutanix and HPE 3PAR were not measured: they do not record this measure. 2 objects of the "
            "set are not visible to you and were left out.")
    assert badges.count(said) == 1
    assert not any("coverage says why" in one or "cpu_x" in one for one in badges)
    assert not any(one.startswith("the answer does not cover the whole set") for one in badges)


def test_a_reason_an_older_tool_did_not_give_as_a_code_is_not_guessed(world):
    cpu = _measure(world, "cpu_usage_proc", unit="percent")
    coverage = Coverage(platforms=[CoveragePlatform(platform="3par", kind="vm", status="skipped",
                                                    reason="this platform does not record the asked metric")])
    assert "Objects on HPE 3PAR were not measured." in _badges(_value_of(world, cpu, complete=False,
                                                                         coverage=coverage))


def test_counterexample_a_read_without_coverage_is_said_as_before(world):
    cpu = _measure(world, "cpu_usage_proc", unit="percent")
    assert "the answer does not cover the whole set" in _badges(_value_of(world, cpu, complete=False))
    assert _badges(_value_of(world, cpu)) == []


def test_a_unit_the_read_took_on_its_own_is_shown_as_assumed(world):
    cpu = _measure(world, "cpu_usage_proc", unit="percent")
    said = "CPU usage in % - XorMon also records it in CPU cores; ask for that unit by name"
    message = _value_of(world, cpu, summary={UNIT_ASSUMED: said})
    assert {"kind": "assumed", "text": said} in [badge for block in message["blocks"] for badge in block["badges"]]
