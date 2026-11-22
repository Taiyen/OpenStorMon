"""A property word is read by every key its NG label stands for in the scope."""

from __future__ import annotations

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import default_registry
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef

VMS = {"scope": {"kind": "vm"}}
EVERY_VM = {"subsystem": "vm"}
TWO = {"scope": {"kind": "vm", "platforms": ["vmware", "nutanix"]}}
WHICH = [{"form": "which", "about": []}]
SPAN = "last calendar month (Aug 1 00:00 - Sep 1 00:00, Europe/Prague)"
#: As NG defines them: VMware keeps a VM's memory under Memory_size, Nutanix under memory, both labelled Memory.
VMWARE_VM = {"hw_type": "vmware", "subsystem": "vm",
             "properties": [{"property": "Memory_size", "property_label": "Memory"},
                            {"property": "vCPU", "property_label": "vCPU"}]}
NUTANIX_VM = {"hw_type": "nutanix", "subsystem": "vm",
              "properties": [{"property": "memory", "property_label": "Memory"},
                             {"property": "cpu_count", "property_label": "vCPU"}]}
ORACLEVM_VM = {"hw_type": "oraclevm", "subsystem": "vm",
               "properties": [{"property": "total_memory", "property_label": "Memory"},
                              {"property": "cpu_count", "property_label": "CPU count"}]}


def _page(kit, items=(), *, events=0, objects=0, tracked=(VMWARE_VM, NUTANIX_VM), not_tracked=()):
    page = kit.answer("objects", list(items), events=events, objects=objects, untracked=(), gaps=(),
                      not_tracked=not_tracked)
    page["data"]["history"]["tracked"] = list(tracked)
    return page


def _no_change_of(said: str) -> str:
    return f"NG's Change Tracker recorded no change of {said} for these objects {SPAN}."


def _asked(door) -> list[list[str] | None]:
    return [one.get("properties") for one in door.asked()]


def _with_the_tool(world) -> None:
    world.registry.tool("configuration_changes")(default_registry().get("configuration_changes").fn)


def test_which_vms_changed_their_memory_reads_the_key_of_each_kind_that_wears_the_label(estate, run, kit):
    # NG tracks the key memory in the scope (Nutanix), so it does not name the word untracked
    estate.answers(kit.body(EVERY_VM, properties=["memory"]), _page(kit))
    estate.answers(kit.body(EVERY_VM, properties=["Memory_size", "memory"]),
                   _page(kit, kit.AUGUST[:2], events=67482, objects=77))

    outcome = run("configuration_changes", {"subject": VMS, "period": kit.LAST_MONTH, "properties": ["memory"]},
                  sentence="which vms changed their memory last calendar month?")

    assert outcome.ok, outcome.refusal
    assert _asked(estate) == [["memory"], ["Memory_size", "memory"]]
    answer = outcome.answer
    assert answer.empty is None
    assert (answer.summary["count"], answer.summary["properties_asked"]) == (77, ["Memory_size", "memory"])
    assert answer.summary["counted"] == "objects with a recorded change of Memory"


def test_the_whole_turn_counts_the_memory_changes_ng_recorded_under_another_kinds_key(door, turn, world, kit):
    _with_the_tool(world)
    door.answers(kit.body(EVERY_VM, properties=["memory"]), _page(kit))
    door.answers(kit.body(EVERY_VM, properties=["Memory_size", "memory"]),
                 _page(kit, kit.AUGUST[:2], events=67482, objects=77))

    message, _ = turn("which vms changed their memory last calendar month?", [
        tool_calls(("configuration_changes", {"subject": VMS, "period": kit.LAST_MONTH, "properties": ["memory"]})),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_1"]}], "asked": WHICH})),
    ])

    [claim] = message["claims"]
    assert claim["count"] == 77, claim
    assert claim["text"].startswith("77 objects with a recorded change of Memory (vm) last calendar month"), claim["text"]
    assert "recorded no change" not in claim["text"]


def test_a_read_per_platform_keeps_the_label_of_a_key_one_platform_tracks(estate, run, kit):
    # each platform keeps the memory under its own key, so each platform's call names the other key untracked
    for platform, tracked, other in (("vmware", VMWARE_VM, "memory"), ("nutanix", NUTANIX_VM, "Memory_size")):
        scope = {"subsystem": "vm", "hw_type": platform}
        estate.answers(kit.body(scope, properties=["memory"]),
                       _page(kit, tracked=[tracked], not_tracked=("memory",) if platform == "vmware" else ()))
        estate.answers(kit.body(scope, properties=["Memory_size", "memory"]),
                       _page(kit, tracked=[tracked], not_tracked=(other,)))

    outcome = run("configuration_changes", {"subject": TWO, "period": kit.LAST_MONTH, "properties": ["memory"]},
                  sentence="did the memory of any vmware or nutanix vm change last calendar month?")

    assert outcome.ok, outcome.refusal
    assert outcome.answer.empty.statement == _no_change_of("Memory")


def test_a_property_ref_of_one_kind_is_read_with_the_keys_other_kinds_give_its_label(estate, run, kit, store, ctx):
    ref = MeasureRef(ref=store.allocate_ref(ctx, "p"), measure_kind="property", key="Memory_size", label="Memory",
                     grain=Grain(platform="vmware", kind="vm"), source="ng-metadata",
                     origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, ref)
    estate.answers(kit.body(EVERY_VM, properties=["Memory_size"]), _page(kit))
    estate.answers(kit.body(EVERY_VM, properties=["Memory_size", "memory"]), _page(kit))

    outcome = run("configuration_changes", {"subject": VMS, "period": kit.LAST_MONTH, "properties": [ref.ref]},
                  sentence="did the memory of any vm change last calendar month?")

    assert outcome.ok, outcome.refusal
    assert _asked(estate) == [["Memory_size"], ["Memory_size", "memory"]]
    assert outcome.answer.empty.statement == _no_change_of("Memory")


def test_one_kinds_key_is_read_with_the_keys_of_its_label_and_a_key_with_two_labels_names_both(estate, run, kit):
    every = (VMWARE_VM, NUTANIX_VM, ORACLEVM_VM)
    # vCPU is VMware's key, so NG does not name it untracked; Nutanix keeps the vCPU under cpu_count
    estate.answers(kit.body(EVERY_VM, properties=["vCPU"]), _page(kit, tracked=every))
    estate.answers(kit.body(EVERY_VM, properties=["cpu_count", "vCPU"]), _page(kit, tracked=every))

    outcome = run("configuration_changes", {"subject": VMS, "period": kit.LAST_MONTH, "properties": ["vCPU"]},
                  sentence="did the vcpu of any vm change last calendar month?")

    assert outcome.ok, outcome.refusal
    assert _asked(estate) == [["vCPU"], ["cpu_count", "vCPU"]]
    # NG filters by key alone, so the Oracle VM CPU count read under cpu_count is named too
    assert outcome.answer.empty.statement == _no_change_of("vCPU or CPU count")


def test_counterexample_a_word_every_kind_keeps_under_one_key_is_read_once(estate, run, kit):
    estate.answers(kit.body(EVERY_VM, properties=["vCPU"]),
                   _page(kit, tracked=[VMWARE_VM], not_tracked=()))

    outcome = run("configuration_changes", {"subject": VMS, "period": kit.LAST_MONTH, "properties": ["vCPU"]})

    assert outcome.ok, outcome.refusal
    assert _asked(estate) == [["vCPU"]]
    assert outcome.answer.empty.statement == _no_change_of("vCPU")


def test_counterexample_a_word_ng_reads_beyond_the_tracked_kinds_is_read_as_sent(estate, run, kit):
    # NG reads the version an OS agent gives its object, though the kinds of the scope do not track one
    estate.answers(kit.body(EVERY_VM, properties=["version"]), _page(kit))

    outcome = run("configuration_changes", {"subject": VMS, "period": kit.LAST_MONTH, "properties": ["version"]})

    assert outcome.ok, outcome.refusal
    assert _asked(estate) == [["version"]]
    assert outcome.answer.empty.statement == _no_change_of("version")


def test_counterexample_a_word_that_names_no_key_beside_one_that_does_is_said_as_not_read(estate, run, kit):
    estate.answers(kit.body(EVERY_VM, properties=["firmware", "memory"]), _page(kit, not_tracked=("firmware",)))
    estate.answers(kit.body(EVERY_VM, properties=["Memory_size", "memory"]), _page(kit))

    outcome = run("configuration_changes", {"subject": VMS, "period": kit.LAST_MONTH,
                                            "properties": ["firmware", "memory"]})

    assert outcome.ok, outcome.refusal
    assert "NG does not track firmware; only the other properties asked were read." in outcome.answer.notes
    assert outcome.answer.empty.statement == _no_change_of("Memory")
