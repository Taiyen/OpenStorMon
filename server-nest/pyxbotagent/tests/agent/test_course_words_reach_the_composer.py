from __future__ import annotations

from typing import Any

from pyxbotagent.adapters.scripted import tool_calls

TODAY = {"kind": "calendar", "calendar": "today"}


def _series_turn(turn, measure: str, sentence: str, *rows: dict[str, Any]):
    drafts = [{"kind": "value", "subject": {"object_refs": ["o_1"], "selection_ref": None}, "result_refs": ["r_1"],
               "measure_ref": measure, "row": {"object_ref": "o_1", **row}} for row in rows]
    message, _model = turn(sentence, [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("read_series", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": TODAY})),
        tool_calls(("compose_answer", {"claims": drafts})),
    ])
    return message


def test_the_average_named_in_the_sentence_is_the_one_value(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message = _series_turn(turn, measure, "What was the average CPU of app01 today?", {})
    # the average named leads; the peak of the same course is said beside it, above the card
    assert [block["type"] for block in message["blocks"]] == ["text", "value"]
    [claim] = message["claims"]
    assert claim["values_mode"] == "avg" and claim["value"]["number"] == 42.5
    assert "average 42.5 %, peak 97.5 %" in claim["text"]


def test_counterexample_a_sentence_naming_no_statistic_gets_the_course_and_no_extra_pick(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message = _series_turn(turn, measure, "Show CPU of app01 today", {}, {"pick": "max"})
    assert [block["type"] for block in message["blocks"]] == ["text", "timeseries"]
    [claim] = message["claims"]
    assert "average 42.5 %, peak 97.5 %" in claim["text"]


def _value(measure: str, result: str) -> dict[str, Any]:
    return {"kind": "value", "subject": {"object_refs": ["o_1"], "selection_ref": None}, "result_refs": [result],
            "measure_ref": measure, "row": {"object_ref": "o_1"}}


def _with_picks(world, fake_ng) -> None:
    from pyxbotagent.tools.sets import pick_from_result
    world.registry.tool("pick_from_result")(pick_from_result)
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ["vm-app01"], "typed": True, "properties": []},
                response=[{"item_id": "vm-app01"}])


def test_the_drafts_put_right_are_weighed_by_the_same_words(turn, world, store, ctx, fake_ng, kit):
    # a max/min the model picks beside the course belongs to the same sentence, so it's left out too
    _with_picks(world, fake_ng)
    measure = kit.seed_cpu(store, ctx)
    drafts = [_value(measure, "r_1"), _value(measure, "r_2"), _value(measure, "r_3")]
    message, _model = turn("What is the CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("read_series", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": TODAY})),
        tool_calls(("pick_from_result", {"result_ref": "r_1", "rule": "max"})),
        tool_calls(("pick_from_result", {"result_ref": "r_1", "rule": "min"})),
        # a comparison over one period fails a check the model can put right, so it is asked once to do so
        tool_calls(("compose_answer", {"claims": [{"kind": "comparison", "result_refs": ["r_1"],
                                                   "row": {"object_ref": "o_1"}}, *drafts]})),
        tool_calls(("compose_answer", {"claims": drafts})),
    ])
    assert any("put its drafts right" in step["summary"] for step in message["trace"])
    assert [block["type"] for block in message["blocks"]] == ["text", "timeseries"]
    [claim] = message["claims"]
    assert "average 42.5 %, peak 97.5 %" in claim["text"] and "minimum" not in claim["text"]


def test_a_turn_without_words_leaves_the_drafts_as_sent(turn, world, store, ctx, fake_ng, kit):
    # no words to weigh a pick by (e.g. a click with no sentence): the model's pick stands as sent
    _with_picks(world, fake_ng)
    measure = kit.seed_cpu(store, ctx)
    turn("Show CPU of app01 today", [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("read_series", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": TODAY})),
        tool_calls(("compose_answer", {"claims": [_value(measure, "r_1")]})),
    ])
    message, _model = turn("", [
        tool_calls(("pick_from_result", {"result_ref": "r_1", "rule": "max"})),
        tool_calls(("compose_answer", {"claims": [_value(measure, "r_2")]})),
    ], answer_to={"question_id": "q_99", "option_id": "1"})
    assert [block["type"] for block in message["blocks"]] == ["value"]
    [claim] = message["claims"]
    assert claim["value"]["number"] == 97.5 and claim["source"]["result_refs"] == ["r_2"]


def test_composing_again_carries_every_fact_of_the_turn(store, ctx, clock):
    # re-composing the same turn keeps everything except what one answer said and asked
    from dataclasses import fields

    from pyxbotagent.compose import ComposeEnv
    from pyxbotagent.core.period import periods_said

    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=3, state_freshness_s=60,
                     fresh_results={"r_1"}, answered=[("read_series", {})],
                     said=periods_said("What is the CPU of app01 today?"))
    env.drafts = [{"kind": "value"}]
    env.beside_reads.add(("r_1", "note", "said once"))
    env._access["r_1"] = "checked"
    env._question_made = True
    again = env.again()
    left_behind = {"drafts", "beside_reads", "title_names", "_question_made"}
    assert (again.drafts, again.beside_reads, again._question_made) == ([], set(), False)
    for one in fields(ComposeEnv):
        if one.name not in left_behind:
            assert getattr(again, one.name) is getattr(env, one.name), one.name
