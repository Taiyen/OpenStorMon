"""A measure the conversation carried into a question of the chat is read when the person answers that question,
clicked or typed, and said as taken from the question before; a refused read of the asking turn offers nothing; an
older answer's measure is no measure of the last one."""

from __future__ import annotations

import pytest

import json

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef
from tests.xbot_carried.test_the_answer_says_the_measure_it_carried import (SAID, badges, compose, first_turn,
                                                                            read_cpu, refusals, value)


def question(why: str, options: list[dict]) -> dict:
    return compose({"kind": "question", "result_refs": [],
                    "question": {"text": "", "why": why, "allow_free_text": True, "options": options}})


def clicked(message: dict, at: int) -> dict:
    claim = message["claims"][0]
    return {"question_id": claim["question_id"], "option_id": claim["options"][at]["id"]}


def test_a_click_after_the_gate_refused_the_old_measure_says_it_was_assumed(turn, store, ctx, kit):
    # review M1: the refused read of the asking turn offered the measure to the click, which read it silently
    measure = first_turn(turn, store, ctx, kit)
    asked, _model = turn("show all totals under app02", [
        tool_calls(("search_objects", {"query": "app02"})), read_cpu("o_2", measure),
        question("missing_period", [{"value": "today"}, {"value": "yesterday"}])])
    message, _model = turn("", [read_cpu("o_2", measure), compose(value("o_2", "r_3"))],
                           answer_to=clicked(asked, 1))
    assert refusals(message) == [] and message["claims"][0]["verification"]["passed"]
    assert badges(message).count(SAID) == 1


def test_a_click_on_which_object_keeps_the_measure_the_follow_up_carried(turn, store, ctx, kit):
    # review m2: "and db01?" asked which db01; the click read the CPU after one refusal
    measure = first_turn(turn, store, ctx, kit)
    asked, _model = turn("and db01?", [
        tool_calls(("search_objects", {"query": "db01"})),
        question("ambiguous_object", [{"object_ref": "o_2"}, {"object_ref": "o_3"}])])
    message, _model = turn("", [read_cpu("o_2", measure), compose(value("o_2", "r_2"))],
                           answer_to=clicked(asked, 0))
    assert refusals(message) == [] and message["claims"][0]["verification"]["passed"]
    assert badges(message).count(SAID) == 1


def test_a_period_typed_to_the_chats_question_reads_the_measure_it_asked_for(turn, store, ctx, kit):
    # review M4: the typed reply was refused and then said as not looked up again; N2: it said "Assumed" where a
    # click says nothing
    measure = kit.seed_cpu(store, ctx)
    asked, _model = turn("What was the CPU of app01?", [
        tool_calls(("search_objects", {"query": "app01"})),
        question("missing_period", [{"value": "today"}, {"value": "yesterday"}])])
    assert asked["claims"][0]["kind"] == "question"
    message, _model = turn("yesterday", [read_cpu("o_1", measure), compose(value("o_1", "r_1"))])
    assert refusals(message) == [] and message["claims"][0]["verification"]["passed"]
    assert not [text for text in badges(message) if text.startswith(("Assumed from", "Not looked up again"))]


@pytest.mark.usefixtures("chosen_windows_allowed")
def test_a_measure_typed_from_the_options_is_the_persons_own_choice(turn, store, ctx, kit):
    cpu = kit.seed_cpu(store, ctx)
    cores = store.allocate_ref(ctx, "m")
    store.put_measure_ref(ctx, MeasureRef(ref=cores, measure_kind="metric", grain=Grain(platform="vmware", kind="vm"),
                                          key="cpu_cores", unit="count", label="CPU cores", source="ng-metadata",
                                          origin=MeasureOrigin(turn_seq=1, how="capabilities")))
    turn("What was the CPU of app01 yesterday?", [
        tool_calls(("search_objects", {"query": "app01"})),
        question("missing_measure", [{"value": cpu}, {"value": cores}])])
    message, _model = turn("the CPU cores one", [read_cpu("o_1", cores), compose(value("o_1", "r_1"))])
    assert refusals(message) == [] and message["claims"][0]["verification"]["passed"]
    assert not [text for text in badges(message) if text.startswith(("Assumed from", "Not looked up again"))]


def test_an_older_answers_measure_is_not_the_last_answers(turn, store, ctx, kit):
    # review m1: two turns back is no "previous question", and the working state says so
    measure = first_turn(turn, store, ctx, kit)
    turn("and what is the weather in Prague?", [
        compose({"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported"}),
        compose({"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported"})])
    message, model = turn("and app02?", [
        tool_calls(("search_objects", {"query": "app02"})), read_cpu("o_2", measure, carried=True),
        read_cpu("o_2", measure, carried=True), compose(value("o_2", "r_2"))])
    state = next(one["content"] for one in model.requests[0]["messages"]
                 if (one["content"] or "").startswith("Working state"))
    assert "- An older answer (turn 1) read: m_1 CPU (%) on vmware vm." in state
    assert "The last answer read" not in state
    told = json.loads(model.requests[2]["messages"][-1]["content"])["error"]
    assert "keeps only a measure the last answer read" in told["detail"]["next_step"]
    assert [text for text in badges(message) if text.startswith(("Assumed from", "Not looked up again"))] == [
        "Not looked up again for this question: the measure CPU, found for an earlier one. Name the measure if you "
        "meant another."]


def test_a_typed_sentence_that_answers_no_option_says_the_option_it_reads(turn, store, ctx, kit):
    # review N1: after a measure question, a new sentence naming no option read the CPU option silently
    cpu = kit.seed_cpu(store, ctx)
    cores = store.allocate_ref(ctx, "m")
    store.put_measure_ref(ctx, MeasureRef(ref=cores, measure_kind="metric", grain=Grain(platform="vmware", kind="vm"),
                                          key="cpu_cores", unit="count", label="CPU cores", source="ng-metadata",
                                          origin=MeasureOrigin(turn_seq=1, how="capabilities")))
    turn("What were the totals of app01 yesterday?", [
        tool_calls(("search_objects", {"query": "app01"})),
        question("missing_measure", [{"value": cpu}, {"value": cores}])])
    message, _model = turn("and what about app02 last calendar week?", [
        tool_calls(("search_objects", {"query": "app02"})),
        read_cpu("o_2", cpu, period={"kind": "calendar", "calendar": "last_week"}),
        compose(value("o_2", "r_1"))])
    assert message["claims"][0]["verification"]["passed"]
    assert badges(message).count(SAID) == 1


def test_the_working_state_counts_only_reads_that_ran_as_what_the_last_answer_read():
    # review N3: a read the turn refused was said as "The last answer read", which carried then could not keep
    from pyxbotagent.agent import prompt
    from pyxbotagent.core.threads import working_state
    from tests.agent.test_working_state import answered, claim, said, step

    records = [said(1, "What was the CPU of app01 yesterday?"),
               answered(1, claims=[claim("value", objects=["o_1"], measure_ref="m_1")],
                        trace=[step("read_metrics", ["o_1", "m_1"], ["r_1"])]),
               said(2, "show all totals under app02"),
               answered(2, claims=[claim("unavailable", reason="unknown_measure")],
                        trace=[step("read_metrics", ["o_2", "m_2"], code="malformed_request")])]
    state = working_state(records, turn_seq=3)
    assert (state.measure_refs, state.measure_turn) == (("m_1",), 1)
    assert "- An older answer (turn 1) read: m_1." in prompt.working_state_text(state)
    # a read NG failed still read its measure: "retry" keeps it
    failed = [*records[:3], answered(2, claims=[claim("unavailable", reason="ng_error")],
                                     trace=[step("read_metrics", ["o_2", "m_2"], code="ng_error")])]
    assert working_state(failed, turn_seq=3).measure_refs == ("m_2",)
