"""12 Oct (xbot-trained-v1): "how to setup new custom group?" ended with no answer ("Couldn't answer"), and the next
sentence, "Tell me what needs my attention.", was answered with the custom group question again: the ended turn was
read whole, its "You can ask again" last. A turn that ended with no answer of the model's is said in one line among
the older turns, which the model takes only when the sentence names or points at it; an answered turn stays whole."""

from __future__ import annotations

from pyxbotagent.adapters.scripted import tool_calls
from tests.agent.test_loop_rules import TODAY, compose, read_cpu, value_draft

BROKEN = tool_calls(("compose_answer", {"claims": "no list"}))


def _said(model) -> list[tuple[str, str]]:
    return [(one["role"], one.get("content") or "") for one in model.requests[0]["messages"]]


def test_an_ended_turn_is_one_older_line_and_an_answered_one_stays_whole(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    turn("What is the CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})), read_cpu("o_1", measure, TODAY),
        compose(value_draft("o_1", "r_1", measure))])
    ended, _model = turn("how to setup new custom group?", [BROKEN] * 8)
    assert [claim["verification"]["rule"] for claim in ended["claims"]] == ["R-END"], ended["claims"]
    _message, model = turn("Tell me what needs my attention.", [BROKEN] * 8)
    said = _said(model)
    # the answered turn is read whole, the ended one only as an older line
    assert ("user", "What is the CPU of app01 today?") in said
    assert not any(role in ("user", "assistant") and "custom group" in text for role, text in said[:-1]), said
    assert any('"how to setup new custom group?" -> not answered' in text for _role, text in said), said


def test_a_try_again_after_an_ended_turn_is_told_the_line_is_the_one_not_answered(turn, store, ctx, kit):
    # review 12 Oct: the one-line head said only "older", so "try again" could retry the last answered turn
    from pyxbotagent.agent import prompt

    turn("how to setup new custom group?", [BROKEN] * 8)
    _message, model = turn("try again", [BROKEN] * 8)
    head = next(text for role, text in _said(model) if '-> not answered' in text)
    assert head.startswith(prompt.OLDER_TURNS_HEAD) and "ended not answered" in head
