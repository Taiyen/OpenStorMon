"""No offered question names a platform whose name holds the label of one of its own kinds, as it reads as that kind."""

from __future__ import annotations

import pytest

from .conftest import LAN_CISCO, THREEPAR, Platform

TS9 = Platform("ibmts9", "TS9 Tape Library", "tape", [("device", "Device"), ("library", "Library")], {"device": 1})
TS9_MEASURED = Platform("ibmts9", "TS9 Tape Library", "tape", [("device", "Device"), ("library", "Library")],
                        {"device": 3}, {"device": "Drive Load"})
# its name holds Library, a kind of another platform, and only a part of its own Logical Library
SCALAR = Platform("qscalar", "Quantum Scalar Tape Library", "tape",
                  [("device", "Device"), ("logicallibrary", "Logical Library")], {"device": 2})
FORTISWITCH = Platform("fortiswitch", "FortiSwitch", "lan", [("fortiswitch", "FortiSwitch"), ("physical", "Port")],
                       {"fortiswitch": 2})
FORTISWITCH_PORTS_FIRST = Platform("fortiswitch", "FortiSwitch", "lan",
                                   [("physical", "Port"), ("fortiswitch", "FortiSwitch")], {"fortiswitch": 2})


def _naming(offered: list[str], words: str) -> list[str]:
    return [one for one in offered if words in one]


@pytest.mark.parametrize("ts9, collecting", [(TS9, set()), (TS9_MEASURED, {"ibmts9"})])
def test_a_class_asks_by_its_other_platform_and_never_by_the_name_that_holds_a_kind(estate, ts9, collecting):
    estate.record(ts9, SCALAR, THREEPAR, LAN_CISCO, collecting=collecting)
    examples = estate.about_examples({"class": "tape"})
    assert examples["list"] == "list all Quantum Scalar Tape Library Devices"
    assert examples["count"] == "how many Quantum Scalar Tape Library Devices are there?"
    assert not _naming(list(examples.values()), "TS9"), examples


def test_one_platform_whose_name_holds_one_of_its_kinds_is_asked_about_by_none_of_them(estate):
    estate.record(TS9_MEASURED, SCALAR, THREEPAR, collecting={"ibmts9"})
    examples = estate.about_examples({"platform": "ibmts9"})
    assert not {"list", "count", "rank", "spread"} & set(examples), examples
    # a held device keeps its name questions, and still no question names the platform
    estate.hold("ibmts9", "device", "ts9-a")
    examples = estate.about_examples({"platform": "ibmts9"})
    assert examples["find"] == "find ts9-a"
    assert not _naming(list(examples.values()), "TS9 Tape Library"), examples


def test_after_a_listing_of_the_kind_the_name_holds_the_examples_come_from_the_rest(estate):
    estate.record(TS9, SCALAR, THREEPAR, LAN_CISCO, collecting=set())
    # the calls the model made for a question about such a platform: the class word, then the kind its name holds
    assert estate.list_objects({"platform": "ibmts9", "kind": "tape"}).refusal_code == "unknown_scope_value"
    scope, subject = {"platform": "ibmts9", "kind": "library"}, {"hw_type": "ibmts9", "subsystem": "library"}
    listed = estate.list_objects(scope, subject, estate.rows("ibmts9", "library", ["Library"]))
    assert listed.ok, listed.refusal
    for args in ({}, {"class": "tape"}):
        examples = estate.about_examples(args)
        assert examples["find"] == "find Library"
        assert {"list", "count"} <= set(examples), examples
        assert not _naming(list(examples.values()), "TS9"), examples


@pytest.mark.parametrize("ts9, collecting", [(TS9, set()), (TS9_MEASURED, {"ibmts9"})])
def test_the_window_fills_no_room_with_the_name_that_holds_a_kind(estate, ts9, collecting):
    estate.record(ts9, THREEPAR, LAN_CISCO, collecting=collecting)
    offered = estate.starters()
    assert [key for key, _label in offered] == ["list", "count"], offered
    assert not _naming([label for _key, label in offered] + list(estate.about_examples().values()), "TS9")


def test_the_name_that_holds_a_kind_is_not_asked_by_even_when_nothing_else_is_there(estate):
    estate.record(TS9, collecting=set())
    assert estate.starters() == []
    examples = estate.about_examples()
    assert not {"list", "count", "rank", "spread"} & set(examples), examples


def test_counterexample_a_kind_labelled_with_the_whole_name_leaves_the_platform_asked_about(estate):
    estate.record(FORTISWITCH, THREEPAR, collecting=set())
    assert ("count", "how many FortiSwitch FortiSwitches are there?") in estate.starters()
    for args in ({"class": "lan"}, {"platform": "fortiswitch"}):
        assert estate.about_examples(args)["list"] == "list all FortiSwitch FortiSwitches"


def test_counterexample_the_other_kinds_of_such_a_platform_are_asked_about_too(estate):
    estate.record(FORTISWITCH_PORTS_FIRST, THREEPAR, collecting=set())
    assert estate.about_examples({"platform": "fortiswitch"})["list"] == "list all FortiSwitch Ports"
