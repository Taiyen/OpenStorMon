"""Whether a tag, a custom group or a report of a name is there is judged by that name over the whole listing."""

from __future__ import annotations

import json

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.testing.shown import shown
from pyxbotagent.agent.translation import SAY_TOOL
from pyxbotagent.compose.base import SeenRefusal
from pyxbotagent.core import schemas
from pyxbotagent.core.language import text_slots
from pyxbotagent.core.refs import Subject
from pyxbotagent.tools import relations

NAMES = ["LukasMorphs", "Test1CG", "test1", "Tag_01", "Tag_04", "Tag_03"]
TAGS = [{"tag_id": f"t-{number}", "label": name, "category": None} for number, name in enumerate(NAMES)]
GOLD_SAID = ('NG shows you no tag named "gold". It lists 6 tags: LukasMorphs, Test1CG, test1, Tag_01, Tag_04 and '
             "Tag_03.")
WHICH = [{"form": "which", "about": []}]
YES_NO = [{"form": "yes_no", "about": []}]
MARK = "Česky: "


def _tags(world, fake_ng, tags=TAGS) -> None:
    world.registry.tool("tags")(relations.tags)
    fake_ng.add("GET", "tags", response=tags)


def _compose(*drafts, asked=WHICH, language="en"):
    return tool_calls(("compose_answer", {"claims": list(drafts), "asked": asked, "language": language}))


def _listed_tag(message) -> list[str]:
    return [claim["text"] for claim in message["claims"] if claim["kind"] == "existence"
            or "NG lists the tag" in claim["text"]]


def _retried(adapter) -> str:
    return " ".join(str(one.get("content") or "") for one in adapter.requests[-1]["messages"])


def _translator(request: dict) -> dict:
    asked = json.loads(request["messages"][-1]["content"])
    return tool_calls((SAY_TOOL, {"texts": [MARK + one for one in asked["texts"]]}))


def test_the_calls_of_the_gold_turn_are_sent_to_look_the_name_up(turn, world, fake_ng):
    _tags(world, fake_ng)
    message, adapter = turn("Is there a tag called gold?", [
        tool_calls(("tags", {"op": "list"})),
        _compose({"kind": "absence", "result_refs": ["r_1"], "subject": None}),
        _compose({"kind": "none_passed", "result_refs": ["r_1"]})])
    assert not schemas.errors(message, "message")
    assert len(adapter.requests) == 3
    assert "tags op items with tag as the person wrote it" in _retried(adapter)
    assert not _listed_tag(message) and not any(claim["verification"]["passed"] for claim in message["claims"])
    # nothing passed, so the six tags are shown as they were read
    [table] = [block for block in message["blocks"] if block["type"] == "table"]
    assert [row[0]["text"] if isinstance(row[0], dict) else row[0] for row in table["config"]["rows_inline"]] == NAMES


def test_the_gold_question_once_the_name_is_looked_up_is_no(turn, world, fake_ng):
    _tags(world, fake_ng)
    message, adapter = turn("Is there a tag called gold?", [
        tool_calls(("tags", {"op": "list"})),
        _compose({"kind": "absence", "result_refs": ["r_1"], "subject": None}),
        tool_calls(("tags", {"op": "items", "tag": "gold"})),
        _compose({"kind": "absence", "result_refs": ["r_1"], "subject": None})])
    assert not schemas.errors(message, "message")
    [claim] = message["claims"]
    assert claim["kind"] == "absence" and claim["verification"]["passed"], claim["text"]
    assert claim['text'] == shown(GOLD_SAID)
    assert claim["statement"] == 'XorMon shows you no tag named "gold".'
    assert claim["checked"]["complete"] is True and claim["source"]["result_refs"] == ["r_1"]
    assert not _listed_tag(message)


@pytest.mark.parametrize("kind", ["absence", "existence", "none_passed"])
def test_every_draft_of_there_being_none_says_the_same_no(turn, world, fake_ng, kind):
    _tags(world, fake_ng)
    message, _ = turn("Is there a tag called gold?", [
        tool_calls(("tags", {"op": "list"})), tool_calls(("tags", {"op": "items", "tag": "gold"})),
        _compose({"kind": kind, "result_refs": ["r_1"]}, asked=YES_NO)])
    [claim] = message["claims"]
    assert claim['kind'] == 'absence' and claim['verification']['passed'] and (claim['text'] == shown(GOLD_SAID))


def test_the_name_is_judged_as_ng_spells_it_case_aside(turn, world, fake_ng):
    _tags(world, fake_ng)
    fake_ng.add("GET", "tags/t-1/items", response={**TAGS[1], "items": []})
    message, _ = turn("Is there a tag called test1cg?", [
        tool_calls(("tags", {"op": "list"})), tool_calls(("tags", {"op": "items", "tag": "test1cg"})),
        _compose({"kind": "existence", "result_refs": ["r_1"], "entity_kind": "tag"}, asked=YES_NO)])
    [claim] = message["claims"]
    assert claim["kind"] == "existence" and claim["verification"]["passed"] and claim["name"] == "Test1CG"


def test_a_tag_that_is_there_is_said_there(turn, world, fake_ng):
    _tags(world, fake_ng)
    fake_ng.add("GET", "tags/t-1/items", response={**TAGS[1], "items": []})
    draft = {"kind": "existence", "result_refs": ["r_1"], "entity_kind": "tag"}
    message, adapter = turn("Is there a tag called Test1CG?", [
        tool_calls(("tags", {"op": "list"})), _compose(draft, asked=YES_NO),
        tool_calls(("tags", {"op": "items", "tag": "Test1CG"})), _compose(draft, asked=YES_NO)])
    assert not schemas.errors(message, "message")
    assert "R-ROW-FOR-TARGET" in _retried(adapter) and "tags op items" in _retried(adapter)
    [claim] = message["claims"]
    assert claim["kind"] == "existence" and claim["verification"]["passed"], claim["text"]
    assert claim["name"] == "Test1CG" and claim["text"] == "XorMon lists the tag 'Test1CG'."


def test_a_tag_looked_up_by_its_id_is_that_tag(turn, world, fake_ng):
    _tags(world, fake_ng)
    fake_ng.add("GET", "tags/t-1/items", response={**TAGS[1], "items": []})
    message, _ = turn("Is the tag t-1 there?", [
        tool_calls(("tags", {"op": "list"})), tool_calls(("tags", {"op": "items", "tag": "t-1"})),
        _compose({"kind": "absence", "result_refs": ["r_1"]}, asked=YES_NO),
        _compose({"kind": "existence", "result_refs": ["r_1"]}, asked=YES_NO)])
    # a row of the id is never said to be absent, and is the tag the existence says
    assert not any("shows you no tag" in claim["text"] for claim in message["claims"])
    [claim] = message["claims"]
    assert claim["kind"] == "existence" and claim["verification"]["passed"] and claim["name"] == "Test1CG"


def test_an_absence_of_a_name_a_row_wears_does_not_pass(turn, world, fake_ng):
    _tags(world, fake_ng)
    fake_ng.add("GET", "tags/t-1/items", response={**TAGS[1], "items": []})
    draft = {"kind": "absence", "result_refs": ["r_1"]}
    message, adapter = turn("Is there a tag called Test1CG?", [
        tool_calls(("tags", {"op": "list"})), tool_calls(("tags", {"op": "items", "tag": "Test1CG"})),
        _compose(draft, asked=YES_NO), _compose(draft, asked=YES_NO)])
    assert "R-EMPTY-STATEMENT: r_1 lists the tag named 'Test1CG' (row 1)" in _retried(adapter)
    assert not any(claim["verification"]["passed"] for claim in message["claims"])
    assert not any("shows you no tag" in claim["text"] for claim in message["claims"])


def test_a_near_name_is_asked_about_never_answered(turn, world, fake_ng):
    _tags(world, fake_ng)
    message, _ = turn("Is there a tag called Test1C?", [
        tool_calls(("tags", {"op": "list"})),
        _compose({"kind": "absence", "result_refs": ["r_1"], "subject": None}),
        tool_calls(("tags", {"op": "items", "tag": "Test1C"})),
        _compose({"kind": "absence", "result_refs": ["r_1"], "subject": None})])
    assert not schemas.errors(message, "message")
    absence, question = message["claims"]
    assert absence["kind"] == "absence" and absence["verification"]["passed"]
    assert absence["text"] == 'XorMon shows you no tag named "Test1C".'
    assert question["kind"] == "question" and question["why"] == "near_name"
    assert [one["label"] for one in question["options"]] == ["Test1CG", "test1"]
    assert [one["value"] for one in question["options"]] == ["t-1", "t-2"]
    assert not _listed_tag(message)


def test_a_czech_question_gets_the_same_no(turn, world, fake_ng):
    _tags(world, fake_ng)
    message, _ = turn("Existuje tag gold?", [
        tool_calls(("tags", {"op": "list"})),
        _compose({"kind": "absence", "result_refs": ["r_1"], "subject": None}, language="cs"),
        tool_calls(("tags", {"op": "items", "tag": "gold"})),
        _compose({"kind": "absence", "result_refs": ["r_1"], "subject": None}, language="cs"),
        _translator])
    assert message["language"] == "cs"
    [claim] = message["claims"]
    assert claim['kind'] == 'absence' and claim['verification']['passed'] and (claim['text'] == shown(GOLD_SAID))
    [block] = message["blocks"]
    assert block['fallback_text'] == shown(MARK + GOLD_SAID)
    assert all(text.startswith(MARK) for _path, text in text_slots(message))


@pytest.mark.parametrize("asked", [WHICH, None])
def test_the_one_tag_listed_is_never_the_tag_asked_about(turn, world, fake_ng, asked):
    _tags(world, fake_ng, TAGS[1:2])
    body = {"claims": [{"kind": "existence", "result_refs": ["r_1"], "entity_kind": "tag"}], "language": "en",
            **({"asked": asked} if asked else {})}
    message, _ = turn("Is there a tag called gold?", [tool_calls(("tags", {"op": "list"})),
                                                     tool_calls(("compose_answer", body)),
                                                     tool_calls(("compose_answer", body))])
    assert not schemas.errors(message, "message")
    assert not _listed_tag(message), _listed_tag(message)
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["count"] == 1 and claim["verification"]["passed"], claim["text"]


def test_the_one_tag_listed_beside_the_gold_look_up_is_no(turn, world, fake_ng):
    _tags(world, fake_ng, TAGS[1:2])
    message, _ = turn("Is there a tag called gold?", [
        tool_calls(("tags", {"op": "list"})), tool_calls(("tags", {"op": "items", "tag": "gold"})),
        _compose({"kind": "existence", "result_refs": ["r_1"], "entity_kind": "tag"})])
    [claim] = message["claims"]
    assert claim["kind"] == "absence" and claim["verification"]["passed"]
    assert claim["text"] == 'XorMon shows you no tag named "gold". It lists 1 tag: Test1CG.'


def test_a_long_listing_says_how_many_it_lists(turn, world, fake_ng):
    many = [{"tag_id": f"t-{number}", "label": f"tier{number}", "category": None} for number in range(15)]
    _tags(world, fake_ng, many)
    message, _ = turn("Is there a tag called gold?", [
        tool_calls(("tags", {"op": "list"})), tool_calls(("tags", {"op": "items", "tag": "gold"})),
        _compose({"kind": "absence", "result_refs": ["r_1"]})])
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["text"] == 'XorMon shows you no tag named "gold". It lists 15 tags.'


GROUPS = [{"custom_group_id": "g-1", "label": "Backups", "class": None, "hw_type": None, "subsystem": None},
          {"custom_group_id": "g-2", "label": "Web farm", "class": None, "hw_type": None, "subsystem": None}]
REPORTS = [{"report_id": "rp-1", "label": "Weekly CPU"}, {"report_id": "rp-2", "label": "Monthly storage"}]


@pytest.mark.parametrize("tool, path, rows, key, said", [
    ("custom_groups", "custom_groups", GROUPS, "group",
     'NG shows you no custom group named "gold". It lists 2 custom groups: Backups and Web farm.'),
    ("reports", "reports", REPORTS, "report",
     'NG shows you no report named "gold". It lists 2 reports: Weekly CPU and Monthly storage.')])
def test_groups_and_reports_are_judged_the_same_way(turn, world, fake_ng, tool, path, rows, key, said):
    world.registry.tool(tool)(getattr(relations, tool))
    fake_ng.add("GET", path, response=rows)
    message, _ = turn(f"Is there a {key} called gold?", [
        tool_calls((tool, {"op": "list"})), tool_calls((tool, {"op": "detail", key: "gold"})),
        _compose({"kind": "absence", "result_refs": ["r_1"]}, asked=YES_NO)])
    assert not schemas.errors(message, "message")
    [claim] = message["claims"]
    assert claim['kind'] == 'absence' and claim['verification']['passed'] and (claim['text'] == shown(said))


def _gold_refused() -> SeenRefusal:
    return SeenRefusal.of("tags", "unknown_item", "No tag named 'gold' is visible to you.",
                          detail={"asked": "gold", "like": []})


@pytest.mark.parametrize("refusals", [(), "gold"])
def test_a_listing_read_in_part_keeps_refusing(bench, refusals):
    rows = [{"tag_id": one["tag_id"], "name": one["label"], "category": None} for one in TAGS]
    result = bench.result("tags", rows, args={"op": "list"}, subject=Subject(), complete=False)
    message = bench.compose({"kind": "absence", "result_refs": [result.ref]},
                            refusals=(_gold_refused(),) if refusals else ())
    [claim] = message["claims"]
    assert claim["kind"] == "unavailable" and claim["verification"]["rule"] == "R-COMPLETE", claim["text"]
    assert "only part of that list" in claim["text"]


def test_a_listing_narrowed_by_a_category_is_not_every_tag(bench):
    rows = [{"tag_id": "t-9", "name": "Test1CG", "category": "tier"}]
    result = bench.result("tags", rows, args={"op": "list", "category": "tier"}, subject=Subject())
    message = bench.compose({"kind": "absence", "result_refs": [result.ref]}, refusals=(_gold_refused(),))
    [claim] = message["claims"]
    assert not claim["verification"]["passed"] and "shows you no tag" not in claim["text"], claim["text"]


def test_a_draft_pointing_at_a_row_is_still_that_row(bench):
    rows = [{"tag_id": one["tag_id"], "name": one["label"], "category": None} for one in TAGS]
    result = bench.result("tags", rows, args={"op": "list"}, subject=Subject())
    message = bench.compose({"kind": "existence", "result_refs": [result.ref], "row": {"position": 1}})
    [claim] = message["claims"]
    assert claim["kind"] == "existence" and claim["verification"]["passed"] and claim["name"] == "Test1CG"


def test_a_listing_read_for_one_name_answers_for_no_other(turn, world, fake_ng):
    world.registry.tool("custom_groups")(relations.custom_groups)
    gold = {"custom_group_id": "g-3", "label": "gold", "class": None, "hw_type": None, "subsystem": None}
    fake_ng.add("GET", "custom_groups", response=[*GROUPS, gold])
    fake_ng.add("GET", "custom_groups/g-3", response={"groups": []})
    draft = {"kind": "absence", "result_refs": ["r_1"]}
    message, _ = turn("Is there a group called gold?", [
        tool_calls(("custom_groups", {"op": "list", "group": "Backups"})),
        tool_calls(("custom_groups", {"op": "detail", "group": "gold"})),
        _compose(draft, asked=YES_NO), _compose(draft, asked=YES_NO)])
    assert not any("no custom group named" in claim["text"] for claim in message["claims"])
    assert not any(claim["verification"]["passed"] for claim in message["claims"])


def test_a_tag_listing_read_with_the_name_answers_for_it(turn, world, fake_ng):
    _tags(world, fake_ng)
    message, _ = turn("Is there a tag called gold?", [
        tool_calls(("tags", {"op": "list", "tag": "gold"})),
        _compose({"kind": "absence", "result_refs": ["r_1"]}, asked=YES_NO)])
    [claim] = message["claims"]
    assert claim['kind'] == 'absence' and claim['verification']['passed'] and (claim['text'] == shown(GOLD_SAID))


def test_a_row_of_another_name_than_the_one_looked_up_is_not_the_answer(turn, world, fake_ng):
    _tags(world, fake_ng)
    draft = {"kind": "existence", "result_refs": ["r_1"], "row": {"position": 1}}
    message, adapter = turn("Is there a tag called gold?", [
        tool_calls(("tags", {"op": "list"})), tool_calls(("tags", {"op": "items", "tag": "gold"})),
        _compose(draft), _compose(draft)])
    assert "row 1 of r_1 is 'Test1CG', not 'gold'" in _retried(adapter)
    assert not _listed_tag(message), _listed_tag(message)


def test_a_row_of_the_name_looked_up_is_that_row(turn, world, fake_ng):
    _tags(world, fake_ng)
    fake_ng.add("GET", "tags/t-1/items", response={**TAGS[1], "items": []})
    message, _ = turn("Is there a tag called Test1CG?", [
        tool_calls(("tags", {"op": "list"})), tool_calls(("tags", {"op": "items", "tag": "Test1CG"})),
        _compose({"kind": "existence", "result_refs": ["r_1"], "row": {"position": 1}}, asked=YES_NO)])
    [claim] = message["claims"]
    assert claim["kind"] == "existence" and claim["verification"]["passed"] and claim["name"] == "Test1CG"
