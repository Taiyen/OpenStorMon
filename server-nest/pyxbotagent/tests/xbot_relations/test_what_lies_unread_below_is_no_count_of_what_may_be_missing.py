"""Only what NG hid counts as objects that could not be checked, never other kinds reached or what went unread."""

from __future__ import annotations

VMS_BELOW = {"direction": "children", "kind": "vm", "depth": 4}
HOSTS = 150


def _count(run, compose, ref):
    answer = run("relations", {"object_ref": ref, **VMS_BELOW}).answer
    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]},
                      fresh=[answer.refs_out.result_ref])
    assert claim["verification"]["passed"], claim
    return answer, claim


def test_the_hypervisors_beside_the_vms_found_are_no_vms_left_unchecked(run, estate, compose):
    # stor-a → vol-1 → ds-1 → {vm-1, vm-2 and 150 hypervisors that mount ds-1}
    row = estate.row
    stor = estate.hold("s-1", "stor-a", "arrayx", "device")
    estate.below("s-1", row("v-1", "vol-1", "arrayx", "volume"))
    estate.below("s-1", kind="vm")
    estate.below("v-1", row("d-1", "ds-1", "virtx", "datastore"))
    hosts = [row(f"e-{at:03}", f"esx-{at:03}", "virtx", "esx") for at in range(HOSTS)]
    estate.below("d-1", row("m-1", "vm-1", "virtx", "vm"), row("m-2", "vm-2", "virtx", "vm"), *hosts)
    answer, claim = _count(run, compose, stor.ref)

    assert [one["name"] for one in answer.rows] == ["vm-1", "vm-2"]
    assert answer.summary["judged"] == {"set_size": HOSTS + 4, "passed": 2, "not_passed": HOSTS + 2, "undecided": 0}
    assert claim["complete"] is False
    text = claim["text"].lower()
    assert "at least" in text and "more could not be checked" not in text and str(HOSTS) not in text, claim["text"]


def test_a_branch_ng_did_not_answer_in_time_is_no_one_vm_left_unchecked(run, estate, compose):
    # stor-a → {vol-1 → vm-1, vol-2 whose read timed out}: vol-2 may hold any number of VMs
    row = estate.row
    stor = estate.hold("s-1", "stor-a", "arrayx", "device")
    estate.below("s-1", row("v-1", "vol-1", "arrayx", "volume"), row("v-2", "vol-2", "arrayx", "volume"))
    estate.below("s-1", kind="vm")
    estate.below("v-1", row("m-1", "vm-1", "virtx", "vm"))
    estate.ng.add("GET", "architecture/relations/v-2", params={"direction": "children"},
                  error={"kind": "timeout", "body": "no whole answer within 30 s"})
    answer, claim = _count(run, compose, stor.ref)

    assert [one["name"] for one in answer.rows] == ["vm-1"]
    assert answer.summary["judged"]["undecided"] == 0
    assert claim["complete"] is False
    text = claim["text"].lower()
    assert "at least" in text and "more could not be checked" not in text, claim["text"]


def test_counterexample_what_ng_hid_on_the_way_is_still_counted_as_not_checked(run, estate, compose):
    row = estate.row
    stor = estate.hold("s-1", "stor-a", "arrayx", "device")
    estate.below("s-1", row("v-1", "vol-1", "arrayx", "volume"), hidden=2)
    estate.below("s-1", kind="vm")
    estate.below("v-1", row("m-1", "vm-1", "virtx", "vm"))
    answer, claim = _count(run, compose, stor.ref)

    assert answer.summary["judged"] == {"set_size": 4, "passed": 1, "not_passed": 1, "undecided": 2}
    text = claim["text"].lower()
    assert "at least" in text and "2 more could not be checked" in text, claim["text"]
