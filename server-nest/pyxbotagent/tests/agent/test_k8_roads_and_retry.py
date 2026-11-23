"""A refused call put right is another call: only the very same call, or one that names the same words again, is not
run a third time, and what the model is told fits the call it made. An answer that nothing could be read still
reaches the person when no result was stored. Every name, id and number here is a placeholder."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.loop import ALREADY_TRIED
from pyxbotagent.core.envelope import RefsOut, ToolAnswer
from pyxbotagent.core.errors import Refusal

#: Wording the loop uses for the model that must never reach the person.
NOTES_TO_THE_MODEL = ("already tried", "road is closed", "not run", "subject words", "was told")
COMPOSE = {"name": "compose_answer"}


def _told(model, call: int) -> dict[str, Any]:
    """What the model read right before its call number `call` (from 1)."""
    return json.loads(model.requests[call - 1]["messages"][-1]["content"])


def _choices(model) -> list[Any]:
    return [one["tool_choice"] for one in model.requests]


def _listing(world, known: set[str]) -> list[dict[str, Any]]:
    """A stand-in list_objects that knows only the platforms `known` and says the word it refuses."""
    ran: list[dict[str, Any]] = []

    @world.registry.tool("list_objects")
    def list_objects(tctx, store, ng, args):
        ran.append(args)
        platform = args["scope"].get("platform")
        if platform not in known:
            raise Refusal("unknown_scope_value", f"platform {platform!r} is not a platform NG lists for this "
                                                 "installation.")
        return ToolAnswer(tool="list_objects", refs_out=RefsOut(), summary={"listed": 3},
                          extras={"count": 3, "count_only": False})

    return ran


def _list(platform: str, kind: str = "server", **more: Any):
    return tool_calls(("list_objects", {"scope": {"platform": platform, "kind": kind, **more}}))


def _unavailable(reason: str, **draft: Any):
    return tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "unavailable_reason": reason,
                                                       **draft}]}))


def _tool_steps(message: dict[str, Any], tool: str) -> list[dict[str, Any]]:
    return [step for step in message["trace"] if step.get("tool") == tool]


@pytest.mark.parametrize("wrong, other_wrong, right", [
    ("agentos", "osagent", "linux"),
    ("filer", "nasbox", "netapp"),
])
def test_a_call_put_right_after_two_refusals_runs(turn, world, wrong, other_wrong, right):
    ran = _listing(world, {right})
    message, model = turn("List the servers.", [
        _list(wrong), _list(other_wrong),   # two refusals, each of other words
        _list(right),                       # the words put right: another call, so it runs
        _unavailable("unsupported"),
    ])
    assert [one["scope"]["platform"] for one in ran] == [wrong, other_wrong, right]
    # the model read the answer of its own call, not an earlier refusal
    assert "error" not in _told(model, 4) and "already_tried" not in json.dumps(_told(model, 4))
    assert [step["refusal_code"] for step in _tool_steps(message, "list_objects")] == \
        ["unknown_scope_value", "unknown_scope_value", None]


def test_another_platform_than_the_refused_one_is_never_told_the_old_refusal(turn, world):
    ran = _listing(world, {"linux", "as400"})
    _message, model = turn("List the agent servers.", [
        _list("agentos"), _list("agentos", "vm"),
        _list("linux"), _list("as400"),
        _unavailable("unsupported"),
    ])
    assert [one["scope"]["platform"] for one in ran] == ["agentos", "agentos", "linux", "as400"]
    for call in (4, 5):
        assert "agentos" not in json.dumps(_told(model, call))


def test_the_very_same_refused_call_is_still_not_made_again(turn, world):
    ran = _listing(world, {"linux"})
    message, model = turn("List the servers.", [
        _list("agentos"), _list("agentos"),
        _unavailable("unknown_scope_value"),
    ])
    assert len(ran) == 1
    told = _told(model, 3)["error"]
    assert told["message"] == "platform 'agentos' is not a platform NG lists for this installation."
    assert told["detail"]["already_tried"] is True and told["detail"]["next_step"].startswith(ALREADY_TRIED)
    # the trace says the call was not run again, not that it was refused anew
    steps = _tool_steps(message, "list_objects")
    assert "not run again" in steps[-1]["summary"] and " refused (" not in steps[-1]["summary"]


def test_an_empty_value_added_or_a_count_asked_names_the_same_words(turn, world):
    ran = _listing(world, {"linux"})
    message, model = turn("List the servers of the filer.", [
        _list("filer", container_ref=None),
        _list("filer"),                       # the same words without the empty value: runs once more
        tool_calls(("list_objects", {"scope": {"platform": "filer", "kind": "server"}, "count_only": True})),
        _unavailable("unknown_scope_value"),
    ])
    assert len(ran) == 2
    told = _told(model, 4)["error"]
    assert told["detail"]["already_tried"] is True and told["detail"]["road_closed"] is True
    # the words are the refused call's own, so its refusal fits; the model is told its call was not run
    assert told["message"].startswith("Not run:") and "'filer'" in told["message"]
    said = json.dumps(message["claims"]).lower()
    assert not any(note in said for note in NOTES_TO_THE_MODEL)


def _properties_refused(world, detail: dict[str, Any] | None) -> list[dict[str, Any]]:
    ran: list[dict[str, Any]] = []

    @world.registry.tool("read_properties")
    def read_properties(tctx, store, ng, args):
        ran.append(args)
        raise Refusal("unknown_scope_value", f"No setting is called {args['properties'][0]!r} here.", detail=detail)

    return ran


def _properties(name: str):
    return tool_calls(("read_properties", {"subject": {"object_ref": "o_1"}, "properties": [name]}))


def test_a_refusal_that_names_its_argument_lets_another_value_of_it_run(turn, world):
    ran = _properties_refused(world, {"wrong_args": ["properties"]})
    _message, model = turn("What is the memory setting of app01?", [
        tool_calls(("search_objects", {"query": "app01"})),
        _properties("ram"), _properties("mem"),
        _properties("memory_size"),            # the argument the refusal was about, put right: runs
        _properties("memory_size"),            # the very same call: not run
        _unavailable("unknown_scope_value"),
    ])
    assert [one["properties"] for one in ran] == [["ram"], ["mem"], ["memory_size"]]
    assert _told(model, 6)["error"]["detail"]["already_tried"] is True


def test_a_refusal_of_the_subject_closes_it_whatever_else_the_call_asks(turn, world):
    ran = _properties_refused(world, None)
    message, model = turn("What is the memory setting of app01?", [
        tool_calls(("search_objects", {"query": "app01"})),
        _properties("ram"), _properties("mem"),
        _properties("memory_size"),            # the same subject a third time: not run
        _unavailable("unknown_scope_value"),
    ])
    assert len(ran) == 2
    told = _told(model, 5)["error"]
    # the model is told its call was not run, with the refusal it repeats, never that refusal as its own
    assert told["message"].startswith("Not run:") and "'mem'" in told["message"]
    claim = message["claims"][0]
    assert claim["kind"] == "unavailable" and claim["reason_code"] == "unknown_scope_value"
    # the person reads the tool's own sentence, never the note to the model
    assert "'mem'" in claim["text"]
    assert not any(note in claim["text"].lower() for note in NOTES_TO_THE_MODEL)


def test_two_rounds_of_calls_not_run_ask_for_the_answer_by_name(turn, world):
    ran = _listing(world, {"linux"})
    message, model = turn("List the servers.", [
        _list("agentos"),
        _list("agentos"),      # not run: the same call
        _list("agentos"),      # not run again: the second such round in a row
        _unavailable("unknown_scope_value"),
    ])
    assert len(ran) == 1
    assert _choices(model) == ["required", "required", "required", COMPOSE]
    assert any("compose_answer asked by name" in step["summary"] for step in message["trace"]
               if step.get("kind") == "model")


def test_a_round_that_ran_something_keeps_the_choice_with_the_model(turn, world):
    _listing(world, {"linux"})
    _message, model = turn("List the servers.", [
        _list("agentos"),
        _list("agentos"),      # not run
        _list("linux"),        # runs
        _list("agentos"),      # not run
        _unavailable("unsupported"),
    ])
    assert _choices(model) == ["required"] * 5


@pytest.mark.parametrize("refusal, tool", [
    (Refusal("unknown_scope_value", "No monitored platform goes by that name here."), "list_objects"),
    (Refusal("unknown_item", "The installation no longer holds one of the asked objects."), "read_metrics"),
])
def test_an_answer_without_any_result_still_reaches_the_person(turn, world, store, ctx, kit, refusal, tool):
    measure = kit.seed_cpu(store, ctx)
    world.refuse_metrics = refusal

    @world.registry.tool("list_objects")
    def list_objects(tctx, store, ng, args):
        raise refusal

    call = (("list_objects", {"scope": {"platform": "agentos", "kind": "server"}}) if tool == "list_objects" else
            ("read_metrics", {"subject": {"object_ref": "o_1"}, "measure_ref": measure,
                              "period": {"kind": "latest"}, "values": "avg"}))
    steps = [tool_calls(("search_objects", {"query": "app01"}))] if tool == "read_metrics" else []
    message, _model = turn("What about the agent servers?", [
        *steps, tool_calls(call),
        _unavailable(refusal.code),           # no result_refs: nothing was stored to name
    ])
    claim = message["claims"][0]
    assert claim["kind"] == "unavailable" and claim["reason_code"] == refusal.code
    assert claim["verification"]["passed"]
    assert "no verified answer" not in claim["text"]
    assert claim["text"].startswith("I could not answer")


def test_a_draft_of_another_kind_still_needs_its_result(turn, world):
    _listing(world, {"linux"})
    message, model = turn("List the servers.", [
        _list("linux"),
        tool_calls(("compose_answer", {"claims": [{"kind": "count"}]})),
        tool_calls(("compose_answer", {"claims": [{"kind": "count"}]})),
    ])
    assert "result_refs" in _told(model, 3)["error"]["message"]
