"""Asking for the topology of X is the person's pick of a map, so it still asks and reads none."""

from __future__ import annotations

import pytest

from pyxbotagent.adapters.scripted import tool_calls

from .conftest import ARRAY, SAN_MAP, SERVER_MAP

SHOW = f"Show me the topology of {ARRAY}."


@pytest.mark.parametrize("asked", ["", SERVER_MAP["type"]])
def test_the_topology_of_the_array_is_asked_and_no_map_is_read(run, estate, asked):
    stor = estate.array().hold("s-1")
    outcome = run("topology", {"subject": {"object_ref": stor.ref}, "type": asked}, sentence=SHOW)
    assert outcome.refusal is not None and outcome.refusal.code == "ambiguous_subject"
    assert [one["type"] for one in outcome.refusal.detail["types"]] == [SAN_MAP["type"], SERVER_MAP["type"]]
    assert estate.map_reads() == []


def test_counterexample_a_map_the_sentence_names_is_drawn(run, estate):
    stor = estate.array().hold("s-1")
    estate.ng.add("POST", "exporter/topology", body={"type": SERVER_MAP["type"], "format": "json",
                                                     "includeItemIds": True}, response=[])
    answer = run("topology", {"subject": {"object_ref": stor.ref}, "type": SERVER_MAP["type"]},
                 sentence=f"Show the {SERVER_MAP['label']} map of {ARRAY}.").answer
    assert answer is not None and answer.summary["label"] == SERVER_MAP["label"]


def test_the_topology_turn_ends_with_the_question_of_which_map(ask, estate):
    estate.array()
    message, _model = ask(SHOW, [
        tool_calls(("search_objects", {"query": ARRAY})),
        tool_calls(("topology", {"subject": {"object_ref": "o_1"}, "type": ""})),
        tool_calls(("compose_answer", {"claims": [{"kind": "question", "result_refs": [], "question": {
            "text": "", "why": "other", "allow_free_text": True,
            "options": [{"value": SAN_MAP["type"]}, {"value": SERVER_MAP["type"]}]}}], "language": "en"})),
    ])
    [block] = message["blocks"]
    assert block["type"] == "question"
    assert [one["label"] for one in block["config"]["options"]] == [SAN_MAP["label"], SERVER_MAP["label"]]
    assert estate.map_reads() == []
