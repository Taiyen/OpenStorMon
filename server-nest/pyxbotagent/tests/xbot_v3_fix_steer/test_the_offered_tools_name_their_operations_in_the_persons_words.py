"""Each offered tool names its operations in the words a person asks for them, at a small cost to the request."""

from __future__ import annotations

import json

import pytest

from pyxbotagent.agent import prompt
from pyxbotagent.agent.runner import default_registry
from pyxbotagent.core.tokens import estimate_tokens

#: The words each tool's offer must carry, as a person asks for what it does.
WORDS = {
    "aggregate_objects": ("group_by", "'group by X'", "'how many per X'", "{key: X}"),
    "read_table": ("percent_of", "'X as a percent of Y'", "a share", "ratio", "'lowest first'", "'top N by X'",
                   "column_N, from 1"),
    "read_series": ("detect", "'when did'", "'how many times'", "'how long above'"),
    "aggregate_related": ("count_where", "running", "powered off", "in_state",
                          "A state asked (running, powered off, down) is {key: the state property"),
    "relations": ("'datastores using storage X'", "children of that kind from X", "found by its name alone"),
}
#: The most each tool's purpose may cost, by the estimate the context check uses.
MOST_TOKENS = {"aggregate_objects": 165, "read_table": 170, "read_series": 130, "aggregate_related": 140,
               "relations": 115}


def _offered(profile: str) -> dict[str, str]:
    registry = default_registry()
    return {one["name"]: one["description"] + " " + json.dumps(one["parameters"])
            for one in prompt.tool_schemas(registry, prompt.offered_tools(registry), profile=profile)}


@pytest.mark.parametrize("profile", ["full", "compact-v1"])
@pytest.mark.parametrize("name", sorted(WORDS))
def test_each_tool_offers_its_operations_in_the_persons_words(profile, name):
    said = _offered(profile)[name]
    missing = [word for word in WORDS[name] if word not in said and not (
        profile == "compact-v1" and word.startswith("A state asked"))]
    assert missing == [], said


@pytest.mark.parametrize("name", sorted(MOST_TOKENS))
def test_each_purpose_stays_small(name):
    assert estimate_tokens(prompt.TOOL_PURPOSES[name]) <= MOST_TOKENS[name]


def test_the_rules_send_a_use_to_relations_and_a_state_to_in_state():
    text = " ".join(prompt.INSTRUCTIONS.split())
    rule12 = text[text.index("12. Maps and places"):text.index("13. ")]
    rule13 = text[text.index("13. "):text.index("14. ")]
    assert "relations children with that kind, never topology" in rule12
    assert "never a listing of every one of the kind" in rule12
    assert "a state it asks for, such as running, is its in_state" in rule13


def test_counterexample_the_groupings_shape_stays_where_it_was_and_unchanged():
    # the person's words are added to the purposes; the argument shapes the tools check are not touched
    registry = default_registry()
    [aggregate] = [one for one in prompt.tool_schemas(registry, prompt.offered_tools(registry))
                   if one["name"] == "aggregate_objects"]
    assert aggregate["parameters"]["properties"]["group_by"] == {
        "properties": {"key": {"type": "string"}, "limit": {"type": "integer"}}}
