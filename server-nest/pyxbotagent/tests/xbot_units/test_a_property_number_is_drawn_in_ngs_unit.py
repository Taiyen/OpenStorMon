"""A property XorMon gives a unit is a number column in it; one XorMon gives no unit is said as stored."""

from __future__ import annotations

from typing import Any

from pyxbotagent.tools.measure import property_definitions_path

from .conftest import cells, column

CONFIGURATION = "exporter/configuration"
TIB, GIB = 1024 ** 4, 1024 ** 3


def _typed(raw: str | None, label: str, unit: str | None = None, display: tuple[float, str] | None = None
           ) -> dict[str, Any]:
    """A value as XorMon's typed configuration door sends it; the unit is null where XorMon's dictionary names none."""
    cell: dict[str, Any] = {"raw": raw, "value": None if raw is None else float(raw) if "." in raw else int(raw),
                            "unit": unit, "type": "number", "label": label}
    if display is not None:
        cell["display"] = {"value": display[0], "unit": display[1]}
    return cell


def _row(obj, configuration: dict[str, Any]) -> dict[str, Any]:
    return {"item_id": obj.item_id, "label": obj.name, "hw_type": obj.platform, "subsystem": obj.kind, "parent": None,
            "configuration": configuration}


def _storage(bench):
    return [bench.obj("SIM - 3par", "3par-1", platform="3par", kind="device"),
            bench.obj("NIMBLE-AF40-PROD01", "nimble-1", platform="nimble", kind="device"),
            bench.obj("SIM - datadomain", "dd-1", platform="datadomain", kind="device"),
            bench.obj("esx-prod-01", "3par-host-1", platform="3par", kind="device"),
            bench.obj("SIM - 3par empty", "3par-2", platform="3par", kind="device")]


#: Each kind's dictionary as NG has it: Nimble's names no capacity at all.
DEFINITIONS = {
    ("3par", "device"): [("model", "Model"), ("serial", "Serial"), ("capacity_total", "Total capacity"),
                         ("capacity_used", "Used capacity")],
    ("nimble", "device"): [("model", "Model"), ("serial", "Serial"), ("array_name", "Array name")],
    ("datadomain", "device"): [("model", "Model"), ("serial", "Serial"), ("capacity_total", "Total capacity"),
                               ("capacity_used", "Used capacity")]}


def _read(bench, fake_ng, objects, properties: list[str], answered: list[dict[str, Any]], sentence: str):
    for (platform, kind), rows in DEFINITIONS.items():
        fake_ng.add("GET", property_definitions_path(platform, kind),
                    response=[{"property_name": key, "label": label} for key, label in rows])
    selection = bench.selection(objects)
    fake_ng.add("POST", CONFIGURATION, body={"uuids": [one.item_id for one in objects], "typed": True,
                                             "properties": properties}, response=answered)
    return bench.run("read_properties", {"subject": {"selection_ref": selection.ref}, "properties": properties},
                     sentence=sentence)


def test_total_capacity_of_storage_devices_is_a_column_of_bytes_and_nimbles_bare_number_is_said_as_stored(
        bench, fake_ng):
    bench.architecture()
    three_par, nimble, datadomain, host, empty = _storage(bench)
    answered = [
        _row(three_par, {"capacity_total": _typed(str(24 * TIB), "Total capacity", "bytes", (24, "TiB"))}),
        _row(nimble, {"capacity_total": _typed("55440020000000", "capacity_total")}),
        _row(datadomain, {"capacity_total": _typed(str(416 * GIB), "Total capacity", "bytes", (416, "GiB"))}),
        _row(host, {}),
        _row(empty, {"capacity_total": _typed("0", "Total capacity", "bytes", (0, "TiB"))})]
    answer = _read(bench, fake_ng, [three_par, nimble, datadomain, host, empty], ["capacity_total"], answered,
                   "Give me a list of all storage devices with capacity.")
    message = bench.compose({"kind": "property", "result_refs": [answer.refs_out.result_ref],
                             "property": "capacity_total"})

    [table] = [one for one in message["blocks"] if one["type"] == "table"]
    held = column(table, "properties.capacity_total")
    assert (held["kind"], held["unit"], held["unit_key"]) == ("number", "B", "bytes")
    # zero stays zero and a value NG did not return stays empty
    assert cells(table, "properties.capacity_total") == [24 * TIB, "55440020000000", 416 * GIB, None, 0]
    notes = [one["text"] for one in table["badges"] if one["kind"] == "note"]
    assert [one for one in notes if one.startswith("XorMon gives no unit for Total capacity on HPE Nimble Device")]
    said = message["claims"][0]["text"]
    assert "SIM - 3par 24 TiB" in said and "SIM - datadomain 416 GiB" in said
    assert "NIMBLE-AF40-PROD01 55440020000000 (no unit in XorMon)" in said


def test_a_property_of_bytes_ng_does_not_print_is_stepped_in_the_sentence_and_drawn_in_bytes(bench, fake_ng):
    bench.architecture()
    three_par, _nimble, datadomain, _host, _empty = _storage(bench)
    answered = [_row(three_par, {"capacity_used": _typed(str(3 * TIB // 2), "Used capacity", "bytes")}),
                _row(datadomain, {"capacity_used": _typed(str(288 * GIB), "Used capacity", "bytes")})]
    answer = _read(bench, fake_ng, [three_par, datadomain], ["capacity_used"], answered, "How much capacity is used?")
    message = bench.compose({"kind": "property", "result_refs": [answer.refs_out.result_ref],
                             "property": "capacity_used"})

    [table] = [one for one in message["blocks"] if one["type"] == "table"]
    assert column(table, "properties.capacity_used")["unit_key"] == "bytes"
    assert cells(table, "properties.capacity_used") == [3 * TIB // 2, 288 * GIB]
    said = message["claims"][0]["text"]
    assert "SIM - 3par 1.5 TiB" in said and "SIM - datadomain 288 GiB" in said
    assert not [one for one in table["badges"] if one["text"].startswith("XorMon gives no unit")]


def test_counterexample_a_number_ng_gives_no_unit_for_anywhere_stays_text_as_stored_with_no_note(bench, fake_ng):
    bench.architecture()
    three_par, nimble, *_rest = _storage(bench)
    answered = [_row(three_par, {"serial": _typed("1234567", "Serial")}),
                _row(nimble, {"serial": _typed("4611686027683621632", "Serial")})]
    answer = _read(bench, fake_ng, [three_par, nimble], ["serial"], answered, "What are the serial numbers?")
    message = bench.compose({"kind": "property", "result_refs": [answer.refs_out.result_ref], "property": "serial"})

    [table] = [one for one in message["blocks"] if one["type"] == "table"]
    held = column(table, "properties.serial")
    assert (held["kind"], held["unit"], held["unit_key"]) == ("text", None, None)
    assert cells(table, "properties.serial") == ["1234567", "4611686027683621632"]
    assert not [one for one in table["badges"] if one["text"].startswith("XorMon gives no unit")]


def test_counterexample_a_property_ng_gives_in_two_units_stays_text_each_cell_in_its_own(bench, fake_ng):
    bench.architecture()
    three_par, _nimble, datadomain, *_rest = _storage(bench)
    answered = [_row(three_par, {"capacity_used": _typed(str(2 * TIB), "Used capacity", "bytes", (2, "TiB"))}),
                _row(datadomain, {"capacity_used": _typed("61.4", "Used capacity", "percent")})]
    answer = _read(bench, fake_ng, [three_par, datadomain], ["capacity_used"], answered, "How much capacity is used?")
    message = bench.compose({"kind": "property", "result_refs": [answer.refs_out.result_ref],
                             "property": "capacity_used"})

    [table] = [one for one in message["blocks"] if one["type"] == "table"]
    held = column(table, "properties.capacity_used")
    assert (held["kind"], held["unit_key"]) == ("text", None)
    assert cells(table, "properties.capacity_used") == ["2 TiB", "61.4 %"]


def test_counterexample_a_time_ng_keeps_as_a_number_stays_a_moment_never_a_number_column(bench, fake_ng):
    bench.architecture()
    three_par, _nimble, datadomain, *_rest = _storage(bench)
    answered = [_row(three_par, {"capacity_used": _typed("1790236800", "Used capacity", "timestamp")}),
                _row(datadomain, {"capacity_used": _typed("1790150400", "Used capacity", "timestamp")})]
    answer = _read(bench, fake_ng, [three_par, datadomain], ["capacity_used"], answered, "When was it checked?")
    message = bench.compose({"kind": "property", "result_refs": [answer.refs_out.result_ref],
                             "property": "capacity_used"})

    [table] = [one for one in message["blocks"] if one["type"] == "table"]
    assert column(table, "properties.capacity_used")["kind"] == "text"
    assert all(isinstance(one, str) and ":" in one for one in cells(table, "properties.capacity_used"))


def test_capacity_columns_nimble_keeps_bare_share_one_no_unit_note_naming_them_all(bench, fake_ng):
    bench.architecture()
    three_par, nimble, datadomain, _host, _empty = _storage(bench)
    names = ["capacity_total", "capacity_used"]
    answered = [
        _row(three_par, {"capacity_total": _typed(str(24 * TIB), "Total capacity", "bytes", (24, "TiB")),
                         "capacity_used": _typed(str(2 * TIB), "Used capacity", "bytes", (2, "TiB"))}),
        _row(nimble, {"capacity_total": _typed("55440020000000", "capacity_total"),
                      "capacity_used": _typed("9580000000000", "capacity_used")}),
        _row(datadomain, {"capacity_total": _typed(str(416 * GIB), "Total capacity", "bytes", (416, "GiB")),
                          "capacity_used": _typed(str(288 * GIB), "Used capacity", "bytes", (288, "GiB"))})]
    answer = _read(bench, fake_ng, [three_par, nimble, datadomain], names, answered,
                   "Give me a list of all storage devices with capacity (total, used).")
    message = bench.compose({"kind": "property", "result_refs": [answer.refs_out.result_ref],
                             "property": "capacity_total"})

    [table] = [one for one in message["blocks"] if one["type"] == "table"]
    assert [column(table, f"properties.{name}")["unit_key"] for name in names] == ["bytes", "bytes"]
    notes = [one["text"] for one in table["badges"] if one["text"].startswith("XorMon gives no unit")]
    assert notes == ["XorMon gives no unit for Total capacity, Used capacity on HPE Nimble Device: the numbers there are "
                     "shown as XorMon stores them, without a unit."]
