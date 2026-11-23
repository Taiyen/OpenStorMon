"""The measuring tools name the read a person's word asks for: 'peak' is values max even in a ranking or over a
measure labelled Peak, growth or change within a period is start_to_end ranked by change, 'which fills first' or
'full within N days' is one forecast over the whole set, a lost connection in the past is data_status op outages, and
what a measure of an object here means is read from that object, not looked up in the manual. Saying so stays small,
and what each offer said before is still said."""

from __future__ import annotations

import pytest

from pyxbotagent.agent import prompt
from pyxbotagent.agent.runner import default_registry
from pyxbotagent.core.tokens import estimate_tokens

#: What each tool's purpose says, in both profiles, beside what it said before.
SAID = {
    "read_metrics": ("(avg, max for 'peak', or last)",
                     "Growth or change within the period ('how fast', 'grew most'): start_to_end, ordering by "
                     "change_per_day or change."),
    "data_status": ("op outages: the lost connections and failed collections NG recorded, the past ('did it lose "
                    "connection', 'outages').",),
    "search_docs": ("never this installation's data: what X means on an object here ('X vs Y on <object>') is its "
                    "capabilities and values.",),
}
KEPT = {
    "read_metrics": ("{kind: previous} for the period of the same length right before",
                     "{kind: start_to_end} for its end against its start",
                     "every row then carries change and direction", "is one read_table over the selection"),
    "data_status": ("NG's connection and data state, its reason, since when and the last data",),
    "search_docs": ("Send the person's question whole, in English (query).", "summary.unknown_words"),
}
#: The most each purpose may cost now, by the estimate the context check uses (before: 203, 54, 306).
MOST_TOKENS = {"read_metrics": 252, "data_status": 74, "search_docs": 338}
#: What the full profile says beside the argument that decides the read.
BESIDE = {
    ("read_metrics", "values"): "max for peak or maximum, in a ranking too and whatever the measure's label;",
    ("capacity_forecast", "subject"): "'Which fills first', 'full within N days': the whole set (scope or held s_), "
                                      "with ordering or within_days.",
}


def _offered(profile: str) -> dict[str, dict]:
    registry = default_registry()
    return {one["name"]: one for one in prompt.tool_schemas(registry, prompt.offered_tools(registry), profile=profile)}


@pytest.mark.parametrize("profile", ["full", "compact-v1"])
@pytest.mark.parametrize("name", sorted(SAID))
def test_each_purpose_names_the_read_in_the_persons_words_and_keeps_what_it_said(profile, name):
    description = _offered(profile)[name]["description"]
    assert [one for one in SAID[name] + KEPT[name] if one not in description] == [], description
    assert estimate_tokens(prompt.TOOL_PURPOSES[name]) <= MOST_TOKENS[name]


@pytest.mark.parametrize("tool, argument", sorted(BESIDE))
def test_the_full_profile_says_it_beside_the_argument_that_decides(tool, argument):
    said = _offered("full")[tool]["parameters"]["properties"][argument]["description"]
    assert BESIDE[(tool, argument)] in said
    # the compact profile drops argument prose; the forecast's purpose itself is unchanged and as small as before
    assert "description" not in _offered("compact-v1")[tool]["parameters"]["properties"][argument]
    assert prompt.TOOL_PURPOSES["capacity_forecast"] == (
        "NG's capacity forecast, days to 90 % and 100 %: a prediction, not a measurement; rows soonest first. A whole "
        "kind is one call with subject.scope.")
    # measured 182 (166 before) and 48 (the shared one-way-to-name-the-set sentence included)
    assert estimate_tokens(said) <= {"values": 185, "subject": 50}[argument]
