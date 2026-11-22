"""'what changed?' over more changes than one read holds: NG's own total is the count, the table lists the first."""

from __future__ import annotations

import json

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import default_registry
from pyxbotagent.tools import identity
from pyxbotagent.testing.ng_rows import root_parent

QUESTION = "show me all vm with configuration changes during last calendar month"
VMS = {"scope": {"kind": "vm"}}
EVERY_VM = {"subsystem": "vm"}
WHICH = [{"form": "which", "about": []}]
#: What NG's own tracker counts for the VMs in August on the lab installation.
EVENTS = 98435
OBJECTS = 113
#: One read holds this many changes in these tests, so a page of NG is more than one read.
HELD = 25
ITEMS = "architecture/items"
LISTED = [("5000-029", "lnx-app-029", "vmware"), ("5000-006", "lnx-app-006", "vmware"),
          ("5000-111", "lnx-db-111", "vmware"), ("5000-222", "lnx-db-222", "vmware")]


@pytest.fixture(autouse=True)
def one_read_holds_few(monkeypatch):
    monkeypatch.setattr("pyxbotagent.tools.changes.MAX_EVENTS", HELD)


def _with_the_tool(world) -> None:
    world.registry.tool("configuration_changes")(default_registry().get("configuration_changes").fn)


def _compose(ref, **more):
    return tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": [ref], **more}],
                                          "asked": WHICH}))


def _changes(kit, count):
    return [kit.event("5000-029" if at % 2 else "5000-006", "lnx-app-029" if at % 2 else "lnx-app-006",
                      at=f"2026-08-31T21:{59 - at:02d}:09.628000Z") for at in range(count)]


def _first_page(door, kit, subject=None, *, events=EVENTS, objects=OBJECTS, **named):
    """NG's first page of the events view: more rows than one read holds, and a cursor to the rest."""
    door.answers(kit.body(subject, view="events") | named,
                 kit.answer("events", _changes(kit, HELD + 5), events=events, objects=objects, untracked=(),
                            next_cursor="page-2"))


def test_what_changed_over_more_changes_than_one_read_says_ngs_total_and_lists_the_first(door, turn, world, kit):
    _with_the_tool(world)
    door.answers(kit.body(EVERY_VM), kit.answer("objects", kit.AUGUST, events=EVENTS, objects=OBJECTS,
                                                untracked=()))
    _first_page(door, kit, EVERY_VM)
    turn(QUESTION, [tool_calls(("configuration_changes", {"subject": VMS, "period": kit.LAST_MONTH})),
                    _compose("r_1")])

    message, _ = turn("what changed?", [
        tool_calls(("configuration_changes", {"subject": VMS, "period": kit.LAST_MONTH, "view": "events"})),
        _compose("r_2"),
    ])

    claim = message["claims"][0]
    assert claim["verification"]["passed"], claim
    assert claim["count"] == EVENTS
    assert "could not answer" not in json.dumps(message)
    [table] = message["blocks"]
    assert table["type"] == "table"
    columns = [one["label"] for one in table["config"]["columns"]]
    assert {"Property", "Old value", "New value"} <= set(columns)
    # the table says it lists the newest few of NG's total, never the first rows as the whole
    assert table["title"].startswith(f"{EVENTS} recorded configuration changes, {HELD} listed")
    # the rest of NG's pages is never read for one answer
    assert [one.get("cursor") for one in door.asked()] == [None, None]


def test_counterexample_a_set_listed_only_in_part_never_gives_ngs_total_as_the_count(door, turn, world, fake_ng,
                                                                                     kit, monkeypatch):
    world.registry = default_registry()
    monkeypatch.setattr(identity, "MAX_SELECTION_ROWS", 3)
    rows = [{"item_id": item_id, "label": name, "hw_type": platform, "class": "virtualization", "subsystem": "vm",
             **root_parent()} for item_id, name, platform in LISTED]
    fake_ng.add("POST", ITEMS, body={"subject": EVERY_VM, "page": 1, "limit": 1000},
                response={"count": len(rows), "page": 1, "limit": 1000, "items": rows})
    _first_page(door, kit, events=1200, objects=2, item_ids=[item_id for item_id, _name, _platform in LISTED[:3]])

    message, _ = turn("what changed on the vms last calendar month?", [
        tool_calls(("list_objects", VMS | {"count_only": False})),
        tool_calls(("configuration_changes", {"subject": {"selection_ref": "s_1"}, "period": kit.LAST_MONTH,
                                              "view": "events"})),
        _compose("r_2", subject={"selection_ref": "s_1"}),
        # asked once to put the draft right, the model sends it again
        _compose("r_2", subject={"selection_ref": "s_1"}),
    ])

    [claim] = message["claims"]
    assert claim["kind"] == "unavailable" and claim["failed_claim_kind"] == "count"
    assert "only part of that list" in claim["text"]
    assert "1200" not in json.dumps(message["claims"])
