"""A count whose table showed every row of the whole beside a top 3: "them" is never narrowed to the 3 alone."""

from __future__ import annotations

from pyxbotagent.adapters.scripted import tool_calls

from .conftest import DATABASES, DATABASES_DOOR, LATEST, SIZE, compose, working_state


def test_them_after_a_count_table_of_all_13_and_a_top_3_is_not_the_3_alone(turn, estate):
    estate.newest(estate.databases, SIZE, DATABASES_DOOR)
    estate.newest(estate.databases, SIZE, DATABASES_DOOR, ordering={"direction": "desc", "limit": 3})
    first, _ = turn("How many PostgreSQL databases are there, and the top 3 by size?", [
        tool_calls(("capabilities", {"scope": DATABASES, "query": "size"})),
        tool_calls(("read_metrics", {"subject": {"scope": DATABASES}, "measure_ref": "m_1", "period": LATEST})),
        tool_calls(("read_metrics", {"subject": {"scope": DATABASES}, "measure_ref": "m_1", "period": LATEST,
                                     "ordering": {"direction": "desc", "limit": 3}})),
        compose({"kind": "count", "result_refs": ["r_1"]}, {"kind": "ranking", "result_refs": ["r_2"], "top_n": 3}),
    ])
    drawn = {block["config"]["data_ref"]["ref"]: len(block["config"].get("rows_inline") or [])
             for block in first["blocks"] if block["type"] == "table"}
    # the answer showed two lists: all 13 databases and the top 3
    assert drawn == {"r_1": 13, "r_2": 3}, drawn
    _, model = turn("show them in a table", [compose({"kind": "ranking", "result_refs": ["r_2"], "top_n": 3})])
    working = working_state(model)
    assert '"them", "those", "their ..." mean only the 3 shown' not in working
