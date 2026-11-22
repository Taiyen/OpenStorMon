"""The .40 pool turn replayed: nothing the person reads names a ref or a key NG gives a label for."""

from __future__ import annotations

from .conftest import USED, column_of, refs_seen, seen_texts, table_of

QUESTION = "Are any storage pools more than 70% full?"


def _pools_over_70(bench) -> tuple[dict, object, object]:
    """The turn's calls with the two passing values as the condition, as a threshold on this key goes to the metric."""
    bench.capabilities()
    listed = bench.list_pools(sentence=QUESTION)
    bench.configuration()
    narrowed = bench.run("narrow_selection", {"selection_ref": listed.refs_out.selection_ref,
                                              "conditions": [{"key": USED, "op": "in", "value": [75.45, 74.24]}]},
                         sentence=QUESTION)
    message = bench.compose({"kind": "count", "result_refs": [narrowed.refs_out.result_ref]},
                            asked=[{"form": "which", "about": [listed.refs_out.selection_ref]}])
    return message, listed, narrowed


def test_the_replayed_pool_answer_shows_no_ref_and_no_raw_key(bench):
    message, _listed, _narrowed = _pools_over_70(bench)

    table = table_of(message)
    assert [row[0]["text"] for row in table["config"]["rows_inline"]] == ["DP_Pool_00", "DP_Pool_01"]
    assert refs_seen(message) == [], refs_seen(message)
    assert not [text for text in seen_texts(message) if USED in text], seen_texts(message)


def test_the_property_column_is_headed_by_ngs_label_with_its_unit(bench):
    message, _listed, _narrowed = _pools_over_70(bench)

    used = column_of(table_of(message), USED)
    assert (used["label"], used["unit"]) == ("Capacity Used", "%")


def test_a_narrowed_set_says_the_order_of_the_listing_it_came_from(bench, store, ctx):
    message, listed, narrowed = _pools_over_70(bench)

    parent = store.get_selection(ctx, listed.refs_out.selection_ref)
    child = store.get_selection(ctx, narrowed.refs_out.selection_ref)
    assert child.order.label == parent.order.label == "in the order NG listed them"
    assert table_of(message)["config"]["order"] == "in the order XorMon listed them"
