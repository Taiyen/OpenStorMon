"""An object the person named is answered when the answer went through it: a set listed under it, a set narrowed
from such a listing, or an answered object that sits under it in NG. An answer that only names another object's
parent, or a claim that failed, answers nothing about it."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, compose_answer, partial_badges
from pyxbotagent.core.refs import (GrainCount, ObjectRef, Order, Origin, Parent, Recipe, Result, Selection,
                                   SelectionOrigin, Subject)
from pyxbotagent.testing import StaticCatalog

#: (container name, platform, container kind, child kind, child names) - two kinds of estate
ESTATES = [("qasar", "quantum", "library", "drive", ["Drive 1", "Drive 4"]),
           ("brocade01", "sanbrcd", "switch", "port", ["port 3", "port 7"])]


def _obj(world, name: str, item_id: str, *, platform: str, kind: str, how: str = "named",
         from_ref: str | None = None, parent: ObjectRef | None = None) -> ObjectRef:
    made = ObjectRef(ref=world.store.allocate_ref(world.ctx, "o"), item_id=item_id, platform=platform, kind=kind,
                     name=name, parent=Parent(item_id=parent.item_id, name=parent.name) if parent else None,
                     verified_by="search", verified_at=world.clock(), status="determined", candidates_found=1,
                     origin=Origin(turn_seq=1, how=how, phrase=name if how == "named" else None, from_ref=from_ref))
    world.store.put_object_ref(world.ctx, made)
    return made


def _set(world, tool: str, args: dict[str, Any], item_ids: list[str], *, platform: str, kind: str,
         derived_from: list[str] = ()) -> tuple[Selection, Result]:
    """A held set and the result it was read with, as the set tools keep them."""
    ref = world.store.allocate_ref(world.ctx, "s")
    result = world.result(tool, {"rows": [{"item_id": one} for one in item_ids]}, args=args,
                          subject=Subject(selection_ref=ref), rows=len(item_ids))
    made = Selection(ref=ref, recipe=Recipe(tool=tool, args=dict(args)), item_ids=item_ids,
                     grains=[GrainCount(platform=platform, kind=kind, count=len(item_ids))],
                     order=Order(label="in the order NG listed them"), complete=True, total_count=len(item_ids),
                     origin=SelectionOrigin(turn_seq=1, operation="narrow" if derived_from else "tool",
                                            derived_from=list(derived_from)),
                     result_ref=result.ref, created_at=world.clock())
    world.store.put_selection(world.ctx, made)
    return made, result


def _badges(world, *drafts: dict[str, Any]) -> tuple[list[dict[str, Any]], list[str]]:
    env = ComposeEnv(ctx=world.ctx, store=world.store, ng=world.ng, clock=world.clock, turn_seq=1,
                     catalog=StaticCatalog(), fresh_results=set(world.fresh), names=world.names())
    composed = compose_answer(list(drafts), env)
    claims = [part.claim for part in composed.parts]
    return claims, [one["text"] for one in partial_badges(composed, world.store, world.ctx, 1)]


def _property_of(world, child: ObjectRef) -> Result:
    rows = [{"item_id": child.item_id, "object_ref": child.ref, "name": child.name,
             "properties": {"logical_library": "LL1"}}]
    return world.result("read_properties", {"rows": rows}, args={"subject": {"object_refs": [child.ref]},
                                                                  "properties": ["logical_library"]},
                        subject=Subject(object_refs=[child.ref]), rows=1)


def _state_of(world, child: ObjectRef, state: str = "ok") -> Result:
    rows = [{"item_id": child.item_id, "object_ref": child.ref, "name": child.name, "state": state,
             "as_of": world.clock()}]
    return world.result("health", {"rows": rows}, args={"subject": {"object_refs": [child.ref]}},
                        subject=Subject(object_refs=[child.ref]), rows=1)


@pytest.mark.parametrize("name, platform, kind, child_kind, children", ESTATES)
def test_a_property_of_a_child_listed_under_the_named_container_answers_the_container(world, name, platform, kind,
                                                                                       child_kind, children):
    container = _obj(world, name, f"{name}-id", platform=platform, kind=kind)
    ids = [f"{name}-{index}" for index in range(len(children))]
    listing, _read = _set(world, "list_objects", {"scope": {"kind": child_kind, "container_ref": container.ref}},
                          ids, platform=platform, kind=child_kind)
    child = _obj(world, children[1], ids[1], platform=platform, kind=child_kind, how="listed",
                 from_ref=listing.ref)
    claims, badges = _badges(world, {"kind": "property", "result_refs": [_property_of(world, child).ref],
                                     "subject": {"object_refs": [child.ref]}})
    assert claims[0]["verification"]["passed"], claims
    assert badges == []


@pytest.mark.parametrize("name, platform, kind, child_kind, children", ESTATES)
def test_a_count_over_a_set_narrowed_from_a_container_listing_answers_the_container(world, name, platform, kind,
                                                                                     child_kind, children):
    container = _obj(world, name, f"{name}-id", platform=platform, kind=kind)
    ids = [f"{name}-{index}" for index in range(6)]
    listing, _read = _set(world, "list_objects", {"scope": {"kind": child_kind, "container_ref": container.ref}},
                          ids, platform=platform, kind=child_kind)
    conditions = {"selection_ref": listing.ref, "conditions": [{"key": "status", "op": "eq", "value": "offline"}]}
    narrowed, counted = _set(world, "narrow_selection", conditions, ids[:2], platform=platform, kind=child_kind,
                             derived_from=[listing.ref])
    # a second narrowing: the set it rests on names only the first narrowing
    again, recounted = _set(world, "narrow_selection", {"selection_ref": narrowed.ref, "name_contains": "1"},
                            ids[1:2], platform=platform, kind=child_kind, derived_from=[narrowed.ref])
    for result in (counted, recounted):
        claims, badges = _badges(world, {"kind": "count", "result_refs": [result.ref]})
        assert claims[0]["verification"]["passed"] and claims[0]["kind"] == "count", claims
        assert badges == [], result.ref


@pytest.mark.parametrize("device, platform, kind, child, child_kind", [
    ("FgT1x", "fortigate", "device", "Switch01", "switch"),
    ("FgT1", "fortigate", "device", "wan1", "interface"),
    ("esxi-04", "vmware", "esxi", "app01", "vm")])
def test_an_answered_object_found_on_its_own_answers_the_device_it_sits_under(world, device, platform, kind, child,
                                                                               child_kind):
    named = _obj(world, device, f"{device}_device", platform=platform, kind=kind)
    found = _obj(world, child, f"{device}_{child}", platform=platform, kind=child_kind, parent=named)
    claims, badges = _badges(world, {"kind": "state", "result_refs": [_state_of(world, found).ref],
                                     "row": {"object_ref": found.ref}})
    assert claims[0]["verification"]["passed"], claims
    assert badges == []


def test_the_device_above_the_answered_objects_parent_is_answered_too(world):
    fabric = _obj(world, "fabric-a", "fab-a", platform="sanbrcd", kind="fabric")
    switch = _obj(world, "brocade01", "brcd-01", platform="sanbrcd", kind="switch", how="listed", parent=fabric)
    port = _obj(world, "port 3", "brcd-01-p3", platform="sanbrcd", kind="port", parent=switch)
    claims, badges = _badges(world, {"kind": "state", "result_refs": [_state_of(world, port).ref],
                                     "row": {"object_ref": port.ref}})
    assert claims[0]["verification"]["passed"] and badges == [], (claims, badges)


@pytest.mark.parametrize("device, other, child", [("FgT1x", "FgT1", "wan1"), ("esxi-04", "esxi-05", "app01")])
def test_counterexample_a_child_of_another_device_leaves_the_named_device_unanswered(world, device, other, child):
    named = _obj(world, device, f"{device}_device", platform="fortigate", kind="device")
    elsewhere = _obj(world, other, f"{other}_device", platform="fortigate", kind="device", how="listed")
    found = _obj(world, child, f"{other}_{child}", platform="fortigate", kind="interface", parent=elsewhere)
    claims, badges = _badges(world, {"kind": "state", "result_refs": [_state_of(world, found).ref],
                                     "row": {"object_ref": found.ref}})
    assert claims[0]["verification"]["passed"], claims
    assert badges == [f"{named.name} was found but not answered"]


@pytest.mark.parametrize("name, platform, kind, child_kind, children", ESTATES)
def test_counterexample_a_failed_claim_on_the_child_does_not_answer_its_container(world, name, platform, kind,
                                                                                   child_kind, children):
    container = _obj(world, name, f"{name}-id", platform=platform, kind=kind)
    ids = [f"{name}-{index}" for index in range(len(children))]
    listing, _read = _set(world, "list_objects", {"scope": {"kind": child_kind, "container_ref": container.ref}},
                          ids, platform=platform, kind=child_kind)
    child = _obj(world, children[0], ids[0], platform=platform, kind=child_kind, from_ref=listing.ref,
                 parent=container)
    # the property the draft names is not in the rows: the claim fails
    claims, badges = _badges(world, {"kind": "property", "result_refs": [_property_of(world, child).ref],
                                     "property": "firmware", "subject": {"object_refs": [child.ref]}})
    assert not claims[0]["verification"]["passed"], claims
    assert f"{container.name} was found but not answered" in badges


def test_counterexample_an_object_read_beside_a_child_of_a_listing_keeps_its_badge(world):
    host = _obj(world, "esxi-04", "esx-4", platform="vmware", kind="esxi")
    listing, _read = _set(world, "list_objects", {"scope": {"kind": "vm", "container_ref": host.ref}},
                          ["vm-1", "vm-2"], platform="vmware", kind="vm")
    first = _obj(world, "app01", "vm-1", platform="vmware", kind="vm", from_ref=listing.ref)
    second = _obj(world, "app02", "vm-2", platform="vmware", kind="vm", from_ref=listing.ref)
    rows = [{"item_id": one.item_id, "object_ref": one.ref, "name": one.name, "state": "ok", "as_of": world.clock()}
            for one in (first, second)]
    read = world.result("health", {"rows": rows}, args={"subject": {"object_refs": [first.ref, second.ref]}},
                        subject=Subject(object_refs=[first.ref, second.ref]), rows=2)
    claims, badges = _badges(world, {"kind": "state", "result_refs": [read.ref], "row": {"object_ref": first.ref}})
    assert claims[0]["verification"]["passed"], claims
    assert badges == ["app02 was found but not answered"]
