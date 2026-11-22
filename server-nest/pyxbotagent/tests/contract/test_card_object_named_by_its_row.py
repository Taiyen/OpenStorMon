from __future__ import annotations

from typing import Any

from pyxbotagent.core import schemas
from pyxbotagent.core.refs import Column, Subject

PROPERTIES = {"ip_address": {"value": "10.0.0.5", "label": "IP Address"},
              "os_type": {"value": "Windows Server 2022", "label": "OS Type"}}


def _configuration(world, obj):
    columns = [Column(key="name", label="Name", kind="text")] + [
        Column(key=f"properties.{name}", label=name, kind="text") for name in PROPERTIES]
    rows = [{"item_id": obj.item_id, "object_ref": obj.ref, "name": obj.name, "platform": obj.platform,
             "kind": obj.kind, "properties": PROPERTIES}]
    return world.result("read_properties", {"rows": rows, "read_at": world.clock()}, columns=columns,
                        subject=Subject(object_refs=[obj.ref]), summary={"properties": list(PROPERTIES)}, rows=1)


def _card(message: dict[str, Any]) -> dict[str, Any]:
    return next(block for block in message["blocks"] if block["type"] == "table")


def test_a_card_drafted_with_the_row_of_its_object_is_the_same_card(world):
    host = world.obj("hvehost7", "vm-7")
    result = _configuration(world, host)
    by_subject = world.compose({"kind": "existence", "subject": {"object_refs": [host.ref], "selection_ref": None},
                                "result_refs": [result.ref], "entity_kind": "object"})
    by_row = world.compose({"kind": "existence", "result_refs": [result.ref], "row": {"object_ref": host.ref},
                            "entity_kind": "object"})
    [claim] = by_row["claims"]
    assert claim["verification"]["passed"] and claim["entity_kind"] == "object" and claim["name"] == "hvehost7"
    assert claim["text"] == by_subject["claims"][0]["text"]
    assert _card(by_row)["config"]["rows_inline"] == [["IP Address", "10.0.0.5"], ["OS Type", "Windows Server 2022"]]


def test_a_card_drafted_with_the_position_of_its_row_is_the_same_card(world):
    # the way a value names its row: the position in the read, here the one row of the configuration read
    host = world.obj("hvehost7", "vm-7")
    result = _configuration(world, host)
    by_subject = world.compose({"kind": "existence", "subject": {"object_refs": [host.ref], "selection_ref": None},
                                "result_refs": [result.ref], "entity_kind": "object"})
    by_position = world.compose({"kind": "existence", "result_refs": [result.ref], "row": {"position": 0}})
    [claim] = by_position["claims"]
    assert claim["verification"]["passed"] and claim["entity_kind"] == "object" and claim["name"] == "hvehost7"
    assert claim["text"] == by_subject["claims"][0]["text"]
    assert _card(by_position)["config"]["rows_inline"] == [["IP Address", "10.0.0.5"], ["OS Type",
                                                                                       "Windows Server 2022"]]


def test_counterexample_a_draft_naming_no_object_over_the_configuration_is_not_a_card(world):
    # neither a subject nor a row: nothing says which object the configuration is about
    host = world.obj("hvehost7", "vm-7")
    result = _configuration(world, host)
    message = world.compose({"kind": "existence", "result_refs": [result.ref]})
    [claim] = message["claims"]
    assert not claim["verification"]["passed"]
    assert not any(block["type"] == "table" for block in message["blocks"])


def test_counterexample_a_position_that_is_no_row_of_the_read_is_refused(world):
    host = world.obj("hvehost7", "vm-7")
    result = _configuration(world, host)
    message = world.compose({"kind": "existence", "result_refs": [result.ref], "row": {"position": 3}})
    [claim] = message["claims"]
    assert not claim["verification"]["passed"]


def test_the_signature_lets_every_property_be_read_without_naming_one():
    signature = "tools#/$defs/tools/properties/read_properties/properties/input"
    assert not schemas.errors({"subject": {"object_ref": "o_1"}}, signature)
    assert not schemas.errors({"subject": {"object_ref": "o_1"}, "property_refs": None, "properties": None}, signature)
    # counter-example: a named list is still at least one name
    assert schemas.errors({"subject": {"object_ref": "o_1"}, "properties": []}, signature)
