"""Narrowing under an ambiguous container name must be refused, not silently pick one candidate for the user."""

from __future__ import annotations

from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS

IDS = ["ds-1", "ds-2", "ds-3"]


def _cluster(store, ctx, item_id, *, status, found):
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, platform="vmware", kind="cluster",
                    name="Production", verified_by="search", verified_at=SAMPLE_NOW_MS, status=status,
                    candidates_found=found, origin=Origin(turn_seq=1, how="named", phrase="Production"))
    store.put_object_ref(ctx, ref)
    return ref


def test_a_candidate_container_is_asked_about_before_anything_is_read(call, make_set, fake_ng, store, ctx):
    sel, _ = make_set(IDS)
    first = _cluster(store, ctx, "cl-1", status="candidate", found=3)
    second = _cluster(store, ctx, "cl-2", status="candidate", found=3)
    third = _cluster(store, ctx, "cl-3", status="candidate", found=3)
    before = len(store.list_selections(ctx))
    outcome = call("narrow_selection", {"selection_ref": sel.ref, "container_ref": second.ref})
    assert outcome.refusal_code == "ambiguous_subject"
    assert set(outcome.refusal.detail["object_refs"]) == {first.ref, second.ref, third.ref}
    assert fake_ng.requests == []
    assert len(store.list_selections(ctx)) == before


def test_a_settled_container_narrows(call, make_set, fake_ng, store, ctx):
    sel, _ = make_set(IDS)
    cluster = _cluster(store, ctx, "cl-1", status="determined", found=1)
    fake_ng.add("POST", "exporter/configuration", body={"uuids": IDS, "typed": True, "properties": []},
                response=[{"item_id": one, "label": one, "hw_type": "vmware", "subsystem": "datastore",
                           "parent": "dc", "configuration": {}} for one in IDS])
    fake_ng.add("GET", "architecture/relations/cl-1", params={"direction": "children"},
                response={"items": [{"item_id": "ds-2"}, {"item_id": "ds-3"}], "items_dropped": 0})
    answer = call("narrow_selection", {"selection_ref": sel.ref, "container_ref": cluster.ref}).answer
    assert store.get_selection(ctx, answer.refs_out.selection_ref).item_ids == ["ds-2", "ds-3"]
    assert answer.narrowed.by == "directly under cluster Production"
