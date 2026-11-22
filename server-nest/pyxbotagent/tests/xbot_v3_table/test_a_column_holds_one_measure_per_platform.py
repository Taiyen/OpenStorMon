"""A read_table column holds the measure of every platform of a kind: storage pools alone span 22 platforms on .40."""

from __future__ import annotations

from pyxbotagent.core import schemas


def _call(per_column: int) -> dict:
    return {"selection_ref": "s_1", "period": {"kind": "latest"}, "values": "last",
            "columns": [[f"m_{one}" for one in range(1, per_column + 1)],
                        [f"m_{one}" for one in range(101, 101 + per_column)]]}


def test_a_column_of_22_platforms_is_a_valid_call():
    assert schemas.is_valid(_call(22), schemas.tool_input_ref("read_table"))


def test_the_column_limit_still_stands():
    assert not schemas.is_valid(_call(65), schemas.tool_input_ref("read_table"))
