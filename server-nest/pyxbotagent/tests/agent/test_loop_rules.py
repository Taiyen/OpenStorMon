from __future__ import annotations

import json

import pytest

from pyxbotagent.adapters.scripted import tool_calls

TODAY = {"kind": "calendar", "calendar": "today"}
YESTERDAY = {"kind": "calendar", "calendar": "yesterday"}
LAST_WEEK = {"kind": "calendar", "calendar": "last_week"}
ASSUMED_TODAY = {"kind": "assumed", "text": "no period was read from the question, so today so far was used"}
CARRIED_CPU = "Assumed from your previous question: the same measure (CPU). Name the measure if you meant another."


def value_draft(obj: str, result: str, measure: str) -> dict:
    return {"kind": "value", "subject": {"object_refs": [obj], "selection_ref": None}, "result_refs": [result],
            "measure_ref": measure, "row": {"object_ref": obj}}


def misshapen(result: str = "r_1") -> dict:
    return {"kind": "value", "result_refs": [result], "made_up_field": "not part of a draft"}


def compose(*claims: dict):
    return tool_calls(("compose_answer", {"claims": list(claims)}))


def read_cpu(obj: str, measure: str, period: dict, **more):
    return tool_calls(("read_metrics", {"subject": {"object_ref": obj}, "measure_ref": measure, "period": period,
                                        **more}))


def refusals(message: dict) -> list[str]:
    return [step["refusal_code"] for step in message["trace"] if step["refusal_code"]]


def test_a_draft_out_of_shape_becomes_its_own_unavailable_claim_and_the_others_stand(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn("What is the CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        read_cpu("o_1", measure, TODAY),
        compose(value_draft("o_1", "r_1", measure), misshapen("r_9")),
    ])
    assert message["state"] == "ready" and len(model.requests) == 3
    good, bad = message["claims"]
    assert good["kind"] == "value" and good["verification"]["passed"] and good["value"]["number"] == 25.0
    assert bad["kind"] == "unavailable" and not bad["verification"]["passed"]
    # a draft out of shape is this service's slip, not a malformed question
    assert bad["reason_code"] == "internal_error" and bad["failed_claim_kind"] == "value"
    assert "made_up_field" not in json.dumps(message["blocks"])
    assert "malformed_request" not in refusals(message)  # the model was not sent back
    assert any("1 not in the shape of a draft (draft 2 at (root))" in step["summary"] for step in message["trace"])
    assert "not part of a draft" not in json.dumps(message)


def test_a_call_with_no_usable_draft_is_refused_with_every_drafts_problem(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn("What is the CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        read_cpu("o_1", measure, TODAY),
        compose(misshapen(), {"kind": "value"}),
        compose(value_draft("o_1", "r_1", measure)),
    ])
    told = json.loads(model.requests[3]["messages"][-1]["content"])["error"]
    assert told["code"] == "malformed_request"
    errors = told["detail"]["errors"]
    assert any(line.startswith("draft 1:") for line in errors) and any(line.startswith("draft 2:") for line in errors)
    assert message["claims"][0]["verification"]["passed"] and message["claims"][0]["value"]["number"] == 25.0


def test_a_refusal_on_the_last_model_call_still_gets_its_one_retry(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    searches = [tool_calls(("search_objects", {"query": "app01"})) for _ in range(6)]
    message, model = turn("What is the CPU of app01 today?", searches + [
        read_cpu("o_1", measure, TODAY),
        compose(misshapen("r_1")),                      # the profile's last call (8): refused
        compose(value_draft("o_1", "r_1", measure)),    # the one more call it is given
    ])
    assert len(model.requests) == 9
    assert [one["tool_choice"] for one in model.requests[7:]] == [{"name": "compose_answer"}] * 2
    claim = message["claims"][0]
    assert claim["kind"] == "value" and claim["verification"]["passed"]


def test_the_second_call_with_no_usable_draft_still_ends_the_turn(turn, store, ctx, kit):
    kit.seed_cpu(store, ctx)
    message, model = turn("What is the CPU of app01?", [compose(misshapen()), compose(misshapen())])
    assert len(model.requests) == 2
    claim = message["claims"][0]
    assert claim["kind"] == "unavailable" and claim["reason_code"] == "malformed_request"


def _compose_step(message: dict) -> dict:
    return next(step for step in message["trace"] if step["tool"] == "compose_answer")


def test_what_is_wrong_around_a_usable_draft_never_costs_the_answer(turn, store, ctx, kit):
    # an unknown field or an out-of-shape hint doesn't make the draft unusable: no strike, no retry
    measure = kit.seed_cpu(store, ctx)
    message, model = turn("What is the CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        read_cpu("o_1", measure, TODAY),
        tool_calls(("compose_answer", {"claims": [value_draft("o_1", "r_1", measure)],
                                       "blocks_hint": ["pie chart"], "answer": "CPU of app01 is 99 %"})),
    ])
    assert len(model.requests) == 3 and "malformed_request" not in refusals(message)
    claim = message["claims"][0]
    assert claim["verification"]["passed"] and claim["value"]["number"] == 25.0
    assert "the call itself broke compose_answer at" in _compose_step(message)["summary"]
    assert "is 99 %" not in json.dumps(message) and "pie chart" not in json.dumps(message)


def test_more_drafts_than_the_signature_lists_are_each_composed_not_refused(turn, store, ctx, kit):
    # more drafts than the signature lists still stand on their own, so the call is composed, not refused whole
    measure = kit.seed_cpu(store, ctx)
    drafts = [value_draft("o_1", "r_1", measure)] + [misshapen("r_9") for _ in range(24)]
    message, model = turn("What is the CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        read_cpu("o_1", measure, TODAY),
        compose(*drafts),
    ])
    assert len(model.requests) == 3 and "malformed_request" not in refusals(message)
    summary = _compose_step(message)["summary"]
    assert summary.startswith("compose_answer: 25 claim draft(s), 24 not in the shape of a draft")
    assert "broke compose_answer at claims" in summary
    assert message["claims"][0]["verification"]["passed"] and message["claims"][0]["value"]["number"] == 25.0
    # the misshapen ones rest on a read no verified claim answers from, so they are said as unavailable
    assert len(message["claims"]) > 1


def test_a_call_that_carries_no_draft_at_all_is_still_refused_once(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn("What is the CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        read_cpu("o_1", measure, TODAY),
        tool_calls(("compose_answer", {"claims": []})),
        compose(value_draft("o_1", "r_1", measure)),
    ])
    told = json.loads(model.requests[3]["messages"][-1]["content"])["error"]
    assert told["code"] == "malformed_request" and told["message"].startswith("The call carries no claim draft")
    assert message["claims"][0]["verification"]["passed"]


def test_a_question_without_a_period_is_read_now_never_in_a_window_the_model_chose(turn, store, ctx, world, kit):
    # Lukáš 11 Oct: before, the window the model chose was read and said as assumed; now it is not read at all, and
    # the model is told to read now (or to ask, when a statistic over a period was asked)
    measure = kit.seed_cpu(store, ctx)
    message, model = turn("What is the CPU of app01?", [
        tool_calls(("search_objects", {"query": "app01"})),
        read_cpu("o_1", measure, TODAY),
        read_cpu("o_1", measure, {"kind": "latest"}),
        compose(value_draft("o_1", "r_1", measure)),
    ])
    told = json.loads(model.requests[2]["messages"][-1]["content"])["error"]
    assert told["code"] == "malformed_request" and "No period was read from the sentence" in told["message"]
    assert "{kind: latest}" in told["message"]
    assert [name for name, _ in world.sentences].count("read_metrics") == 1
    assert ASSUMED_TODAY not in message["blocks"][0]["badges"]


@pytest.mark.usefixtures("chosen_windows_allowed")
def test_after_ng_failed_an_implicit_window_does_not_block_a_corrected_read(turn, store, ctx, world, kit):
    from pyxbotagent.core.errors import Refusal
    measure = kit.seed_cpu(store, ctx)
    world.refuse_metrics = Refusal("ng_error", "NG closed the connection without answering.")
    message, model = turn("What is the CPU of app01?", [
        tool_calls(("search_objects", {"query": "app01"})),
        read_cpu("o_1", measure, TODAY),
        read_cpu("o_1", measure, YESTERDAY),
        compose({"kind": "unavailable", "result_refs": [], "unavailable_reason": "ng_error"}),
    ])
    told = json.loads(model.requests[3]["messages"][-1]["content"])["error"]
    assert told["code"] == "ng_error"
    assert [name for name, _ in world.sentences].count("read_metrics") == 2
    assert message["claims"][0]["reason_code"] == "ng_error"


def test_a_follow_up_without_a_period_keeps_the_window_of_the_conversation(turn, store, ctx, world, kit):
    measure = kit.seed_cpu(store, ctx)
    turn("What was the CPU of app01 yesterday?", [
        tool_calls(("search_objects", {"query": "app01"})),
        read_cpu("o_1", measure, YESTERDAY),
        compose(value_draft("o_1", "r_1", measure)),
    ])
    message, model = turn("And app02?", [
        tool_calls(("search_objects", {"query": "app02"})),
        read_cpu("o_2", measure, TODAY, carried=True),
        read_cpu("o_2", measure, YESTERDAY, carried=True),
        compose(value_draft("o_2", "r_2", measure)),
    ])
    told = json.loads(model.requests[2]["messages"][-1]["content"])["error"]
    assert told["code"] == "period_mismatch" and told["detail"]["why"] == "standing"
    claim = message["claims"][0]
    assert claim["verification"]["passed"] and claim["window"]["label"] == "yesterday, midnight to midnight"
    # the window kept from the conversation is no note; the measure kept from it is said
    assert [badge["text"] for badge in message["blocks"][0]["badges"] if badge["kind"] == "assumed"] == [CARRIED_CPU]


def test_a_click_keeps_the_period_of_the_question_it_answers(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    first, _ = turn("CPU of db01 today?", [
        tool_calls(("search_objects", {"query": "db01"})),
        compose(value_draft("o_1", "r_9", measure)),
    ])
    question = first["claims"][0]["question_id"]
    message, _ = turn("", [read_cpu("o_1", measure, TODAY), compose(value_draft("o_1", "r_1", measure))],
                      answer_to={"question_id": question, "option_id": "1"})
    assert message["claims"][0]["verification"]["passed"]
    assert not [badge for badge in message["blocks"][0]["badges"] if badge["kind"] == "assumed"]


def test_a_calendar_period_for_the_past_day_is_refused_before_the_tool_runs(turn, store, ctx, world, kit):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn("What was the CPU of app01 over the past day?", [
        tool_calls(("search_objects", {"query": "app01"})),
        read_cpu("o_1", measure, YESTERDAY),
        read_cpu("o_1", measure, {"kind": "rolling", "rolling": "lastDay"}),
        compose(value_draft("o_1", "r_1", measure)),
    ])
    told = json.loads(model.requests[2]["messages"][-1]["content"])["error"]
    assert told["code"] == "period_mismatch" and told["detail"]["offer"] == [{"kind": "rolling", "rolling": "lastDay"}]
    assert [name for name, _ in world.sentences].count("read_metrics") == 1
    claim = message["claims"][0]
    assert claim["verification"]["passed"] and claim["window"]["label"] == "the last 24 hours, ending now"


def test_an_answer_read_with_the_persons_own_key_carries_no_such_note(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, _ = turn("What is the CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        read_cpu("o_1", measure, TODAY),
        compose(value_draft("o_1", "r_1", measure)),
    ])
    assert not [badge for badge in message["blocks"][0]["badges"] if "shares" in badge["text"]]


@pytest.mark.parametrize("sentence, words", [("Jaké bylo CPU app01 včera?", "včera"),
                                             ("Wie hoch war die CPU von app01 gestern?", "gestern")])
def test_a_period_named_in_the_persons_own_words_is_not_said_to_be_assumed(turn, store, ctx, kit, sentence, words):
    measure = kit.seed_cpu(store, ctx)
    message, _model = turn(sentence, [
        tool_calls(("search_objects", {"query": "app01"})),
        read_cpu("o_1", measure, {**YESTERDAY, "words": words}),
        compose(value_draft("o_1", "r_1", measure)),
    ])
    assert message["claims"][0]["verification"]["passed"], message["claims"]
    assert not [badge for badge in message["blocks"][0]["badges"] if badge["kind"] == "assumed"]
    # the tool read the period without the words
    assert store.get_result(ctx, "r_1").recipe.args["period"] == YESTERDAY


def test_a_czech_period_sent_without_its_words_is_asked_for_them_and_never_said_assumed(turn, store, ctx, kit):
    # before 11 Oct the read was made and said "no period was read from the question", though "včera" named it
    measure = kit.seed_cpu(store, ctx)
    message, model = turn("Jaké bylo CPU app01 včera?", [
        tool_calls(("search_objects", {"query": "app01"})),
        read_cpu("o_1", measure, YESTERDAY),
        read_cpu("o_1", measure, {**YESTERDAY, "words": "včera"}),
        compose(value_draft("o_1", "r_1", measure)),
    ])
    told = json.loads(model.requests[2]["messages"][-1]["content"])["error"]
    assert "send it again with words" in told["message"], told
    badges = [badge["text"] for block in message["blocks"] for badge in block["badges"]]
    assert not any("no period was read" in text for text in badges), badges


@pytest.mark.parametrize("sentence, words", [("Jaké bylo CPU app01 včera?", "včera"),
                                             ("Wie hoch war die CPU von app01 gestern?", "gestern")])
@pytest.mark.parametrize("standing", [False, True], ids=["no_standing", "standing_last_week"])
def test_a_second_read_of_the_named_period_without_the_words_is_neither_noted_nor_refused(
        turn, store, ctx, kit, world, sentence, words, standing):
    measure = kit.seed_cpu(store, ctx)
    steps = [tool_calls(("search_objects", {"query": "app01"}))]
    if standing:
        turn("What was the CPU of app01 last calendar week?", [
            *steps, read_cpu("o_1", measure, LAST_WEEK), compose(value_draft("o_1", "r_1", measure))])
        # the sentence names the CPU again: it is looked up in its own turn
        kit.looks_up(world)
        steps = [tool_calls(("capabilities", {"object_ref": "o_1", "query": "CPU"}))]
    first = 2 if standing else 1
    message, _model = turn(sentence, [
        *steps,
        read_cpu("o_1", measure, {**YESTERDAY, "words": words}),
        read_cpu("o_1", measure, YESTERDAY),
        compose(value_draft("o_1", f"r_{first + 1}", measure)),
    ])
    assert not refusals(message), refusals(message)
    claim = message["claims"][0]
    assert claim["verification"]["passed"] and claim["window"]["label"] == "yesterday, midnight to midnight"
    assert not [badge for badge in message["blocks"][0]["badges"] if badge["kind"] == "assumed"]
