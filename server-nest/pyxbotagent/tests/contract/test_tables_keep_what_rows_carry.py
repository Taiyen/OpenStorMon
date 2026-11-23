"""A table shows exactly what its stored rows carry, on every page, with no re-lookup and no NG id column."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose import page_of
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import Column, Result, Subject

COLUMNS = [Column(key="ref", label="Ref", kind="id"), Column(key="item_id", label="Item id", kind="id"),
           Column(key="name", label="Name", kind="text"), Column(key="platform", label="Platform", kind="text"),
           Column(key="kind", label="Kind", kind="text"),
           Column(key="free", label="Free", unit="percent", kind="number")]


def labelled_row(number: int) -> dict[str, Any]:
    item_id = f"vmware_dc-1_ds_{number}"
    return {"ref": None, "item_id": item_id, "name": f"ds-{number:02d}", "class": "virtualization",
            "class_label": "Server", "platform": "vmware", "platform_label": "VMware", "kind": "datastore",
            "kind_label": "Datastore", "ui_path": f"/virtualization/vmware/datastore?item_id={item_id}",
            "free": 10.0 + number}


def listing(world, rows: list[dict[str, Any]]) -> Result:
    return world.result("list_objects", rows, args={"scope": {"platform": "vmware", "kind": "datastore"}},
                        columns=COLUMNS, subject=Subject(scope={"platform": "vmware", "kind": "datastore"}),
                        summary={"count": len(rows)}, rows=len(rows))


def test_a_table_shows_labels_with_keys_links_and_no_id_column(world):
    result = listing(world, [labelled_row(number) for number in range(25)])
    message = world.compose({"kind": "count", "subject": {"object_refs": [], "selection_ref": None},
                             "result_refs": [result.ref]})
    table = message["blocks"][0]["config"]
    assert [one["key"] for one in table["columns"]] == ["name", "platform", "kind", "free"]
    assert all(one["kind"] != "id" for one in table["columns"])
    free = table["columns"][-1]
    assert (free["unit"], free["unit_key"]) == ("%", "percent")
    first = table["rows_inline"][0]
    assert first[0] == {"text": "ds-00", "item_id": "vmware_dc-1_ds_0",
                        "link": "/virtualization/vmware/datastore?item_id=vmware_dc-1_ds_0"}
    assert first[1] == {"text": "VMware", "key": "vmware"} and first[2] == {"text": "Datastore", "key": "datastore"}
    page = page_of(world.store.get_result(world.ctx, result.ref), world.store.read_result_data(world.ctx, result.ref),
                   offset=0, limit=20, access_checked_at=world.clock())
    assert page["rows"] == table["rows_inline"] and page["columns"] == table["columns"]
    assert not schemas.errors(page, "data-ref#/$defs/DataPage")
    later = page_of(world.store.get_result(world.ctx, result.ref), world.store.read_result_data(world.ctx, result.ref),
                    offset=20, limit=20, access_checked_at=world.clock())
    assert later["rows"][0][1] == {"text": "VMware", "key": "vmware"} and later["rows"][0][0]["link"].startswith("/")


def test_rows_stored_without_labels_or_paths_show_the_keys_and_no_link(world):
    # old rows predate labels/paths: nothing is looked up, key and plain name are shown as-is
    rows = [{key: value for key, value in labelled_row(number).items()
             if not key.endswith("_label") and key != "ui_path"} for number in range(3)]
    result = listing(world, rows)
    page = page_of(result, world.store.read_result_data(world.ctx, result.ref), offset=0, limit=10,
                   access_checked_at=world.clock())
    assert page["rows"][0][:3] == [{"text": "ds-00", "item_id": "vmware_dc-1_ds_0"}, "vmware", "datastore"]
    assert not schemas.errors(page, "data-ref#/$defs/DataPage")


def test_a_result_stored_before_the_unit_key_loads_and_pages(world):
    fresh = listing(world, [labelled_row(0)])
    stored = fresh.to_json()
    for column in stored["columns"]:
        column.pop("unit_key")
    old = Result.model_validate(stored)
    assert [one.unit_key for one in old.columns] == [None] * len(COLUMNS)
    page = page_of(old, [dict(labelled_row(0), platform_label=None)], offset=0, limit=5,
                   access_checked_at=world.clock())
    assert not schemas.errors(page, "data-ref#/$defs/DataPage")
    assert page["rows"][0][1] == "vmware" and page["columns"][-1]["unit_key"] == "percent"


def test_labels_and_paths_of_a_row_are_never_columns_of_their_own(world):
    # undeclared columns come one per plain field; label/path ride in their key's own cell
    result = world.result("tags", {"rows": [labelled_row(1)]}, rows=1)
    page = page_of(result, world.store.read_result_data(world.ctx, result.ref), offset=0, limit=5,
                   access_checked_at=world.clock())
    keys = [one["key"] for one in page["columns"]]
    assert "platform" in keys and "platform_label" not in keys and "ui_path" not in keys
    assert "kind_label" not in keys and "class_label" not in keys
    # a field that only looks like a label, with no key of its own, stays a column
    lone = world.result("tags", {"rows": [{"name": "x", "short_label": "X"}]}, rows=1)
    lone_page = page_of(lone, world.store.read_result_data(world.ctx, lone.ref), offset=0, limit=5,
                        access_checked_at=world.clock())
    assert "short_label" in [one["key"] for one in lone_page["columns"]]


from pyxbotagent.compose.tables import declared_columns  # noqa: E402

DECLARED = [Column(key="report_id", label="Id", kind="id"), Column(key="name", label="Report", kind="text"),
            Column(key="depth", label="Depth", kind="number"), Column(key="class", label="Class", kind="text"),
            Column(key="last_run_at", label="Last run", kind="time", empty_text="No record"),
            Column(key="parent", label="Parent", kind="link")]


def test_a_table_declares_only_the_columns_its_rows_fill():
    rows = [{"report_id": 1, "name": "Weekly", "depth": None, "class": "", "last_run_at": None, "parent": None},
            {"report_id": 2, "name": "Daily", "last_run_at": None}]
    kept = [one.key for one in declared_columns(DECLARED, rows)]
    assert kept == ["report_id", "name", "last_run_at"]


def test_counterexample_a_column_one_row_fills_is_kept():
    rows = [{"report_id": 1, "name": "Weekly", "depth": 0, "class": None, "parent": None},
            {"report_id": 2, "name": "Daily", "depth": None, "class": "virtualization",
             "parent": {"text": "DR", "item_id": "cl-1"}}]
    kept = [one.key for one in declared_columns(DECLARED, rows)]
    assert kept == ["report_id", "name", "depth", "class", "last_run_at", "parent"]
    # no rows to judge by: a table with no rows keeps every declared column
    assert declared_columns(DECLARED, []) == DECLARED
