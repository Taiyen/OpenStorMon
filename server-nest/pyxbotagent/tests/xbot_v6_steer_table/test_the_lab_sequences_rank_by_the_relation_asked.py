"""The .40 call sequences replayed: a sort by a property named by its column number, and a ranking over two
reads sent to one table that orders by the computed share named by its number; a number two columns could answer
to is asked again, never read as one of them."""

from __future__ import annotations

import json
from typing import Any

from pyxbotagent.adapters.scripted import tool_calls

from tests.xbot_v3_table.conftest import LAST_WEEK, Estate, call_with, last_answer
from tests.xbot_v3_table.test_rows_are_ordered_over_the_whole_selection import VMS, _vms

GB = 1_000_000_000
#: SQL Server databases, listed by available space, lowest first: the share of it in their size orders them apart.
DATABASES = [("db-a", "orders", "sql01", 50, 950), ("db-b", "hr", "sql01", 80, 120),
             ("db-c", "crm", "sql02", 100, 300), ("db-d", "logs", "sql02", 200, 1800)]
SQL = {"platform": "sqlserver", "kind": "db"}
SHARE = [{"op": "sum", "a": "column_1", "b": "column_2"}, {"op": "percent_of", "a": "column_1", "b": "derived_1"}]
TOLD = "A ranking draft ranks the rows of one read by one measure"


def _databases(ng) -> Estate:
    return Estate(ng, class_="database", platform="sqlserver", kind="db", members=[one[:3] for one in DATABASES],
                  metrics={"available": ("Available", "bytes", {one[0]: one[3] * GB for one in DATABASES}),
                           "used": ("Used", "bytes", {one[0]: one[4] * GB for one in DATABASES})},
                  labels=("Database", "Microsoft SQL Server", "Instance"))


def _ref(answer: dict[str, Any], key: str) -> str:
    return answer.get("refs_out", {}).get(key) or "r_none"


def _replies(model) -> list[dict[str, Any]]:
    return [json.loads(one["content"]) for one in model.requests[-1]["messages"] if one["role"] == "tool"]


def _ranking(message: dict[str, Any]) -> dict[str, Any]:
    ranking = [claim for claim in message["claims"] if claim["kind"] == "ranking"]
    assert ranking and ranking[0]["verification"]["passed"], (message["claims"], message["trace"])
    return ranking[0]


def test_oVirt_vms_by_configured_memory_ordered_by_the_column_named_1(fake_ng, turn):
    # virt-other-2593 (turn c01bfea8): the second read_table, order_by {column: 1}, was refused for the number
    _vms(fake_ng, 3, memory={"vm-00": 9, "vm-01": 100, "vm-02": 16}).table()
    refs: dict[str, str] = {}
    steps = [
        tool_calls(("list_objects", {"scope": VMS})),
        call_with("capabilities", lambda answer: (refs.update(set=_ref(answer, "selection_ref")),
                                                  {"scope": VMS, "query": "memory"})[1]),
        call_with("read_table", lambda answer: (refs.update(memory=answer["refs_out"]["measure_refs"][0]["ref"]), {
            "selection_ref": refs["set"], "columns": [[{"ref": refs["memory"]}]], "period": LAST_WEEK,
            "values": "avg", "order_by": {"column": 1, "direction": "desc", "limit": 100}})[1]),
        lambda request: tool_calls(("read_table", {
            "selection_ref": refs["set"], "columns": [[refs["memory"]]], "period": LAST_WEEK, "values": "avg",
            "order_by": {"column": 1, "direction": "desc", "limit": 100}})),
        call_with("compose_answer", lambda answer: {
            "claims": [{"kind": "ranking", "result_refs": [_ref(answer, "result_ref")]}], "language": "en"}),
    ]
    message, _model = turn("VMs ordered by configured memory, biggest first", steps)
    text = _ranking(message)["text"]
    assert text.index("vm01") < text.index("vm02") < text.index("vm00")


def test_sql_databases_by_available_space_relative_to_their_size_lowest_first(fake_ng, turn):
    # the .40 turns f08acccd and 4067edc9 read Available and Used apart; the refusal suggests one table
    estate = _databases(fake_ng)
    estate.ranked("available", direction="asc", limit=14)
    estate.measured("used")
    estate.table()
    refs: dict[str, str] = {}
    asked = lambda: [{"form": "which", "about": [refs["set"]],  # noqa: E731
                      "quantity": "available space relative to size"}]
    steps = [
        tool_calls(("capabilities", {"scope": SQL, "query": "available"})),
        call_with("capabilities", lambda answer: (refs.update(available=answer["refs_out"]["measure_refs"][0]["ref"]),
                                                  {"scope": SQL, "query": "used"})[1]),
        call_with("read_metrics", lambda answer: (refs.update(used=answer["refs_out"]["measure_refs"][0]["ref"]), {
            "subject": {"scope": SQL}, "measure_ref": refs["available"], "period": LAST_WEEK,
            "ordering": {"direction": "asc", "limit": 14}})[1]),
        call_with("read_metrics", lambda answer: (refs.update(set=answer["refs_out"]["selection_ref"],
                                                              first=answer["refs_out"]["result_ref"]), {
            "subject": {"scope": SQL}, "measure_ref": refs["used"], "period": LAST_WEEK})[1]),
        call_with("compose_answer", lambda answer: (refs.update(second=answer["refs_out"]["result_ref"]), {
            "claims": [{"kind": "ranking", "result_refs": [refs["first"], refs["second"]]}],
            "asked": asked(), "language": "en"})[1]),
        # the suggested call followed, the share computed and the order named by its number: derived_2 is the 4th
        lambda request: tool_calls(("read_table", {
            **last_answer(request)["error"]["detail"]["suggested_call"]["arguments"], "derived": SHARE,
            "order_by": {"column": 4, "direction": "asc", "limit": 14}})),
        call_with("compose_answer", lambda answer: {
            "claims": [{"kind": "ranking", "result_refs": [_ref(answer, "result_ref")], "top_n": 4}],
            "asked": asked(), "language": "en"}),
    ]
    message, model = turn("which sql server databases had the least available space relative to their size in the last week?",
                          steps)
    told = [step for step in message["trace"] if step["tool"] == "compose_answer" and TOLD in step["summary"]]
    assert len(told) == 1, message["trace"]
    table = [reply for reply in _replies(model) if reply.get("tool") == "read_table"]
    assert table and table[-1]["summary"]["ordered_by"]["column"] == "derived_2", _replies(model)
    text = _ranking(message)["text"]
    # 5 %, 10 %, 25 %, 40 %: by available space alone hr would come second
    assert text.index("orders") < text.index("logs") < text.index("crm") < text.index("hr"), text


def test_pools_by_free_as_a_percent_of_total_ask_again_for_a_number_two_columns_answer_to(fake_ng, turn):
    # q20-1 (turn 35213d58) with its columns put right: order_by {column: 1} may be Free or Total
    pools = [("pool-a", "pool_a", "array-1"), ("pool-b", "pool_b", "array-1"), ("pool-c", "pool_c", "array-2")]
    estate = Estate(fake_ng, class_="storage", platform="3par", kind="pool", members=pools,
                    metrics={"capacity_free": ("Free", "bytes", {"pool-a": 30 * GB, "pool-b": 10 * GB,
                                                                "pool-c": 50 * GB}),
                             "capacity_total": ("Total", "bytes", {"pool-a": 100 * GB, "pool-b": 20 * GB,
                                                                  "pool-c": 1000 * GB})},
                    labels=("Storage", "HPE 3PAR", "Pool"))
    estate.table()
    scope = {"class": "storage", "platform": "3par", "kind": "pool"}
    refs: dict[str, str] = {}

    def table(order: Any) -> Any:
        return lambda request: tool_calls(("read_table", {
            "selection_ref": refs["set"], "columns": [[refs["capacity_free"]], [refs["capacity_total"]]],
            "period": LAST_WEEK, "values": "avg", "derived": [{"op": "percent_of", "a": "column_1", "b": "column_2"}],
            "order_by": {"column": order, "direction": "asc", "limit": 3}}))

    steps = [
        tool_calls(("list_objects", {"scope": scope})),
        call_with("capabilities", lambda answer: (refs.update(set=_ref(answer, "selection_ref")),
                                                  {"scope": scope})[1]),
        lambda request: (refs.update({one["key"]: one["ref"] for one in last_answer(request)["refs_out"]
                                     ["measure_refs"]}), table(1)(request))[1],
        table("derived_1"),
        call_with("compose_answer", lambda answer: {
            "claims": [{"kind": "ranking", "result_refs": [_ref(answer, "result_ref")]}], "language": "en"}),
    ]
    # the week's averages are read, so the sentence names no lowest sample ("lowest first" would ask for one)
    message, model = turn("list the storage pools with their free capacity as a percent of total in the last week, ascending",
                          steps)
    refusals = [reply["error"] for reply in _replies(model) if reply.get("tool") == "read_table" and "error" in reply]
    assert len(refusals) == 1 and "names column_1 or column_2" in refusals[0]["message"], refusals
    text = _ranking(message)["text"]
    # 5 %, 30 %, 50 %: by Free alone pool_b would come first and pool_c last
    assert text.index("pool_c") < text.index("pool_a") < text.index("pool_b"), text
