"""A metric that does not add up over objects is never summed: a total becomes its average or what adds up."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.compose import coverage_gaps

from . import conftest
from .conftest import AGGREGATE, ESXI, ESXI_METRICS, ESXI_PROPERTIES, SCOPE

QUESTION = "What is the total CPU usage of the ESXi hosts?"
UPTIME = "What is the total uptime of the VMware ESXi hosts?"
LATEST = {"kind": "latest"}
ASKED = [{"form": "total", "about": ["s_1"], "quantity": "CPU usage"}]
AVERAGE = "CPU % across 12 VMware ESXis right now: average 37.5 % (12 of 12 have a value)."
HERTZ_TOTAL = "CPU usage across 12 VMware ESXis right now: total 48 GHz (12 of 12 have a value)."


@pytest.fixture
def usage(monkeypatch, estate):
    monkeypatch.setitem(conftest.SAMPLES, "cpu_utilization_percent", (37.5, "percent", "%"))
    monkeypatch.setitem(conftest.SAMPLES, "cpu_usage", (4_000_000_000.0, "hertz", "Hz"))
    estate.esxi()
    return estate


def _last(request: dict[str, Any]) -> dict[str, Any]:
    return json.loads(request["messages"][-1]["content"])


def _offered(offer: dict[str, Any], label: str, unit: str) -> str:
    return next(one["ref"] for one in offer["extras"]["measures"] if one["label"] == label and one["unit"] == unit)


def _refs(bench) -> dict[str, str]:
    offer = {"extras": bench.run("capabilities", {"scope": ESXI, "query": "cpu usage"},
                                 sentence=QUESTION).answer.extras}
    return {"percent": _offered(offer, "Usage", "percent"), "hertz": _offered(offer, "Usage", "hertz"),
            "cores": _offered(offer, "Usage", "cpu_core")}


def _told(request: dict[str, Any]) -> str:
    return _last(request)["error"]["detail"]["errors"][0]


def _ranking(request: dict[str, Any]) -> dict[str, Any]:
    return tool_calls(("read_metrics", {"subject": SCOPE, "period": LATEST, "ordering": {"direction": "desc",
                                                                                         "limit": 12},
                                        "measure_ref": _offered(_last(request), "Usage", "percent")}))


def _drafted(kind: str):
    def draft(request: dict[str, Any]) -> dict[str, Any]:
        return tool_calls(("compose_answer", {"claims": [{"kind": kind, "result_refs": [
            _last(request)["refs_out"]["result_ref"]]}], "asked": ASKED, "language": "en"}))
    return draft


def _partial(message: dict[str, Any]) -> list[str]:
    return [badge["text"] for block in message["blocks"] for badge in block.get("badges") or []
            if badge["kind"] == "partial"]


def _said(message: dict[str, Any]) -> list[str]:
    """What the answer tells the person, without the ids and timings the message also carries."""
    said = [text for claim in message["claims"] for text in (claim["text"], (claim.get("value") or {}).get("text"))]
    for block in message["blocks"]:
        shown = ((block.get("config") or {}).get("value") or {}).get("text")
        said += [block.get("title"), block.get("fallback_text"), shown]
        said += [badge["text"] for badge in block.get("badges") or []]
    return [text for text in said if text]


def test_a_percent_metric_summed_over_the_hosts_is_refused_with_its_average_and_what_adds_up(bench, usage, fake_ng):
    refs = _refs(bench)
    before = len(fake_ng.requests)
    outcome = bench.run("read_metrics", {"subject": SCOPE, "measure_ref": refs["percent"], "period": LATEST,
                                         "set_aggregate": "sum"}, sentence=QUESTION)
    assert outcome.refusal_code == "malformed_request"
    assert outcome.refusal.message == ("CPU % (%) is not an amount that adds up over objects: its sum would mean "
                                       "nothing.")
    step = outcome.to_json()["error"]["detail"]["next_step"]
    assert step.startswith("Send set_aggregate avg, min or max for one number over these objects")
    assert (f"read with set_aggregate sum: CPU Hz (read_metrics measure_ref {refs['hertz']}) or Usage in CPU core "
            f"(read_metrics measure_ref {refs['cores']})") in step
    assert f"measure_ref {refs['percent']})" not in step
    # refused before NG is asked for a sum that would mean nothing
    assert not [one for one in fake_ng.requests[before:] if one[1] == AGGREGATE]


@pytest.mark.parametrize("measure, mode, value", [("hertz", "sum", 48_000_000_000), ("percent", "avg", 37.5),
                                                  ("percent", "max", 37.5), ("cores", "sum", 78)])
def test_counterexample_a_sum_that_adds_up_and_an_average_of_the_percent_are_read(bench, usage, monkeypatch, measure,
                                                                                   mode, value):
    monkeypatch.setitem(conftest.SAMPLES, "cpu_utilization_cores", (6.5, "cpu_core", "CPU core"))
    refs = _refs(bench)
    outcome = bench.run("read_metrics", {"subject": SCOPE, "measure_ref": refs[measure], "period": LATEST,
                                         "set_aggregate": mode}, sentence=QUESTION)
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.summary["set"]["value"] == value and outcome.answer.summary["set"]["mode"] == mode


def test_a_metric_whose_ref_has_no_unit_is_refused_by_the_unit_ng_summed_in(bench, estate, monkeypatch):
    monkeypatch.setitem(conftest.SAMPLES, "cpu_ready", (2.0, "percent", "%"))
    estate.dictionary("esxi", ESXI_PROPERTIES, ESXI_METRICS + [("cpu_ready", "Ready", None, None, "CPU Ready")])
    offer = bench.run("capabilities", {"scope": ESXI, "query": "cpu ready"}, sentence=QUESTION).answer
    ready = next(one["ref"] for one in offer.extras["measures"] if one["label"] == "Ready")
    outcome = bench.run("read_metrics", {"subject": SCOPE, "measure_ref": ready, "period": LATEST,
                                         "set_aggregate": "sum"}, sentence=QUESTION)
    assert outcome.refusal_code == "malformed_request"
    assert outcome.refusal.message == ("CPU Ready (%) is not an amount that adds up over objects: its sum would "
                                       "mean nothing.")


def test_the_told_for_a_total_names_for_the_sum_only_what_adds_up_and_the_percent_for_its_average(bench, usage):
    refs = _refs(bench)
    listing = bench.run("read_metrics", {"subject": SCOPE, "measure_ref": refs["percent"], "period": LATEST,
                                         "ordering": {"direction": "desc", "limit": 5}}, sentence=QUESTION).answer
    composed, env, _message = bench.compose({"kind": "ranking", "result_refs": [listing.refs_out.result_ref]},
                                            asked=[{"form": "total", "about": [listing.refs_out.selection_ref],
                                                    "quantity": "CPU usage"}])
    [gap] = coverage_gaps(composed, env)
    summed, averaged = gap.told.split(f"; Usage in % (read_metrics measure_ref {refs['percent']})")
    assert f"measure_ref {refs['percent']})" not in summed
    assert "NG says 'CPU usage' as " in summed and f"Usage (read_metrics measure_ref {refs['hertz']})" in summed
    assert averaged == (" does not add up over objects, so read it over that set with set_aggregate avg and draft "
                        "value over that read")


def test_counterexample_an_average_of_what_adds_up_is_no_total(bench, usage):
    refs = _refs(bench)
    mean = bench.run("read_metrics", {"subject": SCOPE, "measure_ref": refs["hertz"], "period": LATEST,
                                      "set_aggregate": "avg"}, sentence=QUESTION).answer
    composed, env, _message = bench.compose({"kind": "value", "result_refs": [mean.refs_out.result_ref]},
                                            asked=[{"form": "total", "about": [], "quantity": "CPU usage"}])
    [gap] = coverage_gaps(composed, env)
    assert gap.form == "total" and "set_aggregate sum" in gap.told
    assert gap.said == "The total of CPU usage is not given here."


def test_counterexample_an_average_of_the_percent_is_no_total_of_another_quantity(bench, usage):
    refs = _refs(bench)
    mean = bench.run("read_metrics", {"subject": SCOPE, "measure_ref": refs["percent"], "period": LATEST,
                                      "set_aggregate": "avg"}, sentence=QUESTION).answer
    composed, env, _message = bench.compose({"kind": "value", "result_refs": [mean.refs_out.result_ref]},
                                            asked=[{"form": "total", "about": [], "quantity": "CPU cores"}])
    [gap] = coverage_gaps(composed, env)
    assert gap.said == "The total of CPU cores is not given here."
    assert gap.told.startswith("no draft gives the total of CPU cores") and "set_aggregate avg" not in gap.told


def test_the_total_cpu_usage_turn_following_the_told_ends_in_a_total_that_adds_up(ask, usage):
    # the percent ranked and drafted as the total, then the first metric the check names summed
    seen: dict[str, str] = {}

    def follow(request: dict[str, Any]) -> dict[str, Any]:
        seen["told"] = _told(request)
        ref = seen["told"].split("read_metrics measure_ref ", 1)[1].split(")", 1)[0]
        return tool_calls(("read_metrics", {"subject": SCOPE, "measure_ref": ref, "period": LATEST,
                                            "set_aggregate": "sum"}))

    message, model = ask(QUESTION, [tool_calls(("capabilities", {"scope": ESXI, "query": "cpu usage"})), _ranking,
                                    _drafted("ranking"), follow, _drafted("value")])
    assert "does not add up over objects" in seen["told"]
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["text"] == HERTZ_TOTAL
    assert "%" not in claim["text"] and not _partial(message) and len(model.requests) == 5


def test_the_percent_summed_anyway_is_refused_and_its_average_answers_the_total(ask, usage):
    # the percent ranked, then summed over the hosts anyway
    seen: dict[str, Any] = {}

    def ranking(request: dict[str, Any]) -> dict[str, Any]:
        seen["percent"] = _offered(_last(request), "Usage", "percent")
        return _ranking(request)

    def summed(_request: dict[str, Any]) -> dict[str, Any]:
        return tool_calls(("read_metrics", {"subject": SCOPE, "measure_ref": seen["percent"], "period": LATEST,
                                            "set_aggregate": "sum"}))

    def averaged(request: dict[str, Any]) -> dict[str, Any]:
        seen["refused"] = _last(request)["error"]
        return tool_calls(("read_metrics", {"subject": SCOPE, "measure_ref": seen["percent"], "period": LATEST,
                                            "set_aggregate": "avg"}))

    message, model = ask(QUESTION, [tool_calls(("capabilities", {"scope": ESXI, "query": "cpu usage"})), ranking,
                                    summed, averaged, _drafted("value")])
    assert seen["refused"]["code"] == "malformed_request" and "avg" in seen["refused"]["detail"]["next_step"]
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["text"] == AVERAGE
    assert not any("450" in text for text in _said(message))
    assert all((claim.get("value") or {}).get("number") != 450 for claim in message["claims"])
    assert not _partial(message) and len(model.requests) == 5


def test_the_model_following_the_told_to_the_average_of_the_percent_is_answered(ask, usage):
    def average(request: dict[str, Any]) -> dict[str, Any]:
        told = _told(request).rsplit("; ", 1)[1]
        ref = told.split("read_metrics measure_ref ", 1)[1].split(")", 1)[0]
        return tool_calls(("read_metrics", {"subject": SCOPE, "measure_ref": ref, "period": LATEST,
                                            "set_aggregate": "avg"}))

    message, model = ask(QUESTION, [tool_calls(("capabilities", {"scope": ESXI, "query": "cpu usage"})), _ranking,
                                    _drafted("ranking"), average, _drafted("value")])
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["text"] == AVERAGE
    assert not _partial(message) and len(model.requests) == 5


def test_the_total_uptime_turn_ends_in_its_average_without_a_second_round(ask, estate):
    def compose(request: dict[str, Any]) -> dict[str, Any]:
        made = _last(request)["refs_out"]
        return tool_calls(("compose_answer", {"claims": [{"kind": "value", "result_refs": [made["result_ref"]]}],
                                              "asked": [{"form": "total", "about": [made["selection_ref"] or "s_1"],
                                                         "quantity": "uptime"}], "language": "en"}))

    estate.esxi()
    message, model = ask(UPTIME, [
        tool_calls(("read_properties", {"subject": SCOPE, "properties": ["esxi_uptime_days"], "set_aggregate": "sum"})),
        tool_calls(("read_properties", {"subject": SCOPE, "properties": ["esxi_uptime_days"], "set_aggregate": "avg"})),
        compose])
    [claim] = message["claims"]
    assert claim["verification"]["passed"]
    assert claim["text"] == "Uptime across 12 VMware ESXis: average 30 Day (12 of 12 have a value)."
    assert not _partial(message) and len(model.requests) == 3
