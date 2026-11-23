"""Every id of a map is checked; a refused batch is halved and retried until each id's own status is known."""

from __future__ import annotations

from pyxbotagent.tools import relations as rel

MAP_BODY = {"type": "vmware-vm-topology", "format": "json", "includeItemIds": True}


def _typed(item_id: str, name: str, kind: str) -> dict[str, str]:
    return {"item_id": item_id, "label": name, "hw_type": "vmware", "subsystem": kind}


def _lookup(estate, ids: list[str], *, rows=None, refused: bool = False, status: int = 403) -> None:
    estate.ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True, "properties": []},
                  response=rows, error={"status": status, "body": "not visible"} if refused else None)


def _map(estate, rows: list[dict[str, str]]):
    estate.ng.add("POST", "exporter/topology", body=MAP_BODY, response=rows)


def test_a_column_with_more_ids_than_one_lookup_is_asked_in_batches(run, estate, store, ctx, monkeypatch):
    monkeypatch.setattr(rel, "MAX_END_OBJECTS", 2)
    _map(estate, [{"VM": f"app0{n}", "VM ID": f"id-vm{n}"} for n in range(3)])
    _lookup(estate, ["id-vm0", "id-vm1"], rows=[_typed("id-vm0", "app00", "vm"), _typed("id-vm1", "app01", "vm")])
    _lookup(estate, ["id-vm2"], rows=[_typed("id-vm2", "app02", "vm")])
    answer = run("topology", {"type": "vmware-vm-topology"}).answer
    assert not estate.ng.unplayed()
    cells = [row["level_1"] for row in store.read_result_data(ctx, answer.refs_out.result_ref)]
    assert [cell.get("item_id") for cell in cells] == ["id-vm0", "id-vm1", "id-vm2"]
    assert "cells_not_checked" not in answer.summary


def test_one_refused_id_never_takes_the_objects_of_its_column_with_it(run, estate, store, ctx):
    _map(estate, [{"Datastore": "ds-a", "Datastore ID": "id-ds-a"},
                  {"Datastore": "ds-b", "Datastore ID": "id-ds-b"},
                  {"Datastore": "hidden", "Datastore ID": "id-hidden"}])
    _lookup(estate, ["id-ds-a", "id-ds-b", "id-hidden"], refused=True)
    _lookup(estate, ["id-ds-a"], rows=[_typed("id-ds-a", "ds-a", "datastore")])
    _lookup(estate, ["id-ds-b", "id-hidden"], refused=True)
    _lookup(estate, ["id-ds-b"], rows=[_typed("id-ds-b", "ds-b", "datastore")])
    _lookup(estate, ["id-hidden"], refused=True)
    answer = run("topology", {"type": "vmware-vm-topology"}).answer
    assert not estate.ng.unplayed()
    cells = [row["level_1"] for row in store.read_result_data(ctx, answer.refs_out.result_ref)]
    assert cells[0]["item_id"] == "id-ds-a" and cells[1]["item_id"] == "id-ds-b"
    assert cells[2] == {"text": "hidden", "node_id": "id-hidden"}
    # a 403 is NG not confirming, said to the person beside the map - never "not objects"
    assert answer.summary["cells_not_confirmed"] == {"Datastore": 1}
    assert "cells_not_objects" not in answer.summary
    # said once and short, for a person: the column counts stay in the summary for code
    assert answer.summary["cells_not_verified"] == ("1 cell of this map is shown without a link: NG did not confirm "
                                                    "it as an object you may see.")
    assert "Datastore" not in answer.summary["cells_not_verified"]


def test_no_items_found_says_the_ids_are_no_objects(run, estate, store, ctx):
    _map(estate, [{"Volume": "Unknown volume", "Volume ID": "unmapped-volumes"}])
    _lookup(estate, ["unmapped-volumes"], refused=True, status=404)
    answer = run("topology", {"type": "vmware-vm-topology"}).answer
    assert answer.summary["cells_not_objects"] == ["Volume"] and "cells_not_verified" not in answer.summary


def test_counterpart_a_column_ng_refuses_id_by_id_stays_as_the_map_names_it(run, estate, store, ctx):
    wwns = [f"wwn-{n}" for n in range(4)]
    _map(estate, [{"Port": f"5000144{n}", "Port ID": one} for n, one in enumerate(wwns)])
    for batch in (wwns, wwns[:2], wwns[:1], wwns[1:2], wwns[2:], wwns[2:3], wwns[3:]):
        _lookup(estate, batch, refused=True)
    answer = run("topology", {"type": "vmware-vm-topology"}).answer
    assert not estate.ng.unplayed()
    cells = [row["level_1"] for row in store.read_result_data(ctx, answer.refs_out.result_ref)]
    assert all("item_id" not in cell and cell["node_id"].startswith("wwn-") for cell in cells)
    assert answer.summary["cells_not_confirmed"] == {"Port": 4}


def test_past_the_budget_of_lookups_the_rest_is_said_as_not_checked(run, estate, store, ctx, monkeypatch):
    monkeypatch.setattr(rel, "MAX_ACCESS_LOOKUPS", 1)
    _map(estate, [{"Port": "a", "Port ID": "wwn-a"}, {"Port": "b", "Port ID": "wwn-b"}])
    _lookup(estate, ["wwn-a", "wwn-b"], refused=True)
    answer = run("topology", {"type": "vmware-vm-topology"}).answer
    assert answer.summary["cells_not_checked"] == {"Port": 2}
    # cells NG was not asked about are shown without a link too, and said in the same short sentence
    assert answer.summary["cells_not_verified"] == ("2 cells of this map are shown without a link: NG did not "
                                                    "confirm them as objects you may see.")
