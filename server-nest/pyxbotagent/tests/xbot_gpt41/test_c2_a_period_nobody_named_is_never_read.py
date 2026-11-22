"""Lukáš 11 Oct: GPT-4.1 sent "today" for "How busy is the host ng-all-tech?" and "Show the average read IOPS of the
E-series volumes", though neither the sentence nor the conversation named a period, and the person read "today so
far". A window nobody named is not read for a measure: the model is told to read now, or to ask which period when the
person asked for a statistic over one. Its words decide, never the code."""

from __future__ import annotations

from typing import Any

import pytest

from tests.conftest import *  # noqa: F401,F403
from tests.xbot_v3_table.conftest import metadata_cache  # noqa: F401
from tests.xbot_v3_table.test_code_reads_the_table_the_model_stopped_short_of import (  # noqa: F401
    gave_up, real_catalog, step, world)
from tests.xbot_v3_table.test_rankings_and_questions_hold_to_the_sentence import LAST_WEEK, eseries_twice, offered

from .test_c_a_read_without_a_period_asks_which_one import eseries_now, offer, told

TODAY = {"kind": "calendar", "calendar": "today"}
SCOPE = {"scope": {"kind": "volume", "platform": "eseries"}}


def read(period: dict[str, Any] | None, **more: Any):
    return lambda seen: {"subject": SCOPE, "measure_ref": offered(seen, "IO Read"),
                         **({"period": period} if period is not None else {}), **more}


def reads_made(lab) -> int:
    return len(lab.reads)


@pytest.mark.parametrize("sentence", ["Show the average read IOPS of the E-series volumes",
                                      "Průměrné IOPS čtení svazků E-series"])
def test_an_average_over_a_window_nobody_named_is_never_read(world, sentence):
    chat, lab = world(eseries_twice)
    _message, model = chat(sentence, [offer(), step("read_metrics", read(TODAY, values="avg"))]
                           + [gave_up("other")] * 3)
    error = told(model, 2)["error"]
    assert error["code"] == "malformed_request" and "No period was read from the sentence" in error["message"], error
    assert "ask which period" in error["message"] and "{kind: latest}" in error["message"]
    assert "send it again with words" in error["message"]  # a period the person named in any language comes first
    assert "values last" in error["message"]  # reading now drops the statistic the model put in
    assert reads_made(lab) == 0


@pytest.mark.parametrize("ordering", [None, {"direction": "desc", "limit": 10}])
def test_a_value_or_a_top_n_over_a_window_nobody_named_is_told_to_read_now(world, ordering):
    chat, lab = world(eseries_twice)
    more = {"ordering": ordering} if ordering else {}
    _message, model = chat("Which E-series volumes read the most?", [offer(), step("read_metrics", read(TODAY, **more))]
                           + [gave_up("other")] * 3)
    error = told(model, 2)["error"]
    assert "No period was read from the sentence" in error["message"] and "{kind: latest}" in error["detail"]["next_step"]
    assert "suggested_call" not in error["detail"] and reads_made(lab) == 0


def test_told_to_read_now_the_read_of_now_is_made(world):
    chat, _lab = world(eseries_now)
    _message, model = chat("Which E-series volumes read the most?", [
        offer(), step("read_metrics", read(TODAY, ordering={"direction": "desc", "limit": 10})),
        step("read_metrics", read({"kind": "latest"}, ordering={"direction": "desc", "limit": 10}))]
                           + [gave_up("other")] * 3)
    assert "error" in told(model, 2) and "error" not in told(model, 3), told(model, 3)


def test_counterexample_a_window_the_sentence_names_is_read(world):
    chat, lab = world(eseries_twice)
    _message, model = chat("Show the average read IOPS of the E-series volumes last week",
                           [offer(), step("read_metrics", read(LAST_WEEK, values="avg"))] + [gave_up("other")] * 3)
    assert "error" not in told(model, 2), told(model, 2)
    assert reads_made(lab) == 1


def test_a_period_named_in_czech_and_sent_again_with_its_words_is_read(world):
    # "dnes" is no word the period parser reads: the model is asked for the person's words, never told none was said
    chat, lab = world(eseries_twice)
    _message, model = chat("Jaké bylo dnes průměrné IOPS čtení svazků E-series?", [
        offer(), step("read_metrics", read(TODAY, values="avg")),
        step("read_metrics", read({**TODAY, "words": "dnes"}, values="avg"))] + [gave_up("other")] * 3)
    assert "send it again with words" in told(model, 2)["error"]["message"]
    assert "error" not in told(model, 3), told(model, 3)
    assert reads_made(lab) == 1


def test_counterexample_a_window_sent_with_the_persons_words_is_judged_by_them(world):
    chat, _lab = world(eseries_twice)
    _message, model = chat("Průměrné IOPS čtení svazků E-series za minulý týden", [
        offer(), step("read_metrics", read({**LAST_WEEK, "words": "za minulý týden"}, values="avg"))]
                           + [gave_up("other")] * 3)
    assert "No period was read from the sentence" not in str(told(model, 2)), told(model, 2)


def test_counterexample_a_follow_up_reads_the_conversations_window(world):
    chat, lab = world(eseries_twice)
    chat("Show the top 10 E-series volumes by read IOPS last week",
         [offer(), step("read_metrics", read(LAST_WEEK, ordering={"direction": "desc", "limit": 10}))]
         + [gave_up("other")] * 3)
    before = reads_made(lab)
    _message, model = chat("And their write IOPS?", [
        step("capabilities", {"scope": SCOPE["scope"], "query": "write iops"}),
        step("read_metrics", lambda seen: {"subject": SCOPE, "measure_ref": offered(seen, "IO Write"),
                                           "period": LAST_WEEK})] + [gave_up("other")] * 3)
    assert "error" not in told(model, 2), told(model, 2)
    assert reads_made(lab) == before + 1


def test_counterexample_now_is_read_as_sent(world):
    chat, _lab = world(eseries_now)
    _message, model = chat("Which E-series volumes read the most?", [
        offer(), step("read_metrics", read({"kind": "latest"}, ordering={"direction": "desc", "limit": 10}))]
                           + [gave_up("other")] * 3)
    assert "error" not in told(model, 2), told(model, 2)


def test_a_chart_over_a_window_nobody_named_asks_which_period(world):
    chat, _lab = world(eseries_twice)
    _message, model = chat("Show the read IOPS chart of the E-series volumes", [
        offer(), step("read_series", read(TODAY))] + [gave_up("other")] * 3)
    error = told(model, 2)["error"]
    assert "reads over a period, so ask which one" in error["message"], error
    assert "{kind: latest}" not in error["message"]


# review 11 Oct, round one

def test_words_the_sentence_does_not_say_are_no_words(world):
    chat, lab = world(eseries_twice)
    _message, model = chat("How busy are the E-series volumes?", [
        offer(), step("read_metrics", read({**TODAY, "words": "today"}, values="avg"))] + [gave_up("other")] * 3)
    assert "No period was read from the sentence" in told(model, 2)["error"]["message"]
    assert reads_made(lab) == 0


def test_a_follow_up_after_a_read_of_now_reads_no_window_nobody_named(world):
    chat, lab = world(eseries_now)
    chat("Which E-series volumes read the most?", [
        offer(), step("read_metrics", read({"kind": "latest"}, ordering={"direction": "desc", "limit": 10}))]
         + [gave_up("other")] * 3)
    before = reads_made(lab)
    _message, model = chat("And their write IOPS?", [
        step("capabilities", {"scope": SCOPE["scope"], "query": "write iops"}),
        step("read_metrics", lambda seen: {"subject": SCOPE, "measure_ref": offered(seen, "IO Write"),
                                           "period": TODAY})] + [gave_up("other")] * 3)
    assert "No period was read from the sentence" in told(model, 2)["error"]["message"]
    assert reads_made(lab) == before


def test_the_same_call_sent_again_is_not_run_again_even_with_no_room_left(world):
    chat, lab = world(eseries_twice)
    message, model = chat("Show the average read IOPS of the E-series volumes",
                          [offer()] + [step("read_metrics", read(TODAY, values="avg"))] * 7)
    errors = [told(model, at)["error"] for at in range(2, len(model.requests))]
    assert errors and all("No period was read from the sentence" in one["message"] for one in errors)
    assert any(step["summary"].startswith("read_metrics not run again") for step in message["trace"]), \
        [step["summary"] for step in message["trace"]]
    assert reads_made(lab) == 0


@pytest.mark.parametrize("more", [{"compare_period": {"kind": "previous"}},
                                  {"ordering": {"by": "change", "direction": "desc", "limit": 5}}])
def test_a_read_over_two_windows_or_a_change_is_told_to_ask_never_to_read_now(world, more):
    chat, _lab = world(eseries_twice)
    _message, model = chat("Which E-series volumes changed the most?", [
        offer(), step("read_metrics", read(TODAY, **more))] + [gave_up("other")] * 3)
    error = told(model, 2)["error"]
    assert "reads over a period, so ask which one" in error["message"] and "{kind: latest}" not in error["message"]


def test_a_table_over_a_window_nobody_named_is_told_to_read_now(world):
    chat, lab = world(eseries_twice)
    _message, model = chat("Show a table of read IOPS of the E-series volumes", [
        offer(), step("read_table", lambda seen: {"scope": SCOPE["scope"], "columns": [[offered(seen, "IO Read")]],
                                                  "period": TODAY, "values": "avg"})] + [gave_up("other")] * 3)
    error = told(model, 2)["error"]
    assert "No period was read from the sentence" in error["message"] and "{kind: latest}, values last" in error["message"]
    assert reads_made(lab) == 0


def test_the_trained_form_takes_no_words_so_its_reads_are_never_guarded():
    # trained-v1 cannot send the person's words: the loop guards only tools whose offered period takes them
    from pyxbotagent.agent import trained_prompt
    from pyxbotagent.agent.loop import _takes_words
    from pyxbotagent.agent.prompt import tool_schemas
    from pyxbotagent.agent.runner import default_registry

    names = ["read_metrics", "read_series", "distribution"]
    trained = {one["name"]: one.get("parameters") for one in trained_prompt.tools(names)}
    full = {one["name"]: one.get("parameters") for one in tool_schemas(default_registry(), names)}
    assert not any(_takes_words(schema["properties"]["period"]) for schema in trained.values())
    assert all(_takes_words(schema["properties"]["period"]) for schema in full.values())


# review 11 Oct, round two

def test_a_call_refused_before_the_put_right_round_is_not_run_there_either(world):
    chat, lab = world(eseries_twice)
    message, _model = chat("Show the average read IOPS of the E-series volumes", [
        offer(), step("read_metrics", read(TODAY, values="avg")),
        step("compose_answer", {"claims": [{"kind": "value", "result_refs": ["r_99"]}], "language": "en"}),
        step("read_metrics", read(TODAY, values="avg"))] + [gave_up("other")] * 4)
    assert any(one["summary"].startswith("read_metrics not run again") for one in message["trace"]), \
        [one["summary"] for one in message["trace"]]
    assert reads_made(lab) == 0


def test_code_never_reads_a_window_for_a_sentence_naming_none():
    from pyxbotagent.agent.code_read import NotMade, _period
    from pyxbotagent.core.period import TurnWindow

    with pytest.raises(NotMade):
        _period(TurnWindow("Show me a table of all storage volumes from SIM - eseries and Compellent, including "
                           "read IOPS and write latency. Sort by write latency."))
    assert _period(TurnWindow("Show me a table of all storage volumes from SIM - eseries last week"))["kind"]


@pytest.mark.parametrize("period", [{"words": "now"}, {"kind": "calendar"}, {"kind": "nonsense", "words": "today"}])
def test_a_malformed_period_is_the_tools_to_refuse_and_never_ends_the_turn(world, period):
    # live 11 Oct: a period without its kind ended "How busy is the host ng-all-tech?" with "This turn failed"
    chat, _lab = world(eseries_twice)
    message, model = chat("How busy are the E-series volumes?", [
        offer(), step("read_metrics", read(period, values="avg"))] + [gave_up("other")] * 3)
    assert "error" in told(model, 2) and "No period was read from the sentence" not in str(told(model, 2))
    assert message.get("error") is None, message.get("error")


@pytest.mark.parametrize("sentence, name, args", [
    ("Show a table of read IOPS of the E-series volumes", "read_table", {"columns": 5, "values": "last"}),
    ("Show read IOPS of the E-series volumes last week", "read_metrics",
     {"ordering": "desc", "compare_period": {"kind": "previous"}, "period": {**LAST_WEEK, "words": "last week"}}),
])
def test_arguments_of_the_wrong_shape_are_the_tools_to_refuse_and_never_end_the_turn(world, sentence, name, args):
    # review 11 Oct: these crashed the turn in the period checks beside the guard
    chat, _lab = world(eseries_twice)
    message, model = chat(sentence, [
        offer(), step(name, lambda seen: {"subject": SCOPE, "measure_ref": offered(seen, "IO Read"), **args}
                      if name == "read_metrics" else {"scope": SCOPE["scope"], **args})] + [gave_up("other")] * 3)
    assert "error" in told(model, 2) and message.get("error") is None, (told(model, 2), message.get("error"))
