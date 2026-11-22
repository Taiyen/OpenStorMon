"""The measure of a set total is said by NG's label, the one the ref the model sent carries, never by its key."""

from __future__ import annotations

import json
from typing import Any

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.translation import SAY_TOOL

from .conftest import compose, last, made, numbers, offered, said

KIND_ONLY = {"scope": {"kind": "esxi"}}
WHOLE = "Cores across 12 VMware ESXis: total 480 (12 of 12 have a value)."


def _czech(request: dict[str, Any]) -> dict[str, Any]:
    asked = json.loads(request["messages"][-1]["content"])
    return tool_calls((SAY_TOOL, {"texts": [f"Česky: {one}" for one in asked["texts"]]}))


def _cores_by_kind(ask, sentence: str, language: str) -> tuple[dict[str, Any], dict[str, Any]]:
    """The Cores offered for 'core' on the kind alone, read with their sum over the hosts."""
    refs: dict[str, str] = {}
    reads: list[dict[str, Any]] = []

    def read(request: dict[str, Any]) -> dict[str, Any]:
        refs["cores"] = offered(request, "Cores")
        return tool_calls(("read_properties", {"subject": KIND_ONLY, "property_refs": [refs["cores"]],
                                               "set_aggregate": "sum"}))

    def answer(request: dict[str, Any]) -> dict[str, Any]:
        reads.append(last(request))
        refs.update(read=made(request), held=made(request, "selection_ref"))
        return compose([{"kind": "value", "result_refs": [refs["read"]]}],
                       [{"form": "total", "about": [refs["held"]], "quantity": "CPU cores"}], language=language)

    steps = [tool_calls(("capabilities", {**KIND_ONLY, "kind_of": "properties", "query": "core"})), read, answer]
    message, _model = ask(sentence, steps + ([_czech] if language == "cs" else []))
    return message, {"refs": refs, "read": reads[0]}


def test_the_czech_cores_turn_names_the_total_cores_not_the_keys_words(ask):
    message, held = _cores_by_kind(ask, "Kolik jader mají ESXi?", "cs")
    sent = held["refs"]["cores"]
    assert held["read"]["summary"]["property_refs"] == [{"ref": sent, "key": "hw_numCpuCores", "label": "Cores"}]
    assert numbers(message) == [480]
    assert message["claims"][0]["text"].endswith(WHOLE)
    assert message["claims"][0]["measure_ref"] == sent
    assert "hw num" not in said(message).lower() and "numcpu" not in said(message).lower()


def test_the_english_cores_turn_keeps_cores_across_12_hosts(ask):
    message, held = _cores_by_kind(ask, "How many cores do the ESXi hosts have?", "en")
    assert message["claims"][0]["text"] == WHOLE
    assert message["blocks"][0]["title"] == "Total of Cores"


def _total_over(ask, monkeypatch, forget) -> dict[str, Any]:
    """A cores total composed over a read whose stored record has lost part of what names it."""
    from pyxbotagent.agent.turns import TurnBuffer

    refs: dict[str, str] = {}
    held = TurnBuffer.get_result

    def get_result(buffer, ctx, ref):
        result = held(buffer, ctx, ref)
        return forget(result) if result.tool == "read_properties" else result

    def read(request: dict[str, Any]) -> dict[str, Any]:
        refs["cores"] = offered(request, "Cores")
        return tool_calls(("read_properties", {"subject": KIND_ONLY, "property_refs": [refs["cores"]],
                                               "set_aggregate": "sum"}))

    def answer(request: dict[str, Any]) -> dict[str, Any]:
        refs.update(read=made(request), held=made(request, "selection_ref"))
        return compose([{"kind": "value", "result_refs": [refs["read"]]}],
                       [{"form": "total", "about": [refs["held"]], "quantity": "CPU cores"}])

    monkeypatch.setattr(TurnBuffer, "get_result", get_result)
    steps = [tool_calls(("capabilities", {**KIND_ONLY, "kind_of": "properties", "query": "core"})), read, answer]
    message, _model = ask("How many cores do the ESXi hosts have?", steps)
    assert message["claims"][0]["source"]["tool"] == "read_properties"
    return message


def test_a_read_whose_summary_names_no_ref_is_named_by_the_ref_it_was_read_with(ask, monkeypatch):
    message = _total_over(ask, monkeypatch, lambda result: result.model_copy(
        update={"summary": {**result.summary, "property_refs": []}}))
    assert message["claims"][0]["text"] == WHOLE


def test_a_read_naming_no_ref_at_all_is_named_by_the_label_ngs_values_carry(ask, monkeypatch):
    message = _total_over(ask, monkeypatch, lambda result: result.model_copy(
        update={"summary": {**result.summary, "property_refs": []},
                "subject": result.subject.model_copy(update={"measure_refs": []})}))
    assert message["claims"][0]["text"] == WHOLE
