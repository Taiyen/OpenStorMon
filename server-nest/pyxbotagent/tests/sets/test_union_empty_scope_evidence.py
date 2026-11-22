"""A union keeps proof of complete empty reads without inventing members."""
import pytest
from pyxbotagent.core.parts import SET_NOTE


def union(call, a, b):
    result = call("combine_selections", {"op": "union", "a": a.ref, "b": b.ref})
    assert result.ok, result.refusal
    return result.answer


def covered(answer):
    return {(one.platform, one.kind) for one in answer.coverage.platforms if one.status == "covered"} if answer.coverage else set()


def test_union_keeps_empty_scope_and_source_note_through_another_union(call, make_set, allow, store, ctx):
    a, _ = make_set(["v1"], summary={SET_NOTE: "Only stored interfaces were searched."})
    b, _ = make_set([], args={"scope": {"platform": "unix", "kind": "server"}}, tool="find_by_address",
                    summary={SET_NOTE: "Only stored interfaces were searched."})
    allow(["v1"])
    first = union(call, a, b)
    assert covered(first) == {("unix", "server")}
    kept = store.get_selection(ctx, first.refs_out.selection_ref)
    assert kept.item_ids == ["v1"] and sum(g.count for g in kept.grains) == 1
    assert first.summary[SET_NOTE] == "Only stored interfaces were searched."
    c, _ = make_set([], args={"scope": {"platform": "other", "kind": "server"}})
    second = union(call, kept, c)
    assert covered(second) == {("unix", "server"), ("other", "server")}
    saved = store.get_result(ctx, second.refs_out.result_ref)
    assert saved.coverage == second.coverage


@pytest.mark.parametrize("complete,tool", [(False, "list_objects"), (True, "read_metrics")])
def test_incomplete_or_value_empty_read_cannot_prove_empty_inventory(call, make_set, allow, complete, tool):
    a, _ = make_set(["v1"])
    b, _ = make_set([], args={"scope": {"platform": "unix", "kind": "server"}}, complete=complete, tool=tool)
    allow(["v1"])
    assert not covered(union(call, a, b))


def test_non_union_does_not_add_the_other_sets_scope(call, make_set, allow):
    a, _ = make_set(["v1"])
    b, _ = make_set([], args={"scope": {"platform": "unix", "kind": "server"}})
    result = call("combine_selections", {"op": "intersect", "a": a.ref, "b": b.ref})
    assert result.ok
    assert not covered(result.answer)


def test_union_keeps_a_searched_platform_with_no_rows_inside_a_positive_scope(call, make_set, allow):
    a, _ = make_set(["v1"], args={"scope": {"platforms": ["vmware", "other"], "kind": "vm"}})
    b, _ = make_set([], args={"scope": {"platform": "unix", "kind": "server"}})
    allow(["v1"])
    answer = union(call, a, b)
    assert covered(answer) == {("vmware", "vm"), ("other", "vm"), ("unix", "server")}
