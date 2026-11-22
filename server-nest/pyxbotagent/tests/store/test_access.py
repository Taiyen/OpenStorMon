"""The live access check re-reads a result with one exporter/configuration call for every id behind it, over any RefStore."""

from __future__ import annotations

import pytest

from pyxbotagent.core.errors import Refusal
from pyxbotagent.core.refs import (HOUR_MS, Freshness, ObjectRef, Order, Origin, Recipe, Result, Selection,
                             SelectionOrigin, Subject, data_state_of)
from pyxbotagent.store import CONFIGURATION_PATH, FORBIDDEN_SENTENCE, check_result_access, read_checked


@pytest.fixture
def any_store(store):
    return store


def _body(ids: list[str]) -> dict:
    return {"uuids": ids, "typed": True, "properties": []}


def _setup(store, ctx, now: int, *, subject: str = "selection", missing: list[str] | None = None) -> str:
    """o_1 (vm-1), s_1 (vm-1, vm-2, vm-3) and r_1 read for them; vm-3 had no data, and the rows show vm-2 and a
    cell of vm-4."""
    o_ref = store.allocate_ref(ctx, "o")
    store.put_object_ref(ctx, ObjectRef(ref=o_ref, item_id="vm-1", platform="vmware", kind="vm", name="app01",
                                        verified_by="search", verified_at=now, status="determined",
                                        candidates_found=1, origin=Origin(turn_seq=1, how="named")))
    s_ref = store.allocate_ref(ctx, "s")
    r_ref = store.allocate_ref(ctx, "r")
    store.put_selection(ctx, Selection(
        ref=s_ref, recipe=Recipe(tool="list_objects", args={}), item_ids=["vm-1", "vm-2", "vm-3"],
        order=Order(label="by name"), complete=True, total_count=3,
        origin=SelectionOrigin(turn_seq=1, operation="tool"), created_at=now,
        result_ref=r_ref if subject == "scope_with_selection" else None))
    subjects = {
        "selection": Subject(object_refs=[o_ref], selection_ref=s_ref),
        "scope_with_selection": Subject(scope={"platform": "vmware", "kind": "vm"}),
        "scope": Subject(scope={"platform": "vmware", "kind": "vm"}),
    }
    result = Result(ref=r_ref, tool="read_metrics", recipe=Recipe(tool="read_metrics", args={}),
                    subject=subjects[subject], shape="rows", complete=True, freshness=Freshness(read_at=now),
                    missing_ids=["vm-3"] if missing is None else missing, created_at=now,
                    data=data_state_of(None, now_ms=now, hours=1))
    store.put_result(ctx, result, {"rows": [{"item_id": "vm-2", "value": 12.5},
                                            {"cells": [{"text": "db01", "item_id": "vm-4"}]}]})
    return r_ref


def test_visible_objects_serve_the_data_after_one_check(any_store, ctx, clock, fake_ng):
    ref = _setup(any_store, ctx, clock())
    fake_ng.add("POST", CONFIGURATION_PATH, body=_body(["vm-1", "vm-2", "vm-4"]), response=[])
    read = read_checked(any_store, ctx, fake_ng, ref, now_ms=clock())
    assert read.outcome == "data_present" and read.checked_at == clock()
    assert read.data["rows"][0] == {"item_id": "vm-2", "value": 12.5}
    assert (read.access.reload_possible, read.access.selection_ref) == (True, "s_1")
    assert [request[1] for request in fake_ng.requests] == [CONFIGURATION_PATH]


def test_one_object_no_longer_visible_makes_the_whole_result_forbidden(any_store, ctx, clock, fake_ng):
    ref = _setup(any_store, ctx, clock())
    fake_ng.add("POST", CONFIGURATION_PATH, body=_body(["vm-1", "vm-2", "vm-4"]),
                error={"status": 403, "kind": "status", "body": "Item not visible"})
    read = check_result_access(any_store, ctx, fake_ng, ref, now_ms=clock())
    assert (read.outcome, read.data, read.checked_at) == ("forbidden", None, None)
    with pytest.raises(Refusal) as refused:
        read_checked(any_store, ctx, fake_ng, ref, now_ms=clock())
    assert refused.value.code == "no_access" and refused.value.message == FORBIDDEN_SENTENCE


def test_a_missing_object_whose_row_is_stored_is_still_checked(any_store, ctx, clock, fake_ng):
    # vm-2 is missing but still has a row in the data, so it must still be checked; vm-3 has no row at all
    ref = _setup(any_store, ctx, clock(), missing=["vm-2", "vm-3"])
    fake_ng.add("POST", CONFIGURATION_PATH, body=_body(["vm-1", "vm-2", "vm-4"]),
                error={"status": 403, "kind": "status", "body": "Item not visible"})
    read = check_result_access(any_store, ctx, fake_ng, ref, now_ms=clock())
    assert read.outcome == "forbidden" and read.data is None
    assert read.item_ids == ["vm-1", "vm-2", "vm-4"]


def test_a_failed_check_never_serves_the_data(any_store, ctx, clock, fake_ng):
    ref = _setup(any_store, ctx, clock())
    fake_ng.add("POST", CONFIGURATION_PATH, body=_body(["vm-1", "vm-2", "vm-4"]),
                error={"status": 502, "kind": "status", "body": "Bad gateway"})
    with pytest.raises(Refusal) as refused:
        check_result_access(any_store, ctx, fake_ng, ref, now_ms=clock())
    assert refused.value.code == "ng_error"


def test_expired_data_with_its_objects_held_can_be_reloaded(any_store, ctx, clock, fake_ng):
    ref = _setup(any_store, ctx, clock(), subject="scope_with_selection", missing=[])
    clock.advance(25 * HOUR_MS)
    fake_ng.add("POST", CONFIGURATION_PATH, body=_body(["vm-1", "vm-2", "vm-3"]), response=[])
    read = check_result_access(any_store, ctx, fake_ng, ref, now_ms=clock())
    assert read.outcome == "data_expired_identity_present" and read.data is None
    assert (read.access.reload_possible, read.access.selection_ref) == (True, "s_1")
    with pytest.raises(Refusal) as refused:
        read_checked(any_store, ctx, fake_ng, ref, now_ms=clock())
    assert refused.value.code == "result_expired" and refused.value.detail["reload_possible"] is True


def test_expired_data_without_a_held_set_is_never_replaced_silently(any_store, ctx, clock, fake_ng):
    ref = _setup(any_store, ctx, clock(), subject="scope")
    clock.advance(25 * HOUR_MS)
    read = check_result_access(any_store, ctx, fake_ng, ref, now_ms=clock())
    assert (read.outcome, read.access.reload_possible) == ("identity_expired", False)
    assert fake_ng.requests == []
    with pytest.raises(Refusal) as refused:
        read_checked(any_store, ctx, fake_ng, ref, now_ms=clock())
    assert refused.value.code == "selection_expired"


def test_an_unknown_result_is_an_outcome_and_a_wrong_ref_a_refusal(any_store, ctx, clock, fake_ng):
    assert check_result_access(any_store, ctx, fake_ng, "r_7", now_ms=clock()).outcome == "unknown_ref"
    with pytest.raises(Refusal) as refused:
        check_result_access(any_store, ctx, fake_ng, "s_1", now_ms=clock())
    assert refused.value.code == "wrong_ref_kind"
