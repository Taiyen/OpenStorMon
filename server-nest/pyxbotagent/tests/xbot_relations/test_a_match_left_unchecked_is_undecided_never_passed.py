"""A match whose parents could not be read, or are partly hidden, is undecided: never in the set, never 'none'."""

from __future__ import annotations

import pytest

from pyxbotagent.tools import relations as relations_tools

VMS_BELOW = {"direction": "children", "kind": "vm", "depth": 4}
REFUSED = {"status": 403, "body": "refused"}


def _two_vms(estate):
    """stor-a → vol-1 → {vm-1, vm-2}, both on vol-1 alone."""
    row = estate.row
    stor = estate.hold("s-1", "stor-a", "arrayx", "device")
    estate.below("s-1", row("v-1", "vol-1", "arrayx", "volume"))
    estate.below("s-1", kind="vm")
    estate.above("s-1", kind="vm")
    estate.below("v-1", row("m-1", "vm-1", "virtx", "vm"), row("m-2", "vm-2", "virtx", "vm"))
    estate.maps("arrayx")
    return stor


def _count(run, compose, ref):
    answer = run("relations", {"object_ref": ref, **VMS_BELOW}).answer
    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]},
                      fresh=[answer.refs_out.result_ref])
    assert claim["verification"]["passed"], claim
    return answer, claim


@pytest.mark.parametrize("unread", [pytest.param({"error": REFUSED}, id="parents refused"),
                                    pytest.param({"hidden": 1}, id="a parent hidden")])
def test_a_vm_whose_parents_are_not_all_known_is_not_counted(run, estate, compose, unread):
    stor = _two_vms(estate)
    if "error" in unread:
        estate.up("m-2", error=unread["error"])
    else:
        estate.up("m-2", estate.row("v-1", "vol-1", "arrayx", "volume"), hidden=unread["hidden"])
    answer, claim = _count(run, compose, stor.ref)

    assert [one["name"] for one in answer.rows] == ["vm-1"]
    assert answer.summary["judged"] == {"set_size": 3, "passed": 1, "not_passed": 1, "undecided": 1}
    assert answer.summary["not_checked"] == 1
    assert "1 object of kind vm that the way reaches could not be checked to lie below stor-a" in \
        answer.summary["set_note"]
    assert claim["complete"] is False and "at least" in claim["text"].lower(), claim


def test_the_only_vm_left_unchecked_is_not_shown_never_none(run, estate):
    stor = _two_vms(estate)
    estate.up("m-1", error=REFUSED)
    estate.up("m-2", error=REFUSED)
    refusal = run("relations", {"object_ref": stor.ref, **VMS_BELOW}).refusal

    assert refusal is not None and refusal.code == "unsupported", refusal
    assert ("they reach 1 object (volume 1) and 2 objects of kind 'vm' that could not be checked to lie below it"
            in refusal.message), refusal.message
    assert refusal.detail["not_checked"] == 2 and refusal.detail["set_aside"] == 0


def test_a_vm_the_read_limit_left_unchecked_is_undecided(run, estate, store, ctx, compose):
    count = 40
    row = estate.row
    stor = estate.hold("s-1", "stor-a", "arrayx", "device")
    estate.below("s-1", *(row(f"v-{at:02}", f"vol-{at:02}", "arrayx", "volume") for at in range(count)))
    estate.below("s-1", kind="vm")
    for at in range(count):
        estate.below(f"v-{at:02}", row(f"m-{at:02}", f"vm-{at:02}", "virtx", "vm"))
    answer, claim = _count(run, compose, stor.ref)

    # the storage's read, then a children read and a parents read for each volume, until the limit
    checked = (relations_tools.MAX_WALK_READS - 1) // 2
    kept = store.get_selection(ctx, answer.refs_out.selection_ref).item_ids
    assert kept == [f"m-{at:02}" for at in range(checked)] and answer.summary["count"] == checked
    assert answer.summary["judged"] == {"set_size": checked + count + 1, "passed": checked, "not_passed": count,
                                        "undecided": 1}
    assert "stopped before the end (the read limit of one answer)" in answer.summary["set_note"]
    assert claim["complete"] is False and "at least" in claim["text"].lower(), claim
    assert len(estate.read_above()) == checked


@pytest.mark.parametrize("error, code", [pytest.param({"status": 500, "body": "internal error"}, "ng_error", id="500"),
                                         pytest.param({"kind": "timeout", "body": "late"}, "timeout", id="timeout")])
def test_ng_failing_on_the_parents_of_the_first_vm_is_ng_failing(run, estate, error, code):
    stor = _two_vms(estate)
    estate.up("m-1", error=error)
    refusal = run("relations", {"object_ref": stor.ref, **VMS_BELOW}).refusal

    assert refusal is not None and refusal.code == code, refusal
    assert refusal.message.startswith("Reading NG's relations down from stor-a stopped before the end"), \
        refusal.message
    assert "do not show" not in refusal.message
    assert refusal.detail["path"] == "architecture/relations/m-1" and refusal.detail["not_checked"] == 2
    # the NG that failed is asked nothing more
    assert estate.read_above() == ["m-1"]
    assert not any(payload == {"direction": "parents", "kind": "vm"} or path == "exporter/topology/types"
                   for _method, path, payload in estate.ng.requests)


def test_what_was_checked_before_ng_failed_stays_and_says_ng_failed(run, estate, compose):
    stor = _two_vms(estate)
    estate.up("m-2", error={"status": 500, "body": "internal error"})
    answer, claim = _count(run, compose, stor.ref)

    assert [one["name"] for one in answer.rows] == ["vm-1"]
    assert "stopped before the end (NG failed on a read, answering 500)" in answer.summary["set_note"]
    assert answer.summary["judged"]["undecided"] == 1
    assert claim["complete"] is False and "at least" in claim["text"].lower(), claim


def test_counterexample_vms_whose_parents_all_lie_on_the_way_are_whole(run, estate, compose):
    stor = _two_vms(estate)
    answer, claim = _count(run, compose, stor.ref)

    assert [one["name"] for one in answer.rows] == ["vm-1", "vm-2"]
    assert answer.summary["judged"] == {"set_size": 3, "passed": 2, "not_passed": 1, "undecided": 0}
    assert claim["count"] == 2 and claim["complete"] is True, claim
