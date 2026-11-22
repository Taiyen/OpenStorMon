"""A state read of a listed object that the person's sentence names by a name two objects wear is refused, and both
are left candidates of one question; the row a listing made is never the one meant just because the model picked
it."""

from __future__ import annotations

from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS
from pyxbotagent.tools import identity
from pyxbotagent.testing.ng_rows import search_parents


def _listed(store, ctx, item_id: str) -> str:
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_="virtualization", platform="vmware",
                    kind="vm", name="app01", verified_by="listing", verified_at=SAMPLE_NOW_MS, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="listed"))
    store.put_object_ref(ctx, ref)
    return ref.ref


def _row(item_id: str, host: str) -> dict:
    return {"item_id": item_id, "label": "app01", "hw_type": "vmware", "class": "virtualization", "subsystem": "vm",
            **search_parents(host, f"host-{host}", kind="host")}


def _health(fake_ng) -> None:
    fake_ng.add("GET", "global_status", params={"item_id": "vm-1"}, response=[])


def test_a_listed_object_named_by_a_shared_name_is_a_candidate_of_a_state_read(run, fake_ng, store, ctx):
    first, second = _listed(store, ctx, "vm-1"), _listed(store, ctx, "vm-2")
    fake_ng.add("GET", "architecture/search", params={"search": "app01", "limit": identity.SEARCH_READ},
                response={"metadata": {"start": 0, "end": 199, "max": 1, "page": 0},
                          "items": [_row("vm-1", "esx-a"), _row("vm-2", "esx-b")]})
    outcome = run("health", {"subject": {"object_ref": first}}, sentence="is app01 healthy?")
    assert outcome.refusal_code == "ambiguous_subject"
    assert sorted(outcome.refusal.detail["object_refs"]) == sorted([first, second])
    assert [store.get_object_ref(ctx, ref).status for ref in (first, second)] == ["candidate", "candidate"]
    assert not [path for _method, path, _payload in fake_ng.requests if path == "global_status"]


def test_counterpart_a_state_read_without_a_sentence_reads_the_row(run, fake_ng, store, ctx):
    first = _listed(store, ctx, "vm-1")
    _health(fake_ng)
    run("health", {"subject": {"object_ref": first}})
    assert store.get_object_ref(ctx, first).status == "determined"
    assert not [path for _method, path, _payload in fake_ng.requests if path == "architecture/search"]
