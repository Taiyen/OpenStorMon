"""A failed draft over only the reads a left-out part rested on says no failure beside the answer."""

from __future__ import annotations

import json
from typing import Any

from pyxbotagent.adapters.scripted import tool_calls

from .conftest import compose, made, numbers
from .test_the_cores_then_threads_turns_replayed import BOTH, HELD, THREADS_LOOKED_UP, THREADS_TOTAL, _cores_turn
from .test_the_smallest_after_a_top_5_replayed import _claims, _read, _top5


def test_a_misshapen_cores_draft_beside_the_threads_says_no_failure(ask):
    refs: dict[str, str] = {}
    _cores_turn(ask, refs)

    def answer(request: dict[str, Any]) -> dict[str, Any]:
        if "threads_read" not in refs:
            refs["threads_read"] = made(request)
        return compose([{"kind": "value", "result_refs": [refs["threads_read"]], "measure_ref": refs["threads"]},
                        {"kind": "value", "result_refs": [refs["read"]], "measure_ref": refs["cores"]},
                        {"kind": "value", "result_refs": [refs["read"]], "measure_ref": refs["cores"], "bogus": 1}],
                       BOTH)

    second, _model = ask("and how many threads?", [
        THREADS_LOOKED_UP,
        tool_calls(("read_properties", {"subject": HELD, "property_refs": [refs["threads"]], "set_aggregate": "sum"})),
        answer, answer])
    assert numbers(second) == [960]
    assert [(claim["kind"], claim["text"]) for claim in second["claims"]] == [("value", THREADS_TOTAL)]


def test_a_failed_row_under_the_left_out_top_5_says_no_failure(turn, pools):
    refs: dict[str, str] = {}
    _top5(turn, pools, refs)
    pools.newest({"direction": "asc", "limit": 1})

    def answer(request: dict[str, Any]) -> dict[str, Any]:
        if "least" not in refs:
            least = json.loads(request["messages"][-1]["content"])["refs_out"]
            refs.update(least=least["object_refs"][0]["ref"], least_read=least["result_ref"])
        return compose([{"kind": "value", "result_refs": [refs["least_read"]], "row": {"position": 0}},
                        {"kind": "ranking", "result_refs": [refs["top"]], "top_n": 5},
                        {"kind": "existence", "result_refs": [refs["top"]], "row": {"position": 30}}],
                       [{"form": "value", "about": [refs["least"]], "quantity": "Capacity total"},
                        {"form": "ranking" if "told" not in refs else "which", "about": [refs["top_set"]],
                         "quantity": "Capacity total"}])

    def restated(request: dict[str, Any]) -> dict[str, Any]:
        # the declaration with a form outside the list is sent back once; the model restates it with a listed form
        refs["told"] = "yes"
        return answer(request)

    second, _model = turn("and the smallest one?", [_read("asc", 1, carried=True), answer, restated, restated])
    assert _claims(second) == [("value", [refs["least"]])]


def _threads_beside(ask, failing) -> tuple[dict[str, Any], dict[str, str]]:
    refs: dict[str, str] = {}
    _cores_turn(ask, refs)

    def answer(request: dict[str, Any]) -> dict[str, Any]:
        if "threads_read" not in refs:
            refs["threads_read"] = made(request)
        return compose([{"kind": "value", "result_refs": [refs["threads_read"]], "measure_ref": refs["threads"]},
                        {"kind": "value", "result_refs": [refs["read"]], "measure_ref": refs["cores"]},
                        {"kind": "value", "result_refs": failing(refs), "measure_ref": refs["cores"]}], BOTH)

    second, _model = ask("and how many threads?", [
        THREADS_LOOKED_UP,
        tool_calls(("read_properties", {"subject": HELD, "property_refs": [refs["threads"]], "set_aggregate": "sum"})),
        answer, answer, answer])
    return second, refs


def _failed(message: dict[str, Any]) -> list[list[str]]:
    return [claim["source"]["result_refs"] for claim in message["claims"] if not claim["verification"]["passed"]]


def test_a_failed_draft_over_this_turns_read_is_still_said(ask):
    second, refs = _threads_beside(ask, lambda refs: [refs["threads_read"]])
    assert numbers(second)[0] == 960
    assert _failed(second) == [[refs["threads_read"]]]


def test_a_failed_draft_over_the_earlier_and_this_turns_read_is_still_said(ask):
    second, refs = _threads_beside(ask, lambda refs: [refs["threads_read"], refs["read"]])
    assert numbers(second)[0] == 960
    assert _failed(second) == [[refs["threads_read"], refs["read"]]]
