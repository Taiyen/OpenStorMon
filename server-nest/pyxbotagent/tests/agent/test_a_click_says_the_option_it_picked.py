"""A click-only turn combines the clicked option with the sentence of the question it answered, so a map click still
carries the words naming the map. Every name and id here is a placeholder."""

from __future__ import annotations

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core.envelope import RefsOut, ToolAnswer
from pyxbotagent.core.errors import Refusal
from pyxbotagent.tools import relations as rel

TYPES = [{"type": "vmware-vm-topology", "label": "VM - Storage"},
         {"type": "vmware-esxi-topology", "label": "ESXi - SAN Switch"}]
FIRST = "Show SIM - vmware topology."


def _map_tool(world):
    drawn: list[str] = []

    @world.registry.tool("topology")
    def topology(tctx, store, ng, args):
        world.sentences.append(("topology", tctx.sentence))
        chosen = next((one for one in TYPES if one["type"] == args.get("type")), None)
        # the law of the real tool: a type the person's words do not name is asked about, never drawn
        if chosen is None or not rel.type_said(tctx.sentence, chosen):
            raise Refusal("ambiguous_subject", "NG draws 2 maps for SIM - vmware, and the question does not say "
                                               "which one is meant.", detail={"types": TYPES})
        drawn.append(chosen["type"])
        return ToolAnswer(tool="topology", refs_out=RefsOut(), summary={"type": chosen["type"]}, extras={})

    return drawn


def _ask_which_map(turn):
    first, _model = turn(FIRST, [
        tool_calls(("topology", {"type": "vmware-vm-topology", "subject": {"object_ref": "o_9"}})),
        tool_calls(("compose_answer", {"claims": [{
            "kind": "question", "result_refs": [],
            "question": {"text": "Which map?", "why": "other", "allow_free_text": True,
                         "options": [{"value": "vmware-vm-topology"}, {"value": "vmware-esxi-topology"}]}}]})),
    ])
    [question] = [one for one in first["claims"] if one["kind"] == "question"]
    return question


def test_a_click_on_a_map_is_read_as_said_and_the_map_is_drawn(turn, world):
    drawn = _map_tool(world)
    question = _ask_which_map(turn)
    [option] = [one for one in question["options"] if one["label"] == "VM - Storage"]
    turn("", [
        tool_calls(("topology", {"type": "vmware-vm-topology", "subject": {"object_ref": "o_9"}})),
        tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "result_refs": [],
                                                   "unavailable_reason": "unsupported"}]})),
    ], answer_to={"question_id": question["question_id"], "option_id": option["id"]})
    assert ("topology", f"{FIRST}\nVM - Storage") in world.sentences
    assert drawn == ["vmware-vm-topology"]


def test_counterexample_the_click_names_only_the_map_picked(turn, world):
    drawn = _map_tool(world)
    question = _ask_which_map(turn)
    [option] = [one for one in question["options"] if one["label"] == "ESXi - SAN Switch"]
    turn("", [
        tool_calls(("topology", {"type": "vmware-vm-topology", "subject": {"object_ref": "o_9"}})),
        tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "result_refs": [],
                                                   "unavailable_reason": "unsupported"}]})),
    ], answer_to={"question_id": question["question_id"], "option_id": option["id"]})
    # the other map was not picked, so it is still not said and not drawn
    assert drawn == []


def test_counterexample_a_turn_with_words_of_its_own_reads_only_its_own(turn, world):
    drawn = _map_tool(world)
    _ask_which_map(turn)
    turn("show the storage map instead", [
        tool_calls(("topology", {"type": "vmware-vm-topology", "subject": {"object_ref": "o_9"}})),
        tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "result_refs": [],
                                                   "unavailable_reason": "unsupported"}]})),
    ])
    assert ("topology", "show the storage map instead") in world.sentences and drawn == []
