"""'What changed?' over a held set, declared as recorded changes, is shown by the Change Tracker's read of that set."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import default_registry
from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.tools import identity
from tests.xbot_v4_changes import conftest as changes
from tests.xbot_v4_changes.conftest import door  # noqa: F401
from tests.xbot_v4_changes.test_the_trace_sequence_reads_the_tracker import QUESTION
from tests.xbot_v4_fix_evid.test_recorded_changes_are_answered_without_an_extra_round import (
    LISTED, VMS_CHANGED, _changed_vms, _listing)
from tests.xbot_v4_fix_keep.conftest import badges, composed, summaries

CONTENTS_NOT_SHOWN = "The contents asked for are not shown here."
WHICH = [{"form": "which", "about": ["s_1"], "quantity": "VMs with configuration changes during last calendar month",
          "evidence": "config_changes"}]


@pytest.fixture(autouse=True)
def metadata_cache(clock):
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


def _vms_with_changes(door, turn, world, fake_ng) -> None:
    """The VMs listed as s_1, then their recorded changes read over s_1 as r_2."""
    world.registry = default_registry()
    _listing(fake_ng)
    _changed_vms(door)
    message, _model = turn(QUESTION, [
        tool_calls(("list_objects", {"scope": {"kind": "vm"}, "count_only": False})),
        tool_calls(("configuration_changes", {"subject": {"selection_ref": "s_1"}, "period": changes.LAST_MONTH})),
        composed([{"kind": "count", "result_refs": ["r_2"]}], WHICH),
        tool_calls()])
    assert message["claims"][0]["count"] == VMS_CHANGED
    # paging a stored read checks again that every object behind it is still visible
    fake_ng.add("POST", "exporter/configuration", body={"uuids": [one for one, _name in LISTED], "typed": True,
                                                         "properties": []},
                response=[{"item_id": one, "label": name, "configuration": {}} for one, name in LISTED])


def _contents(evidence: str | None) -> list[dict[str, Any]]:
    return [{"form": "contents", "about": ["s_1"], "quantity": "configuration changes", "evidence": evidence}]


def test_what_changed_after_the_vms_with_changes_takes_no_extra_round(door, turn, world, fake_ng):
    _vms_with_changes(door, turn, world, fake_ng)

    followed, model = turn("what changed?", [
        tool_calls(("read_result", {"result_ref": "r_2", "paging": {"offset": 20}})),
        composed([{"kind": "count", "result_refs": ["r_2"]}, {"kind": "count", "result_refs": ["r_2"]}],
                 _contents("config_changes")),
        tool_calls()])

    assert not any("part(s) of the question not given" in one for one in summaries(followed, "check")), \
        summaries(followed, "check")
    assert len(model.requests) == 2
    assert {one["source"]["tool"] for one in followed["claims"]} == {"configuration_changes"}
    assert CONTENTS_NOT_SHOWN not in badges(followed)


def test_counterexample_the_same_read_without_recorded_changes_declared_is_no_contents(door, turn, world, fake_ng):
    _vms_with_changes(door, turn, world, fake_ng)

    followed, _model = turn("what changed?", [
        tool_calls(("read_result", {"result_ref": "r_2", "paging": {"offset": 20}})),
        composed([{"kind": "count", "result_refs": ["r_2"]}], _contents(None)),
        tool_calls()])

    assert any("contents: no draft shows what s_1 holds" in one for one in summaries(followed, "check"))
    assert CONTENTS_NOT_SHOWN in badges(followed)


def _vm(store, ctx, item_id: str, name: str) -> str:
    """A VM the turn holds from a listing, not named by the person."""
    vm = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_="virtualization", platform="vmware",
                   kind="vm", name=name, verified_by="listing", verified_at=0, status="determined",
                   candidates_found=1, origin=Origin(turn_seq=1, how="listed"))
    store.put_object_ref(ctx, vm)
    return vm.ref


@pytest.mark.parametrize("both", [False, True])
def test_the_changes_read_shows_what_exactly_the_objects_read_hold(door, turn, world, store, ctx, both):
    world.registry = default_registry()
    (first_id, first_name), (second_id, second_name) = LISTED[:2]
    first, second = _vm(store, ctx, first_id, first_name), _vm(store, ctx, second_id, second_name)
    rows = [changes.event(first_id, first_name, at="2026-08-29T10:38:00.000000Z")]
    door.answers(changes.body(None, view="events") | {"item_ids": [first_id]},
                 changes.answer("events", rows, events=1, objects=1, scope_objects=1, untracked=()))
    asked = [{"form": "contents", "about": [first, second] if both else [first], "quantity": "configuration changes",
              "evidence": "config_changes"}]

    message, _model = turn("what changed on " + ("both of them?" if both else "it?"), [
        tool_calls(("configuration_changes", {"subject": {"object_ref": first}, "period": changes.LAST_MONTH,
                                              "view": "events"})),
        composed([{"kind": "count", "result_refs": ["r_1"]}], asked),
        tool_calls()])

    contents = [one for one in summaries(message, "check") if "contents: no draft shows what" in one]
    # the changes of one object never show what two of them hold
    assert bool(contents) is both, summaries(message, "check")
