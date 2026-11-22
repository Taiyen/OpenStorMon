"""Whole turns: a follow-up that reads the last answer's measure without looking it up is refused once before the
tool runs, and when the read carries it the answer says so in one line, built by code."""

from __future__ import annotations

import json
from typing import Any

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core.errors import Refusal
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef

YESTERDAY = {"kind": "calendar", "calendar": "yesterday"}
SAID = "Assumed from your previous question: the same measure (CPU). Name the measure if you meant another."


def read_cpu(obj: str, measure: str, **more: Any) -> dict[str, Any]:
    return tool_calls(("read_metrics", {"subject": {"object_ref": obj}, "measure_ref": measure, "period": YESTERDAY,
                                        **more}))


def value(obj: str, result: str) -> dict[str, Any]:
    return {"kind": "value", "result_refs": [result], "row": {"object_ref": obj}}


def compose(*claims: dict[str, Any]) -> dict[str, Any]:
    return tool_calls(("compose_answer", {"claims": list(claims), "language": "en"}))


def badges(message: dict[str, Any]) -> list[str]:
    return [badge["text"] for block in message["blocks"] for badge in block.get("badges") or []]


def refusals(message: dict[str, Any]) -> list[str]:
    return [step["refusal_code"] for step in message["trace"] if step["refusal_code"]]


def first_turn(turn, store, ctx, kit) -> str:
    measure = kit.seed_cpu(store, ctx)
    first, _model = turn("What was the CPU of app01 yesterday?", [
        tool_calls(("search_objects", {"query": "app01"})), read_cpu("o_1", measure), compose(value("o_1", "r_1"))])
    assert first["claims"][0]["verification"]["passed"]
    return measure


def test_totals_under_another_object_read_with_the_last_answers_measure_say_it_was_assumed(turn, store, ctx, kit,
                                                                                          world):
    # dbcc6a03 turn 3: the last answer's measure read for "totals", with no lookup and no carried
    measure = first_turn(turn, store, ctx, kit)
    reads_before = len(world.sentences)
    message, _model = turn("show all totals under app02", [
        tool_calls(("search_objects", {"query": "app02"})), read_cpu("o_2", measure), compose(value("o_2", "r_2"))])
    # read at once, no call spent on a refusal
    assert refusals(message) == []
    assert [tool for tool, _sentence in world.sentences[reads_before:]] == ["search_objects", "read_metrics"]
    claim = message["claims"][0]
    assert claim["verification"]["passed"] and claim["value"]["number"] == 40.5
    assert badges(message).count(SAID) == 1
    assert any(check.startswith(f"R-CARRIED: {measure} came how carried") for check in claim["verification"]["checks"])
    assert store.get_result(ctx, "r_2").summary["measure_carried"] == {"previous": [measure]}


def test_the_gate_answers_an_older_measure_before_the_tool_refuses_the_kind(turn, store, ctx, kit, world):
    first_turn(turn, store, ctx, kit)
    memory = store.allocate_ref(ctx, "m")
    store.put_measure_ref(ctx, MeasureRef(ref=memory, measure_kind="metric", grain=Grain(platform="vmware", kind="vm"),
                                          key="mem_util", unit="%", label="Memory", source="ng-metadata",
                                          origin=MeasureOrigin(turn_seq=1, how="capabilities")))
    world.refuse_metrics = Refusal("unknown_measure", "Memory is a measure of a VM; it cannot be read on app02.")
    message, model = turn("show all totals under app02", [
        tool_calls(("search_objects", {"query": "app02"})),
        read_cpu("o_2", memory),
        read_cpu("o_2", memory),
        compose({"kind": "unavailable", "unavailable_reason": "unknown_measure", "result_refs": []}),
    ])
    # the measure kept from an older question is said first; the kind is the tool's to say after that
    assert refusals(message)[:2] == ["malformed_request", "unknown_measure"]
    told = json.loads(model.requests[2]["messages"][-1]["content"])["error"]["message"]
    assert "found for an earlier question" in told


def test_one_line_per_answer_names_every_measure_it_carried(turn, store, ctx, kit):
    cpu = kit.seed_cpu(store, ctx)
    memory = store.allocate_ref(ctx, "m")
    store.put_measure_ref(ctx, MeasureRef(ref=memory, measure_kind="metric", grain=Grain(platform="vmware", kind="vm"),
                                          key="mem_util", unit="%", label="Memory", source="ng-metadata",
                                          origin=MeasureOrigin(turn_seq=1, how="capabilities")))
    first, _model = turn("What were the CPU and the memory of app01 yesterday?", [
        tool_calls(("search_objects", {"query": "app01"})), read_cpu("o_1", cpu), read_cpu("o_1", memory),
        compose(value("o_1", "r_1"), value("o_1", "r_2"))])
    assert [claim["verification"]["passed"] for claim in first["claims"]] == [True, True]
    message, _model = turn("and app02?", [
        tool_calls(("search_objects", {"query": "app02"})),
        read_cpu("o_2", cpu, carried=True), read_cpu("o_2", memory, carried=True),
        compose(value("o_2", "r_3"), value("o_2", "r_4")),
    ])
    assert [claim["verification"]["passed"] for claim in message["claims"]] == [True, True]
    assert [text for text in badges(message) if text.startswith("Assumed from")] == [
        "Assumed from your previous question: the same measures (CPU and Memory). Name the measures if you meant "
        "others."]
    assert all(any(check.startswith("R-CARRIED") for check in claim["verification"]["checks"])
               for claim in message["claims"])


def test_a_measure_an_older_question_found_is_said_as_not_looked_up_again(turn, store, ctx, kit):
    measure = first_turn(turn, store, ctx, kit)
    memory = store.allocate_ref(ctx, "m")
    store.put_measure_ref(ctx, MeasureRef(ref=memory, measure_kind="metric", grain=Grain(platform="vmware", kind="vm"),
                                          key="mem_util", unit="%", label="Memory", source="ng-metadata",
                                          origin=MeasureOrigin(turn_seq=1, how="capabilities")))
    # the last answer read the CPU: the memory was only offered, so carried does not keep it; sent again, it passes
    message, model = turn("and its memory?", [
        read_cpu("o_1", memory, carried=True), read_cpu("o_1", memory, carried=True), compose(value("o_1", "r_2"))])
    told = json.loads(model.requests[1]["messages"][-1]["content"])["error"]
    assert told["detail"]["measure_refs"] == [memory] and "keeps only a measure the last answer read" in \
        told["detail"]["next_step"]
    assert message["claims"][0]["verification"]["passed"] and measure != memory
    assert [text for text in badges(message) if "earlier" in text] == [
        "Not looked up again for this question: the measure Memory, found for an earlier one. Name the measure if you "
        "meant another."]


def test_the_model_reads_the_last_measure_as_an_offer_and_the_history_without_refs(turn, store, ctx, kit):
    measure = first_turn(turn, store, ctx, kit)
    _message, model = turn("and app02?", [
        tool_calls(("search_objects", {"query": "app02"})), read_cpu("o_2", measure, carried=True),
        compose(value("o_2", "r_2"))])
    messages = model.requests[0]["messages"]
    state = next(one["content"] for one in messages if (one["content"] or "").startswith("Working state"))
    assert ("- The last answer read: m_1 CPU (%) on vmware vm. An offer, not this question's measure: read it again "
            "only when the sentence returns to it, with carried: true.") in state.splitlines()
    assert "- Measure:" not in state
    said_before = [one["content"] for one in messages if one["role"] == "assistant"]
    assert said_before and "Follow-up questions will be about" in said_before[0]
    assert "refs" not in said_before[0] and "m_1" not in said_before[0]
