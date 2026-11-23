"""Where an object lives isn't one chain: every ancestry level is named with the specific branch it lies on."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.testing import StaticCatalog
from pyxbotagent.tools import relations  # noqa: F401  (registers the relation tools)


def _row(item_id: str, name: str, kind: str, depth: int, *, root: bool = False,
         page: str | None = None) -> dict[str, Any]:
    return {"item_id": item_id, "label": name, "hw_type": "vmware", "subsystem": kind, "depth": depth,
            "is_root": root, **({"ui_path": page} if page else {})}


def _ancestry(estate, item_id: str, rows: list[dict[str, Any]], *, depth: int | None = None) -> None:
    params: dict[str, Any] = {"direction": "ancestry"}
    if depth is not None:
        params["depth"] = depth
    estate.ng.add("GET", f"architecture/relations/{item_id}", params=params,
                  response={"item": {"item_id": item_id}, "direction": "ancestry", "depth_max": depth or 6,
                            "items": rows, "items_dropped": 0})


VM_ANCESTRY = [
    _row("esx-6", "esxi-06.dr.lab.local", "esxi", 1), _row("rp-db", "DB-Tier", "respool", 1),
    _row("cl-dr", "DR", "cluster", 1), _row("vc-1", "SIM - vmware", "vcenter", 1, root=True),
    _row("cl-prod", "Production", "cluster", 2), _row("ds-1", "vmfs-prod-01", "datastore", 2),
]


def _message(ctx, store, fake_ng, clock, *drafts: dict[str, Any], fresh: set[str]) -> dict[str, Any]:
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results=fresh)
    message = build_message(compose_answer(list(drafts), env), thread_id=ctx.thread_id, turn_seq=1,
                            created_at=clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message")
    return message


def test_every_level_above_an_object_names_the_branch_it_lies_on(run, estate, store, ctx, fake_ng, clock):
    vm = estate.hold("vm-6", "lnx-app-006", "vmware", "vm")
    _ancestry(estate, "vm-6", VM_ANCESTRY)
    # what is above each parent that has anything above it: one read each, one level less deep
    _ancestry(estate, "esx-6", [_row("cl-dr", "DR", "cluster", 1), _row("ds-1", "vmfs-prod-01", "datastore", 1),
                                _row("vc-1", "SIM - vmware", "vcenter", 1, root=True)], depth=5)
    _ancestry(estate, "rp-db", [_row("cl-prod", "Production", "cluster", 1)], depth=5)
    _ancestry(estate, "cl-dr", [_row("vc-1", "SIM - vmware", "vcenter", 1, root=True)], depth=5)
    answer = run("relations", {"object_ref": vm.ref, "direction": "ancestry"},
                 sentence="Where does lnx-app-006 live?").answer

    branch = {row["name"]: row.get("branch") for row in answer.rows}
    assert branch == {"esxi-06.dr.lab.local": "esxi-06.dr.lab.local (esxi)", "DB-Tier": "DB-Tier (respool)",
                      "DR": "DR (cluster)", "SIM - vmware": "SIM - vmware (vcenter)",
                      # the resource pool's cluster is on the pool's branch, never read as the VM's own cluster
                      "Production": "DB-Tier (respool)", "vmfs-prod-01": "esxi-06.dr.lab.local (esxi)"}
    assert answer.summary["branches"] == 4
    assert "architecture/relations/vc-1" not in estate.paths("GET")  # nothing is above a root

    # shown as one table of every level with its branch, never a block per step
    ref = answer.refs_out.result_ref
    message = _message(ctx, store, fake_ng, clock, {"kind": "count", "result_refs": [ref]}, fresh={ref})
    [block] = message["blocks"]
    assert block["type"] == "table" and block["config"]["total_rows"] == 6
    labels = [column["label"] for column in block["config"]["columns"]]
    assert "Branch" in labels
    at = labels.index("Branch")
    names = [row[labels.index("Name")] for row in block["config"]["rows_inline"]]
    production = block["config"]["rows_inline"][names.index({"text": "Production", "item_id": "cl-prod"})]
    assert production[at]["text"] == "DB-Tier" and production[at]["items"] == [{"text": "DB-Tier", "item_id": "rp-db",
                                                                                 "link_only": True}]
    assert {column["key"]: column["kind"] for column in block["config"]["columns"]}["branch"] == "names"


def test_a_branch_ng_does_not_answer_for_is_said_not_guessed(run, estate):
    vm = estate.hold("vm-6", "lnx-app-006", "vmware", "vm")
    _ancestry(estate, "vm-6", VM_ANCESTRY)
    _ancestry(estate, "esx-6", [_row("ds-1", "vmfs-prod-01", "datastore", 1)], depth=5)
    estate.ng.add("GET", "architecture/relations/rp-db", params={"direction": "ancestry", "depth": 5},
                  error={"status": 403, "body": "not visible"})
    _ancestry(estate, "cl-dr", [], depth=5)
    answer = run("relations", {"object_ref": vm.ref, "direction": "ancestry"}).answer
    branch = {row["name"]: row.get("branch") for row in answer.rows}
    assert "branch" not in next(row for row in answer.rows if row["name"] == "Production")
    assert branch["vmfs-prod-01"] == "esxi-06.dr.lab.local (esxi)"
    assert any("What is above DB-Tier was not read" in note for note in answer.notes)


def test_counterpart_one_parent_is_one_branch_and_nothing_more_is_read(run, estate):
    vm = estate.hold("vm-7", "lnx-app-007", "vmware", "vm")
    _ancestry(estate, "vm-7", [_row("esx-7", "esxi-07", "esxi", 1), _row("cl-dr", "DR", "cluster", 2)])
    answer = run("relations", {"object_ref": vm.ref, "direction": "ancestry"}).answer
    assert {row["branch"] for row in answer.rows} == {"esxi-07 (esxi)"}
    # nothing more of the relations is read; beside them only NG's list of classes, for the labels of the rows
    assert estate.paths("GET") == ["architecture/classes", "architecture/relations/vm-7"]


def test_counterpart_a_kind_asked_or_the_nearest_level_alone_names_no_branch(run, estate, store, ctx):
    vm = estate.architecture().hold("vm-6", "lnx-app-006", "vmware", "vm")
    estate.relations("vm-6", {"direction": "ancestry", "kind": "cluster"},
                     [_row("cl-dr", "DR", "cluster", 1), _row("cl-prod", "Production", "cluster", 2)])
    answer = run("relations", {"object_ref": vm.ref, "direction": "ancestry", "kind": "cluster"}).answer
    assert all("branch" not in row for row in answer.rows)
    result = store.get_result(ctx, answer.refs_out.result_ref)
    assert "branch" not in [column.key for column in result.columns]

    estate.relations("vm-6", {"direction": "parents"}, [_row("esx-6", "esxi-06", "esxi", 1),
                                                        _row("rp-db", "DB-Tier", "respool", 1)])
    parents = run("relations", {"object_ref": vm.ref, "direction": "parents"}).answer
    assert all("branch" not in row for row in parents.rows)
    assert not [path for path in estate.paths("GET") if path.endswith(("esx-6", "rp-db"))]


def test_every_parent_on_a_branch_is_named_with_its_id_and_the_link_to_its_page(run, estate, store, ctx):
    estate.architecture()
    vm = estate.hold("vm-8", "lnx-app-008", "vmware", "vm")
    # the pages NG's relations give each parent
    host_page = "/virtualization/vmware/esxi-cpu?item_id=esx-8"
    cluster_page = "/virtualization/vmware/cluster-totals?item_id=cl-a"
    _ancestry(estate, "vm-8", [_row("esx-8", "esxi-08", "esxi", 1, page=host_page),
                               _row("cl-a", "DR", "cluster", 1, page=cluster_page),
                               _row("ds-8", "vmfs-08", "datastore", 2)], depth=2)
    _ancestry(estate, "esx-8", [_row("ds-8", "vmfs-08", "datastore", 1)], depth=1)
    _ancestry(estate, "cl-a", [_row("ds-8", "vmfs-08", "datastore", 1)], depth=1)
    answer = run("relations", {"object_ref": vm.ref, "direction": "ancestry", "depth": 2}).answer
    rows = {row["name"]: row for row in store.read_result_data(ctx, answer.refs_out.result_ref)}
    # a level above both parents lies on both branches, each parent linked on its own
    assert rows["vmfs-08"]["branch_cell"] == [
        {"text": "esxi-08", "item_id": "esx-8", "link": host_page, "link_only": True},
        {"text": "DR", "item_id": "cl-a", "link": cluster_page, "link_only": True}]
    assert rows["esxi-08"]["branch_cell"] == [{"text": "esxi-08", "item_id": "esx-8", "link": host_page,
                                               "link_only": True}]
    # the row keeps the branch in words beside it, for the model and for sentences
    assert rows["vmfs-08"]["branch"] == "esxi-08 (esxi), DR (cluster)"
    result = store.get_result(ctx, answer.refs_out.result_ref)
    assert {one.key: one.kind for one in result.columns}["branch"] == "names"
    assert {row["depth"] for row in rows.values()} == {1, 2}
    # the model reads the branches in words, as before
    assert {row["name"]: row["branch"] for row in answer.rows}["vmfs-08"] == "esxi-08 (esxi), DR (cluster)"


def test_counterpart_an_ancestry_of_direct_parents_alone_has_no_branch_and_no_depth(run, estate, store, ctx):
    estate.architecture()
    host = estate.hold("esx-4", "esxi-04", "vmware", "esxi")
    _ancestry(estate, "esx-4", [_row("cl-dr", "DR", "cluster", 1), _row("ds-1", "vmfs-01", "datastore", 1),
                                _row("ds-2", "vmfs-02", "datastore", 1)], depth=1)
    answer = run("relations", {"object_ref": host.ref, "direction": "ancestry", "depth": 1}).answer
    result = store.get_result(ctx, answer.refs_out.result_ref)
    keys = [one.key for one in result.columns]
    assert "branch" not in keys and "depth" not in keys
    assert "branches" not in answer.summary
    assert not [row for row in store.read_result_data(ctx, answer.refs_out.result_ref)
                if row.get("branch") or row.get("branch_cell")]
    # nothing above the parents was read
    assert [path for path in estate.paths("GET") if path.startswith("architecture/relations/")] == [
        "architecture/relations/esx-4"]
