"""A platform is offered by the busiest of its kinds whose label can be put in a sentence."""

from __future__ import annotations

from .conftest import LAN_CISCO, THREEPAR, Platform

# NG labels the busiest kind with quotes, which no example question can carry
QUOTED = Platform("gwq", "Gateway Q", "lan", [("port", 'Port "A"'), ("device", "Device")], {"port": 9, "device": 7})
QUOTED_NAME = Platform("gwq", 'Gateway "Q"', "lan", [("device", "Device")], {"device": 9})
BROCADE = Platform("sanbrcd", "SAN Brocade", "san", [("device", "Device")], {"device": 4})
BROCADE_REST = Platform("sanbrcdrestapi", "SAN Brocade REST API", "san", [("device", "Device")], {"device": 4})


def test_a_platform_whose_busiest_kind_cannot_be_said_is_offered_by_its_next_kind(estate):
    estate.record(QUOTED, THREEPAR, LAN_CISCO, collecting=set())
    assert estate.starters()[0] == ("list", "list all Gateway Q Devices")
    assert estate.about_examples()["list"] == "list all Gateway Q Devices"


def test_counterexample_a_platform_that_cannot_be_said_leaves_the_others_offered(estate):
    estate.record(QUOTED_NAME, BROCADE, BROCADE_REST, collecting=set())
    offered = estate.starters()
    assert {key for key, _label in offered} >= {"list", "count"}
    assert not [label for _key, label in offered if "Gateway" in label], offered
