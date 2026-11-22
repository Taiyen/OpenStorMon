"""Who has an address is every object NG lists with it. The lab turns of 'which vm or server has ip 10.50.10.13'
(three ESXi hosts of one name under three vCenters and one server carry it) drafted the existence of the server alone,
and the person read one object; such a draft is sent back, and the answer lists all four with their kind and parent.
Replays of the .40 calls with a scripted model."""

from __future__ import annotations

import json
from typing import Any

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core import schemas
from tests.xbot_v5_ip.conftest import ADDRESS, HOST, SERVER, carriers

FOUND = {"value": ADDRESS, "field": "ip", "operator": "eq"}
#: The one draft the lab turn sent: the server's row, said as the determined match.
SERVER_ONLY = {"kind": "existence", "result_refs": ["r_1"], "row": {"position": 3}, "subject": {"object_refs": ["o_4"]},
               "entity_kind": "object",
               "note": "determined server match for the IP; other candidates are ESXi hosts, not VM/server"}
EVERY_ROW = [{"kind": "existence", "result_refs": ["r_1"], "row": {"position": at}, "entity_kind": "object"}
             for at in range(4)]


def _composed(*claims: dict[str, Any]) -> Any:
    return tool_calls(("compose_answer", {"claims": list(claims), "language": "en"}))


def _told(model, call: int) -> str:
    """What the model read back last before its call number `call` (1-based)."""
    return model.requests[call - 1]["messages"][-1]["content"]


def _rows(message: dict[str, Any]) -> list[list[Any]]:
    [table] = [block for block in message["blocks"] if block["type"] == "table"]
    keys = [column["key"] for column in table["config"]["columns"]]
    cells = [[cell.get("text") if isinstance(cell, dict) else cell for cell in row]
             for row in table["config"]["rows_inline"]]
    return [[row[keys.index(key)] for key in ("name", "kind", "parent", "matched_ip")] for row in cells]


def _every_carrier(message: dict[str, Any]) -> None:
    assert not schemas.errors(message, "message")
    assert message["claims"] and all(claim["verification"]["passed"] for claim in message["claims"])
    assert _rows(message) == [[HOST, "ESXi", "DC-Simulator", ADDRESS]] * 3 + [[SERVER, "Server", None, ADDRESS]]


def test_one_carrier_drafted_alone_is_sent_back_and_every_carrier_is_listed(ask, estate):
    estate.address(carriers())
    message, model = ask(f"which vm or server has ip {ADDRESS}", [
        tool_calls(("find_by_address", FOUND)), _composed(SERVER_ONLY), _composed(*EVERY_ROW)])
    assert len(model.requests) == 3
    told = _told(model, 3)
    assert "R-ROW-FOR-TARGET: r_1 lists the 4 objects that carry 10.50.10.13 and the drafts name 1 of them" in told
    assert "row positions 0 to 3" in told and "count over r_1 beside this draft" in told
    _every_carrier(message)


def test_one_carrier_said_twice_leaves_every_carrier_shown_never_the_one_alone(ask, estate):
    estate.address(carriers())
    message, _model = ask(f"which vm or server has ip {ADDRESS}", [
        tool_calls(("find_by_address", FOUND)), _composed(SERVER_ONLY), _composed(SERVER_ONLY)])
    assert not any(claim["verification"]["passed"] for claim in message["claims"])
    assert _rows(message) == [[HOST, "ESXi", "DC-Simulator", ADDRESS]] * 3 + [[SERVER, "Server", None, ADDRESS]]


def test_the_vm_question_lists_the_carriers_by_their_kind_without_filtering_the_sentence(ask, estate):
    estate.address(carriers())
    note = "pg-prod-01.corp.local is a server, not a VM, but matches the IP; the esxi hosts are candidates not VMs"
    message, model = ask(f"which vm has ip {ADDRESS}", [
        tool_calls(("find_by_address", {**FOUND, "scope": {"kind": "vm"}})),
        tool_calls(("find_by_address", FOUND)),
        _composed({**SERVER_ONLY, "note": note}),
        _composed(*EVERY_ROW)])
    assert json.loads(_told(model, 2))["error"]["code"] == "malformed_request"
    assert len(model.requests) == 4 and "the drafts name 1 of them" in _told(model, 4)
    _every_carrier(message)
    assert "VM" not in [row[1] for row in _rows(message)]


def test_the_search_says_every_listed_object_carries_the_address(ask, estate):
    estate.address(carriers())
    _message, model = ask(f"which vm or server has ip {ADDRESS}", [
        tool_calls(("find_by_address", FOUND)), _composed(*EVERY_ROW)])
    summary = json.loads(_told(model, 2))["summary"]
    assert summary.get("every_row") == ("carries 10.50.10.13: all 4 objects answer who has it; a status only says "
                                    "whether a read of that one object must first ask which one is meant")


def test_counterexample_a_count_of_the_search_beside_one_carrier_passes_at_once(ask, estate):
    estate.address(carriers())
    message, model = ask(f"which vm or server has ip {ADDRESS}", [
        tool_calls(("find_by_address", FOUND)), _composed({"kind": "count", "result_refs": ["r_1"]}, SERVER_ONLY)])
    assert len(model.requests) == 2
    assert [claim["kind"] for claim in message["claims"]] == ["count", "existence"]
    assert message["claims"][0]["count"] == 4 and all(claim["verification"]["passed"]
                                                      for claim in message["claims"])
    assert len(_rows(message)) == 4


def test_a_search_cut_short_says_how_many_more_objects_carry_the_address(ask, estate):
    servers = [{"item_id": f"lx_{at}", "label": f"srv{at:02d}", "hw_type": "linux", "class": "virtualization",
                "subsystem": "server", "parent": None, "matched_ips": [ADDRESS]} for at in range(10)]
    estate.address(servers, total=12)
    every_row = [{"kind": "existence", "result_refs": ["r_1"], "row": {"position": at}} for at in range(10)]
    message, model = ask(f"which server has ip {ADDRESS}", [
        tool_calls(("find_by_address", FOUND)),
        _composed({"kind": "existence", "result_refs": ["r_1"], "row": {"position": 0}}), _composed(*every_row)])
    assert json.loads(_told(model, 2))["summary"].get("every_row", "").startswith("carries 10.50.10.13: all 12")
    assert len(model.requests) == 3
    assert "r_1 lists 10 of the 12 objects that carry 10.50.10.13 and the drafts name 1 of them" in _told(model, 3)
    assert all(claim["verification"]["passed"] for claim in message["claims"])
