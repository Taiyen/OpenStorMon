"""An empty set result must still store its statement, in words only, so a later page reader can pass it on unchanged."""

from __future__ import annotations

import re

REF = re.compile(r"\b[osrmp]_\d+\b")


def backs_statement(store, ctx, answer):
    assert answer.empty is not None
    assert answer.refs_out.result_ref is not None, f"{answer.tool} says nothing but names no result to rest on"
    result = store.get_result(ctx, answer.refs_out.result_ref)
    assert result.empty == answer.empty
    assert not REF.search(answer.empty.statement), answer.empty.statement
    return result


def test_every_empty_set_operation_says_its_statement_without_refs(call, make_set, store, ctx):
    small, _ = make_set(["id-1", "id-2"])
    large, _ = make_set(["id-1", "id-2", "id-3"])
    other, _ = make_set(["id-7"])
    nothing_a, _ = make_set([])
    nothing_b, _ = make_set([])
    for op, a, b in (("subtract", small, large), ("intersect", small, other), ("union", nothing_a, nothing_b)):
        answer = call("combine_selections", {"op": op, "a": a.ref, "b": b.ref}).answer
        result = backs_statement(store, ctx, answer)
        assert result.complete and answer.extras["size"] == 0


def test_narrowing_an_empty_set_says_so_without_refs(call, make_set, store, ctx):
    nothing, _ = make_set([])
    answer = call("narrow_selection", {"selection_ref": nothing.ref, "name_contains": "db"}).answer
    backs_statement(store, ctx, answer)


def test_reading_an_empty_selection_passes_on_the_statement_of_its_result(call, make_set, store, ctx):
    small, _ = make_set(["id-1"])
    large, _ = make_set(["id-1", "id-2"])
    made = call("combine_selections", {"op": "subtract", "a": small.ref, "b": large.ref}).answer
    page = call("read_selection", {"selection_ref": made.refs_out.selection_ref}).answer
    assert page.refs_out.result_ref == made.refs_out.result_ref
    assert page.empty == made.empty  # the reader words nothing of its own
    backs_statement(store, ctx, page)


def test_an_empty_selection_whose_result_says_nothing_has_no_statement_of_its_own(call, make_set):
    nothing, _ = make_set([])  # a result kept without a stated meaning
    page = call("read_selection", {"selection_ref": nothing.ref}).answer
    assert page.empty is None and page.rows == []
    assert any("no member" in note for note in page.notes)
