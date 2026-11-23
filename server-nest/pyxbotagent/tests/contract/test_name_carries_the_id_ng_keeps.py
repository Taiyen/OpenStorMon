from __future__ import annotations

import json

from pyxbotagent.compose import page_of
from pyxbotagent.core.refs import Column

REPORT_ID = "0f3c2a10-5b1e-4c9a-9d2e-1a2b3c4d5e6f"
COLUMNS = [Column(key="report_id", label="Id", kind="id"), Column(key="name", label="Report", kind="text"),
           Column(key="owner", label="Owner", kind="text")]


def _table(message):
    [block] = [one for one in message["blocks"] if one["type"] == "table"]
    return block["config"]


def test_a_row_without_an_item_id_names_its_item_by_the_id_column(world):
    rows = [{"report_id": REPORT_ID, "name": "Repo_01", "owner": "lukas"},
            {"report_id": "mg-2", "name": "Test_mail", "owner": "ops", "ui_path": "/reports/mail-groups"}]
    result = world.result("reports", {"rows": rows}, args={"op": "list"}, columns=COLUMNS, summary={"count": 2},
                          rows=2)
    message = world.compose({"kind": "count", "result_refs": [result.ref]})
    table = _table(message)
    assert [one["key"] for one in table["columns"]] == ["name", "owner"]
    first, second = table["rows_inline"]
    assert first[0] == {"text": "Repo_01", "key": REPORT_ID}
    assert second[0] == {"text": "Test_mail", "link": "/reports/mail-groups", "key": "mg-2"}
    words = json.dumps([claim["text"] for claim in message["claims"]]) + json.dumps(
        [[cell.get("text") if isinstance(cell, dict) else cell for cell in row] for row in table["rows_inline"]])
    assert REPORT_ID not in words
    page = page_of(world.store.get_result(world.ctx, result.ref), world.store.read_result_data(world.ctx, result.ref),
                   access_checked_at=world.clock())
    assert page["rows"] == table["rows_inline"]


def test_counterexample_a_row_with_an_item_id_carries_the_item_id_not_the_key(world):
    columns = [Column(key="object_id", label="Id", kind="id"), Column(key="name", label="VM", kind="text")]
    rows = [{"object_id": "vm-9", "item_id": "item-9", "name": "app01"}]
    result = world.result("reports", {"rows": rows}, args={"op": "list"}, columns=columns, summary={"count": 1},
                          rows=1)
    [[name]] = _table(world.compose({"kind": "count", "result_refs": [result.ref]}))["rows_inline"]
    assert name["item_id"] == "item-9" and "key" not in name


def test_counterexample_a_result_without_an_id_column_leaves_a_plain_name_plain(world):
    rows = [{"name": "Repo_01", "owner": "lukas"}]
    result = world.result("reports", {"rows": rows}, args={"op": "list"},
                          columns=[Column(key="name", label="Report", kind="text"),
                                   Column(key="owner", label="Owner", kind="text")], summary={"count": 1}, rows=1)
    [[name, _owner]] = _table(world.compose({"kind": "count", "result_refs": [result.ref]}))["rows_inline"]
    assert name == "Repo_01"
