"""A list argument the model wraps in one more list is read as meant when that alone makes the call valid."""

from __future__ import annotations

from pyxbotagent.core import schemas
from pyxbotagent.tools.registry import _one_level_too_deep

READ_TABLE = schemas.tool_input_ref("read_table")
BASE = {"selection_ref": "s_1", "period": {"kind": "latest"}, "values": "last"}


def test_columns_wrapped_once_more_are_the_columns_meant():
    sent = {**BASE, "columns": [[["m_10"], ["m_13"]]]}
    assert not schemas.is_valid(sent, READ_TABLE)
    assert _one_level_too_deep(sent, READ_TABLE) == {**BASE, "columns": [["m_10"], ["m_13"]]}


def test_a_call_still_invalid_without_the_extra_list_is_left_to_its_refusal():
    sent = {**BASE, "columns": [[[1], [2]]]}
    assert _one_level_too_deep(sent, READ_TABLE) is None


def test_a_list_of_several_entries_is_never_unwrapped():
    sent = {**BASE, "columns": [[["m_10"]], [["m_13"]]]}
    assert _one_level_too_deep(sent, READ_TABLE) is None
