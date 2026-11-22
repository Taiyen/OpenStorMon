"""A set total read in an earlier turn is said again only when this turn asks a total or nothing, never for a count."""

from __future__ import annotations

from typing import Any

from pyxbotagent.adapters.scripted import tool_calls

from .conftest import ESXI, SCOPE, compose, made, numbers, offered, said

CORES = "How many CPU cores are in VMware ESXi servers?"
HOSTS = "How many ESXi hosts are there?"


def _summed_cores(ask, refs: dict[str, str]) -> dict[str, Any]:
    """The cores metric read with its sum over the hosts, said as a total."""

    def read(request: dict[str, Any]) -> dict[str, Any]:
        refs["total"] = offered(request, "Total", "cpu_core")
        return tool_calls(("read_metrics", {"subject": SCOPE, "measure_ref": refs["total"],
                                            "period": {"kind": "latest"}, "set_aggregate": "sum"}))

    def answer(request: dict[str, Any]) -> dict[str, Any]:
        refs.update(read=made(request), held=made(request, "selection_ref"))
        return compose([{"kind": "value", "result_refs": [refs["read"]]}],
                       [{"form": "total", "about": [refs["held"]], "quantity": "CPU cores"}])

    first, _model = ask(CORES, [tool_calls(("capabilities", {"scope": ESXI, "query": "cpu"})), read, answer])
    assert numbers(first) == [480]
    return first


def test_how_many_hosts_over_the_summed_read_says_the_hosts_not_the_total(ask):
    # a count drafted over the earlier metric total, asked as a count
    refs: dict[str, str] = {}
    _summed_cores(ask, refs)
    second, _model = ask(HOSTS, [compose([{"kind": "count", "result_refs": [refs["read"]]}],
                                         [{"form": "count", "about": [refs["held"]]}])])
    assert numbers(second) == [12]
    [claim] = second["claims"]
    assert claim["text"].startswith("12 VMware ESXis"), claim["text"]
    assert "480" not in said(second) and "Total of" not in said(second)
    assert "with a value of" not in said(second)


def test_counterexample_the_total_asked_again_over_the_summed_read_is_said(ask):
    refs: dict[str, str] = {}
    _summed_cores(ask, refs)
    second, _model = ask("And the total of CPU cores again?", [
        compose([{"kind": "count", "result_refs": [refs["read"]]}],
                [{"form": "total", "about": [refs["held"]], "quantity": "CPU cores"}])])
    assert 480 in numbers(second)


def test_the_hosts_count_over_a_metric_total_offers_no_measure_it_does_not_show(ask):
    refs: dict[str, str] = {}
    _summed_cores(ask, refs)
    second, _model = ask(HOSTS, [compose([{"kind": "count", "result_refs": [refs["read"]]}],
                                         [{"form": "count", "about": [refs["held"]]}])])
    assert numbers(second) == [12]
    assert "Shown:" not in said(second) and "also records" not in said(second), said(second)


def test_counterexample_the_metric_total_said_without_an_ask_keeps_the_offer_beside_it(ask):
    refs: dict[str, str] = {}
    _summed_cores(ask, refs)
    second, _model = ask(HOSTS, [compose([{"kind": "count", "result_refs": [refs["read"]]}], None)])
    assert 480 in numbers(second)
    assert "Shown: CPU total (CPU core). XorMon also records CPU %" in said(second), said(second)


def _other_set(ask, refs: dict[str, str], subject: str | None) -> list[str]:
    """The hosts count drafted over the metric total, naming the given set; returns what the model was told."""
    told: list[str] = []

    def other(request: dict[str, Any]) -> dict[str, Any]:
        refs["cores"] = offered(request, "Cores")
        return tool_calls(("read_properties", {"subject": SCOPE, "property_refs": [refs["cores"]]}))

    def answer(request: dict[str, Any]) -> dict[str, Any]:
        refs["other_set"] = made(request, "selection_ref")
        return compose([{"kind": "count", "result_refs": [refs["read"]],
                         "subject": {"selection_ref": refs[subject or "other_set"]}}],
                       [{"form": "count", "about": [refs["held"]]}])

    def again(request: dict[str, Any]) -> dict[str, Any]:
        told.append(request["messages"][-1]["content"])
        return compose([{"kind": "count", "result_refs": [refs["read"]]}], [{"form": "count", "about": [refs["held"]]}])

    refs["message"], _model = ask(HOSTS, [tool_calls(("capabilities", {"scope": ESXI, "query": "cpu"})), other,
                                          answer, again])
    return told


def test_counterexample_a_count_draft_naming_another_set_still_fails_r_subject(ask):
    refs: dict[str, Any] = {}
    _summed_cores(ask, refs)
    told = _other_set(ask, refs, None)
    assert told and "R-SUBJECT" in told[0], told
    assert numbers(refs["message"]) == [12]


def test_counterexample_a_count_draft_naming_the_reads_own_set_is_said_from_its_rows(ask):
    refs: dict[str, Any] = {}
    _summed_cores(ask, refs)
    told = _other_set(ask, refs, "held")
    assert told == []
    [claim] = refs["message"]["claims"]
    assert claim["count"] == 12 and any(check.startswith("R-SUBJECT") for check in claim["verification"]["checks"])
