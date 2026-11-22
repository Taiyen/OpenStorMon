"""A count drafted over a configuration read asked for its total says the total, never 'could not answer'."""

from __future__ import annotations

from typing import Any

from pyxbotagent.adapters.scripted import tool_calls

from .conftest import esxi_hosts

CORES = "hw_numCpuCores"
QUESTION = "How many CPU cores are in VMware ESXi servers?"
SCOPE = {"scope": {"platform": "vmware", "kind": "esxi"}}
WHOLE = "Cores across 12 VMware ESXis: total 480 (12 of 12 have a value)."
COUNT = {"kind": "count", "result_refs": ["r_1"]}


def _read(total: str | None = "sum") -> dict[str, Any]:
    args: dict[str, Any] = {"subject": SCOPE, "properties": [CORES], **({"set_aggregate": total} if total else {})}
    return tool_calls(("read_properties", args))


def _compose(*claims: dict[str, Any]) -> dict[str, Any]:
    return tool_calls(("compose_answer", {"claims": list(claims), "asked": [{"form": "which", "about": ["s_1"]}],
                                          "language": "en"}))


def _forty_each(estate) -> None:
    estate.definitions().configuration(CORES, {host["item_id"]: 40 for host in esxi_hosts()})


def _kinds(message: dict[str, Any]) -> list[str]:
    return [claim["kind"] for claim in message["claims"]]


def test_the_count_the_model_drafted_twice_on_40_is_answered_by_the_total(ask, estate):
    # the calls of the .40 turns, with the read asked for its total: count first, count again when put right
    _forty_each(estate)
    message, _model = ask(QUESTION, [_read(), _compose(COUNT), _compose(COUNT)])

    total = message["claims"][0]
    assert total["kind"] == "value" and total["verification"]["passed"] and total["text"] == WHOLE
    assert total["value"]["number"] == 480 and total["values_mode"] == "sum"
    assert "unavailable" not in _kinds(message)
    assert all(claim["verification"]["passed"] for claim in message["claims"])
    assert message["blocks"][0]["type"] == "value" and message["blocks"][0]["fallback_text"] == WHOLE


def test_a_value_and_a_count_over_the_total_say_it_once_and_nothing_against_it(bench, estate):
    _forty_each(estate)
    outcome = bench.run("read_properties", {"subject": SCOPE, "properties": [CORES], "set_aggregate": "sum"},
                        sentence=QUESTION)
    ref = outcome.answer.refs_out.result_ref
    message = bench.compose({"kind": "value", "result_refs": [ref]}, {"kind": "count", "result_refs": [ref]})

    assert _kinds(message) == ["value"]
    assert message["claims"][0]["text"] == WHOLE
    assert [block["type"] for block in message["blocks"]] == ["value"]


def test_a_count_alone_over_the_total_is_the_total(bench, estate):
    _forty_each(estate)
    outcome = bench.run("read_properties", {"subject": SCOPE, "properties": [CORES], "set_aggregate": "sum"},
                        sentence=QUESTION)
    message = bench.compose({"kind": "count", "result_refs": [outcome.answer.refs_out.result_ref]})
    assert _kinds(message) == ["value"] and message["claims"][0]["text"] == WHOLE


def test_counterexample_a_count_over_a_read_without_a_total_still_cannot_answer(ask, estate):
    _forty_each(estate)
    message, _model = ask(QUESTION, [_read(None), _compose(COUNT), _compose(COUNT)])

    assert _kinds(message) == ["unavailable"]
    assert "480" not in message["claims"][0]["text"]
    assert not [block for block in message["blocks"] if block["type"] == "value"]


def test_counterexample_a_total_nobody_can_say_leaves_the_count_failure_standing(bench, estate):
    # every host lacks the number, so there is no total to say in place of the count
    estate.definitions().configuration(CORES, {host["item_id"]: None for host in esxi_hosts()})
    outcome = bench.run("read_properties", {"subject": SCOPE, "properties": [CORES], "set_aggregate": "sum"},
                        sentence=QUESTION)
    assert outcome.ok, outcome.to_json()
    message = bench.compose({"kind": "count", "result_refs": [outcome.answer.refs_out.result_ref]})
    assert _kinds(message) == ["unavailable"]
    assert not [block for block in message["blocks"] if block["type"] == "value"]
