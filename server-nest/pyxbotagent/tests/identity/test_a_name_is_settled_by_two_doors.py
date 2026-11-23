"""A search that read every match and found a name on one object does not settle the name alone: NG's exact read of
the name (its listing by name) is asked too. When it names another wearer, every wearer stays a candidate and the
missed one joins them; when it agrees, or does not answer, the search's word stands. A second view of the object
read, or a wearer of another kind than the person wrote, is no other wearer. A listed container a later sentence
names by a name two objects wear is not read under."""

from __future__ import annotations

from typing import Any

from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS

ITEMS = "architecture/items"


def _door(estate, name: str, *rows: dict[str, Any], error: dict[str, Any] | None = None) -> None:
    body = {"subject": {"names": [name]}, "page": 1, "limit": 50}
    if error is not None:
        estate.ng.add("POST", ITEMS, body=body, error=error)
    else:
        estate.ng.add("POST", ITEMS, body=body, response={"count": len(rows), "items": list(rows)})


def _host(estate, item_id: str, parent: str) -> dict[str, Any]:
    return estate.found(item_id, "esx-01", "vmware", "host", parent=parent, parent_id=f"dc-{parent}")


def _statuses(answer) -> list[tuple[str, str]]:
    return [(one["name"], one["status"]) for one in answer.extras["candidates"]]


def test_a_second_door_that_names_another_wearer_keeps_the_question(run, estate, store, ctx):
    estate.search("esx-01", _host(estate, "host-1", "DC-East"))
    _door(estate, "esx-01", _host(estate, "host-2", "DC-West"))
    answer = run("search_objects", {"query": "esx-01"}, sentence="Is esx-01 healthy?").answer
    held = [store.get_object_ref(ctx, one["ref"]) for one in answer.extras["candidates"]]
    assert sorted((one.item_id, one.status, one.candidates_found) for one in held) == [
        ("host-1", "candidate", 2), ("host-2", "candidate", 2)]
    assert answer.summary["candidates_found"] == 2
    assert "knows more objects wearing it than the search read" in " ".join(answer.notes)


def test_a_second_door_saying_several_wear_the_name_keeps_the_question(run, estate):
    estate.search("esx-01", _host(estate, "host-1", "DC-East"))
    _door(estate, "esx-01", error={"status": 409, "body": "Multiple items match the name 'esx-01'"})
    answer = run("search_objects", {"query": "esx-01"}, sentence="Is esx-01 healthy?").answer
    assert _statuses(answer) == [("esx-01", "candidate")]


def test_counterpart_a_second_door_that_agrees_settles_the_name(run, estate):
    estate.search("esx-01", _host(estate, "host-1", "DC-East"))
    _door(estate, "esx-01", _host(estate, "host-1", "DC-East"))
    answer = run("search_objects", {"query": "esx-01"}, sentence="Is esx-01 healthy?").answer
    assert _statuses(answer) == [("esx-01", "determined")]


def test_counterpart_a_second_door_that_does_not_answer_leaves_the_search_word(run, estate):
    estate.search("esx-01", _host(estate, "host-1", "DC-East"))
    _door(estate, "esx-01", error={"status": 500, "body": "internal error"})
    answer = run("search_objects", {"query": "esx-01"}, sentence="Is esx-01 healthy?").answer
    assert _statuses(answer) == [("esx-01", "determined")]


def test_counterpart_a_second_view_of_the_object_read_is_no_other_wearer(run, estate):
    estate.search("app01", estate.found("vm-1", "app01", "vmware", "vm", parent="esx-a"))
    view = {"item_id": "host-1_vm_vm-1", "label": "app01", "hw_type": "vmware", "subsystem": "esxi_vm",
            "parent": "esx-a"}
    _door(estate, "app01", view)
    answer = run("search_objects", {"query": "app01"}, sentence="CPU of app01").answer
    assert _statuses(answer) == [("app01", "determined")]


def test_counterpart_a_wearer_of_another_kind_than_written_is_no_other_wearer(run, estate):
    estate.search("DR", estate.found("cl-dr", "DR", "vmware", "cluster", parent="DC-1"),
                  estate.found("vm-dr", "DR", "vmware", "vm", parent="esx-a"))
    _door(estate, "DR", error={"status": 409, "body": "Multiple items match the name 'DR'"})
    answer = run("search_objects", {"query": "DR"}, sentence="Show VMs in cluster DR").answer
    assert _statuses(answer) == [("DR", "determined")]


def _listed_host(store, ctx, item_id: str) -> str:
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_="virtualization", platform="vmware",
                    kind="host", name="esx-01", verified_by="listing", verified_at=SAMPLE_NOW_MS, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="listed"))
    store.put_object_ref(ctx, ref)
    return ref.ref


def test_a_listed_container_named_by_a_name_two_objects_wear_is_not_read_under(run, estate, store, ctx):
    estate.architecture()
    first, second = _listed_host(store, ctx, "host-1"), _listed_host(store, ctx, "host-2")
    estate.search("esx-01", _host(estate, "host-1", "DC-East"), _host(estate, "host-2", "DC-West"))
    outcome = run("list_objects", {"scope": {"kind": "vm", "platform": "vmware", "container_ref": first}},
                  sentence="list VMs on esx-01")
    assert not outcome.ok and outcome.refusal.code == "ambiguous_subject"
    assert sorted(outcome.refusal.detail["object_refs"]) == sorted([first, second])
    assert estate.paths("POST") == []
