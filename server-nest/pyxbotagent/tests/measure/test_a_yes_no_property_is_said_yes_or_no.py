"""A configuration flag NG declares yes/no (typed boolean, or closed to 0/1 meaning no/yes) is said "yes"/"no" in
the sentence, the card and every page of the read, while NG's own value and raw text are kept. A 0/1 NG does not
declare stays the number it is: a count of 1 and a flag of 1 look alike, and a property's name is not a declaration."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer, page_of
from pyxbotagent.compose.tables import typed_text
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.core.units import declares_yes_no, flag_of
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import measure  # noqa: F401  (registers the tools)
from pyxbotagent.tools.registry import REGISTRY

CONFIGURATION = "exporter/configuration"
DEFINITIONS = "architecture/class/lan/hw_type/fortigate/subsystem/device/properties"
LABELS = {"has_sdwan": "SD-WAN", "has_vpn": "IPsec VPN", "cert_count": "Certificates", "firmware_version": "Firmware"}
NO_YES = [{"value": "0", "meaning": "no"}, {"value": "1", "meaning": "yes"}]


def _definition(key: str, *, type_: str | None = None, allowed: Any = None) -> dict[str, Any]:
    return {"property_name": key, "label": LABELS[key], "type": type_, "unit": None, "defaultPrefix": None,
            "allowed_values": allowed}


def _cell(value: Any, *, type_: str | None = None, raw: str | None = None) -> dict[str, Any]:
    kind = type_ or ("number" if isinstance(value, int) and not isinstance(value, bool) else "string")
    return {"raw": raw if raw is not None else str(value), "value": value, "unit": None, "type": kind}


@pytest.fixture
def firewall(store, ctx, fake_ng) -> str:
    fake_ng.add("GET", "architecture/classes", response=[{"class": "lan", "label": "LAN", "active": True}])
    fake_ng.add("GET", "architecture/class/lan/hw_types", response=[{"hw_type": "fortigate", "label": "FortiGate"}])
    fake_ng.add("GET", "architecture/class/lan/hw_type/fortigate/subsystems",
                response=[{"subsystem": "device", "label": "Device"}])
    fake_ng.add("GET", "exporter/v1/props/fortigate/device",
                response=[{"property_name": key, "label": label} for key, label in LABELS.items()])
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="fgt-1", class_="lan", platform="fortigate",
                    kind="device", name="FgT1", verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase="FgT1", from_ref=None,
                                                      matched_words=None))
    store.put_object_ref(ctx, ref)
    return ref.ref


def _configured(fake_ng, cells: dict[str, Any]) -> None:
    fake_ng.add("POST", CONFIGURATION, body={"uuids": ["fgt-1"], "typed": True, "properties": list(cells)},
                response=[{"item_id": "fgt-1", "label": "FgT1", "hw_type": "fortigate", "subsystem": "device",
                           "parent": None, "configuration": {key: {**cell, "label": LABELS[key]}
                                                             for key, cell in cells.items()}}])


@pytest.fixture
def read(ctx, store, fake_ng, clock, firewall):
    def call(cells: dict[str, Any]):
        _configured(fake_ng, cells)
        outcome = REGISTRY.call("read_properties", tool_ctx(call=ctx, sentence="show wan data for FgT1",
                                                            catalog=StaticCatalog(), clock=clock),
                                store, fake_ng, {"subject": {"object_ref": firewall}, "properties": list(cells)})
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        assert outcome.ok, outcome.refusal
        return outcome

    return call


def _page(outcome) -> dict[str, str]:
    """What the model reads of the one object's properties."""
    return outcome.answer.rows[0]["properties"]


def _stored(store, ctx, outcome) -> dict[str, Any]:
    return store.read_result_data(ctx, outcome.answer.refs_out.result_ref)["rows"][0]["properties"]


def _definitions_read(fake_ng) -> bool:
    return any(path == DEFINITIONS for _method, path, _payload in fake_ng.requests)


def test_a_flag_ng_closes_to_no_and_yes_is_said_yes_or_no_with_its_value_kept(read, fake_ng, store, ctx):
    fake_ng.add("GET", DEFINITIONS, params={"typed": "true"},
                response=[_definition("has_sdwan", allowed=NO_YES), _definition("has_vpn", allowed=NO_YES)])
    outcome = read({"has_sdwan": _cell(1), "has_vpn": _cell(0)})
    assert _page(outcome) == {"has_sdwan": "yes", "has_vpn": "no"}
    stored = _stored(store, ctx, outcome)
    assert stored["has_sdwan"]["value"] == 1 and stored["has_sdwan"]["raw"] == "1"
    assert stored["has_sdwan"]["type"] == "boolean" and stored["has_vpn"]["text"] == "no"


def test_a_property_ng_types_boolean_is_said_yes_or_no(read, fake_ng):
    fake_ng.add("GET", DEFINITIONS, params={"typed": "true"}, response=[_definition("has_sdwan", type_="boolean")])
    assert _page(read({"has_sdwan": _cell(0)})) == {"has_sdwan": "no"}


def test_a_value_ng_types_boolean_itself_is_said_without_reading_definitions(read, fake_ng):
    outcome = read({"has_sdwan": _cell(True, type_="boolean", raw="1")})
    assert _page(outcome) == {"has_sdwan": "yes"}
    assert not _definitions_read(fake_ng)


def test_a_zero_or_one_ng_does_not_declare_stays_the_number_it_is(read, fake_ng):
    # the key says has_, the label says SD-WAN: neither is a declaration, and a count of 1 looks the same
    fake_ng.add("GET", DEFINITIONS, params={"typed": "true"},
                response=[_definition("has_sdwan"), _definition("cert_count")])
    assert _page(read({"has_sdwan": _cell(1), "cert_count": _cell(1)})) == {"has_sdwan": "1", "cert_count": "1"}


def test_a_zero_one_set_meaning_something_else_is_not_turned_into_yes_or_no(read, fake_ng):
    inverted = [{"value": "0", "meaning": "enabled"}, {"value": "1", "meaning": "disabled"}]
    fake_ng.add("GET", DEFINITIONS, params={"typed": "true"}, response=[_definition("has_sdwan", allowed=inverted)])
    assert _page(read({"has_sdwan": _cell(1)})) == {"has_sdwan": "1"}


def test_values_that_spell_no_flag_read_no_definitions(read, fake_ng):
    outcome = read({"firmware_version": _cell("v7.4.3"), "cert_count": _cell(12)})
    assert _page(outcome) == {"firmware_version": "v7.4.3", "cert_count": "12"}
    assert not _definitions_read(fake_ng)


def test_definitions_ng_cannot_give_now_leave_the_value_as_stored(read, fake_ng):
    fake_ng.add("GET", DEFINITIONS, params={"typed": "true"}, error={"status": 500, "kind": "status", "body": "x"})
    assert _page(read({"has_sdwan": _cell(1)})) == {"has_sdwan": "1"}


def test_the_sentence_the_card_and_a_later_page_say_yes(read, fake_ng, store, ctx, clock, firewall):
    fake_ng.add("GET", DEFINITIONS, params={"typed": "true"}, response=[_definition("has_sdwan", allowed=NO_YES)])
    outcome = read({"has_sdwan": _cell(1)})
    result_ref = outcome.answer.refs_out.result_ref
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={result_ref})
    draft = {"kind": "property", "subject": {"object_refs": [firewall], "selection_ref": None},
             "result_refs": [result_ref], "row": {"object_ref": firewall}, "property": "has_sdwan"}
    message = build_message(compose_answer([draft], env), thread_id=ctx.thread_id, turn_seq=1,
                            created_at=clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message")
    claim = message["claims"][0]
    assert claim["verification"]["passed"] and claim["text"].startswith("FgT1 Has SD-WAN: yes (as read ")
    assert claim["value"] == 1  # NG's value of record stays with the claim
    assert message["blocks"][0]["config"]["value"]["text"] == "yes"
    result = store.get_result(ctx, result_ref)
    page = page_of(result, store.read_result_data(ctx, result_ref), access_checked_at=clock())
    assert "yes" in page["rows"][0] and "1" not in page["rows"][0]


@pytest.mark.parametrize(("definition", "declared"), [
    ({"type": "boolean"}, True),
    ({"allowed_values": NO_YES}, True),
    ({"allowed_values": [{"value": "false", "meaning": "No."}, {"value": "true", "meaning": "Yes."}]}, True),
    ({"allowed_values": [{"value": "0", "meaning": ""}, {"value": "1", "meaning": ""}]}, True),
    ({"allowed_values": [{"value": "0", "meaning": "enabled"}, {"value": "1", "meaning": "disabled"}]}, False),
    ({"allowed_values": [{"value": "0", "meaning": "no"}, {"value": "1", "meaning": "no"}]}, False),
    ({"allowed_values": [{"value": "0", "meaning": "no"}, {"value": "1", "meaning": "yes"},
                         {"value": "2", "meaning": "partly"}]}, False),
    ({"allowed_values": [{"value": "on", "meaning": "yes"}, {"value": "off", "meaning": "no"}]}, False),
    ({"type": "number", "allowed_values": None}, False),
    ({}, False),
])
def test_what_declares_a_property_yes_or_no(definition, declared):
    assert declares_yes_no(definition) is declared


@pytest.mark.parametrize(("value", "flag"), [
    (1, True), (0, False), (1.0, True), (True, True), (False, False), ("1", True), (" 0 ", False),
    ("TRUE", True), ("false", False), (2, None), ("yes", None), ("", None), (None, None),
])
def test_the_values_that_spell_a_flag(value, flag):
    assert flag_of(value) is flag


@pytest.mark.parametrize(("cell", "said"), [
    ({"value": 1, "raw": "1", "type": "boolean", "unit": None}, "yes"),
    ({"value": None, "raw": "0", "type": "boolean", "unit": None}, "no"),
    ({"value": False, "raw": "false", "type": "boolean", "unit": None}, "no"),
    ({"value": 1, "raw": "1", "type": "number", "unit": None}, "1"),
    ({"value": "unknown", "raw": "unknown", "type": "boolean", "unit": None}, "Unknown"),
])
def test_a_stored_cell_is_said_yes_or_no_only_when_typed_so(cell, said):
    assert typed_text(cell) == said
