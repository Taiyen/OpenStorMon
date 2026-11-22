"""What the check of the objects with an address leaves alone: an address one object carries is answered at once,
however the draft names its row; a VM and the ESXi VM row of it are one object; objects of one name found by their
name are still asked apart (XBOT-017), and a draft over one of them is judged as before; an MCP client's
find_by_address keeps its refs and statuses and is told the same sentence as the chat."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.core import schemas
from pyxbotagent.testing import MemoryStore
from pyxbotagent.tools import identity
from tests.mcp.conftest import McpService
from tests.xbot_v5_ip.conftest import ADDRESS, HOST, SERVER, VCENTERS, carriers
from pyxbotagent.testing.ng_rows import search_parents

FOUND = {"value": ADDRESS, "field": "ip", "operator": "eq"}


def _composed(*claims: dict[str, Any]) -> Any:
    return tool_calls(("compose_answer", {"claims": list(claims), "language": "en"}))


def _existence(row: dict[str, Any] | None = None, **more: Any) -> dict[str, Any]:
    return {"kind": "existence", "result_refs": ["r_1"], "entity_kind": "object", **({"row": row} if row else {}),
            **more}


@pytest.mark.parametrize("draft", [_existence({"position": 0}), _existence({"object_ref": "o_1"}),
                                   _existence(subject={"object_refs": ["o_1"]}), _existence()],
                         ids=["by position", "by its ref", "by its subject", "naming no row"])
def test_an_address_one_object_carries_is_answered_at_once(ask, estate, draft):
    estate.address(carriers(vcenters=[]))
    message, model = ask(f"which vm or server has ip {ADDRESS}", [
        tool_calls(("find_by_address", FOUND)), _composed(draft), _composed(draft)])
    assert not schemas.errors(message, "message")
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["text"] == f"XorMon lists '{SERVER}' (Server, OS Agent)."
    assert len(model.requests) == 2


def test_a_vm_and_the_esxi_vm_row_of_it_are_one_object_with_the_address(ask, estate):
    vm = {"item_id": "vm-6006", "label": "app-006", "hw_type": "vmware", "class": "virtualization",
          "subsystem": "vm", **search_parents("DB-Tier", "id-DB-Tier"), "matched_ips": [ADDRESS]}
    view = {**vm, "item_id": "esx6_vm_vm-6006", "subsystem": "esxi_vm", **search_parents("esxi-06", "id-esxi-06")}
    estate.address([view, vm])
    message, model = ask(f"which vm has ip {ADDRESS}", [
        tool_calls(("find_by_address", FOUND)), _composed(_existence({"position": 1}))])
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["text"].startswith("XorMon lists 'app-006'")
    assert len(model.requests) == 2


def _hosts_by_name(estate) -> None:
    rows = [{key: value for key, value in row.items() if key != "matched_ips"} for row in carriers(server=False)]
    estate.search(HOST, rows)


def test_counterexample_three_hosts_of_one_name_found_by_name_are_still_asked_apart(ask, estate, store, ctx):
    _hosts_by_name(estate)
    message, _model = ask(f"what is the CPU of ESXi {HOST}?", [
        tool_calls(("search_objects", {"query": HOST})),
        _composed({"kind": "question", "result_refs": [], "question": {
            "text": "Which one?", "why": "ambiguous_object", "allow_free_text": True,
            "options": [{"object_ref": f"o_{at}"} for at in range(1, 4)]}})])
    [claim] = message["claims"]
    assert claim["kind"] == "question" and len(claim["options"]) == 3
    assert [option["label"].endswith(f"vCenter {vcenter}") for option, vcenter in zip(claim["options"], VCENTERS)] \
        == [True] * 3
    assert {store.get_object_ref(ctx, f"o_{at}").status for at in range(1, 4)} == {"candidate"}


def test_counterexample_a_draft_over_one_host_found_by_name_is_judged_as_before(ask, estate):
    _hosts_by_name(estate)
    message, model = ask(f"is there an ESXi {HOST}?", [
        tool_calls(("search_objects", {"query": HOST})), _composed(_existence({"position": 0}))])
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["text"] == f"XorMon lists '{HOST}' (ESXi, VMware)."
    assert len(model.requests) == 2


@pytest.fixture
def mcp(clock, fake_ng, estate):
    identity.use_metadata_cache(NgMetadataCache(clock=clock))
    estate.labels()
    yield McpService(clock, MemoryStore(clock=clock), fake_ng)
    identity.use_metadata_cache(None)


def test_an_mcp_client_finds_every_carrier_with_the_same_refs_and_sentence(mcp, estate):
    estate.address(carriers())
    answer = mcp.call("find_by_address", {"context_id": mcp.begin(), **FOUND})
    assert answer["is_error"] is False, answer
    found = answer["body"]["answer"]
    assert [(one["name"], one["status"]) for one in found["refs_out"]["object_refs"]] == \
        [(HOST, "candidate")] * 3 + [(SERVER, "candidate")]
    assert found["refs_out"]["result_ref"] and found["refs_out"]["selection_ref"] is None
    assert found["summary"] == {
        "value": ADDRESS, "operator": "eq", "candidates_found": 4, "listed": 4,
        "every_row": ("carries 10.50.10.13: all 4 objects answer who has it; a status only says whether a read of "
                      "that one object must first ask which one is meant")}


def test_the_carriers_of_one_address_are_told_as_the_answer_and_one_carrier_is_not(mcp, estate):
    # live 11 Oct: "which vm or server has ip 10.50.10.13" asked which of its carriers was meant; the tool says
    # when they are the answer, and the model reads whether the person asked that
    estate.address(carriers())
    many = mcp.call("find_by_address", {"context_id": mcp.begin(), **FOUND})["body"]["answer"]
    assert any(note.startswith(f"When the person asked which objects have {ADDRESS}, these 4 are the answer")
               for note in many["notes"]), many["notes"]
    other = "10.50.10.14"
    estate.address(carriers(other, vcenters=[]), value=other)
    one = mcp.call("find_by_address", {"context_id": mcp.begin(), **FOUND, "value": other})["body"]["answer"]
    assert one["summary"]["candidates_found"] == 1
    assert not any("are the answer" in note for note in one.get("notes") or []), one
