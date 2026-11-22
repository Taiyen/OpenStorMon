"""A word NG stores for programs (not_available, DEVICE, allow) is said as a word; a value of record is said as
stored; an empty configuration value is said as 'not set'."""

from __future__ import annotations

import pytest

from pyxbotagent.compose.sentences import NOT_SET, value_words
from pyxbotagent.compose.tables import typed_text


@pytest.mark.parametrize(("stored", "said"), [
    ("not_available", "Not available"), ("NOT_CONFIGURED", "Not configured"), ("DEVICE", "Device"),
    ("allow", "Allow"), ("link_down_detect", "Link down detect"), ("DISABLED", "Disabled"),
])
def test_a_word_stored_for_programs_is_said_as_a_word(stored, said):
    assert value_words(stored) == said


@pytest.mark.parametrize("stored", ["F2K60F", "HA-TEST", "v6.2.4", "192.168.1.1", "HA", "NTP", "SNMP", "FortiGate",
                                    "port 1", "10:00", ""])
def test_a_value_of_record_or_an_acronym_is_said_as_stored(stored):
    assert value_words(stored) == stored


def test_a_typed_configuration_cell_says_its_word_and_an_empty_one_says_not_set():
    assert typed_text({"raw": "not_available", "value": "not_available", "type": "string"}) == "Not available"
    assert typed_text({"value": "DEVICE", "type": "string"}) == "Device"
    assert typed_text({"raw": "F2K60F", "type": "string"}) == "F2K60F"
    assert typed_text({"raw": None, "value": None, "type": "string"}) == NOT_SET == "not set"
    assert typed_text({"raw": "", "value": "", "type": "string"}) == "not set"
    # a table cell stays empty for nothing, so the column can say what empty means for it
    assert typed_text({"raw": None, "value": None}, empty="") == ""


@pytest.mark.parametrize(("cell", "said"), [
    ({"value": 1, "raw": "1", "type": "number", "unit": None}, "1"),
    ({"value": 0, "raw": "0", "type": "number", "unit": None}, "0"),
    ({"value": 1, "raw": "1", "type": "boolean", "unit": None}, "yes"),
])
def test_a_zero_or_one_flag_is_left_as_it_is(cell, said):
    assert typed_text(cell) == said
