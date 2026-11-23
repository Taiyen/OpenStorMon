"""When only some candidate kinds record what was asked, the question's options say so (by NG's own name); every option still stays, the person still chooses."""

from __future__ import annotations

from typing import Any

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.envelope import RefsOut, ToolAnswer
from pyxbotagent.core.refs import ObjectRef, Origin, Parent
from pyxbotagent.testing import StaticCatalog

NAME = "db103.test.example.local"


def _candidates(store, ctx, clock) -> tuple[ObjectRef, ObjectRef]:
    made = []
    for item_id, kind, parent in (("vm-103", "vm", Parent(item_id="cl-1", name="SIM - proxmox")),
                                  ("node-vm-103", "node_vm", Parent(item_id="pve003", name="pve003"))):
        obj = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, platform="proxmox", kind=kind, name=NAME,
                        parent=parent, verified_by="search", verified_at=clock(), status="candidate",
                        candidates_found=2, origin=Origin(turn_seq=1, how="named", phrase=NAME))
        store.put_object_ref(ctx, obj)
        made.append(obj)
    return made[0], made[1]


def _said(vm: ObjectRef, node: ObjectRef, *, node_records: bool) -> tuple[str, dict[str, Any]]:
    return ("capabilities", {"candidate_of": {"name": NAME, "candidates": [
        {"ref": vm.ref, "grain": "proxmox/vm", "records_asked": True, "measures": 1, "labels": ["CPUs"]},
        {"ref": node.ref, "grain": "proxmox/node_vm", "records_asked": node_records, "measures": int(node_records),
         "labels": ["CPUs"] if node_records else []}]}})


def _ask(store, ctx, clock, fake_ng, answered, vm, node) -> list[str]:
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     answered=list(answered))
    draft = {"kind": "question", "result_refs": [], "question": {
        "text": "", "why": "ambiguous_object", "allow_free_text": True,
        "options": [{"object_ref": vm.ref}, {"object_ref": node.ref}]}}
    message = build_message(compose_answer([draft], env), thread_id=ctx.thread_id, turn_seq=1, created_at=clock(),
                            trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message")
    [claim] = message["claims"]
    assert claim["kind"] == "question"
    return [one["label"] for one in claim["options"]]


def test_each_option_says_whether_its_kind_records_what_was_asked(store, ctx, clock, fake_ng):
    vm, node = _candidates(store, ctx, clock)
    labels = _ask(store, ctx, clock, fake_ng, [_said(vm, node, node_records=False)], vm, node)
    assert labels[0].endswith(" · records CPUs") and labels[1].endswith(" · does not list CPUs")
    assert len(labels) == 2  # both are still offered: the data never chooses


def test_what_every_kind_records_tells_no_option_apart(store, ctx, clock, fake_ng):
    vm, node = _candidates(store, ctx, clock)
    labels = _ask(store, ctx, clock, fake_ng, [_said(vm, node, node_records=True)], vm, node)
    assert not any("records" in label or "does not list" in label for label in labels)


def test_without_an_offer_of_this_turn_the_labels_say_nothing_of_it(store, ctx, clock, fake_ng):
    vm, node = _candidates(store, ctx, clock)
    labels = _ask(store, ctx, clock, fake_ng, [], vm, node)
    assert not any("records" in label for label in labels)


def test_a_turn_passes_what_capabilities_said_to_the_question(turn, world, store, ctx):
    """The whole way: search finds db01 twice, capabilities says only one kind records it, the question says so."""

    @world.registry.tool("capabilities")
    def capabilities(tctx, held, ng, args):
        said = {"candidate_of": {"name": "db01", "candidates": [
            {"ref": "o_1", "grain": "vmware/vm", "records_asked": True, "measures": 1, "labels": ["Virtual CPUs"]},
            {"ref": "o_2", "grain": "hyperv/vm", "records_asked": False, "measures": 0, "labels": []}]}}
        return ToolAnswer(tool="capabilities", refs_out=RefsOut(), summary=said,
                          extras={"measures": [], "grain": {"platform": "vmware", "kind": "vm"}})

    message, _model = turn("How many vCPUs does db01 have?", [
        tool_calls(("search_objects", {"query": "db01"})),
        tool_calls(("capabilities", {"object_ref": "o_1", "query": "vcpu"})),
        tool_calls(("compose_answer", {"claims": [{"kind": "question", "result_refs": [], "question": {
            "text": "", "why": "ambiguous_object", "allow_free_text": True,
            "options": [{"object_ref": "o_1"}, {"object_ref": "o_2"}]}}]})),
    ])
    labels = [one["label"] for one in message["claims"][0]["options"]]
    assert labels[0].endswith("records Virtual CPUs") and labels[1].endswith("does not list Virtual CPUs")
