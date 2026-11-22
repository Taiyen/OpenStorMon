"""After a top 5, 'and the smallest one?' answers the smallest; the top 5 is not drawn again beside it."""

from __future__ import annotations

import json
from typing import Any

from pyxbotagent.adapters.scripted import tool_calls

from .conftest import LATEST, POOLS, compose, made, texts

TOP5 = "Show me the top 5 storage pools by total capacity"
SMALLEST = "Capacity total of aggr1_ssd right now"


def _read(direction: str, limit: int, **more: Any) -> dict[str, Any]:
    return tool_calls(("read_metrics", {"subject": {"scope": POOLS}, "measure_ref": "m_1", "period": LATEST,
                                        "ordering": {"direction": direction, "limit": limit}, **more}))


def _top5(turn, pools, refs: dict[str, str]) -> dict[str, Any]:
    """Turn 1 as the model ended it: the top 5 read, a ranking draft and the ask restated as priority."""
    pools.newest({"direction": "desc", "limit": 5})

    def answer(request: dict[str, Any]) -> dict[str, Any]:
        if "top" not in refs:
            refs.update(top=made(request), top_set=made(request, "selection_ref"))
        return compose([{"kind": "ranking", "result_refs": [refs["top"]], "top_n": 5}],
                       [{"form": "priority", "about": [refs["top_set"]], "quantity": "total capacity"}])

    # the check asks once for what needs attention first, and the same drafts come back
    first, _model = turn(TOP5, [tool_calls(("capabilities", {"scope": POOLS, "query": "capacity"})),
                                _read("desc", 5), answer, answer])
    assert [claim["kind"] for claim in first["claims"]] == ["ranking"]
    return first


def _claims(message: dict[str, Any]) -> list[tuple[str, list[str]]]:
    return [(claim["kind"], claim["subject"]["object_refs"]) for claim in message["claims"]]


def test_and_the_smallest_one_answers_the_smallest_pool_alone(turn, pools):
    refs: dict[str, str] = {}
    _top5(turn, pools, refs)
    pools.newest({"direction": "asc", "limit": 1})

    def answer(request: dict[str, Any]) -> dict[str, Any]:
        if "least_read" not in refs:
            least = json.loads(request["messages"][-1]["content"])["refs_out"]
            refs.update(least=least["object_refs"][0]["ref"], least_read=least["result_ref"])
        # a value over the new read, the top 5 again, and the set ranked before restated beside it
        return compose([{"kind": "value", "result_refs": [refs["least_read"]], "row": {"position": 0}},
                        {"kind": "ranking", "result_refs": [refs["top"]], "top_n": 5}],
                       [{"form": "value", "about": [refs["least"]], "quantity": "Capacity total"},
                        {"form": "ranking" if "told" not in refs else "which", "about": [refs["top_set"]],
                         "quantity": "Capacity total"}])

    def restated(request: dict[str, Any]) -> dict[str, Any]:
        # the declaration with a form outside the list is sent back once; the model restates it with a listed form
        refs["told"] = "yes"
        return answer(request)

    second, _model = turn("and the smallest one?", [_read("asc", 1, carried=True), answer, restated])
    # a ranking declared as a form is read as which, so the first compose already answers
    assert not any("request declaration is invalid" in step["summary"] for step in second["trace"]), second["trace"]
    assert _claims(second) == [("value", [refs["least"]])]
    assert texts(second)[0].startswith(SMALLEST) and "202 GiB" in texts(second)[0]
    assert [block["type"] for block in second["blocks"]] == ["value"]
    assert "pool0" not in json.dumps(second)


def test_the_top_5_asked_again_beside_the_smallest_is_not_drawn_again(turn, pools):
    refs: dict[str, str] = {}
    _top5(turn, pools, refs)
    pools.newest({"direction": "asc", "limit": 1})

    def answer(request: dict[str, Any]) -> dict[str, Any]:
        least = json.loads(request["messages"][-1]["content"])["refs_out"]
        refs.update(least=least["object_refs"][0]["ref"], least_read=least["result_ref"])
        # each of the top 5 again by its row, and the set ranked before restated beside the new object
        return compose([{"kind": "value", "result_refs": [refs["least_read"]], "row": {"position": 0}},
                        *({"kind": "value", "result_refs": [refs["top"]], "row": {"position": at}}
                          for at in range(5))],
                       [{"form": "which", "about": [refs["top_set"]], "quantity": "Capacity total"},
                        {"form": "which", "about": [refs["least"]], "quantity": "Capacity total"}])

    second, _model = turn("and the smallest one?", [
        _read("asc", 1, carried=True), answer,
        lambda request: compose([{"kind": "value", "result_refs": [refs["least_read"]], "row": {"position": 0}}],
                                [{"form": "which", "about": [refs["least"]], "quantity": "Capacity total"}]),
    ])
    assert _claims(second) == [("value", [refs["least"]])]


def test_a_new_object_answered_from_the_top_5_read_stays_beside_the_smallest(turn, pools):
    refs: dict[str, str] = {}
    first = _top5(turn, pools, refs)
    largest = first["claims"][0]["top"][0]["object_ref"]
    pools.newest({"direction": "asc", "limit": 1})

    def answer(request: dict[str, Any]) -> dict[str, Any]:
        least = json.loads(request["messages"][-1]["content"])["refs_out"]
        refs["least"] = least["object_refs"][0]["ref"]
        # the largest pool's own value was never asked: its row in the earlier read answers it now
        return compose([{"kind": "value", "result_refs": [least["result_ref"]], "row": {"position": 0}},
                        {"kind": "value", "result_refs": [refs["top"]], "row": {"object_ref": largest}}],
                       [{"form": "value", "about": [refs["least"]], "quantity": "Capacity total"},
                        {"form": "value", "about": [largest], "quantity": "Capacity total"}])

    second, _model = turn("what is the capacity of pool0, and of the smallest one?",
                          [_read("asc", 1, carried=True), answer])
    assert _claims(second) == [("value", [refs["least"]]), ("value", [largest])]


def test_the_rest_of_an_earlier_list_paged_now_stays_beside_the_smallest(turn, pools):
    pools.more(16).newest()
    refs: dict[str, str] = {}

    def listing(request: dict[str, Any]) -> dict[str, Any]:
        refs.update(all=made(request), all_set=made(request, "selection_ref"))
        return compose([{"kind": "count", "result_refs": [refs["all"]]}],
                       [{"form": "which", "about": [refs["all_set"]], "quantity": "total capacity"}])

    first, _model = turn("List all storage pools with their total capacity", [
        tool_calls(("capabilities", {"scope": POOLS, "query": "capacity"})),
        tool_calls(("read_metrics", {"subject": {"scope": POOLS}, "measure_ref": "m_1", "period": LATEST})),
        listing])
    assert [block["type"] for block in first["blocks"]] == ["table"]
    pools.newest({"direction": "asc", "limit": 1})

    def answer(request: dict[str, Any]) -> dict[str, Any]:
        least = json.loads(request["messages"][-1]["content"])["refs_out"]
        refs["least"] = least["object_refs"][0]["ref"]
        return compose([{"kind": "count", "result_refs": [refs["all"]]},
                        {"kind": "value", "result_refs": [least["result_ref"]], "row": {"position": 0}}],
                       [{"form": "which", "about": [refs["all_set"]], "quantity": "total capacity"},
                        {"form": "value", "about": [refs["least"]], "quantity": "Capacity total"}])

    second, _model = turn("show the rest, and which one is the smallest?", [
        tool_calls(("read_result", {"result_ref": refs["all"], "paging": {"offset": 20, "page_size": 20}})),
        _read("asc", 1, carried=True), answer])
    assert [claim["kind"] for claim in second["claims"]] == ["count", "value"]
