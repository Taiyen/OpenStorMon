"""A word condition NG has no matching value for still judges as asked, and the answer lists the values members do carry."""

from __future__ import annotations

import pytest

from pyxbotagent.compose.base import names_internal

IDS = [f"vm-{n}" for n in range(1, 6)]


def _typed(value, *, label=None, unit=None, kind="string"):
    return {"raw": str(value), "value": value, "unit": unit, "type": kind, "label": label}


def _config(item_id, **props):
    return {"item_id": item_id, "label": f"app{item_id[3:]}", "hw_type": "proxmox", "subsystem": "vm",
            "parent": "pve001", "configuration": props}


def _power(fake_ng, ids, states, *, label="Power State"):
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True, "properties": ["power_state"]},
                response=[_config(one, power_state=_typed(state, label=label)) for one, state in zip(ids, states)])


STATES = ["on", "on", "on", "off", "on"]


def test_a_word_no_member_carries_is_judged_as_asked_with_the_values_ng_records(call, make_set, fake_ng, store, ctx):
    sel, _ = make_set(IDS)
    _power(fake_ng, IDS, STATES)
    outcome = call("narrow_selection", {"selection_ref": sel.ref, "conditions": [
        {"key": "power_state", "op": "eq", "value": "running"}]})
    assert outcome.ok, outcome.to_json()
    answer = outcome.answer
    # none passed is the result; the word was never swapped for one NG records
    assert answer.extras["kept"] == 0 and answer.narrowed.outside == answer.narrowed.asked == 5
    assert answer.narrowed.by == "Power State is running"
    said = answer.summary["values_not_carried"]
    assert said == "No member has Power State 'running'; the values they have are on (4), off (1)."
    assert not names_internal(said)
    assert answer.summary["values_recorded"] == {"Power State": [{"value": "on", "members": 4},
                                                                 {"value": "off", "members": 1}]}
    assert "next_step" not in answer.to_json()


def test_the_same_condition_in_ngs_own_word_narrows(call, make_set, fake_ng, store, ctx):
    sel, _ = make_set(IDS)
    _power(fake_ng, IDS, STATES)
    answer = call("narrow_selection", {"selection_ref": sel.ref, "conditions": [
        {"key": "power_state", "op": "eq", "value": "ON"}]}).answer
    made = store.get_selection(ctx, answer.refs_out.selection_ref)
    assert made.item_ids == ["vm-1", "vm-2", "vm-3", "vm-5"]
    assert answer.narrowed.by == "Power State is ON"
    assert answer.summary["values_recorded"] == {"Power State": [{"value": "on", "members": 4},
                                                                 {"value": "off", "members": 1}]}


def test_not_equal_to_a_word_no_member_carries_is_refused_with_the_values(call, make_set, fake_ng, store, ctx):
    # 'not running' over values no member carries would keep every member (the 4 Oct false answer: all 152 VMs
    # listed as without tools): refused with the values they have, never judged as 'all passed'
    sel, _ = make_set(IDS)
    _power(fake_ng, IDS, STATES)
    outcome = call("narrow_selection", {"selection_ref": sel.ref, "conditions": [
        {"key": "power_state", "op": "neq", "value": "running"}]})
    assert not outcome.ok and outcome.refusal.code == "unknown_scope_value", outcome.to_json()
    assert outcome.refusal.message.startswith("No member has Power State 'running'")
    assert "on (4), off (1)" in outcome.refusal.message


def test_not_equal_to_a_word_members_carry_narrows(call, make_set, fake_ng, store, ctx):
    sel, _ = make_set(IDS)
    _power(fake_ng, IDS, STATES)
    answer = call("narrow_selection", {"selection_ref": sel.ref, "conditions": [
        {"key": "power_state", "op": "neq", "value": "on"}]}).answer
    assert store.get_selection(ctx, answer.refs_out.selection_ref).item_ids == ["vm-4"]


def test_one_of_names_only_the_words_no_member_carries(call, make_set, fake_ng, store, ctx):
    sel, _ = make_set(IDS)
    _power(fake_ng, IDS, STATES)
    answer = call("narrow_selection", {"selection_ref": sel.ref, "conditions": [
        {"key": "power_state", "op": "in", "value": ["off", "paused"]}]}).answer
    assert store.get_selection(ctx, answer.refs_out.selection_ref).item_ids == ["vm-4"]
    said = answer.summary["values_not_carried"]
    assert "'paused'" in said and "'off'" not in said.split(";")[0]


def test_a_key_without_a_label_is_said_as_words(call, make_set, fake_ng):
    sel, _ = make_set(IDS)
    _power(fake_ng, IDS, STATES, label=None)
    answer = call("narrow_selection", {"selection_ref": sel.ref, "conditions": [
        {"key": "power_state", "op": "eq", "value": "running"}]}).answer
    assert "power state 'running'" in answer.summary["values_not_carried"]
    assert not names_internal(answer.summary["values_not_carried"])


def test_a_number_no_member_has_is_a_plain_verdict(call, make_set, fake_ng):
    sel, _ = make_set(IDS)
    fake_ng.add("POST", "exporter/configuration", body={"uuids": IDS, "typed": True, "properties": ["vcpus"]},
                response=[_config(one, vcpus=_typed(2, label="vCPUs", kind="number")) for one in IDS])
    answer = call("narrow_selection", {"selection_ref": sel.ref, "conditions": [
        {"key": "vcpus", "op": "eq", "value": 3}]}).answer
    assert answer.extras["kept"] == 0 and answer.narrowed.outside == answer.narrowed.asked == 5
    assert answer.empty.statement == 'No member of the list matched "vCPUs is 3".'


@pytest.mark.parametrize("op, value", [("gt", 8), ("contains", "windows")])
def test_a_comparison_or_a_text_search_that_matches_nothing_is_a_verdict(call, make_set, fake_ng, op, value):
    sel, _ = make_set(IDS)
    fake_ng.add("POST", "exporter/configuration", body={"uuids": IDS, "typed": True, "properties": ["os"]},
                response=[_config(one, os=_typed(4 if op == "gt" else "Debian 12", label="OS")) for one in IDS])
    outcome = call("narrow_selection", {"selection_ref": sel.ref, "conditions": [
        {"key": "os", "op": op, "value": value}]})
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.extras["kept"] == 0 and outcome.answer.narrowed.outside == 5


def test_members_without_any_value_are_undecided_not_refused(call, make_set, fake_ng, store, ctx):
    sel, _ = make_set(IDS)
    fake_ng.add("POST", "exporter/configuration", body={"uuids": IDS, "typed": True, "properties": ["power_state"]},
                response=[_config(one, power_state=_typed(None, label="Power State")) for one in IDS])
    outcome = call("narrow_selection", {"selection_ref": sel.ref, "conditions": [
        {"key": "power_state", "op": "eq", "value": "running"}]})
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.extras["undecided"] == 5 and outcome.answer.narrowed.outside == 0
    assert store.get_selection(ctx, outcome.answer.refs_out.selection_ref).complete is False


def test_a_word_one_member_carries_is_a_verdict_over_the_rest(call, make_set, fake_ng, store, ctx):
    sel, _ = make_set(IDS)
    _power(fake_ng, IDS, STATES)
    answer = call("narrow_selection", {"selection_ref": sel.ref, "conditions": [
        {"key": "power_state", "op": "eq", "value": "off"}]}).answer
    assert store.get_selection(ctx, answer.refs_out.selection_ref).item_ids == ["vm-4"]
    assert answer.narrowed.outside == 4
