"""VMs using a storage come from the one map that holds VMs, because NG relates its volumes to nothing outside it."""

from __future__ import annotations

import json
from typing import Any

from pyxbotagent.adapters.scripted import tool_calls

from .conftest import ARRAY, SAN_MAP, SERVER_MAP, SERVER_PATHS, VCENTER, VMS, san_row, server_row, typed

USING = f'Show me all VMs using capacity from storage "{ARRAY}".'
VMS_BELOW = {"direction": "children", "kind": "vm"}


def test_the_vms_on_the_volumes_of_the_array_come_from_its_server_map(run, estate, store, ctx):
    stor = estate.array().hold("s-1")
    first = run("relations", {"object_ref": stor.ref, **VMS_BELOW}, sentence=USING)
    # the array's own children hold no VM: the way down its relations is offered first, as before
    assert first.refusal.code == "unknown_scope_value"
    outcome = run("relations", first.refusal.detail["retry_with"], sentence=USING)

    assert outcome.answer is not None, outcome.refusal
    answer = outcome.answer
    assert sorted(one["name"] for one in answer.rows) == VMS
    assert answer.summary["map"] == {"type": SERVER_MAP["type"], "label": SERVER_MAP["label"]}
    assert answer.summary["judged"] == {"set_size": 13, "passed": 6, "not_passed": 7, "undecided": 0}
    # both maps are read for the kind, each narrowed to the array; neither is read whole
    assert sorted(estate.map_reads()) == sorted([SAN_MAP["type"], SERVER_MAP["type"]])
    first_row = next(one for one in answer.rows if one["name"] == "lnx-app-001")
    assert first_row["through"] == "vol_oracle_data_01 (volume)" and first_row["paths"] == 2
    stored = store.read_result_data(ctx, answer.refs_out.result_ref)
    held = next(one for one in stored if one["name"] == "lnx-app-001")
    assert held["parent"] == VCENTER and [cell["text"] for cell in held["through_cell"]] == ["vol_oracle_data_01"]
    selection = store.get_selection(ctx, answer.refs_out.selection_ref)
    assert selection.complete and len(selection.item_ids) == 6


def test_a_count_over_them_names_the_map_and_never_says_child(run, estate, compose):
    stor = estate.array().hold("s-1")
    answer = run("relations", {"object_ref": stor.ref, **VMS_BELOW, "depth": 4}, sentence=USING).answer
    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]},
                      fresh=[answer.refs_out.result_ref])
    assert claim["verification"]["passed"], claim
    assert claim["count"] == 6 and claim["complete"] is True
    assert "child" not in claim["text"]
    assert SERVER_MAP["label"] in answer.summary["set_note"]


def test_one_vm_is_said_by_its_way_on_the_map_never_as_a_child(run, estate, compose):
    stor = estate.array().hold("s-1")
    answer = run("relations", {"object_ref": stor.ref, **VMS_BELOW, "depth": 4}, sentence=USING).answer
    position = next(at for at, one in enumerate(answer.rows) if one["name"] == "lnx-app-003")
    [claim] = compose({"kind": "relation", "result_refs": [answer.refs_out.result_ref], "row": {"position": position}},
                      fresh=[answer.refs_out.result_ref])
    assert claim["verification"]["passed"], claim
    assert claim["text"] == f"{ARRAY} → vol_oracle_redo_01 → lnx-app-003 (VM)."


def test_counterexample_what_the_array_itself_holds_is_read_from_its_relations(run, estate):
    stor = estate.array().hold("s-1")
    estate.below("s-1", "v-1", "v-2", kind="volume")
    answer = run("relations", {"object_ref": stor.ref, "direction": "children", "kind": "volume"}).answer
    assert [one["name"] for one in answer.rows] == ["vol_oracle_data_01", "vol_oracle_redo_01"]
    assert estate.map_reads() == []


def _told(request: dict[str, Any]) -> dict[str, Any]:
    return json.loads(request["messages"][-1]["content"])


def test_the_lab_turn_replayed_lists_the_vms_where_it_asked_which_map(ask, estate):
    # the calls of the lab's turn, then what its refusal points to: relations with the kind, the way it offers
    estate.array()
    seen: dict[str, Any] = {}

    def use_is_relations(request: dict[str, Any]) -> dict[str, Any]:
        seen["map"] = _told(request)
        return tool_calls(("relations", {"object_ref": "o_1", **VMS_BELOW}))

    def the_way_down(request: dict[str, Any]) -> dict[str, Any]:
        return tool_calls(("relations", _told(request)["error"]["detail"]["retry_with"]))

    def count_them(request: dict[str, Any]) -> dict[str, Any]:
        seen["vms"] = _told(request)
        return tool_calls(("compose_answer", {"claims": [{"kind": "count",
                                                          "result_refs": [seen["vms"]["refs_out"]["result_ref"]]}],
                                              "language": "en"}))

    message, _model = ask(USING, [
        tool_calls(("search_objects", {"query": ARRAY, "name_op": "eq", "scope": {"kind": "storage"}})),
        tool_calls(("search_objects", {"query": ARRAY, "name_op": "eq"})),
        tool_calls(("topology", {"subject": {"object_ref": "o_1"}, "type": "VM - Storage"})),
        tool_calls(("topology", {"subject": {"object_ref": "o_1"}, "type": "storage-vm-topology"})),
        use_is_relations,
        the_way_down,
        count_them,
    ])
    # the map read for itself is still the person's pick, and its refusal points a question of use to relations
    assert seen["map"]["error"]["code"] == "ambiguous_subject"
    assert "relations" in seen["map"]["error"]["detail"]["next_step"]
    assert [block["type"] for block in message["blocks"]] != ["question"]
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["count"] == 6, claim
    table = next(block for block in message["blocks"] if block["type"] == "table")
    shown = json.dumps(table, ensure_ascii=False)
    assert all(name in shown for name in VMS) and "vol_oracle_data_01" in shown and VCENTER in shown
    # the answer says which of NG's maps it was read from
    assert SERVER_MAP["label"] in shown



def test_a_pool_the_maps_do_not_draw_is_read_through_the_volumes_it_holds(run, estate, store, ctx):
    # the maps draw the array and its volumes, never the pool: its own volumes on them lead to the VMs
    estate.array()
    estate.below("p-1", kind="vm").no_parents_of_kind("p-1", "vm")
    for one in (SAN_MAP, SERVER_MAP):
        estate.drawn(one, "p-1", [])
    estate.ng.add("POST", "exporter/topology", body={"type": SAN_MAP["type"], "format": "json",
                                                     "includeItemIds": True}, response=[san_row()])
    estate.ng.add("POST", "exporter/topology", body={"type": SERVER_MAP["type"], "format": "json",
                                                     "includeItemIds": True},
                  response=[server_row(*path) for path in SERVER_PATHS] + [server_row("f-3", "n-5", "w-3", "s-2")])
    estate.ng.add("POST", "exporter/configuration", body={"uuids": ["e-1", "e-2", "e-3"], "typed": True,
                                                          "properties": []},
                  response=[typed(one) for one in ("e-1", "e-2", "e-3")])
    estate.ng.add("POST", "exporter/configuration", body={"uuids": ["s-1"], "typed": True, "properties": []},
                  response=[typed("s-1")])
    pool = estate.hold("p-1")
    answer = run("relations", {"object_ref": pool.ref, **VMS_BELOW, "depth": 4}, sentence=USING).answer

    assert answer is not None
    assert sorted(one["name"] for one in answer.rows) == VMS
    # the sibling array's VM of the same name is on no path of the pool's volumes
    assert "n-5" not in store.get_selection(ctx, answer.refs_out.selection_ref).item_ids
    first_row = next(one for one in answer.rows if one["name"] == "lnx-app-003")
    assert first_row["through"] == "vol_oracle_redo_01 (volume)"
