"""A pick over numbers that are there never answers that the data holds no value."""

from __future__ import annotations

from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import sets  # noqa: F401 - registers the tools
from pyxbotagent.tools.companions import TIE_LOOK
from pyxbotagent.tools.measure import AGGREGATE_PATH
from pyxbotagent.tools.registry import call_tool

from .test_a_measured_number_is_drawn_in_ngs_unit import HOSTS, HOUR_MS, _answer, _item
from .test_a_property_number_is_drawn_in_ngs_unit import CONFIGURATION, GIB, TIB, _read, _row, _storage, _typed

NO_VALUE = "holds no value"


def _pick(bench, result_ref: str, rule: str):
    return call_tool("pick_from_result", tool_ctx(call=bench.ctx, sentence="Which one is the largest?",
                                                  catalog=StaticCatalog(), clock=bench.clock),
                     bench.store, bench.ng, {"result_ref": result_ref, "rule": rule})


def test_the_largest_total_capacity_of_storage_devices_is_never_answered_as_no_value(bench, fake_ng):
    bench.architecture()
    three_par, _nimble, datadomain, _host, _empty = _storage(bench)
    answered = [
        _row(three_par, {"capacity_total": _typed(str(24 * TIB), "Total capacity", "bytes", (24, "TiB"))}),
        _row(datadomain, {"capacity_total": _typed(str(416 * GIB), "Total capacity", "bytes", (416, "GiB"))})]
    read = _read(bench, fake_ng, [three_par, datadomain], ["capacity_total"], answered,
                 "Which storage device has the largest total capacity?")
    # the pick checks access again through the same door, asking for no property
    fake_ng.add("POST", CONFIGURATION, body={"uuids": [three_par.item_id, datadomain.item_id], "typed": True,
                                             "properties": []}, response=answered)

    outcome = _pick(bench, read.refs_out.result_ref, "max")

    assert NO_VALUE not in str(outcome.to_json())
    if outcome.ok:
        picked = outcome.answer.extras["picked"]
        assert (picked["object_ref"], picked["value"]) == (three_par.ref, 24 * TIB)
    else:
        assert outcome.refusal_code == "malformed_request", outcome.to_json()


def test_counterexample_the_most_memory_of_esxi_hosts_is_still_picked_from_the_value_column(bench, fake_ng):
    bench.architecture()
    measure = bench.metric("vmware", "esxi", "memory_active", "Active", "bytes", precision=0)
    start = SAMPLE_NOW_MS - HOUR_MS
    items = [_item(index, name, parent, value) for index, (name, parent, value) in enumerate(HOSTS)]
    fake_ng.add("POST", AGGREGATE_PATH, body={"values": "last", "metric": ["memory_active"], "scope": {"kind": "esxi"},
                                              "start": start, "end": SAMPLE_NOW_MS,
                                              "ordering": {"direction": "desc", "limit": 5 + TIE_LOOK}},
                response=_answer(items, start, SAMPLE_NOW_MS))
    fake_ng.add("POST", AGGREGATE_PATH, body={"uuids": [one["item_id"] for one in items[:5]],
                                              "metric": ["memory_active"], "values": "last", "start": start,
                                              "end": SAMPLE_NOW_MS},
                response={"metadata": {"total": 5, "interval": 1},
                          "items": [{**one, "metric": "memory_active [B]",
                                     "timeseries": {"2026-09-24T07:55:00.000Z": one["value"]}} for one in items[:5]]})
    read = bench.run("read_metrics", {"subject": {"scope": {"kind": "esxi"}}, "measure_ref": measure,
                                      "period": {"kind": "latest"}, "ordering": {"direction": "desc", "limit": 5}},
                     sentence="list top 5 esxi hosts by memory")
    fake_ng.add("POST", CONFIGURATION, body={"uuids": [one["item_id"] for one in items[:5]], "typed": True,
                                             "properties": []},
                response=[{key: one[key] for key in ("item_id", "label", "hw_type", "subsystem", "parent")}
                          for one in items[:5]])

    outcome = _pick(bench, read.refs_out.result_ref, "max")

    assert outcome.ok, outcome.to_json()
    picked = outcome.answer.extras["picked"]
    assert (picked["column"], picked["value"]) == ("value", HOSTS[0][2])
