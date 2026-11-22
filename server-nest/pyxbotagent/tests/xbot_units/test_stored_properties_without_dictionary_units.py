"""An absent dictionary leaves numeric property units unknown, including arbitrary keys."""
from __future__ import annotations

import pytest
from pyxbotagent.tools.measure import property_definitions_path
from pyxbotagent.testing.shown import shown

NOTICE = "unit not supplied by XorMon"


def _read(bench, fake_ng, cell, *, defined=False, selection=False):
    bench.architecture()
    obj = bench.obj("controller-blue", "node-blue", platform="proxmox", kind="node")
    fake_ng.add("GET", property_definitions_path("proxmox", "node"),
                response=[{"property_name": "counter_value", "label": "Recorded value"}] if defined else [])
    fake_ng.add("GET", "architecture/class/virtualization/hw_type/proxmox/subsystem/node/properties",
                params={"typed": "true"}, response=[])
    fake_ng.add("GET", "architecture/class/virtualization/hw_type/proxmox/subsystem/node/metrics", response=[])
    fake_ng.add("GET", "global_status", params={"item_id": obj.item_id}, response=[])
    subject = ({"selection_ref": bench.selection([obj]).ref} if selection else {"object_ref": obj.ref})
    body = {"uuids": [obj.item_id], "typed": True}
    if defined:
        body["properties"] = ["counter_value"]
    fake_ng.add("POST", "exporter/configuration", body=body, response=[{
        "item_id": obj.item_id, "label": obj.name, "hw_type": "proxmox", "subsystem": "node",
        "configuration": {"counter_value": cell}}])
    answer = bench.run("read_properties", {"subject": subject}, sentence="Show the recorded value")
    message = bench.compose({"kind": "property", "result_refs": [answer.refs_out.result_ref],
                             "property": "counter_value"})
    return answer, message, bench.store.read_result_data(bench.ctx, answer.refs_out.result_ref)


@pytest.mark.parametrize("value,raw,kind", [(90061, "90061", "number"), (0, "0", "number"),
                                            (8192, "8192", None)])
@pytest.mark.parametrize("selection", [False, True])
def test_unit_unknown_is_visible_in_tool_and_composed_property_without_changing_value(
        bench, fake_ng, value, raw, kind, selection):
    cell = {"value": value, "raw": raw, "unit": None, "type": kind, "label": "Recorded value"}
    answer, message, data = _read(bench, fake_ng, cell, selection=selection)
    stored = data["rows"][0]["properties"]["counter_value"]
    assert stored["value"] == value and stored["raw"] == raw and stored["unit"] is None
    assert NOTICE in answer.rows[0]["properties"]["counter_value"]
    assert shown(NOTICE) in message['claims'][0]['text']
    assert any((shown(NOTICE) in block['fallback_text'] for block in message['blocks']))
    assert raw in message["claims"][0]["text"]
    assert message["claims"][0]["unit"] is None


@pytest.mark.parametrize("cell,defined", [
    ({"value": 90061, "raw": "90061", "unit": "seconds", "type": "number", "label": "Recorded value"}, False),
    ({"value": "0012345", "raw": "0012345", "unit": None, "type": "string", "label": "Serial"}, False),
    ({"value": "0012345", "raw": "0012345", "unit": None, "type": None, "label": "Record"}, False),
    ({"value": True, "raw": "true", "unit": None, "type": "boolean", "label": "Enabled"}, False),
    ({"value": None, "raw": None, "unit": None, "type": "number", "label": "Recorded value"}, False),
    ({"value": 1790236800, "raw": "1790236800", "unit": "timestamp", "type": "timestamp", "label": "Since"}, False),
    ({"value": 32, "raw": "32", "unit": None, "type": "number", "label": "Core count"}, True),
])
def test_declared_units_records_flags_null_times_and_defined_dimensionless_numbers_are_kept(
        bench, fake_ng, cell, defined):
    answer, message, data = _read(bench, fake_ng, cell, defined=defined)
    stored = data["rows"][0]["properties"]["counter_value"]
    assert not stored.get("unit_unknown")
    assert NOTICE not in str(answer.to_json())
    assert NOTICE not in str(message)
    assert stored["value"] == cell["value"] and stored["unit"] == cell["unit"]
    if cell["unit"] == "seconds":
        assert message["claims"][0]["unit"] == "seconds"
