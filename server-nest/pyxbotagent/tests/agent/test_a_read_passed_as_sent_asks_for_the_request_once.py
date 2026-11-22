"""A read that passed a convenience gate as sent (a window the turn chose, a step the question did not name) says so
beside its answer, and the turn asks once for the declared request when compose_answer comes without one; a turn whose
reads passed no such gate, a compose_answer that declares the request, and an answer that only says it cannot, are
composed at once."""

from __future__ import annotations

import pytest

import json

from pyxbotagent.adapters.scripted import tool_calls
from tests.agent.test_loop_rules import TODAY, YESTERDAY, compose, read_cpu, value_draft

ASKED = [{"form": "value", "about": ["o_1"], "quantity": "CPU"}]


def _told(model, index):
    return json.loads(model.requests[index]["messages"][-1]["content"])


@pytest.mark.usefixtures("chosen_windows_allowed")
def test_a_compose_that_declares_the_request_after_a_read_as_sent_is_composed_at_once(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn("What is the CPU of app01?", [
        tool_calls(("search_objects", {"query": "app01"})), read_cpu("o_1", measure, TODAY),
        read_cpu("o_1", measure, YESTERDAY),
        tool_calls(("compose_answer", {"claims": [value_draft("o_1", "r_1", measure)], "asked": ASKED})),
    ])
    assert len(model.requests) == 4
    assert any(claim["kind"] == "value" and claim["verification"]["passed"] for claim in message["claims"])


@pytest.mark.usefixtures("chosen_windows_allowed")
def test_counterexample_a_turn_that_read_nothing_as_sent_composes_without_a_declaration(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn("What is the CPU of app01?", [
        tool_calls(("search_objects", {"query": "app01"})), read_cpu("o_1", measure, TODAY),
        compose(value_draft("o_1", "r_1", measure)),
    ])
    assert len(model.requests) == 3
    assert any(claim["kind"] == "value" and claim["verification"]["passed"] for claim in message["claims"])


def test_counterexample_an_answer_that_only_says_it_cannot_is_not_asked_for_the_request(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn("What is the CPU of app01?", [
        tool_calls(("search_objects", {"query": "app01"})), read_cpu("o_1", measure, TODAY),
        read_cpu("o_1", measure, YESTERDAY),
        compose({"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported"}),
    ])
    assert len(model.requests) == 4
    assert all(json.loads(one["content"]).get("tool") != "compose_answer" or "error" not in json.loads(one["content"])
               for one in model.requests[-1]["messages"] if one.get("role") == "tool")


@pytest.mark.usefixtures("chosen_windows_allowed")
def test_the_request_is_asked_for_once_and_a_second_compose_without_it_is_composed(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn("What is the CPU of app01?", [
        tool_calls(("search_objects", {"query": "app01"})), read_cpu("o_1", measure, TODAY),
        read_cpu("o_1", measure, YESTERDAY), compose(value_draft("o_1", "r_1", measure)),
        compose(value_draft("o_1", "r_1", measure)),
    ])
    assert _told(model, 4)["error"]["detail"]["read_as_sent"] == ["this_turn"]
    assert len(model.requests) == 5
    assert any(claim["kind"] == "value" and claim["verification"]["passed"] for claim in message["claims"])


@pytest.mark.usefixtures("chosen_windows_allowed")
def test_an_unreadable_request_sent_after_the_guard_is_left_out_and_the_drafts_composed(turn, store, ctx, kit):
    # Haiku restates the request with a form outside the list ("table"): never a strike, never an invalid turn
    measure = kit.seed_cpu(store, ctx)
    message, model = turn("What is the CPU of app01?", [
        tool_calls(("search_objects", {"query": "app01"})), read_cpu("o_1", measure, TODAY),
        read_cpu("o_1", measure, YESTERDAY), compose(value_draft("o_1", "r_1", measure)),
        tool_calls(("compose_answer", {"claims": [value_draft("o_1", "r_1", measure)],
                                       "asked": [{"form": "table", "about": ["o_1"]}]})),
        compose(value_draft("o_1", "r_1", measure))])
    assert message["state"] != "invalid" and len(model.requests) == 5
    assert any(claim["kind"] == "value" and claim["verification"]["passed"] for claim in message["claims"])
    assert any("could not be read" in step["summary"] for step in message["trace"])


@pytest.mark.usefixtures("chosen_windows_allowed")
def test_counterexample_a_follow_up_paging_an_earlier_read_as_sent_is_composed_at_once(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    turn("What is the CPU of app01?", [
        tool_calls(("search_objects", {"query": "app01"})), read_cpu("o_1", measure, TODAY),
        read_cpu("o_1", measure, YESTERDAY),
        tool_calls(("compose_answer", {"claims": [value_draft("o_1", "r_1", measure)], "asked": ASKED}))])
    assert store.get_result(ctx, "r_2").summary["read_as_sent_why"] == ["this_turn"]
    _message, model = turn("show me yesterday's reading again", [
        tool_calls(("read_result", {"result_ref": "r_2"})), compose(value_draft("o_1", "r_2", measure))])
    assert len(model.requests) == 2, [json.loads(one["content"]) for one in model.requests[-1]["messages"]
                                      if one.get("role") == "tool"]


def test_counterexample_a_statistic_the_question_did_not_name_is_said_without_asking_for_the_request(
        turn, store, ctx, kit, world, monkeypatch):
    # the statistic that stood in is said by the read itself (statistic_assumed): no declared request is asked for
    import dataclasses

    from pyxbotagent.core.period import note_as_sent

    held = world.registry._tools["read_metrics"]

    def unnamed_statistic(tctx, store_, ng, args):
        note_as_sent("course_asked")
        return held.fn(tctx, store_, ng, args)

    monkeypatch.setitem(world.registry._tools, "read_metrics", dataclasses.replace(held, fn=unnamed_statistic))
    measure = kit.seed_cpu(store, ctx)
    message, model = turn("Show the CPU usage of app01 today.", [
        tool_calls(("search_objects", {"query": "app01"})), read_cpu("o_1", measure, TODAY),
        compose(value_draft("o_1", "r_1", measure))])
    assert store.get_result(ctx, "r_1").summary["read_as_sent_why"] == ["course_asked"]
    assert len(model.requests) == 3
    assert any(claim["kind"] == "value" and claim["verification"]["passed"] for claim in message["claims"])


@pytest.mark.usefixtures("chosen_windows_allowed")
def test_a_window_read_as_sent_never_becomes_the_window_the_conversation_reads(turn, store, ctx, kit):
    from pyxbotagent.agent.loop import standing_period

    measure = kit.seed_cpu(store, ctx)
    turn("What is the CPU of app01?", [
        tool_calls(("search_objects", {"query": "app01"})), read_cpu("o_1", measure, TODAY),
        read_cpu("o_1", measure, YESTERDAY),
        tool_calls(("compose_answer", {"claims": [value_draft("o_1", "r_1", measure)], "asked": ASKED}))])
    assert store.get_result(ctx, "r_2").summary["period_binding"] is False
    assert standing_period(store.list_results(ctx)).to_json()["calendar"] == "today"
    message, _model = turn("and app02?", [
        tool_calls(("search_objects", {"query": "app02"})), read_cpu("o_2", measure, TODAY, carried=True),
        compose(value_draft("o_2", "r_3", measure))])
    assert [step.get("refusal_code") for step in message["trace"] if step.get("tool") == "read_metrics"] == [None]
    assert any(claim["kind"] == "value" and claim["verification"]["passed"] for claim in message["claims"])
