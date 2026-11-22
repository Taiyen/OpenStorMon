"""A ranking or a spread is offered only over a kind with several objects seen."""

from __future__ import annotations

from .conftest import LAN_CISCO, THREEPAR, Platform

LONE = Platform("unity", "EMC Unity", "storage", [("device", "Device")], {"device": 1}, {"device": "Used Share"})
PAIR = Platform("unity", "EMC Unity", "storage", [("device", "Device")], {"device": 2}, {"device": "Used Share"})


def test_one_object_is_offered_no_ranking_or_spread(estate):
    estate.record(LONE, THREEPAR, LAN_CISCO, collecting={"unity"})
    assert "rank" not in {key for key, _label in estate.starters()}
    assert not {"rank", "spread"} & set(estate.about_examples())


def test_counterexample_two_objects_are_ranked(estate):
    estate.record(PAIR, THREEPAR, LAN_CISCO, collecting={"unity"})
    assert ("rank", "top 5 EMC Unity Devices by Used Share this week") in estate.starters()
    assert estate.about_examples()["spread"] == "how is Used Share spread across EMC Unity Devices?"
