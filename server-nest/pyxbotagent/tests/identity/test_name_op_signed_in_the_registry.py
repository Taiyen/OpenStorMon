"""A name operation reaches the tool through the registry, which checks it against the signature in tools.json (the
contract, not the Python function) before the tool runs."""

from __future__ import annotations

from pyxbotagent.agent.prompt import tool_schemas
from pyxbotagent.tools import identity
from pyxbotagent.tools.registry import REGISTRY, load_tool_modules


def _prefix_rows(estate):
    return [estate.found("c-1", "SIM - vmware", "vmware", "vm"), estate.found("c-2", "SIMONE", "vmware", "vm")]


def _record_prefix(estate, name_filter):
    metadata = {"start": 0, "end": 199, "page": 0, "total": 2}
    if name_filter is not None:
        metadata["name_filter"] = name_filter
    estate.ng.add("GET", "architecture/search",
                  params={"search": "SIM", "name_op": "prefix", "limit": identity.SEARCH_READ},
                  response={"metadata": metadata, "items": _prefix_rows(estate)})


def test_starts_with_goes_through_the_registry_and_answers_the_set(estate, run):
    _record_prefix(estate, {"version": 1, "op": "prefix", "value": "SIM"})
    outcome = run("search_objects", {"query": "SIM", "name_op": "prefix"},
                  sentence="get list of containers which starts with SIM")
    assert outcome.refusal is None, outcome.refusal
    assert outcome.answer.summary["name_filter"] == {"asked": "prefix", "applied": "prefix", "confirmed": True}
    assert outcome.answer.extras["name_op_used"] == "prefix" and outcome.answer.extras["count"] == 2
    assert [call for call in estate.ng.requests if call[1] == "architecture/search"]


def test_counterexample_an_operation_outside_the_list_is_refused_before_ng_is_asked(estate, run):
    outcome = run("search_objects", {"query": "SIM", "name_op": "like"}, sentence="names like SIM")
    assert outcome.answer is None and outcome.refusal is not None
    assert outcome.refusal.code == "malformed_request"
    assert not [call for call in estate.ng.requests if call[1] == "architecture/search"]


def test_the_model_is_shown_the_operation_it_is_told_to_send():
    load_tool_modules()
    shown = {one["name"]: one for one in tool_schemas(REGISTRY, ["search_objects"])}
    parameters = shown["search_objects"]["parameters"]["properties"]
    assert parameters["name_op"]["enum"] == ["eq", "prefix", "suffix", "contains"]
