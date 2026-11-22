"""What the maps of the kind change and what they leave: an array whose own map holds the kind answers from it, a map
of the kind that names the array nowhere adds nothing, and showing a map is still the person's pick."""

from __future__ import annotations

from pyxbotagent.adapters.scripted import tool_calls

from .conftest import (DATASTORE_MAP, ESERIES, ON_ARRAY, OWN_MAPS, SERVER_MAP, VM_STORAGE, VPLEX)

DATASTORES = {"direction": "children", "kind": "datastore", "depth": 4}
VMS = {"direction": "children", "kind": "vm", "depth": 4}


def test_vms_of_the_array_come_from_its_own_map_while_its_datastores_come_from_the_maps_of_their_kind(
        run, estate, store, ctx):
    array = estate.lab_array("s-1").hold("s-1")
    vms = run("relations", {"object_ref": array.ref, **VMS},
              sentence=f'Show me all VMs using capacity from storage "{ESERIES}".').answer

    # its own Server/VM map links it to VMs: that answers, and no map of another class is listed or read
    assert vms is not None and vms.summary["map"] == {"type": SERVER_MAP["type"], "label": SERVER_MAP["label"]}
    assert len(vms.rows) == 6
    assert estate.kinds_listed() == [] and estate.kind_map_reads() == []

    datastores = run("relations", {"object_ref": array.ref, **DATASTORES},
                     sentence=f'Show me datastores using storage "{ESERIES}".')
    assert datastores.answer is not None, datastores.refusal
    selection = store.get_selection(ctx, datastores.answer.refs_out.selection_ref)
    assert sorted(selection.item_ids) == sorted(ON_ARRAY["s-1"])


def test_maps_of_the_kind_that_name_the_array_nowhere_add_nothing(run, estate, compose):
    array = estate.lab_array("x-1").hold("x-1")
    outcome = run("relations", {"object_ref": array.ref, **DATASTORES},
                  sentence=f'Show me datastores using storage "{VPLEX}".')

    assert outcome.answer is None
    refusal = outcome.refusal
    assert refusal.code == "unsupported"
    assert ("The paths of these maps that name SIM - vplex or what NG relates below it hold no object of kind "
            "'datastore'.") in refusal.message
    assert refusal.message.endswith(
        f"The paths of {VM_STORAGE['label']} and {DATASTORE_MAP['label']}, of the maps NG lists for kind 'datastore', "
        "that name SIM - vplex hold no object of that kind.")
    # both were read for the array alone; neither is offered, as the topology of the array never draws them
    assert estate.kind_map_reads() == [(VM_STORAGE["type"], "x-1"), (DATASTORE_MAP["type"], "x-1")]
    assert refusal.detail["maps_read"] == [*OWN_MAPS, VM_STORAGE, DATASTORE_MAP]
    assert refusal.detail["types"] == [] and "none is offered" in refusal.detail["next_step"]

    [claim] = compose({"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported"}, fresh=[],
                      refused=(outcome,))
    assert claim["kind"] == "unavailable" and claim["verification"]["passed"], claim
    for none_said in ("no datastore", "none use", "not used", "has no related"):
        assert none_said not in claim["text"].lower()


def test_showing_the_topology_of_the_array_still_asks_which_map_where_its_datastores_answer(
        ask, run, estate, store, ctx):
    estate.lab_array("s-1")
    message, _model = ask(f"Show me the topology of {ESERIES}.", [
        tool_calls(("search_objects", {"query": ESERIES})),
        tool_calls(("topology", {"subject": {"object_ref": "o_1"}, "type": ""})),
        tool_calls(("compose_answer", {"claims": [{"kind": "question", "result_refs": [], "question": {
            "text": "", "why": "other", "allow_free_text": True,
            "options": [{"value": one["type"]} for one in OWN_MAPS]}}], "language": "en"})),
    ])
    [block] = message["blocks"]
    assert block["type"] == "question"
    assert [one["label"] for one in block["config"]["options"]] == [one["label"] for one in OWN_MAPS]
    # only the array's own kind is asked for its maps, to see whether it has one of its own
    assert estate.map_reads() == [] and estate.kinds_listed() == [
        {"class": "storage", "hw_type": "eseries", "subsystem": "device"}]

    # the question of use on the same array is no map to pick: it is answered
    outcome = run("relations", {"object_ref": estate.hold("s-1").ref, **DATASTORES},
                  sentence=f'Show me datastores using storage "{ESERIES}".')
    assert outcome.answer is not None, outcome.refusal
    assert sorted(store.get_selection(ctx, outcome.answer.refs_out.selection_ref).item_ids) == sorted(ON_ARRAY["s-1"])
