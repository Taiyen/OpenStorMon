"""After a top N the subject is the ranked whole with its recipe; the N rows shown are a view of it."""

from __future__ import annotations

from typing import Any

from pyxbotagent.adapters.scripted import tool_calls

from .conftest import (CAPACITY, DATABASES, DATABASES_DOOR, LATEST, POOLS, SIZE, compose, czech, ranking_lines,
                       refused, texts, working_state)

SIZE_CALL = ('read_metrics {"subject": {"scope": {"kind": "db", "platform": "postgres"}}, "measure_ref": "m_1", '
             '"period": {"kind": "latest"}, "ordering": {"direction": "desc", "limit": %d}}')
POOLS_CALL = ('read_metrics {"subject": {"scope": {"class": "storage", "kind": "pool"}}, "measure_ref": "m_1", '
              '"period": {"kind": "latest"}, "ordering": {"direction": "desc", "limit": 5}}')


def _ranked(n: int, scope: dict[str, Any], **more: Any) -> tuple[str, dict[str, Any]]:
    return "read_metrics", {"subject": {"scope": scope}, "measure_ref": "m_1", "period": LATEST,
                            "ordering": {"direction": "desc", "limit": n}, **more}


def _top5_databases(turn, estate, sentence: str = "Show me the top 5 PostgreSQL databases by size",
                    language: str = "en") -> dict[str, Any]:
    """A top 5 whose whole was read before its ordered read, so a held set of all 13 exists."""
    estate.newest(estate.databases, SIZE, DATABASES_DOOR)
    estate.newest(estate.databases, SIZE, DATABASES_DOOR, ordering={"direction": "desc", "limit": 5})
    first, _ = turn(sentence, [
        tool_calls(("capabilities", {"scope": DATABASES, "query": "size"})),
        tool_calls(("read_metrics", {"subject": {"scope": DATABASES}, "measure_ref": "m_1", "period": LATEST})),
        tool_calls(("pick_from_result", {"result_ref": "r_1", "rule": "max"})),
        tool_calls(_ranked(5, DATABASES)),
        compose({"kind": "ranking", "result_refs": ["r_3"], "top_n": 5}, language=language),
        *([czech] if language == "cs" else []),
    ])
    [ranking] = first["claims"]
    assert ranking["kind"] == "ranking" and ranking["of_total"] == 13 and len(ranking["top"]) == 5
    return first


def _smallest_database(turn, estate, sentence: str, language: str = "en") -> tuple[dict[str, Any], str]:
    """The smallest read over the whole the top 5 ranked, not over the 5 it showed."""
    estate.of_set(estate.databases, SIZE)
    second, model = turn(sentence, [
        tool_calls(("read_metrics", {"subject": {"selection_ref": "s_1"}, "measure_ref": "m_1", "period": LATEST,
                                     "carried": True})),
        tool_calls(("pick_from_result", {"result_ref": "r_4", "rule": "min"})),
        compose({"kind": "value", "result_refs": ["r_5"]}, language=language),
        *([czech] if language == "cs" else []),
    ])
    return second, working_state(model)


def test_the_smallest_after_a_top_5_of_databases_is_the_smallest_of_all_13(turn, estate):
    _top5_databases(turn, estate)
    second, working = _smallest_database(turn, estate, "and the smallest one?")
    assert refused(second) == []
    assert texts(second) == ["Size of config_store on pg-staging-01.corp.local right now: latest 977 MiB as of "
                             "Sep 24 09:55."]
    assert ranking_lines(working) == [
        f"- Ranking: the 5 shown are the first 5 of the 13 that r_3 ranked (highest latest Size first) with "
        f"{SIZE_CALL % 5}. Another place of that ranking (its other end, a place past the 5) is taken from all 13: "
        "read s_1, which holds them all, or make that call again with its direction or limit changed."]
    assert "mean only" not in working
    # the newest answer stays the subject: the ranking says what it ranked beside it
    assert "- Subject: o_1 logging (db, postgres);" in working and "s_2 (5 objects, highest last Size first)" in working


def test_a_nejmensi_after_a_czech_top_5_is_the_smallest_of_all_13(turn, estate):
    _top5_databases(turn, estate, "Ukaž mi 5 největších PostgreSQL databází podle velikosti", language="cs")
    second, working = _smallest_database(turn, estate, "a nejmenší?", language="cs")
    assert second["language"] == "cs" and refused(second) == []
    assert texts(second) == ["Size of config_store on pg-staging-01.corp.local right now: latest 977 MiB as of "
                             "Sep 24 09:55."]
    assert "- Ranking: the 5 shown are the first 5 of the 13 that r_3 ranked" in working
    assert "read s_1, which holds them all" in working


def _top5_pools(turn, estate) -> dict[str, Any]:
    """A top 5 whose whole was read first, so a held set of all 9 pools exists."""
    estate.newest(estate.pools, CAPACITY, POOLS)
    estate.newest(estate.pools, CAPACITY, POOLS, ordering={"direction": "desc", "limit": 5})
    first, _ = turn("Show me the top 5 storage pools by total capacity", [
        tool_calls(("capabilities", {"scope": POOLS, "query": "total capacity"})),
        tool_calls(("read_metrics", {"subject": {"scope": POOLS}, "measure_ref": "m_1", "period": LATEST})),
        tool_calls(("pick_from_result", {"result_ref": "r_1", "rule": "max"})),
        tool_calls(_ranked(5, POOLS)),
        compose({"kind": "ranking", "result_refs": ["r_3"], "top_n": 5}),
    ])
    [ranking] = first["claims"]
    assert ranking["of_total"] == 9 and [row["label"] for row in ranking["top"]] == [
        "pool0", "fb-prod-01", "DATA", "pool_nlsas_01", "pool_sas_01"]
    return first


def test_the_smallest_after_a_top_5_of_pools_is_read_over_every_pool_it_ranked(turn, estate):
    _top5_pools(turn, estate)
    # a set that holds its whole scope is read by that scope
    estate.newest(estate.pools, CAPACITY, POOLS, ordering={"direction": "asc", "limit": 1})
    second, model = turn("and the smallest one?", [
        tool_calls(("read_metrics", {"subject": {"selection_ref": "s_1"}, "measure_ref": "m_1", "period": LATEST,
                                     "ordering": {"direction": "asc", "limit": 1}, "carried": True})),
        compose({"kind": "value", "result_refs": ["r_4"]}),
    ])
    working = working_state(model)
    assert ranking_lines(working) == [
        f"- Ranking: the 5 shown are the first 5 of the 9 that r_3 ranked (highest latest Capacity total first) "
        f"with {POOLS_CALL}. Another place of that ranking (its other end, a place past the 5) is taken from all 9: "
        "read s_1, which holds them all, or make that call again with its direction or limit changed."]
    assert refused(second) == []
    [said] = texts(second)
    assert "aggr1_ssd" in said and "205 GiB" in said


def test_the_smallest_after_a_top_5_of_pools_some_unmeasured_is_read_again_by_the_ranking_call(turn, estate):
    # the ranking counts pools no value was read for, so the read of the measured ones holds fewer than it ranked
    unread = {"3par": 2}
    estate.newest(estate.pools, CAPACITY, POOLS, unmeasured=unread)
    estate.newest(estate.pools, CAPACITY, POOLS, ordering={"direction": "desc", "limit": 5}, unmeasured=unread)
    first, _ = turn("Show me the top 5 storage pools by total capacity", [
        tool_calls(("capabilities", {"scope": POOLS, "query": "total capacity"})),
        tool_calls(("read_metrics", {"subject": {"scope": POOLS}, "measure_ref": "m_1", "period": LATEST})),
        tool_calls(("pick_from_result", {"result_ref": "r_1", "rule": "max"})),
        tool_calls(_ranked(5, POOLS)),
        compose({"kind": "ranking", "result_refs": ["r_3"], "top_n": 5}),
    ])
    [ranking] = first["claims"]
    assert ranking["of_total"] == 11 and len(ranking["top"]) == 5
    estate.newest(estate.pools, CAPACITY, POOLS, ordering={"direction": "asc", "limit": 1}, unmeasured=unread)
    second, model = turn("and the smallest one?", [
        tool_calls(("read_metrics", {"subject": {"scope": POOLS}, "measure_ref": "m_1", "period": LATEST,
                                     "ordering": {"direction": "asc", "limit": 1}, "carried": True})),
        compose({"kind": "value", "result_refs": ["r_4"]}),
    ])
    assert ranking_lines(working_state(model)) == [
        f"- Ranking: the 5 shown are the first 5 of the 11 that r_3 ranked (highest latest Capacity total first) "
        f"with {POOLS_CALL}. Another place of that ranking (its other end, a place past the 5) is taken from all 11: "
        "make that call again with its direction or limit changed."]
    assert refused(second) == []
    [said] = texts(second)
    assert "aggr1_ssd" in said and "205 GiB" in said


def test_counterpart_the_smallest_of_those_five_stays_on_the_five_shown(turn, estate):
    # "those five" asks about the rows shown, so the read goes over their set
    _top5_pools(turn, estate)
    estate.of_set(estate.pools[:5], {"metric": ["capacity_total"]}, ordering={"direction": "asc", "limit": 1})
    second, model = turn("and the smallest of those five?", [
        tool_calls(("read_metrics", {"subject": {"selection_ref": "s_2"}, "measure_ref": "m_1", "period": LATEST,
                                     "ordering": {"direction": "asc", "limit": 1}, "carried": True})),
        compose({"kind": "value", "result_refs": ["r_4"]}),
    ])
    assert refused(second) == []
    [said] = texts(second)
    assert "pool_sas_01" in said and "160 TiB" in said
    working = working_state(model)
    # the rows shown stay the subject beside the ranking line, and nothing narrows "those" to them
    assert "s_2 (5 objects, highest last Total first) - the answer of turn 1 was about it." in working
    assert len(ranking_lines(working)) == 1 and "mean only" not in working


def _top3_databases(turn, estate) -> None:
    estate.newest(estate.databases, SIZE, DATABASES_DOOR, ordering={"direction": "desc", "limit": 3})
    turn("Show me the top 3 PostgreSQL databases by size", [
        tool_calls(("capabilities", {"scope": DATABASES, "query": "size"})),
        tool_calls(_ranked(3, DATABASES)),
        compose({"kind": "ranking", "result_refs": ["r_1"], "top_n": 3}),
    ])


def test_the_6th_after_a_top_3_is_read_again_by_the_ranking_call(turn, estate):
    _top3_databases(turn, estate)
    estate.newest(estate.databases, SIZE, DATABASES_DOOR, ordering={"direction": "desc", "limit": 6})
    second, model = turn("and the 6th?", [
        tool_calls(_ranked(6, DATABASES, carried=True)),
        tool_calls(("pick_from_result", {"result_ref": "r_2", "rule": "last"})),
        compose({"kind": "value", "result_refs": ["r_3"]}),
    ])
    working = working_state(model)
    # no set of all 13 is held, so the call that ranked them is the way to them
    assert ranking_lines(working) == [
        f"- Ranking: the 3 shown are the first 3 of the 13 that r_1 ranked (highest latest Size first) with "
        f"{SIZE_CALL % 3}. Another place of that ranking (its other end, a place past the 3) is taken from all 13: "
        "make that call again with its direction or limit changed."]
    assert refused(second) == []
    [said] = texts(second)
    assert "payments" in said and "17.4 GiB" in said


def test_counterpart_those_three_after_a_top_3_stay_on_the_three_shown(turn, estate):
    _top3_databases(turn, estate)
    estate.of_set(estate.databases[:3], SIZE)
    second, model = turn("show those three in a table", [
        tool_calls(("read_metrics", {"subject": {"selection_ref": "s_1"}, "measure_ref": "m_1", "period": LATEST,
                                     "carried": True})),
        compose({"kind": "count", "result_refs": ["r_2"]}),
    ])
    working = working_state(model)
    assert "s_1 (3 objects, highest last Size first) - the answer of turn 1 was about it." in working
    assert len(ranking_lines(working)) == 1 and "mean only" not in working
    assert refused(second) == []
    [table] = [block for block in second["blocks"] if block["type"] == "table"]
    assert [row[0]["text"] for row in table["config"]["rows_inline"]] == ["logging", "analytics_prod", "inventory"]


def test_counterpart_a_ranking_that_showed_all_it_ranked_says_no_other_place(turn, estate):
    estate.newest(estate.databases, SIZE, DATABASES_DOOR)
    estate.newest(estate.databases, SIZE, DATABASES_DOOR, ordering={"direction": "desc", "limit": 20})
    turn("Show me the top 20 PostgreSQL databases by size", [
        tool_calls(("capabilities", {"scope": DATABASES, "query": "size"})),
        tool_calls(("read_metrics", {"subject": {"scope": DATABASES}, "measure_ref": "m_1", "period": LATEST})),
        tool_calls(_ranked(20, DATABASES)),
        compose({"kind": "ranking", "result_refs": ["r_2"], "top_n": 20}),
    ])
    estate.of_set(estate.databases, SIZE, ordering={"direction": "asc", "limit": 1})
    second, model = turn("and the smallest one?", [
        tool_calls(("read_metrics", {"subject": {"selection_ref": "s_1"}, "measure_ref": "m_1", "period": LATEST,
                                     "carried": True})),
        tool_calls(("read_metrics", {"subject": {"selection_ref": "s_2"}, "measure_ref": "m_1", "period": LATEST,
                                     "ordering": {"direction": "asc", "limit": 1}, "carried": True})),
        compose({"kind": "value", "result_refs": ["r_3"]}),
    ])
    assert "- Ranking:" not in working_state(model)
    # every row was shown, so the read made along the way is still not what the question is about
    assert refused(second) == ["read_metrics refused (ambiguous_subject): No earlier answer showed the set this "
                               "would read - it was only made along the way - so this question is not taken to be "
                               "about it."]
    [said] = texts(second)
    assert "config_store on pg-staging-01.corp.local" in said


def test_counterpart_a_newer_ranking_is_the_subject_and_the_earlier_one_is_not_said(turn, estate):
    _top5_databases(turn, estate)
    estate.newest(estate.pools, CAPACITY, POOLS, ordering={"direction": "desc", "limit": 3})
    turn("and the top 3 storage pools by total capacity?", [
        tool_calls(("capabilities", {"scope": POOLS, "query": "total capacity"})),
        tool_calls(("read_metrics", {"subject": {"scope": POOLS}, "measure_ref": "m_2", "period": LATEST,
                                     "ordering": {"direction": "desc", "limit": 3}})),
        compose({"kind": "ranking", "result_refs": ["r_4"], "top_n": 3}),
    ])
    _, model = turn("and the smallest one?", [compose({"kind": "ranking", "result_refs": ["r_4"], "top_n": 3})])
    working = working_state(model)
    assert "- Ranking: the 3 shown are the first 3 of the 9 that r_4 ranked" in working
    assert "of the 13" not in working and "s_1" not in working
