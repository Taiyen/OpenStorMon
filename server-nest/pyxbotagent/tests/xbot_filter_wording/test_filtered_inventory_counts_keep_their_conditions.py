"""A count names the predicates of its trusted inventory read in both prose and title."""

from __future__ import annotations

import pytest

from pyxbotagent.core.envelope import empty_meaning
from pyxbotagent.core.refs import Column, Freshness, Recipe, Result, Subject, pending_data

from .conftest import SCOPE


def _held(bench, *, count=2, conditions=None, count_only=True, complete=True, rows=None, empty=False, judged=None):
    args = {"scope": SCOPE, "count_only": count_only}
    if conditions is not None:
        args["conditions"] = conditions
    rows = rows or []
    data = {"count": count, "count_only": True} if count_only else {"rows": rows}
    result = Result(ref=bench.store.allocate_ref(bench.ctx, "r"), tool="list_objects",
                    recipe=Recipe(tool="list_objects", args=args), subject=Subject(scope=SCOPE),
                    shape="value" if count_only else "rows", row_count=len(rows),
                    columns=[Column(key="name", label="Name", kind="text")],
                    summary={"count": count, "count_only": count_only, "judged": judged}, complete=complete,
                    empty=empty_meaning("list_objects") if empty else None,
                    freshness=Freshness(read_at=bench.clock()), data=pending_data(bench.clock()),
                    created_at=bench.clock())
    bench.store.put_result(bench.ctx, result, data)
    bench.fresh.add(result.ref)
    return result


def _compose(bench, *results):
    return bench.compose(*[{"kind": "count", "result_refs": [result.ref],
                           "note": "Untrusted invention: all production volumes"} for result in results])


def _assert_words(message, words, count=2):
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["count"] == count, claim
    block = next(one for one in message["blocks"] if one["type"] in ("table", "value"))
    for text in (claim["text"], block["title"]):
        assert words in text
        assert "Untrusted invention" not in text and "production volumes" not in text
    return claim, block


def test_filtered_and_unfiltered_counts_of_the_same_scope_say_what_each_counts(bench):
    conditions = [{"key": "allocation_pool", "op": "eq", "value": "Reserve"}]
    for count, extra in ((2, {"conditions": conditions}), (20, {})):
        bench.ng.add("POST", "architecture/items",
                     body={"subject": {"hw_type": "nutanix", "subsystem": "vm"}, "count": True, **extra},
                     response={"count": count})
    selected = bench.run("list_objects", {"scope": SCOPE, "conditions": conditions, "count_only": True})
    unfiltered = bench.run("list_objects", {"scope": SCOPE, "count_only": True})
    filtered = bench.store.get_result(bench.ctx, selected.refs_out.result_ref)
    whole = bench.store.get_result(bench.ctx, unfiltered.refs_out.result_ref)
    message = _compose(bench, filtered, whole)
    selected, all_objects = message["claims"]
    blocks = [one for one in message["blocks"] if one["type"] == "value"]
    assert [selected["count"], all_objects["count"]] == [2, 20]
    assert all(one["verification"]["passed"] for one in message["claims"])
    assert 'matching "allocation_pool is Reserve"' in selected["text"]
    assert 'matching "allocation_pool is Reserve"' in blocks[0]["title"]
    assert all_objects["text"] == "XorMon counts 20 Nutanix VMs."
    assert blocks[1]["title"] == "20 Nutanix VMs"


@pytest.mark.parametrize("conditions, words", [
    ([{"key": "tenant", "op": "neq", "value": "archive"}], "tenant is not archive"),
    ([{"key": "description", "op": "contains", "value": "cold tier"}], "description contains cold tier"),
    ([{"key": "free_bytes", "op": "ge", "value": 2048, "unit": "MiB"}], "free_bytes at least 2048 MiB"),
    ([{"key": "age", "op": "lt", "value": 0.5}, {"key": "region", "op": "eq", "value": "East"}],
     "age below 0.5; region is East"),
    ([{"key": "label", "op": "eq", "value": "objects reports tags"}], "label is objects reports tags"),
])
def test_arbitrary_predicates_and_values_survive_a_singular_count(bench, conditions, words):
    _assert_words(_compose(bench, _held(bench, count=1, conditions=conditions)), words, count=1)


@pytest.mark.parametrize("count, complete", [(2, True), (12, False)])
def test_listing_titles_keep_conditions_and_partial_count_safety(bench, count, complete):
    rows = [{"item_id": f"vm-{n}", "name": f"vm-{n}", "platform": "nutanix", "kind": "vm"}
            for n in range(2)]
    result = _held(bench, count=count, count_only=False, complete=complete, rows=rows,
                   conditions=[{"key": "retention", "op": "gt", "value": 30, "unit": "days"}])
    claim, block = _assert_words(_compose(bench, result), "retention above 30 days", count=count)
    assert block["config"]["total_rows"] == 2
    assert claim["complete"] is complete
    if not complete:
        assert "2 listed" in block["title"] and "At least" not in claim["text"]


def test_a_condition_not_checked_for_every_object_keeps_the_lower_bound(bench):
    rows = [{"item_id": f"vm-{n}", "name": f"vm-{n}"} for n in range(2)]
    result = _held(bench, count=12, count_only=False, complete=False, rows=rows,
                   conditions=[{"key": "size", "op": "le", "value": 4, "unit": "GiB"}],
                   judged={"passed": 2, "not_passed": 7, "undecided": 3})
    claim, block = _assert_words(_compose(bench, result), "size at most 4 GiB")
    assert claim["complete"] is False
    assert claim["text"].startswith("At least 2 ") and block["title"].startswith("At least 2 ")
    assert "3 more could not be checked" in claim["text"]
    assert "not all checked" in block["title"]


@pytest.mark.parametrize("count", [None, "2", True])
def test_an_invalid_filtered_count_is_never_invented_or_coerced(bench, count):
    result = _held(bench, count=count, conditions=[{"key": "pool", "op": "eq", "value": "Reserve"}])
    message = _compose(bench, result)
    assert not any(claim["kind"] == "count" and claim["verification"]["passed"] for claim in message["claims"])


def test_a_filtered_empty_count_does_not_establish_absence_of_the_scope(bench):
    result = _held(bench, count=0, empty=True, conditions=[{"key": "pool", "op": "eq", "value": "Reserve"}])
    message = _compose(bench, result)
    assert not any(claim["kind"] in ("count", "absence") and claim["verification"]["passed"]
                   for claim in message["claims"])
