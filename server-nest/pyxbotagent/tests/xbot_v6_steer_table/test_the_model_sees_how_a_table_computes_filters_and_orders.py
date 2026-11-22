"""The model sees the fields and values of read_table's computed columns, filter and order, and the measuring tools
send a share, a ratio, a difference or a sort by a property to one table; saying so stays small."""

from __future__ import annotations

import json

import pytest

from pyxbotagent.agent import prompt
from pyxbotagent.agent.runner import default_registry
from pyxbotagent.core.tokens import estimate_tokens

SENT_TO_A_TABLE = ("A share, percent, ratio or difference of two quantities, or a sort by a property, is one "
                   "read_table over the selection.")


def _table(profile: str) -> dict:
    [table] = prompt.tool_schemas(default_registry(), ["read_table"], profile=profile)
    return table


@pytest.mark.parametrize("profile", ["full", "compact-v1"])
def test_each_option_shows_its_fields_and_the_values_they_take(profile):
    table = _table(profile)
    options = table["parameters"]["properties"]
    derived, order, kept = (options["derived"]["items"]["properties"], options["order_by"],
                            options["filter"]["items"]["properties"])
    assert derived["op"]["enum"] == ["ratio", "difference", "percent_of", "sum"] and {"a", "b"} <= set(derived)
    assert order["properties"]["direction"]["enum"] == ["asc", "desc"]
    assert order["required"] == ["column", "direction", "limit"]
    assert {"gt", "ge", "lt", "le", "eq", "ne"} <= set(kept["op"]["enum"]) and {"column", "value"} <= set(kept)
    # the purpose names the keys in both profiles; the compact one drops the schema's descriptions
    assert "filter and order_by name column_N or derived_N" in table["description"]
    assert estimate_tokens(json.dumps({key: options[key] for key in ("derived", "order_by", "filter")})) <= 330


def test_the_full_profile_says_how_a_column_is_named():
    options = _table("full")["parameters"]["properties"]
    assert options["order_by"]["properties"]["column"]["description"] == "column_N or derived_N"
    said = options["derived"]["description"]
    assert "derived_N" in said and "column_N" in said and "a number" in said


@pytest.mark.parametrize("name", ["read_metrics", "read_properties"])
def test_the_measuring_tools_send_two_quantities_set_against_each_other_or_a_sort_by_a_property_to_a_table(name):
    assert SENT_TO_A_TABLE in prompt.tool_description(name)
