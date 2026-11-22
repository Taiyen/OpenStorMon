"""A walk cut short by a timeout, the turn's time or the read limit says it stopped and why, never 'not shown'."""

from __future__ import annotations

import json
from typing import Any

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core import schemas
from pyxbotagent.core.deadline import TimedNg
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools import relations as relations_tools
from pyxbotagent.tools.registry import call_tool

VMS_BELOW = {"direction": "children", "kind": "vm", "depth": 4}
NOT_KNOWN_AS = "do not show"


def _two_volumes(estate, *, first_answers: bool, held: bool = True):
    """stor-a → {vol-1, vol-2}; NG gives no answer in time below one of them. vol-2 → ds-2 → vm-2."""
    row = estate.row
    stor = estate.hold("s-1", "stor-a", "arrayx", "device") if held else None
    estate.below("s-1", row("v-1", "vol-1", "arrayx", "volume"), row("v-2", "vol-2", "arrayx", "volume"))
    estate.below("s-1", kind="vm")
    estate.above("s-1", kind="vm")
    late = "v-2" if first_answers else "v-1"
    estate.ng.add("GET", f"architecture/relations/{late}", params={"direction": "children"},
                  error={"kind": "timeout", "body": "no whole answer within 30 s"})
    if first_answers:
        estate.below("v-1", row("m-1", "vm-1", "virtx", "vm"))
    else:
        estate.below("v-2", row("d-2", "ds-2", "virtx", "datastore"))
        estate.below("d-2", row("m-2", "vm-2", "virtx", "vm"))
    estate.maps("arrayx")
    return stor


def _many_volumes(estate, count: int, *, vm_below_the_first: bool = False):
    """stor-a holds `count` volumes, none with anything below it but the first, which may hold vm-0."""
    row = estate.row
    stor = estate.hold("s-1", "stor-a", "arrayx", "device")
    volumes = [row(f"v-{at:03}", f"vol-{at:03}", "arrayx", "volume") for at in range(count)]
    estate.below("s-1", *volumes)
    estate.below("s-1", kind="vm")
    estate.above("s-1", kind="vm")
    for at in range(count):
        if at == 0 and vm_below_the_first:
            estate.below("v-000", row("m-0", "vm-0", "virtx", "vm"))
        else:
            estate.below(f"v-{at:03}")
    estate.maps("arrayx")
    return stor


def test_ng_timing_out_in_the_middle_of_a_walk_is_a_timeout_never_unknown_to_ng(run, estate):
    stor = _two_volumes(estate, first_answers=False)
    refusal = run("relations", {"object_ref": stor.ref, **VMS_BELOW}).refusal

    assert refusal is not None and refusal.code == "timeout", refusal
    assert NOT_KNOWN_AS not in refusal.message
    assert refusal.message.startswith("Reading NG's relations down from stor-a stopped before the end (NG did not "
                                      "answer in time)"), refusal.message
    assert "below 2 of them nothing was read" in refusal.message
    assert refusal.detail["not_read"] == 2 and refusal.detail["path"] == "architecture/relations/v-1"
    assert "never that stor-a has no vm below it or that no vm uses it" in refusal.detail["next_step"]
    # vol-2 was never read, and nothing else is asked once NG stopped answering
    assert estate.read_below() == ["s-1", "v-1"]
    assert not any(payload == {"direction": "parents", "kind": "vm"} or path == "exporter/topology/types"
                   for _method, path, payload in estate.ng.requests)


def test_the_turn_running_out_of_time_in_the_middle_of_a_walk_says_so(estate, store, ctx, clock):
    stor = _two_volumes(estate, first_answers=False)
    started = ("GET", "architecture/relations/s-1", {"direction": "children"})
    # the turn has time until the walk starts, and none after
    timed = TimedNg(estate.ng, lambda: 0.5 if started in estate.ng.requests else 60.0, reserve_s=0.0)
    outcome = call_tool("relations", tool_ctx(call=ctx, catalog=StaticCatalog(), clock=clock), store, timed,
                        {"object_ref": stor.ref, **VMS_BELOW})
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")

    refusal = outcome.refusal
    assert refusal is not None and refusal.code == "timeout", refusal
    assert "(the turn had no time left for more reads)" in refusal.message and NOT_KNOWN_AS not in refusal.message
    assert estate.read_below() == ["s-1"]


def test_what_was_found_before_ng_timed_out_says_why_the_rest_was_not_read(run, estate, compose):
    stor = _two_volumes(estate, first_answers=True)
    answer = run("relations", {"object_ref": stor.ref, **VMS_BELOW}).answer

    assert [one["name"] for one in answer.rows] == ["vm-1"]
    note = answer.summary["set_note"]
    assert "stopped before the end (NG did not answer in time)" in note and "read limit" not in note, note
    assert answer.summary["judged"] == {"set_size": 3, "passed": 1, "not_passed": 2, "undecided": 0}
    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]},
                      fresh=[answer.refs_out.result_ref])
    assert claim["verification"]["passed"], claim
    assert claim["complete"] is False and "at least" in claim["text"].lower()


def test_a_walk_past_the_read_limit_says_it_stopped_never_that_ng_does_not_show(run, estate):
    count = relations_tools.MAX_WALK_READS + 6
    stor = _many_volumes(estate, count)
    refusal = run("relations", {"object_ref": stor.ref, **VMS_BELOW}).refusal

    assert refusal is not None and refusal.code == "unsupported", refusal
    assert refusal.message.startswith("Reading NG's relations down from stor-a stopped before the end (the read "
                                      "limit of one answer)"), refusal.message
    assert NOT_KNOWN_AS not in refusal.message and "so far" in refusal.message
    # the storage itself is the first read of the limit
    assert refusal.detail["not_read"] == count - (relations_tools.MAX_WALK_READS - 1)
    assert "larger depth" not in refusal.detail["next_step"]
    assert "never that stor-a has no vm below it or that no vm uses it" in refusal.detail["next_step"]


def test_what_was_found_before_the_read_limit_says_it_was_the_read_limit(run, estate):
    stor = _many_volumes(estate, relations_tools.MAX_WALK_READS + 2, vm_below_the_first=True)
    answer = run("relations", {"object_ref": stor.ref, **VMS_BELOW}).answer

    assert [one["name"] for one in answer.rows] == ["vm-0"]
    note = answer.summary["set_note"]
    assert "stopped before the end (the read limit of one answer)" in note and "in time" not in note, note


def test_a_walk_read_to_its_end_still_says_what_ng_does_not_show(run, estate):
    # the counterpart: NG refused one branch and the other has nothing below, so the walk was read to its end
    stor = estate.hold("s-1", "stor-a", "arrayx", "device")
    row = estate.row
    estate.below("s-1", row("v-1", "vol-1", "arrayx", "volume"), row("v-2", "vol-2", "arrayx", "volume"))
    estate.below("s-1", kind="vm")
    estate.above("s-1", kind="vm")
    estate.refused("v-1", 403)
    estate.below("v-2")
    estate.maps("arrayx")
    refusal = run("relations", {"object_ref": stor.ref, **VMS_BELOW}).refusal

    assert refusal.code == "unsupported" and NOT_KNOWN_AS in refusal.message
    assert "stopped before the end" not in refusal.message
    assert "NG did not give what lies below 1 of them" in refusal.message
    assert refusal.detail["not_read"] == 0 and refusal.detail["not_given"] == 1
    # a larger depth would read nothing more below a branch NG refused
    assert "larger depth" not in refusal.detail["next_step"]


def test_the_turn_where_ng_timed_out_in_the_walk_never_says_none_uses_it(world_estate, turn):
    _two_volumes(world_estate, first_answers=False, held=False)
    told: list[dict[str, Any]] = []

    def the_way_down(request: dict[str, Any]) -> dict[str, Any]:
        refused = json.loads(request["messages"][-1]["content"])
        return tool_calls(("relations", refused["error"]["detail"]["retry_with"]))

    def say_it_as_told(request: dict[str, Any]) -> dict[str, Any]:
        told.append(json.loads(request["messages"][-1]["content"]))
        reason = told[-1]["error"]["code"]
        return tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "unavailable_reason": reason}]}))

    message, _model = turn('Show me all VMs using capacity from storage "stor-a".', [
        tool_calls(("search_objects", {"query": "stor-a"})),
        tool_calls(("relations", {"object_ref": "o_1", "direction": "children", "kind": "vm"})),
        the_way_down,
        say_it_as_told,
    ])
    assert told[0]["error"]["code"] == "timeout", told[0]
    said = " ".join(block["fallback_text"] for block in message["blocks"])
    assert "in time" in said, said
    for wrong in (NOT_KNOWN_AS, "no vm", "none use", "not used"):
        assert wrong not in said.lower(), said
