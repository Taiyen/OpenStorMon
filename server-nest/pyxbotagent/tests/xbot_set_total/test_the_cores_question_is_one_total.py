"""The cores question is one number added up by the tool over every host once, never by the model."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.tools.measure import SET_TOTAL_OFFER

from .conftest import GIB, esxi_hosts

CORES = "hw_numCpuCores"
QUESTION = "How many CPU cores are in VMware ESXi servers?"
SCOPE = {"scope": {"platform": "vmware", "kind": "esxi"}}
#: The set total names the property by NG's label.
WHOLE = "Cores across 12 VMware ESXis: total 480 (12 of 12 have a value)."


def _forty_each(estate) -> None:
    estate.definitions().configuration(CORES, {host["item_id"]: 40 for host in esxi_hosts()})


def _read(total: str | None = "sum", name: str = CORES) -> dict[str, Any]:
    args: dict[str, Any] = {"subject": SCOPE, "properties": [name]}
    if total is not None:
        args["set_aggregate"] = total
    return tool_calls(("read_properties", args))


def _compose(*claims: dict[str, Any], language: str = "en") -> dict[str, Any]:
    return tool_calls(("compose_answer", {"claims": list(claims), "asked": [{"form": "which", "about": ["s_1"]}],
                                          "language": language}))


#: What the model sends when asked once more to cover the 'which' it restated the question as.
PUT_RIGHT = tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_1"]}],
                                           "asked": [{"form": "which", "about": ["s_1"]}], "language": "en"}))


def _refused(message: dict[str, Any]) -> list[str]:
    return [step["summary"] for step in message["trace"] if step["kind"] == "tool" and not step["ok"]]


# the model drafts a property of the set; the prompt's shape for a set total is a value without row
@pytest.mark.parametrize("draft, rows", [({"kind": "property", "result_refs": ["r_1"], "property": "p_1"}, 12),
                                         ({"kind": "value", "result_refs": ["r_1"]}, None)])
def test_the_cores_of_every_esxi_host_are_said_as_one_total(ask, estate, draft, rows):
    _forty_each(estate)
    message, _model = ask(QUESTION, [_read(), _compose(draft), PUT_RIGHT])

    assert not _refused(message)
    total = message["claims"][0]
    assert total["kind"] == "value" and total["verification"]["passed"]
    assert total["text"] == WHOLE
    assert total["value"]["number"] == 480 and total["values_mode"] == "sum"
    first = message["blocks"][0]
    assert first["type"] == "value" and first["config"]["value"]["number"] == 480
    assert first["fallback_text"] == WHOLE and first["title"] == "Total of Cores"
    # a property draft keeps the hosts it was added up from below the total, as the evidence
    tables = [len(block["config"]["rows_inline"]) for block in message["blocks"] if block["type"] == "table"]
    assert tables == ([rows] if rows else [])


def test_the_tool_adds_each_host_once_and_says_how_many_carry_the_value(bench, estate):
    _forty_each(estate)
    outcome = bench.run("read_properties", {"subject": SCOPE, "properties": [CORES], "set_aggregate": "sum"},
                        sentence=QUESTION)
    assert outcome.ok, outcome.to_json()
    held = outcome.answer.summary["set"]
    assert (held["value"], held["items_count"], held["without_value"], held["complete"]) == (480, 12, 0, True)
    assert outcome.answer.extras["set_value"]["number"] == 480


def test_counterexample_a_read_without_a_total_is_offered_one_and_the_answer_adds_nothing_up(ask, estate):
    _forty_each(estate)
    message, model = ask(QUESTION, [_read(None), _compose({"kind": "property", "result_refs": ["r_1"],
                                                               "property": "p_1"}), PUT_RIGHT])
    # the model reads that a total can be asked for; the composer never adds the rows up on its own
    assert SET_TOTAL_OFFER in json.loads(model.requests[1]["messages"][-1]["content"])["summary"]["set_total"]
    assert [claim["kind"] for claim in message["claims"]] == ["property"]
    assert "480" not in message["claims"][0]["text"]


def test_a_set_total_is_said_once_when_both_drafts_rest_on_it(ask, estate):
    _forty_each(estate)
    message, _model = ask(QUESTION, [_read(), _compose({"kind": "value", "result_refs": ["r_1"]},
                                                       {"kind": "property", "result_refs": ["r_1"],
                                                        "property": "p_1"}), PUT_RIGHT])
    said = [claim["text"] for claim in message["claims"] if claim["kind"] == "value"]
    assert said == [WHOLE]


def test_the_memory_of_a_platforms_hosts_is_added_up_in_ngs_unit(ask, estate):
    estate.definitions().configuration("host_memorySize_gb", {host["item_id"]: 256 * GIB for host in esxi_hosts()},
                                       unit="bytes")
    message, _model = ask("How much memory do the VMware ESXi hosts have in total?",
                          [_read(name="host_memorySize_gb"), _compose({"kind": "value", "result_refs": ["r_1"]}),
                           PUT_RIGHT])
    total = message["claims"][0]
    assert total["value"]["number"] == 12 * 256 * GIB and total["value"]["unit"] == "B"
    assert total["text"] == "Memory total across 12 VMware ESXis: total 3 TiB (12 of 12 have a value)."
