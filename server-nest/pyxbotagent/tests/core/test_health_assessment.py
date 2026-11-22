"""The shared outcome is about the requested condition, with coverage separate from positive evidence."""

import pytest

from pyxbotagent.core.health import assess_health


@pytest.mark.parametrize("changes,read_complete,outcome,complete", [
    ({}, True, "not_matched", True),
    ({"hit_count": 1}, True, "matched", True),
    ({"collection_problem_count": 1}, True, "collection_problem", False),
    ({"collection_unread": True}, True, "undetermined", False),
    ({"unknown_count": 1}, True, "undetermined", False),
    ({"unread": 1}, True, "undetermined", False),
    ({"no_state": {"count": 1}}, True, "undetermined", False),
    ({"watched": 0}, True, "undetermined", False),
    ({}, False, "undetermined", False),
    ({"hit_count": 1}, False, "matched", False),
    ({"hit_count": 1, "collection_unread": True}, True, "matched", False),
    ({"condition": "warning", "collection_problem_count": 1}, True, "not_matched", True),
    ({"condition": "ok", "hit_count": 1}, True, "matched", True),
    ({"condition": "down", "collection_problem_count": 1}, True, "collection_problem", False),
])
def test_assessment(changes, read_complete, outcome, complete):
    verdict = {"condition": "trouble", "hit_count": 0, "watched": 1, **changes}
    assessed = assess_health(verdict, complete=read_complete)
    assert assessed.outcome == outcome
    assert assessed.complete is complete
