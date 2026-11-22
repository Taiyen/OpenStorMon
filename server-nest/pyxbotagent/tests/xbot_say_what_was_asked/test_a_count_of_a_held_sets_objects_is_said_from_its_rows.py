"""A count of the objects of a set read for its total is said from the set's rows; the total answers only a total."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls

from .conftest import ESXI, SCOPE, compose, made, numbers, offered, said

CORES = "How many CPU cores are in VMware ESXi servers?"
HOSTS = "How many ESXi hosts are there?"
WHOLE = "Cores across 12 VMware ESXis: total 480 (12 of 12 have a value)."


def _cores_total(ask, refs: dict[str, str], *, label: str = "Cores", query: str = "cpu") -> dict[str, Any]:
    """The cores question: the Cores offered for 'cpu', read with their sum over the hosts, said as a total."""

    def read(request: dict[str, Any]) -> dict[str, Any]:
        refs["cores"] = offered(request, label)
        return tool_calls(("read_properties", {"subject": SCOPE, "property_refs": [refs["cores"]],
                                               "set_aggregate": "sum"}))

    def answer(request: dict[str, Any]) -> dict[str, Any]:
        refs.update(read=made(request), held=made(request, "selection_ref"))
        return compose([{"kind": "value", "result_refs": [refs["read"]]}],
                       [{"form": "total", "about": [refs["held"]], "quantity": "CPU cores"}])

    first, _model = ask(CORES, [tool_calls(("capabilities", {"scope": ESXI, "query": query})), read, answer])
    assert numbers(first) == [480] and first["claims"][0]["text"] == WHOLE
    return first


def test_how_many_hosts_after_the_cores_total_says_the_12_hosts_not_the_total(ask):
    # one round: a count drafted over the earlier cores read, asked as a count
    refs: dict[str, str] = {}
    _cores_total(ask, refs)
    second, model = ask(HOSTS, [compose([{"kind": "count", "result_refs": [refs["read"]]}],
                                        [{"form": "count", "about": [refs["held"]]}])])

    assert len(model.requests) == 1
    [claim] = second["claims"]
    assert claim["kind"] == "count" and claim["verification"]["passed"] and claim["count"] == 12, claim
    assert claim["text"].startswith("12 VMware ESXis"), claim["text"]
    assert "480" not in said(second) and "Total of" not in said(second)
    assert "with a value" not in said(second)


def test_the_count_said_from_the_rows_is_checked_as_the_whole_set(ask):
    refs: dict[str, str] = {}
    _cores_total(ask, refs)
    second, _model = ask(HOSTS, [compose([{"kind": "count", "result_refs": [refs["read"]]}],
                                         [{"form": "count", "about": [refs["held"]]}])])
    [claim] = second["claims"]
    assert claim["subject"]["selection_ref"] == refs["held"] and claim["complete"] is True
    assert any(check.startswith("R-COMPLETE") and "12" in check for check in claim["verification"]["checks"])


def test_counterexample_the_total_asked_again_over_the_same_read_is_still_the_total(ask):
    refs: dict[str, str] = {}
    _cores_total(ask, refs)
    second, _model = ask(CORES, [compose([{"kind": "count", "result_refs": [refs["read"]]}],
                                         [{"form": "total", "about": [refs["held"]], "quantity": "CPU cores"}])])
    assert numbers(second) == [480] and second["claims"][0]["text"] == WHOLE


@pytest.mark.parametrize("form", ["which", "contents"])
def test_an_ask_for_the_hosts_themselves_is_never_answered_by_the_held_total(ask, form):
    refs: dict[str, str] = {}
    _cores_total(ask, refs)

    def again(request: dict[str, Any]) -> dict[str, Any]:
        return compose([{"kind": "count", "result_refs": [refs["read"]]}], [{"form": form, "about": [refs["held"]]}])

    second, _model = ask("Which ESXi hosts are there?", [again, again, again, again])
    assert 480 not in numbers(second) and "480" not in said(second), said(second)
    assert "Total of" not in said(second)


def test_a_count_and_a_total_asked_together_say_both(ask):
    refs: dict[str, str] = {}

    def read(request: dict[str, Any]) -> dict[str, Any]:
        refs["cores"] = offered(request, "Cores")
        return tool_calls(("read_properties", {"subject": SCOPE, "property_refs": [refs["cores"]],
                                               "set_aggregate": "sum"}))

    def answer(request: dict[str, Any]) -> dict[str, Any]:
        refs.update(read=made(request), held=made(request, "selection_ref"))
        return compose([{"kind": "count", "result_refs": [refs["read"]]}],
                       [{"form": "count", "about": [refs["held"]]},
                        {"form": "total", "about": [refs["held"]], "quantity": "CPU cores"}])

    message, _model = ask("How many ESXi hosts are there and how many cores do they have?",
                          [tool_calls(("capabilities", {"scope": ESXI, "query": "cpu"})), read, answer])
    assert numbers(message) == [480, 12]
    assert message["claims"][0]["text"] == WHOLE and message["claims"][1]["text"].startswith("12 VMware ESXis")


def test_counterexample_a_count_without_a_stated_ask_keeps_the_total(ask):
    refs: dict[str, str] = {}
    _cores_total(ask, refs)
    second, _model = ask(CORES, [compose([{"kind": "count", "result_refs": [refs["read"]]}], None)])
    assert numbers(second) == [480] and second["claims"][0]["text"] == WHOLE


def test_counterexample_a_count_over_rows_that_miss_a_member_never_falls_back_to_the_total(ask, monkeypatch):
    from pyxbotagent.agent.turns import TurnBuffer

    refs: dict[str, str] = {}
    held = TurnBuffer.read_result_data

    def one_row_short(buffer, ctx, ref):
        data = held(buffer, ctx, ref)
        return {**data, "rows": data["rows"][1:]} if buffer.get_result(ctx, ref).tool == "read_properties" else data

    def read(request: dict[str, Any]) -> dict[str, Any]:
        refs["cores"] = offered(request, "Cores")
        return tool_calls(("read_properties", {"subject": SCOPE, "property_refs": [refs["cores"]],
                                               "set_aggregate": "sum"}))

    def answer(request: dict[str, Any]) -> dict[str, Any]:
        if "read" not in refs:
            refs.update(read=made(request), held=made(request, "selection_ref"))
        return compose([{"kind": "count", "result_refs": [refs["read"]]}], [{"form": "count", "about": [refs["held"]]}])

    # the read's rows are not every member of its set: no count is said from them, and the total stands in for none
    monkeypatch.setattr(TurnBuffer, "read_result_data", one_row_short)
    message, _model = ask(HOSTS, [tool_calls(("capabilities", {"scope": ESXI, "query": "cpu"})), read, answer, answer])
    assert 480 not in numbers(message) and 12 not in numbers(message) and 11 not in numbers(message)
    assert [claim["kind"] for claim in message["claims"]] == ["unavailable"]


def _with_the_sentence(monkeypatch, sentence: str) -> None:
    """The composer told the person's sentence, as the runner is to hand it over."""
    from pyxbotagent.agent import runner

    composed = runner.compose_answer

    def told(drafts, env):
        env.sentence = sentence
        return composed(drafts, env)

    monkeypatch.setattr(runner, "compose_answer", told)


def _offer_notes(message: dict[str, Any]) -> list[str]:
    return [badge["text"] for block in message["blocks"] for badge in block["badges"]
            if "also records" in badge["text"]]


def test_the_cores_question_names_the_cores_so_the_other_cpu_properties_are_not_offered(ask, monkeypatch):
    _with_the_sentence(monkeypatch, CORES)
    first = _cores_total(ask, {})
    assert _offer_notes(first) == []


def test_counterexample_a_vague_cpu_word_still_offers_the_other_cpu_properties(ask, monkeypatch):
    _with_the_sentence(monkeypatch, "What CPU do the VMware ESXi servers have in total?")
    first = _cores_total(ask, {})
    [note] = _offer_notes(first)
    assert note.startswith("Shown: ") and "XorMon also records" in note
