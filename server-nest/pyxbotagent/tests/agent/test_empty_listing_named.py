from __future__ import annotations

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.parts import EmptyMeaning
from pyxbotagent.core.refs import Freshness, ObjectRef, Origin, Recipe, Result, Subject, pending_data
from pyxbotagent.testing import StaticCatalog


def _held(store, ctx, clock, name: str, kind: str, label: str | None) -> ObjectRef:
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=f"id-{name}", platform="vmware", kind=kind, name=name,
                    verified_by="search", verified_at=clock(), status="determined", candidates_found=1,
                    origin=Origin(turn_seq=1, how="named", phrase=name), kind_label=label)
    store.put_object_ref(ctx, ref)
    return ref


def _empty_listing(store, ctx, clock, scope, args=None) -> Result:
    now = clock()
    return store.put_result(ctx, Result(
        ref=store.allocate_ref(ctx, "r"), tool="list_objects",
        recipe=Recipe(tool="list_objects", args=dict(args or {"scope": scope})), subject=Subject(scope=scope),
        shape="value", summary={"count": 0, "count_only": True},
        empty=EmptyMeaning(statement="No object was returned for this request.", does_not_mean=["none exist"]),
        complete=True, freshness=Freshness(read_at=now), data=pending_data(now), created_at=now),
        {"count": 0, "count_only": True})


def _said(store, ctx, clock, fake_ng, result: Result) -> str:
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={result.ref})
    message = build_message(compose_answer([{"kind": "count", "result_refs": [result.ref]}], env),
                            thread_id=ctx.thread_id, turn_seq=1, created_at=clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message")
    return message["claims"][0]["text"]


def test_an_empty_listing_under_a_container_names_its_kind_and_the_container(store, ctx, clock, fake_ng):
    cluster = _held(store, ctx, clock, "DR", "cluster", "Cluster")
    _held(store, ctx, clock, "vmfs-prod-01", "datastore", "Datastore")
    result = _empty_listing(store, ctx, clock, {"platform": "vmware", "kind": "datastore",
                                                "container_ref": cluster.ref})
    assert _said(store, ctx, clock, fake_ng, result) == "XorMon lists none of the vmware Datastores under DR now."


def test_counterpart_a_listing_under_a_condition_keeps_the_words_of_what_it_was_narrowed_to(store, ctx, clock,
                                                                                          fake_ng):
    scope = {"platform": "vmware", "kind": "vm"}
    result = _empty_listing(store, ctx, clock, scope, args={"scope": scope, "conditions": [
        {"key": "power_state", "op": "eq", "value": "off"}]})
    said = _said(store, ctx, clock, fake_ng, result)
    assert "XorMon lists none of" not in said
