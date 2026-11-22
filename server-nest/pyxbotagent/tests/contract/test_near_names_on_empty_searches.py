"""Existing near-name candidates remain optional identities beside any verified empty name-search answer."""

from __future__ import annotations

import pytest

from pyxbotagent.core.envelope import empty_meaning


def _search(world, *, candidates=True, twins=False):
    offered = []
    if candidates:
        for number in range(2 if twins else 1):
            obj = world.obj("archive-node", f"node-{number}", status="candidate",
                            parent=f"rack-{number}" if twins else None)
            obj.origin.how = "near_name"
            obj.origin.phrase = "archve-node"
            obj.containers = []
            world.store.put_object_ref(world.ctx, obj)
            offered.append(obj)
    result = world.result("search_objects", {"rows": []}, args={"query": "archve-node"},
                          summary={"count": 0, "near_names": [{"ref": obj.ref} for obj in offered]},
                          empty=empty_meaning("search_objects"))
    return result, offered


def _question():
    return {"kind": "question", "result_refs": [], "question": {
        "text": "", "why": "missing_period", "allow_free_text": True,
        "options": [{"value": "today"}, {"value": "yesterday"}]}}


@pytest.mark.parametrize("kind", ["absence", "count"])
@pytest.mark.parametrize("twins", [False, True])
def test_empty_search_offers_existing_candidates_without_deciding_them(world, kind, twins):
    result, offered = _search(world, twins=twins)
    message = world.compose({"kind": kind, "result_refs": [result.ref]})
    result_claim, question = message["claims"]
    assert result_claim["verification"]["passed"] and result_claim["kind"] == kind
    assert question["kind"] == "question" and question["why"] == "near_name"
    assert {option["object_ref"] for option in question["options"]} == {obj.ref for obj in offered}
    assert len({option["label"] for option in question["options"]}) == len(offered)
    assert all(world.store.get_object_ref(world.ctx, obj.ref).status == "candidate" for obj in offered)
    assert result_claim["subject"]["object_refs"] == []


@pytest.mark.parametrize("kind", ["absence", "count"])
def test_empty_search_without_candidates_asks_no_question(world, kind):
    result, _ = _search(world, candidates=False)
    message = world.compose({"kind": kind, "result_refs": [result.ref]})
    [claim] = message["claims"]
    assert claim["kind"] == kind and claim["verification"]["passed"]
    assert "Similar names" not in claim["text"]


@pytest.mark.parametrize("kind", ["absence", "count"])
@pytest.mark.parametrize("question_first", [False, True])
def test_another_question_stays_and_both_nearby_identities_are_still_visible(world, kind, question_first):
    result, offered = _search(world, twins=True)
    drafts = [{"kind": kind, "result_refs": [result.ref]}]
    drafts.insert(0 if question_first else 1, _question())
    message = world.compose(*drafts)
    questions = [claim for claim in message["claims"] if claim["kind"] == "question"]
    assert len(questions) == 1 and questions[0]["why"] == "missing_period"
    claim = next(claim for claim in message["claims"] if claim["kind"] == kind)
    assert "archive-node" in claim["text"] and "rack-0" in claim["text"] and "rack-1" in claim["text"]
    assert "not confirmed" in claim["text"]
    assert claim["text"] in "\n".join(block["fallback_text"] for block in message["blocks"])
    assert all(world.store.get_object_ref(world.ctx, obj.ref).status == "candidate" for obj in offered)


@pytest.mark.parametrize("change", ["already_decided", "not_a_near_name"])
def test_a_non_candidate_or_unrelated_identity_is_never_suggested(world, change):
    result, [obj] = _search(world)
    if change == "already_decided":
        obj.status = "determined"
    else:
        obj.origin.how = "listed"
    world.store.put_object_ref(world.ctx, obj)
    message = world.compose({"kind": "count", "result_refs": [result.ref]})
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["verification"]["passed"]
    assert "archive-node" not in claim["text"]


def test_an_unusable_question_draft_cannot_crash_near_name_presentation(world):
    result, _ = _search(world)
    message = world.compose({"kind": "count", "result_refs": [result.ref]},
                            {"kind": "question", "question": ["not a question object"]})
    assert any(claim["kind"] == "question" and claim["why"] == "near_name" for claim in message["claims"])
    assert any(claim["kind"] == "unavailable" for claim in message["claims"])
