"""After a failure the model gets one more try at the same thing (by refusal code + subject, not by argument wording);
after a second failure that road is closed and only compose_answer is asked for. None of the notes to the model
must ever reach the person."""

from __future__ import annotations

import pytest

import json
from typing import Any

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core.envelope import RefsOut, ToolAnswer
from pyxbotagent.core.errors import Refusal

TODAY = {"kind": "calendar", "calendar": "today"}
YESTERDAY = {"kind": "calendar", "calendar": "yesterday"}
LATEST = {"kind": "latest"}
DOOR = "exporter/timeseries/aggregate"
#: Wording the loop uses for the model that must never leak to the person.
NOTES_TO_THE_MODEL = ("already tried", "road is closed", "compose now", "did not answer twice")


def ng_fell() -> Refusal:
    return Refusal("ng_error", f"The public API did not answer on {DOOR} (connection).",
                   detail={"status": None, "path": DOOR, "kind": "connection"})


def _told(model, call: int) -> dict[str, Any]:
    """The answer the model read right before its call number `call` (from 1)."""
    return json.loads(model.requests[call - 1]["messages"][-1]["content"])


def _choices(model) -> list[Any]:
    return [one["tool_choice"] for one in model.requests]


def _read(subject: dict[str, Any], measure: str, period: dict[str, Any]):
    return tool_calls(("read_metrics", {"subject": subject, "measure_ref": measure, "period": period,
                                        "values": "avg"}))


def _unavailable(reason: str):
    return tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "result_refs": [],
                                                       "unavailable_reason": reason}]}))


def _reads(world) -> int:
    return [name for name, _ in world.sentences].count("read_metrics")


def _said_to_the_person(message: dict[str, Any]) -> str:
    return json.dumps(message).lower()


COMPOSE = {"name": "compose_answer"}


@pytest.mark.usefixtures("chosen_windows_allowed")
def test_after_ng_failed_twice_on_one_door_for_one_subject_only_the_answer_is_asked(turn, world, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    world.refuse_metrics = ng_fell()
    app = {"object_ref": "o_1"}
    message, model = turn("What is the CPU of app01?", [
        tool_calls(("search_objects", {"query": "app01"})),
        _read(app, measure, TODAY),       # NG fails
        _read(app, measure, LATEST),      # another period: the one more try, and NG fails again
        _read(app, measure, YESTERDAY),   # a third period: not run
        _unavailable("ng_error"),
    ])
    assert _reads(world) == 2
    # the first failure left the choice of tool to the model; after the second only the answer is asked
    assert _choices(model) == ["required", "required", "required", COMPOSE, COMPOSE]
    # the tools offered never changed
    assert all(one["tools"] == model.requests[0]["tools"] for one in model.requests)
    told = _told(model, 5)["error"]
    assert told["code"] == "ng_error" and told["message"] == ng_fell().message
    assert told["detail"]["already_tried"] is True and told["detail"]["path"] == DOOR
    assert "compose" in told["detail"]["next_step"]
    claim = message["claims"][0]
    assert claim["kind"] == "unavailable" and claim["reason_code"] == "ng_error"
    said = _said_to_the_person(message)
    assert not any(note in said for note in NOTES_TO_THE_MODEL)


def test_the_measure_is_not_part_of_what_the_read_is_about(turn, world, store, ctx, kit):
    first, second = kit.seed_cpu(store, ctx), kit.seed_cpu(store, ctx)
    world.refuse_metrics = ng_fell()
    app = {"object_ref": "o_1"}
    _message, model = turn("What is the CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        _read(app, first, TODAY), _read(app, first, TODAY),   # the same read may be tried once more after NG failed
        _read(app, second, TODAY),                            # another measure of the same object: not run
        _unavailable("ng_error"),
    ])
    assert _reads(world) == 2
    assert _told(model, 5)["error"]["detail"]["already_tried"] is True
    assert _choices(model)[3:] == [COMPOSE, COMPOSE]


def test_another_subject_is_another_road(turn, world, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    world.refuse_metrics = ng_fell()

    def ng_answers_again(request: dict[str, Any]) -> dict[str, Any]:
        world.refuse_metrics = None
        return _read({"object_ref": "o_2"}, measure, TODAY)

    message, _model = turn("What is the CPU of app01 and app02 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("search_objects", {"query": "app02"})),
        _read({"object_ref": "o_1"}, measure, TODAY), _read({"object_ref": "o_1"}, measure, TODAY),
        ng_answers_again,
        _unavailable("ng_error"),
        _unavailable("ng_error"),  # asked once more about app02, which was read
    ])
    # both reads of app01 ran and failed, and the read of app02 ran as well
    assert _reads(world) == 3
    assert [step["refusal_code"] for step in message["trace"] if step.get("tool") == "read_metrics"] == \
        ["ng_error", "ng_error", None]


def _property_tools(world) -> dict[str, list[dict[str, Any]]]:
    ran: dict[str, list[dict[str, Any]]] = {"read_properties": [], "capabilities": []}

    @world.registry.tool("capabilities")
    def capabilities(tctx, store, ng, args):
        ran["capabilities"].append(args)
        return ToolAnswer(tool="capabilities", refs_out=RefsOut(), summary={"metrics": 1},
                          extras={"measures": [], "grain": {"platform": "vmware", "kind": "vm"}})

    @world.registry.tool("read_properties")
    def read_properties(tctx, store, ng, args):
        ran["read_properties"].append(args)
        raise Refusal("malformed_request", "properties are named by their refs.")

    return ran


def _properties(names: list[str]):
    return tool_calls(("read_properties", {"subject": {"object_ref": "o_1"}, "properties": names}))


@pytest.mark.usefixtures("chosen_windows_allowed")
def test_a_mistake_made_twice_closes_that_road_and_no_other(turn, world, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    ran = _property_tools(world)
    value = {"kind": "value", "subject": {"object_refs": ["o_1"], "selection_ref": None}, "result_refs": ["r_1"],
             "measure_ref": measure, "row": {"object_ref": "o_1"}}
    message, model = turn("What is the CPU of app01?", [
        tool_calls(("search_objects", {"query": "app01"})),
        _properties(["cpu"]), _properties(["cpu_util"]),   # two mistakes of the same kind on app01
        _properties(["processor"]),                        # a third: not run
        tool_calls(("capabilities", {"object_ref": "o_1"})),
        _read({"object_ref": "o_1"}, measure, TODAY),
        tool_calls(("compose_answer", {"claims": [value]})),
    ])
    assert len(ran["read_properties"]) == 2 and len(ran["capabilities"]) == 1 and _reads(world) == 1
    told = _told(model, 5)["error"]
    assert told["code"] == "malformed_request" and told["detail"]["already_tried"] is True
    assert "another way" in told["detail"]["next_step"]
    # the model's own mistake never forces the answer: every request still let it choose a tool
    assert set(map(str, _choices(model))) == {"required"}
    claim = message["claims"][0]
    assert claim["kind"] == "value" and claim["verification"]["passed"] and claim["value"]["number"] == 25.0
    said = _said_to_the_person(message)
    assert not any(note in said for note in NOTES_TO_THE_MODEL)


def test_a_right_answer_after_one_more_try_still_comes(turn, world):
    ran: list[dict[str, Any]] = []

    @world.registry.tool("list_objects")
    def list_objects(tctx, store, ng, args):
        ran.append(args)
        if args["scope"]["kind"] == "servers":
            raise Refusal("unknown_scope_value", "'servers' is not a kind NG lists.")
        return ToolAnswer(tool="list_objects", refs_out=RefsOut(), summary={"listed": 3}, extras={})

    _message, model = turn("List the hosts.", [
        tool_calls(("list_objects", {"scope": {"kind": "servers"}})),
        tool_calls(("list_objects", {"scope": {"kind": "host"}})),
        _unavailable("unsupported"),
    ])
    assert len(ran) == 2
    assert "already_tried" not in json.dumps(_told(model, 3))
    assert _choices(model) == ["required", "required", "required"]


def test_another_held_measure_after_two_refused_measures_is_another_road():
    # 4 Oct (vmware-2693): p_7 and m_18 refused for aggregate_related on the same parent, then the right p_17 was
    # "not run again"; a changed measure ref is another road, a written-out property name is not
    from pyxbotagent.agent.loop import road_of
    first = road_of("aggregate_related", {"parent_ref": "o_1", "measure_ref": "p_7"}, "wrong_ref_kind", {})
    other = road_of("aggregate_related", {"parent_ref": "o_1", "measure_ref": "p_17"}, "wrong_ref_kind", {})
    assert first != other
    guessed = road_of("read_properties", {"subject": {"object_ref": "o_1"}, "properties": ["cpu"]},
                      "malformed_request", {})
    again = road_of("read_properties", {"subject": {"object_ref": "o_1"}, "properties": ["processor"]},
                    "malformed_request", {})
    assert guessed == again

