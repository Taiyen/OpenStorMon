"""A set made from others says its order in the words of the sets it came from, never by their refs."""

from __future__ import annotations

import pytest

from pyxbotagent.core.ids import is_ref
from pyxbotagent.testing.shown import shown
from pyxbotagent.core.refs import Order

from .conftest import POOL_ROWS, USED, refs_seen, table_of

LISTED = "in the order NG listed them"


#: The pools that keep the property, so every member is compared and the narrowing is whole.
KEPT = [one for one in POOL_ROWS if one[4] is not None]


def _listed_and_narrowed(bench, store, ctx):
    bench.capabilities()
    listed = bench.list_pools(KEPT)
    bench.configuration(rows=KEPT)
    narrowed = bench.run("narrow_selection", {"selection_ref": listed.refs_out.selection_ref,
                                              "conditions": [{"key": USED, "op": "in", "value": [75.45, 74.24]}]})
    return (store.get_selection(ctx, listed.refs_out.selection_ref),
            store.get_selection(ctx, narrowed.refs_out.selection_ref))


def _words(label: str) -> list[str]:
    return [word.strip(".,;:()") for word in label.split()]


@pytest.mark.parametrize("op", ["intersect", "subtract"])
def test_an_intersection_or_difference_keeps_the_first_sets_own_order_words(bench, store, ctx, op):
    whole, passed = _listed_and_narrowed(bench, store, ctx)
    ids = [one for one in whole.item_ids if (one in passed.item_ids) == (op == "intersect")]
    bench.allow(ids)

    combined = bench.run("combine_selections", {"op": op, "a": whole.ref, "b": passed.ref})

    made = store.get_selection(ctx, combined.refs_out.selection_ref)
    assert made.order.label == whole.order.label == LISTED
    assert combined.page.order == LISTED


def test_a_union_says_both_orders_in_words(bench, store, ctx):
    whole, passed = _listed_and_narrowed(bench, store, ctx)
    store.put_selection(ctx, passed.model_copy(update={"order": Order(by="name", direction="asc", label="by name")}))
    bench.allow(passed.item_ids + [one for one in whole.item_ids if one not in passed.item_ids])

    combined = bench.run("combine_selections", {"op": "union", "a": passed.ref, "b": whole.ref})

    label = store.get_selection(ctx, combined.refs_out.selection_ref).order.label
    assert label.startswith("by name") and label.endswith(LISTED), label
    assert not [word for word in _words(label) if is_ref(word)], label


def test_the_table_of_a_combined_set_names_no_ref(bench, store, ctx):
    whole, passed = _listed_and_narrowed(bench, store, ctx)
    ids = [one for one in whole.item_ids if one not in passed.item_ids]
    bench.allow(ids)
    combined = bench.run("combine_selections", {"op": "subtract", "a": whole.ref, "b": passed.ref})

    message = bench.compose({"kind": "count", "result_refs": [combined.refs_out.result_ref]})

    table = table_of(message)
    assert table["config"]["total_rows"] == len(KEPT) - 2
    assert table['config']['order'] == shown(LISTED)
    assert refs_seen(message) == [], refs_seen(message)
