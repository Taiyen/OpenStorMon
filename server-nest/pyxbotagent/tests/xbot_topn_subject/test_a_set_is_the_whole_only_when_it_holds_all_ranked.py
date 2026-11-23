"""A set is said to hold all a ranking ranked only when it holds every one of them."""

from __future__ import annotations

from typing import Any

from pyxbotagent.adapters.scripted import tool_calls

from .conftest import DATABASES, DATABASES_DOOR, LATEST, SIZE, compose, refused, texts, working_state


def _ranked(n: int, direction: str = "desc", **more: Any) -> tuple[str, dict[str, Any]]:
    return "read_metrics", {"subject": {"scope": DATABASES}, "measure_ref": "m_1", "period": LATEST,
                            "ordering": {"direction": direction, "limit": n}, **more}


def _ranking_line(working: str) -> str:
    return next(line for line in working.splitlines() if line.startswith("- Ranking:"))


def _top3_then_top5(turn, estate) -> None:
    estate.newest(estate.databases, SIZE, DATABASES_DOOR, ordering={"direction": "desc", "limit": 3})
    turn("Show me the top 3 PostgreSQL databases by size", [
        tool_calls(("capabilities", {"scope": DATABASES, "query": "size"})),
        tool_calls(_ranked(3)),
        compose({"kind": "ranking", "result_refs": ["r_1"], "top_n": 3}),
    ])
    estate.newest(estate.databases, SIZE, DATABASES_DOOR, ordering={"direction": "desc", "limit": 5})
    turn("and the top 5?", [tool_calls(_ranked(5, carried=True)),
                            compose({"kind": "ranking", "result_refs": ["r_2"], "top_n": 5})])


def test_a_top_5_after_a_top_3_does_not_take_the_top_3_for_all_13(turn, estate):
    _top3_then_top5(turn, estate)
    _, model = turn("and the smallest one?", [compose({"kind": "ranking", "result_refs": ["r_2"], "top_n": 5})])
    line = _ranking_line(working_state(model))
    assert "the first 5 of the 13" in line
    # s_1 is the top 3 of turn 1, not the 13
    assert "read s_1, which holds them all" not in line
    assert "is taken from all 13: make that call again with its direction or limit changed." in line


def test_counterpart_the_smallest_after_a_top_3_and_a_top_5_is_answered_by_the_ranking_call_again(turn, estate):
    _top3_then_top5(turn, estate)
    estate.newest(estate.databases, SIZE, DATABASES_DOOR, ordering={"direction": "asc", "limit": 1})
    third, _ = turn("and the smallest one?", [tool_calls(_ranked(1, "asc", carried=True)),
                                              compose({"kind": "value", "result_refs": ["r_3"]})])
    assert refused(third) == []
    [said] = texts(third)
    assert "config_store" in said and "977 MiB" in said


def test_a_top_3_drafted_from_a_top_10_read_does_not_take_the_10_for_all_13(turn, estate):
    estate.newest(estate.databases, SIZE, DATABASES_DOOR, ordering={"direction": "desc", "limit": 10})
    turn("Show me the top 3 PostgreSQL databases by size", [
        tool_calls(("capabilities", {"scope": DATABASES, "query": "size"})),
        tool_calls(_ranked(10)),
        compose({"kind": "ranking", "result_refs": ["r_1"], "top_n": 3}),
    ])
    _, model = turn("and the smallest one?", [compose({"kind": "ranking", "result_refs": ["r_1"], "top_n": 3})])
    line = _ranking_line(working_state(model))
    assert "the first 3 of the 13" in line
    # s_1 holds the 10 the read kept, not the 13
    assert "read s_1, which holds them all" not in line
    assert line.endswith("is taken from all 13: make that call again with its direction or limit changed.")


def test_counterpart_a_top_3_drafted_from_a_read_whose_limit_kept_all_13_takes_that_read_as_the_whole(turn, estate):
    estate.newest(estate.databases, SIZE, DATABASES_DOOR, ordering={"direction": "desc", "limit": 20})
    turn("Show me the top 3 PostgreSQL databases by size", [
        tool_calls(("capabilities", {"scope": DATABASES, "query": "size"})),
        tool_calls(_ranked(20)),
        compose({"kind": "ranking", "result_refs": ["r_1"], "top_n": 3}),
    ])
    _, model = turn("and the smallest one?", [compose({"kind": "ranking", "result_refs": ["r_1"], "top_n": 3})])
    line = _ranking_line(working_state(model))
    assert "the first 3 of the 13" in line and "read s_1, which holds them all" in line
