"""Listing the VMs first and then reading that set's changes answers with the VMs NG recorded changes for."""

from __future__ import annotations

import json

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import default_registry
from pyxbotagent.testing.ng_rows import root_parent

QUESTION = "show me all vm with configuration changes during last calendar month"
ITEMS = "architecture/items"
LISTED = [("5000-029", "lnx-app-029", "vmware"), ("5000-006", "lnx-app-006", "vmware"),
          ("5000-111", "lnx-db-111", "vmware"), ("hv-001", "win-app-001", "hyperv")]


def _listing(fake_ng) -> None:
    rows = [{"item_id": item_id, "label": name, "hw_type": platform, "class": "virtualization", "subsystem": "vm",
             **root_parent()} for item_id, name, platform in LISTED]
    fake_ng.add("POST", ITEMS, body={"subject": {"subsystem": "vm"}, "page": 1, "limit": 1000},
                response={"count": len(rows), "page": 1, "limit": 1000, "items": rows})


def _changed_of_the_set(door, kit, *, view="objects", items=None, events=1777, objects=2):
    named = kit.body(None, view=view) | {"item_ids": [item_id for item_id, _name, _platform in LISTED]}
    door.answers(named, kit.answer(view, kit.AUGUST[:2] if items is None else items, events=events, objects=objects,
                                   untracked=(("hyperv", "vm"),), scope_objects=len(LISTED)))
    return named


def test_the_set_listed_first_is_read_from_the_tracker_by_its_ids(estate, run, fake_ng, kit):
    _listing(fake_ng)
    named = _changed_of_the_set(estate, kit)

    listed = run("list_objects", {"scope": {"kind": "vm"}, "count_only": False}, sentence=QUESTION)
    selection = listed.answer.refs_out.selection_ref
    outcome = run("configuration_changes", {"subject": {"selection_ref": selection}, "period": kit.LAST_MONTH},
                  sentence=QUESTION)

    assert outcome.ok, outcome.refusal
    assert estate.asked() == [named]
    answer = outcome.answer
    assert (answer.summary["count"], answer.summary["events"], answer.summary["scope_objects"]) == (2, 1777, 4)
    # the rows keep the refs the listing gave, so a follow-up names the same objects
    held = {row["name"]: row["ref"] for row in listed.answer.rows}
    assert [(row["name"], row["object_ref"]) for row in answer.rows] == [
        ("lnx-app-029", held["lnx-app-029"]), ("lnx-app-006", held["lnx-app-006"])]
    assert answer.refs_out.object_refs == []


def test_counterexample_the_changes_of_one_member_of_the_set_are_its_own(estate, run, fake_ng, kit):
    _listing(fake_ng)
    rows = [kit.event("5000-006", "lnx-app-006", at="2026-08-31T21:48:09.628000Z", label="vCPU", old="4", new="1",
                      old_display="4", new_display="1")]
    _changed_of_the_set(estate, kit, view="events", items=rows, events=1, objects=1)

    listed = run("list_objects", {"scope": {"kind": "vm"}}, sentence=QUESTION)
    outcome = run("configuration_changes", {"subject": {"selection_ref": listed.answer.refs_out.selection_ref},
                                            "period": kit.LAST_MONTH, "view": "events"}, sentence="what changed?")

    [row] = outcome.answer.rows
    assert (row["name"], row["property"], row["old"], row["new"]) == ("lnx-app-006", "vCPU", "4", "1")
    assert outcome.answer.summary["count"] == 1


def test_the_turn_from_the_trace_answers_with_the_changed_vms(door, turn, world, fake_ng, kit):
    world.registry = default_registry()
    _listing(fake_ng)
    _changed_of_the_set(door, kit)

    message, _model = turn(QUESTION, [
        tool_calls(("list_objects", {"scope": {"kind": "vm"}, "count_only": False})),
        tool_calls(("configuration_changes", {"subject": {"selection_ref": "s_1"}, "period": kit.LAST_MONTH})),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_2"],
                                                   "subject": {"selection_ref": "s_1"}}],
                                       "asked": [{"form": "which", "about": ["s_1"]}]})),
    ])

    claim = message["claims"][0]
    assert claim["source"]["tool"] == "configuration_changes" and claim["verification"]["passed"]
    assert claim["count"] == 2
    [table] = message["blocks"]
    assert table["title"] == "2 VMware VMs with a recorded configuration change"
    names = [one["text"] if isinstance(one, dict) else one for one in (row[0] for row in
                                                                        table["config"]["rows_inline"])]
    assert names == ["lnx-app-029", "lnx-app-006"]
    assert "log lines" not in json.dumps(message).lower()
