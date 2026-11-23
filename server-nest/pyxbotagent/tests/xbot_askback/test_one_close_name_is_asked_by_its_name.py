"""When nothing wears the name the person wrote and one object wears a name close to it, the answer asks "Did you
mean <that object>?", naming it by NG's labels of its kind and platform, instead of a list of one. It is still only
asked, never decided, and one click on it answers the question the person asked. Several close names stay one
question with a list. Every name is made up."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core import schemas

COMPELLENT = ("cmp-1", "compellent01", "compellent", "device")
COMMVAULT = ("cv-1", "ComvaultTestx", "commvault", "device")
# (the name asked, the one close to it, the sentence, what the question names it by)
TYPOS = [("compelent01", COMPELLENT, "What is compelent01?", "compellent01 (Device, Dell Compellent)"),
         ("CommvaultTestx", COMMVAULT, "How is CommvaultTestx doing?", "ComvaultTestx (Device, Commvault)")]


def _questions(message: dict[str, Any]) -> list[dict[str, Any]]:
    return [one for one in message["claims"] if one["kind"] == "question"]


def _drafts_of_typo_1(result_ref: str, object_ref: str) -> list[dict[str, Any]]:
    """What the model drafted in typo-1: the absence, and a question of its own over the close name."""
    return [{"kind": "absence", "result_refs": [result_ref]},
            {"kind": "question", "result_refs": [result_ref], "question": {
                "text": "Did you mean compellent01?", "why": "near_name", "allow_free_text": True,
                "options": [{"object_ref": object_ref}]}}]


@pytest.mark.parametrize("asked, close, sentence, named", TYPOS)
def test_the_one_close_name_is_asked_about_by_its_name_and_labels(ask, estate, store, ctx, asked, close, sentence,
                                                                   named):
    estate.near(asked, estate.row(*close))
    message, _model = ask(sentence, [
        tool_calls(("search_objects", {"query": asked})),
        tool_calls(("compose_answer", {"claims": _drafts_of_typo_1("r_1", "o_1"), "language": "en"}))])
    assert not schemas.errors(message, "message")
    absence = message["claims"][0]
    assert absence["kind"] == "absence"
    assert absence["text"] == f'No object named "{asked}" was found in this installation.'
    [question] = _questions(message)
    assert question["why"] == "near_name"
    assert question["question"] == f"Did you mean {named}?"
    [option] = question["options"]
    assert option["object_ref"] == "o_1" and option["label"].startswith(close[1])
    # still only offered: nothing about it was read or decided
    assert store.get_object_ref(ctx, "o_1").status == "candidate"
    block = next(one for one in message["blocks"] if one["type"] == "question")
    assert block["config"]["question"] == f"Did you mean {named}?"


def test_the_absence_alone_asks_about_the_one_close_name_the_same_way(ask, estate):
    # the model drafted only the absence
    estate.near("CommvaultTestx", estate.row(*COMMVAULT))
    message, _model = ask("How is CommvaultTestx doing?", [
        tool_calls(("search_objects", {"query": "CommvaultTestx"})),
        tool_calls(("compose_answer", {"claims": [{"kind": "absence", "result_refs": ["r_1"]}], "language": "en"}))])
    [question] = _questions(message)
    assert question["question"] == "Did you mean ComvaultTestx (Device, Commvault)?"


def test_a_draft_about_the_close_name_says_first_what_nothing_is_named(ask, estate):
    estate.near("compelent01", estate.row(*COMPELLENT))
    message, _model = ask("What is compelent01?", [
        tool_calls(("search_objects", {"query": "compelent01"})),
        tool_calls(("compose_answer", {"claims": [{"kind": "absence", "result_refs": ["r_1"], "subject": {
            "object_refs": ["o_1"], "selection_ref": None}}], "language": "en"}))])
    [question] = message["claims"]
    assert question["question"] == ('No object is named "compelent01". Did you mean compellent01 (Device, Dell '
                                    'Compellent)?')


def test_counterexample_one_click_on_the_close_name_answers_the_question_asked(ask, estate, fake_ng, store, ctx):
    estate.near("compelent01", estate.row(*COMPELLENT))
    first, _model = ask("What is compelent01?", [
        tool_calls(("search_objects", {"query": "compelent01"})),
        tool_calls(("compose_answer", {"claims": _drafts_of_typo_1("r_1", "o_1"), "language": "en"}))])
    [question] = _questions(first)
    fake_ng.add("GET", "architecture/relations/cmp-1", params={"direction": "parents"},
                response={"direction": "parents", "items": []})
    _second, model = ask("", [
        tool_calls(("relations", {"object_ref": "o_1", "direction": "parents"})),
        *[tool_calls(("compose_answer", {"claims": [{"kind": "unavailable", "result_refs": [],
                                                     "unavailable_reason": "unsupported"}], "language": "en"}))] * 2],
        answer_to={"question_id": question["question_id"], "option_id": question["options"][0]["id"]})
    held = store.get_object_ref(ctx, "o_1")
    assert held.status == "confirmed" and held.verified_by == "user_pick"
    # the read about it went through: nothing was refused as still to be asked
    told = json.loads(model.requests[1]["messages"][-1]["content"])
    assert told["tool"] == "relations" and "error" not in told and told["summary"]["of"]["ref"] == "o_1"


def test_counterexample_several_close_names_stay_one_question_with_a_list(ask, estate):
    row = estate.row
    switches = [row("sw-a", "Switch01", "vmware", "esxi", parent="FgT1", parent_id="fgt-1"),
                row("sw-b", "Switch03", "vmware", "esxi", parent="FgT1", parent_id="fgt-1")]
    estate.near("Switch02", *switches)
    message, _model = ask("How is Switch02?", [
        tool_calls(("search_objects", {"query": "Switch02"})),
        tool_calls(("compose_answer", {"claims": [{"kind": "absence", "result_refs": ["r_1"]}], "language": "en"}))])
    [question] = _questions(message)
    assert question["question"] == "Did you mean one of these?" and len(question["options"]) == 2
