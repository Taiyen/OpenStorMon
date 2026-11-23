"""A declaration of the ask that does not match its schema is sent back once with what is wrong, never dropped:
a dropped declaration leaves the answer unchecked against what was asked."""

from __future__ import annotations

import json

from pyxbotagent.adapters.scripted import tool_calls

from tests.agent.test_loop_rules import TODAY, read_cpu, refusals, value_draft

QUESTION = "What is the CPU of app01 today?"


def _compose(measure: str, asked: list[dict]):
    return tool_calls(("compose_answer", {"claims": [value_draft("o_1", "r_1", measure)], "asked": asked,
                                          "language": "en"}))


def _asked_refusals(message: dict) -> list[dict]:
    return [step for step in message["trace"]
            if step["tool"] == "compose_answer" and step["refusal_code"] == "malformed_request"]


def test_a_ranking_declared_as_a_form_is_read_as_which_and_composes_at_once(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn(QUESTION, [
        tool_calls(("search_objects", {"query": "app01"})),
        read_cpu("o_1", measure, TODAY),
        _compose(measure, [{"form": "ranking", "about": ["o_1"], "quantity": "CPU"}]),
        _compose(measure, [{"form": "value", "about": ["o_1"], "quantity": "CPU"}]),
    ])
    assert not _asked_refusals(message), message["trace"]
    assert message["claims"][0]["verification"]["passed"]


def test_a_form_outside_the_list_is_sent_back_with_the_list_and_the_restated_ask_is_checked(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn(QUESTION, [
        tool_calls(("search_objects", {"query": "app01"})),
        read_cpu("o_1", measure, TODAY),
        _compose(measure, [{"form": "table", "about": ["o_1"], "quantity": "CPU"}]),
        _compose(measure, [{"form": "value", "about": ["o_1"], "quantity": "CPU"}]),
    ])
    assert len(model.requests) == 4, message["trace"]
    told = _asked_refusals(message)
    assert len(told) == 1 and "request declaration is invalid" in told[0]["summary"], told
    reply = next(json.loads(one["content"]) for one in model.requests[3]["messages"][::-1] if one["role"] == "tool")
    errors = json.dumps(reply["error"]["detail"]["errors"])
    assert "asked/0/form" in errors and "which" in errors, errors
    claim = message["claims"][0]
    assert claim["verification"]["passed"] and claim["value"]["number"] == 25.0


def test_leaving_the_declaration_out_after_being_told_does_not_repair_it(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn(QUESTION, [
        tool_calls(("search_objects", {"query": "app01"})),
        read_cpu("o_1", measure, TODAY),
        _compose(measure, [{"form": "table", "about": ["o_1"], "quantity": "CPU"}]),
        tool_calls(("compose_answer", {"claims": [value_draft("o_1", "r_1", measure)], "language": "en"})),
        _compose(measure, [{"form": "value", "about": ["o_1"], "quantity": "CPU"}]),
    ])
    assert refusals(message).count("malformed_request") >= 2, message["trace"]
    assert any("omitting or emptying it does not repair" in json.dumps(step) for step in message["trace"])


def test_a_valid_declaration_composes_at_once(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn(QUESTION, [
        tool_calls(("search_objects", {"query": "app01"})),
        read_cpu("o_1", measure, TODAY),
        _compose(measure, [{"form": "value", "about": ["o_1"], "quantity": "CPU"}]),
    ])
    assert len(model.requests) == 3 and "malformed_request" not in refusals(message), message["trace"]
    assert message["claims"][0]["verification"]["passed"]


def test_no_declaration_at_all_still_composes(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn(QUESTION, [
        tool_calls(("search_objects", {"query": "app01"})),
        read_cpu("o_1", measure, TODAY),
        tool_calls(("compose_answer", {"claims": [value_draft("o_1", "r_1", measure)], "language": "en"})),
    ])
    assert len(model.requests) == 3 and "malformed_request" not in refusals(message), message["trace"]
