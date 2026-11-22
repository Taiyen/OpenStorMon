"""A unit the sentence asks for ("convert to MHz", "in PB") is shown in it: tables, every page and sentences convert
NG's stored numbers with the one unit table at display time; NG is never asked for another unit."""

from __future__ import annotations

import json
import re
from types import SimpleNamespace
from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.sentences import UnitAsked, say_in_unit, spoken
from pyxbotagent.compose.tables import page_of
from pyxbotagent.core.asked_unit import (GRAPH_KEPT, NOT_CONFIRMED, TurnUnit, asked_unit, converted_note, kept_notes,
                                         standing_unit)
from pyxbotagent.core.errors import Refusal
from pyxbotagent.core.refs import Recipe
from pyxbotagent.core.units import UNIT_PREFIXES, conversion_for, convert, output_unit_of, unit_refusal
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools.companions import TIE_LOOK
from pyxbotagent.tools.measure import AGGREGATE_PATH
from pyxbotagent.tools.registry import call_tool
from pyxbotagent.tools.sets import _in_metric_unit

from tests.mcp.conftest import mcp, mcp_store  # noqa: F401 - the MCP service fixture
from tests.xbot_v6_allgrains.conftest import lab  # noqa: F401 - nodes of two platforms

from .conftest import cells, column
from .test_a_measured_number_is_drawn_in_ngs_unit import HOSTS, HOUR_MS, LAST_HOUR, _answer, _item

HZ = [2_400_000_000, 1_150_000_000, 650_000_000]
MIB = 1024 ** 2


def _ranking(bench, fake_ng, unit: str | None, sentence: str, *, key: str = "cpu_usage", ng_unit: str = "hertz",
             shortcut: str = "Hz", values: list[float] = HZ, label: str = "Usage", extra: dict | None = None):
    measure = bench.metric("vmware", "esxi", key, label, ng_unit)
    start = SAMPLE_NOW_MS - HOUR_MS
    items = [_item(index, f"esxi-{index}", "SIM - vmware", value, key=key, unit=ng_unit, shortcut=shortcut)
             for index, value in enumerate(values)]
    # the body NG is asked with holds no output_unit: a body with one would not be answered
    fake_ng.add("POST", AGGREGATE_PATH, body={"values": "avg", "metric": [key], "scope": {"kind": "esxi"},
                                              "start": start, "end": SAMPLE_NOW_MS,
                                              "ordering": {"direction": "desc", "limit": len(values) + TIE_LOOK},
                                              **(extra or {})},
                response=_answer(items, start, SAMPLE_NOW_MS, key=key, count=len(values)))
    args = {"subject": {"scope": {"kind": "esxi"}}, "measure_ref": measure, "period": LAST_HOUR,
            "ordering": {"direction": "desc", "limit": len(values)}, **({"output_unit": unit} if unit else {})}
    answer = bench.run("read_metrics", args, sentence=sentence)
    message = bench.compose({"kind": "ranking", "result_refs": [answer.refs_out.result_ref], "top_n": len(values)})
    [table] = [one for one in message["blocks"] if one["type"] == "table"]
    return answer, message, table


def _page(bench, ref: str) -> dict[str, Any]:
    result = bench.store.get_result(bench.ctx, ref)
    return page_of(result, bench.store.read_result_data(bench.ctx, ref), access_checked_at=SAMPLE_NOW_MS)


def _page_cells(page: dict[str, Any], key: str) -> tuple[dict[str, Any], list[Any]]:
    at = [one["key"] for one in page["columns"]].index(key)
    return page["columns"][at], [row[at] for row in page["rows"]]


def test_hertz_asked_in_mhz_is_drawn_in_it_on_every_page_and_said_once_as_converted(bench, fake_ng):
    answer, message, table = _ranking(bench, fake_ng, "MHz", "top 3 esxi hosts by cpu hz, convert to MHz")

    value = column(table, "value")
    assert (value["unit"], value["unit_key"]) == ("MHz", None) and cells(table, "value") == [2400, 1150, 650]
    page_column, page_cells = _page_cells(_page(bench, answer.refs_out.result_ref), "value")
    assert page_column["unit"] == "MHz" and page_cells == [2400, 1150, 650]
    said = message["claims"][0]["text"]
    assert "2400 MHz (converted to MHz as asked; XorMon records it in Hz)" in said
    assert said.count("converted to") == 1 and "GHz" not in said and " NG" not in said
    rows = bench.store.read_result_data(bench.ctx, answer.refs_out.result_ref)["rows"]
    assert [row["value"] for row in rows] == HZ  # stored as NG gave it


@pytest.mark.parametrize("unit", ["MB", "MiB"])
def test_bytes_in_mb_and_in_mib_are_one_number_written_as_the_sentence_wrote_it(bench, fake_ng, unit):
    values = [value for _name, _parent, value in HOSTS[:3]]
    _answer_, message, table = _ranking(bench, fake_ng, unit, f"top 3 esxi hosts by active memory in {unit}",
                                        key="memory_active", ng_unit="bytes", shortcut="B", values=values,
                                        label="Active")

    value = column(table, "value")
    # no key of bytes is left: the chat window would step the converted numbers again
    assert (value["unit"], value["unit_key"]) == (unit, None)
    assert cells(table, "value") == [one / MIB for one in values]
    assert f"{round(values[0] / MIB)} {unit} (converted to {unit} as asked; XorMon records it in bytes)" \
        in message["claims"][0]["text"]


def test_a_unit_never_asked_keeps_ngs_own_unit_and_key(bench, fake_ng):
    _answer_, message, table = _ranking(bench, fake_ng, None, "top 3 esxi hosts by cpu hz")

    assert column(table, "value")["unit"] == "GHz" and "converted" not in message["claims"][0]["text"]


def test_a_threshold_in_tb_is_counted_in_1024_and_the_sizes_are_shown_in_gb(bench, fake_ng):
    assert _in_metric_unit(2, "TB", "bytes") == _in_metric_unit(2, "TiB", "bytes") == 2 * 1024 ** 4
    sizes = [3 * 1024 ** 4, int(2.5 * 1024 ** 4)]
    _answer_, _message, table = _ranking(bench, fake_ng, "GB", "volumes larger than 2 TB, show sizes in GB",
                                         key="size", ng_unit="bytes", shortcut="B", values=sizes, label="Size")

    assert column(table, "value")["unit"] == "GB" and cells(table, "value") == [3072, 2560]


def _call(bench, name: str, args: dict[str, Any], sentence: str):
    return call_tool(name, tool_ctx(call=bench.ctx, sentence=sentence, catalog=StaticCatalog(), clock=bench.clock),
                     bench.store, bench.ng, args)


def test_a_unit_of_another_family_is_refused_in_xormons_words_and_no_number_is_given(bench, fake_ng):
    measure = bench.metric("vmware", "esxi", "cpu_percent", "CPU", "percent")
    start = SAMPLE_NOW_MS - HOUR_MS
    items = [_item(0, "esxi-0", "SIM - vmware", 41.5, key="cpu_percent", unit="percent", shortcut="%")]
    fake_ng.add("POST", AGGREGATE_PATH, body={"values": "avg", "metric": ["cpu_percent"], "scope": {"kind": "esxi"},
                                              "start": start, "end": SAMPLE_NOW_MS,
                                              "ordering": {"direction": "desc", "limit": 1 + TIE_LOOK}},
                response=_answer(items, start, SAMPLE_NOW_MS, key="cpu_percent", count=1))

    outcome = _call(bench, "read_metrics", {"subject": {"scope": {"kind": "esxi"}}, "measure_ref": measure,
                                            "period": LAST_HOUR, "ordering": {"direction": "desc", "limit": 1},
                                            "output_unit": "MB"}, "top esxi host by CPU % in MB")

    assert not outcome.ok and outcome.refusal.code == "unsupported"
    assert outcome.refusal.message == "XorMon records CPU in % (percent); MB is data."


def test_a_unit_xormon_has_not_confirmed_is_not_converted_and_the_answer_says_so(bench, fake_ng, monkeypatch):
    from pyxbotagent.tools import measure

    monkeypatch.setattr(measure, "unit_not_confirmed", lambda _meta, _measure: "XorMon has not confirmed the unit.")
    monkeypatch.setattr(measure, "unit_evidence", lambda _meta, _measure: "collector code unread")
    _answer_, message, table = _ranking(bench, fake_ng, "MHz", "top 3 esxi hosts by cpu hz in MHz")

    assert column(table, "value")["unit"] == "GHz" and "converted to" not in message["claims"][0]["text"]
    notes = [badge["text"] for block in message["blocks"] for badge in block.get("badges") or []]
    assert notes.count(NOT_CONFIRMED.format(unit="MHz")) == 1


@pytest.mark.parametrize("tool", ["read_series", "distribution"])
def test_a_graph_or_a_distribution_keeps_xormons_scale_and_says_so_without_a_unit(bench, tool):
    result = bench.result(tool, {"rows": []}, shape="series" if tool == "read_series" else "distribution")
    held = result.model_copy(update={"recipe": Recipe(tool=tool, args={"output_unit": "Mb/s"})})

    assert asked_unit(held) is None and kept_notes(held) == [GRAPH_KEPT]
    assert "Mb/s" not in GRAPH_KEPT and "XorMon" in GRAPH_KEPT


@pytest.mark.parametrize("sentence, sent, said", [
    ("total capacity of all pools in petabytes", "PB", "PB"),
    ("total capacity of all pools in PB", "PB", "PB"),
    ("memory in MB", "MiB", "MB"),
    ("memory in mb", "mb", "mb"),
    ("LAN traffic in Mbps", "Mb/s", "Mbps"),
    ("cpu in gigahertz", "GHz", "GHz"),
    ("power in kilowatts", "kW", "kW"),
    ("latency in µs", "µs", "µs"),
    ("uptime in minutes", "min", "min"),
    ("traffic in kilobits", "kb", "kb"),
])
def test_the_unit_is_written_as_the_sentence_names_it(sentence, sent, said):
    assert TurnUnit(sentence).check(sent) == said


@pytest.mark.parametrize("sentence, sent, why", [
    ("memory of esxi-01", "MB", "unit_not_said"),
    ("traffic of port 1 in Mb", "MB", "unit_mismatch"),
    ("memory of esxi-01 in GB", "MB", "unit_mismatch"),
    ("memory of esxi-01", "parsecs", "unit_unknown"),
])
def test_a_unit_the_sentence_does_not_name_is_refused(sentence, sent, why):
    with pytest.raises(Refusal) as refused:
        TurnUnit(sentence).check(sent)
    assert refused.value.code == "malformed_request" and refused.value.detail["why"] == why


def test_a_follow_up_keeps_the_unit_the_conversation_reads_and_a_named_one_wins(bench):
    first = bench.result("read_capacity_table", {"rows": []})
    second = bench.result("read_capacity_table", {"rows": []})
    third = bench.result("read_metrics", {"rows": []})
    in_tb = first.model_copy(update={"recipe": Recipe(tool="read_capacity_table", args={"output_unit": "TB"})})
    refused = third.model_copy(update={"recipe": Recipe(tool="read_metrics", args={"output_unit": "MB"}),
                                       "summary": {"unit_refused": "XorMon records CPU in % (percent); MB is data."}})
    assert standing_unit([in_tb]) == "TB" and standing_unit([in_tb, refused]) == "TB"
    # the newest read is the one a follow-up builds on: a read without a unit clears it
    assert standing_unit([in_tb, second]) is None
    assert TurnUnit("and pool B?", standing="TB").check("TB") == "TB"
    with pytest.raises(Refusal):
        TurnUnit("and pool B in GB?", standing="TB").check("TB")
    with pytest.raises(Refusal):
        TurnUnit("and pool B?", standing="TB").check("GB")


def test_a_set_total_asked_in_pb_is_counted_in_1024_in_the_sentence(bench, fake_ng):
    measure = bench.metric("vmware", "esxi", "capacity", "Capacity", "bytes")
    start = SAMPLE_NOW_MS - HOUR_MS
    sizes = [2 * 1024 ** 5, 1024 ** 5]
    items = [_item(index, f"pool-{index}", "SIM - vmware", value, key="capacity") for index, value in enumerate(sizes)]
    total = {"label": "esxi", "value": float(sum(sizes)), "unit": "bytes", "unit_shortcut": "B", "items_count": 2,
             "items_dropped": {"acl": 0, "no_data": 0}}
    fake_ng.add("POST", AGGREGATE_PATH, body={"values": "avg", "metric": ["capacity"], "scope": {"kind": "esxi"},
                                              "start": start, "end": SAMPLE_NOW_MS, "set_aggregate": "sum"},
                response={**_answer(items, start, SAMPLE_NOW_MS, key="capacity", count=2), "set": total})
    answer = bench.run("read_metrics", {"subject": {"scope": {"kind": "esxi"}}, "measure_ref": measure,
                                        "period": LAST_HOUR, "set_aggregate": "sum", "output_unit": "PB"},
                       sentence="total capacity of all pools in PB")

    message = bench.compose({"kind": "value", "result_refs": [answer.refs_out.result_ref], "measure_ref": measure})

    said = message["claims"][0]["text"]
    assert "total 3 PB (converted to PB as asked; XorMon records it in bytes)" in said, said


def test_named_objects_and_a_scope_give_the_same_converted_numbers_and_xormon_never_gets_the_unit(bench, fake_ng):
    measure = bench.metric("vmware", "esxi", "memory_active", "Active", "bytes")
    start = SAMPLE_NOW_MS - HOUR_MS
    values = [value for _name, _parent, value in HOSTS[:2]]
    items = [_item(index, f"esxi-{index}", "SIM - vmware", value) for index, value in enumerate(values)]
    held = [bench.obj(f"esxi-{index}", f"esxi-{index}", platform="vmware", kind="esxi") for index in range(2)]
    fake_ng.add("POST", AGGREGATE_PATH, body={"values": "avg", "metric": ["memory_active"],
                                              "scope": {"kind": "esxi", "platforms": ["vmware"],
                                                        "item_ids": [one.item_id for one in held]},
                                              "start": start, "end": SAMPLE_NOW_MS},
                response=_answer(items, start, SAMPLE_NOW_MS, count=2))
    fake_ng.add("POST", AGGREGATE_PATH, body={"values": "avg", "metric": ["memory_active"], "scope": {"kind": "esxi"},
                                              "start": start, "end": SAMPLE_NOW_MS},
                response=_answer(items, start, SAMPLE_NOW_MS, count=2))
    by_ids = bench.run("read_metrics", {"subject": {"object_refs": [one.ref for one in held]}, "measure_ref": measure,
                                        "period": LAST_HOUR, "values": "avg", "output_unit": "MiB"},
                       sentence="active memory of esxi-0 and esxi-1 in MiB")
    by_scope = bench.run("read_metrics", {"subject": {"scope": {"kind": "esxi"}}, "measure_ref": measure,
                                          "period": LAST_HOUR, "output_unit": "MiB"},
                         sentence="active memory of esxi hosts in MiB")

    pages = [_page_cells(_page(bench, one.refs_out.result_ref), "value") for one in (by_ids, by_scope)]
    assert [cells_ for _column, cells_ in pages] == [[one / MIB for one in values]] * 2
    assert all(column_["unit"] == "MiB" and column_["unit_key"] is None for column_, _cells in pages)
    assert all("output_unit" not in json.dumps(body, default=str) for _method, _path, body in fake_ng.requests)


def test_mb_in_lowercase_is_read_as_megabytes_and_the_answer_says_it_once(bench, fake_ng):
    values = [value for _name, _parent, value in HOSTS[:2]]
    _answer_, message, table = _ranking(bench, fake_ng, "mb", "top 2 esxi hosts by active memory in mb",
                                        key="memory_active", ng_unit="bytes", shortcut="B", values=values,
                                        label="Active")

    assert column(table, "value")["unit"] == "mb" and cells(table, "value") == [one / MIB for one in values]
    said = message["claims"][0]["text"]
    assert "(mb taken as megabytes; converted to mb as asked; XorMon records it in bytes)" in said
    assert said.count("taken as") == 1


@pytest.mark.parametrize("prefix, power", [(prefix, at // 2 + 1) for at, prefix in enumerate(UNIT_PREFIXES.values())])
@pytest.mark.parametrize("base, key, step", [("B", "bytes", 1024), ("b", "bit", 1000),
                                             ("B/s", "bytes_per_second", 1000), ("b/s", "bits_per_second", 1000),
                                             ("Hz", "hertz", 1000), ("W", "watt", 1000)])
def test_every_prefix_of_every_family_converts_as_ng_counts(prefix, power, base, key, step):
    spelling = prefix + base
    assert TurnUnit(f"show it in {spelling}").check(spelling) == spelling
    magnitude = (1024 if prefix.endswith("i") else step) ** power
    assert convert(3 * magnitude, conversion_for(key, output_unit_of(spelling))) == 3


@pytest.mark.parametrize("spelling, key, value, said", [
    ("kW", "watt", 1500, 1.5), ("ms", "second", 2, 2000), ("µs", "millisecond", 1.5, 1500),
    ("min", "second", 150, 2.5), ("h", "days", 1, 24), ("Gbps", "bits_per_second", 3e9, 3),
    ("kB/s", "bytes_per_second", 2000, 2), ("EB", "bytes", 1024 ** 6, 1), ("kb", "bytes", 1000, 8),
    ("GHz", "hertz", 2.4e9, 2.4), ("%", "percent", 41.5, 41.5), ("d", "days", 2, 2),
])
def test_each_family_converts_by_the_one_table(spelling, key, value, said):
    assert convert(value, conversion_for(key, output_unit_of(spelling))) == pytest.approx(said)


def test_every_new_text_says_xormon_and_never_ng():
    texts = [GRAPH_KEPT, NOT_CONFIRMED, converted_note("MB", output_unit_of("mb"), ["bytes"]),
             unit_refusal("CPU", "percent", output_unit_of("MB")), unit_refusal("Jobs", None, output_unit_of("MB"))]
    for refused in ("memory", "memory in Mb"):
        with pytest.raises(Refusal) as caught:
            TurnUnit(refused).check("MB")
        texts.append(caught.value.message)
    assert all("XorMon" in one for one in texts[:5])
    assert not any(re.search(r"\bNG\b", one) for one in texts)


def _value_read(measure: str, query: str = "app01", obj: str = "o_1", **extra: Any) -> list:
    return [tool_calls(("search_objects", {"query": query})),
            tool_calls(("read_metrics", {"subject": {"object_ref": obj}, "measure_ref": measure,
                                         "period": {"kind": "latest"}, "values": "last", **extra}))]


def _value_compose(measure: str, result: str = "r_1", obj: str = "o_1"):
    return tool_calls(("compose_answer", {"language": "en", "claims": [
        {"kind": "value", "subject": {"object_refs": [obj], "selection_ref": None}, "result_refs": [result],
         "measure_ref": measure, "row": {"object_ref": obj}}]}))


def _tool_said(model) -> str:
    return " ".join(str(one.get("content")) for one in model.requests[-1]["messages"] if one.get("role") == "tool")


def test_a_unit_the_sentence_never_names_is_refused_before_anything_is_read(turn, store, ctx, kit, world):
    measure = kit.seed_cpu(store, ctx)
    _message, model = turn("What is the CPU usage of app01 right now?",
                           [*_value_read(measure, output_unit="MHz"), _value_read(measure)[1],
                            _value_compose(measure)])

    asked = model.requests[2]["messages"]
    assert '"unit_not_said"' in str(asked[-1].get("content"))
    assert [name for name, _sentence in world.sentences].count("read_metrics") == 1


def test_a_unit_of_another_family_said_in_the_sentence_is_refused_by_the_read(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn("What is the CPU usage of app01 right now in MB?",
                          [*_value_read(measure, output_unit="MB"), _value_read(measure)[1],
                           _value_compose(measure, "r_1")])

    refused = "XorMon records CPU in % (percent); MB is data."
    assert refused in str(model.requests[2]["messages"][-1].get("content"))
    # the read again without the unit says why the answer is not in MB
    assert refused in [badge["text"] for block in message["blocks"] for badge in block.get("badges") or []]


def test_a_follow_up_reads_in_the_unit_the_conversation_asked_for(turn, store, ctx, kit, world):
    measure = kit.seed_cpu(store, ctx)
    turn("What is the CPU usage of app01 right now in %?",
         [*_value_read(measure, output_unit="%"), _value_compose(measure)])
    message, model = turn("and app02?", [*_value_read(measure, "app02", "o_2", output_unit="%"),
                                         _value_compose(measure, "r_2", "o_2")])

    assert '"unit_' not in _tool_said(model)
    assert [name for name, _sentence in world.sentences].count("read_metrics") == 2
    assert store.get_result(ctx, "r_2").recipe.args["output_unit"] == "%"


def test_a_graph_asked_in_a_unit_is_drawn_as_xormon_draws_it_and_says_so_once(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, _model = turn("Show CPU of app01 over the last 24 hours as a graph in %", [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("read_series", {"subject": {"object_ref": "o_1"}, "measure_ref": measure,
                                    "period": {"kind": "rolling", "rolling": "lastDay"}, "output_unit": "%"})),
        _value_compose(measure)])

    [chart] = [one for one in message["blocks"] if one["type"] == "timeseries"]
    notes = [badge["text"] for block in message["blocks"] for badge in block.get("badges") or []]
    assert notes.count(GRAPH_KEPT) == 1
    points = [point[1] for series in chart["config"]["series"] for point in series.get("points_inline") or []]
    assert points == kit.SAMPLES["vm-app01"]


@pytest.mark.parametrize("unit, in_bytes", [("TB", 2 * 1024 ** 4), ("TiB", 2 * 1024 ** 4), ("tib", 2 * 1024 ** 4),
                                            ("tb", None), ("GHz", None)])
def test_a_threshold_is_put_into_the_metrics_unit_by_the_one_table(unit, in_bytes):
    # "2 tb" leaves the reading open, so it is put right as before; no sentence would say what it was taken as
    assert _in_metric_unit(2, unit, "bytes") == in_bytes


def test_a_figure_computed_over_related_objects_is_said_in_the_asked_unit():
    from pyxbotagent.compose.measures import _value_text
    from pyxbotagent.compose.sentences import UnitAsked, say_in_unit

    cell = {"value": 2 * 1024 ** 3, "unit": "B", "text": "2 GiB"}
    say_in_unit(UnitAsked(output_unit_of("GB"), "GB"))
    try:
        assert _value_text(cell)["text"] == "2 GB"
    finally:
        say_in_unit(None)
    assert _value_text(cell)["text"] == "2 GiB"


# review fix cycle: each reviewer input is a test below

def _mixed_read(bench, fake_ng, units: list[tuple[float, str, str | None]], unit: str):
    measure = bench.metric("vmware", "esxi", "memory_active", "Active", "bytes")
    start = SAMPLE_NOW_MS - HOUR_MS
    items = [_item(index, f"esxi-{index}", "SIM - vmware", value, unit=key, shortcut=short)
             for index, (value, key, short) in enumerate(units)]
    fake_ng.add("POST", AGGREGATE_PATH, body={"values": "avg", "metric": ["memory_active"], "scope": {"kind": "esxi"},
                                              "start": start, "end": SAMPLE_NOW_MS},
                response=_answer(items, start, SAMPLE_NOW_MS, count=len(units)))
    outcome = _call(bench, "read_metrics", {"subject": {"scope": {"kind": "esxi"}}, "measure_ref": measure,
                                            "period": LAST_HOUR, "output_unit": unit},
                    f"active memory of esxi hosts in {unit}")
    if outcome.ok:
        bench.fresh.add(outcome.answer.refs_out.result_ref)
    return measure, outcome


def test_numbers_in_several_units_are_converted_row_by_row_and_not_refused(bench, fake_ng):
    _measure, outcome = _mixed_read(bench, fake_ng, [(3 * 1024 ** 3, "bytes", "B"), (2.0, "gibibytes", None)], "GB")

    assert outcome.ok, outcome.to_json()
    page_column, values = _page_cells(_page(bench, outcome.answer.refs_out.result_ref), "value")
    _unit_column, units = _page_cells(_page(bench, outcome.answer.refs_out.result_ref), "unit")
    assert values == [3, 2] and units == ["GB", "GB"] and page_column["unit_key"] is None


def test_rows_in_a_unit_the_asked_one_does_not_convert_are_said_kept(bench, fake_ng):
    measure, outcome = _mixed_read(bench, fake_ng, [(3 * 1024 ** 3, "bytes", "B"), (40.0, "percent", "%")], "GB")
    message = bench.compose({"kind": "count", "result_refs": [outcome.answer.refs_out.result_ref]})

    _page_column, values = _page_cells(_page(bench, outcome.answer.refs_out.result_ref), "value")
    assert values == [3, 40.0]
    notes = [badge["text"] for block in message["blocks"] for badge in block.get("badges") or []]
    assert any(note.startswith("XorMon gives ") and "the values in % are not converted to GB" in note
               for note in notes), notes


def test_a_unit_no_row_converts_is_refused(bench, fake_ng):
    _measure, outcome = _mixed_read(bench, fake_ng, [(40.0, "percent", "%"), (12.0, "io_per_second", "IOPS")], "GB")

    assert not outcome.ok and outcome.refusal.detail["why"] == "unit_family"


@pytest.mark.parametrize("unit, note", [
    ("kib", "kib taken as kibibytes; converted to kib as asked; XorMon records it in bytes."),
    ("mb", "mb taken as megabytes; converted to mb as asked; XorMon records it in bytes."),
    ("kB", "Converted to kB as asked; XorMon records it in bytes."),
])
def test_a_table_in_the_asked_unit_says_it_was_converted_when_the_sentence_says_no_number(fake_ng, ctx, store,
                                                                                          clock, unit, note):
    from tests.xbot_capacity.test_capacity_table import world as capacity_world

    args = capacity_world(fake_ng)
    outcome = call_tool("read_capacity_table", tool_ctx(call=ctx, sentence=f"pools with their capacity in {unit}",
                                                        catalog=StaticCatalog(), clock=clock),
                        store, fake_ng, {**args, "output_unit": unit})
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={outcome.answer.refs_out.result_ref})
    message = build_message(compose_answer([{"kind": "count", "result_refs": [outcome.answer.refs_out.result_ref]}],
                                           env), thread_id=ctx.thread_id, turn_seq=1, created_at=clock(), trace=[],
                            usage=None, turn_ms=0)

    assert [badge["text"] for block in message["blocks"] for badge in block.get("badges") or []].count(note) == 1


@pytest.mark.parametrize("unit, by, said, note", [
    ("gb", "change", "+5.2 gb (gb taken as gigabytes; converted to gb as asked; XorMon records it in bytes)", None),
    ("GB", "change_percent", "+162 %", "Converted to GB as asked; XorMon records it in bytes."),
    ("gb", "change_percent", "+162 %", "gb taken as gigabytes; converted to gb as asked; XorMon records it in bytes."),
])
def test_a_change_ranking_says_its_changes_and_its_table_in_the_asked_unit(store, ctx, clock, fake_ng, unit, by,
                                                                            said, note):
    from tests.xbot_v3_change import test_ranking_by_change as change

    used = change._used(store, ctx, "unity", family=None)
    pools = [change._pool("a", "unity", 15.3 * change.GIB, 10.1 * change.GIB),
             change._pool("b", "unity", 8.4 * change.GIB, 3.2 * change.GIB)]
    fake_ng.add("POST", change.AGGREGATE, body=change.UNITY_BODY,
                response=change._answer(pools, metric=["capacity_used"]))
    outcome = change._read(store, ctx, clock, fake_ng, {
        "subject": {"scope": {"kind": "pool", "platform": "unity"}}, "measure_ref": used, "period": change.LAST_WEEK,
        "compare_period": {"kind": "previous"}, "ordering": {"by": by, "direction": "desc", "limit": 2},
        "output_unit": unit}, f"top 2 pools by growth over the last week, sizes in {unit}")
    message = change._ranking(store, ctx, clock, outcome.answer, used)

    text = message["claims"][0]["text"]
    notes = [badge["text"] for block in message["blocks"] for badge in block.get("badges") or []]
    assert said in text and "GiB" not in text
    assert (notes.count(note) == 1) if note else not any("converted to" in one for one in notes)
    assert not any(one.startswith("XorMon gives ") for one in notes)


@pytest.mark.parametrize("sentence, sent", [
    ("What was the average latency of disk X over the last 24 hours?", "h"),
    ("uptime of host A for the last 7 days", "d"), ("show us the latency of volume 3", "µs"),
    ("show us the latency of volume 3", "us"), ("what is the min CPU of esxi-01", "min"),
    ("max and min latency over the last 30 minutes", "min"), ("capacity of pool B", "B"),
    ("power of rack W", "W"), ("host's latency", "s"), ("what's the size of vol-2TB", "TB"),
    ("the 10Gb ports by throughput", "Gb"), ("the 10Gb ports by throughput", "Gb/s"), ("CPU of host d01", "d"),
])
def test_period_phrases_names_and_plain_words_ask_for_no_unit(sentence, sent):
    with pytest.raises(Refusal) as refused:
        TurnUnit(sentence).check(sent)
    assert refused.value.detail["why"] == "unit_not_said"


@pytest.mark.parametrize("sentence, sent, said", [
    ("uptime in hours", "h", "h"), ("latency, convert to us", "µs", "us"), ("capacity as B", "B", "B"),
    ("latency in units of min", "min", "min"), ("throughput in GB per second", "GB/s", "GB/s"),
    ("throughput in GBps", "GB/s", "GBps"), ("cpu in ghz", "GHz", "ghz"), ("power in kw", "kW", "kw"),
])
def test_a_plain_word_asks_for_a_unit_right_after_in_to_or_as(sentence, sent, said):
    assert TurnUnit(sentence).check(sent) == said


def test_lowercase_frequency_and_power_are_read_as_their_one_unit_and_said_so():
    assert converted_note("ghz", output_unit_of("ghz"), ["hertz"]).startswith("ghz taken as GHz; converted to ghz")
    assert conversion_for("bytes_per_second", output_unit_of("GBps")).factor == conversion_for(
        "bytes_per_second", output_unit_of("GB/s")).factor


def _held(bench, tool: str, unit: str | None, summary: dict | None = None):
    made = bench.result(tool, {"rows": []})
    held = made.model_copy(update={"recipe": Recipe(tool=tool, args={"output_unit": unit} if unit else {}),
                                   "summary": summary or {}})
    bench.store.put_result(bench.ctx, held, {"rows": []})
    return held


@pytest.mark.parametrize("standing", ["MB", "µs"])
def test_a_unit_carried_from_the_conversation_that_the_measure_is_not_in_is_dropped_silently(turn, store, ctx, kit,
                                                                                             world, bench, standing):
    _held(bench, "read_capacity_table", standing)
    measure = kit.seed_cpu(store, ctx)
    message, model = turn("and the CPU usage of app01 right now?",
                          [*_value_read(measure, output_unit=standing), _value_compose(measure, "r_2")])

    assert "unit_" not in _tool_said(model) and message["claims"][0]["verification"]["passed"]
    assert "25 %" in message["claims"][0]["text"]
    assert not [badge for block in message["blocks"] for badge in block.get("badges") or []
                if "XorMon records" in badge["text"]]
    assert [name for name, _sentence in world.sentences].count("read_metrics") == 1


def test_a_unit_of_another_family_is_refused_before_xormon_is_read(bench, fake_ng):
    measure = bench.metric("vmware", "esxi", "cpu_percent", "CPU", "percent")
    outcome = _call(bench, "read_metrics", {"subject": {"scope": {"kind": "esxi"}}, "measure_ref": measure,
                                            "period": LAST_HOUR, "output_unit": "MB"}, "CPU of esxi hosts in MB")

    assert not outcome.ok and outcome.refusal.detail["why"] == "unit_family"
    assert not [path for _method, path, _body in fake_ng.requests if path == AGGREGATE_PATH]


def test_a_reason_that_starts_with_xormon_keeps_its_capital():
    from pyxbotagent.compose.sentences import unavailable_sentence

    assert "XorMon records CPU" in unavailable_sentence("XorMon records CPU in % (percent); MB is data.")
    assert "question: the read failed" in unavailable_sentence("The read failed.")


@pytest.mark.parametrize("value, asked, unit, expected", [
    (5, "b", "bytes", 0.625), (5, "B", "bit", 40), (1000, "B/s", "bits_per_second", 8000),
    (100, "Mb/s", "MB/s", 12.5), (100, "MB/s", "Mb/s", 800),
])
def test_a_threshold_unit_is_its_own_spelling_case_and_all(value, asked, unit, expected):
    assert _in_metric_unit(value, asked, unit) == expected


def test_a_draft_over_reads_that_disagree_on_the_unit_converts_no_number(bench):
    from pyxbotagent.compose import ComposeEnv as Env
    from pyxbotagent.compose.base import unit_asked_of

    converted = _held(bench, "read_metrics", "MB")
    unconfirmed = _held(bench, "read_metrics", "MB", {"unit_evidence": "collector code unread"})
    env = Env(ctx=bench.ctx, store=bench.store, ng=bench.ng, clock=bench.clock, turn_seq=1, catalog=StaticCatalog())
    try:
        assert unit_asked_of(env, {"result_refs": [converted.ref]}).shown == "MB"
        assert unit_asked_of(env, {"result_refs": [converted.ref, unconfirmed.ref]}) is None
    finally:
        say_in_unit(None)


def test_the_note_stands_beside_the_converted_number_never_inside_a_name():
    from pyxbotagent.compose.base import _number_at

    text = "Capacity of pool 2 TB: 2 TB, of 2 TBs listed."
    assert _number_at(text, "2 TB", ["pool 2 TB"]) == text.index(": 2 TB") + len(": 2 TB")


def test_a_detect_threshold_in_tb_is_counted_by_the_unit_table():
    from pyxbotagent.tools.measure import _threshold_in

    assert _threshold_in(2, "TB", "bytes", "Used") == 2 * 1024 ** 4
    assert _threshold_in(3, "GB", "GiB", "Used") == 3
    with pytest.raises(Refusal):
        _threshold_in(2, "GHz", "bytes", "Used")


def test_an_mcp_client_is_never_offered_output_unit_and_a_call_sending_it_runs_without_it(mcp):
    from tests.measure.test_table import record_table

    tools = {one["name"]: one["inputSchema"] for one in mcp.tools()["tools"]}
    assert "read_metrics" in tools and not [name for name, schema in tools.items()
                                            if "output_unit" in schema.get("properties", {})]
    scope = record_table(mcp.ng)
    context = mcp.begin()
    listing = mcp.call("list_objects", {"context_id": context, "scope": scope})["body"]["answer"]
    offered = mcp.call("capabilities", {"context_id": context, "scope": scope})["body"]["answer"]
    refs = {one["key"]: one["ref"] for one in offered["refs_out"]["measure_refs"]}
    reply = mcp.call("read_table", {"context_id": context, "selection_ref": listing["refs_out"]["selection_ref"],
                                    "columns": [[refs["capacity_total"]]], "values": "last",
                                    "period": {"kind": "latest"}, "output_unit": "MB"})
    assert not reply["is_error"]
    kept = [record.args for records in mcp.store._tool_calls.values() for record in records
            if record.tool == "read_table"]
    assert kept and "output_unit" not in kept[-1]


def test_a_converted_number_beyond_a_whole_float_is_said_without_noise():
    asked = UnitAsked(output_unit_of("b"), "b")
    say_in_unit(asked)
    try:
        assert spoken(1.625e22, "B", unit_key="bytes") == "130000000000000000000000 b"
        assert spoken(1e29, "B", unit_key="bytes") == "800000000000000000000000000000 b"
    finally:
        say_in_unit(None)


class _FixedCatalog(StaticCatalog):
    """A catalogue that reads esxi net_rate in B/s where NG declares "net"."""

    def bindings_of(self, platform, kind, key=None, measure_kind=None):
        if (platform, kind, key, measure_kind) != ("vmware", "esxi", "net_rate", "metric"):
            return []
        return [SimpleNamespace(platform=platform, kind=kind, key=key, measure_kind="metric", proven=True,
                                unit_fix={"unit": "B/s"}, do_not_use=None, ng_unit="net", evidence="collector")]


def test_a_metric_the_catalogue_reads_in_another_unit_is_converted_and_an_unfixed_one_still_refused_early(
        bench, fake_ng):
    rate = bench.metric("vmware", "esxi", "net_rate", "Net rate", "net_per_second")
    cpu = bench.metric("vmware", "esxi", "cpu_percent", "CPU", "percent")
    start = SAMPLE_NOW_MS - HOUR_MS
    items = [_item(index, f"esxi-{index}", "SIM - vmware", value, key="net_rate", unit="net_per_second",
                   shortcut="net") for index, value in enumerate([3e6, 2e6])]
    fake_ng.add("POST", AGGREGATE_PATH, body={"values": "avg", "metric": ["net_rate"], "scope": {"kind": "esxi"},
                                              "start": start, "end": SAMPLE_NOW_MS,
                                              "ordering": {"direction": "desc", "limit": 2 + TIE_LOOK}},
                response=_answer(items, start, SAMPLE_NOW_MS, key="net_rate", count=2))
    tctx = tool_ctx(call=bench.ctx, sentence="net rate of esxi hosts in MB/s", catalog=_FixedCatalog(),
                    clock=bench.clock)
    fixed = call_tool("read_metrics", tctx, bench.store, bench.ng, {
        "subject": {"scope": {"kind": "esxi"}}, "measure_ref": rate, "period": LAST_HOUR,
        "ordering": {"direction": "desc", "limit": 2}, "output_unit": "MB/s"})
    refused = call_tool("read_metrics", tctx, bench.store, bench.ng, {
        "subject": {"scope": {"kind": "esxi"}}, "measure_ref": cpu, "period": LAST_HOUR, "output_unit": "MB/s"})

    assert fixed.ok, fixed.to_json()
    page_column, values = _page_cells(_page(bench, fixed.answer.refs_out.result_ref), "value")
    assert page_column["unit"] == "MB/s" and values == [3, 2]
    assert not refused.ok and refused.refusal.detail["why"] == "unit_family"
    assert [path for _method, path, _body in fake_ng.requests if path == AGGREGATE_PATH] == [AGGREGATE_PATH]


@pytest.mark.parametrize("spelling, read", [("mw", None), ("mhz", ("hertz", "M")), ("ghz", ("hertz", "G")),
                                            ("kw", ("watt", "k"))])
def test_a_lowercase_m_is_no_mega_except_for_hertz(spelling, read):
    found = output_unit_of(spelling)
    assert (found and (found.unit, found.prefix)) == read


@pytest.mark.parametrize("spelling, taken", [("MBps", "megabytes per second"), ("KBps", "kilobytes per second"),
                                             ("Bps", "bytes per second")])
def test_bytes_per_second_written_bps_says_how_it_was_read(spelling, taken):
    note = converted_note(spelling, output_unit_of(spelling), ["bytes_per_second"])
    assert note.startswith(f"{spelling} taken as {taken}; converted to {spelling} as asked")


@pytest.mark.parametrize("block, note", [("value", "Not converted to Mb/s; XorMon keeps it in bits per second."),
                                         ("timeseries", GRAPH_KEPT)])
def test_a_value_picked_from_a_graph_series_says_it_was_not_converted_and_only_a_graph_says_graphs(bench, block,
                                                                                                   note):
    from pyxbotagent.compose.base import Part, said_in_unit
    from pyxbotagent.core.refs import Column

    series = bench.result("read_series", {"series": []}, shape="series")
    series = series.model_copy(update={"recipe": Recipe(tool="read_series", args={"output_unit": "Mb/s"}),
                                       "columns": [Column(key="value", label="Traffic", unit="b/s", kind="number",
                                                          unit_key="bits_per_second")]})
    bench.store.put_result(bench.ctx, series, {"series": []})
    pick = bench.result("pick_from_result", {"rows": []})
    pick = pick.model_copy(update={"recipe": Recipe(tool="pick_from_result", args={"result_ref": series.ref})})
    bench.store.put_result(bench.ctx, pick, {"rows": []})
    part = Part(claim={"text": "Traffic of port 1: peak 5.2 Mb/s.", "verification": {"passed": True, "checks": []}},
                block=block)
    env = ComposeEnv(ctx=bench.ctx, store=bench.store, ng=bench.ng, clock=bench.clock, turn_seq=1,
                     catalog=StaticCatalog())

    said_in_unit(env, {"result_refs": [pick.ref]}, None, [part], [])

    assert [badge["text"] for badge in part.badges] == [note]


def _filtered(bench, fake_ng, threshold: dict[str, Any], sent: float, sizes: list[float]):
    measure = bench.metric("vmware", "esxi", "capacity_total", "Capacity total", "bytes")
    start = SAMPLE_NOW_MS - HOUR_MS
    items = [_item(index, f"vv-{index}", "SIM - vmware", value, key="capacity_total")
             for index, value in enumerate(sizes)]
    # NG gets the threshold in the metric's own unit; a body with any other value would not be answered
    fake_ng.add("POST", AGGREGATE_PATH, body={"values": "last", "metric": ["capacity_total"], "scope": {"kind": "esxi"},
                                              "start": start, "end": SAMPLE_NOW_MS,
                                              "metricFilter": {"metric": "capacity_total", "operator": "gt",
                                                               "statistic": "last", "value": sent}},
                response=_answer(items, start, SAMPLE_NOW_MS, key="capacity_total", count=len(sizes)))
    fake_ng.add("POST", AGGREGATE_PATH, body={"uuids": [one["item_id"] for one in items], "metric": ["capacity_total"],
                                              "values": "last", "start": start, "end": SAMPLE_NOW_MS},
                response={"metadata": {"total": len(items), "interval": 1},
                          "items": [{**one, "metric": "capacity_total [B]",
                                     "timeseries": {"2026-09-24T07:55:00.000Z": one["value"]}} for one in items]})
    return measure, _call(bench, "read_metrics", {"subject": {"scope": {"kind": "esxi"}}, "measure_ref": measure,
                                                  "period": {"kind": "latest"}, "filter": threshold,
                                                  "output_unit": "GB"},
                          "Show 3PAR volumes larger than 1 TB with their sizes in GB")


def test_a_threshold_in_tb_on_a_bytes_metric_goes_to_xormon_in_bytes_and_is_restated_as_said(bench, fake_ng):
    _measure, outcome = _filtered(bench, fake_ng, {"op": "gt", "value": 1, "unit": "TB"}, 1024 ** 4,
                                  [2 * 1024 ** 4, 1.5 * 1024 ** 4])
    assert outcome.ok, outcome.to_json()
    bench.fresh.add(outcome.answer.refs_out.result_ref)
    message = bench.compose({"kind": "count", "result_refs": [outcome.answer.refs_out.result_ref]})

    said = message["claims"][0]["text"]
    assert message["claims"][0]["verification"]["passed"] and "above 1 TB" in said
    assert "931" not in said and "1024 GB" not in said
    [table] = [one for one in message["blocks"] if one["type"] == "table"]
    assert column(table, "value")["unit"] == "GB" and cells(table, "value") == [2048, 1536]


def test_a_threshold_in_gigabits_on_a_bytes_metric_is_an_eighth_in_bytes(bench, fake_ng):
    _measure, outcome = _filtered(bench, fake_ng, {"op": "gt", "value": 8, "unit": "Gb"}, 10 ** 9, [2e9])

    assert outcome.ok, outcome.to_json()


def test_a_threshold_in_a_unit_of_another_family_is_refused_with_the_metrics_unit(bench, fake_ng):
    _measure, outcome = _filtered(bench, fake_ng, {"op": "gt", "value": 2, "unit": "GHz"}, 2, [2e9])

    assert not outcome.ok and outcome.refusal.code == "malformed_request"
    assert outcome.refusal.message == ("filter.unit GHz does not convert to B, the unit of capacity_total; send the "
                                       "threshold in B or in a unit of its family.")
    assert not [path for _method, path, _body in fake_ng.requests if path == AGGREGATE_PATH]


def _nodes_read(store, ctx, clock, fake_ng, query: str, key: str, extra: dict[str, Any]):
    tctx = tool_ctx(call=ctx, sentence=f"nodes by {query}", catalog=StaticCatalog(), clock=clock)
    offer = call_tool("capabilities", tctx, store, fake_ng, {"scope": {"kind": "node"}, "query": query})
    ref = next(one.ref for one in offer.answer.refs_out.measure_refs if one.key == key)
    read = call_tool("read_metrics", tctx, store, fake_ng, {"subject": {"scope": {"kind": "node"}},
                                                            "measure_ref": ref, **extra})
    assert read.ok, read.to_json()
    return sorted(row["name"] for row in read.answer.rows)


@pytest.mark.parametrize("query, key, extra, unit, said", [
    ("write latency", "resp_t_w", {"period": {"kind": "rolling", "rolling": "lastDay"}, "values": "max"}, "ms", 20),
    ("write latency", "resp_t_w", {"period": {"kind": "rolling", "rolling": "lastDay"}, "values": "max"}, "s", 0.02),
    ("memory", "memory_used_percent", {"period": {"kind": "latest"}}, "%", 10),
])
def test_a_threshold_given_in_the_metrics_family_keeps_every_platform_of_a_bare_kind(store, ctx, clock, fake_ng, lab,
                                                                                    query, key, extra, unit, said):
    plain = {"op": "gt", "value": 20 if unit != "%" else 10}
    without = _nodes_read(store, ctx, clock, fake_ng, query, key, {**extra, "filter": plain})
    keys = lab.bodies()[-1]["metric"]
    with_unit = _nodes_read(store, ctx, clock, fake_ng, query, key,
                            {**extra, "filter": {"op": "gt", "value": said, "unit": unit}})

    assert with_unit == without and len(keys) > 1 and lab.bodies()[-1]["metric"] == keys


@pytest.mark.parametrize("threshold, unit, said", [
    ({"op": "gt", "value": 1234.5, "unit": "GB"}, "bytes", "above 1234.5 GB"),
    ({"op": "gt", "value": 1.125, "unit": "TB"}, "bytes", "above 1.125 TB"),
    ({"op": "gt", "value": 99.95}, "percent", "above 99.95 %"),
    ({"op": "gt", "value": 1099511627776}, "bytes", "above 1099511627776 B"),
])
def test_a_threshold_is_restated_exactly_as_given(bench, threshold, unit, said):
    from pyxbotagent.compose.facts import _filter_words

    measure = bench.metric("vmware", "esxi", "size", "Size", unit)
    held = bench.result("read_metrics", {"rows": []})
    held = held.model_copy(update={"recipe": Recipe(tool="read_metrics", args={"filter": threshold,
                                                                                "measure_ref": measure})})
    env = ComposeEnv(ctx=bench.ctx, store=bench.store, ng=bench.ng, clock=bench.clock, turn_seq=1,
                     catalog=StaticCatalog())

    assert said in _filter_words(env, held)


def _mixed_ranking(bench, fake_ng, total: int, units: list[tuple[float, str | None, str | None]] | None = None,
                   limit: int = 2):
    measure = bench.metric("vmware", "esxi", "memory_active", "Active", "bytes")
    start = SAMPLE_NOW_MS - HOUR_MS
    # NG ranks by the raw numbers: 1 MiB in bytes above 2 GiB in gibibytes
    units = units or [(1024 ** 2, "bytes", "B"), (2.0, "gibibytes", None)]
    items = [_item(index, f"esxi-{index}", "SIM - vmware", value, unit=unit, shortcut=short)
             for index, (value, unit, short) in enumerate(units)]
    fake_ng.add("POST", AGGREGATE_PATH, body={"values": "avg", "metric": ["memory_active"], "scope": {"kind": "esxi"},
                                              "start": start, "end": SAMPLE_NOW_MS,
                                              "ordering": {"direction": "desc", "limit": limit + TIE_LOOK}},
                response=_answer(items, start, SAMPLE_NOW_MS, count=total))
    outcome = _call(bench, "read_metrics", {"subject": {"scope": {"kind": "esxi"}}, "measure_ref": measure,
                                            "period": LAST_HOUR, "ordering": {"direction": "desc", "limit": limit}},
                    f"top {limit} esxi hosts by active memory")
    assert outcome.ok, outcome.to_json()
    return outcome


def test_a_ranking_over_one_measure_in_several_units_is_ordered_by_its_value_in_one_unit(bench, fake_ng):
    from pyxbotagent.tools.measure import MIXED_CUT

    outcome = _mixed_ranking(bench, fake_ng, total=2)

    rows = bench.store.read_result_data(bench.ctx, outcome.answer.refs_out.result_ref)["rows"]
    assert [row["name"] for row in rows] == ["esxi-1", "esxi-0"]
    summary = bench.store.get_result(bench.ctx, outcome.answer.refs_out.result_ref).summary
    assert MIXED_CUT.split("{")[0] not in str(summary)


def test_a_top_n_xormon_cut_by_numbers_in_several_units_says_it_may_miss_objects(bench, fake_ng):
    outcome = _mixed_ranking(bench, fake_ng, total=10)

    summary = bench.store.get_result(bench.ctx, outcome.answer.refs_out.result_ref).summary
    assert "so the top 2 may leave out an object that belongs in it" in summary["set_note"]


@pytest.mark.parametrize("fresh", [True, False])
def test_a_refused_unit_is_said_in_the_turn_that_read_and_not_each_time_the_read_is_shown(bench, fresh):
    from pyxbotagent.compose.base import Part, said_in_unit

    refused = "XorMon records CPU in % (percent); MB is data."
    read = bench.result("read_metrics", {"rows": []})
    read = read.model_copy(update={"summary": {"unit_refused": refused}})
    bench.store.put_result(bench.ctx, read, {"rows": []})
    part = Part(claim={"text": "CPU of app01: 25 %.", "verification": {"passed": True, "checks": []}}, block="value")
    env = ComposeEnv(ctx=bench.ctx, store=bench.store, ng=bench.ng, clock=bench.clock, turn_seq=2,
                     catalog=StaticCatalog(), fresh_results={read.ref} if fresh else set())

    said_in_unit(env, {"result_refs": [read.ref]}, None, [part], [])

    assert [badge["text"] for badge in part.badges] == ([refused] if fresh else [])


def test_a_row_picked_from_a_read_asked_in_mb_is_shown_in_mb(bench, fake_ng):
    values = [value for _name, _parent, value in HOSTS[:3]]
    answer, _message, _table = _ranking(bench, fake_ng, "MB", "top 3 esxi hosts by active memory in MB",
                                        key="memory_active", ng_unit="bytes", shortcut="B", values=values,
                                        label="Active")
    # the pick checks access again through XorMon's configuration door
    fake_ng.add("POST", "exporter/configuration", body={"uuids": [f"esxi-{index}" for index in range(3)],
                                                        "typed": True, "properties": []},
                response=[{"item_id": f"esxi-{index}", "label": f"esxi-{index}", "hw_type": "vmware",
                           "subsystem": "esxi", "parent": None, "configuration": {}} for index in range(3)])
    picked = call_tool("pick_from_result", tool_ctx(call=bench.ctx, sentence="which of them has the most?",
                                                    catalog=StaticCatalog(), clock=bench.clock),
                       bench.store, bench.ng, {"result_ref": answer.refs_out.result_ref, "rule": "max"})
    assert picked.ok, picked.to_json()

    page = _page(bench, picked.answer.refs_out.result_ref)
    _value_column, shown = _page_cells(page, "value")
    _unit_column, units = _page_cells(page, "unit")
    assert shown == [max(values) / MIB] and units == ["MB"]


def test_a_ranked_row_with_a_value_but_no_unit_keeps_xormons_order(bench, fake_ng):
    outcome = _mixed_ranking(bench, fake_ng, 3, [(9e12, None, None), (1024 ** 2, "bytes", "B"),
                                                 (2.0, "gibibytes", None)])

    rows = bench.store.read_result_data(bench.ctx, outcome.answer.refs_out.result_ref)["rows"]
    assert [row["name"] for row in rows] == ["esxi-0", "esxi-1"]


def test_a_place_is_shared_only_by_the_same_value_in_one_unit(bench, fake_ng):
    outcome = _mixed_ranking(bench, fake_ng, 3, [(5 * 1024 ** 3, "bytes", "B"), (2.0, "gibibytes", None),
                                                 (2.0, "bytes", "B")])

    summary = bench.store.get_result(bench.ctx, outcome.answer.refs_out.result_ref).summary
    rows = bench.store.read_result_data(bench.ctx, outcome.answer.refs_out.result_ref)["rows"]
    assert [row["name"] for row in rows] == ["esxi-0", "esxi-1"] and "ties_beyond" not in summary
