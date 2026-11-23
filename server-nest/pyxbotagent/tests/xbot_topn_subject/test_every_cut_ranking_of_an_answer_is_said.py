"""Every cut ranking of one answer is said, and none of them narrows what "them" means."""

from __future__ import annotations

from typing import Any

from pyxbotagent.agent import prompt
from pyxbotagent.core.refs import Subject
from pyxbotagent.core.threads import working_state

from .test_the_ranked_whole_beside_the_rows_shown import (READ, SCOPE, TOP, TOP3, VMS, answered, count, ranking,
                                                           result, said, selection)

CPU = {**READ, "ordering": TOP3}
MEMORY = {**READ, "measure_ref": "m_2", "ordering": TOP3}
BY_MEMORY = ["o_4", "o_5", "o_6"]


def _lines(text: str) -> list[str]:
    return [line for line in text.splitlines() if line.startswith("- Ranking:")]


def _cpu_top(extra: list[dict[str, Any]], results: list[Any], selections: list[Any]) -> tuple[Any, str]:
    top = selection("s_1", "read_metrics", CPU, [1, 2, 3], "r_1")
    held = [top, *selections]
    records = [said(1, "Top 3 VMs by CPU"), answered(1, [ranking("r_1", TOP, "s_1", 10), *extra])]
    state = working_state(records, turn_seq=2, objects=VMS, selections=held,
                          results=[result("r_1", "read_metrics", CPU, Subject(scope=SCOPE), 3), *results])
    return state, prompt.working_state_text(state, objects=VMS, selections=held)


def test_two_cut_rankings_of_one_answer_are_both_said_and_neither_narrows_them():
    memory = selection("s_2", "read_metrics", MEMORY, [4, 5, 6], "r_2")
    state, text = _cpu_top([ranking("r_2", BY_MEMORY, "s_2", 10)],
                           [result("r_2", "read_metrics", MEMORY, Subject(scope=SCOPE), 3)], [memory])
    assert [one.result_ref for one in state.ranked] == ["r_1", "r_2"]
    first, second = _lines(text)
    assert "that r_1 ranked" in first and "that r_2 ranked" in second
    assert "mean only" not in text


def test_counterpart_a_value_of_another_object_beside_a_ranking_keeps_its_line_and_narrows_nothing():
    other = selection("s_2", "read_metrics", READ, [9], "r_2")
    value = {"kind": "value", "subject": {"object_refs": ["o_9"], "selection_ref": None},
             "source": {"result_refs": ["r_2"]}, "verification": {"passed": True}, "text": "CPU of app-09."}
    state, text = _cpu_top([value], [result("r_2", "read_metrics", READ, Subject(object_refs=["o_9"]), 1)], [other])
    [line] = _lines(text)
    assert "the first 3 of the 10 that r_1 ranked" in line
    assert '"them"' not in line and [one.result_ref for one in state.ranked] == ["r_1"]


def test_counterpart_a_ranking_that_showed_all_it_ranked_gets_no_line_beside_a_cut_one():
    memory = selection("s_2", "read_metrics", MEMORY, [7, 8, 9], "r_2")
    state, text = _cpu_top([ranking("r_2", ["o_7", "o_8", "o_9"], "s_2", 3)],
                           [result("r_2", "read_metrics", MEMORY, Subject(scope=SCOPE), 3)], [memory])
    [line] = _lines(text)
    assert "that r_1 ranked" in line and '"them"' not in line


def test_a_count_of_the_whole_beside_its_ranking_keeps_the_ranking_line_and_narrows_nothing():
    listed = selection("s_1", "list_objects", {"scope": SCOPE}, list(range(1, 11)), "r_1")
    ranked_args = {"subject": {"selection_ref": "s_1"}, "measure_ref": "m_1", "period": {"kind": "latest"},
                   "ordering": TOP3}
    top = selection("s_2", "read_metrics", ranked_args, [1, 2, 3], "r_2", derived=["s_1"])
    results = [result("r_1", "list_objects", {"scope": SCOPE}, Subject(scope=SCOPE), 10),
               result("r_2", "read_metrics", ranked_args, Subject(selection_ref="s_1"), 3)]
    records = [said(1, "How many VMs, and the top 3 by CPU?"),
               answered(1, [count("r_1", "s_1"), ranking("r_2", TOP, "s_2", 10)])]
    state = working_state(records, turn_seq=2, objects=VMS, selections=[listed, top], results=results)
    text = prompt.working_state_text(state, objects=VMS, selections=[listed, top])
    [line] = _lines(text)
    assert line.endswith("is taken from all 10: read s_1, which holds them all, or make that call again with its "
                         "direction or limit changed.")
    assert "mean only" not in text
