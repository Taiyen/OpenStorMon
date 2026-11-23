"""F24 (factory follow-ups round, 11 Oct): "which brocade ports are unused?" then "only those on brocade01" narrowed
the ports with container_ref brocade01 and the count was refused as read over every port: the narrowing was followed
only to its source set. A narrowing kept to the members under a container is under it, as a listing of its scope."""

from __future__ import annotations

from types import SimpleNamespace

from pyxbotagent.compose.asked import _under
from pyxbotagent.core.refs import GrainCount, Order, Recipe, Selection, SelectionOrigin
from pyxbotagent.testing import SAMPLE_NOW_MS


def _set(store, ctx, tool: str, args: dict) -> str:
    made = Selection(ref=store.allocate_ref(ctx, "s"), recipe=Recipe(tool=tool, args=args), item_ids=["p-1", "p-2"],
                     grains=[GrainCount(platform="sanbrcd", kind="port", count=2)],
                     order=Order(label="in the order NG listed them"), complete=True, total_count=2,
                     origin=SelectionOrigin(turn_seq=1, operation="tool"), created_at=SAMPLE_NOW_MS)
    store.put_selection(ctx, made)
    return made.ref


def test_a_narrowing_to_the_asked_container_is_under_it_and_to_another_is_not(store, ctx):
    env = SimpleNamespace(store=store, ctx=ctx)
    ports = _set(store, ctx, "list_objects", {"scope": {"platform": "sanbrcd", "kind": "port"}})
    on_switch = _set(store, ctx, "narrow_selection", {"selection_ref": ports, "container_ref": "o_21"})
    unused = _set(store, ctx, "narrow_selection", {"selection_ref": ports, "conditions": [
        {"key": "state", "op": "eq", "value": "unused"}]})
    assert _under(env, on_switch, {"o_21"})
    assert not _under(env, on_switch, {"o_22"})
    # a narrowing by a condition alone is under what its source set is under, and the whole kind is under nothing
    assert not _under(env, unused, {"o_21"})
