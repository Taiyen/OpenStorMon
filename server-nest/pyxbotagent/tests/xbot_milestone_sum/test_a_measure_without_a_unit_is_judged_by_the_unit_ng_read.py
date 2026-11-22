"""A measure whose ref carries no unit is judged by the unit NG gave where it was read, so no duration is summed."""

from __future__ import annotations

import json
from typing import Any

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.compose import coverage_gaps

from . import conftest
from .conftest import ESXI, ESXI_METRICS, ESXI_PROPERTIES, SCOPE, esxi_hosts

UPTIME = "What is the total uptime of the VMware ESXi hosts?"
LISTED = "List the VMware ESXi hosts with their uptime"
CORES = "How many CPU cores are in VMware ESXi servers?"
READY = "What is the total CPU ready of the ESXi hosts?"
LATEST = {"kind": "latest"}
UPTIME_READ = ["esxi_uptime_days"]
AVERAGE = "Uptime across 12 VMware ESXis: average 30 Day (12 of 12 have a value)."
TO_AVERAGE = ("no draft gives the total of uptime over s_1: Uptime in Day (read_properties properties "
              "[esxi_uptime_days]) does not add up over objects, so read it over that set with set_aggregate avg and "
              "draft value over that read")


def _last(request: dict[str, Any]) -> dict[str, Any]:
    return json.loads(request["messages"][-1]["content"])


def _asked(about: str, quantity: str) -> list[dict[str, Any]]:
    return [{"form": "total", "about": [about], "quantity": quantity}]


def _compose(kind: str, result: str, about: str, quantity: str = "uptime") -> dict[str, Any]:
    return tool_calls(("compose_answer", {"claims": [{"kind": kind, "result_refs": [result]}],
                                          "asked": _asked(about, quantity), "language": "en"}))


def _partial(message: dict[str, Any]) -> list[str]:
    return [badge["text"] for block in message["blocks"] for badge in block.get("badges") or []
            if badge["kind"] == "partial"]


def _told(bench, *drafts: dict[str, Any], about: str, quantity: str) -> str:
    composed, env, _message = bench.compose(*drafts, asked=_asked(about, quantity))
    [gap] = coverage_gaps(composed, env)
    assert gap.form == "total"
    return gap.told


def _listed(bench, properties: list[str], sentence: str = UPTIME):
    return bench.run("read_properties", {"subject": SCOPE, "properties": properties}, sentence=sentence).answer


def test_uptime_listed_per_host_and_drafted_as_the_total_is_told_to_its_average(bench, estate):
    estate.esxi()
    table = _listed(bench, UPTIME_READ)
    told = _told(bench, {"kind": "property", "result_refs": [table.refs_out.result_ref]},
                 about=table.refs_out.selection_ref, quantity="uptime")
    assert told == TO_AVERAGE and "set_aggregate sum" not in told


def test_uptime_listed_then_offered_without_a_unit_is_told_to_its_average(bench, estate):
    estate.esxi()
    table = _listed(bench, UPTIME_READ)
    offer = bench.run("capabilities", {"scope": ESXI, "query": "uptime"}, sentence=UPTIME).answer
    # the offer keeps the ref the listing made, which carries no unit
    offered = [(one["ref"], one["unit"]) for one in offer.extras["measures"] if one["label"] == "Uptime"]
    assert offered == [("p_1", None)]
    told = _told(bench, {"kind": "property", "result_refs": [table.refs_out.result_ref]},
                 about=table.refs_out.selection_ref, quantity="uptime")
    assert told == TO_AVERAGE


def test_the_total_uptime_turn_from_a_table_follows_the_told_without_a_refused_sum(ask, estate):
    # uptime listed, the table drafted as the total, then the mode the told names read
    estate.esxi()
    seen: dict[str, Any] = {}

    def table(request: dict[str, Any]) -> dict[str, Any]:
        made = _last(request)["refs_out"]
        seen["set"] = made["selection_ref"]
        return tool_calls(("compose_answer", {"claims": [{"kind": "property", "result_refs": [made["result_ref"]]}],
                                              "asked": _asked(made["selection_ref"], "uptime"), "language": "en"}))

    def follow(request: dict[str, Any]) -> dict[str, Any]:
        seen["told"] = _last(request)["error"]["detail"]["errors"][0]
        mode = "sum" if "set_aggregate sum" in seen["told"] and "set_aggregate avg" not in seen["told"] else "avg"
        return tool_calls(("read_properties", {"subject": SCOPE, "properties": UPTIME_READ, "set_aggregate": mode}))

    def answer(request: dict[str, Any]) -> dict[str, Any]:
        seen["read"] = _last(request)
        if "error" in seen["read"]:
            return tool_calls(("read_properties", {"subject": SCOPE, "properties": UPTIME_READ,
                                                   "set_aggregate": "avg"}))
        return _compose("value", seen["read"]["refs_out"]["result_ref"], seen["set"])

    def after_refusal(request: dict[str, Any]) -> dict[str, Any]:
        return _compose("value", _last(request)["refs_out"]["result_ref"], seen["set"])

    message, model = ask(UPTIME, [tool_calls(("read_properties", {"subject": SCOPE, "properties": UPTIME_READ})),
                                  table, follow, answer, after_refusal])
    assert seen["told"] == TO_AVERAGE
    assert "error" not in seen["read"] and seen["read"]["summary"]["set"]["mode"] == "avg"
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["text"] == AVERAGE
    assert not _partial(message) and len(model.requests) == 4


def test_uptime_listed_in_the_turn_before_and_drafted_again_is_told_to_its_average(ask, estate, fake_ng):
    estate.esxi()
    ids = [host["item_id"] for host in esxi_hosts()]
    # the live access check a result of an earlier turn goes through
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True, "properties": []},
                response=[{"item_id": one} for one in ids])
    held: dict[str, Any] = {}

    def table(request: dict[str, Any]) -> dict[str, Any]:
        held.update(_last(request)["refs_out"])
        return tool_calls(("compose_answer", {"claims": [{"kind": "property", "result_refs": [held["result_ref"]]}],
                                              "language": "en"}))

    ask(LISTED, [tool_calls(("read_properties", {"subject": SCOPE, "properties": UPTIME_READ})), table])

    def follow(request: dict[str, Any]) -> dict[str, Any]:
        held["told"] = _last(request)["error"]["detail"]["errors"][0]
        return tool_calls(("read_properties", {"subject": SCOPE, "properties": UPTIME_READ, "set_aggregate": "avg"}))

    message, model = ask(UPTIME, [
        lambda _request: _compose("property", held["result_ref"], held["selection_ref"]), follow,
        lambda request: _compose("value", _last(request)["refs_out"]["result_ref"], held["selection_ref"])])
    assert held["told"] == TO_AVERAGE
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["text"] == AVERAGE
    assert not _partial(message) and len(model.requests) == 3


def test_uptime_read_earlier_in_the_turn_steers_the_better_measure_to_its_average(bench, estate):
    # uptime listed but not drafted, then the cores total drafted under the quantity uptime
    estate.esxi()
    _listed(bench, UPTIME_READ)
    cores = bench.run("read_properties", {"subject": SCOPE, "properties": ["hw_numCpuCores"], "set_aggregate": "sum"},
                      sentence=UPTIME).answer
    told = _told(bench, {"kind": "value", "result_refs": [cores.refs_out.result_ref]},
                 about=cores.refs_out.selection_ref, quantity="uptime")
    assert told.startswith("the drafts give Cores (hw_numCpuCores) of s_2")
    assert "read it over the same set with set_aggregate avg, as it does not add up over objects" in told
    assert "set_aggregate sum" not in told


def test_a_metric_ng_defines_without_a_unit_is_judged_by_the_unit_of_its_read(bench, estate, monkeypatch):
    monkeypatch.setitem(conftest.SAMPLES, "cpu_ready", (2.0, "percent", "%"))
    estate.dictionary("esxi", ESXI_PROPERTIES, ESXI_METRICS + [("cpu_ready", "Ready", None, None, "CPU Ready")])
    offer = bench.run("capabilities", {"scope": ESXI, "query": "cpu ready"}, sentence=READY).answer
    [(ready, unit)] = [(one["ref"], one["unit"]) for one in offer.extras["measures"] if one["label"] == "Ready"]
    assert unit is None
    ranking = bench.run("read_metrics", {"subject": SCOPE, "measure_ref": ready, "period": LATEST,
                                         "ordering": {"direction": "desc", "limit": 5}}, sentence=READY).answer
    told = _told(bench, {"kind": "ranking", "result_refs": [ranking.refs_out.result_ref]},
                 about=ranking.refs_out.selection_ref, quantity="CPU ready")
    assert told == (f"no draft gives the total of CPU ready over s_1: Ready in % (read_metrics measure_ref {ready}) "
                    "does not add up over objects, so read it over that set with set_aggregate avg and draft value "
                    "over that read")
    mean = bench.run("read_metrics", {"subject": SCOPE, "measure_ref": ready, "period": LATEST,
                                      "set_aggregate": "avg"}, sentence=READY).answer
    composed, env, message = bench.compose({"kind": "value", "result_refs": [mean.refs_out.result_ref]},
                                           asked=_asked(mean.refs_out.selection_ref, "CPU ready"))
    assert coverage_gaps(composed, env) == []
    [claim] = message["claims"]
    assert claim["verification"]["passed"]
    assert claim["text"] == "CPU ready across 12 VMware ESXis right now: average 2 % (12 of 12 have a value)."


def test_counterexample_cores_listed_per_host_carry_no_unit_and_are_still_told_to_their_sum(bench, estate):
    estate.esxi()
    table = _listed(bench, ["hw_numCpuCores"], CORES)
    told = _told(bench, {"kind": "property", "result_refs": [table.refs_out.result_ref]},
                 about=table.refs_out.selection_ref, quantity="CPU cores")
    assert told.startswith("no draft gives the total of CPU cores over s_1: read the measure that counts CPU cores "
                           "over that set with set_aggregate sum")
    assert told.endswith("; NG says 'CPU cores' as Cores (read_properties properties [hw_numCpuCores])")
    assert "set_aggregate avg" not in told


def test_counterexample_memory_listed_per_host_in_bytes_is_still_told_to_its_sum(bench, estate):
    estate.esxi()
    table = _listed(bench, ["host_memorySize_gb"], "How much memory do all VMware ESXi servers have in total?")
    told = _told(bench, {"kind": "property", "result_refs": [table.refs_out.result_ref]},
                 about=table.refs_out.selection_ref, quantity="memory")
    assert "with set_aggregate sum" in told and "set_aggregate avg" not in told
    assert "Memory total (read_properties properties [host_memorySize_gb])" in told


def test_counterexample_the_cores_total_read_after_uptime_still_answers_the_cores_total(bench, estate):
    estate.esxi()
    _listed(bench, UPTIME_READ, CORES)
    cores = bench.run("read_properties", {"subject": SCOPE, "properties": ["hw_numCpuCores"], "set_aggregate": "sum"},
                      sentence=CORES).answer
    composed, env, message = bench.compose({"kind": "value", "result_refs": [cores.refs_out.result_ref]},
                                           asked=_asked(cores.refs_out.selection_ref, "CPU cores"))
    assert coverage_gaps(composed, env) == []
    assert message["claims"][0]["text"] == "Cores across 12 VMware ESXis: total 480 (12 of 12 have a value)."
