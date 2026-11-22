"""The cores question asked in Czech gets the same one total, said in Czech with every number kept."""

from __future__ import annotations

import json

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.translation import SAY_TOOL

from .conftest import esxi_hosts

CORES = "hw_numCpuCores"
READ = tool_calls(("read_properties", {"subject": {"scope": {"platform": "vmware", "kind": "esxi"}},
                                       "properties": [CORES], "set_aggregate": "sum"}))
TOTAL = "Cores across 12 VMware ESXis: total 480 (12 of 12 have a value)."
CZECH = "Cores napříč 12 VMware ESXis: celkem 480 (hodnotu má 12 z 12)."


def _translator(request: dict) -> dict:
    """A model that says the total in Czech and marks every other text as said in Czech."""
    asked = json.loads(request["messages"][-1]["content"])["texts"]
    return tool_calls((SAY_TOOL, {"texts": [CZECH if one == TOTAL else f"Česky: {one}" for one in asked]}))


@pytest.mark.parametrize("draft", [{"kind": "property", "result_refs": ["r_1"], "property": "p_1"},
                                   {"kind": "value", "result_refs": ["r_1"]}])
def test_kolik_jader_maji_esxi_is_one_total_said_in_czech(ask, estate, draft):
    estate.definitions().configuration(CORES, {host["item_id"]: 40 for host in esxi_hosts()})
    message, model = ask("Kolik jader mají ESXi?", [
        READ, tool_calls(("compose_answer", {"claims": [draft], "language": "cs"})), _translator])

    assert message["language"] == "cs"
    total = message["claims"][0]
    assert total["kind"] == "value" and total["value"]["number"] == 480 and total["values_mode"] == "sum"
    assert message["blocks"][0]["fallback_text"] == CZECH
    assert model.requests[-1]["tool_choice"] == {"name": SAY_TOOL}


def test_counterexample_a_translation_that_changes_the_total_keeps_the_english_answer(ask, estate):
    estate.definitions().configuration(CORES, {host["item_id"]: 40 for host in esxi_hosts()})

    def wrong(request: dict) -> dict:
        asked = json.loads(request["messages"][-1]["content"])["texts"]
        return tool_calls((SAY_TOOL, {"texts": [CZECH.replace("480", "40") if one == TOTAL else f"Česky: {one}"
                                                for one in asked]}))

    message, _model = ask("Kolik jader mají ESXi?", [
        READ, tool_calls(("compose_answer", {"claims": [{"kind": "value", "result_refs": ["r_1"]}],
                                             "language": "cs"})), wrong])
    assert "language" not in message
    assert message["blocks"][0]["fallback_text"] == TOTAL
