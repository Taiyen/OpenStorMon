"""The maps of an object are always the person's pick, and a question of what uses it is no map to pick."""

from __future__ import annotations

import dataclasses
import json
from typing import Any

from pyxbotagent.adapters.scripted import tool_calls

MAPS = ({"type": "array-fabric", "label": "Array - Fabric"},
        {"type": "array-servers", "label": "Array - Servers"})
USING = 'Show me all VMs using capacity from storage "stor-a".'


def _array(estate):
    stor = estate.hold("s-1", "stor-a", "arrayx", "device")
    estate.maps("arrayx", *MAPS)
    return stor


def test_the_maps_of_an_object_point_a_question_of_use_to_its_relations(run, estate):
    stor = _array(estate)
    answer = run("list_topology_types", {"class": "storage", "platform": "arrayx", "object_ref": stor.ref},
                 sentence=USING).answer
    assert [one["type"] for one in answer.rows] == ["array-fabric", "array-servers"]
    assert any("relations" in note and "uses" in note for note in answer.notes), answer.notes


def test_a_map_not_named_is_still_asked_and_a_question_of_use_goes_to_relations(run, estate):
    stor = _array(estate)
    outcome = run("topology", {"subject": {"object_ref": stor.ref}, "type": "array-servers"}, sentence=USING)
    # the decision stands: a map the sentence does not name is never read for the person
    assert outcome.refusal.code == "ambiguous_subject"
    assert not any(path == "exporter/topology" for _method, path, _body in estate.ng.requests)
    step = outcome.refusal.detail["next_step"]
    assert "Ask which map is meant" in step and "relations" in step and "uses" in step


def test_a_map_the_sentence_names_is_read_as_before(run, estate):
    # the counterpart: named by its label, the map is read without asking
    stor = _array(estate)
    estate.ng.add("POST", "exporter/topology", body={"type": "array-servers", "format": "json",
                                                     "includeItemIds": True, "row_item_id": "s-1"}, response=[])
    estate.ng.add("POST", "exporter/topology", body={"type": "array-servers", "format": "json",
                                                     "includeItemIds": True}, response=[])
    outcome = run("topology", {"subject": {"object_ref": stor.ref}, "type": "array-servers"},
                  sentence="Show the Array - Servers map of stor-a")
    assert outcome.answer is not None, outcome.refusal


def _use_is_relations(said: str) -> bool:
    return "is no map to pick" in said and "relations" in said and "uses" in said


def _search_keeping_the_class(world, monkeypatch) -> None:
    """The stand-in search, its refs keeping the class of the object as the real search does."""
    spec = world.registry.get("search_objects")

    def search_objects(tctx, store, ng, args):
        answer = spec.fn(tctx, store, ng, args)
        for one in answer.refs_out.object_refs:
            held = store.get_object_ref(tctx.call, one.ref)
            store.put_object_ref(tctx.call, held.model_copy(update={"class_": "storage"}))
        return answer

    monkeypatch.setitem(world.registry._tools, "search_objects", dataclasses.replace(spec, fn=search_objects))


def test_the_lab_course_of_xbot_019_tells_the_assistant_at_both_maps_that_use_is_relations(world_estate, world, turn,
                                                                                          monkeypatch):
    # the calls of the lab trace: two searches, the map types, the map it picked, then the question of which map
    _search_keeping_the_class(world, monkeypatch)
    world_estate.maps("arrayx", *MAPS)
    told: list[dict[str, Any]] = []

    def then(step: dict[str, Any]):
        def answer(request: dict[str, Any]) -> dict[str, Any]:
            told.append(json.loads(request["messages"][-1]["content"]))
            return step
        return answer

    message, _model = turn(USING, [
        tool_calls(("search_objects", {"query": "stor-a", "name_op": "eq", "scope": {"kind": "storage"}})),
        tool_calls(("search_objects", {"query": "stor-a", "name_op": "eq"})),
        tool_calls(("list_topology_types", {"class": "storage", "platform": "arrayx", "object_ref": "o_1"})),
        then(tool_calls(("topology", {"subject": {"object_ref": "o_1"}, "type": "array-servers"}))),
        then(tool_calls(("compose_answer", {"claims": [{"kind": "question", "result_refs": [], "question": {
            "text": "Which map do you mean for stor-a?", "why": "other", "allow_free_text": False,
            "options": [{"value": "array-fabric"}, {"value": "array-servers"}]}}]}))),
    ])
    listed, refused = told
    assert any(_use_is_relations(note) for note in listed["notes"]), listed
    assert refused["error"]["code"] == "ambiguous_subject"
    assert _use_is_relations(refused["error"]["detail"]["next_step"]), refused
    # the decision stands: the map is asked for, never read unasked
    assert [block["type"] for block in message["blocks"]] == ["question"]
    assert not any(path == "exporter/topology" for _method, path, _body in world_estate.ng.requests)
