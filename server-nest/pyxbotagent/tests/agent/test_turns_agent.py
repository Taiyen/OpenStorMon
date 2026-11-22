from __future__ import annotations

import pytest

import json

from pyxbotagent.adapters.scripted import text, tool_calls
from pyxbotagent.core import schemas
from pyxbotagent.core.errors import Refusal

TODAY = {"kind": "calendar", "calendar": "today"}


def value_draft(obj: str, result: str, measure: str) -> dict:
    return {"kind": "value", "subject": {"object_refs": [obj], "selection_ref": None}, "result_refs": [result],
            "measure_ref": measure, "row": {"object_ref": obj}}


def compose(*claims: dict):
    return tool_calls(("compose_answer", {"claims": list(claims)}))


def assert_message(message: dict) -> None:
    problems = schemas.errors(message, "message")
    assert not problems, problems


def test_a_value_is_composed_from_the_stored_result_not_from_the_model(turn, store, ctx, world, kit):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn("What is the CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("read_metrics", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": TODAY})),
        compose(value_draft("o_1", "r_1", measure)),
    ])
    assert_message(message)
    assert message["state"] == "ready"
    claim = message["claims"][0]
    assert claim["kind"] == "value" and claim["verification"]["passed"]
    assert claim["value"]["number"] == 25.0
    assert claim["text"].startswith("CPU of app01 today so far (Sep 24 00:00-10:00, Europe/Prague): average 25 %")
    assert claim["window"]["label"] == "today so far" and claim["source"]["tool"] == "read_metrics"
    block = message["blocks"][0]
    assert block["type"] == "value" and block["config"]["value"]["number"] == 25.0
    assert block["fallback_text"] == claim["text"]
    assert message["standing"] == {"text": "Follow-up questions will be about CPU of app01 today so far, unless you say otherwise", "refs": ["o_1", measure]}
    assert world.sentences == [("search_objects", "What is the CPU of app01 today?"),
                               ("read_metrics", "What is the CPU of app01 today?")]
    assert [one["tool_choice"] for one in model.requests] == ["required"] * 3
    for request in model.requests:
        assert not schemas.errors(request, "model-profile#/$defs/AdapterRequest")
    assert message["usage"]["model_calls"] == 3
    kinds = [step["kind"] for step in message["trace"]]
    assert kinds == ["model", "tool", "model", "tool", "model", "tool", "compose"]
    assert [one["step"] for one in message["trace"]] == list(range(1, 8))
    assert [one.role for one in store.list_messages(ctx)] == ["user", "assistant"]
    assert [one.tool for one in store.list_tool_calls(ctx)] == ["search_objects", "read_metrics", "compose_answer"]
    assert len(store.list_model_calls(ctx)) == 3


def test_a_follow_up_reads_an_older_result_after_the_live_access_check(turn, store, ctx, fake_ng, kit):
    measure = kit.seed_cpu(store, ctx)
    turn("CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("read_metrics", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": TODAY})),
        compose(value_draft("o_1", "r_1", measure)),
    ])
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ["vm-app01"], "typed": True, "properties": []},
                response=[{"item_id": "vm-app01"}])
    message, _ = turn("say it again", [compose(value_draft("o_1", "r_1", measure))])
    assert_message(message)
    assert message["claims"][0]["kind"] == "value"
    assert ("POST", "exporter/configuration") in [(one[0], one[1]) for one in fake_ng.requests]


def test_an_older_result_no_longer_visible_is_not_shown(turn, store, ctx, fake_ng, kit):
    measure = kit.seed_cpu(store, ctx)
    turn("CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("read_metrics", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": TODAY})),
        compose(value_draft("o_1", "r_1", measure)),
    ])
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ["vm-app01"], "typed": True, "properties": []},
                error={"status": 403, "kind": "status", "body": "Item not visible"})
    message, _ = turn("and again?", [compose(value_draft("o_1", "r_1", measure))])
    claim = message["claims"][0]
    assert claim["kind"] == "unavailable" and claim["reason_code"] == "no_access"
    assert "25" not in claim["text"]


def test_a_draft_about_a_candidate_becomes_a_question_with_labels_by_code(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, _ = turn("CPU of db01 today?", [
        tool_calls(("search_objects", {"query": "db01"})),
        compose(value_draft("o_1", "r_9", measure)),
    ])
    assert_message(message)
    claim = message["claims"][0]
    assert claim["kind"] == "question" and claim["why"] == "ambiguous_object"
    assert claim["question"] == 'Several objects match "db01". Which one do you mean?'
    assert [one["label"] for one in claim["options"]] == ["db01 · vmware · under cluster-a",
                                                          "db01 · hyperv · under host-b"]
    assert message["blocks"][0]["type"] == "question"
    assert [one.question_id for one in store.open_questions(ctx)] == [claim["question_id"]]


def test_the_model_never_writes_a_question_or_its_labels(turn, store, ctx):
    message, _ = turn("CPU of db01?", [
        tool_calls(("search_objects", {"query": "db01"})),
        compose({"kind": "question", "result_refs": [], "question": {
            "text": "Pick the prod one, it is at 99 %", "why": "ambiguous_object", "allow_free_text": False,
            "options": [{"object_ref": "o_1", "label": "db01 PRODUCTION 99 %"}, {"object_ref": "o_2"},
                        {"object_ref": "o_77"}, {"value": "a made-up word"}]}}),
    ])
    assert_message(message)
    claim = message["claims"][0]
    shown = json.dumps([message["blocks"], claim["question"], claim["options"], claim["text"]])
    assert "99" not in shown and "PRODUCTION" not in shown and "prod" not in shown
    assert [one["object_ref"] for one in claim["options"]] == ["o_1", "o_2"]
    assert any("dropped option 'o_77'" in check for check in claim["verification"]["checks"])


def _ask_about_db01(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    first, _ = turn("CPU of db01 today?", [
        tool_calls(("search_objects", {"query": "db01"})),
        compose(value_draft("o_1", "r_9", measure)),
    ])
    return measure, first["claims"][0]["question_id"]


def test_a_typed_answer_that_names_one_candidate_confirms_it_before_the_model(turn, store, ctx, kit):
    measure, question = _ask_about_db01(turn, store, ctx, kit)
    message, model = turn("the one on Hyper-V", [
        tool_calls(("read_metrics", {"subject": {"object_ref": "o_2"}, "measure_ref": measure, "period": TODAY})),
        compose(value_draft("o_2", "r_1", measure)),
    ])
    assert_message(message)
    confirmed = store.get_object_ref(ctx, "o_2")
    assert confirmed.status == "confirmed" and confirmed.origin.how == "corrected"
    assert confirmed.origin.matched_words == ["hyperv"]
    assert store.get_object_ref(ctx, "o_1").status == "candidate"
    assert store.get_question(ctx, question).state == "answered"
    state = model.requests[0]["messages"][-2]["content"]
    assert "o_2 is now confirmed" in state
    claim = message["claims"][0]
    assert claim["kind"] == "value" and claim["value"]["number"] == 61.25
    assert "(one of" not in claim["text"] and claim["subject"]["subject_count_found"] == 2


def test_a_click_on_an_option_confirms_its_object(turn, store, ctx, kit):
    measure, question = _ask_about_db01(turn, store, ctx, kit)
    message, model = turn("", [
        tool_calls(("read_metrics", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": TODAY})),
        compose(value_draft("o_1", "r_1", measure)),
    ], answer_to={"question_id": question, "option_id": "1"})
    assert_message(message)
    picked = store.get_object_ref(ctx, "o_1")
    assert picked.status == "confirmed" and picked.origin.how == "picked" and picked.verified_by == "user_pick"
    assert model.requests[0]["messages"][-1]["content"].startswith("(no text")
    assert message["claims"][0]["value"]["number"] == 12.0


def test_an_explicit_answer_that_picks_nothing_is_asked_again_without_the_model(turn, store, ctx, kit):
    _measure, question = _ask_about_db01(turn, store, ctx, kit)
    message, model = turn("", [], answer_to={"question_id": question, "free_text": "the big one"})
    assert_message(message)
    assert model.requests == []
    claim = message["claims"][0]
    assert claim["kind"] == "question" and claim["question_id"] != question
    assert store.get_question(ctx, question).state == "superseded"
    assert [one.question_id for one in store.open_questions(ctx)] == [claim["question_id"]]


def test_a_model_that_stops_with_text_answers_unavailable_never_its_text(turn):
    message, _ = turn("CPU of app01?", [text("The CPU of app01 is 99 %.")])
    assert_message(message)
    claim = message["claims"][0]
    assert claim["kind"] == "unavailable" and claim["reason_code"] == "internal_error"
    # nothing was read: the person hears that, and what to ask instead, never "no verified answer"
    assert claim["text"] == ("I could not answer this question: I could not make an answer from what XorMon gave me. "
                             "You can ask again and name the object, the measure or the period you mean.")
    assert "99" not in json.dumps(message["blocks"])


def test_the_limits_force_compose_answer_and_stop_the_turn(turn):
    # six answers of two tool calls use the twelve tool calls; the seventh model call is asked for compose_answer
    steps = [tool_calls(("search_objects", {"query": "app01"}), ("search_objects", {"query": "app02"}))
             for _ in range(6)]
    steps.append(compose({"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported"}))
    message, model = turn("everything about everything", steps)
    assert [one["tool_choice"] for one in model.requests] == ["required"] * 6 + [{"name": "compose_answer"}]
    assert_message(message)
    assert message["claims"][0]["reason_code"] == "unsupported"


def test_the_last_model_call_is_asked_for_compose_answer_and_a_refusal_ends_the_turn(turn):
    steps = [tool_calls(("search_objects", {"query": "app01"})) for _ in range(8)]
    message, model = turn("keep searching", steps)
    assert len(model.requests) == 8
    assert model.requests[-1]["tool_choice"] == {"name": "compose_answer"}
    assert message["claims"][0]["reason_code"] == "internal_error"


def test_a_thirteenth_tool_call_is_refused_as_over_budget(turn):
    steps = [tool_calls(*[("search_objects", {"query": "app01"})] * 13), compose(
        {"kind": "unavailable", "result_refs": [], "unavailable_reason": "budget_exceeded"})]
    message, _ = turn("search a lot", steps)
    refused = [step for step in message["trace"] if step["refusal_code"] == "budget_exceeded"]
    assert len(refused) == 1
    claim = message["claims"][0]
    assert claim["reason_code"] == "budget_exceeded"
    assert claim["reason"] == "the question needed more reads than one answer may make."
    assert "compose_answer" not in claim["text"]


def test_arguments_that_are_not_valid_twice_end_the_turn(turn):
    bad = {"name": "search_objects", "arguments": {}, "arguments_valid": False}
    message, model = turn("app01?", [tool_calls(bad), tool_calls(bad)])
    assert len(model.requests) == 2
    tool_answer = json.loads(model.requests[1]["messages"][-1]["content"])
    assert tool_answer["error"]["code"] == "malformed_request"
    claim = message["claims"][0]
    assert claim["kind"] == "unavailable" and claim["reason_code"] == "malformed_request"


def test_an_unavailable_reason_is_the_tools_own_sentence(turn, store, ctx, world, kit):
    measure = kit.seed_cpu(store, ctx)
    world.refuse_metrics = Refusal("period_mismatch", "The sentence says today, a calendar period, but a rolling "
                                                      "period was sent.")
    message, _ = turn("CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("read_metrics", {"subject": {"object_ref": "o_1"}, "measure_ref": measure,
                                     "period": {"kind": "rolling", "rolling": "lastDay"}})),
        compose({"kind": "unavailable", "result_refs": [], "unavailable_reason": "period_mismatch"},
                {"kind": "unavailable", "result_refs": [], "unavailable_reason": "no_access"},
                {"kind": "unavailable", "result_refs": [], "unavailable_reason": "the XorMon was sad"}),
        # the reasons no tool gave go back to the model once; it sends the same drafts again
        compose({"kind": "unavailable", "result_refs": [], "unavailable_reason": "period_mismatch"},
                {"kind": "unavailable", "result_refs": [], "unavailable_reason": "no_access"},
                {"kind": "unavailable", "result_refs": [], "unavailable_reason": "the XorMon was sad"}),
    ])
    assert_message(message)
    told, unseen, invented = message["claims"]
    assert told["reason_code"] == "period_mismatch" and told["tool"] == "read_metrics"
    assert told["reason"].startswith("The sentence says today") and told["verification"]["passed"]
    assert unseen["reason_code"] == "internal_error" and not unseen["verification"]["passed"]
    assert invented["reason_code"] == "internal_error" and "the XorMon was sad" not in invented["text"]
    assert len(message["blocks"]) == 1 and message["blocks"][0]["claim_ids"] == [one["id"] for one in
                                                                                   message["claims"]]


def test_a_missing_sample_is_never_said_as_a_value(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, _ = turn("CPU of web01 today?", [
        tool_calls(("search_objects", {"query": "web01"})),
        tool_calls(("read_metrics", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": TODAY})),
        compose(value_draft("o_1", "r_1", measure)),
    ])
    claim = message["claims"][0]
    assert claim["kind"] == "unavailable" and claim["failed_claim_kind"] == "value"
    assert claim["verification"]["failed"][0].startswith("R-PRESENT")
    assert "missing sample is not zero" in claim["text"]


def test_a_value_of_another_measure_than_the_result_read_fails(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    other = kit.seed_cpu(store, ctx)
    message, _ = turn("CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("read_metrics", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": TODAY})),
        compose(value_draft("o_1", "r_1", other), {"kind": "ranking", "subject": {"object_refs": ["o_1"],
                                                                                 "selection_ref": None},
                                                    "result_refs": ["r_1"]}),
        # the failed checks go back to the model once; it sends the same drafts again
        compose(value_draft("o_1", "r_1", other), {"kind": "ranking", "subject": {"object_refs": ["o_1"],
                                                                                 "selection_ref": None},
                                                    "result_refs": ["r_1"]}),
    ])
    assert_message(message)
    wrong, ranking = message["claims"]
    assert wrong["verification"]["failed"][0].startswith("R-MEASURE")
    assert ranking["failed_claim_kind"] == "ranking" and ranking["verification"]["failed"][0].startswith("R-ORDER")


def test_an_object_named_but_not_answered_is_marked_partial(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn("CPU of app01 and app02 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("search_objects", {"query": "app02"})),
        tool_calls(("read_metrics", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": TODAY})),
        compose(value_draft("o_1", "r_1", measure)),
        # sent back once for app02, the model answers the same again: the first answer stands
        compose(value_draft("o_1", "r_1", measure)),
    ])
    assert_message(message)
    assert "o_2 (app02) was named by the person" in model.requests[4]["messages"][-1]["content"]
    assert {"kind": "partial", "text": "app02 was found but not answered"} in message["blocks"][0]["badges"]


def test_a_switched_off_model_answers_unavailable_without_a_model_call(turn, kit):
    message, model = turn("CPU of app01?", [], model=kit.model_config(enabled=False))
    assert_message(message)
    assert model.requests == []
    assert "switched off in Settings (LLM_ENABLED)" in message["claims"][0]["text"]


def test_a_provider_label_is_refused_with_the_setting_named(turn, kit):
    message, model = turn("CPU of app01?", [], model=kit.model_config(provider="OpenAI"))
    assert model.requests == []
    assert "LLM_PROVIDER holds the label 'OpenAI' instead of the key 'openai'" in message["claims"][0]["text"]


def test_the_environment_override_is_honoured_on_the_dev_channel_only(turn, kit, runtime):
    from pyxbotagent.testing import chat_context
    environ = {"PYXBOT_AGENT_MODEL_OVERRIDE": "1", "PYXBOT_AGENT_MODEL_MODEL": "gpt-4.1", "PYXBOT_AGENT_MODEL_API_KEY": "sk-override-0000"}
    chat, model = turn("CPU of app01?", [], model=None, environ=environ)
    assert model.requests == [] and "no chat model is configured" in chat["claims"][0]["text"]
    dev, model = turn("CPU of app01?", [text("hello")], model=None, environ=environ,
                      context=chat_context(channel="dev"))
    assert len(model.requests) == 1
    assert any("environment override" in step["summary"] for step in dev["trace"])


def test_no_credential_reaches_the_model_the_message_or_the_store(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn("What is the CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("read_metrics", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": TODAY})),
        compose(value_draft("o_1", "r_1", measure)),
    ])
    kept = [one.model_dump(mode="json") for one in store.list_messages(ctx) + store.list_tool_calls(ctx)
            + store.list_model_calls(ctx)]
    everything = json.dumps([model.requests, message, kept])
    for secret in ("not-a-real-key-0123456789", kit.MODEL_KEY):
        assert secret not in everything


def test_a_peak_picked_by_code_is_said_with_its_kind_its_time_and_where_it_came_from(turn, store, ctx, world, fake_ng,
                                                                                      kit):
    from pyxbotagent.tools.sets import pick_from_result
    world.registry.tool("pick_from_result")(pick_from_result)
    measure = kit.seed_cpu(store, ctx)
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ["vm-app01"], "typed": True, "properties": []},
                response=[{"item_id": "vm-app01"}])
    message, _ = turn("What was the CPU peak of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("read_series", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": TODAY})),
        tool_calls(("pick_from_result", {"result_ref": "r_1", "rule": "max"})),
        compose(value_draft("o_1", "r_2", measure)),
    ])
    assert_message(message)
    claim = message["claims"][0]
    assert claim["kind"] == "value" and claim["verification"]["passed"]
    # the peak named leads; the average of the course it was picked from is said beside it
    assert claim["text"] == ("CPU of app01 today so far (Sep 24 00:00-10:00, Europe/Prague): maximum 97.5 % at "
                             "Sep 24 02:00, average 42.5 %.")
    assert claim["values_mode"] == "max" and claim["at"] is not None
    assert claim["source"]["result_refs"] == ["r_2"]
    assert claim["source"]["derived"] == {"operation": "max", "from_result": "r_1"}


def test_a_newest_value_says_when_its_sample_was_taken(turn, store, ctx, world, clock, kit):
    measure = kit.seed_cpu(store, ctx)
    read = tool_calls(("read_metrics", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": TODAY,
                                        "values": "last"}))
    untimed, _ = turn("CPU of app01 right now?", [tool_calls(("search_objects", {"query": "app01"})), read,
                                                  compose(value_draft("o_1", "r_1", measure))])
    assert_message(untimed)
    assert untimed["claims"][0]["values_mode"] == "last"
    assert {"kind": "note", "text": "the time of the newest sample was not given"} in untimed["blocks"][0]["badges"]
    world.latest_sample_at = clock() - 2 * kit.HOUR_MS  # older than the profile's freshness limit
    again = tool_calls(("read_metrics", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": TODAY,
                                         "values": "last", "carried": True}))
    old, _ = turn("and now?", [again, compose(value_draft("o_1", "r_2", measure))])
    assert_message(old)
    badges = old["blocks"][0]["badges"]
    assert {"kind": "stale", "text": "the newest sample is older than the freshness limit"} in badges


def test_a_row_of_another_object_is_never_said_as_the_subjects_value(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, _ = turn("CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("search_objects", {"query": "app02"})),
        tool_calls(("read_metrics", {"subject": {"object_ref": "o_2"}, "measure_ref": measure, "period": TODAY})),
        compose({**value_draft("o_1", "r_1", measure), "row": {"object_ref": "o_1", "position": 0}},
                {**value_draft("o_1", "r_1", measure), "row": {"object_ref": "o_2"}}),
        # the failed checks go back to the model once; it sends the same drafts again
        compose({**value_draft("o_1", "r_1", measure), "row": {"object_ref": "o_1", "position": 0}},
                {**value_draft("o_1", "r_1", measure), "row": {"object_ref": "o_2"}}),
    ])
    assert_message(message)
    for claim in message["claims"]:
        assert claim["kind"] == "unavailable" and claim["failed_claim_kind"] == "value"
        assert claim["verification"]["failed"][0].startswith("R-ROW-FOR-TARGET")
    assert "40.5" not in json.dumps(message["blocks"])


@pytest.mark.usefixtures("chosen_windows_allowed")
def test_a_window_a_default_stood_in_for_is_marked_assumed(turn, store, ctx, world, kit):
    measure = kit.seed_cpu(store, ctx)
    world.window_note = "no period was said; today so far is assumed"
    message, _ = turn("CPU of app01?", [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("read_metrics", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": TODAY})),
        compose(value_draft("o_1", "r_1", measure)),
    ])
    assert_message(message)
    block = message["blocks"][0]
    assert {"kind": "assumed", "text": "no period was said; today so far is assumed"} in block["badges"]
    assert block["config"]["window"]["assumed"] is True


def test_the_access_check_leaves_out_a_subject_object_without_a_trace_in_the_data(turn, store, ctx, fake_ng, kit):
    from pyxbotagent.core.refs import Subject
    measure = kit.seed_cpu(store, ctx)
    turn("CPU of app01 and app02 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("search_objects", {"query": "app02"})),
        tool_calls(("read_metrics", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": TODAY})),
        compose(value_draft("o_1", "r_1", measure)),
        compose(value_draft("o_1", "r_1", measure)),  # asked once more about app02
    ])
    # a result read for both objects whose second one NG's access filter dropped at read time: nothing of it is shown
    first = store.get_result(ctx, "r_1")
    ref = store.allocate_ref(ctx, "r")
    store.put_result(ctx, first.model_copy(update={
        "ref": ref, "subject": Subject(object_refs=["o_1", "o_2"], measure_refs=[measure]),
        "missing_ids": ["vm-app02"]}), store.read_result_data(ctx, "r_1"))
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ["vm-app01"], "typed": True, "properties": []},
                response=[{"item_id": "vm-app01"}])
    message, _ = turn("say it again", [compose(value_draft("o_1", ref, measure))])
    assert_message(message)
    assert message["claims"][0]["kind"] == "value" and message["claims"][0]["value"]["number"] == 25.0
