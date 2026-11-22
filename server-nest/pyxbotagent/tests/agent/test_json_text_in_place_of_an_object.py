from __future__ import annotations

import json

from pyxbotagent.adapters.arguments import expects_object, objects_from_json_text
from pyxbotagent.adapters.scripted import tool_calls

TODAY = {"kind": "calendar", "calendar": "today"}
SUBJECT_TEXT = '{"object_ref":"o_1"}'


def value_draft(obj: str, result: str, measure: str) -> dict:
    return {"kind": "value", "subject": {"object_refs": [obj], "selection_ref": None}, "result_refs": [result],
            "measure_ref": measure, "row": {"object_ref": obj}}


def unavailable() -> dict:
    return {"kind": "unavailable", "result_refs": [], "unavailable_reason": "no_access"}


def read_cpu(subject, measure: str):
    return tool_calls(("read_metrics", {"subject": subject, "measure_ref": measure, "period": TODAY}))


def read_as(message: dict) -> list[str]:
    return [step["summary"] for step in message["trace"] if "was read as the object" in step["summary"]]


def test_only_a_place_that_asks_for_an_object_and_nothing_else_is_one():
    obj = {"type": "object", "properties": {"a": {"type": "string"}}}
    assert expects_object(obj)
    assert expects_object({"oneOf": [obj, {"type": "object", "properties": {"b": {"type": "string"}}}]})
    assert expects_object({"anyOf": [obj, {"type": "null"}]})
    assert not expects_object({"anyOf": [obj, {"type": "string"}]})
    assert not expects_object({"type": ["object", "string"]})
    assert not expects_object({"enum": ["avg", "max"]})
    assert not expects_object({"description": "anything"})
    assert not expects_object({"anyOf": [obj, {"description": "anything"}]})


def test_a_place_that_also_takes_a_string_keeps_the_string():
    schema = {"type": "object", "properties": {"subject": {"anyOf": [{"type": "string"}, {"type": "object"}]}}}
    args, read = objects_from_json_text({"subject": SUBJECT_TEXT}, schema)
    assert args == {"subject": SUBJECT_TEXT} and read == []


def test_only_a_string_the_json_parser_reads_as_an_object_is_read_as_one():
    schema = {"type": "object", "properties": {"subject": {"type": "object"}}}
    for sent in ("o_1", '"o_1"', '["o_1"]', "{'object_ref': 'o_1'}", '{"object_ref": "o_1"', "", "null"):
        args, read = objects_from_json_text({"subject": sent}, schema)
        assert args == {"subject": sent} and read == [], sent
    args, read = objects_from_json_text({"subject": SUBJECT_TEXT}, schema)
    assert args == {"subject": {"object_ref": "o_1"}}
    assert [(one.path, one.sent, one.read) for one in read] == [("subject", SUBJECT_TEXT, {"object_ref": "o_1"})]


def test_every_place_the_schema_asks_for_an_object_is_one_nested_and_in_lists_too():
    schema = {"type": "object", "properties": {"claims": {"type": "array", "items": {
        "type": "object", "properties": {"subject": {"anyOf": [{"type": "object"}, {"type": "null"}]},
                                         "kind": {"enum": ["value", "count"]}}}}}}
    draft = {"kind": "value", "subject": '{"object_refs": ["o_1"]}'}
    args, read = objects_from_json_text({"claims": [json.dumps(draft), {"kind": "count", "subject": None}]}, schema)
    assert args == {"claims": [{"kind": "value", "subject": {"object_refs": ["o_1"]}},
                               {"kind": "count", "subject": None}]}
    assert [one.path for one in read] == ["claims[0]", "claims[0].subject"]


def test_the_arguments_sent_are_never_changed_in_place():
    sent = {"subject": SUBJECT_TEXT}
    objects_from_json_text(sent, {"type": "object", "properties": {"subject": {"type": "object"}}})
    assert sent == {"subject": SUBJECT_TEXT}


def test_a_subject_sent_as_json_text_is_read_as_the_object_and_the_trace_keeps_both(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn("What is the CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        read_cpu(SUBJECT_TEXT, measure),
        tool_calls(("compose_answer", {"claims": [value_draft("o_1", "r_1", measure)]})),
    ])
    assert message["claims"][0]["kind"] == "value" and message["claims"][0]["value"]["number"] == 25.0
    [said] = read_as(message)
    assert json.dumps(SUBJECT_TEXT) in said and json.dumps({"object_ref": "o_1"}) in said
    # the tool ran with the object; what the model reads back is its call as it sent it
    kept = [one for one in store.list_tool_calls(ctx) if one.tool == "read_metrics"]
    assert kept and kept[-1].args["subject"] == {"object_ref": "o_1"}
    step = next(one for one in model.requests[2]["messages"] if one["role"] == "assistant" and one["tool_calls"]
                and one["tool_calls"][0]["name"] == "read_metrics")
    assert step["tool_calls"][0]["arguments"]["subject"] == SUBJECT_TEXT


def test_an_object_read_from_json_text_still_goes_through_the_tools_own_check(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn("What is the CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        read_cpu('{"object_rf": "o_1"}', measure),
        *[tool_calls(("compose_answer", {"claims": [unavailable()]}))] * 3,
    ])
    refused = [step for step in message["trace"] if step["tool"] == "read_metrics" and not step["ok"]]
    assert refused and refused[0]["refusal_code"] == "malformed_request"
    assert len(read_as(message)) == 1


def test_a_bare_ref_in_place_of_an_object_is_refused_as_before(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn("What is the CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        read_cpu("o_1", measure),
        *[tool_calls(("compose_answer", {"claims": [unavailable()]}))] * 3,
    ])
    refused = [step for step in message["trace"] if step["tool"] == "read_metrics" and not step["ok"]]
    assert refused and refused[0]["refusal_code"] == "malformed_request"
    assert read_as(message) == []
    kept = [one for one in store.list_tool_calls(ctx) if one.tool == "read_metrics"]
    assert all(one.args.get("subject") == "o_1" for one in kept)
