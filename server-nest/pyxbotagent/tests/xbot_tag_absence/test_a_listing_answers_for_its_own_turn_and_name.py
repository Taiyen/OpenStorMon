"""A listing says whether a thing of a name is there only in the turn it was read, and only for the name asked."""

from __future__ import annotations

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.testing.shown import shown
from pyxbotagent.compose.base import SeenRefusal
from pyxbotagent.core import schemas
from pyxbotagent.tools import relations

from .test_a_name_no_listed_thing_wears_is_said_absent import (GOLD_SAID, TAGS, WHICH, YES_NO, _compose, _retried,
                                                                _tags)

GOLD = {"tag_id": "t-9", "label": "gold", "category": None}
TEST1CG_SAID = "XorMon lists the tag 'Test1CG'."


def _said(message) -> list[str]:
    assert not schemas.errors(message, "message")
    return [claim["text"] for claim in message["claims"] if claim["verification"]["passed"]]


def _test1cg_found(turn) -> None:
    first, _ = turn("Is there a tag called Test1CG?", [
        tool_calls(("tags", {"op": "list", "tag": "Test1CG"})),
        _compose({"kind": "existence", "result_refs": ["r_1"], "row": {"position": 1}}, asked=YES_NO)])
    assert _said(first) == [TEST1CG_SAID]


def _gold_comes_later(world, fake_ng) -> None:
    world.registry.tool("tags")(relations.tags)
    fake_ng.add("GET", "tags", response=TAGS)
    fake_ng.add("GET", "tags", response=[*TAGS, GOLD])
    fake_ng.add("GET", "tags/t-9/items", response={**GOLD, "items": []})


def _six_tags_listed(turn) -> None:
    first, _ = turn("Which tags are there?", [
        tool_calls(("tags", {"op": "list"})), _compose({"kind": "count", "result_refs": ["r_1"]}, asked=WHICH)])
    assert _said(first) == ["6 tags."]


@pytest.mark.parametrize("asked", [YES_NO, WHICH])
def test_a_follow_up_over_a_listing_read_for_another_name_never_says_that_name(turn, world, fake_ng, asked):
    _tags(world, fake_ng)
    _test1cg_found(turn)
    draft = {"kind": "existence", "result_refs": ["r_1"]}
    second, adapter = turn("And gold?", [tool_calls(("tags", {"op": "items", "tag": "gold"})),
                                         _compose(draft, asked=asked), _compose(draft, asked=asked)])
    assert "r_1 was read for 'Test1CG' in an earlier turn, not 'gold'" in _retried(adapter)
    assert not _said(second), _said(second)


def test_a_listing_read_for_another_name_in_the_same_turn_never_says_that_name(turn, world, fake_ng):
    _tags(world, fake_ng)
    draft = {"kind": "existence", "result_refs": ["r_1"]}
    message, adapter = turn("Is there a tag called gold?", [
        tool_calls(("tags", {"op": "list", "tag": "Test1CG"})), tool_calls(("tags", {"op": "items", "tag": "gold"})),
        _compose(draft, asked=YES_NO), _compose(draft, asked=YES_NO)])
    assert "r_1 was read for 'Test1CG', not 'gold'" in _retried(adapter)
    assert "read tags op list in this turn with no tag" in _retried(adapter)
    assert not _said(message), _said(message)


@pytest.mark.parametrize("earlier", [True, False])
def test_the_whole_listing_read_again_answers_the_other_name(turn, world, fake_ng, earlier):
    _tags(world, fake_ng)
    if earlier:
        _test1cg_found(turn)
    steps = [] if earlier else [tool_calls(("tags", {"op": "list", "tag": "Test1CG"}))]
    message, _ = turn("And gold?" if earlier else "Is there a tag called gold?", [
        *steps, tool_calls(("tags", {"op": "items", "tag": "gold"})),
        _compose({"kind": "existence", "result_refs": ["r_1"]}, asked=YES_NO),
        tool_calls(("tags", {"op": "list"})),
        _compose({"kind": "absence", "result_refs": ["r_2"]}, asked=YES_NO)])
    assert _said(message) == shown([GOLD_SAID])


def test_a_listing_read_for_the_name_looked_up_again_still_answers_it(turn, world, fake_ng):
    _tags(world, fake_ng)
    message, _ = turn("Is there a tag called gold?", [
        tool_calls(("tags", {"op": "list", "tag": "gold"})), tool_calls(("tags", {"op": "items", "tag": "Gold"})),
        _compose({"kind": "absence", "result_refs": ["r_1"]}, asked=YES_NO)])
    assert _said(message) == shown([GOLD_SAID])


@pytest.mark.parametrize("kind", ["absence", "none_passed"])
def test_a_name_found_in_this_turn_is_never_said_absent_over_an_earlier_listing(turn, world, fake_ng, kind):
    _gold_comes_later(world, fake_ng)
    _six_tags_listed(turn)
    draft = {"kind": kind, "result_refs": ["r_1"]}
    second, adapter = turn("Is there a tag called gold?", [
        tool_calls(("tags", {"op": "items", "tag": "gold"})), _compose(draft, asked=YES_NO),
        _compose(draft, asked=YES_NO)])
    assert "r_1 was read in an earlier turn" in _retried(adapter)
    assert not any("no tag named" in text for text in _said(second)), _said(second)


def test_the_listing_read_again_says_the_found_name_is_there(turn, world, fake_ng):
    _gold_comes_later(world, fake_ng)
    _six_tags_listed(turn)
    second, _ = turn("Is there a tag called gold?", [
        tool_calls(("tags", {"op": "items", "tag": "gold"})),
        _compose({"kind": "absence", "result_refs": ["r_1"]}, asked=YES_NO),
        tool_calls(("tags", {"op": "list"})),
        _compose({"kind": "existence", "result_refs": ["r_3"]}, asked=YES_NO)])
    assert _said(second) == ["XorMon lists the tag 'gold'."]


def test_an_earlier_listing_without_a_look_up_is_read_again_before_any_absence(turn, world, fake_ng):
    _tags(world, fake_ng)
    _six_tags_listed(turn)
    draft = {"kind": "absence", "result_refs": ["r_1"]}
    second, adapter = turn("Is there a tag called gold?", [_compose(draft, asked=YES_NO),
                                                           _compose(draft, asked=YES_NO)])
    assert "read tags op list in this turn with no tag and draft over that read, with the name looked up" in (
        _retried(adapter))
    assert not any("no tag named" in text for text in _said(second)), _said(second)


@pytest.mark.parametrize("asked", [WHICH, None, YES_NO])
def test_an_existence_over_an_earlier_one_row_listing_never_says_its_row(turn, world, fake_ng, asked):
    _tags(world, fake_ng, TAGS[1:2])
    first, _ = turn("Which tags are there?", [
        tool_calls(("tags", {"op": "list"})), _compose({"kind": "count", "result_refs": ["r_1"]}, asked=WHICH)])
    assert _said(first) == ["1 tag."]
    body = {"claims": [{"kind": "existence", "result_refs": ["r_1"]}], "language": "en",
            **({"asked": asked} if asked else {})}
    second, adapter = turn("Is there a tag called gold?", [tool_calls(("compose_answer", body)),
                                                           tool_calls(("compose_answer", body))])
    assert TEST1CG_SAID not in _said(second)
    assert not any(claim["kind"] == "existence" for claim in second["claims"])
    if asked == YES_NO:
        assert "r_1 was read in an earlier turn" in _retried(adapter)


def test_a_name_a_look_up_found_is_never_said_absent_over_a_listing_that_misses_it(turn, world, fake_ng):
    _gold_comes_later(world, fake_ng)
    draft = {"kind": "absence", "result_refs": ["r_1"]}
    message, adapter = turn("Is there a tag called gold?", [
        tool_calls(("tags", {"op": "list"})), tool_calls(("tags", {"op": "items", "tag": "gold"})),
        _compose(draft, asked=YES_NO), _compose(draft, asked=YES_NO)])
    assert "r_2 found the tag 'gold' in this turn" in _retried(adapter)
    assert not any("no tag named" in text for text in _said(message)), _said(message)


def test_a_yes_no_existence_naming_nothing_is_told_it_may_be_a_count(turn, world, fake_ng):
    _tags(world, fake_ng)
    message, adapter = turn("Are there any tags?", [
        tool_calls(("tags", {"op": "list"})),
        _compose({"kind": "existence", "result_refs": ["r_1"]}, asked=YES_NO),
        _compose({"kind": "count", "result_refs": ["r_1"]}, asked=YES_NO)])
    assert "if it asks whether there are any, draft a count over r_1" in _retried(adapter)
    assert _said(message) == ["6 tags."]


def test_an_existence_over_names_found_and_missing_is_told_which_row_or_absence(turn, world, fake_ng):
    _tags(world, fake_ng)
    fake_ng.add("GET", "tags/t-1/items", response={**TAGS[1], "items": []})
    draft = {"kind": "existence", "result_refs": ["r_1"]}
    message, adapter = turn("Are there tags called Test1CG and gold?", [
        tool_calls(("tags", {"op": "list"})), tool_calls(("tags", {"op": "items", "tag": "Test1CG"})),
        tool_calls(("tags", {"op": "items", "tag": "gold"})), _compose(draft, asked=YES_NO),
        _compose(draft, asked=YES_NO)])
    assert ("point at the row meant: 'Test1CG' (row 1); an absence over r_1 says no row is named 'gold'"
            in _retried(adapter))
    assert not _said(message), _said(message)


@pytest.mark.parametrize("looked_up", [False, True])
def test_a_follow_up_pointing_at_a_row_of_an_earlier_listing_is_that_row(turn, world, fake_ng, looked_up):
    _tags(world, fake_ng)
    fake_ng.add("GET", "tags/t-1/items", response={**TAGS[1], "items": []})
    _six_tags_listed(turn)
    steps = [tool_calls(("tags", {"op": "items", "tag": "Test1CG"}))] if looked_up else []
    second, _ = turn("And the second one?", [
        *steps, _compose({"kind": "existence", "result_refs": ["r_1"], "row": {"position": 1}}, asked=YES_NO)])
    assert _said(second) == [TEST1CG_SAID]


@pytest.mark.parametrize("ids, offered", [(["t-1", "t-2"], True), (["t-3", "t-4"], False)])
def test_a_question_over_names_like_the_one_refused_offers_only_those(bench, ids, offered):
    like = [{"tag_id": "t-1", "name": "Test1CG", "category": None},
            {"tag_id": "t-2", "name": "test1", "category": None}]
    refused = SeenRefusal.of("tags", "unknown_item", "No tag named 'Test1C' is visible to you.",
                             detail={"asked": "Test1C", "like": like})
    message = bench.compose({"kind": "question", "result_refs": [], "question": {
        "text": "Which one?", "options": [{"value": one} for one in ids], "why": "near_name",
        "allow_free_text": True}}, refusals=(refused,))
    [claim] = message["claims"]
    assert claim["verification"]["passed"] is offered
    if offered:
        assert [one["label"] for one in claim["options"]] == ["Test1CG", "test1"]
