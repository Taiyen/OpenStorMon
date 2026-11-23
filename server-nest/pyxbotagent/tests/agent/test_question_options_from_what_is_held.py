"""Question options come only from what this conversation already holds (stored listings, offered comparisons, a search's own candidates), labelled by code, never invented."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.base import Composed, SeenRefusal
from pyxbotagent.compose.questions import candidate_group, candidate_question
from pyxbotagent.core import schemas
from pyxbotagent.core.period import COMPARE_LABELS
from pyxbotagent.core.refs import Column, Freshness, ObjectRef, Origin, Parent, Recipe, Result, Subject, pending_data
from pyxbotagent.testing import StaticCatalog

MAP_TYPES = [{"type": "vm_storage", "label": "VM - Storage"}, {"type": "esxi_san", "label": "ESXi - SAN Switch"}]
WEEK = {"kind": "rolling", "rolling": "lastWeek"}
DAY = {"kind": "rolling", "rolling": "lastDay"}


def _env(store, ctx, clock, fake_ng, *, refusals: list[SeenRefusal] = (), turn_seq: int = 1,
         fresh: set[str] = frozenset()) -> ComposeEnv:
    return ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=turn_seq, catalog=StaticCatalog(),
                      refusals=list(refusals), fresh_results=set(fresh))


def _question(*options: dict[str, Any], why: str = "other", free: bool = False) -> dict[str, Any]:
    return {"kind": "question", "result_refs": [], "question": {"text": "", "why": why, "allow_free_text": free,
                                                                "options": list(options)}}


def _compose(env: ComposeEnv, *drafts: dict[str, Any]) -> dict[str, Any]:
    message = build_message(compose_answer(list(drafts), env), thread_id=env.ctx.thread_id, turn_seq=env.turn_seq,
                            created_at=env.clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    return message


def _options(message: dict[str, Any]) -> list[tuple[str | None, str]]:
    claim = message["claims"][0]
    assert claim["kind"] == "question", claim
    return [(one["value"] or one["object_ref"], one["label"]) for one in claim["options"]]


def _map_listing(store, ctx, clock) -> Result:
    ref = store.allocate_ref(ctx, "r")
    now = clock()
    return store.put_result(ctx, Result(
        ref=ref, tool="list_topology_types",
        recipe=Recipe(tool="list_topology_types", args={"class": "virtualization"}),
        subject=Subject(scope={"class": "virtualization", "platform": "vmware"}), shape="rows",
        columns=[Column(key="type", label="Type", kind="id"), Column(key="label", label="Label", kind="text")],
        row_count=2, summary={"count": 2}, complete=True, freshness=Freshness(read_at=now), data=pending_data(now),
        created_at=now), [dict(one) for one in MAP_TYPES])


def test_map_types_a_stored_listing_lists_are_options_labelled_as_ng_labels_them(store, ctx, clock, fake_ng):
    listing = _map_listing(store, ctx, clock)
    message = _compose(_env(store, ctx, clock, fake_ng, fresh={listing.ref}),
                       _question({"value": "vm_storage", "label": "vm storage"}, {"value": "esxi_san"}))
    assert _options(message) == [("vm_storage", "VM - Storage"), ("esxi_san", "ESXi - SAN Switch")]


def test_a_question_between_map_types_says_what_they_are_and_whose(store, ctx, clock, fake_ng):
    array = _found(store, ctx, clock, "compellent01", "cmp-1", "device", turn=1, status="determined",
                   phrase="compellent01", platform="compellent")
    ref = store.allocate_ref(ctx, "r")
    now = clock()
    listing = store.put_result(ctx, Result(
        ref=ref, tool="list_topology_types", recipe=Recipe(tool="list_topology_types", args={"object_ref": array.ref}),
        subject=Subject(object_refs=[array.ref]), shape="rows",
        columns=[Column(key="type", label="Type", kind="id"), Column(key="label", label="Label", kind="text")],
        row_count=2, summary={"count": 2}, complete=True, freshness=Freshness(read_at=now), data=pending_data(now),
        created_at=now), [dict(one) for one in MAP_TYPES])
    message = _compose(_env(store, ctx, clock, fake_ng, fresh={listing.ref}),
                       _question({"value": "vm_storage"}, {"value": "esxi_san"}))
    [claim] = message["claims"]
    assert claim["question"] == "Which topology map of compellent01 do you mean?"
    # the draft said free text was not allowed: the person may always type an answer, as to every question asked
    assert claim["allow_free_text"] is True and message["blocks"][0]["config"]["allow_free_text"] is True


def test_map_types_a_refusal_offered_are_asked_about_by_whose_they_are(store, ctx, clock, fake_ng):
    host = _found(store, ctx, clock, "esx-01", "h-1", "esxi", turn=1, status="determined", phrase="esx-01")
    seen = SeenRefusal.of("topology", "unknown_scope_value", "No such map for esx-01.", refs=[host.ref],
                          detail={"types": MAP_TYPES})
    message = _compose(_env(store, ctx, clock, fake_ng, refusals=[seen]),
                       _question({"value": "vm_storage"}, {"value": "esxi_san"}))
    assert message["claims"][0]["question"] == "Which topology map of esx-01 do you mean?"


def test_counterexample_options_of_different_sorts_keep_the_plain_question(store, ctx, clock, fake_ng):
    listing = _map_listing(store, ctx, clock)
    message = _compose(_env(store, ctx, clock, fake_ng, fresh={listing.ref}),
                       _question({"value": "vm_storage"}, {"value": "today"}))
    assert message["claims"][0]["question"] == "Which of these do you mean?"
    # a map listing read for no one object names no owner
    message = _compose(_env(store, ctx, clock, fake_ng, fresh={listing.ref}),
                       _question({"value": "vm_storage"}, {"value": "esxi_san"}))
    assert message["claims"][0]["question"] == "Which topology map do you mean?"


def test_a_listing_from_an_earlier_turn_still_names_its_types_without_asking_ng(store, ctx, clock, fake_ng):
    _map_listing(store, ctx, clock)  # not read in this turn: the access check has no object to ask about
    message = _compose(_env(store, ctx, clock, fake_ng, turn_seq=2),
                       _question({"value": "vm_storage"}, {"value": "esxi_san"}))
    assert [label for _value, label in _options(message)] == ["VM - Storage", "ESXi - SAN Switch"]
    assert fake_ng.requests == []


def test_a_map_type_no_listing_lists_is_no_option(store, ctx, clock, fake_ng):
    """Counterpart: without a listing, the model's own words for a type are dropped, not labelled."""
    message = _compose(_env(store, ctx, clock, fake_ng),
                       _question({"value": "vm_storage", "label": "VM - Storage"}, {"value": "esxi_san"}))
    claim = message["claims"][0]
    assert claim["kind"] == "unavailable" and not claim["verification"]["passed"]
    listing = _map_listing(store, ctx, clock)
    message = _compose(_env(store, ctx, clock, fake_ng, fresh={listing.ref}),
                       _question({"value": "vm_storage"}, {"value": "esxi_san"}, {"value": "vm_disk"}))
    assert [value for value, _label in _options(message)] == ["vm_storage", "esxi_san"]


def test_the_two_readings_of_a_change_are_options(store, ctx, clock, fake_ng):
    message = _compose(_env(store, ctx, clock, fake_ng),
                       _question({"value": "previous"}, {"value": "start_to_end"}, why="choose_side"))
    assert _options(message) == [("previous", COMPARE_LABELS["previous"]),
                                 ("start_to_end", COMPARE_LABELS["start_to_end"])]


def _overlap_refusal() -> SeenRefusal:
    offers = [{"period": WEEK, "compare_period": {"kind": "previous"},
               "said": "the last 7 days, against the 7 days before them"},
              {"period": DAY, "compare_period": {"kind": "previous"},
               "said": "the last 24 hours, against the 24 hours before them"}]
    return SeenRefusal.of("read_metrics", "period_mismatch", "The two periods overlap.",
                          detail={"why": "overlap", "sent": [WEEK, DAY], "offer": offers})


def test_the_comparisons_offered_for_two_overlapping_periods_are_options_kept_as_their_two_periods(
        store, ctx, clock, fake_ng):
    env = _env(store, ctx, clock, fake_ng, refusals=[_overlap_refusal()])
    message = _compose(env, _question({"value": "the last 7 days, against the 7 days before them"},
                                      {"value": json.dumps({"period": DAY, "compare_period": {"kind": "previous"}})}))
    options = _options(message)
    assert [label for _value, label in options] == ["the last 7 days, against the 7 days before them",
                                                   "the last 24 hours, against the 24 hours before them"]
    # the value a click sends back is the two periods to read, written one way only
    assert json.loads(options[0][0]) == {"period": WEEK, "compare_period": {"kind": "previous"}}


def test_a_comparison_nobody_offered_is_labelled_from_its_windows_and_one_that_overlaps_is_no_option(
        store, ctx, clock, fake_ng):
    env = _env(store, ctx, clock, fake_ng)
    before = json.dumps({"period": WEEK, "compare_period": {"kind": "previous"}})
    overlapping = json.dumps({"period": WEEK, "compare_period": DAY})
    message = _compose(env, _question({"value": before}, {"value": overlapping}, {"value": "the week before"},
                                      {"value": "previous"}))
    values = [value for value, _label in _options(message)]
    assert overlapping not in values and "the week before" not in values
    assert values[1] == "previous"
    assert json.loads(values[0]) == {"period": WEEK, "compare_period": {"kind": "previous"}}
    assert "against" in _options(message)[0][1]


def _found(store, ctx, clock, name: str, item_id: str, kind: str, *, turn: int, parent: Parent | None = None,
           status: str = "candidate", phrase: str = "Production", platform: str = "vmware") -> ObjectRef:
    obj = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, platform=platform, kind=kind, name=name,
                    parent=parent, verified_by="search", verified_at=clock(), status=status, candidates_found=6,
                    origin=Origin(turn_seq=turn, how="named", phrase=phrase))
    store.put_object_ref(ctx, obj)
    return obj


def test_a_later_search_of_the_same_words_decides_what_they_may_mean(store, ctx, clock, fake_ng):
    """Turn 2's own search (clusters) narrows the options; turn 1's folders of the same name are not added."""
    clusters = [_found(store, ctx, clock, "Production", f"cl-{n}", "cluster", turn=2,
                       parent=Parent(item_id=f"dc-{n}", name=f"DC-{n}")) for n in range(3)]
    folders = [_found(store, ctx, clock, "Production", f"fo-{n}", "folder", turn=1,
                      parent=Parent(item_id=f"dc-{n}", name=f"DC-{n}")) for n in range(3)]
    message = _compose(_env(store, ctx, clock, fake_ng, turn_seq=2),
                       _question({"object_ref": clusters[0].ref}, {"object_ref": folders[0].ref},
                                 why="ambiguous_object", free=True))
    assert [ref for ref, _label in _options(message)] == [one.ref for one in clusters]


def test_everything_one_search_found_is_offered(store, ctx, clock, fake_ng):
    """The counterpart: the clusters and the folders one search found are all offered, whichever one was named."""
    found = [_found(store, ctx, clock, "Production", f"{kind}-{n}", kind, turn=1,
                    parent=Parent(item_id=f"dc-{n}", name=f"DC-{n}"))
             for kind in ("cluster", "folder") for n in range(3)]
    message = _compose(_env(store, ctx, clock, fake_ng),
                       _question({"object_ref": found[4].ref}, why="ambiguous_object", free=True))
    assert sorted(ref for ref, _label in _options(message)) == sorted(one.ref for one in found)


def test_a_candidate_draft_is_asked_about_with_the_candidates_of_its_own_search(store, ctx, clock, fake_ng):
    clusters = [_found(store, ctx, clock, "Production", f"cl-{n}", "cluster", turn=2,
                       parent=Parent(item_id=f"dc-{n}", name=f"DC-{n}")) for n in range(2)]
    _found(store, ctx, clock, "Production", "fo-0", "folder", turn=1, parent=Parent(item_id="dc-9", name="DC-9"))
    env = _env(store, ctx, clock, fake_ng, turn_seq=2)
    assert [one.ref for one in candidate_group(env, clusters[0])] == [one.ref for one in clusters]
    composed = Composed()
    part = candidate_question(env, composed, clusters[0])
    assert [one["object_ref"] for one in part.claim["options"]] == [one.ref for one in clusters]


NODE_ID, VM_ID = "proxmox-node-vm-103", "proxmox-vm-103"
LONG = "db103.test.example.local"


def _parents_of_node_vm() -> dict[str, Any]:
    def row(item_id: str, label: str, kind: str, *, root: bool = False) -> dict[str, Any]:
        return {"item_id": item_id, "label": label, "hw_type": "proxmox", "subsystem": kind, "depth": 1,
                "is_root": root}

    return {"item": {"item_id": NODE_ID, "label": LONG, "hw_type": "proxmox", "subsystem": "node_vm"},
            "direction": "parents",
            "items": [row(VM_ID, LONG, "vm"), row("pve003", "pve003", "node"),
                      row("cluster-1", "SIM - proxmox", "cluster", root=True)]}


def test_an_option_listed_under_the_other_option_says_the_node_it_is_on(store, ctx, clock, fake_ng):
    vm = _found(store, ctx, clock, LONG, VM_ID, "vm", turn=1, phrase=LONG, platform="proxmox",
                parent=Parent(item_id="cluster-1", name="SIM - proxmox", kind="cluster"))
    node_vm = _found(store, ctx, clock, LONG, NODE_ID, "node_vm", turn=1, phrase=LONG, platform="proxmox",
                     parent=Parent(item_id=VM_ID, name=LONG, kind="vm"))
    fake_ng.add("GET", f"architecture/relations/{NODE_ID}", params={"direction": "ancestry", "depth": 3},
                response=_parents_of_node_vm())
    message = _compose(_env(store, ctx, clock, fake_ng),
                       _question({"object_ref": vm.ref}, {"object_ref": node_vm.ref}, why="ambiguous_object",
                                 free=True))
    labels = dict(_options(message))
    # NG gives the kinds no label here: no key is said, the place tells them apart
    assert labels[node_vm.ref] == f"{LONG} · proxmox · on pve003"
    assert LONG not in labels[node_vm.ref].split(" · ")[1:]
    # the VM's own parent says where it is, and nothing was read for it
    assert labels[vm.ref] == f"{LONG} · proxmox · under SIM - proxmox"
    assert [path for _method, path, _body in fake_ng.requests] == [f"architecture/relations/{NODE_ID}"]


def test_an_option_whose_parent_is_another_object_keeps_it_and_reads_nothing(store, ctx, clock, fake_ng):
    """The counterpart: two VMs of one name under two different hosts are told apart by their hosts."""
    first = _found(store, ctx, clock, "db01", "vm-a", "vm", turn=1, phrase="db01",
                   parent=Parent(item_id="host-a", name="esxi-a"))
    second = _found(store, ctx, clock, "db01", "vm-b", "vm", turn=1, phrase="db01",
                    parent=Parent(item_id="host-b", name="esxi-b"))
    message = _compose(_env(store, ctx, clock, fake_ng),
                       _question({"object_ref": first.ref}, {"object_ref": second.ref}, why="ambiguous_object",
                                 free=True))
    assert [label for _ref, label in _options(message)] == ["db01 · vmware · under esxi-a",
                                                           "db01 · vmware · under esxi-b"]
    assert fake_ng.requests == []


@pytest.mark.parametrize("answer", [{"error": {"status": 500, "kind": "status", "body": "down"}}])
def test_when_ng_does_not_say_what_is_above_the_option_the_parent_is_still_left_out(store, ctx, clock, fake_ng,
                                                                                     answer):
    vm = _found(store, ctx, clock, LONG, VM_ID, "vm", turn=1, phrase=LONG, platform="proxmox",
                parent=Parent(item_id="cluster-1", name="SIM - proxmox", kind="cluster"))
    node_vm = _found(store, ctx, clock, LONG, NODE_ID, "node_vm", turn=1, phrase=LONG, platform="proxmox",
                     parent=Parent(item_id=VM_ID, name=LONG, kind="vm"))
    fake_ng.add("GET", f"architecture/relations/{NODE_ID}", params={"direction": "ancestry", "depth": 3}, **answer)
    message = _compose(_env(store, ctx, clock, fake_ng),
                       _question({"object_ref": vm.ref}, {"object_ref": node_vm.ref}, why="ambiguous_object",
                                 free=True))
    # the VM's own parent already tells the two apart, so the kind NG gives no label is not said
    assert dict(_options(message))[node_vm.ref] == f"{LONG} · proxmox"


def test_a_list_shown_without_a_set_of_its_own_is_offered_by_what_it_read(store, ctx, clock, fake_ng):
    """A list with no set of its own (a map's table) is offered by its result, named by what it read."""
    vcenter = _found(store, ctx, clock, "SIM - vmware", "vc-1", "vcenter", turn=1, status="determined",
                     phrase="SIM - vmware")
    ref = store.allocate_ref(ctx, "r")
    now = clock()
    store.put_result(ctx, Result(ref=ref, tool="topology", recipe=Recipe(tool="topology", args={}),
                                 subject=Subject(object_refs=[vcenter.ref]), shape="relations", row_count=1,
                                 complete=True, freshness=Freshness(read_at=now), data=pending_data(now),
                                 created_at=now), [{"chain": 1, "level_1": {"text": "SIM - vmware"}}])
    listing = _map_listing(store, ctx, clock)
    message = _compose(_env(store, ctx, clock, fake_ng),
                       _question({"value": ref}, {"value": listing.ref}, {"value": "r_99"}))
    assert _options(message) == [(ref, "The topology map of SIM - vmware"),
                                 (listing.ref, "The topology maps of the vmware objects")]
