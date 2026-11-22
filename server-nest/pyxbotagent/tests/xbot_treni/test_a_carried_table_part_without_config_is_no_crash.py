"""A count table part carried from an earlier answer without its drawn config is judged, never a crash (4 Oct:
"left early (AttributeError)" in the answer check of storage-file-object-2013, twice)."""

from __future__ import annotations

from types import SimpleNamespace

from pyxbotagent.compose.asked import _table_quantity


def test_a_table_part_without_config_gives_no_columns():
    part = SimpleNamespace(claim={"kind": "count", "source": {"result_refs": []}}, block="table", config=None)
    assert _table_quantity(SimpleNamespace(), part, ["used"]) is False
