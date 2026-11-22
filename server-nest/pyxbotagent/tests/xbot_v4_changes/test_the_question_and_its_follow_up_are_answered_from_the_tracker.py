"""Whole turns with a scripted model: the question and its follow-up are answered from the Change Tracker."""

from __future__ import annotations

import json
import uuid

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import default_registry
from pyxbotagent.testing import chat_context

QUESTION = "show me all {} with configuration changes during last calendar month"
VMS = {"scope": {"kind": "vm"}}
EVERY_VM = {"subsystem": "vm"}
WHICH = [{"form": "which", "about": []}]


def _with_the_tool(world) -> None:
    world.registry.tool("configuration_changes")(default_registry().get("configuration_changes").fn)


def _read(args):
    return tool_calls(("configuration_changes", args))


def _compose(*claims, asked=None):
    return tool_calls(("compose_answer", {"claims": list(claims), **({"asked": asked} if asked else {})}))


def _august(door, kit, **told):
    door.answers(kit.body(EVERY_VM), kit.answer("objects", kit.AUGUST, events=1780, objects=3,
                                                untracked=(("hyperv", "vm"),), **told))


def test_the_model_asked_this_is_offered_the_change_tracker_and_told_what_it_reads(door, turn, world, kit):
    world.registry = default_registry()
    _august(door, kit)
    _message, model = turn(QUESTION.format("vm"), [
        _read({"subject": VMS, "period": kit.LAST_MONTH}),
        _compose({"kind": "count", "result_refs": ["r_1"]}, asked=WHICH),
    ])

    offered = {one["name"]: one for one in model.requests[0]["tools"]}
    assert "configuration_changes" in offered
    assert offered["configuration_changes"]["description"].startswith("Configuration changes NG's Change Tracker")
    parameters = offered["configuration_changes"]["parameters"]
    assert "$ref" not in json.dumps(parameters) and "period" in parameters["required"]
    system = model.requests[0]["messages"][0]["content"]
    said = system if isinstance(system, str) else json.dumps(system)
    assert "the changes NG recorded are configuration_changes" in " ".join(said.split())
    assert "never a history" not in said


def test_the_question_is_answered_with_the_vms_ng_recorded_changes_for(door, turn, world, kit):
    _with_the_tool(world)
    _august(door, kit)
    message, _model = turn(QUESTION.format("vm"), [
        _read({"subject": VMS, "period": kit.LAST_MONTH}),
        _compose({"kind": "count", "result_refs": ["r_1"]}, asked=WHICH),
    ])

    claim = message["claims"][0]
    assert claim["kind"] == "count" and claim["verification"]["passed"] and claim["count"] == 3
    # what is counted is said: objects with a recorded change, never rows
    assert claim["text"].startswith("3 objects with a recorded configuration change")
    assert (claim["window"]["label"], claim["window"]["from"], claim["window"]["to"]) == (
        "last calendar month", kit.AUG_FROM, kit.AUG_TO)
    [table] = message["blocks"]
    assert table["type"] == "table"
    cells = [row[0] for row in table["config"]["rows_inline"]]
    assert [one["text"] if isinstance(one, dict) else one for one in cells] == [
        "lnx-app-029", "lnx-app-006", "old-vm-777"]
    # a deleted VM keeps its name and gets no link to a page that is gone
    assert cells[0]["link"] == "/virtualization/vmware/vm?item_id=5000-029" and cells[2] == "old-vm-777"
    notes = [one["text"] for one in table["badges"] if one["kind"] == "note"]
    assert notes and notes[0].startswith("XorMon's change records begin at Aug 24 16:09; nothing before that is covered.")
    assert "not when it was made on the system" in notes[0]


@pytest.mark.parametrize("words", ["VM", "VMs", "VMS", "virtual machines"])
def test_every_way_of_writing_vms_reads_and_answers_the_same(door, turn, world, kit, words):
    _with_the_tool(world)
    _august(door, kit)
    _august(door, kit)
    steps = [_read({"subject": VMS, "period": kit.LAST_MONTH}),
             _compose({"kind": "count", "result_refs": ["r_1"]}, asked=WHICH)]
    plain, _ = turn(QUESTION.format("vm"), steps)
    # each wording in a conversation of its own
    other, _ = turn(QUESTION.format(words), steps, context=chat_context(thread_id=str(uuid.uuid4())))

    asked = door.asked()
    assert len(asked) == 2 and asked[0] == asked[1]
    assert [one["text"] for one in other["claims"]] == [one["text"] for one in plain["claims"]]
    assert [(one["type"], one["title"]) for one in other["blocks"]] == [(one["type"], one["title"])
                                                                        for one in plain["blocks"]]


def test_what_changed_shows_the_changes_of_the_same_set_and_month(door, turn, world, kit):
    _with_the_tool(world)
    _august(door, kit)
    rows = [kit.event("5000-029", "lnx-app-029", at="2026-08-31T21:58:09.628000Z"),
            kit.event("5000-006", "lnx-app-006", at="2026-08-31T21:48:09.628000Z", label="vCPU", old="4", new="1",
                      old_display="4", new_display="1")]
    door.answers(kit.body(EVERY_VM, view="events"), kit.answer("events", rows, events=2, objects=2, untracked=()))
    turn(QUESTION.format("vm"), [
        _read({"subject": VMS, "period": kit.LAST_MONTH}),
        _compose({"kind": "count", "result_refs": ["r_1"]}, asked=WHICH),
    ])

    message, _ = turn("what changed?", [
        _read({"subject": VMS, "period": kit.LAST_MONTH, "view": "events"}),
        _compose({"kind": "count", "result_refs": ["r_2"]}, asked=WHICH),
    ])

    claim = message["claims"][0]
    assert claim["verification"]["passed"] and claim["count"] == 2
    [table] = message["blocks"]
    columns = [one["label"] for one in table["config"]["columns"]]
    assert columns[:1] == ["Detected"] and {"Property", "Old value", "New value"} <= set(columns)
    first = table["config"]["rows_inline"][0]
    assert first[columns.index("Old value")] == "4 GB" and first[columns.index("New value")] == "8 GB"
    assert door.asked()[1]["start"] == kit.AUG_FROM and door.asked()[1]["end"] == kit.AUG_TO


def test_no_change_recorded_is_said_as_nothing_recorded_never_as_nothing_changed(door, turn, world, kit):
    _with_the_tool(world)
    door.answers(kit.body(EVERY_VM), kit.answer("objects", [], events=0, objects=0, untracked=()))
    message, _ = turn(QUESTION.format("vm"), [
        _read({"subject": VMS, "period": kit.LAST_MONTH}),
        _compose({"kind": "absence", "result_refs": ["r_1"]}),
    ])

    claim = message["claims"][0]
    assert claim["kind"] == "absence" and claim["verification"]["passed"]
    assert claim["text"].startswith("XorMon's Change Tracker recorded no configuration change for these objects last "
                                    "calendar month (Aug 1 00:00 - Sep 1 00:00")
    assert "nothing changed" in claim["does_not_mean"]
    # the part of the month NG's records cannot cover is NG's reason, and the person reads it beside the answer
    assert claim["reason"].startswith("NG's change records begin at Aug 24 16:09")
    notes = [one["text"] for block in message["blocks"] for one in block["badges"] if one["kind"] == "note"]
    assert any(one.startswith("XorMon's change records begin at Aug 24 16:09") for one in notes)
