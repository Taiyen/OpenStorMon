"""A state word over VMs of several platforms keeps each VM by the value its own platform records for that state."""

from __future__ import annotations

from typing import Any

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS

from .conftest import DOWN, HOSTS, last

#: A made-up parent whose VMs are the VMs of every host of the fixture: VMware, Morpheus and Nutanix.
PARENT = "c-1"
VMS = [(vm, label, platform, state) for _name, platform, _kind, vms in HOSTS.values() for vm, label, state in vms]
OFF = sorted(label for _vm, label, platform, state in VMS if state in ("poweredOff", "off"))


def _every_vm(fake_ng) -> None:
    fake_ng.add("GET", f"architecture/relations/{PARENT}", params=DOWN,
                response={"item": {"item_id": PARENT}, "direction": "children", "items_dropped": 0,
                          "items": [{"item_id": vm, "label": label, "hw_type": platform, "subsystem": "vm",
                                     "depth": 1, "is_root": False} for vm, label, platform, _state in VMS]})
    for asked in ([], ["power_state"]):
        fake_ng.add("POST", "exporter/configuration",
                    body={"uuids": [vm for vm, _label, _platform, _state in VMS], "typed": True,
                          "properties": asked},
                    response=[{"item_id": vm, "label": label, "hw_type": platform, "subsystem": "vm",
                               "configuration": {key: {"raw": state, "value": state, "label": "Power State"}
                                                 for key in asked if state is not None}}
                              for vm, label, platform, state in VMS])


def _parent(store, ctx) -> str:
    obj = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=PARENT, class_="virtualization", platform="vmware",
                    kind="esxi", name="every host", verified_by="search", verified_at=SAMPLE_NOW_MS,
                    status="determined", candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase="every"))
    store.put_object_ref(ctx, obj)
    return obj.ref


def _narrowed(run, store, ctx, fake_ng, value: str) -> tuple[Any, list[str]]:
    _every_vm(fake_ng)
    listed = run("relations", {"object_ref": _parent(store, ctx), "direction": "children", "kind": "vm"}).answer
    answer = run("narrow_selection", {"selection_ref": listed.refs_out.selection_ref, "conditions": [
        {"key": "power_state", "op": "eq", "value": value}]}).answer
    kept = store.get_selection(ctx, answer.refs_out.selection_ref).item_ids
    return answer, sorted(label for vm, label, _platform, _state in VMS if vm in kept)


def test_powered_off_over_every_vm_keeps_each_platforms_own_off_value(run, store, ctx, fake_ng):
    # the shape of a .40 turn: 'off' over VMs of every platform kept no VMware VM recorded poweredOff
    answer, kept = _narrowed(run, store, ctx, fake_ng, "off")
    assert kept == OFF and len(OFF) == 7
    assert (answer.summary["kept"], answer.summary["dropped"], answer.summary["undecided"]) == (7, 8, 8)
    assert answer.summary["set_note"] == "Power State 'off' was read as poweredOff, off."


def test_running_over_every_vm_keeps_the_ones_each_platform_records_on(run, store, ctx, fake_ng):
    answer, kept = _narrowed(run, store, ctx, fake_ng, "running")
    assert kept == [f"app-{n:02d}" for n in range(1, 9)]
    assert (answer.summary["kept"], answer.summary["dropped"], answer.summary["undecided"]) == (8, 7, 8)


def test_a_value_one_platform_records_for_a_state_means_that_state_on_every_platform(run, store, ctx, fake_ng):
    answer, kept = _narrowed(run, store, ctx, fake_ng, "poweredOff")
    assert kept == OFF
    assert answer.summary["set_note"] == "Power State 'poweredOff' was read as poweredOff, off."


def test_a_word_that_is_no_state_on_any_platform_is_judged_as_asked(run, store, ctx, fake_ng):
    answer, kept = _narrowed(run, store, ctx, fake_ng, "suspended")
    assert kept == [] and "set_note" not in answer.summary
    assert answer.summary["values_not_carried"].startswith("No member has Power State 'suspended'")


def test_the_morpheus_turn_narrowed_by_its_status_needs_no_retry_and_says_the_state_once(ask, estate):
    # the kind's other state property: a status that does not tell is said once, never counted as off
    estate.host("h-4")
    estate.ng.add("POST", "exporter/configuration",
                  body={"uuids": ["vme-1"], "typed": True, "properties": ["status"]},
                  response=[{"item_id": "vme-1", "label": "vm11-2", "hw_type": "morpheus", "subsystem": "vm",
                             "configuration": {"status": {"raw": "provisioned", "value": "provisioned",
                                                          "label": "Status"}}}])
    answers: list[dict[str, Any]] = []

    def narrow(request):
        return tool_calls(("narrow_selection", {"selection_ref": last(request)["refs_out"]["selection_ref"],
                                                "conditions": [{"key": "status", "op": "eq", "value": "running"}]}))

    def count(request):
        answers.append(last(request))
        return tool_calls(("compose_answer", {
            "claims": [{"kind": "count", "result_refs": [answers[0]["refs_out"]["result_ref"]]}],
            "asked": [{"form": "count", "about": ["o_1"], "in_state": "running"}], "language": "en"}))

    message, model = ask("How many VMs are running on HPE Morpheus VME host vmehost4?", [
        tool_calls(("search_objects", {"query": "vmehost4"})),
        tool_calls(("relations", {"object_ref": "o_1", "direction": "children", "kind": "vm"})),
        narrow, count, count,
    ])
    said = [claim["text"] for claim in message["claims"]] + [
        badge["text"] for block in message["blocks"] for badge in block.get("badges") or []]
    assert len(model.requests) == 4
    assert sum("has Status provisioned, which does not tell whether it is running" in one for one in said) == 1
    assert not any("whatever its state" in one or "None of" in one for one in said)
