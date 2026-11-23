"""What none of an intersection or difference kept is said in words, never hidden for naming the sets by ref."""

from __future__ import annotations

import pytest

from pyxbotagent.compose.plain import UNSAID

from .conftest import POOL_ROWS, USED, refs_seen

KEPT = [one for one in POOL_ROWS if one[4] is not None]


@pytest.mark.parametrize("op,words", [("intersect", "members also in the other set"),
                                      ("subtract", "members not in the other set")])
def test_none_kept_by_a_combine_is_said_with_its_narrowing(bench, store, ctx, op, words):
    bench.capabilities()
    listed = bench.list_pools(KEPT)
    bench.configuration(rows=KEPT)
    high = bench.run("narrow_selection", {"selection_ref": listed.refs_out.selection_ref,
                                          "conditions": [{"key": USED, "op": "in", "value": [75.45, 74.24]}]})
    other = listed
    if op == "intersect":
        bench.configuration(rows=KEPT)
        other = bench.run("narrow_selection", {"selection_ref": listed.refs_out.selection_ref,
                                               "conditions": [{"key": USED, "op": "in", "value": [51.64, 55.32]}]})
    bench.allow([])
    combined = bench.run("combine_selections", {"op": op, "a": high.refs_out.selection_ref,
                                                "b": other.refs_out.selection_ref})

    message = bench.compose({"kind": "none_passed", "result_refs": [combined.refs_out.result_ref]})

    [claim] = message["claims"]
    assert claim["text"] == f'None of the 2 objects matched "{words}".', claim["text"]
    assert UNSAID not in claim["text"] and refs_seen(message) == [], refs_seen(message)
