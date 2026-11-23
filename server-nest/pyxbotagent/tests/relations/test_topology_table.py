"""A map is shown whole as its table of paths; only cells NG names as objects carry an item id."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.tables import page_of
from pyxbotagent.core import schemas
from pyxbotagent.store.access import item_ids_in
from pyxbotagent.testing import StaticCatalog
from pyxbotagent.testing import SAMPLE_NOW_MS
from pyxbotagent.tools import relations  # noqa: F401  (registers the relation tools)

VC = "vmware_vc-1"
TYPES = [{"type": "vmware-vm-topology", "label": "VM - Storage"},
         {"type": "vmware-esxi-topology", "label": "ESXi - SAN Switch"}]
MAP_BODY = {"type": "vmware-vm-topology", "format": "json", "includeItemIds": True, "row_item_id": VC}
LEVELS = ["vCenter", "Cluster", "Cluster Item", "Datastore", "Volume", "Volume Item"]
PATHS = 25


def _path(n: int) -> dict[str, str]:
    """One row of NG's map: a VM on one of two datastores, whose volume NG could not map to a monitored one."""
    ds = 1 + n % 2
    return {"vCenter": "SIM - vmware", "vCenter ID": VC, "Cluster": "DR", "Cluster ID": "id-dr",
            "Cluster Item": f"lnx-app-{n:03d}", "Cluster Item ID": f"id-vm-{n:03d}",
            "Datastore": f"vmfs-prod-0{ds}", "Datastore ID": f"id-ds-{ds}",
            "Volume": "Unknown volume", "Volume ID": "unmapped-volumes",
            "Volume Item": f"50001440000000{ds:02d}", "Volume Item ID": f"unmapped-50001440000000{ds:02d}"}


def _lookup(estate, ids: list[str], *, rows: list[dict[str, str]] | None = None, refused: bool = False) -> None:
    estate.ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True, "properties": []},
                  response=rows, error={"status": 403, "body": "not visible"} if refused else None)


def _typed(item_id: str, name: str, kind: str) -> dict[str, str]:
    return {"item_id": item_id, "label": name, "hw_type": "vmware", "subsystem": kind}


def _map_of_vcenter(run, estate, *, select_column=None, missing_vm=None) -> tuple[Any, Any]:
    vcenter = estate.hold(VC, "SIM - vmware", "vmware", "vcenter")
    estate.ng.add("GET", "exporter/topology/types", params={"class": "virtualization", "hw_type": "vmware"},
                  response=TYPES)
    estate.ng.add("POST", "exporter/topology", body=MAP_BODY, response=[_path(n) for n in range(1, PATHS + 1)])
    _lookup(estate, ["id-dr"], rows=[_typed("id-dr", "DR", "cluster")])
    vms = [f"id-vm-{n:03d}" for n in range(1, PATHS + 1)]
    _lookup(estate, vms, rows=[_typed(one, f"lnx-app-{one[-3:]}", "vm") for one in vms if one != missing_vm])
    _lookup(estate, ["id-ds-2", "id-ds-1"], rows=[_typed("id-ds-2", "vmfs-prod-02", "datastore"),
                                                  _typed("id-ds-1", "vmfs-prod-01", "datastore")])
    _lookup(estate, ["unmapped-volumes"], refused=True)
    _lookup(estate, ["unmapped-5000144000000002", "unmapped-5000144000000001"], refused=True)
    # a refused column is asked again in halves until each refused id is known
    _lookup(estate, ["unmapped-5000144000000002"], refused=True)
    _lookup(estate, ["unmapped-5000144000000001"], refused=True)
    outcome = run("topology", {"type": "vmware-vm-topology", "subject": {"object_ref": vcenter.ref},
                               **({"select_column": select_column} if select_column else {})},
                  sentence="Show the VM - Storage topology of SIM - vmware.")
    assert outcome.ok, outcome.to_json()
    return vcenter, outcome.answer


def test_intermediate_column_selects_all_objects_not_just_displayed_paths(run, estate, store, ctx):
    _, answer = _map_of_vcenter(run, estate, select_column="Cluster Item")
    selection = store.get_selection(ctx, answer.refs_out.selection_ref)
    assert selection.item_ids == [f"id-vm-{n:03d}" for n in range(1, PATHS + 1)]
    assert selection.complete and len(answer.rows) == 20
    assert answer.summary["selected_objects"] == {"column": "Cluster Item", "count": 25,
                                                   "complete": True, "unverified": 0}


def test_repeated_intermediate_objects_are_selected_once_per_id(run, estate, store, ctx):
    _, answer = _map_of_vcenter(run, estate, select_column="Datastore")
    selection = store.get_selection(ctx, answer.refs_out.selection_ref)
    assert selection.item_ids == ["id-ds-2", "id-ds-1"] and selection.complete
    assert answer.summary["count"] == PATHS
    assert answer.summary["selected_objects"]["count"] == 2


def test_intermediate_selection_is_directly_readable_by_the_shared_table(run, estate, store, ctx):
    estate.architecture()
    _, mapped = _map_of_vcenter(run, estate, select_column="Datastore")
    base = "architecture/class/virtualization/hw_type/vmware/subsystem/datastore"
    estate.ng.add("GET", f"{base}/metrics", response=[{"metric": "disk_capacity", "label": "Capacity",
                                                        "unit": "bytes", "unit_state": "stated", "shortcut": "B"}])
    offered = run("capabilities", {"scope": {"class": "virtualization", "platform": "vmware", "kind": "datastore"},
                                   "kind_of": "metrics"})
    assert offered.ok, offered.to_json()
    measure = offered.answer.refs_out.measure_refs[0].ref
    start, end = SAMPLE_NOW_MS - 3_600_000, SAMPLE_NOW_MS
    estate.ng.add("POST", "exporter/timeseries/aggregate", body={"values": "avg", "metric": ["disk_capacity"],
        "scope": {"kind": "datastore", "platforms": ["vmware"], "item_ids": ["id-ds-2", "id-ds-1"]},
        "start": start, "end": end}, response={"items": [
            {**_typed(f"id-ds-{n}", "same-name", "datastore"), "value": n * 1024, "unit": "bytes",
             "unit_shortcut": "B", "contributed_key": "disk_capacity"} for n in (1, 2)]})
    result = run("read_table", {"selection_ref": mapped.refs_out.selection_ref, "columns": [[measure]],
                                "values": "avg", "period": {"kind": "explicit", "start": start, "end": end}})
    assert result.ok, result.to_json()
    assert result.answer.summary["task_complete"] and result.answer.summary["count"] == 2
    rows = store.read_result_data(ctx, result.answer.refs_out.result_ref)["rows"]
    assert [(row["item_id"], row["column_1"]["value"]) for row in rows] == [("id-ds-2", 2048), ("id-ds-1", 1024)]
    assert "architecture/items" not in estate.paths()


def test_selected_column_rechecks_held_objects_and_keeps_partial_coverage(run, estate, store, ctx):
    estate.hold("id-vm-001", "lnx-app-001", "vmware", "vm")
    _, answer = _map_of_vcenter(run, estate, select_column="Cluster Item", missing_vm="id-vm-001")
    selection = store.get_selection(ctx, answer.refs_out.selection_ref)
    assert len(selection.item_ids) == 24 and "id-vm-001" not in selection.item_ids
    assert not selection.complete and not answer.summary["selected_objects"]["complete"]
    assert answer.summary["selected_objects"]["unverified"] == 1
    first = store.read_result_data(ctx, answer.refs_out.result_ref)[0]
    assert "item_id" not in first["level_3"]


def test_unverified_column_does_not_become_a_complete_empty_object_set(run, estate):
    _, answer = _map_of_vcenter(run, estate, select_column="Volume")
    assert answer.refs_out.selection_ref is None
    assert not answer.summary["selected_objects"]["complete"]
    assert answer.summary["selected_objects"]["unverified"] == 1


def test_column_names_are_taken_from_ng_not_inferred_from_question(run, estate):
    vcenter, _ = _map_of_vcenter(run, estate)
    outcome = run("topology", {"type": "vmware-vm-topology", "subject": {"object_ref": vcenter.ref},
                               "select_column": "VMs"})
    assert not outcome.ok and outcome.refusal_code == "malformed_request"
    assert outcome.refusal.detail["columns"] == LEVELS


def _message(ctx, store, fake_ng, clock, *drafts: dict[str, Any], fresh: set[str]) -> dict[str, Any]:
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results=fresh)
    message = build_message(compose_answer(list(drafts), env), thread_id=ctx.thread_id, turn_seq=1,
                            created_at=clock(), trace=[], usage=None, turn_ms=0)
    problems = schemas.errors(message, "message")
    assert not problems, problems
    return message


def test_a_map_is_drawn_whole_as_its_table_of_paths_and_paged_through_its_data_ref(run, estate, store, ctx, fake_ng,
                                                                                    clock):
    _vcenter, answer = _map_of_vcenter(run, estate)
    ref = answer.refs_out.result_ref
    assert answer.summary["count"] == PATHS and answer.summary["columns"] == LEVELS

    message = _message(ctx, store, fake_ng, clock, {"kind": "count", "result_refs": [ref]}, fresh={ref})
    # the map, and after it the page where NG itself draws it (a link from NG's own menu)
    [claim, page] = message["claims"]
    assert claim["verification"]["passed"] and claim["count"] == PATHS, claim
    assert page["entity_kind"] == "page" and page["verification"]["passed"]
    [block, page_block] = message["blocks"]
    assert block["type"] == "table"  # one table, never a tree of edges
    assert page_block["type"] == "value" and page_block["config"]["subject"]["link"].startswith("/")
    config = block["config"]
    assert [column["label"] for column in config["columns"]] == LEVELS
    assert (len(config["rows_inline"]), config["total_rows"], config["data_ref"]["total"]) == (20, PATHS, PATHS)
    first = config["rows_inline"][0]
    assert first[:3] == [{"text": "SIM - vmware", "item_id": VC},
                         {"text": "DR", "item_id": "id-dr"}, {"text": "lnx-app-001", "item_id": "id-vm-001"}]
    # "Unknown volume" is a plain cell with no id, not one shared object
    assert [row[4] for row in config["rows_inline"][:3]] == ["Unknown volume"] * 3
    assert "unmapped" not in str(message)

    # the rest of the table is read a page at a time, in the same columns and the same cells
    result = store.get_result(ctx, ref)
    page = page_of(result, store.read_result_data(ctx, ref), offset=0, limit=100, access_checked_at=0)
    assert page["columns"] == config["columns"] and page["rows"][:20] == config["rows_inline"]
    rest = page_of(result, store.read_result_data(ctx, ref), offset=20, limit=100, access_checked_at=0)
    assert (len(rest["rows"]), rest["total"], rest["next_offset"]) == (PATHS - 20, PATHS, None)


def test_only_cells_ng_names_as_objects_carry_an_item_id_for_the_access_check(run, estate, store, ctx):
    _vcenter, answer = _map_of_vcenter(run, estate)
    stored = store.read_result_data(ctx, answer.refs_out.result_ref)
    ids = item_ids_in(stored)
    assert VC in ids and "id-dr" in ids and "id-vm-001" in ids and "id-ds-1" in ids
    # the map's own labels and addresses are kept as the map names them, never asked of NG as objects
    assert not [one for one in ids if one.startswith("unmapped")]
    assert stored[0]["level_5"] == {"text": "Unknown volume", "node_id": "unmapped-volumes"}
    assert any("Volume and Volume Item" in note for note in answer.notes)
    # the far ends (the volumes) are not objects NG names, so no selection is made of them
    assert answer.refs_out.selection_ref is None


def test_what_the_model_reads_of_a_map_names_levels_and_refs_never_raw_ids(run, estate):
    vcenter, answer = _map_of_vcenter(run, estate)
    row = answer.rows[0]
    assert set(row) == {"chain", "hops"}
    assert row["hops"][0] == {"column": "vCenter", "name": "SIM - vmware", "object_ref": vcenter.ref,
                              "kind": "vcenter"}
    assert row["hops"][2] == {"column": "Cluster Item", "name": "lnx-app-001", "kind": "vm"}
    assert row["hops"][4] == {"column": "Volume", "name": "Unknown volume"}
    assert "id-vm-001" not in str(answer.rows) and "unmapped" not in str(answer.rows)


def test_counterpart_a_read_of_related_objects_stays_a_table_of_objects_and_its_relation_claims_stand(
        run, estate, store, ctx, fake_ng, clock):
    host = estate.architecture().hold("id-esx-4", "esxi-04", "vmware", "esxi")
    estate.relations("id-esx-4", {"direction": "children"},
                     [estate.related("id-vm-1", "app01", "vmware", "vm"),
                      estate.related("id-vm-2", "app02", "vmware", "vm")])
    answer = run("relations", {"object_ref": host.ref, "direction": "children"}).answer
    ref = answer.refs_out.result_ref

    message = _message(ctx, store, fake_ng, clock, {"kind": "count", "result_refs": [ref]}, fresh={ref})
    [block] = message["blocks"]
    assert [column["label"] for column in block["config"]["columns"]][:4] == ["Name", "Class", "Platform", "Kind"]
    child = answer.rows[0]["object_ref"]
    message = _message(ctx, store, fake_ng, clock,
                       {"kind": "relation", "result_refs": [ref], "row": {"object_ref": child}}, fresh={ref})
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["relation"] == "child", claim
