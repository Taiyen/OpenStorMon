"""A set read from an object the turn reached through the named one is read from it: no steer to read it apart."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose.asked import _gives
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS

from tests.xbot_map_membership.conftest import ARRAY, OBJECTS, SIBLING

SENTENCE = f'How many volumes are in the pool of storage "{ARRAY}"?'
QUANTITY = f'volumes in the pool of storage "{ARRAY}"'
VOLUMES = ["v-1", "v-2", "v-3", "v-4", "v-5"]


def _steered_apart(gaps: list[Any]) -> list[str]:
    return [gap.told for gap in gaps if "not read from" in gap.told]


def _pools_of_the_array(run_array, array) -> tuple[ObjectRef, Any]:
    stor = array.hold("s-1")
    array.below("s-1", "p-1", kind="pool")
    array.below("p-1", *VOLUMES, kind="volume")
    pools = run_array("relations", {"object_ref": stor.ref, "direction": "children", "kind": "pool"},
                      sentence=SENTENCE)
    assert pools.ok, pools.to_json()
    return stor, pools.answer.refs_out


def _volumes_of(run_array, pool: str) -> str:
    vols = run_array("relations", {"object_ref": pool, "direction": "children", "kind": "volume"}, sentence=SENTENCE)
    assert vols.ok, vols.to_json()
    return vols.answer.refs_out.result_ref


def _picked_pool(store, ctx, from_ref: str) -> str:
    """The pool as a pick from a read makes it: its origin is that read, not the array."""
    name, platform, kind, _parent = OBJECTS["p-1"]
    ref = store.allocate_ref(ctx, "o")
    store.put_object_ref(ctx, ObjectRef(ref=ref, item_id="p-1", class_="storage", platform=platform, kind=kind,
                                        name=name, verified_by="listing", verified_at=SAMPLE_NOW_MS,
                                        status="determined", candidates_found=1,
                                        origin=Origin(turn_seq=1, how="listed", from_ref=from_ref)))
    return ref


def _pool_ref(store, ctx) -> str:
    return next(one.ref for one in store.list_object_refs(ctx) if one.item_id == "p-1")


def test_the_lab_chain_volumes_of_the_pool_under_the_named_array_are_not_steered_to_the_array(
        run_array, array, store, ctx, gaps_over_array):
    # relations from the named array to its pool, then from the pool to its volumes, drafted as a count
    stor, _pools = _pools_of_the_array(run_array, array)
    pool = _pool_ref(store, ctx)
    assert store.get_object_ref(ctx, pool).origin.from_ref == stor.ref
    item = {"form": "count", "about": [pool], "quantity": QUANTITY}
    env, composed, gaps = gaps_over_array(SENTENCE, [{"kind": "count", "result_refs": [_volumes_of(run_array, pool)]}],
                                          [item])
    assert not _steered_apart(gaps), [gap.told for gap in gaps]
    assert not [gap for gap in gaps if gap.form == "count"], [gap.told for gap in gaps]


def test_the_volume_count_beside_the_pool_read_from_the_named_array_gives_the_ask(run_array, array, store, ctx,
                                                                                 gaps_over_array):
    _stor, pools = _pools_of_the_array(run_array, array)
    pool = _pool_ref(store, ctx)
    item = {"form": "count", "about": [pool], "quantity": QUANTITY}
    env, composed, gaps = gaps_over_array(SENTENCE, [{"kind": "count", "result_refs": [pools.result_ref]},
                                                     {"kind": "count", "result_refs": [_volumes_of(run_array, pool)]}],
                                          [item])
    assert gaps == [], [gap.told for gap in gaps]
    assert _gives(env, item, composed.parts[1])


def test_a_pool_picked_from_the_arrays_read_keeps_its_volumes_read_from_the_array(run_array, array, store, ctx,
                                                                                 gaps_over_array):
    _stor, pools = _pools_of_the_array(run_array, array)
    pool = _picked_pool(store, ctx, pools.result_ref)
    item = {"form": "count", "about": [], "quantity": QUANTITY}
    env, composed, gaps = gaps_over_array(SENTENCE, [{"kind": "count", "result_refs": [_volumes_of(run_array, pool)]}],
                                          [item])
    assert not _steered_apart(gaps), [gap.told for gap in gaps]
    assert _gives(env, item, composed.parts[0])


def test_a_pool_listed_in_the_arrays_set_keeps_its_volumes_read_from_the_array(run_array, array, store, ctx,
                                                                              gaps_over_array):
    _stor, pools = _pools_of_the_array(run_array, array)
    pool = _picked_pool(store, ctx, pools.selection_ref)
    item = {"form": "which", "about": [], "quantity": QUANTITY}
    env, composed, gaps = gaps_over_array(SENTENCE, [{"kind": "count", "result_refs": [_volumes_of(run_array, pool)]}],
                                          [item])
    assert not _steered_apart(gaps), [gap.told for gap in gaps]
    assert _gives(env, item, composed.parts[0])


def test_counterexample_volumes_reached_from_another_array_are_still_steered_to_the_named_one(
        run_array, array, gaps_over_array):
    stor = array.hold("s-1")
    sibling = array.hold("s-2")
    array.below("s-2", "w-3", kind="volume")
    vols = run_array("relations", {"object_ref": sibling.ref, "direction": "children", "kind": "volume"},
                     sentence=SENTENCE)
    assert vols.ok, vols.to_json()
    item = {"form": "count", "about": [], "quantity": QUANTITY}
    env, composed, gaps = gaps_over_array(SENTENCE, [{"kind": "count",
                                                      "result_refs": [vols.answer.refs_out.result_ref]}], [item])
    told = _steered_apart(gaps)
    assert len(told) == 1 and f"relations from {stor.ref}" in told[0] and SIBLING not in told[0], told
    assert not _gives(env, item, composed.parts[0])


def test_counterexample_a_pool_picked_from_another_arrays_read_is_not_read_from_the_named_one(
        run_array, array, store, ctx, gaps_over_array):
    stor = array.hold("s-1")
    sibling = array.hold("s-2")
    array.below("s-2", "w-3", kind="volume")
    array.below("p-1", *VOLUMES, kind="volume")
    other = run_array("relations", {"object_ref": sibling.ref, "direction": "children", "kind": "volume"},
                      sentence=SENTENCE)
    assert other.ok, other.to_json()
    pool = _picked_pool(store, ctx, other.answer.refs_out.result_ref)
    item = {"form": "count", "about": [], "quantity": QUANTITY}
    env, composed, gaps = gaps_over_array(SENTENCE, [{"kind": "count", "result_refs": [_volumes_of(run_array, pool)]}],
                                          [item])
    told = _steered_apart(gaps)
    assert len(told) == 1 and f"relations from {stor.ref}" in told[0], told
    assert not _gives(env, item, composed.parts[0])
