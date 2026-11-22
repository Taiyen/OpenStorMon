"""The switch: off, the turn's requests are as before; on, the first request names declare_question, the card kept
reaches the composer, a gap of the card sends the model back once with the item named, and a card sent after a read
is refused while the first stays."""

from __future__ import annotations

import json

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent import prompt
from pyxbotagent.agent.declared import DECLARE_TOOL
from pyxbotagent.compose import COMPOSED_KINDS
from pyxbotagent.core.config import ConfigError, load_config

from tests.agent.test_loop_rules import TODAY, read_cpu, value_draft

from .cards import card

QUESTION = "What is the CPU of app01 today?"
CPU_TODAY = card("value", measures=[("a", "CPU")], names=["app01"], window="today")


def declare(the_card):
    return tool_calls((DECLARE_TOOL, the_card))


def compose(*claims):
    return tool_calls(("compose_answer", {"claims": list(claims), "language": "en"}))


def covered(draft, *ids):
    return {**draft, "covers": list(ids)}


def tool_replies(request) -> list[dict]:
    return [json.loads(one["content"]) for one in request["messages"] if one["role"] == "tool"]


def claims_items(request) -> dict:
    tool = next(one for one in request["tools"] if one["name"] == "compose_answer")
    return tool["parameters"]["properties"]["claims"]["items"]["properties"]


def badges(message) -> list[str]:
    return [badge["text"] for block in message["blocks"] for badge in block.get("badges") or []
            if badge.get("kind") == "partial"]


def test_the_switch_is_read_from_the_environment_and_is_off_by_default():
    assert load_config({}).declare_first is False
    assert load_config({"PYXBOT_AGENT_DECLARE_FIRST": "0"}).declare_first is False
    assert load_config({"PYXBOT_AGENT_DECLARE_FIRST": "1"}).declare_first is True
    with pytest.raises(ConfigError):
        load_config({"PYXBOT_AGENT_DECLARE_FIRST": "yes"})


def test_with_the_switch_off_the_requests_offer_no_card_and_ask_as_before(turn, store, ctx, kit, composed_with):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn(QUESTION, [
        tool_calls(("search_objects", {"query": "app01"})),
        read_cpu("o_1", measure, TODAY),
        compose(value_draft("o_1", "r_1", measure)),
    ])
    first = model.requests[0]
    assert [one["tool_choice"] for one in model.requests] == ["required"] * 3
    assert DECLARE_TOOL not in [one["name"] for one in first["tools"]]
    assert "covers" not in claims_items(first)
    assert first["messages"][0]["content"] == prompt.instructions(COMPOSED_KINDS)
    assert prompt.DECLARE_RULE not in json.dumps(model.requests)
    assert composed_with == [None]
    assert message["claims"][0]["verification"]["passed"] and message["claims"][0]["value"]["number"] == 25.0


def test_with_the_switch_on_the_first_request_names_the_card_and_the_card_reaches_the_composer(
        declaring, turn, store, ctx, kit, composed_with):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn(QUESTION, [
        declare(CPU_TODAY),
        tool_calls(("search_objects", {"query": "app01"})),
        read_cpu("o_1", measure, TODAY),
        compose(covered(value_draft("o_1", "r_1", measure), "a")),
    ])
    first = model.requests[0]
    assert first["tool_choice"] == {"name": DECLARE_TOOL}
    assert [one["tool_choice"] for one in model.requests[1:]] == ["required"] * 3
    assert [one["name"] for one in first["tools"]][-2:] == [DECLARE_TOOL, "compose_answer"]
    assert "covers" in claims_items(first)
    assert first["messages"][0]["content"] == prompt.instructions(COMPOSED_KINDS, declare_first=True)
    assert first["messages"][0]["content"].endswith(prompt.DECLARE_RULE)
    kept = tool_replies(model.requests[1])[0]
    assert kept["summary"] == {"card": "kept", "held_to": ["form value", "measure a", "window"]}
    [declared] = composed_with
    assert declared.card == CPU_TODAY
    assert [(one.kind, one.result_refs, sorted(one.covers)) for one in declared.drafted] == [("value", ("r_1",), ["a"])]
    # the answer gives every item of the card: no round of putting it right, nothing said as not given
    assert len(model.requests) == 4 and badges(message) == []
    assert message["claims"][0]["verification"]["passed"] and message["claims"][0]["value"]["number"] == 25.0
    assert any(step["summary"] == f"{DECLARE_TOOL}: the question card is kept (form value; measure a; window)"
               for step in message["trace"])


def test_a_measure_no_claim_covers_sends_the_model_back_once_with_the_measure_named(declaring, turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn(QUESTION, [
        declare(CPU_TODAY),
        tool_calls(("search_objects", {"query": "app01"})),
        read_cpu("o_1", measure, TODAY),
        compose(value_draft("o_1", "r_1", measure)),
        compose(covered(value_draft("o_1", "r_1", measure), "a")),
    ])
    assert len(model.requests) == 5
    told = tool_replies(model.requests[4])[-1]["error"]
    assert told["code"] == "malformed_request"
    assert told["detail"]["errors"] == [
        'the card\'s measure a ("CPU") is answered by no claim: draft the claim that gives it with covers ["a"] (read '
        'it first when nothing read gives it), or unavailable with covers ["a"] saying why it cannot be read']
    assert badges(message) == [] and message["claims"][0]["value"]["number"] == 25.0


def test_a_gap_left_open_after_the_one_round_is_said_to_the_person(declaring, turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn(QUESTION, [
        declare(CPU_TODAY),
        tool_calls(("search_objects", {"query": "app01"})),
        read_cpu("o_1", measure, TODAY),
        compose(value_draft("o_1", "r_1", measure)),
        compose(value_draft("o_1", "r_1", measure)),
    ])
    assert len(model.requests) == 5
    assert badges(message) == ["CPU is not given here."]
    assert message["claims"][0]["value"]["number"] == 25.0


def test_what_drafts_sent_again_cover_counts_for_the_first_answer_when_it_stands(declaring, turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn(QUESTION, [
        declare(CPU_TODAY),
        tool_calls(("search_objects", {"query": "app01"})),
        read_cpu("o_1", measure, TODAY),
        compose(value_draft("o_1", "r_1", measure)),
        # mapped now, beside a ranking the read cannot back: the repair fails a claim, so the first answer stands
        compose(covered(value_draft("o_1", "r_1", measure), "a"), {"kind": "ranking", "result_refs": ["r_1"]}),
    ])
    assert len(model.requests) == 5
    assert any("the first answer stands" in step["summary"] for step in message["trace"])
    assert [claim["kind"] for claim in message["claims"]] == ["value"] and badges(message) == []


def test_a_broken_card_is_refused_with_its_problem_and_one_sent_again_is_kept(declaring, turn, store, ctx, kit,
                                                                              composed_with):
    measure = kit.seed_cpu(store, ctx)
    broken = {**CPU_TODAY, "order": {"by": "z", "direction": "desc", "limit": 5}}
    message, model = turn(QUESTION, [
        declare(broken),
        declare(CPU_TODAY),
        tool_calls(("search_objects", {"query": "app01"})),
        read_cpu("o_1", measure, TODAY),
        compose(covered(value_draft("o_1", "r_1", measure), "a")),
    ])
    refused = tool_replies(model.requests[1])[0]["error"]
    assert refused["code"] == "malformed_request" and "does not match its schema" in refused["message"]
    assert refused["detail"]["errors"] == ['order/by: "z" is no measure id of the card (a) and not derived']
    assert model.requests[1]["tool_choice"] == "required"
    assert [declared.card for declared in composed_with] == [CPU_TODAY]
    refusals = [step for step in message["trace"] if step["tool"] == DECLARE_TOOL and not step["ok"]]
    assert len(refusals) == 1 and refusals[0]["refusal_code"] == "malformed_request"
    assert message["claims"][0]["verification"]["passed"] and badges(message) == []


def test_a_card_sent_after_a_read_is_refused_and_the_first_card_stays(declaring, turn, store, ctx, kit,
                                                                      composed_with):
    measure = kit.seed_cpu(store, ctx)
    other = card("value", measures=[("a", "memory")], names=["app01"], window="today")
    message, model = turn(QUESTION, [
        declare(CPU_TODAY),
        tool_calls(("search_objects", {"query": "app01"})),
        declare(other),
        read_cpu("o_1", measure, TODAY),
        compose(covered(value_draft("o_1", "r_1", measure), "a")),
    ])
    refused = tool_replies(model.requests[3])[-1]["error"]
    assert "after a read it stays as declared" in refused["message"]
    assert [declared.card for declared in composed_with] == [CPU_TODAY]
    assert message["claims"][0]["verification"]["passed"] and badges(message) == []


def test_a_model_that_reads_before_declaring_is_answered_as_without_a_card(declaring, turn, store, ctx, kit,
                                                                           composed_with):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn(QUESTION, [
        tool_calls(("search_objects", {"query": "app01"})),
        read_cpu("o_1", measure, TODAY),
        compose(value_draft("o_1", "r_1", measure)),
    ])
    assert model.requests[0]["tool_choice"] == {"name": DECLARE_TOOL}
    assert composed_with == [None] and len(model.requests) == 3
    assert any("question card: none was declared" in step["summary"] for step in message["trace"])
    assert message["claims"][0]["verification"]["passed"] and badges(message) == []
