"""Datastores using an array are read from the maps NG lists for kind datastore, narrowed to the array, because its own
maps never draw a datastore: the lab turn that asked which map lists them."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls

from tests.xbot_map_membership import conftest as fx

from .conftest import ARRAYS, DATASTORE_MAP, ESERIES_VMS, ON_ARRAY, VCENTER_OF, VM_COLUMNS, VM_STORAGE, drawn_row

DATASTORES = {"direction": "children", "kind": "datastore"}


def using(item_id: str) -> str:
    return f'Show me datastores using storage "{ARRAYS[item_id]}".'


def _told(request: dict[str, Any]) -> dict[str, Any]:
    return json.loads(request["messages"][-1]["content"])


@pytest.mark.parametrize("item_id", ["s-1", "t-1"], ids=["eseries", "3par"])
def test_the_lab_turn_replayed_lists_the_datastores_where_it_asked_which_map(ask, estate, item_id):
    # the lab's calls: the array by name, relations with the kind, the way down it offers; then the map it asked about
    estate.lab_array(item_id)
    seen: dict[str, Any] = {}

    def the_way_down(request: dict[str, Any]) -> dict[str, Any]:
        return tool_calls(("relations", _told(request)["error"]["detail"]["retry_with"]))

    def answer_or_the_map(request: dict[str, Any]) -> dict[str, Any]:
        seen["relations"] = told = _told(request)
        if "error" in told:
            return tool_calls(("topology", {"subject": {"object_ref": "o_1"}, "type": ""}))
        return tool_calls(("compose_answer", {"claims": [{"kind": "count",
                                                          "result_refs": [told["refs_out"]["result_ref"]]}],
                                              "language": "en"}))

    def ask_which_map(request: dict[str, Any]) -> dict[str, Any]:
        told = _told(request)
        options = [{"value": one["type"]} for one in told["error"]["detail"]["types"]]
        return tool_calls(("compose_answer", {"claims": [{"kind": "question", "result_refs": [], "question": {
            "text": "", "why": "other", "allow_free_text": True, "options": options}}], "language": "en"}))

    message, _model = ask(using(item_id), [
        tool_calls(("search_objects", {"query": ARRAYS[item_id], "name_op": "eq"})),
        tool_calls(("relations", {"object_ref": "o_1", **DATASTORES})),
        the_way_down,
        answer_or_the_map,
        ask_which_map,
    ])

    assert "error" not in seen["relations"], seen["relations"]
    assert [block["type"] for block in message["blocks"]] != ["question"]
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["count"] == len(ON_ARRAY[item_id]), claim
    table = next(block for block in message["blocks"] if block["type"] == "table")
    shown = json.dumps(table, ensure_ascii=False)
    for datastore in ON_ARRAY[item_id]:
        assert fx.OBJECTS[datastore][0] in shown
    if item_id == "s-1":
        # vmfs-prod-02 of the same vCenter lies on another array
        assert "vmfs-prod-02" not in shown
    assert VCENTER_OF[item_id] in shown
    # the answer says which of NG's maps it was read from
    assert VM_STORAGE["label"] in shown or DATASTORE_MAP["label"] in shown
    assert estate.map_reads().count(DATASTORE_MAP["type"]) == 1


@pytest.mark.parametrize("item_id", ["s-1", "t-1"], ids=["eseries", "3par"])
def test_the_datastores_are_the_ones_both_maps_of_the_kind_link_to_the_array(run, estate, store, ctx, item_id):
    array = estate.lab_array(item_id).hold(item_id)
    outcome = run("relations", {"object_ref": array.ref, **DATASTORES, "depth": 4}, sentence=using(item_id))

    assert outcome.answer is not None, outcome.refusal
    answer = outcome.answer
    selection = store.get_selection(ctx, answer.refs_out.selection_ref)
    # the very objects of the array's rows: the same names under another vCenter are other datastores
    assert sorted(selection.item_ids) == sorted(ON_ARRAY[item_id]) and selection.complete
    assert {one["parent"] for one in store.read_result_data(ctx, answer.refs_out.result_ref)} == {VCENTER_OF[item_id]}
    # both maps NG lists for the kind link the same datastores, so they answer at once and are named
    assert answer.summary["maps"] == [VM_STORAGE, DATASTORE_MAP]
    assert answer.summary["set_note"].startswith(
        f"Read from NG's maps {VM_STORAGE['label']} and {DATASTORE_MAP['label']}, which link the same objects")
    assert "Of the maps NG lists for kind 'datastore' (the paths read of those it draws for" in " ".join(answer.notes)
    assert answer.summary["judged"]["undecided"] == 0
    # each map of the kind is read once, narrowed to the array, never whole
    assert estate.kind_map_reads() == [(VM_STORAGE["type"], item_id), (DATASTORE_MAP["type"], item_id)]
    # the kind's maps come from every platform NG says records it, Morpheus as well as VMware
    assert [one["hw_type"] for one in estate.kinds_listed()] == ["morpheus", "vmware"]
    # through names the array's own volume each datastore lies on
    stored = {one["item_id"]: one for one in store.read_result_data(ctx, answer.refs_out.result_ref)}
    volume = "v-1" if item_id == "s-1" else "tv-1"
    assert [cell["text"] for cell in stored[ON_ARRAY[item_id][0]]["through_cell"]] == [fx.OBJECTS[volume][0]]
    # the VMs of one datastore on the VM map are rows of one way, never several
    assert "paths" not in stored[ON_ARRAY[item_id][0]]


def test_maps_of_the_kind_that_link_different_datastores_are_asked_then_the_pick_answers(run, estate, store, ctx):
    # vmfs-prod-05 holds no VM, so the VM map does not draw it while the datastore map does
    fewer = [drawn_row(VM_COLUMNS, "vcenter-2", "cluster-2", vm, datastore, "s-1", volume)
             for vm, datastore, volume in ESERIES_VMS if datastore != "d-5"]
    array = estate.lab_array("s-1", vm_paths=fewer).hold("s-1")
    asked = run("relations", {"object_ref": array.ref, **DATASTORES, "depth": 4}, sentence=using("s-1"))

    refusal = asked.refusal
    assert refusal is not None and refusal.code == "ambiguous_subject", asked.to_json()
    assert refusal.detail["why"] == "kind_on_several_maps"
    assert refusal.detail["types"] == [VM_STORAGE, DATASTORE_MAP]

    picked = run("relations", {"object_ref": array.ref, **DATASTORES, "depth": 4}, sentence=DATASTORE_MAP["label"])
    answer = picked.answer
    assert answer is not None, picked.refusal
    assert sorted(store.get_selection(ctx, answer.refs_out.selection_ref).item_ids) == sorted(ON_ARRAY["s-1"])
    assert answer.summary["map"] == DATASTORE_MAP and "maps" not in answer.summary
