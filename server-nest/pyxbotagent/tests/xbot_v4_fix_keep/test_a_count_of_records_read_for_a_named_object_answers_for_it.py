"""Events or recorded changes listed for a named object answer for that object, as their empty count does."""

from __future__ import annotations

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import default_registry
from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.tools import identity
from tests.xbot_v4_changes import conftest as changes
from tests.xbot_v4_changes.conftest import door  # noqa: F401
from tests.xbot_v4_fix_evid.test_critical_events_on_a_cluster_end_with_the_critical_alert import (
    ASKED, WEEK, _asked, _cluster_keeps_its_open_critical_alert, _night_calls, _states_the_critical_alert)
from tests.xbot_v4_fix_keep.conftest import badges, composed, summaries

NOT_ANSWERED = "was found but not answered"
VM = ("5000-006", "lnx-app-006")


@pytest.fixture
def metadata_cache(clock):
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


@pytest.mark.parametrize("evidence", ["device_events", "events", None])
def test_the_cluster_s_critical_events_end_in_one_round_with_no_check(lab, hold, events_turn, no_log_lines, evidence):
    cluster = _cluster_keeps_its_open_critical_alert(lab, hold)
    absence_of_logs = [{"kind": "absence", "result_refs": ["r_2"], "subject": {"object_refs": [cluster]}}]

    message, model = events_turn(ASKED, _night_calls(cluster, _asked(cluster, evidence), absence_of_logs))

    assert summaries(message, "check") == []
    assert len(model.requests) == 2
    _states_the_critical_alert(message)
    assert not any(NOT_ANSWERED in one for one in badges(message)), badges(message)


def test_counterexample_a_named_object_the_events_were_not_read_for_is_still_not_answered(lab, hold, events_turn):
    cluster = _cluster_keeps_its_open_critical_alert(lab, hold)
    other = hold("ocp-1")
    asked = [{"form": "count", "about": [cluster, other], "quantity": "critical events in the last 7 days",
              "evidence": "device_events"}]

    message, _model = events_turn(ASKED, [
        tool_calls(("platform_events", {"subject": {"object_ref": cluster}, "period": WEEK,
                                        "severity": ["critical"]})),
        composed([{"kind": "count", "result_refs": ["r_1"]}], asked),
        tool_calls()])

    named = [one for one in summaries(message, "check") if "was named by the person" in one]
    assert named and all(f"{other} (" in one and f"{cluster} (" not in one for one in named), named
    _states_the_critical_alert(message)


def _named_vm(store, ctx) -> str:
    item_id, name = VM
    vm = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_="virtualization", platform="vmware",
                   kind="vm", name=name, verified_by="search", verified_at=0, status="determined",
                   candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase=name))
    store.put_object_ref(ctx, vm)
    return vm.ref


@pytest.mark.parametrize("view", ["events", "objects"])
def test_recorded_changes_counted_for_a_named_vm_answer_for_it(door, turn, world, store, ctx, metadata_cache, view):
    world.registry = default_registry()
    vm = _named_vm(store, ctx)
    item_id, name = VM
    if view == "events":
        rows = [changes.event(item_id, name, at="2026-08-29T10:38:00.000000Z"),
                changes.event(item_id, name, at="2026-08-30T10:38:00.000000Z")]
    else:
        rows = [changes.changed(item_id, name, events=2, properties={"Memory": 2},
                                last="2026-08-30T10:38:00.000000Z", first="2026-08-29T10:38:00.000000Z")]
    door.answers(changes.body(None, view=view) | {"item_ids": [item_id]},
                 changes.answer(view, rows, events=2, objects=1, scope_objects=1, untracked=()))
    asked = [{"form": "count", "about": [vm], "quantity": "configuration changes", "evidence": "config_changes"}]
    read = {"subject": {"object_ref": vm}, "period": changes.LAST_MONTH} | ({"view": "events"} if view == "events"
                                                                            else {})

    message, model = turn(f"how many configuration changes did {name} have last calendar month?", [
        tool_calls(("configuration_changes", read)),
        composed([{"kind": "count", "result_refs": ["r_1"]}], asked),
        tool_calls(("read_properties", {"subject": {"object_ref": vm}, "properties": ["memory"]})),
        tool_calls()])

    assert summaries(message, "check") == []
    assert len(model.requests) == 2
    [claim] = message["claims"]
    assert claim["source"]["tool"] == "configuration_changes" and claim["verification"]["passed"]
    assert not any(NOT_ANSWERED in one for one in badges(message)), badges(message)
