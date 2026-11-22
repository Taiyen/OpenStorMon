"""A property number is drawn raw only where the chat window steps it the way its words do; else NG's print stays."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose.tables import cell_of
from pyxbotagent.tools.measure import property_definitions_path

from .conftest import cells, column

CONFIGURATION = "exporter/configuration"
GHZ, TIB = 1000 ** 3, 1024 ** 4


def _typed(value: int | float, label: str, unit: str | None, display: tuple[float, str] | None = None
           ) -> dict[str, Any]:
    """A value as NG's typed configuration door sends it, the number in the base unit."""
    cell: dict[str, Any] = {"raw": str(value), "value": value, "unit": unit, "type": "number", "label": label}
    if display is not None:
        cell["display"] = {"value": display[0], "unit": display[1]}
    return cell


def _row(obj, configuration: dict[str, Any], parent: str) -> dict[str, Any]:
    return {"item_id": obj.item_id, "label": obj.name, "hw_type": obj.platform, "subsystem": obj.kind,
            "parent": parent, "configuration": configuration}


def _esxis(bench):
    return [bench.obj("esxi-01.production.lab.local", "vmware_8d67b8ff_esxi_host-1", platform="vmware", kind="esxi"),
            bench.obj("esxi-02.production.lab.local", "vmware_8d67b8ff_esxi_host-2", platform="vmware", kind="esxi")]


def _scope_read(bench, fake_ng, platform: str, kind: str, definitions: list[tuple[str, str]], name: str,
                answered: list[dict[str, Any]], sentence: str):
    fake_ng.add("GET", property_definitions_path(platform, kind),
                response=[{"property_name": key, "label": label} for key, label in definitions])
    fake_ng.add("POST", CONFIGURATION, body={"subject": {"subsystem": kind, "hw_type": platform}, "typed": True,
                                             "properties": [name]}, response=answered)
    answer = bench.run("read_properties", {"subject": {"scope": {"platform": platform, "kind": kind}},
                                           "properties": [name]}, sentence=sentence)
    return bench.compose({"kind": "property", "result_refs": [answer.refs_out.result_ref], "property": name})


ESXI_DEFINITIONS = [("host_ghz", "CPU total"), ("host_memorySize_gb", "Memory total"), ("hw_numCpuCores", "Cores")]


def test_counterexample_the_cpu_total_of_esxi_hosts_ng_prints_in_ghz_stays_in_ghz_in_the_table(bench, fake_ng):
    bench.architecture()
    first, second = _esxis(bench)
    answered = [_row(one, {"host_ghz": _typed(96 * GHZ, "CPU total", "hertz", (96, "GHz"))}, "SIM - vmware")
                for one in (first, second)]
    message = _scope_read(bench, fake_ng, "vmware", "esxi", ESXI_DEFINITIONS, "host_ghz", answered,
                          "How many CPU cores are in VMware ESXi servers?")

    [table] = [one for one in message["blocks"] if one["type"] == "table"]
    held = column(table, "properties.host_ghz")
    # the window has no ladder for hertz, so a raw 96000000000 would read as 96,000,000,000 Hz
    assert (held["kind"], held["unit"], held["unit_key"]) == ("text", None, None)
    assert cells(table, "properties.host_ghz") == ["96 GHz", "96 GHz"]
    said = message["claims"][0]["text"]
    assert "esxi-01.production.lab.local 96 GHz" in said and "(no unit in NG)" not in said


def test_counterexample_a_frequency_ng_does_not_print_but_the_sentence_steps_stays_in_the_words_unit(bench, fake_ng):
    bench.architecture()
    first, second = _esxis(bench)
    answered = [_row(first, {"host_ghz": _typed(96 * GHZ, "CPU total", "hertz")}, "SIM - vmware"),
                _row(second, {"host_ghz": _typed(48 * GHZ, "CPU total", "hertz")}, "SIM - vmware")]
    message = _scope_read(bench, fake_ng, "vmware", "esxi", ESXI_DEFINITIONS, "host_ghz", answered,
                          "What is the CPU total of the ESXi hosts?")

    [table] = [one for one in message["blocks"] if one["type"] == "table"]
    assert column(table, "properties.host_ghz")["kind"] == "text"
    assert cells(table, "properties.host_ghz") == ["96 GHz", "48 GHz"]


def test_bytes_ng_prints_in_tib_are_a_column_of_bytes_the_window_steps(bench, fake_ng):
    bench.architecture()
    devices = [bench.obj("SIM - 3par", "3par-1", platform="3par", kind="device"),
               bench.obj("SIM - 3par 2", "3par-2", platform="3par", kind="device")]
    answered = [_row(one, {"capacity_total": _typed(size * TIB, "Total capacity", "bytes", (size, "TiB"))}, one.name)
                for one, size in zip(devices, (24, 18))]
    message = _scope_read(bench, fake_ng, "3par", "device", [("capacity_total", "Total capacity")], "capacity_total",
                          answered, "Give me a list of all storage devices with capacity.")

    [table] = [one for one in message["blocks"] if one["type"] == "table"]
    held = column(table, "properties.capacity_total")
    assert (held["kind"], held["unit"], held["unit_key"]) == ("number", "B", "bytes")
    assert cells(table, "properties.capacity_total") == [24 * TIB, 18 * TIB]
    assert "SIM - 3par 24 TiB" in message["claims"][0]["text"]


def test_a_frequency_small_enough_to_be_said_in_hz_is_a_number_column_in_hertz(bench, fake_ng):
    bench.architecture()
    first, second = _esxis(bench)
    answered = [_row(first, {"host_ghz": _typed(400, "CPU total", "hertz", (400, "Hz"))}, "SIM - vmware"),
                _row(second, {"host_ghz": _typed(0, "CPU total", "hertz")}, "SIM - vmware")]
    message = _scope_read(bench, fake_ng, "vmware", "esxi", ESXI_DEFINITIONS, "host_ghz", answered,
                          "What is the CPU total of the ESXi hosts?")

    [table] = [one for one in message["blocks"] if one["type"] == "table"]
    held = column(table, "properties.host_ghz")
    assert (held["kind"], held["unit"], held["unit_key"]) == ("number", "Hz", "hertz")
    assert cells(table, "properties.host_ghz") == [400, 0]


def test_a_percent_ng_prints_rounded_is_a_number_column_in_percent(bench, fake_ng):
    bench.architecture()
    first, second = _esxis(bench)
    answered = [_row(first, {"cpu_used": _typed(99.7, "CPU used", "percent", (100, "%"))}, "SIM - vmware"),
                _row(second, {"cpu_used": _typed(12.25, "CPU used", "percent", (12, "%"))}, "SIM - vmware")]
    message = _scope_read(bench, fake_ng, "vmware", "esxi", [("cpu_used", "CPU used")], "cpu_used", answered,
                          "How much CPU do the ESXi hosts use?")

    [table] = [one for one in message["blocks"] if one["type"] == "table"]
    held = column(table, "properties.cpu_used")
    assert (held["kind"], held["unit"], held["unit_key"]) == ("number", "%", "percent")
    assert cells(table, "properties.cpu_used") == [99.7, 12.25]


def _stored(value: int, unit: str, text: str) -> dict[str, Any]:
    """A property cell as the chat stores it, with words that step the number into another unit."""
    return {"properties": {"size": {"value": value, "unit": unit, "raw": str(value), "type": "number",
                                    "label": "Size", "text": text, "stepped": True}}}


def test_counterexample_a_cell_said_stepped_where_the_window_cannot_step_stays_in_words():
    hertz = {"key": "properties.size", "kind": "number", "unit": "Hz", "unit_key": "hertz"}
    assert cell_of(_stored(96 * GHZ, "hertz", "96 GHz"), hertz) == "96 GHz"


def test_a_stepped_cell_of_bytes_is_drawn_raw_for_the_window_to_step():
    held = {"key": "properties.size", "kind": "number", "unit": "B", "unit_key": "bytes"}
    assert cell_of(_stored(24 * TIB, "bytes", "24 TiB"), held) == 24 * TIB
