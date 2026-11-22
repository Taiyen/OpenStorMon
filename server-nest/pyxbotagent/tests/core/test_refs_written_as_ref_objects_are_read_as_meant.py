"""Refs the model writes as {"ref": ...} objects in a list are read as the refs they hold, when that alone makes the
call valid.

Live, 4 Oct 2026 (Haiku, smoke sql-share): read_table was sent columns [[{"ref": "m_4"}, {"ref": "m_5"}]] and refused
("columns/0/1: {'ref': 'm_5'} is not of type 'string'"), which cost a round before the same call with plain refs."""

from __future__ import annotations

from pyxbotagent.core import schemas
from pyxbotagent.tools.registry import _as_meant

READ_TABLE = schemas.tool_input_ref("read_table")
BASE = {"selection_ref": "s_1", "period": {"kind": "latest"}, "values": "last"}


def test_ref_objects_are_the_refs_they_hold():
    sent = {**BASE, "columns": [[{"ref": "m_4"}, {"ref": "m_5"}]]}
    assert not schemas.is_valid(sent, READ_TABLE)
    assert _as_meant(sent, READ_TABLE) == {**BASE, "columns": [["m_4", "m_5"]]}


def test_ref_objects_one_level_too_deep_are_read_as_meant_too():
    sent = {**BASE, "columns": [[[{"ref": "m_4"}], [{"ref": "m_5"}]]]}
    assert _as_meant(sent, READ_TABLE) == {**BASE, "columns": [["m_4"], ["m_5"]]}


def test_an_object_with_more_than_the_ref_is_left_to_its_refusal():
    sent = {**BASE, "columns": [[{"ref": "m_4", "label": "Used"}]]}
    assert _as_meant(sent, READ_TABLE) is None


def test_a_valid_call_is_never_changed():
    sent = {**BASE, "columns": [["m_4"], ["m_5"]]}
    assert schemas.is_valid(sent, READ_TABLE) and _as_meant(sent, READ_TABLE) is None


CAPACITY = schemas.tool_input_ref("read_capacity_table")
CAPACITY_BASE = {"selection_ref": "s_1", "period": {"kind": "latest"}, "columns": ["total", "used", "free"]}


def test_one_word_sent_as_an_object_or_in_braces_is_the_word():
    # live, 4 Oct 2026 (Haiku): read_capacity_table refused for values {"last": true} and '{"last"}'
    for sent in ({"last": True}, '{"last"}', '"last"'):
        call = {**CAPACITY_BASE, "values": sent}
        assert not schemas.is_valid(call, CAPACITY)
        assert _as_meant(call, CAPACITY) == {**CAPACITY_BASE, "values": "last"}, sent


def test_a_word_that_is_not_one_the_argument_takes_is_left_to_its_refusal():
    call = {**CAPACITY_BASE, "values": {"latest": True}}
    assert _as_meant(call, CAPACITY) is None


def test_a_valid_object_argument_is_never_turned_into_a_word():
    # period is an object the schema takes; only the failing values is read as meant
    call = {**CAPACITY_BASE, "values": {"avg": True}}
    assert _as_meant(call, CAPACITY) == {**CAPACITY_BASE, "values": "avg"}


def test_a_subject_written_as_parameter_markup_is_read_as_the_object_it_spells():
    # 4 Oct (backup-tape-hw-0021): capacity_forecast's subject sent five times as this string
    from pyxbotagent.tools.registry import _markup_value

    assert _markup_value('\n<parameter name="scope">\n<parameter name="kind">pool') == {"scope": {"kind": "pool"}}
    assert _markup_value('<parameter name="kind">pool</parameter><parameter name="platform">3par</parameter>') == {
        "kind": "pool", "platform": "3par"}
    assert _markup_value("the pools of 3par") is None
