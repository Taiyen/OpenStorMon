"""A column a narrowing adds for a property is headed by NG's label with its unit, never by the property's key."""

from __future__ import annotations

from .conftest import USED, column_of, seen_texts, table_of


def _narrowed_table(bench, *, metrics: bool = True, measure: bool = True, typed: dict | None = None) -> dict:
    if measure:
        bench.capabilities(metrics=metrics)
    listed = bench.list_pools()
    bench.configuration(typed=typed)
    narrowed = bench.run("narrow_selection", {"selection_ref": listed.refs_out.selection_ref,
                                              "conditions": [{"key": USED, "op": "in", "value": [75.45, 74.24]}]})
    return bench.compose({"kind": "count", "result_refs": [narrowed.refs_out.result_ref]})


def test_a_key_ngs_rows_leave_unlabelled_takes_the_label_of_ngs_metric_of_that_key(bench, store, ctx):
    # the held ref is relabelled so only NG's metric definition can give the expected label
    ref = bench.capabilities()
    held = store.get_measure_ref(ctx, ref)
    store.put_measure_ref(ctx, held.model_copy(update={"label": "Used (held)"}))
    used = column_of(table_of(_narrowed_table(bench, measure=False)), USED)

    assert (used["label"], used["unit"], used["unit_key"]) == ("Capacity Used", "%", "percent")


def test_the_measure_the_thread_holds_names_the_key_when_no_definition_is_cached(bench):
    used = column_of(table_of(_narrowed_table(bench, metrics=False)), USED)

    assert (used["label"], used["unit"]) == ("Capacity Used", "%")


def test_counterexample_a_property_ng_labels_itself_keeps_ngs_label_and_unit(bench):
    typed = {"label": "Used capacity", "unit": "percent"}
    used = column_of(table_of(_narrowed_table(bench, typed=typed)), USED)

    assert (used["label"], used["unit"]) == ("Used capacity", "%")


def test_counterexample_a_key_ng_labels_nowhere_is_said_as_words(bench):
    message = _narrowed_table(bench, measure=False)

    used = column_of(table_of(message), USED)
    assert (used["label"], used["unit"]) == ("capacity used percent", None)
    assert not [text for text in seen_texts(message) if USED in text], seen_texts(message)
