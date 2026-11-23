"""A row picked from a listing, or the one row of a narrowed listing, is never said as a name nobody looked up."""

from __future__ import annotations

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.testing.shown import shown
from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.core import schemas
from pyxbotagent.testing import turn_world
from pyxbotagent.tools import identity, relations

from .test_a_name_no_listed_thing_wears_is_said_absent import GOLD_SAID, TAGS, WHICH, YES_NO, _compose, _retried, _tags

TIERED = [{"tag_id": "t-1", "label": "Test1CG", "category": "tier"},
          {"tag_id": "t-2", "label": "Other", "category": "zone"},
          {"tag_id": "t-3", "label": "Third", "category": "zone"}]
GROUPS = [{"custom_group_id": "g-1", "label": "CG_Cloud", "class": None, "hw_type": None, "subsystem": None},
          {"custom_group_id": "g-2", "label": "CG1", "class": "virtualization", "hw_type": "hyperv",
           "subsystem": "vm"},
          {"custom_group_id": "g-3", "label": "CG_LAN", "class": None, "hw_type": None, "subsystem": None}]
REPORTS = [{"report_id": "rp-1", "label": "Weekly CPU", "schedule": "weekly"},
           {"report_id": "rp-2", "label": "Monthly storage", "schedule": "monthly"}]
NARROWED_BY_CATEGORY = ("no row of r_1 is named 'gold', the name looked up in this turn, and r_1 lists only the tags "
                        "narrowed by category, so it does not say that none is: draft an absence over tags op list "
                        "read again in this turn with no category")


@pytest.fixture
def ng_definitions(fake_ng, clock):
    """The stand-in world's platforms, so a listing of custom groups can be narrowed by one."""
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    turn_world.record_definitions(fake_ng)
    yield cache
    identity.use_metadata_cache(None)


def _said(message) -> list[str]:
    assert not schemas.errors(message, "message")
    return [claim["text"] for claim in message["claims"] if claim["verification"]["passed"]]


def _tiered(world, fake_ng) -> None:
    world.registry.tool("tags")(relations.tags)
    fake_ng.add("GET", "tags", response=TIERED)


def _groups(world, fake_ng) -> None:
    world.registry.tool("custom_groups")(relations.custom_groups)
    fake_ng.add("GET", "custom_groups", response=GROUPS)


def _reports(world, fake_ng) -> None:
    world.registry.tool("reports")(relations.reports)
    fake_ng.add("GET", "reports", response=REPORTS)
    fake_ng.add("GET", "reports", params={"schedule": "weekly"}, response=REPORTS[:1])


def _body(asked, **extra):
    return {"claims": [{"kind": "existence", "result_refs": ["r_1"], **extra}], "language": "en",
            **({"asked": asked} if asked else {})}


@pytest.mark.parametrize("pick, at, name", [("first", 0, "LukasMorphs"), ("oldest", 0, "LukasMorphs"),
                                            ("last", 5, "Tag_03"), ("newest", 5, "Tag_03")])
@pytest.mark.parametrize("asked", [YES_NO, WHICH])
def test_a_row_picked_after_the_name_was_looked_up_is_never_that_name(turn, world, fake_ng, pick, at, name, asked):
    _tags(world, fake_ng)
    draft = {"kind": "existence", "result_refs": ["r_1"], "row": {"pick": pick}}
    message, adapter = turn("Is there a tag called gold?", [
        tool_calls(("tags", {"op": "list"})), tool_calls(("tags", {"op": "items", "tag": "gold"})),
        _compose(draft, asked=asked), _compose(draft, asked=asked)])
    assert f"row {at} of r_1 is {name!r}, not 'gold', the name looked up in this turn" in _retried(adapter)
    assert "draft an absence over r_1 when no row wears it" in _retried(adapter)
    assert not _said(message), _said(message)


def test_a_picked_row_put_right_is_the_no(turn, world, fake_ng):
    _tags(world, fake_ng)
    message, _ = turn("Is there a tag called gold?", [
        tool_calls(("tags", {"op": "list"})), tool_calls(("tags", {"op": "items", "tag": "gold"})),
        _compose({"kind": "existence", "result_refs": ["r_1"], "row": {"pick": "first"}}, asked=YES_NO),
        _compose({"kind": "absence", "result_refs": ["r_1"]}, asked=YES_NO)])
    assert _said(message) == shown([GOLD_SAID])


@pytest.mark.parametrize("looked_up", [True, False])
def test_a_picked_row_is_that_row_when_it_wears_the_name_or_none_was_looked_up(turn, world, fake_ng, looked_up):
    _tags(world, fake_ng)
    fake_ng.add("GET", "tags/t-0/items", response={**TAGS[0], "items": []})
    steps = [tool_calls(("tags", {"op": "items", "tag": "LukasMorphs"}))] if looked_up else []
    message, _ = turn("Is the first tag LukasMorphs?", [
        tool_calls(("tags", {"op": "list"})), *steps,
        _compose({"kind": "existence", "result_refs": ["r_1"], "row": {"pick": "first"}}, asked=YES_NO)])
    assert _said(message) == ["XorMon lists the tag 'LukasMorphs'."]


def test_a_row_of_a_listing_read_for_another_name_than_the_one_looked_up_is_not_the_answer(turn, world, fake_ng):
    _tags(world, fake_ng)
    draft = {"kind": "existence", "result_refs": ["r_1"], "row": {"position": 1}}
    message, adapter = turn("Is there a tag called gold?", [
        tool_calls(("tags", {"op": "list", "tag": "Test1CG"})), tool_calls(("tags", {"op": "items", "tag": "gold"})),
        _compose(draft, asked=YES_NO), _compose(draft, asked=YES_NO)])
    assert "row 1 of r_1 is 'Test1CG', not 'gold'" in _retried(adapter)
    assert "draft an absence over tags op list read again in this turn with no tag when no row wears it" in (
        _retried(adapter))
    assert not _said(message), _said(message)


def test_a_row_of_a_name_looked_up_beside_another_is_that_row(turn, world, fake_ng):
    _tags(world, fake_ng)
    fake_ng.add("GET", "tags/t-1/items", response={**TAGS[1], "items": []})
    message, _ = turn("Are there tags called Test1CG and gold?", [
        tool_calls(("tags", {"op": "list", "tag": "Test1CG"})), tool_calls(("tags", {"op": "items", "tag": "Test1CG"})),
        tool_calls(("tags", {"op": "items", "tag": "gold"})),
        _compose({"kind": "existence", "result_refs": ["r_1"], "row": {"position": 1}}, asked=YES_NO)])
    assert _said(message) == ["XorMon lists the tag 'Test1CG'."]


@pytest.mark.parametrize("asked", [WHICH, None, YES_NO])
def test_the_one_tag_of_a_category_is_never_the_name_looked_up(turn, world, fake_ng, asked):
    _tiered(world, fake_ng)
    body = _body(asked, entity_kind="tag")
    message, adapter = turn("Is there a tag called gold in the category tier?", [
        tool_calls(("tags", {"op": "list", "category": "tier"})), tool_calls(("tags", {"op": "items", "tag": "gold"})),
        tool_calls(("compose_answer", body)), tool_calls(("compose_answer", body))])
    assert NARROWED_BY_CATEGORY in _retried(adapter)
    assert not _said(message), _said(message)


def test_the_tags_read_again_without_the_category_say_the_no(turn, world, fake_ng):
    _tiered(world, fake_ng)
    message, _ = turn("Is there a tag called gold in the category tier?", [
        tool_calls(("tags", {"op": "list", "category": "tier"})), tool_calls(("tags", {"op": "items", "tag": "gold"})),
        tool_calls(("compose_answer", _body(WHICH))), tool_calls(("tags", {"op": "list"})),
        _compose({"kind": "absence", "result_refs": ["r_2"]}, asked=YES_NO)])
    assert _said(message) == ['XorMon shows you no tag named "gold". It lists 3 tags: Test1CG, Other and Third.']


@pytest.mark.parametrize("asked", [WHICH, None])
def test_a_set_question_over_the_one_tag_of_a_category_gets_the_listing(turn, world, fake_ng, asked):
    _tiered(world, fake_ng)
    body = _body(asked)
    message, _ = turn("Which tags are in the category tier?", [
        tool_calls(("tags", {"op": "list", "category": "tier"})), tool_calls(("compose_answer", body)),
        tool_calls(("compose_answer", body))])
    assert _said(message) == ["1 tag."]
    assert not any(claim["kind"] == "existence" for claim in message["claims"])


def test_a_yes_no_over_the_one_tag_of_a_category_is_sent_to_look_the_name_up(turn, world, fake_ng):
    _tiered(world, fake_ng)
    message, adapter = turn("Is there a tag called gold in the category tier?", [
        tool_calls(("tags", {"op": "list", "category": "tier"})), tool_calls(("compose_answer", _body(YES_NO))),
        tool_calls(("compose_answer", _body(YES_NO)))])
    assert ("look the name up (tags op items with tag as the person wrote it) and draft over tags op list read again "
            "in this turn with no category") in _retried(adapter)
    assert not _said(message), _said(message)


@pytest.mark.parametrize("name, tag_id, said", [("Test1CG", "t-1", "XorMon lists the tag 'Test1CG' (Category: tier)."),
                                                ("Third", "t-3", "XorMon lists the tag 'Third' (Category: zone).")])
def test_the_tag_of_a_category_looked_up_by_its_name_is_there(turn, world, fake_ng, name, tag_id, said):
    _tiered(world, fake_ng)
    category = next(one["category"] for one in TIERED if one["tag_id"] == tag_id)
    fake_ng.add("GET", f"tags/{tag_id}/items", response={"items": []})
    message, _ = turn(f"Is there a tag called {name} in the category {category}?", [
        tool_calls(("tags", {"op": "list", "category": category})), tool_calls(("tags", {"op": "items", "tag": name})),
        tool_calls(("compose_answer", _body(YES_NO))), tool_calls(("compose_answer", _body(YES_NO)))])
    assert _said(message) == [said]


@pytest.mark.parametrize("tool, narrowed, key, noun", [
    ("custom_groups", {"platform": "hyperv"}, "group", "custom groups"),
    ("reports", {"schedule": "weekly"}, "report", "reports")])
@pytest.mark.parametrize("asked", [WHICH, None])
def test_the_one_group_or_report_of_a_narrowed_listing_is_never_the_name_looked_up(turn, world, fake_ng, tool,
                                                                                    narrowed, key, noun, asked):
    _groups(world, fake_ng)
    _reports(world, fake_ng)
    [by] = narrowed
    body = _body(asked)
    message, adapter = turn(f"Is there a {key} called gold?", [
        tool_calls((tool, {"op": "list", **narrowed})), tool_calls((tool, {"op": "detail", key: "gold"})),
        tool_calls(("compose_answer", body)), tool_calls(("compose_answer", body))])
    assert (f"no row of r_1 is named 'gold', the name looked up in this turn, and r_1 lists only the {noun} narrowed "
            f"by {by}, so it does not say that none is: draft an absence over {tool} op list read again in this turn "
            f"with no {by}") in _retried(adapter)
    assert not _said(message), _said(message)


@pytest.mark.parametrize("asked", [WHICH, None])
def test_the_one_custom_group_of_a_platform_without_a_look_up_is_the_listing(turn, world, fake_ng, asked):
    _groups(world, fake_ng)
    body = _body(asked)
    message, _ = turn("Is there a Hyper-V custom group called gold?", [
        tool_calls(("custom_groups", {"op": "list", "platform": "hyperv"})),
        tool_calls(("compose_answer", body)), tool_calls(("compose_answer", body))])
    assert not any(claim["kind"] == "existence" for claim in message["claims"])
    assert not any("CG1" in text for text in _said(message)), _said(message)


def test_the_custom_groups_read_again_without_the_platform_say_the_no(turn, world, fake_ng):
    _groups(world, fake_ng)
    message, _ = turn("Is there a Hyper-V custom group called gold?", [
        tool_calls(("custom_groups", {"op": "list", "platform": "hyperv"})),
        tool_calls(("custom_groups", {"op": "detail", "group": "gold"})),
        tool_calls(("compose_answer", _body(WHICH))), tool_calls(("custom_groups", {"op": "list"})),
        _compose({"kind": "absence", "result_refs": ["r_2"]}, asked=YES_NO)])
    assert _said(message) == ['XorMon shows you no custom group named "gold". It lists 3 custom groups: CG_Cloud, CG1 and '
                              "CG_LAN."]


def _tier_listed(turn) -> None:
    first, _ = turn("Which tags are in the category tier?", [
        tool_calls(("tags", {"op": "list", "category": "tier"})),
        _compose({"kind": "count", "result_refs": ["r_1"]}, asked=WHICH)])
    assert _said(first) == ["1 tag."]


@pytest.mark.parametrize("asked", [WHICH, None, YES_NO])
def test_an_earlier_tag_of_a_category_is_never_the_name_looked_up_now(turn, world, fake_ng, asked):
    _tiered(world, fake_ng)
    _tier_listed(turn)
    body = _body(asked)
    second, adapter = turn("Is there a tag called gold?", [
        tool_calls(("tags", {"op": "items", "tag": "gold"})), tool_calls(("compose_answer", body)),
        tool_calls(("compose_answer", body))])
    assert ("no row of r_1 is named 'gold', the name looked up in this turn, and r_1 was read in an earlier turn and "
            "lists only the tags narrowed by category") in _retried(adapter)
    assert not _said(second), _said(second)


@pytest.mark.parametrize("asked", [WHICH, None, YES_NO])
def test_an_earlier_tag_of_a_category_without_a_look_up_is_never_said_as_the_answer(turn, world, fake_ng, asked):
    _tiered(world, fake_ng)
    _tier_listed(turn)
    body = _body(asked)
    second, adapter = turn("Is there a tag called gold?", [tool_calls(("compose_answer", body)),
                                                           tool_calls(("compose_answer", body))])
    assert not any(claim["kind"] == "existence" for claim in second["claims"])
    assert not any("Test1CG" in text for text in _said(second)), _said(second)
    if asked == YES_NO:
        assert "r_1 was read in an earlier turn" in _retried(adapter)
        assert "read tags op list in this turn with no tag or category" in _retried(adapter)


@pytest.mark.parametrize("asked", [WHICH, None])
def test_an_earlier_whole_listing_is_read_again_for_a_name_looked_up_now(turn, world, fake_ng, asked):
    _tags(world, fake_ng)
    first, _ = turn("Which tags are there?", [
        tool_calls(("tags", {"op": "list"})), _compose({"kind": "count", "result_refs": ["r_1"]}, asked=WHICH)])
    assert _said(first) == ["6 tags."]
    second, adapter = turn("Is there a tag called gold?", [
        tool_calls(("tags", {"op": "items", "tag": "gold"})), tool_calls(("compose_answer", _body(asked))),
        tool_calls(("tags", {"op": "list"})), _compose({"kind": "absence", "result_refs": ["r_2"]}, asked=YES_NO)])
    assert ("no row of r_1 is named 'gold', the name looked up in this turn, and r_1 was read in an earlier turn, so "
            "it does not say that none is: draft an absence over tags op list read again in this turn") in (
        _retried(adapter))
    assert _said(second) == shown([GOLD_SAID])
