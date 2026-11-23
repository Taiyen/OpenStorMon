""""What is hvehost7?" is answered with the object and a card of its configuration."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose.sentences import moment
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import Column, Subject

PROPERTIES = {"ip_address": {"value": "10.0.0.5", "text": "10.0.0.5", "label": "IP Address"},
              "os_type": {"value": "Ubuntu 24.04", "label": "OS Type"},
              "cores": {"value": 4, "label": "CPU cores"},
              "notes": {"value": "", "label": "Notes"}}


def _configuration(world, obj, properties: dict[str, Any]):
    columns = [Column(key="name", label="Name", kind="text")] + [
        Column(key=f"properties.{name}", label=name, kind="text") for name in properties]
    rows = [{"item_id": obj.item_id, "object_ref": obj.ref, "name": obj.name, "platform": obj.platform,
             "kind": obj.kind, "properties": properties}]
    return world.result("read_properties", {"rows": rows, "read_at": world.clock()}, columns=columns,
                        subject=Subject(object_refs=[obj.ref]), summary={"properties": list(properties)}, rows=1)


def _what_is(obj, result) -> dict[str, Any]:
    return {"kind": "existence", "subject": {"object_refs": [obj.ref], "selection_ref": None},
            "result_refs": [result.ref], "entity_kind": "object"}


def test_what_is_an_object_says_what_it_is_and_shows_its_configuration_under_ngs_labels(world):
    host = world.obj("hvehost7", "vm-7")
    result = _configuration(world, host, PROPERTIES)
    message = world.compose(_what_is(host, result))
    assert [block["type"] for block in message["blocks"]] == ["text", "table"]
    [claim] = message["claims"]
    when = moment(world.clock(), world.ctx.timezone)
    assert claim["text"] == f"Here is what XorMon shows for hvehost7 (VM, VMware), read {when}."
    assert (claim["kind"], claim["entity_kind"], claim["name"]) == ("existence", "object", "hvehost7")
    assert claim["details"] == {"kind": "VM", "platform": "VMware", "properties": 4}
    assert not schemas.errors(claim, "claim#/$defs/Claim")
    card = message["blocks"][1]
    assert [one["key"] for one in card["config"]["columns"]] == ["property", "value"]
    assert card["config"]["rows_inline"] == [["IP Address", "10.0.0.5"], ["OS Type", "Ubuntu 24.04"],
                                             ["CPU cores", "4"], ["Notes", None]]
    assert card["title"] == f"hvehost7 (as read {when})" and card["badges"] == []


def test_a_card_says_that_more_properties_were_read_than_it_shows(world):
    host = world.obj("hvehost7", "vm-7")
    many = {f"p{n:02d}": {"value": f"v{n}", "label": f"Property {n}"} for n in range(25)}
    message = world.compose(_what_is(host, _configuration(world, host, many)))
    card = message["blocks"][1]
    assert len(card["config"]["rows_inline"]) == 20 and card["config"]["total_rows"] == 20
    assert {"kind": "note", "text": "5 more properties were read, such as Property 20, Property 21 and Property 22; "
                                    "ask for any of them by name"} in card["badges"]


def test_counterexample_an_existence_over_a_listing_is_one_line_with_its_table(world):
    host = world.obj("hvehost7", "vm-7")
    listing = world.result("list_objects", {"rows": [{"item_id": host.item_id, "object_ref": host.ref,
                                                      "name": "hvehost7", "platform": "vmware", "kind": "vm"}]},
                           columns=[Column(key="name", label="Name", kind="text")], summary={"count": 1}, rows=1)
    message = world.compose({"kind": "existence", "result_refs": [listing.ref], "row": {"position": 0}})
    [claim] = message["claims"]
    assert claim["text"].startswith("XorMon lists 'hvehost7' (") and "exists" not in claim["text"]
    assert [block["type"] for block in message["blocks"]] == ["text"]


def test_a_card_shows_the_filled_properties_first_and_names_some_it_left_out(world):
    host = world.obj("fgt-lab", "fg-7", platform="vmware", kind="vm")
    # NG's order puts six empty properties among the first ones; they must not push filled ones off the card
    many = {}
    for n in range(30):
        empty = n in (1, 3, 5, 7, 9, 11)
        many[f"p{n:02d}"] = {"value": "" if empty else f"v{n}", "label": f"Property {n}"}
    message = world.compose(_what_is(host, _configuration(world, host, many)))
    card = message["blocks"][1]
    rows = card["config"]["rows_inline"]
    assert len(rows) == 20 and all(value is not None for _label, value in rows)
    # NG's order is kept among the filled ones
    assert [label for label, _value in rows][:3] == ["Property 0", "Property 2", "Property 4"]
    [note] = [one["text"] for one in card["badges"] if one["kind"] == "note"]
    assert note == ("10 more properties were read, such as Property 26, Property 27 and Property 28; ask for any of "
                    "them by name")
    [claim] = message["claims"]
    assert claim["details"]["properties"] == 30


def test_a_card_with_only_empty_properties_hidden_says_how_many_without_names(world):
    host = world.obj("hvehost7", "vm-7")
    many = {f"p{n:02d}": {"value": f"v{n}" if n < 20 else None, "label": f"Property {n}"} for n in range(23)}
    card = world.compose(_what_is(host, _configuration(world, host, many)))["blocks"][1]
    assert {"kind": "note", "text": "3 more properties were read; ask for one by its name"} in card["badges"]


def test_a_value_ng_stores_for_programs_is_shown_on_the_card_in_words(world):
    switch = world.obj("Switch01", "sw-1", platform="vmware", kind="vm")
    properties = {"ha_mode": {"value": "not_available", "label": "HA mode"},
                  "role": {"value": "DEVICE", "label": "Role"},
                  "policy": {"raw": "allow", "value": "allow", "label": "Policy"},
                  "serial": {"value": "F2K60F", "label": "Serial"},
                  "firmware": {"value": "v6.2.4", "label": "Firmware"}}
    card = world.compose(_what_is(switch, _configuration(world, switch, properties)))["blocks"][1]
    assert card["config"]["rows_inline"] == [["HA mode", "Not available"], ["Role", "Device"], ["Policy", "Allow"],
                                             ["Serial", "F2K60F"], ["Firmware", "v6.2.4"]]
