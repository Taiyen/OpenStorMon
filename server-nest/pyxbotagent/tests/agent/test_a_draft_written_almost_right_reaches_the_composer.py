"""compose_answer drafts written almost right reach the composer as it reads them: a wording hint longer than its room
is cut (the composer may drop it anyway), and drafts sent as the text of a JSON list are that list. A draft with a
field no draft takes, and claims that are no JSON list, are told as before."""

from __future__ import annotations

import json

from pyxbotagent.adapters.scripted import tool_calls
from tests.agent.test_loop_rules import TODAY, compose, read_cpu, value_draft

LONG = ("Connection limit is not a metric or configuration property that NG monitors for database servers. " * 4).strip()


def _errors(model):
    return [json.loads(one["content"])["error"] for request in model.requests for one in request["messages"]
            if one.get("role") == "tool" and '"error"' in one["content"] and "compose_answer" in one["content"]]


def test_a_note_longer_than_its_room_is_cut_and_the_draft_composed(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    draft = {**value_draft("o_1", "r_1", measure), "note": LONG}
    message, model = turn("What is the CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})), read_cpu("o_1", measure, TODAY), compose(draft)])
    assert _errors(model) == [] and len(model.requests) == 3
    assert any(claim["kind"] == "value" and claim["verification"]["passed"] for claim in message["claims"])


def test_drafts_sent_as_the_text_of_a_json_list_are_that_list(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn("What is the CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})), read_cpu("o_1", measure, TODAY),
        tool_calls(("compose_answer", {"claims": json.dumps([value_draft("o_1", "r_1", measure)])}))])
    assert _errors(model) == [] and len(model.requests) == 3
    assert any(claim["kind"] == "value" and claim["verification"]["passed"] for claim in message["claims"])


def test_counterexample_claims_that_are_no_json_list_are_told_as_before(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    _message, model = turn("What is the CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})), read_cpu("o_1", measure, TODAY),
        tool_calls(("compose_answer", {"claims": "the CPU is 25 %"})), compose(value_draft("o_1", "r_1", measure))])
    [told] = _errors(model)
    assert told["code"] == "malformed_request" and "carries no claim draft" in told["message"]


def test_a_question_with_its_fields_beside_it_reaches_the_composer_as_a_question(turn):
    # 12 Oct (xbot-trained-v1): "how to setup new custom group?" sent text, options and why beside the question; the
    # schema refused it twice and the person read "Couldn't answer"
    draft = {"kind": "question", "result_refs": [], "text": "", "why": "missing_period", "allow_free_text": True,
             "options": [{"value": "today"}, {"value": "yesterday"}]}
    message, model = turn("What was the CPU of app01?", [tool_calls(("compose_answer", {
        "claims": [draft], "asked": [{"form": "value", "about": []}], "language": "en"}))])
    assert _errors(model) == [] and len(model.requests) == 1
    assert [claim["kind"] for claim in message["claims"]] == ["question"], message["claims"]
