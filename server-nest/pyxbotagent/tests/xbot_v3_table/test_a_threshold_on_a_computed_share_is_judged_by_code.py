"""A threshold on a share of two read columns is judged by code over every member, never by the model."""

from __future__ import annotations

from typing import Any

from pyxbotagent.adapters.scripted import tool_calls

from .conftest import LAST_WEEK, Estate, call_with

LAMBDAS = {"class": "cloud", "platform": "aws", "kind": "lambda"}
#: Item, name, average errors, invocations, throttles and duration in ms of six functions over a week.
FUNCTIONS = [("fn-api", "api-handler", 7.8, 1000.0, 2.0, 120.0),
             ("fn-auth", "auth-verifier", 2.6, 400.0, 1.0, 98.0),
             ("fn-cron", "cron-scheduler", 1.0, 120.0, 0.5, 165.0),
             ("fn-data", "data-processor", 6.4, 800.0, 3.0, 140.0),
             ("fn-image", "image-resizer", 2.1, 300.0, 1.5, 110.0),
             ("fn-notify", "notification-sender", 1.5, 200.0, 0.2, 101.0)]
METRICS = (("Errors", "count"), ("Throttles", "count"), ("Duration", "ms"), ("Invocations", "count"))


def _estate(ng, functions=FUNCTIONS) -> Estate:
    values = {"Errors": 2, "Invocations": 3, "Throttles": 4, "Duration": 5}
    estate = Estate(ng, class_="cloud", platform="aws", kind="lambda",
                    members=[(one[0], one[1], "aws-account") for one in functions],
                    metrics={key: (key, unit, {one[0]: one[values[key]] for one in functions})
                             for key, unit in METRICS},
                    labels=("Cloud", "Amazon Web Services", "Lambda"))
    # the replayed listing names the functions by class and kind alone
    ng.add("POST", "architecture/items", body={"subject": {"class": "cloud", "subsystem": "lambda"}, "page": 1,
                                               "limit": 1000},
           response={"count": len(functions), "items": [estate.item(one) for one in estate.members], "page": 1,
                     "limit": 1000})
    estate.table()
    return estate


def _steps(refs: dict[str, str], *, compose) -> list[Any]:
    """The replayed reads in their order, then the table over them and the drafts over that table."""
    def keep(name: str, answer: dict[str, Any]) -> None:
        refs[name] = (answer["refs_out"]["measure_refs"][0]["ref"] if name.startswith("m")
                      else answer["refs_out"]["selection_ref"])

    def table(extra: dict[str, Any]) -> dict[str, Any]:
        return {"selection_ref": refs["s"], "columns": [[refs["m1"]], [refs["m2"]], [refs["m3"]], [refs["m4"]]],
                "period": LAST_WEEK, "values": "avg",
                "derived": [{"op": "percent_of", "a": "column_1", "b": "column_4"}], **extra}

    def first_table(answer: dict[str, Any]) -> dict[str, Any]:
        keep("m4", answer)
        return table({"order_by": {"column": "derived_1", "direction": "desc", "limit": 6}})

    def second_table(answer: dict[str, Any]) -> dict[str, Any]:
        refs["r1"] = answer["refs_out"]["result_ref"]
        return table({"filter": [{"column": "derived_1", "op": "gt", "value": 5, "unit": "%"}]})

    return [
        tool_calls(("list_objects", {"scope": {"class": "cloud", "kind": "lambda"}, "count_only": False})),
        call_with("capabilities", lambda answer: (keep("s", answer), {
            "scope": LAMBDAS, "kind_of": "metrics", "query": "error"})[1]),
        call_with("capabilities", lambda answer: (keep("m1", answer), {
            "scope": LAMBDAS, "kind_of": "metrics", "query": "throttle"})[1]),
        call_with("capabilities", lambda answer: (keep("m2", answer), {
            "scope": LAMBDAS, "kind_of": "metrics", "query": "duration"})[1]),
        call_with("capabilities", lambda answer: (keep("m3", answer), {
            "scope": LAMBDAS, "kind_of": "metrics", "query": "invocation"})[1]),
        call_with("read_table", first_table),
        call_with("read_table", second_table),
        call_with("compose_answer", lambda answer: compose(refs, answer["refs_out"]["result_ref"])),
    ]


def _drafts(refs: dict[str, str], filtered: str) -> dict[str, Any]:
    return {"claims": [{"kind": "ranking", "result_refs": [refs["r1"]], "top_n": 6},
                       {"kind": "count", "result_refs": [filtered]}],
            "asked": [{"form": "which", "about": [refs["s"]], "quantity": "functions with errors above 5 % of "
                                                                          "invocations"}],
            "language": "en"}


SENTENCE = ("I want to know which of our functions fail or time out: show errors, throttles and average duration per "
            "function for the last 7 days, and flag the ones where errors exceed 5 percent of invocations")


def test_the_night_runs_question_flags_no_function_when_none_passes_five_percent(fake_ng, turn):
    _estate(fake_ng)
    refs: dict[str, str] = {}
    message, _model = turn(SENTENCE, _steps(refs, compose=_drafts))
    kinds = {claim["kind"]: claim for claim in message["claims"]}
    assert set(kinds) == {"ranking", "none_passed"}, message["claims"]
    assert all(claim["verification"]["passed"] for claim in message["claims"]), message["claims"]
    ranking = kinds["ranking"]["text"]
    order = ["cron-scheduler", "data-processor", "api-handler", "notification-sender", "image-resizer",
             "auth-verifier"]
    assert [ranking.index(name) for name in order] == sorted(ranking.index(name) for name in order)
    assert "1. cron-scheduler 0.83 %" in ranking and "Errors as % of avg Invocations" in ranking
    assert kinds["none_passed"]["text"].startswith("None of the 6") and "above 5 %" in kinds["none_passed"]["text"]


def test_a_function_above_five_percent_is_the_one_the_filter_keeps(fake_ng, turn):
    functions = [*FUNCTIONS[:5], ("fn-notify", "notification-sender", 11.0, 200.0, 0.2, 101.0)]
    _estate(fake_ng, functions)
    refs: dict[str, str] = {}
    message, _model = turn(SENTENCE, _steps(refs, compose=_drafts))
    kinds = {claim["kind"]: claim for claim in message["claims"]}
    assert set(kinds) == {"ranking", "count"}, message["claims"]
    assert kinds["count"]["count"] == 1 and kinds["count"]["text"].startswith("1 of the 6"), kinds["count"]
    block = next(one for one in message["blocks"] if kinds["count"]["id"] in one["claim_ids"])
    assert [row[0]["text"] for row in block["config"]["rows_inline"]] == ["notification-sender"]
    # every share was computed, so no evidence column goes out with it
    keys = [column["key"] for column in block["config"]["columns"]]
    assert keys[-1] == "derived_1" and not [key for key in keys if key.endswith("_evidence")]
    assert kinds["ranking"]["text"].startswith("Top 6") and "1. notification-sender 5.5 %" in kinds["ranking"]["text"]
