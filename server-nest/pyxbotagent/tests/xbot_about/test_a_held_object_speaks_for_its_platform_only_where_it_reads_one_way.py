"""A held object keeps its name questions, and its platform is asked about only where platform and kind read one way."""

from __future__ import annotations

from .conftest import IBM_I_ASP, LAB, LAN_CISCO, OS_AGENT, POWER, SOLARIS, THREEPAR, Platform

BROCADE_REST = Platform("sanbrcdrestapi", "SAN Brocade REST API", "san", [("device", "Device")], {"device": 4})
# SAN Brocade records Ports, which the platform named around it does not
BROCADE_PORTS = Platform("sanbrcd", "SAN Brocade", "san", [("device", "Device"), ("port", "Port")],
                         {"device": 4, "port": 8})


def _by_platform(estate, examples: dict[str, str], name: str) -> set[str]:
    """The platforms the examples that do not name the held object ask about."""
    return {estate.platform_of(one) for one in examples.values() if name not in one}


def test_after_a_listing_of_os_agent_servers_no_example_names_os_agent_servers(estate):
    estate.record(*LAB, collecting={"power"})
    listed = estate.list_objects({"platform": "linux", "kind": "server"}, {"hw_type": "linux", "subsystem": "server"},
                                 estate.rows("linux", "server", ["srv-01", "srv-02"]))
    assert listed.ok, listed.refusal
    examples = estate.about_examples()
    assert examples["find"] == "find srv-02"
    assert not [one for one in examples.values() if "OS Agent" in one], examples
    # the questions by a platform come from the rest of the installation
    assert {"list", "count", "rank", "spread"} <= set(examples)
    assert "linux" not in _by_platform(estate, examples, "srv-")


def test_after_a_listing_of_the_kind_named_like_a_platform_no_example_offers_that_kind(estate):
    estate.record(*LAB, collecting={"power"})
    # a kind key NG does not know, then the Solaris kind that shares the platform's name
    assert estate.list_objects({"kind": "osagentserver"}).refusal_code == "unknown_scope_value"
    listed = estate.list_objects({"kind": "osagent"}, {"subsystem": "osagent"},
                                 estate.rows("solaris", "osagent", [f"sol-{number:02d}" for number in range(8)]))
    assert listed.ok, listed.refusal
    examples = estate.about_examples()
    assert examples["find"] == "find sol-07"
    assert not [one for one in examples.values() if "OS Agent" in one], examples
    assert {"list", "count"} <= set(examples)


def test_a_held_object_named_within_another_platform_is_asked_about_by_its_name(estate):
    estate.record(*LAB, collecting={"power"})
    estate.hold("as400", "server", "ibmi-01")
    examples = estate.about_examples()
    assert examples["find"] == "find ibmi-01"
    assert not [one for one in examples.values() if "OS Agent" in one], examples
    assert {"list", "count"} <= set(examples)


def test_a_class_with_such_a_held_object_offers_its_other_platforms(estate):
    estate.record(*LAB, collecting={"power"})
    estate.hold("linux", "server", "srv-01")
    examples = estate.about_examples({"class": "virtualization"})
    assert examples["find"] == "find srv-01"
    said = _by_platform(estate, examples, "srv-01")
    assert said and said <= {"solaris", "power"}, examples


def test_one_platform_that_reads_as_something_else_offers_no_question_by_its_name(estate):
    estate.record(*LAB, collecting={"power"})
    assert not [one for one in estate.about_examples({"platform": "linux"}).values() if "OS Agent" in one]
    estate.hold("linux", "server", "srv-01")
    examples = estate.about_examples({"platform": "linux"})
    assert examples["find"] == "find srv-01"
    assert not [one for one in examples.values() if "OS Agent" in one], examples


def test_one_platform_whose_name_holds_another_is_asked_about_by_none_of_its_kinds(estate):
    estate.record(OS_AGENT, SOLARIS, IBM_I_ASP, THREEPAR, LAN_CISCO, collecting=set())
    examples = estate.about_examples({"platform": "as400"})
    assert not {"list", "count", "rank", "spread"} & set(examples), examples
    assert not [one for one in examples.values() if "OS Agent" in one], examples
    # a held Server keeps its name questions, and still no question names the platform
    estate.hold("as400", "server", "ibmi-01")
    examples = estate.about_examples({"platform": "as400"})
    assert examples["find"] == "find ibmi-01"
    assert not [one for one in examples.values() if "OS Agent" in one], examples


def test_after_a_listing_of_a_kind_only_the_name_around_another_records_no_example_names_it(estate):
    estate.record(OS_AGENT, SOLARIS, IBM_I_ASP, THREEPAR, LAN_CISCO, POWER, collecting={"power"})
    listed = estate.list_objects({"platform": "as400", "kind": "asp"}, {"hw_type": "as400", "subsystem": "asp"},
                                 estate.rows("as400", "asp", ["asp-01", "asp-02"]))
    assert listed.ok, listed.refusal
    examples = estate.about_examples()
    assert examples["find"] == "find asp-02"
    assert not [one for one in examples.values() if "OS Agent" in one], examples
    assert {"list", "count"} <= set(examples)


def test_counterexample_a_name_within_another_is_asked_about_by_a_kind_the_other_does_not_record(estate):
    estate.record(BROCADE_PORTS, BROCADE_REST, THREEPAR, collecting=set())
    examples = estate.about_examples({"platform": "sanbrcd"})
    assert examples["list"] == "list all SAN Brocade Ports"
    assert not [one for one in examples.values() if "Devices" in one or "REST API" in one], examples


def test_counterexample_a_held_object_that_reads_one_way_speaks_for_its_platform(estate):
    estate.record(*LAB, collecting={"power"})
    estate.hold("power", "server", "p-01")
    for args in ({}, {"platform": "power"}):
        examples = estate.about_examples(args)
        assert examples["find"] == "find p-01"
        assert examples["list"] == "list all IBM Power Systems Servers"
        assert _by_platform(estate, examples, "p-01") == {"power"}, examples
