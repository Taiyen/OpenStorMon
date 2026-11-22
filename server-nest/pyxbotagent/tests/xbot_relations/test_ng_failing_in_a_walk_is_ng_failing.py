"""NG failing in the middle of a walk is said as NG failing, never as relations NG lacks."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls

VMS_BELOW = {"direction": "children", "kind": "vm", "depth": 4}
NOT_KNOWN_AS = "do not show"
FAILURES = [pytest.param({"status": 500, "body": "internal error"}, 500, id="500"),
            pytest.param({"status": 503, "body": "busy"}, 503, id="503"),
            pytest.param({"kind": "connection", "body": "connection reset"}, None, id="connection"),
            pytest.param({"kind": "not_json", "body": "<html>"}, None, id="not_json")]


def _two_volumes(estate, error: dict[str, Any], *, failing: tuple[str, ...], held: bool = True):
    """stor-a → {vol-1, vol-2}; the children reads of `failing` fail with `error`, vol-1 → vm-1 when it answers."""
    row = estate.row
    stor = estate.hold("s-1", "stor-a", "arrayx", "device") if held else None
    estate.below("s-1", row("v-1", "vol-1", "arrayx", "volume"), row("v-2", "vol-2", "arrayx", "volume"))
    estate.below("s-1", kind="vm")
    estate.above("s-1", kind="vm")
    for item_id in ("v-1", "v-2"):
        if item_id in failing:
            estate.ng.add("GET", f"architecture/relations/{item_id}", params={"direction": "children"}, error=error)
    if "v-1" not in failing:
        estate.below("v-1", row("m-1", "vm-1", "virtx", "vm"))
    if "v-2" not in failing:
        estate.below("v-2")
    estate.maps("arrayx")
    return stor


def _asked_after_the_walk(estate) -> list[tuple[str, Any]]:
    return [(path, payload) for _method, path, payload in estate.ng.requests
            if payload == {"direction": "parents", "kind": "vm"} or path == "exporter/topology/types"]


@pytest.mark.parametrize("error, status", FAILURES)
def test_ng_failing_below_every_branch_is_ng_failing_never_relations_it_lacks(run, estate, error, status):
    stor = _two_volumes(estate, error, failing=("v-1", "v-2"))
    refusal = run("relations", {"object_ref": stor.ref, **VMS_BELOW}).refusal

    assert refusal is not None and refusal.code == "ng_error", refusal
    assert NOT_KNOWN_AS not in refusal.message
    reason = "NG failed on a read" + (f", answering {status}" if status else "")
    assert refusal.message.startswith(f"Reading NG's relations down from stor-a stopped before the end ({reason}):"), \
        refusal.message
    assert refusal.detail["status"] == status and refusal.detail["path"] == "architecture/relations/v-1"
    assert refusal.detail["not_read"] == 2
    assert "never that stor-a has no vm below it or that no vm uses it" in refusal.detail["next_step"]
    # the walk stops at the first failure, and the NG that failed is asked nothing more
    assert estate.read_below() == ["s-1", "v-1"]
    assert _asked_after_the_walk(estate) == []


def test_what_was_found_before_ng_failed_says_ng_failed_never_the_read_limit(run, estate, compose):
    stor = _two_volumes(estate, {"status": 500, "body": "internal error"}, failing=("v-2",))
    answer = run("relations", {"object_ref": stor.ref, **VMS_BELOW}).answer

    assert [one["name"] for one in answer.rows] == ["vm-1"]
    note = answer.summary["set_note"]
    assert "stopped before the end (NG failed on a read, answering 500)" in note, note
    assert "read limit" not in note and "did not give" not in note, note
    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]},
                      fresh=[answer.refs_out.result_ref])
    assert claim["verification"]["passed"] and claim["complete"] is False, claim
    assert "at least" in claim["text"].lower()


@pytest.mark.parametrize("status", [403, 404])
def test_counterexample_a_branch_ng_turned_down_is_not_given_and_the_walk_goes_on(run, estate, status):
    stor = _two_volumes(estate, {"status": status, "body": "refused"}, failing=("v-2",))
    answer = run("relations", {"object_ref": stor.ref, **VMS_BELOW}).answer

    assert [one["name"] for one in answer.rows] == ["vm-1"]
    note = answer.summary["set_note"]
    assert "NG did not give what lies below 1 object on the way" in note and "stopped before" not in note, note


def test_the_turn_where_ng_failed_in_the_walk_says_ng_failed_never_none_uses_it(world_estate, turn):
    _two_volumes(world_estate, {"status": 500, "body": "internal error"}, failing=("v-1", "v-2"), held=False)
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
    assert told[0]["error"]["code"] == "ng_error", told[0]
    said = " ".join(block["fallback_text"] for block in message["blocks"])
    assert "error of its own" in said, said
    for wrong in (NOT_KNOWN_AS, "no vm", "none use", "not used"):
        assert wrong not in said.lower(), said
