"""An offered question names no platform or kind whose name NG also gives, whole or in part, to something else."""

from __future__ import annotations

import pytest

from .conftest import IBM_I, IBM_I_ASP, LAB, LAN_CISCO, OS_AGENT, POWER, SOLARIS, THREEPAR, Platform

GATEWAY = Platform("gwx", "Gateway X", "lan", [("device", "Device"), ("switch", "Switch Y")],
                   {"switch": 9, "device": 2})
SWITCH_Y = Platform("swy", "Switch Y", "lan", [("device", "Device")], {"device": 4})
BROCADE = Platform("sanbrcd", "SAN Brocade", "san", [("device", "Device")], {"device": 4})
BROCADE_REST = Platform("sanbrcdrestapi", "SAN Brocade REST API", "san", [("device", "Device")], {"device": 4})
# the same SAN platform with a measure it collects, so a ranking over it could be asked
MEASURED_BROCADE = Platform("sanbrcd", "SAN Brocade", "san", [("device", "Device")], {"device": 4},
                            {"device": "Port Load"})
ACME = Platform("acme", "Acme", "storage", [("device", "Device")], {"device": 9})
ACME_BACKUP = Platform("acmebk", "Acme (Vendor) Backup", "backup", [("device", "Device")], {"device": 7})
ZETA = Platform("zeta", "Zeta Protect", "backup", [("device", "Device")], {"device": 3})
ACME_PRO = Platform("acmepro", "Acme Pro", "storage", [("device", "Device")], {})
# Solaris records the kind NG labels "OS Agent" but has no device here
SOLARIS_NO_DEVICES = Platform("solaris", "Solaris", "virtualization", [("cdom", "CDOM"), ("osagent", "OS Agent")], {})
SOLARIS_UNIX = Platform("solaris", "Solaris", "unix", [("cdom", "CDOM"), ("osagent", "OS Agent")], {"cdom": 2})


def test_the_lab_window_offers_no_question_about_a_platform_ng_also_names_a_kind_of_another(estate):
    estate.record(*LAB, collecting={"power"})
    offered = estate.starters()
    assert offered, offered
    said = [estate.platform_of(label) for _key, label in offered]
    assert "linux" not in said, offered
    # the list and the count still come first, each of another platform, and the metric one where data is collected
    assert [key for key, _label in offered][:3] == ["list", "count", "rank"]
    assert said[0] != said[1] and said[2] == "power"


def test_the_about_answer_names_no_platform_ng_also_names_a_kind_of_another(estate):
    estate.record(*LAB, collecting={"power"})
    examples = estate.about_examples()
    assert {"list", "count"} <= set(examples), examples
    assert not [one for one in examples.values() if estate.platform_of(one) == "linux"], examples


def test_a_platform_named_like_a_kind_of_a_platform_with_no_devices_here_is_not_offered(estate):
    estate.record(OS_AGENT, SOLARIS_NO_DEVICES, THREEPAR, LAN_CISCO, collecting=set())
    offered = estate.starters() + list(estate.about_examples().items())
    assert {key for key, _label in offered} >= {"list", "count"}
    assert "linux" not in {estate.platform_of(label) for _key, label in offered}, offered


def test_a_class_offers_no_platform_named_like_a_kind_of_a_platform_of_another_class(estate):
    estate.record(OS_AGENT, SOLARIS_UNIX, POWER, THREEPAR, collecting=set())
    examples = estate.about_examples({"class": "virtualization"})
    assert {"list", "count"} <= set(examples)
    assert {estate.platform_of(one) for one in examples.values()} == {"power"}, examples


def test_counterexample_kinds_ng_does_not_give_leave_the_questions_offered(estate):
    estate.record(OS_AGENT, SOLARIS_NO_DEVICES, THREEPAR, collecting=set(), unreadable=frozenset({"solaris"}))
    assert {key for key, _label in estate.starters()} >= {"list", "count"}
    assert {"list", "count"} <= set(estate.about_examples())


def test_a_kind_ng_labels_as_another_platform_is_not_offered_and_neither_is_that_platform(estate):
    # the gateway's busiest kind reads as the platform Switch Y, and Switch Y's name as that kind
    estate.record(GATEWAY, SWITCH_Y, THREEPAR, LAN_CISCO, collecting=set())
    offered = estate.starters() + list(estate.about_examples().items())
    assert not [label for _key, label in offered if "Switch Y" in label], offered
    # the gateway is still asked about, by its kind that reads one way
    assert ("list", "list all Gateway X Devices") in offered


def test_a_platform_whose_name_holds_another_platforms_name_is_not_offered_while_others_are(estate):
    estate.record(OS_AGENT, SOLARIS, IBM_I, BROCADE, BROCADE_REST, THREEPAR, LAN_CISCO, POWER, collecting=set())
    offered = estate.starters()
    said = [estate.platform_of(label) for _key, label in offered]
    assert not {"as400", "sanbrcd", "sanbrcdrestapi", "linux"} & set(said), offered
    assert len(offered) == 4 and len(set(said)) == 4


@pytest.mark.parametrize("brocade, collecting", [(BROCADE, set()), (MEASURED_BROCADE, {"sanbrcd"})])
def test_names_that_hold_one_another_are_not_offered_while_a_platform_reads_one_way(estate, brocade, collecting):
    estate.record(LAN_CISCO, brocade, BROCADE_REST, collecting=collecting)
    offered = estate.starters() + list(estate.about_examples().items())
    assert {key for key, _label in offered} >= {"list", "count"}
    assert {estate.platform_of(label) for _key, label in offered} == {"lancisco"}, offered


def test_a_class_offers_no_platform_whose_name_holds_the_name_of_a_platform_of_another_class(estate):
    estate.record(ACME, ACME_BACKUP, ZETA, THREEPAR, collecting=set())
    examples = estate.about_examples({"class": "backup"})
    assert {"list", "count"} <= set(examples)
    assert {estate.platform_of(one) for one in examples.values()} == {"zeta"}, examples


def test_a_name_within_a_platform_ng_lists_but_nothing_here_monitors_is_not_offered(estate):
    estate.record(ACME, ACME_PRO, THREEPAR, LAN_CISCO, collecting=set())
    offered = estate.starters() + list(estate.about_examples().items())
    assert offered and "acme" not in {estate.platform_of(label) for _key, label in offered}, offered


def test_a_class_with_only_a_name_that_holds_another_offers_no_question_by_it(estate):
    estate.record(ACME, ACME_BACKUP, THREEPAR, collecting=set())
    examples = estate.about_examples({"class": "backup"})
    assert not {"list", "count"} & set(examples), examples
    assert not [one for one in examples.values() if "Acme" in one], examples


def test_counterexample_a_name_within_another_is_still_offered_when_nothing_else_is_there(estate):
    estate.record(BROCADE, BROCADE_REST, collecting=set())
    offered = estate.starters() + list(estate.about_examples().items())
    assert {key for key, _label in offered} >= {"list", "count"}
    assert {estate.platform_of(label) for _key, label in offered} == {"sanbrcd"}, offered


def test_a_class_asks_by_the_name_within_another_and_never_by_the_name_around_it(estate):
    estate.record(BROCADE, BROCADE_REST, THREEPAR, LAN_CISCO, collecting=set())
    examples = estate.about_examples({"class": "san"})
    assert examples["list"] == "list all SAN Brocade Devices"
    assert examples["count"] == "how many SAN Brocade Devices are there?"
    assert {estate.platform_of(one) for one in examples.values()} == {"sanbrcd"}, examples


def test_the_window_offers_no_kind_of_a_platform_whose_name_holds_another_not_even_one_only_it_records(estate):
    estate.record(OS_AGENT, SOLARIS, IBM_I_ASP, THREEPAR, LAN_CISCO, POWER, collecting={"power"})
    offered = estate.starters()
    assert len(offered) == 4 and len({estate.platform_of(label) for _key, label in offered}) == 4, offered
    offered += list(estate.about_examples().items())
    assert not [label for _key, label in offered if "OS Agent" in label], offered


@pytest.mark.parametrize("kind_label", ["Agent", "OS Agent Zone"])
def test_counterexample_a_kind_label_that_only_shares_words_leaves_the_platform_offered(estate, kind_label):
    solaris = Platform("solaris", "Solaris", "virtualization", [("cdom", "CDOM"), ("osagent", kind_label)],
                       {"cdom": 2})
    estate.record(OS_AGENT, solaris, THREEPAR, collecting=set())
    offered = estate.starters()
    # the busiest platform speaks first again once no other thing NG names reads as its name
    assert offered[0] == ("list", "list all OS Agent Servers"), offered
    assert estate.about_examples()["list"] == "list all OS Agent Servers"
