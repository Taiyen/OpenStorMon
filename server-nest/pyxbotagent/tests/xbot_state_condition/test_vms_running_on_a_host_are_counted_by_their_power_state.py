"""'How many VMs are running on host X' counts the VMs kept to their power state, never every VM assigned."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls

from .conftest import ESXI, VME, last


def _compose(claims: list[dict[str, Any]], asked: list[dict[str, Any]]) -> dict[str, Any]:
    return tool_calls(("compose_answer", {"claims": claims, "asked": asked, "language": "en"}))


def _children_of_the_host(request: dict[str, Any]) -> dict[str, Any]:
    host = last(request)["refs_out"]["object_refs"][0]["ref"]
    return tool_calls(("relations", {"object_ref": host, "direction": "children", "kind": "vm"}))


def _told(request: dict[str, Any]) -> str:
    return " ".join(last(request)["error"]["detail"]["errors"])


def _texts(message: dict[str, Any]) -> list[str]:
    return [claim["text"] for claim in message["claims"]]


def _badges(message: dict[str, Any]) -> list[str]:
    return [badge["text"] for block in message["blocks"] for badge in block.get("badges") or []]


def test_the_vmehost4_turn_replayed_is_sent_to_the_power_state_and_counts_none_running(ask, estate):
    # the calls of the trace: search, relations children vm, a count over them with the ask restated
    estate.host("h-4")
    refs: dict[str, str] = {}

    def count_every_vm(request):
        refs["listing"] = last(request)["refs_out"]["result_ref"]
        refs["set"] = last(request)["refs_out"]["selection_ref"]
        return _compose([{"kind": "count", "result_refs": [refs["listing"]], "relation": "child"}],
                        [{"form": "which", "about": ["o_1"], "in_state": "running"}])

    def narrow_as_told(request):
        told = _told(request)
        assert f"narrow {refs['set']} with narrow_selection" in told and "'power_state'" in told
        assert "'running'" in told and f"every one of {refs['set']} (1 object)," in told
        return tool_calls(("narrow_selection", {"selection_ref": refs["set"], "conditions": [
            {"key": "power_state", "op": "eq", "value": "running"}]}))

    def count_the_narrowed(request):
        narrowed = last(request)
        assert narrowed["summary"]["kept"] == 0 and narrowed["summary"]["dropped"] == 1
        return _compose([{"kind": "count", "result_refs": [narrowed["refs_out"]["result_ref"]]}],
                        [{"form": "which", "about": ["o_1"], "in_state": "running"}])

    message, model = ask(f"How many VMs are running on HPE Morpheus VME host {VME}?", [
        tool_calls(("search_objects", {"query": VME, "name_op": "eq"})),
        _children_of_the_host,
        count_every_vm,
        narrow_as_told,
        count_the_narrowed,
    ])
    assert len(model.requests) == 5
    assert _texts(message) == ['None of the 1 objects matched "Power State is running".']
    assert _badges(message) == ["Power State 'running' was read as on."]


def test_the_esxi_02_turn_after_the_pick_replayed_counts_8_of_14(ask, estate):
    estate.host("e-2")
    refs: dict[str, str] = {}

    def count_every_vm(request):
        refs["set"] = last(request)["refs_out"]["selection_ref"]
        return _compose([{"kind": "count", "result_refs": [last(request)["refs_out"]["result_ref"]]}],
                        [{"form": "count", "about": ["o_1"], "quantity": "VMs", "in_state": "running"}])

    def narrow_as_told(request):
        told = _told(request)
        assert "'power_state'" in told and "poweredOn" in told
        return tool_calls(("narrow_selection", {"selection_ref": refs["set"], "conditions": [
            {"key": "power_state", "op": "eq", "value": "running"}]}))

    def count_the_narrowed(request):
        narrowed = last(request)
        judged = narrowed["summary"]["judged"]
        assert (judged["passed"], judged["not_passed"], judged["undecided"]) == (8, 6, 0)
        assert narrowed["summary"]["set_note"] == "Power State 'running' was read as poweredOn."
        return _compose([{"kind": "count", "result_refs": [narrowed["refs_out"]["result_ref"]]}],
                        [{"form": "count", "about": ["o_1"], "quantity": "VMs", "in_state": "running"}])

    message, model = ask(f"How many VMs are running on ESXi server {ESXI}?", [
        tool_calls(("search_objects", {"query": ESXI})),
        _children_of_the_host,
        count_every_vm,
        narrow_as_told,
        count_the_narrowed,
    ])
    assert len(model.requests) == 5
    assert [text.split(" matching ")[0] for text in _texts(message)] == ["8 VMware VMs"]
    assert _badges(message) == ["Power State 'running' was read as poweredOn."]


def test_a_count_left_on_every_vm_after_the_one_retry_says_it_counts_every_one(ask, estate):
    estate.host("e-2")

    def count_every_vm(request):
        return _compose([{"kind": "count", "result_refs": [last(request)["refs_out"]["result_ref"]]}],
                        [{"form": "count", "about": ["o_1"], "in_state": "running"}])

    first = {}

    def same_again(request):
        first["told"] = _told(request)
        return _compose([{"kind": "count", "result_refs": ["r_2"]}], [{"form": "count", "about": ["o_1"],
                                                                        "in_state": "running"}])

    message, model = ask(f"How many VMs are running on ESXi server {ESXI}?", [
        tool_calls(("search_objects", {"query": ESXI})),
        _children_of_the_host,
        count_every_vm,
        same_again,
    ])
    assert "narrow s_1 with narrow_selection" in first["told"]
    assert _texts(message) == ["esxi-02.production.lab.local has 14 children: 14 VMs."]
    assert _badges(message) == ["This counts every one, whatever its state; which of them are running was not read."]


def test_the_right_path_narrowed_by_ngs_own_value_passes_unchanged(ask, estate):
    # the ask restated without a state, as a model that sets none sends it
    estate.host("e-2")
    refs: dict[str, str] = {}

    def narrow(request):
        refs["set"] = last(request)["refs_out"]["selection_ref"]
        return tool_calls(("narrow_selection", {"selection_ref": refs["set"], "conditions": [
            {"key": "powerState", "op": "eq", "value": "poweredOn"}]}))

    def count_the_narrowed(request):
        narrowed = last(request)
        judged = narrowed["summary"]["judged"]
        assert (judged["passed"], judged["not_passed"], judged["undecided"]) == (8, 6, 0)
        assert "set_note" not in narrowed["summary"]
        return _compose([{"kind": "count", "result_refs": [narrowed["refs_out"]["result_ref"]]}],
                        [{"form": "which", "about": [narrowed["refs_out"]["selection_ref"]]}])

    message, model = ask(f"How many VMs are running on ESXi server {ESXI}?", [
        tool_calls(("search_objects", {"query": ESXI})),
        _children_of_the_host,
        narrow,
        count_the_narrowed,
    ])
    assert len(model.requests) == 4
    assert [text.split(" matching ")[0] for text in _texts(message)] == ["8 VMware VMs"] and _badges(message) == []


@pytest.mark.parametrize("key", ["power_state", "powerState"])
def test_the_right_path_with_the_state_restated_needs_no_retry(ask, estate, key):
    estate.host("e-2")

    def narrow(request):
        return tool_calls(("narrow_selection", {"selection_ref": last(request)["refs_out"]["selection_ref"],
                                                "conditions": [{"key": key, "op": "eq", "value": "poweredOn"}]}))

    message, model = ask(f"How many VMs are running on ESXi server {ESXI}?", [
        tool_calls(("search_objects", {"query": ESXI})),
        _children_of_the_host,
        narrow,
        lambda request: _compose([{"kind": "count", "result_refs": [last(request)["refs_out"]["result_ref"]]}],
                                 [{"form": "count", "about": ["o_1"], "in_state": "running"}]),
    ])
    assert len(model.requests) == 4
    assert [text.split(" matching ")[0] for text in _texts(message)] == ["8 VMware VMs"] and _badges(message) == []


@pytest.mark.parametrize("in_state", [None, "running"])
def test_the_right_path_by_ngs_other_vmware_key_is_answered_as_it_is(ask, estate, in_state):
    # the model on .40 narrows VMware VMs by power_state, which NG publishes beside powerState
    estate.host("e-2")
    answers: list[dict[str, Any]] = []

    def narrow(request):
        return tool_calls(("narrow_selection", {"selection_ref": last(request)["refs_out"]["selection_ref"],
                                                "conditions": [{"key": "power_state", "op": "eq",
                                                                "value": "poweredOn"}]}))

    def count(request):
        answers.append(last(request))
        asked = {"form": "which", "about": [answers[0]["refs_out"]["selection_ref"]], "in_state": in_state}
        return _compose([{"kind": "count", "result_refs": [answers[0]["refs_out"]["result_ref"]]}], [asked])

    message, model = ask(f"How many VMs are running on ESXi server {ESXI}?", [
        tool_calls(("search_objects", {"query": ESXI})),
        _children_of_the_host,
        narrow,
        count,
        count,
    ])
    assert len(model.requests) == 4
    assert [text.split(" matching ")[0] for text in _texts(message)] == ["8 VMware VMs"] and _badges(message) == []


def test_the_state_word_by_ngs_other_vmware_key_counts_the_8_running_never_none(ask, estate):
    estate.host("e-2")
    answers: list[dict[str, Any]] = []

    def narrow(request):
        return tool_calls(("narrow_selection", {"selection_ref": last(request)["refs_out"]["selection_ref"],
                                                "conditions": [{"key": "power_state", "op": "eq",
                                                                "value": "running"}]}))

    def count(request):
        answers.append(last(request))
        return _compose([{"kind": "count", "result_refs": [answers[0]["refs_out"]["result_ref"]]}],
                        [{"form": "count", "about": ["o_1"], "in_state": "running"}])

    message, model = ask(f"How many VMs are running on ESXi server {ESXI}?", [
        tool_calls(("search_objects", {"query": ESXI})),
        _children_of_the_host,
        narrow,
        count,
        count,
    ])
    judged = answers[0]["summary"]["judged"]
    assert (judged["passed"], judged["not_passed"], judged["undecided"]) == (8, 6, 0)
    assert len(model.requests) == 4
    assert [text.split(" matching ")[0] for text in _texts(message)] == ["8 VMware VMs"]
    assert _badges(message) == ["Power State 'running' was read as poweredOn."]


def test_a_question_without_a_state_is_not_touched(ask, estate):
    estate.host("e-2")
    message, model = ask(f"How many VMs are on ESXi server {ESXI}?", [
        tool_calls(("search_objects", {"query": ESXI})),
        _children_of_the_host,
        lambda request: _compose([{"kind": "count", "result_refs": [last(request)["refs_out"]["result_ref"]]}],
                                 [{"form": "count", "about": ["o_1"], "quantity": "VMs"}]),
    ])
    assert len(model.requests) == 3
    assert _texts(message) == ["esxi-02.production.lab.local has 14 children: 14 VMs."] and _badges(message) == []
    assert estate.narrow_calls() == []
