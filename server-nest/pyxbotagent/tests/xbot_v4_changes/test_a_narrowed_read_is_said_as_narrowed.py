"""A read narrowed to some properties or event kinds says them, so it is never read as every recorded change."""

from __future__ import annotations

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import default_registry
from pyxbotagent.core.period import parse_period, window_of
from pyxbotagent.core.refs import ObjectRef, Origin

VMS = {"scope": {"kind": "vm"}}
EVERY_VM = {"subsystem": "vm"}
WHICH = [{"form": "which", "about": []}]
UNNARROWED = "NG's Change Tracker recorded no configuration change for these objects last calendar month"
SPAN = "last calendar month (Aug 1 00:00 - Sep 1 00:00, Europe/Prague)"
OTHER = "no other configuration change was recorded"


def _nothing(kit, **told):
    return kit.answer("objects", [], events=0, objects=0, untracked=(), gaps=(), **told)


def _with_the_tool(world) -> None:
    world.registry.tool("configuration_changes")(default_registry().get("configuration_changes").fn)


def _compose(kind: str, **more):
    return tool_calls(("compose_answer", {"claims": [{"kind": kind, "result_refs": ["r_1"]}], **more}))


def _device(store, ctx) -> ObjectRef:
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="ocs-01", class_="storage", platform="oceanstor",
                    kind="device", name="array-01", verified_by="search", verified_at=0, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase="array-01"))
    store.put_object_ref(ctx, ref)
    return ref


def test_an_empty_read_of_one_property_names_it_by_ngs_label(estate, run, kit):
    estate.answers(kit.body(EVERY_VM, properties=["vcpu"]), _nothing(kit))

    empty = run("configuration_changes", {"subject": VMS, "period": kit.LAST_MONTH, "properties": ["vcpu"]},
                sentence="did the vcpu of any vm change last calendar month").answer.empty

    assert empty.statement == f"NG's Change Tracker recorded no change of vCPU for these objects {SPAN}."
    assert OTHER in empty.does_not_mean


def test_a_property_sent_by_its_label_is_said_by_the_label_ng_gives_the_key_it_read(estate, run, kit):
    estate.answers(kit.body(EVERY_VM, properties=["power state"]), _nothing(kit, not_tracked=("power state",)))
    estate.answers(kit.body(EVERY_VM, properties=["power_state"]), _nothing(kit))

    empty = run("configuration_changes", {"subject": VMS, "period": kit.LAST_MONTH, "properties": ["power state"]},
                sentence="was any vm powered off or on last calendar month").answer.empty

    assert empty.statement == f"NG's Change Tracker recorded no change of Power State for these objects {SPAN}."


def test_an_empty_read_of_several_properties_names_each(estate, run, kit):
    estate.answers(kit.body(EVERY_VM, properties=["memory", "vcpu"]), _nothing(kit))

    empty = run("configuration_changes", {"subject": VMS, "period": kit.LAST_MONTH,
                                          "properties": ["memory", "vcpu"]}).answer.empty

    assert empty.statement.startswith("NG's Change Tracker recorded no change of Memory or vCPU for these objects")


def test_an_empty_read_of_deletions_only_names_them(estate, run, kit):
    estate.answers(kit.body(EVERY_VM, event_kinds=["item_deleted"]), _nothing(kit))

    empty = run("configuration_changes", {"subject": VMS, "period": kit.LAST_MONTH, "event_kinds": ["item_deleted"]},
                sentence="which vms were deleted last calendar month").answer.empty

    assert empty.statement == f"NG's Change Tracker recorded no deletion for these objects {SPAN}."
    assert OTHER in empty.does_not_mean


def test_a_property_read_beside_creations_names_both(estate, run, kit):
    asked = {"properties": ["memory"], "event_kinds": ["property_changed", "item_created"]}
    estate.answers(kit.body(EVERY_VM, **asked), _nothing(kit))

    empty = run("configuration_changes", {"subject": VMS, "period": kit.LAST_MONTH, **asked}).answer.empty

    assert empty.statement.startswith("NG's Change Tracker recorded no change of Memory or creation for these")


@pytest.mark.parametrize("kinds", [None, ["item_deleted", "property_changed", "item_created"]])
def test_counterexample_a_read_of_every_change_keeps_the_whole_statement(estate, run, kit, kinds):
    asked = {"event_kinds": kinds} if kinds else {}
    estate.answers(kit.body(EVERY_VM, **({"event_kinds": ["item_deleted", "property_changed", "item_created"]}
                                         if kinds else {})), _nothing(kit))

    answer = run("configuration_changes", {"subject": VMS, "period": kit.LAST_MONTH, **asked}).answer

    assert answer.empty.statement == f"{UNNARROWED} (Aug 1 00:00 - Sep 1 00:00, Europe/Prague)."
    assert OTHER not in answer.empty.does_not_mean
    assert answer.summary["counted"] == "objects with a recorded configuration change"


def test_did_the_version_change_on_a_device_with_other_recorded_changes_is_no_change_of_the_version(
        door, turn, world, kit, store, ctx, clock):
    _with_the_tool(world)
    ref = _device(store, ctx)
    window = window_of(parse_period(kit.LAST_MONTH), timezone=ctx.timezone, now_ms=clock())
    page = kit.answer("objects", [], events=0, objects=0, scope_objects=1)
    page["data"]["history"] = kit.history(gaps=(), untracked=(), tracked=False)
    # the kind tracks its version and its total capacity; NG recorded no version change for it
    page["data"]["history"]["tracked"] = [{"hw_type": "oceanstor", "subsystem": "device", "properties": [
        {"property": "version", "property_label": "Version"},
        {"property": "capacity_total", "property_label": "Total capacity"}]}]
    door.answers({"item_ids": ["ocs-01"], "start": window.from_, "end": window.to, "properties": ["version"],
                  "view": "objects", "limit": 1000}, page)

    message, _ = turn("did the version of array-01 change last calendar month?", [
        tool_calls(("configuration_changes", {"subject": {"object_ref": ref.ref}, "period": kit.LAST_MONTH,
                                              "properties": ["version"]})),
        _compose("absence"),
    ])

    [claim] = message["claims"]
    assert claim["kind"] == "absence" and claim["verification"]["passed"], claim
    assert claim["text"] == f"XorMon's Change Tracker recorded no change of Version for these objects {SPAN}."
    assert OTHER in claim["does_not_mean"]


def test_a_count_of_the_vms_whose_memory_changed_names_the_memory_in_the_claim_and_the_title(door, turn, world,
                                                                                             kit):
    _with_the_tool(world)
    # as NG defines them: two kinds keep the memory of a VM under different keys and one label
    tracked = [{"hw_type": "vmware", "subsystem": "vm",
                "properties": [{"property": "Memory_size", "property_label": "Memory"}]},
               {"hw_type": "nutanix", "subsystem": "vm",
                "properties": [{"property": "memory", "property_label": "Memory"}]}]
    for keys, page in ((["memory"], _nothing(kit)),
                       (["Memory_size", "memory"],
                        kit.answer("objects", kit.AUGUST[:2], events=498, objects=2, untracked=(), gaps=()))):
        page["data"]["history"]["tracked"] = tracked
        door.answers(kit.body(EVERY_VM, properties=keys), page)

    message, _ = turn("which vms changed their memory last calendar month?", [
        tool_calls(("configuration_changes", {"subject": VMS, "period": kit.LAST_MONTH, "properties": ["memory"]})),
        _compose("count", asked=WHICH),
    ])

    [claim] = message["claims"]
    assert claim["count"] == 2
    assert claim["text"].startswith("2 objects with a recorded change of Memory (vm) last calendar month")
    assert [block["title"] for block in message["blocks"]] == ["2 VMware VMs with a recorded change of Memory"]


def test_a_count_of_one_change_says_one_change(door, turn, world, kit):
    _with_the_tool(world)
    row = kit.event("5000-029", "lnx-app-029", at="2026-08-31T21:58:09.628000Z")
    door.answers(kit.body(EVERY_VM, view="events", properties=["memory"]),
                 kit.answer("events", [row], events=1, objects=1, untracked=(), gaps=()))

    message, _ = turn("what memory changes did the vms have last calendar month?", [
        tool_calls(("configuration_changes", {"subject": VMS, "period": kit.LAST_MONTH, "properties": ["memory"],
                                              "view": "events"})),
        _compose("count", asked=WHICH),
    ])

    [claim] = message["claims"]
    assert claim["count"] == 1
    assert claim["text"].startswith("1 recorded change of Memory ")
    assert message["blocks"][0]["title"].startswith("1 recorded change of Memory")


def test_counterexample_a_count_of_one_change_of_any_kind_is_one_configuration_change(door, turn, world, kit):
    _with_the_tool(world)
    row = kit.event("5000-029", "lnx-app-029", at="2026-08-31T21:58:09.628000Z")
    door.answers(kit.body(EVERY_VM, view="events"),
                 kit.answer("events", [row], events=1, objects=1, untracked=(), gaps=()))

    message, _ = turn("what changed on the vms last calendar month?", [
        tool_calls(("configuration_changes", {"subject": VMS, "period": kit.LAST_MONTH, "view": "events"})),
        _compose("count", asked=WHICH),
    ])

    [claim] = message["claims"]
    assert claim["text"].startswith("1 recorded configuration change ")
    assert "configuration changes" not in claim["text"]


def test_a_count_of_none_over_one_property_says_no_change_of_it(door, turn, world, kit):
    _with_the_tool(world)
    door.answers(kit.body(EVERY_VM, properties=["vcpu"]), _nothing(kit))

    message, _ = turn("how many vms changed their vcpu last calendar month?", [
        tool_calls(("configuration_changes", {"subject": VMS, "period": kit.LAST_MONTH, "properties": ["vcpu"]})),
        _compose("count"),
    ])

    [claim] = message["claims"]
    assert claim["count"] == 0
    assert claim["text"] == f"XorMon's Change Tracker recorded no change of vCPU for these objects {SPAN}."
