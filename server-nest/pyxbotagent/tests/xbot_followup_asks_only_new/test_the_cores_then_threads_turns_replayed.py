"""A follow-up answers what its own message asks, though the model restates the earlier ask beside it."""

from __future__ import annotations

import json
from typing import Any

from pyxbotagent.adapters.scripted import tool_calls

from .conftest import ESXI, SCOPE, compose, czech, last, made, numbers, offered, texts

CORES = "How many CPU cores are in VMware ESXi servers?"
CORES_TOTAL = "Cores across 12 VMware ESXis: total 480 (12 of 12 have a value)."
THREADS_TOTAL = "Threads across 12 VMware ESXis: total 960 (12 of 12 have a value)."
HELD = {"selection_ref": "s_1"}
#: The threads were offered under 'cpu' for the question before: a follow-up naming them looks them up again.
THREADS_LOOKED_UP = tool_calls(("capabilities", {"scope": ESXI, "query": "threads"}))
BOTH = [{"form": "total", "about": ["s_1"], "quantity": "CPU threads"},
        {"form": "total", "about": ["s_1"], "quantity": "CPU cores"}]


def _cores_turn(ask, refs: dict[str, str]) -> dict[str, Any]:
    """Turn 1 as the model called it: the kind's offer for 'cpu', the Cores total read by its ref, a value draft."""

    def read(request: dict[str, Any]) -> dict[str, Any]:
        refs.update(cores=offered(request, "Cores"), threads=offered(request, "Threads"))
        return tool_calls(("read_properties", {"subject": SCOPE, "property_refs": [refs["cores"]],
                                               "set_aggregate": "sum"}))

    def answer(request: dict[str, Any]) -> dict[str, Any]:
        refs["read"] = made(request)
        return compose([{"kind": "value", "result_refs": [refs["read"]], "measure_ref": refs["cores"]}],
                       [{"form": "total", "about": ["s_1"], "quantity": "CPU cores"}])

    first, _model = ask(CORES, [tool_calls(("capabilities", {"scope": ESXI, "query": "cpu"})), read, answer])
    assert texts(first) == [CORES_TOTAL]
    return first


def _threads_steps(refs: dict[str, str], language: str = "en") -> list[Any]:
    """Turn 2 as the model called it: every property of the set, two property drafts and both asks, then the total."""
    return [
        tool_calls(("read_properties", {"subject": HELD})),
        lambda request: compose([{"kind": "property", "result_refs": [made(request)], "property": refs["threads"]},
                                 {"kind": "property", "result_refs": [refs["read"]], "property": refs["cores"]}],
                                BOTH, language),
        tool_calls(("read_properties", {"subject": HELD, "properties": ["hw_numCpuThreads"],
                                        "set_aggregate": "sum"})),
        lambda request: compose([{"kind": "property", "result_refs": [made(request)], "property": refs["threads"]},
                                 {"kind": "property", "result_refs": [refs["read"]], "property": refs["cores"]}],
                                BOTH, language),
    ]


def shown_notes(message: dict[str, Any]) -> list[str]:
    """What the answer's notes say is shown, without the measures they offer beside it."""
    return [badge["text"].split(". NG also records")[0] for block in message["blocks"]
            for badge in block.get("badges") or [] if badge["text"].startswith("Shown:")]


def test_and_how_many_threads_answers_the_threads_alone(ask):
    refs: dict[str, str] = {}
    _cores_turn(ask, refs)
    second, model = ask("and how many threads?", _threads_steps(refs))
    # the check asks only for the threads total: the cores were asked and answered in the turn before
    assert last(model.requests[2])["error"]["detail"]["errors"][0].startswith("no draft gives the total of CPU "
                                                                             "threads")
    assert numbers(second) == [960]
    assert texts(second)[0] == THREADS_TOTAL
    assert "480" not in json.dumps(second["claims"]) and "Cores" not in json.dumps(second["blocks"])
    assert not any("cores" in one.casefold() for one in shown_notes(second)), shown_notes(second)


def test_a_kolik_vlaken_answers_the_threads_alone(ask):
    refs: dict[str, str] = {}
    _cores_turn(ask, refs)
    second, _model = ask("a kolik vláken?", [*_threads_steps(refs, "cs"), czech])
    assert numbers(second) == [960]
    assert "480" not in json.dumps(second["claims"])


def test_and_memory_after_the_cores_answers_the_memory_alone(ask):
    refs: dict[str, str] = {}
    _cores_turn(ask, refs)

    def read(request: dict[str, Any]) -> dict[str, Any]:
        refs["memory"] = offered(request, "Memory total")
        return tool_calls(("read_properties", {"subject": HELD, "property_refs": [refs["memory"]],
                                               "set_aggregate": "sum"}))

    second, _model = ask("and memory?", [
        tool_calls(("capabilities", {"scope": ESXI, "query": "memory"})), read,
        lambda request: compose([{"kind": "value", "result_refs": [made(request)], "measure_ref": refs["memory"]},
                                 {"kind": "value", "result_refs": [refs["read"]], "measure_ref": refs["cores"]}],
                                [{"form": "total", "about": ["s_1"], "quantity": "memory"},
                                 {"form": "total", "about": ["s_1"], "quantity": "CPU cores"}]),
    ])
    assert len(numbers(second)) == 1 and "Memory total" in texts(second)[0]
    assert "480" not in json.dumps(second["claims"])


def test_the_same_question_again_over_a_new_read_answers_it_whole(ask):
    refs: dict[str, str] = {}
    _cores_turn(ask, refs)
    # the sentence names its measure: looked up again, so nothing is said as assumed
    second, _model = ask(CORES, [
        tool_calls(("capabilities", {"scope": ESXI, "query": "cpu"})),
        tool_calls(("read_properties", {"subject": HELD, "property_refs": [refs["cores"]], "set_aggregate": "sum"})),
        lambda request: compose([{"kind": "value", "result_refs": [made(request)], "measure_ref": refs["cores"]}],
                                [{"form": "total", "about": ["s_1"], "quantity": "CPU cores"}]),
    ])
    assert texts(second) == [CORES_TOTAL]
    assert not [badge for block in second["blocks"] for badge in block["badges"] if "Assumed" in badge["text"]]


def test_the_same_question_again_over_the_earlier_read_still_answers_it(ask):
    refs: dict[str, str] = {}
    _cores_turn(ask, refs)
    second, _model = ask(CORES, [
        compose([{"kind": "value", "result_refs": [refs["read"]], "measure_ref": refs["cores"]}],
                [{"form": "total", "about": ["s_1"], "quantity": "CPU cores"}]),
    ])
    assert texts(second) == [CORES_TOTAL]


def test_the_earlier_ask_restated_without_a_draft_is_not_asked_for_again(ask):
    refs: dict[str, str] = {}
    _cores_turn(ask, refs)
    second, model = ask("and how many threads?", [
        tool_calls(("read_properties", {"subject": HELD, "properties": ["hw_numCpuThreads"], "set_aggregate": "sum"})),
        lambda request: compose([{"kind": "value", "result_refs": [made(request)], "measure_ref": refs["threads"]}],
                                BOTH),
    ])
    assert len(model.requests) == 2
    assert texts(second) == [THREADS_TOTAL]


def test_a_read_only_an_ask_back_rested_on_was_never_shown(ask):
    refs: dict[str, str] = {}

    def read(request: dict[str, Any]) -> dict[str, Any]:
        refs.update(cores=offered(request, "Cores"), threads=offered(request, "Threads"))
        return tool_calls(("read_properties", {"subject": SCOPE, "property_refs": [refs["cores"]],
                                               "set_aggregate": "sum"}))

    def ask_back(request: dict[str, Any]) -> dict[str, Any]:
        refs["read"] = made(request)
        return compose([{"kind": "question", "result_refs": [refs["read"]], "question": {
            "text": "", "why": "other", "allow_free_text": True, "options": [{"value": "today"},
                                                                             {"value": "yesterday"}]}}],
                       [{"form": "total", "about": ["s_1"], "quantity": "CPU cores"}])

    first, _model = ask("How many CPU cores did my ESXi servers have?",
                        [tool_calls(("capabilities", {"scope": ESXI, "query": "cpu"})), read, ask_back])
    assert [claim["kind"] for claim in first["claims"]] == ["question"]
    second, _model = ask("and how many threads?", [
        THREADS_LOOKED_UP,
        tool_calls(("read_properties", {"subject": HELD, "property_refs": [refs["threads"]], "set_aggregate": "sum"})),
        lambda request: compose([{"kind": "value", "result_refs": [made(request)], "measure_ref": refs["threads"]},
                                 {"kind": "value", "result_refs": [refs["read"]], "measure_ref": refs["cores"]}],
                                [{"form": "total", "about": ["s_1"], "quantity": "CPU threads"}]),
    ])
    assert numbers(second) == [960, 480]
