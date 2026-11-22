"""A message never shows a raw unit key ("percent") where NG prints a short form ("%")."""

from __future__ import annotations

from pathlib import Path
from typing import Any

import pytest

from pyxbotagent.core import schemas
from pyxbotagent.core.envelope import MeasureRefOut, RefsOut, ToolAnswer
from pyxbotagent.core.refs import Column, ObjectRef, Origin, Subject, SummaryMeasure
from pyxbotagent.core.units import NG_UNIT_KEYS, NG_UNIT_SHORTCUTS, printable_unit, unit_key_of

NEXTGEN = Path(__file__).resolve().parents[4]
NG_UNITS = NEXTGEN / "common" / "constants" / "subsystemMetricsResponse.constants.ts"


def _ng_object(text: str, head: str) -> dict[str, str]:
    # parses `export const NAME = { key: 'value' | [UNIT.key]: 'value' } as const;`
    start = text.index(head)
    body = text[text.index("{", start) + 1:text.index("} as const", start)]
    out = {}
    for line in body.splitlines():
        line = line.strip().rstrip(",")
        if not line or ":" not in line:
            continue
        name, _, value = line.partition(":")
        name, value = name.strip(), value.strip()
        if name.startswith("[UNIT.") and name.endswith("]"):
            name = name[len("[UNIT."):-1]
        out[name] = value.strip("'\"")
    return out


@pytest.mark.skipif(not NG_UNITS.exists(), reason="NG's source is not beside this service")
def test_the_table_is_ngs_own():
    text = NG_UNITS.read_text(encoding="utf-8")
    keys = _ng_object(text, "export const UNIT =")
    shortcuts = _ng_object(text, "export const SHORTCUT =")
    # SHORTCUT is keyed by UNIT's names; NG's empty unit counts as no unit
    by_key = {keys[name]: short for name, short in shortcuts.items() if keys[name]}
    assert set(NG_UNIT_KEYS) == {key for key in keys.values() if key}
    assert dict(NG_UNIT_SHORTCUTS) == by_key


def test_a_key_is_printed_as_ngs_short_form_and_printed_text_passes():
    assert printable_unit("percent") == "%" and printable_unit("bytes_per_second") == "B/s"
    assert printable_unit("percent", shortcut="%") == "%"
    # a caller's own short form wins over the table
    assert printable_unit("cpu", shortcut="vCPU") == "vCPU"
    assert printable_unit("quantity") is None and printable_unit(None) is None and printable_unit(" ") is None
    # a unit that is already printed text passes through unchanged
    assert printable_unit("GiB") == "GiB" and printable_unit("%") == "%"
    assert unit_key_of("percent") == "percent" and unit_key_of("GiB") is None and unit_key_of("%") is None
    # no short form for this key: printed as NG wrote it, nothing made up
    assert printable_unit("gibibytes") == "gibibytes"


def test_a_measure_ref_out_carries_the_unit_a_person_reads_beside_the_key(world):
    measure = world.metric("mem_used", label="Memory used", unit="bytes", shortcut="B")
    out = MeasureRefOut.of(measure)
    assert (out.unit, out.unit_shortcut) == ("bytes", "B")
    # no short form given: falls back to NG's for the key
    plain = MeasureRefOut(ref=measure.ref, label="Memory used", unit="bytes", key="mem_used", measure_kind="metric")
    assert plain.unit_shortcut == "B"
    answer = ToolAnswer(tool="capabilities", refs_out=RefsOut(measure_refs=[out, plain]))
    assert not schemas.errors(answer.to_json(), "tool-envelope#/$defs/ToolAnswer")
    summary = SummaryMeasure(ref=measure.ref, label="Memory used", unit="bytes")
    assert summary.unit_shortcut == "B"


def test_the_offer_of_measures_takes_the_short_form_and_still_takes_an_offer_without_it():
    offer_ref = "tools#/$defs/tools/properties/capabilities/properties/output_extras"
    grain = {"platform": "vmware", "kind": "vm"}
    with_short = {"measures": [{"ref": "m_1", "label": "Usage", "unit": "percent", "unit_shortcut": "%",
                                "measure_kind": "metric", "family": None}], "grain": grain}
    without = {"measures": [{"ref": "m_1", "label": "Usage", "unit": "percent", "measure_kind": "metric",
                             "family": None}], "grain": grain}
    assert not schemas.errors(with_short, offer_ref)
    assert not schemas.errors(without, offer_ref)


def _units_in(message: dict[str, Any]) -> list[str]:
    found: list[str] = []

    def walk(node: Any) -> None:
        if isinstance(node, dict):
            if isinstance(node.get("unit"), str):
                found.append(node["unit"])
            for key, value in node.items():
                if key != "claims":
                    walk(value)
        elif isinstance(node, list):
            for value in node:
                walk(value)

    walk(message["blocks"])
    return found


def test_no_message_shows_a_unit_key_where_ng_prints_a_short_form(world, kit):
    # keys come from the metrics fixture, not hardcoded here
    keys = {one["unit"] for one in kit.METRICS if one["shortcut"] and one["shortcut"] != one["unit"]}
    assert keys
    window = world.window()
    app, other = world.obj("app01", "vm-1"), world.obj("app02", "vm-2")
    drafts = []
    for definition in kit.METRICS:
        measure = world.metric(definition["metric"], label=definition["label"], unit=definition["unit"],
                               shortcut=definition["shortcut"])
        rows = [{"item_id": one.item_id, "object_ref": one.ref, "name": one.name, "platform": "vmware",
                 "kind": "vm", "value": value} for one, value in ((app, 3.0), (other, 7.0))]
        read = world.result("read_metrics", {"rows": rows}, window=window, values_mode="avg", rows=2,
                            columns=[Column(key="name", label="Object", kind="text"),
                                     Column(key="value", label=definition["label"], unit=definition["unit"],
                                            kind="number")],
                            args={"ordering": {"direction": "desc", "limit": 2}},
                            subject=Subject(object_refs=[app.ref, other.ref], measure_refs=[measure.ref]))
        drafts += [{"kind": "value", "subject": {"object_refs": [app.ref], "selection_ref": None},
                    "result_refs": [read.ref], "measure_ref": measure.ref, "row": {"object_ref": app.ref}},
                   {"kind": "comparison", "subject": {"object_refs": [app.ref, other.ref], "selection_ref": None},
                    "result_refs": [read.ref], "measure_ref": measure.ref, "row": {"object_ref": app.ref},
                    "row_b": {"object_ref": other.ref}},
                   {"kind": "ranking", "subject": {"object_refs": [], "selection_ref": None},
                    "result_refs": [read.ref]}]
    message = world.compose(*drafts)
    assert all(claim["verification"]["passed"] for claim in message["claims"]), message["claims"]
    shown = _units_in(message)
    assert shown and not set(shown) & keys, set(shown) & keys
    assert {"%", "B", "W"} <= set(shown)
    # no sentence spells out a key as a word (e.g. "25 percent")
    words = {word.strip(".,;:()") for claim in message["claims"] for word in claim["text"].split()}
    assert not words & keys, words & keys


def test_a_value_ng_scaled_keeps_its_printed_unit_and_no_key_of_another_unit(world):
    # row is in GiB even though the measure's own key is bytes
    measure = world.metric("mem_used", label="Memory used", unit="bytes", shortcut="B")
    app = world.obj("app01", "vm-1")
    window = world.window()
    read = world.result("read_metrics", {"rows": [{"item_id": app.item_id, "object_ref": app.ref, "name": "app01",
                                                   "platform": "vmware", "kind": "vm", "value": 16.0,
                                                   "unit": "GiB"}]},
                        window=window, values_mode="avg", rows=1,
                        subject=Subject(object_refs=[app.ref], measure_refs=[measure.ref]))
    message = world.compose({"kind": "value", "subject": {"object_refs": [app.ref], "selection_ref": None},
                             "result_refs": [read.ref], "measure_ref": measure.ref, "row": {"object_ref": app.ref}})
    config = message["blocks"][0]["config"]
    assert config["value"]["unit"] == "GiB" and config["measure"]["unit"] == "GiB"
    assert config["measure"]["unit_key"] is None and config["measure"]["key"] == "mem_used"
    assert message["claims"][0]["text"].endswith(": average 16 GiB.")


def test_an_object_summary_carries_labels_and_its_page_and_the_older_spelling_still_fills_them(world):
    obj = ObjectRef(ref="o_9", item_id="vm-9", class_="virtualization", platform="vmware", kind="vm", name="app09",
                    verified_by="search", verified_at=1, status="determined", candidates_found=1,
                    origin=Origin(turn_seq=1, how="named"), kind_label="VM")
    summary = obj.summary(platform_label="VMware", ui_path="/virtualization/vmware/vm?item_id=vm-9",
                          measures=[SummaryMeasure(ref="m_1", label="Usage", unit="percent")])
    dumped = summary.to_json()
    assert (dumped["platform_label"], dumped["kind_label"]) == ("VMware", "VM")
    assert dumped["measures"][0]["unit_shortcut"] == "%"
    assert not schemas.errors(dumped, "object-ref#/$defs/ObjectRefSummary")
    older = obj.summary(platform_name="VMware").to_json()
    assert older["platform_label"] == "VMware" and "platform_name" not in older and older["ui_path"] is None
