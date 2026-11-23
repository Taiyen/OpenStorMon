"""Q09b integration checks the loop's outcome classification and standing-window caller."""

import json

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.loop import standing_period
from pyxbotagent.core.envelope import empty_meaning
from pyxbotagent.core.errors import Refusal

TODAY = {"kind": "calendar", "calendar": "today"}
YESTERDAY = {"kind": "calendar", "calendar": "yesterday"}


def read(obj, measure, period):
    return tool_calls(("read_metrics", {"subject": {"object_ref": obj}, "measure_ref": measure, "period": period}))


def compose(obj, result, measure):
    return tool_calls(("compose_answer", {"claims": [{"kind": "value", "subject": {"object_refs": [obj]},
                         "result_refs": [result], "measure_ref": measure, "row": {"object_ref": obj}}]}))


@pytest.mark.usefixtures("chosen_windows_allowed")
def test_empty_implicit_read_allows_a_corrected_window_and_keeps_both_results(turn, store, ctx, kit, world,
                                                                           monkeypatch):
    original = world.registry.call

    def with_empty_result(name, tctx, held, ng, args):
        outcome = original(name, tctx, held, ng, args)
        if name == "read_metrics" and outcome.ok and all(row["value"] is None for row in outcome.answer.rows):
            outcome.answer.empty = empty_meaning("read_metrics/objects")
            ref = outcome.answer.refs_out.result_ref
            result = held.get_result(tctx.call, ref)
            result.empty = outcome.answer.empty
            held.put_result(tctx.call, result, held.read_result_data(tctx.call, ref))
        return outcome

    monkeypatch.setattr(world.registry, "call", with_empty_result)
    measure = kit.seed_cpu(store, ctx)
    message, model = turn("CPU of web01 and app01?", [
        tool_calls(("search_objects", {"query": "web01"}), ("search_objects", {"query": "app01"})),
        read("o_1", measure, TODAY), read("o_2", measure, YESTERDAY),
        tool_calls(("compose_answer", {"claims": [
            {"kind": "absence", "subject": {"object_refs": ["o_1"]}, "result_refs": ["r_1"],
             "measure_ref": measure},
            {"kind": "value", "subject": {"object_refs": ["o_2"]}, "result_refs": ["r_2"],
             "measure_ref": measure, "row": {"object_ref": "o_2"}},
        ], "language": "en"})),
    ])
    assert [name for name, _ in world.sentences].count("read_metrics") == 2
    results = store.list_results(ctx)
    assert len(results) == 2
    assert [one.summary["period_binding"] for one in results] == [False, True]
    assert all(one.window.note for one in results)
    assert standing_period(results).calendar == "yesterday"
    assert any(claim.get("value", {}).get("number") == 25 for claim in message["claims"])


@pytest.mark.parametrize("sentence, period, expected", [
    ("CPU of web01?", TODAY, None),
    ("CPU of web01 today?", TODAY, "today"),
    ("CPU web01 dnes?", {**TODAY, "words": "dnes"}, "today"),
])
@pytest.mark.usefixtures("chosen_windows_allowed")
def test_empty_result_keeps_only_a_user_named_period_for_the_next_turn(turn, store, ctx, kit,
                                                                     sentence, period, expected):
    measure = kit.seed_cpu(store, ctx)
    turn(sentence, [tool_calls(("search_objects", {"query": "web01"})),
                    read("o_1", measure, period), compose("o_1", "r_1", measure)])
    result = store.get_result(ctx, "r_1")
    assert result.summary["period_binding"] is (expected is not None)
    standing = standing_period(store.list_results(ctx))
    assert getattr(standing, "calendar", None) == expected


def test_czech_explicit_empty_period_prevents_looking_elsewhere(turn, store, ctx, kit, world):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn("CPU web01 dnes?", [
        tool_calls(("search_objects", {"query": "web01"})),
        read("o_1", measure, {**TODAY, "words": "dnes"}),
        read("o_1", measure, YESTERDAY), compose("o_1", "r_1", measure),
    ])
    told = json.loads(model.requests[3]["messages"][-1]["content"])["error"]
    assert told["code"] == "period_mismatch"
    assert [name for name, _ in world.sentences].count("read_metrics") == 1
    assert store.get_result(ctx, "r_1").summary["period_binding"] is True


@pytest.mark.usefixtures("chosen_windows_allowed")
def test_measured_zero_chooses_an_implicit_window(turn, store, ctx, kit, world, monkeypatch):
    # a measured zero is data: its window binds the turn and the conversation, and the answer is the zero over it; a
    # read of another window afterwards is made as sent, says so, and never becomes the window the turn or the
    # conversation reads
    monkeypatch.setitem(kit.VALUES, "vm-app01", 0.0)
    measure = kit.seed_cpu(store, ctx)
    asked = {"asked": [{"form": "value", "about": ["o_1"], "quantity": "CPU"}]}
    message, model = turn("CPU of app01?", [
        tool_calls(("search_objects", {"query": "app01"})), read("o_1", measure, TODAY),
        read("o_1", measure, YESTERDAY), compose("o_1", "r_1", measure),
        tool_calls(("compose_answer", {**compose("o_1", "r_1", measure)["tool_calls"][0]["arguments"], **asked})),
    ])
    assert store.get_result(ctx, "r_1").summary["period_binding"] is True
    second = store.get_result(ctx, "r_2").summary
    assert second["read_as_sent_why"] == ["this_turn"] and second["period_binding"] is False
    assert standing_period(store.list_results(ctx)).to_json()["calendar"] == "today"
    values = [claim for claim in message["claims"] if claim["kind"] == "value"]
    assert [claim["value"]["number"] for claim in values] == [0]
    assert values[0]["source"]["result_refs"] == ["r_1"] and values[0]["verification"]["passed"]


@pytest.mark.parametrize("refusal", ["ng_error", "unsupported"])
def test_explicit_period_survives_a_reader_refusal(turn, store, ctx, kit, world, refusal):
    measure = kit.seed_cpu(store, ctx)
    world.refuse_metrics = Refusal(refusal, "This reader cannot answer the selected objects.")
    message, model = turn("CPU app01 včera?", [
        tool_calls(("search_objects", {"query": "app01"})),
        read("o_1", measure, {**YESTERDAY, "words": "včera"}), read("o_1", measure, TODAY),
        tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "result_refs": [],
                    "unavailable_reason": refusal}], "language": "en"})),
    ])
    error = json.loads(model.requests[3]["messages"][-1]["content"])["error"]
    assert error["code"] == "period_mismatch"
    assert [name for name, _ in world.sentences].count("read_metrics") == 1
