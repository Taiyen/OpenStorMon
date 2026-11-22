"""One object NG lists twice (a VM and the ESXi VM row its host keeps of it) is one candidate, one status, counted
once; and the composer never shows a question left with only one option to choose."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.period import window_of
from pyxbotagent.core.refs import (Freshness, MeasureOrigin, MeasureRef, ObjectRef, Origin, Parent, Recipe, Result, Subject,
                             pending_data)
from pyxbotagent.testing import StaticCatalog

NAME = "app-006"
VM_ID = "vm-6006"
VIEW_ID = f"esx6_vm_{VM_ID}"


def _vm(estate, item_id: str = VM_ID, parent: str = "DB-Tier") -> dict[str, Any]:
    return estate.found(item_id, NAME, "vmware", "vm", parent=parent, parent_id=f"id-{parent}")


def _view(estate, item_id: str = VIEW_ID, host: str = "esxi-06") -> dict[str, Any]:
    return estate.found(item_id, NAME, "vmware", "esxi_vm", parent=host, parent_id=f"id-{host}")


def _candidates(outcome) -> dict[str, dict[str, Any]]:
    return {one["kind"]: one for one in outcome.answer.extras["candidates"]}


def test_a_vm_and_its_esxi_vm_row_are_one_determined_object(run, estate, store, ctx):
    estate.search(NAME, _view(estate), _vm(estate))
    outcome = run("search_objects", {"query": NAME}, sentence=f"Which datastore is {NAME} stored on?")
    found = _candidates(outcome)
    assert {kind: one["status"] for kind, one in found.items()} == {"vm": "determined", "esxi_vm": "determined"}
    assert [store.get_object_ref(ctx, one["ref"]).candidates_found for one in found.values()] == [1, 1]
    assert outcome.answer.summary["candidates_found"] == 1
    # the same object again is not a second object wearing the name
    assert outcome.answer.extras["same_name_groups"] == []
    view, vm = found["esxi_vm"]["ref"], found["vm"]["ref"]
    assert any(note.startswith(f"{view} (vmware esxi_vm under esxi-06) is the second view NG keeps of {vm}")
               for note in outcome.answer.notes)


def test_two_vms_of_one_name_stay_two_candidates_and_a_host_word_singles_out_one_with_its_view(run, estate, store,
                                                                                                ctx):
    rows = (_view(estate), _view(estate, "esx3_vm_vm-3003", host="esxi-03"), _vm(estate), _vm(estate, "vm-3003"))
    estate.search(NAME, *rows)
    plain = run("search_objects", {"query": NAME}, sentence=f"CPU of {NAME}?")
    refs = [one["ref"] for one in plain.answer.extras["candidates"]]
    assert [one["status"] for one in plain.answer.extras["candidates"]] == ["candidate"] * 4
    assert {store.get_object_ref(ctx, ref).candidates_found for ref in refs} == {2}
    assert plain.answer.extras["same_name_groups"] == [{"name": NAME, "refs": [refs[2], refs[3]]}]

    said = run("search_objects", {"query": NAME}, sentence=f"CPU of {NAME} on esxi-06?")
    statuses = [(one["ref"], one["status"]) for one in said.answer.extras["candidates"]]
    # the host names the view, and the view is the VM: both rows of that object are determined, the other stays
    assert statuses == [(refs[0], "determined"), (refs[1], "candidate"), (refs[2], "determined"),
                        (refs[3], "candidate")]
    assert store.get_object_ref(ctx, refs[2]).origin.matched_words == ["esxi-06"]


def test_only_ngs_link_folds_a_view_never_a_name_that_looks_alike(run, estate):
    # an ESXi VM row of another VM (not among the matches) is an object of its own
    estate.search(NAME, _view(estate, "esx6_vm_vm-9999"), _vm(estate))
    outcome = run("search_objects", {"query": NAME})
    assert [one["status"] for one in outcome.answer.extras["candidates"]] == ["candidate", "candidate"]
    assert outcome.answer.summary["candidates_found"] == 2


def test_a_vm_listed_by_name_is_determined_when_its_only_twin_is_its_own_view(run, estate, store, ctx):
    estate.architecture().search(NAME, _view(estate), _vm(estate))
    estate.ng.add("POST", "architecture/items",
                  body={"subject": {"subsystem": "vm", "names": [NAME], "hw_type": "vmware"}, "page": 1,
                        "limit": 1000},
                  response={"count": 1, "page": 1, "limit": 1000, "items": [_vm(estate)]})
    answer = run("list_objects", {"scope": {"platform": "vmware", "kind": "vm"}, "names": [NAME]},
                 sentence=f"CPU of {NAME}?").answer
    ref = store.get_object_ref(ctx, answer.rows[0]["ref"])
    assert (ref.status, ref.candidates_found) == ("determined", 1)


def test_an_address_a_vm_shares_with_its_esxi_vm_row_finds_one_object(run, estate, store, ctx):
    estate.ng.add("GET", "architecture/search", params={"ip_op": "eq", "limit": 10, "ip": "10.0.0.6"},
                  response={"metadata": {"start": 0, "end": 9, "max": 1, "page": 0, "total": 2, "limit": 10},
                            "items": [_view(estate), _vm(estate)]})
    answer = run("find_by_address", {"value": "10.0.0.6"}).answer
    assert [one["status"] for one in answer.extras["candidates"]] == ["determined", "determined"]
    assert answer.summary["candidates_found"] == 1
    assert {store.get_object_ref(ctx, one["ref"]).candidates_found for one in answer.extras["candidates"]} == {1}


def _env(store, ctx, clock) -> ComposeEnv:
    return ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                      fresh_results={one.ref for one in store.list_results(ctx)})


def _message(env: ComposeEnv, composed) -> dict[str, Any]:
    message = build_message(composed, thread_id=env.ctx.thread_id, turn_seq=1, created_at=env.clock(), trace=[],
                            usage=None, turn_ms=0)
    assert not schemas.errors(message, "message")
    return message


def _cpu_read(store, ctx, clock, obj: ObjectRef) -> dict[str, Any]:
    cpu = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric", grain=Grain(platform="vmware", kind="vm"),
                     key="cpu_usage_proc", unit="%", label="Usage", source="ng-metadata",
                     origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, cpu)
    now = clock()
    window = window_of({"kind": "calendar", "calendar": "today"}, timezone=ctx.timezone, now_ms=now)
    ref = store.allocate_ref(ctx, "r")
    store.put_result(ctx, Result(ref=ref, tool="read_metrics", recipe=Recipe(tool="read_metrics", args={}),
                                 subject=Subject(object_refs=[obj.ref], measure_refs=[cpu.ref]), shape="rows",
                                 row_count=1, window=window, values_mode="avg", complete=True,
                                 freshness=Freshness(read_at=now), data=pending_data(now), created_at=now),
                     {"rows": [{"item_id": obj.item_id, "object_ref": obj.ref, "name": obj.name, "unit": "%",
                                "value": 26.0, "text": "26 %"}]})
    return {"kind": "value", "subject": {"object_refs": [obj.ref], "selection_ref": None}, "result_refs": [ref],
            "measure_ref": cpu.ref, "row": {"object_ref": obj.ref}}


def test_a_value_read_for_a_vm_found_with_its_view_is_answered_not_asked(run, estate, store, ctx, clock):
    estate.search(NAME, _view(estate), _vm(estate))
    outcome = run("search_objects", {"query": NAME}, sentence=f"CPU of {NAME} over the last day?")
    vm = store.get_object_ref(ctx, _candidates(outcome)["vm"]["ref"])
    env = _env(store, ctx, clock)
    draft = _cpu_read(store, ctx, clock, vm)
    env.fresh_results = {one.ref for one in store.list_results(ctx)}
    composed = compose_answer([draft], env)
    [claim] = _message(env, composed)["claims"]
    assert claim["kind"] == "value" and claim["verification"]["passed"]
    assert "(one of" not in claim["text"] and not composed.questions


def _held(store, ctx, clock, item_id: str, kind: str, parent: str) -> ObjectRef:
    """A candidate ref as a search that counted rows instead of objects would have left it."""
    made = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, platform="vmware", kind=kind, name=NAME,
                     parent=Parent(item_id=f"id-{parent}", name=parent), verified_by="search", verified_at=clock(),
                     status="candidate", candidates_found=2, origin=Origin(turn_seq=1, how="named", phrase=NAME))
    store.put_object_ref(ctx, made)
    return made


def test_a_question_left_with_one_option_is_never_shown(store, ctx, clock):
    vm = _held(store, ctx, clock, VM_ID, "vm", "DB-Tier")
    view = _held(store, ctx, clock, VIEW_ID, "esxi_vm", "esxi-06")
    env = _env(store, ctx, clock)
    # the model asks which of the two rows is meant; they are one object, so there is nothing to choose
    asked = compose_answer([{"kind": "question", "result_refs": [], "question": {
        "text": "", "why": "ambiguous_object", "allow_free_text": True,
        "options": [{"object_ref": vm.ref}, {"object_ref": view.ref}]}}], env)
    [claim] = _message(env, asked)["claims"]
    # a question with one option is not asked: the one object is decided, and the assistant is told to answer it
    assert claim["kind"] == "unavailable" and claim["reason_code"] == "malformed_request"
    assert claim["verification"]["failed"][0].startswith("R-OPTIONS-FROM-RESULTS: the question offers one object")
    assert not asked.questions
    assert store.get_object_ref(ctx, vm.ref).status == "determined"

    # a value read about the object does not turn into that question either: it is answered
    env = _env(store, ctx, clock)
    draft = _cpu_read(store, ctx, clock, vm)
    env.fresh_results = {one.ref for one in store.list_results(ctx)}
    instead = compose_answer([draft], env)
    message = _message(env, instead)
    assert [one["kind"] for one in message["claims"]] == ["value"]
    assert all(block["type"] != "question" for block in message["blocks"]) and not instead.questions


def test_a_question_with_two_objects_that_differ_is_still_asked(store, ctx, clock):
    first = _held(store, ctx, clock, VM_ID, "vm", "DB-Tier")
    second = _held(store, ctx, clock, "vm-3003", "vm", "Web-Tier")
    env = _env(store, ctx, clock)
    composed = compose_answer([{"kind": "question", "result_refs": [], "question": {
        "text": "", "why": "ambiguous_object", "allow_free_text": True,
        "options": [{"object_ref": first.ref}, {"object_ref": second.ref}]}}], env)
    [claim] = _message(env, composed)["claims"]
    assert claim["kind"] == "question" and [one["object_ref"] for one in claim["options"]] == [first.ref, second.ref]
    assert len(composed.questions) == 1
