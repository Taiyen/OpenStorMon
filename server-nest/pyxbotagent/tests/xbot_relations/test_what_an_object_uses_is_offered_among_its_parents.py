"""NG often lists what an object uses among its parents, so a kind found only there is offered as a parents read."""

from __future__ import annotations

DATASTORES = {"direction": "children", "kind": "datastore"}


def test_the_datastores_a_host_uses_are_offered_among_its_parents(run, estate):
    row = estate.row
    host = estate.hold("e-1", "esx-1", "virtx", "esx")
    estate.below("e-1", kind="datastore")
    estate.below("e-1", row("m-1", "vm-1", "virtx", "vm"))
    estate.below("m-1")
    estate.above("e-1", row("d-1", "ds-1", "virtx", "datastore"), kind="datastore")
    estate.maps("virtx")

    one_step = run("relations", {"object_ref": host.ref, **DATASTORES}).refusal
    walked = run("relations", one_step.detail["retry_with"]).refusal
    assert walked.code == "unsupported"
    assert "Among its parents NG lists 1 object of kind 'datastore'." in walked.message
    assert walked.detail["retry_with"] == {"object_ref": host.ref, "direction": "parents", "kind": "datastore"}
    answer = run("relations", walked.detail["retry_with"]).answer
    assert [one["name"] for one in answer.rows] == ["ds-1"]


def test_a_vm_nothing_is_related_below_offers_its_parents_of_the_kind(run, estate):
    row = estate.row
    vm = estate.hold("m-1", "vm-1", "virtx", "vm")
    estate.below("m-1", kind="datastore")
    estate.below("m-1")
    estate.above("m-1", row("d-1", "ds-1", "virtx", "datastore"), row("d-2", "ds-2", "virtx", "datastore"),
                 kind="datastore")
    estate.maps("virtx")
    refusal = run("relations", {"object_ref": vm.ref, **DATASTORES}).refusal
    assert refusal.code == "unsupported" and "Among its parents NG lists 2 objects" in refusal.message
    assert refusal.detail["retry_with"] == {"object_ref": vm.ref, "direction": "parents", "kind": "datastore"}


def test_parents_of_another_kind_offer_nothing(run, estate):
    # the counterpart: the parents are read with the kind asked, and none of it sits there
    vm = estate.hold("m-1", "vm-1", "virtx", "vm")
    estate.below("m-1", kind="datastore")
    estate.below("m-1")
    estate.above("m-1", kind="datastore")
    estate.maps("virtx")
    refusal = run("relations", {"object_ref": vm.ref, **DATASTORES}).refusal
    assert refusal.code == "unsupported" and "parents" not in refusal.message
    assert "retry_with" not in refusal.detail
