"""A state word is read through the state words of each VM's platform; a state they do not read is undecided."""

from __future__ import annotations

from typing import Any

import pytest

UNREAD_RUNNING = ("1 object has Power State suspended, which does not tell whether it is running, so it is neither "
                  "kept nor counted as failing.")


def _narrow(run, selection: str, key: str, op: str, value: Any):
    return run("narrow_selection", {"selection_ref": selection, "conditions": [{"key": key, "op": op, "value": value}]})


def _judged(answer) -> tuple[int, int, int]:
    return answer.summary["kept"], answer.summary["dropped"], answer.summary["undecided"]


@pytest.mark.parametrize("key", ["power_state", "powerState"])
@pytest.mark.parametrize("word, kept", [("running", 8), ("powered on", 8), ("Powered-On", 8), ("poweredOn", 8),
                                        ("powered off", 6), ("off", 6), ("stopped", 6), ("poweredOff", 6)])
def test_a_state_word_keeps_the_vms_ng_records_in_that_state(run, vms_of, store, ctx, key, word, kept):
    # NG publishes a VMware VM's power state under both keys, and either reads the state word
    answer = _narrow(run, vms_of("e-2"), key, "eq", word).answer
    assert _judged(answer) == (kept, 14 - kept, 0)
    rows = store.get_selection(ctx, answer.refs_out.selection_ref).item_ids
    assert rows == [f"vm-{n:02d}" for n in (range(1, 9) if kept == 8 else range(9, 15))]
    assert "values_not_carried" not in answer.summary


def test_the_state_word_is_said_as_the_value_it_was_read_as(run, vms_of):
    answer = _narrow(run, vms_of("e-2"), "powerState", "eq", "running").answer
    assert answer.summary["set_note"] == "Power State 'running' was read as poweredOn."
    assert _narrow(run, vms_of("e-2"), "powerState", "eq", "poweredOn").answer.summary.get("set_note") is None


def test_a_state_the_state_words_do_not_read_is_undecided_and_said(run, vms_of, store, ctx):
    selection = vms_of("e-2", {"vm-09": "suspended"})
    answer = _narrow(run, selection, "powerState", "eq", "running").answer
    assert _judged(answer) == (8, 5, 1)
    assert answer.summary["set_note"] == "Power State 'running' was read as poweredOn."
    made = store.get_selection(ctx, answer.refs_out.selection_ref)
    assert made.complete is False and made.note == UNREAD_RUNNING


def test_a_state_the_state_words_do_not_read_is_never_off(run, vms_of, store, ctx):
    selection = vms_of("e-2", {"vm-09": "suspended"})
    off = _narrow(run, selection, "powerState", "eq", "powered off").answer
    assert _judged(off) == (5, 8, 1)
    not_running = _narrow(run, selection, "powerState", "neq", "running").answer
    assert _judged(not_running) == (5, 8, 1)
    assert store.get_selection(ctx, not_running.refs_out.selection_ref).note == UNREAD_RUNNING


def test_a_word_that_is_neither_a_state_word_nor_a_value_is_judged_as_asked(run, vms_of):
    answer = _narrow(run, vms_of("e-2"), "powerState", "eq", "paused").answer
    assert _judged(answer) == (0, 14, 0)
    assert answer.summary["values_not_carried"].startswith("No member has Power State 'paused'")
    assert "set_note" not in answer.summary


def test_every_vm_without_the_state_property_is_undecided_not_failed(run, vms_of):
    answer = _narrow(run, vms_of("e-2", {"vm-01": None}), "powerState", "eq", "running").answer
    assert _judged(answer) == (7, 6, 1)
    assert "had no value that could be compared" in answer.notes[0]


def test_a_state_property_ng_publishes_for_no_member_is_refused_as_not_published(run, vms_of):
    refusal = _narrow(run, vms_of("n-1"), "power_state", "eq", "running").refusal
    assert refusal.code == "unknown_measure"
    assert refusal.message == ("NG does not publish the power state of the Nutanix VM objects, so whether they are "
                               "running cannot be told.")
    assert refusal.detail["for_person"] is True
    assert refusal.detail["not_covered"] == [{"platform": "nutanix", "kind": "vm"}]


def _morpheus_status(fake_ng, status: str) -> None:
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ["vme-1"], "typed": True, "properties": ["status"]},
                response=[{"item_id": "vme-1", "label": "vm11-2", "hw_type": "morpheus", "subsystem": "vm",
                           "parent": "vmehost4", "configuration": {"status": {"raw": status, "value": status,
                                                                              "label": "Status"}}}])


def _vmware_rows(fake_ng, key: str, value: str | None) -> None:
    fake_ng.add("POST", "exporter/configuration",
                body={"uuids": [f"vm-{n:02d}" for n in range(1, 15)], "typed": True, "properties": [key]},
                response=[{"item_id": f"vm-{n:02d}", "label": f"app-{n:02d}", "hw_type": "vmware", "subsystem": "vm",
                           "parent": "esxi-02.production.lab.local",
                           "configuration": {} if value is None else {key: {"raw": value, "value": value}}}
                          for n in range(1, 15)])


def test_another_platforms_state_key_is_refused_with_where_this_one_keeps_it(run, vms_of, fake_ng):
    selection = vms_of("e-2")
    _vmware_rows(fake_ng, "status", None)
    refusal = _narrow(run, selection, "status", "eq", "running").refusal
    assert refusal.code == "unknown_measure" and "for_person" not in refusal.detail
    assert refusal.message.startswith("No member of the set returned the property 'status'")
    assert refusal.detail["next_step"].endswith("Their state is kept under power_state, powerState.")


def test_a_state_key_ng_leaves_out_beside_another_it_keeps_is_never_said_unpublished(run, estate, vms_of):
    refusal = _narrow(run, vms_of("e-2", keys=["powerState"]), "power_state", "eq", "running").refusal
    assert refusal.code == "unknown_measure" and "for_person" not in refusal.detail
    assert refusal.message.startswith("No member of the set returned the property 'power_state'")
    assert refusal.detail["next_step"].endswith("Their state is kept under powerState.")
    assert [call["properties"] for call in estate.narrow_calls()] == [["power_state"], ["powerState"]]


def test_a_kind_whose_every_state_key_ng_leaves_out_is_said_unpublished(run, vms_of):
    refusal = _narrow(run, vms_of("e-2", keys=[]), "powerState", "eq", "powered off").refusal
    assert refusal.detail["for_person"] is True
    assert refusal.message == ("NG does not publish the power state of the VMware VM objects, so whether they are "
                               "powered off cannot be told.")


def test_a_kinds_other_state_property_reads_the_word_and_leaves_a_state_it_does_not_tell_undecided(run, vms_of,
                                                                                                    fake_ng, store,
                                                                                                    ctx):
    selection = vms_of("h-4")
    _morpheus_status(fake_ng, "provisioned")
    answer = _narrow(run, selection, "status", "eq", "running").answer
    assert _judged(answer) == (0, 0, 1) and "set_note" not in answer.summary
    assert store.get_selection(ctx, answer.refs_out.selection_ref).note == (
        "1 object has Status provisioned, which does not tell whether it is running, so it is neither kept nor "
        "counted as failing.")


def test_a_property_that_is_not_a_state_is_judged_as_before(run, vms_of, fake_ng):
    selection = vms_of("e-2")
    _vmware_rows(fake_ng, "toolsStatus", "guestToolsNotRunning")
    answer = _narrow(run, selection, "toolsStatus", "eq", "running").answer
    assert _judged(answer) == (0, 14, 0)
    assert answer.summary["values_not_carried"].startswith("No member has toolsStatus 'running'")
    assert "set_note" not in answer.summary
