"""An answer with two cut rankings: "them" is never narrowed to the rows of one of them."""

from __future__ import annotations

from typing import Any

from pyxbotagent.adapters.scripted import tool_calls

from .conftest import CAPACITY, DATABASES, DATABASES_DOOR, LATEST, POOLS, SIZE, compose, working_state


def _ranked(n: int, scope: dict[str, Any], measure: str) -> tuple[str, dict[str, Any]]:
    return "read_metrics", {"subject": {"scope": scope}, "measure_ref": measure, "period": LATEST,
                            "ordering": {"direction": "desc", "limit": n}}


def _two_rankings(turn, estate) -> dict[str, Any]:
    estate.newest(estate.databases, SIZE, DATABASES_DOOR, ordering={"direction": "desc", "limit": 3})
    estate.newest(estate.pools, CAPACITY, POOLS, ordering={"direction": "desc", "limit": 3})
    first, _ = turn("Show me the top 3 PostgreSQL databases by size and the top 3 storage pools by total capacity", [
        tool_calls(("capabilities", {"scope": DATABASES, "query": "size"})),
        tool_calls(("capabilities", {"scope": POOLS, "query": "total capacity"})),
        tool_calls(_ranked(3, DATABASES, "m_1")),
        tool_calls(_ranked(3, POOLS, "m_2")),
        compose({"kind": "ranking", "result_refs": ["r_1"], "top_n": 3},
                {"kind": "ranking", "result_refs": ["r_2"], "top_n": 3}),
    ])
    assert [claim["kind"] for claim in first["claims"]] == ["ranking", "ranking"], first["claims"]
    return first


def test_them_after_two_cut_rankings_is_not_the_rows_of_one_alone(turn, estate):
    first = _two_rankings(turn, estate)
    shown = [claim["subject"]["selection_ref"] for claim in first["claims"]]
    _, model = turn("show them in a table", [compose({"kind": "ranking", "result_refs": ["r_1"], "top_n": 3})])
    working = working_state(model)
    ranking_lines = [line for line in working.splitlines() if line.startswith("- Ranking:")]
    # the answer showed the rows of both rankings, so "them" is never said to be the rows of one of them only
    for ref in shown:
        assert f'mean only the 3 shown, {ref}.' not in working
    # a ranking the answer showed is not dropped while another one of the same answer is said
    assert len(ranking_lines) in (0, len(shown))
