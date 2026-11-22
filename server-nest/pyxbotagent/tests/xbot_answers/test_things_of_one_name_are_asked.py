"""group-1: when a read finds several things of one name (two custom groups named 'test', two tags of one name), the
answer asks which one is meant, its options the ids the read listed and their labels made by code from what the read
gave. It is asked whether the model drafts the question, drafts the refusal, or never gets a draft to fit. Every name
and id is made up."""

from __future__ import annotations

import pytest

from pyxbotagent.compose import model_ended_answer
from pyxbotagent.compose.base import SeenRefusal
from pyxbotagent.tools import relations  # noqa: F401 - registers the tools

GROUPS = [{"custom_group_id": "g-5bc0", "label": "test", "class": "tape", "hw_type": "ts3500", "subsystem": "device"},
          {"custom_group_id": "g-8c48", "label": "test", "class": "backup", "hw_type": "veeam", "subsystem": "job"},
          {"custom_group_id": "g-0001", "label": "prod", "class": "tape", "hw_type": "ts3500", "subsystem": "device"}]
TAGS = [{"tag_id": "t-1", "label": "gold", "category": "tier"}, {"tag_id": "t-2", "label": "gold", "category": "sla"},
        {"tag_id": "t-3", "label": "silver", "category": "tier"}]
# (tool, what NG lists, the call, the ids the answer offers, what the question calls them)
CASES = [("custom_groups", "custom_groups", GROUPS, {"op": "members", "group": "test"}, ["g-5bc0", "g-8c48"],
          "custom group"),
         ("tags", "tags", TAGS, {"op": "items", "tag": "gold"}, ["t-1", "t-2"], "tag")]


def _refused(bench, tool, path, listed, args):
    bench.ng.add("GET", path, response=listed)
    outcome = bench.run(tool, args)
    assert outcome.refusal_code == "ambiguous_subject", outcome.to_json()
    bench.refusals = [SeenRefusal.of(tool, outcome.refusal.code, outcome.refusal.message,
                                     detail=outcome.refusal.detail)]


def _asked(part_or_claim):
    claim = part_or_claim.claim if hasattr(part_or_claim, "claim") else part_or_claim
    assert claim["kind"] == "question" and claim["verification"]["passed"], claim
    return claim


@pytest.mark.parametrize("tool, path, listed, args, ids, what", CASES)
def test_a_turn_whose_drafts_never_fit_asks_which_one(bench, tool, path, listed, args, ids, what):
    _refused(bench, tool, path, listed, args)
    composed = model_ended_answer(bench.env(), "malformed_request", "the model's drafts never fit")
    [part] = composed.parts
    claim = _asked(part)
    assert [option["value"] for option in claim["options"]] == ids
    labels = [option["label"] for option in claim["options"]]
    assert len(set(labels)) == 2 and all(label.startswith(listed[0]["label"]) for label in labels)
    assert claim["question"] == f'Several {what}s are named "{listed[0]["label"]}". Which one do you mean?'
    assert [record.question_id for record in composed.questions] == [claim["question_id"]]


@pytest.mark.parametrize("tool, path, listed, args, ids, what", CASES)
def test_a_question_drafted_with_the_ids_the_read_listed_is_asked(bench, tool, path, listed, args, ids, what):
    _refused(bench, tool, path, listed, args)
    message, _ = bench.compose({"kind": "question", "result_refs": [], "question": {
        "text": "Which one?", "options": [{"value": one} for one in ids], "why": "ambiguous_object",
        "allow_free_text": False}})
    [claim] = message["claims"]
    assert [option["value"] for option in _asked(claim)["options"]] == ids


@pytest.mark.parametrize("tool, path, listed, args, ids, what", CASES)
def test_the_refusal_drafted_as_the_answer_is_asked_instead(bench, tool, path, listed, args, ids, what):
    _refused(bench, tool, path, listed, args)
    message, _ = bench.compose({"kind": "unavailable", "unavailable_reason": "ambiguous_subject", "result_refs": [],
                                "subject": {"object_refs": [], "selection_ref": None}})
    [claim] = message["claims"]
    assert [option["value"] for option in _asked(claim)["options"]] == ids
    assert message["blocks"][0]["type"] == "question"


def test_counterexample_a_turn_without_such_a_refusal_ends_as_before(bench):
    composed = model_ended_answer(bench.env(), "malformed_request", "the model's drafts never fit")
    [part] = composed.parts
    assert part.claim["kind"] == "unavailable"


def test_counterexample_an_id_no_read_listed_is_not_offered(bench):
    message, _ = bench.compose({"kind": "question", "result_refs": [], "question": {
        "text": "Which one?", "options": [{"value": "g-5bc0"}, {"value": "g-8c48"}], "why": "ambiguous_object",
        "allow_free_text": False}})
    [claim] = message["claims"]
    assert claim["kind"] == "unavailable" and not claim["verification"]["passed"]


def test_counterexample_objects_ng_listed_for_one_name_are_never_offered_by_their_ids(bench):
    # NG's own candidates for a name are objects: they are asked about by their refs, never by an id
    bench.refusals = [SeenRefusal.of("search_objects", "ambiguous_subject", "Several objects answer to the name db01.",
                                     detail={"candidates": [
                                         {"item_id": "vm-1", "label": "db01", "parent_id": "cl-1"},
                                         {"item_id": "vm-2", "label": "db01", "parent_id": "cl-2"}]})]
    assert bench.refusals[0].candidates == ()
    composed = model_ended_answer(bench.env(), "malformed_request", "the model's drafts never fit")
    assert composed.parts[0].claim["kind"] == "unavailable"


def test_the_turn_of_group_1_asks_which_group_when_the_drafts_never_fit(turn, world, fake_ng):
    from pyxbotagent.adapters.scripted import tool_calls
    from pyxbotagent.core import schemas
    from pyxbotagent.tools.relations import custom_groups

    world.registry.tool("custom_groups")(custom_groups)
    fake_ng.add("GET", "custom_groups", response=GROUPS)
    # the model puts the group's id where only a held object's ref goes, twice
    wrong = {"kind": "question", "result_refs": [], "question": {
        "text": "Which group?", "options": [{"object_ref": "g-5bc0"}, {"object_ref": "g-8c48"}],
        "why": "ambiguous_object", "allow_free_text": False}}
    message, _ = turn("What's in the custom group test?", [
        tool_calls(("custom_groups", {"op": "members", "group": "test"})),
        tool_calls(("compose_answer", {"claims": [wrong], "language": "en"})),
        tool_calls(("compose_answer", {"claims": [wrong], "language": "en"}))])
    assert not schemas.errors(message, "message")
    [claim] = message["claims"]
    assert _asked(claim)["question"] == 'Several custom groups are named "test". Which one do you mean?'
    assert [option["value"] for option in claim["options"]] == ["g-5bc0", "g-8c48"]
    assert message["blocks"][0]["type"] == "question"
