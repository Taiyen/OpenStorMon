"""Only a set whose listing stopped before NG's count is read whole, and only by the scope that listing named."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.core.refs import (Freshness, GrainCount, Order, Recipe, Result, Selection, SelectionOrigin, Subject,
                                   pending_data)
from pyxbotagent.testing import SAMPLE_NOW_MS
from pyxbotagent.tools.sets import relisted_scope

LISTED = {"row_kind": "object", "rows_are": "monitored objects"}
POOLS = {"class": "storage", "kind": "pool"}


@pytest.fixture
def held(store, ctx):
    """A stored set with the result its rows came with; `counted` is what NG counted when it was made."""

    def build(ids: list[str], *, counted: int, tool: str = "list_objects", args: dict[str, Any] | None = None,
              summary: dict[str, Any] | None = None, derived_from: list[str] | None = None,
              platform: str = "3par", kind: str = "pool", complete: bool | None = None) -> Selection:
        result_ref, selection_ref = store.allocate_ref(ctx, "r"), store.allocate_ref(ctx, "s")
        recipe = Recipe(tool=tool, args=args if args is not None else {"scope": POOLS})
        whole = counted == len(ids) and not derived_from if complete is None else complete
        store.put_result(ctx, Result(
            ref=result_ref, tool=tool, recipe=recipe, subject=Subject(selection_ref=selection_ref), shape="rows",
            row_count=len(ids), summary=dict(LISTED if summary is None else summary), complete=whole,
            freshness=Freshness(read_at=SAMPLE_NOW_MS), data=pending_data(SAMPLE_NOW_MS), created_at=SAMPLE_NOW_MS),
            {"rows": [{"item_id": one, "hw_type": platform, "subsystem": kind} for one in ids]})
        made = Selection(ref=selection_ref, recipe=recipe, item_ids=ids,
                         grains=[GrainCount(platform=platform, kind=kind, count=len(ids))] if ids else [],
                         order=Order(label="in the order NG listed them"), complete=whole, total_count=counted,
                         origin=SelectionOrigin(turn_seq=1, operation="narrow" if derived_from else "tool",
                                                derived_from=derived_from or []),
                         result_ref=result_ref, created_at=SAMPLE_NOW_MS)
        store.put_selection(ctx, made)
        return made

    return build


IDS = [f"id-{n}" for n in range(20)]


def test_a_listing_cut_before_ngs_count_is_read_as_its_scope(held, store, tctx):
    assert relisted_scope(tctx, store, held(IDS, counted=49)) == {"kind": "pool", "class": "storage"}
    under = held(IDS, counted=49, args={"scope": {"kind": "pool", "platforms": ["3PAR", "unity"]}})
    assert relisted_scope(tctx, store, under) == {"kind": "pool", "platforms": ["3par", "unity"]}


def test_a_narrowing_by_platform_of_a_cut_listing_keeps_that_platform(held, store, tctx):
    parent = held(IDS, counted=49)
    narrowed = held(IDS[:5], counted=5, tool="narrow_selection", derived_from=[parent.ref],
                    args={"selection_ref": parent.ref, "platforms": ["3par"]})
    assert relisted_scope(tctx, store, narrowed) == {"kind": "pool", "class": "storage", "platforms": ["3par"]}


def test_counterexample_a_whole_set_is_never_read_again(held, store, tctx):
    assert relisted_scope(tctx, store, held(IDS, counted=20)) is None


@pytest.mark.parametrize("more", [{"names": ["CPG_01"]}, {"conditions": [{"key": "status", "op": "eq",
                                                                          "value": "online"}]}])
def test_counterexample_a_listing_by_names_or_conditions_is_only_its_ids(held, store, tctx, more):
    assert relisted_scope(tctx, store, held(IDS, counted=49, args={"scope": POOLS, **more})) is None


def test_counterexample_a_set_short_of_members_for_another_reason_is_only_its_ids(held, store, tctx):
    # NG counted what the listing held: members are missing because they are hidden or did not come back
    short = held(IDS, counted=20, complete=False)
    assert relisted_scope(tctx, store, short) is None


@pytest.mark.parametrize("narrowing", [{"object_refs": ["o_1", "o_2"]}, {"name_contains": "CPG"},
                                       {"conditions": [{"key": "capacity_used_percent", "op": "gt", "value": 70}]}])
def test_counterexample_a_narrowing_ng_cannot_say_as_a_scope_is_only_its_ids(held, store, tctx, narrowing):
    parent = held(IDS, counted=49)
    narrowed = held(IDS[:2], counted=2, tool="narrow_selection", derived_from=[parent.ref],
                    args={"selection_ref": parent.ref, **narrowing})
    assert relisted_scope(tctx, store, narrowed) is None


def test_counterexample_sets_that_are_no_listing_are_only_their_ids(held, store, tctx):
    searched = held(IDS, counted=49, tool="search_objects", args={"query": "CPG"})
    measured = held(IDS, counted=49, tool="read_metrics", summary={"row_kind": "measurement"},
                    args={"subject": {"scope": POOLS}, "measure_ref": "m_1", "period": {"kind": "latest"}})
    related = held(IDS, counted=49, tool="relations", summary={"row_kind": "related_object"},
                   args={"object_ref": "o_1", "direction": "children", "kind": "pool"})
    for one in (searched, measured, related):
        assert relisted_scope(tctx, store, one) is None, one.recipe.tool


def test_counterexample_ngs_own_bookkeeping_rows_are_never_read_by_a_scope(held, store, tctx):
    tables = held(IDS, counted=49, args={"scope": {"kind": "table"}}, platform="postgres", kind="table")
    assert relisted_scope(tctx, store, tables) is None
    own = held(IDS, counted=49, args={"scope": {"kind": "table", "platform": "timescaledb"}},
               platform="timescaledb", kind="table")
    assert relisted_scope(tctx, store, own) is None
    other = held(IDS, counted=49, args={"scope": {"kind": "table", "platform": "postgres"}}, platform="postgres",
                 kind="table")
    assert relisted_scope(tctx, store, other) == {"kind": "table", "platforms": ["postgres"]}
