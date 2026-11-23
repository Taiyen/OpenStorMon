"""Change questions declared as recorded changes are answered from the Change Tracker in one round."""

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
from pyxbotagent.testing.ng_rows import root_parent

VMS_CHANGED = 25
LISTED = [(f"5000-{at:03d}", f"lnx-app-{at:03d}") for at in range(VMS_CHANGED + 5)]
VERSION = {"hw_type": "oceanstor", "subsystem": "device", "properties": [{"property": "version",
                                                                          "property_label": "Version"}]}


@pytest.fixture(autouse=True)
def metadata_cache(clock):
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


def _summaries(message: dict[str, Any], kind: str) -> list[str]:
    return [step["summary"] for step in message["trace"] if step["kind"] == kind]


def _one_round(message: dict[str, Any], model: Any, rounds: int) -> None:
    assert not any("broke compose_answer" in one for one in _summaries(message, "tool"))
    assert not any("part(s) of the question not given" in one for one in _summaries(message, "check")), \
        _summaries(message, "check")
    assert len(model.requests) == rounds


def _listing(fake_ng) -> None:
    rows = [{"item_id": item_id, "label": name, "hw_type": "vmware", "class": "virtualization", "subsystem": "vm",
             **root_parent()} for item_id, name in LISTED]
    fake_ng.add("POST", "architecture/items", body={"subject": {"subsystem": "vm"}, "page": 1, "limit": 1000},
                response={"count": len(rows), "page": 1, "limit": 1000, "items": rows})


def _changed_vms(door) -> None:
    rows = [changes.changed(item_id, name, events=4, properties={"Memory": 1, "vCPU": 1},
                            last="2026-08-29T10:38:00.000000Z", first="2026-08-29T10:38:00.000000Z")
            for item_id, name in LISTED[:VMS_CHANGED]]
    named = changes.body(None) | {"item_ids": [item_id for item_id, _name in LISTED]}
    door.answers(named, changes.answer("objects", rows, events=4 * VMS_CHANGED, objects=VMS_CHANGED,
                                       untracked=(("hyperv", "vm"),), scope_objects=len(LISTED)))


def test_the_vms_with_configuration_changes_and_what_changed_take_no_extra_round(door, turn, world, fake_ng):
    evidence = "config_changes"
    world.registry = default_registry()
    _listing(fake_ng)
    _changed_vms(door)
    which = [{"form": "which", "about": ["s_1"], "quantity": "VMs with configuration changes during last calendar month",
              "evidence": evidence}]

    message, model = turn(QUESTION, [
        tool_calls(("list_objects", {"scope": {"kind": "vm"}, "count_only": False})),
        tool_calls(("configuration_changes", {"subject": {"selection_ref": "s_1"},
                                              "period": {"kind": "calendar", "calendar": "last_month"}})),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_2"]}], "language": "en",
                                       "asked": which})),
        tool_calls()])

    _one_round(message, model, 3)
    [claim] = message["claims"]
    assert claim["source"]["tool"] == "configuration_changes" and claim["count"] == VMS_CHANGED

    # paging a stored read checks again that every object behind it is still visible
    fake_ng.add("POST", "exporter/configuration", body={"uuids": [one for one, _name in LISTED], "typed": True,
                                                         "properties": []},
                response=[{"item_id": one, "label": name, "configuration": {}} for one, name in LISTED])
    contents = [{"form": "contents", "about": ["s_1"], "quantity": "configuration changes", "evidence": evidence}]
    followed, _model = turn("what changed?", [
        tool_calls(("read_result", {"result_ref": "r_2", "paging": {"offset": 20}})),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_2"]},
                                                  {"kind": "count", "result_refs": ["r_2"]}],
                                       "asked": contents, "language": "en"})),
        tool_calls()])

    # the follow-up is never sent to OS-agent log lines for what the Change Tracker recorded
    assert not any("the request needs" in one for one in _summaries(followed, "check"))
    assert {one["source"]["tool"] for one in followed["claims"]} == {"configuration_changes"}


def test_which_vms_changed_their_memory_takes_no_extra_round(door, turn, world):
    world.registry = default_registry()
    door.answers(changes.body({"subsystem": "vm"}) | {"properties": ["memory"]},
                 changes.answer("objects", changes.AUGUST, events=500, objects=3, untracked=()))
    asked = [{"form": "which", "about": [], "quantity": "VMs that changed their memory last calendar month",
              "evidence": "config_changes"}]

    message, model = turn("which vms changed their memory last calendar month?", [
        tool_calls(("configuration_changes", {"subject": {"scope": {"kind": "vm"}},
                                              "period": {"kind": "calendar", "calendar": "last_month"},
                                              "properties": ["memory"]})),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_1"]}], "language": "en",
                                       "asked": asked})),
        tool_calls(("read_properties", {"subject": {"scope": {"kind": "vm"}}, "properties": ["memory"]})),
        tool_calls()])

    _one_round(message, model, 2)
    [claim] = message["claims"]
    assert claim["source"]["tool"] == "configuration_changes" and claim["count"] == 3


def test_did_the_version_change_is_answered_by_the_tracker_alone(door, turn, world, store, ctx):
    world.registry = default_registry()
    device = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="ocs-01", class_="storage", platform="oceanstor",
                       kind="device", name="SIM - oceanstor", verified_by="search", verified_at=0,
                       status="determined", candidates_found=1,
                       origin=Origin(turn_seq=1, how="named", phrase="SIM - oceanstor"))
    store.put_object_ref(ctx, device)
    page = changes.answer("events", [], events=0, objects=0, scope_objects=1, untracked=())
    page["data"]["history"]["tracked"] = [VERSION]
    door.answers(changes.body(None, view="events") | {"item_ids": ["ocs-01"], "properties": ["version"],
                                                       "event_kinds": ["property_changed"]}, page)
    asked = [{"form": "count", "about": [device.ref], "quantity": "changes of Version", "evidence": "config_changes"}]

    message, model = turn("did the version of SIM - oceanstor change last calendar month?", [
        tool_calls(("configuration_changes", {"subject": {"object_ref": device.ref},
                                              "period": {"kind": "calendar", "calendar": "last_month"},
                                              "properties": ["version"], "event_kinds": ["property_changed"],
                                              "view": "events"})),
        tool_calls(("compose_answer", {"claims": [{"kind": "absence", "result_refs": ["r_1"],
                                                   "subject": {"object_refs": [device.ref]}}],
                                       "asked": asked, "language": "en"})),
        tool_calls(("read_properties", {"subject": {"object_ref": device.ref}, "properties": ["version"]})),
        tool_calls()])

    _one_round(message, model, 2)
    [claim] = message["claims"]
    assert claim["kind"] == "absence" and claim["source"]["tool"] == "configuration_changes"
    assert claim["text"].startswith("XorMon's Change Tracker recorded no change of Version")


def test_counterexample_a_current_value_never_answers_whether_it_changed(door, turn, world, fake_ng):
    world.registry = default_registry()
    _listing(fake_ng)
    asked = [{"form": "which", "about": ["s_1"], "quantity": "VMs with configuration changes during last calendar month",
              "evidence": "config_changes"}]

    message, _model = turn(QUESTION, [
        tool_calls(("list_objects", {"scope": {"kind": "vm"}, "count_only": False})),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_1"]}], "language": "en",
                                       "asked": asked})),
        tool_calls()])

    checks = _summaries(message, "check")
    assert any("the request needs recorded configuration changes" in one and "configuration_changes" in one
               for one in checks), checks
