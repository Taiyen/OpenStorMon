"""The maps of a class are the ones NG's own topology page draws: the LAN page's LAN and FortiGate maps, one SAN
map per fabric. A map NG draws once per object is told apart by NG's label, its object's id goes with the read, and
which one is meant stays the person's choice. Every name here is made up."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose import SeenRefusal
from pyxbotagent.tools import relations  # noqa: F401  (registers the relation tools)

SAN_TYPES = [{"type": "switch-storage", "label": "SAN Switch - Storage"},
             {"type": "switch-server", "label": "SAN Switch - Server"},
             {"type": "switch-switch", "label": "SAN Switch - SAN Switch"},
             {"type": "switch-tape", "label": "SAN Switch - Tape"},
             {"type": "fabric", "label": "Fabric: fab-a", "item_id": "fab-a"},
             {"type": "fabric", "label": "Fabric: fab-b", "item_id": "fab-b"}]
LAN_TYPES = [{"type": "lan", "label": "LAN"}, {"type": "fortigate", "label": "FortiGate", "hw_type": "fortigate"}]
FABRIC_ROWS = [{"Switch": "switch01", "Switch ID": "sw-1", "Fabric": "fab"}]


def _lan_class(estate) -> None:
    estate.ng.add("GET", "architecture/classes", response=[
        {"class": "san", "label": "SAN", "active": True}, {"class": "lan", "label": "LAN", "active": True}])
    estate.ng.add("GET", "architecture/class/san/hw_types", response=[{"hw_type": "sanbrcd", "label": "Brocade"}])
    estate.ng.add("GET", "architecture/class/lan/hw_types", response=[{"hw_type": "cisco", "label": "Cisco"},
                                                                    {"hw_type": "fortigate", "label": "FortiGate"}])


def _types(estate, params: dict[str, str], types: list[dict[str, str]]) -> None:
    estate.ng.add("GET", "exporter/topology/types", params=params, response=types)


def _map(estate, body: dict[str, Any], rows: list[dict[str, Any]]) -> None:
    estate.ng.add("POST", "exporter/topology", body={"format": "json", "includeItemIds": True, **body},
                  response=rows)


def _switch(estate):
    _types(estate, {"class": "san", "hw_type": "sanbrcd"}, SAN_TYPES)
    return estate.hold("sw-1", "switch01", "sanbrcd", "switch")


def test_two_fabric_maps_are_told_apart_by_the_label_the_sentence_says(run, estate):
    switch = _switch(estate)
    _map(estate, {"type": "fabric", "item_id": "fab-a", "row_item_id": "sw-1"}, FABRIC_ROWS)
    answer = run("topology", {"type": "fabric", "subject": {"object_ref": switch.ref}},
                 sentence="Show the fabric fab-a map of switch01.").answer
    assert answer.summary["type"] == "fabric" and answer.summary["label"] == "Fabric: fab-a"
    # the fabric's own id names the map; the switch still narrows its rows as before
    [body] = estate.bodies("exporter/topology")
    assert body["item_id"] == "fab-a" and body["row_item_id"] == "sw-1" and "hw_type" not in body


def test_a_fabric_asked_by_its_label_or_its_own_name_is_that_fabric(run, estate):
    switch = _switch(estate)
    _map(estate, {"type": "fabric", "item_id": "fab-b", "row_item_id": "sw-1"}, FABRIC_ROWS)
    _map(estate, {"type": "fabric", "item_id": "fab-b", "row_item_id": "sw-1"}, FABRIC_ROWS)
    for asked in ("Fabric: fab-b", "fab-b"):
        answer = run("topology", {"type": asked, "subject": {"object_ref": switch.ref}},
                     sentence="Show the Fabric fab-b map.").answer
        assert answer.summary["label"] == "Fabric: fab-b"
    assert [body["item_id"] for body in estate.bodies("exporter/topology")] == ["fab-b", "fab-b"]


def test_a_shared_key_the_question_does_not_tell_apart_is_asked_by_label_and_nothing_is_read(run, estate):
    switch = _switch(estate)
    refused = run("topology", {"type": "fabric", "subject": {"object_ref": switch.ref}},
                  sentence="Show the fabric map of switch01.").refusal
    assert refused.code == "ambiguous_subject" and refused.detail["why"] == "type_shared"
    assert refused.message == ("NG draws 2 maps of that type for switch01 (Fabric: fab-a, Fabric: fab-b), and the "
                               "question does not say which one is meant.")
    # the options are NG's labels, which the model sends back as the type; no id reaches the model
    assert refused.detail["types"] == [{"type": "Fabric: fab-a", "label": "Fabric: fab-a"},
                                       {"type": "Fabric: fab-b", "label": "Fabric: fab-b"}]
    seen = SeenRefusal.of("topology", refused.code, refused.message, detail=refused.detail)
    assert seen.map_types == (("Fabric: fab-a", "Fabric: fab-a"), ("Fabric: fab-b", "Fabric: fab-b"))
    assert "exporter/topology" not in estate.paths("POST")


def test_the_maps_listed_for_a_class_carry_no_id_and_a_shared_key_by_label(run, estate):
    estate.architecture()
    _types(estate, {"class": "san"}, SAN_TYPES)
    answer = run("list_topology_types", {"class": "san"}).answer
    assert answer.extras["types"] == [{"type": one["label"] if one["type"] == "fabric" else one["type"],
                                       "label": one["label"]} for one in SAN_TYPES]
    assert "fab-a" not in str(answer.to_json()).replace("Fabric: fab-a", "")


def test_a_lan_map_without_a_subject_is_chosen_from_the_class_and_drawn(run, estate):
    _lan_class(estate)
    _types(estate, {"class": "lan"}, LAN_TYPES)
    _map(estate, {"type": "lan"}, [{"Switch": "core-sw", "Port": "1/1", "Neighbor": "edge-sw"}])
    answer = run("topology", {"type": "lan", "class": "lan"}, sentence="Show me the LAN topology").answer
    assert answer.summary["label"] == "LAN" and answer.summary["chains"] == 1
    [body] = estate.bodies("exporter/topology")
    assert "item_id" not in body and "hw_type" not in body


def test_the_fortigate_map_is_drawn_without_its_platform_in_the_read(run, estate):
    # NG's FortiGate map takes no platform; sending one would only ask for a licence it does not need
    _lan_class(estate)
    _types(estate, {"class": "lan"}, LAN_TYPES)
    _map(estate, {"type": "fortigate"}, [{"FortiGate": "fgt-hq", "Interface": "port1"}])
    answer = run("topology", {"type": "fortigate", "class": "lan"}, sentence="Show the FortiGate topology").answer
    assert answer.summary["label"] == "FortiGate"
    [body] = estate.bodies("exporter/topology")
    assert body == {"type": "fortigate", "format": "json", "includeItemIds": True}


def test_a_class_map_the_question_does_not_name_is_asked_never_picked(run, estate):
    _lan_class(estate)
    _types(estate, {"class": "san"}, SAN_TYPES)
    _types(estate, {"class": "lan"}, LAN_TYPES)
    refused = run("topology", {"type": "fabric", "class": "san"}, sentence="Show me the SAN fabric map").refusal
    assert refused.code == "ambiguous_subject" and "the SAN class" in refused.message
    assert "exporter/topology" not in estate.paths("POST")
    refused = run("topology", {"type": "lan", "class": "lan"}, sentence="Show me the network maps").refusal
    assert refused.code == "ambiguous_subject" and refused.detail["why"] == "type_not_said"


def test_a_fabric_map_without_a_subject_is_read_whole_with_its_own_id(run, estate):
    _lan_class(estate)
    _types(estate, {"class": "san"}, SAN_TYPES)
    _map(estate, {"type": "fabric", "item_id": "fab-a"}, [{"Switch": "switch01", "Fabric": "fab-a"}])
    answer = run("topology", {"type": "Fabric: fab-a", "class": "san"},
                 sentence="Show the map of fabric fab-a").answer
    assert answer.summary["label"] == "Fabric: fab-a"
    [body] = estate.bodies("exporter/topology")
    assert body["item_id"] == "fab-a" and "row_item_id" not in body
