"""A set's members of one platform and kind are one count, whether the thread holds refs for some of them (which
know their class) or only rows (which may not): a breakdown never says one kind twice."""

from __future__ import annotations

import pytest

from pyxbotagent.compose.display import DisplayNames
from pyxbotagent.compose.facts import _scope_label
from pyxbotagent.compose.sentences import join_platform_kind
from pyxbotagent.core.refs import (Freshness, GrainCount, ObjectRef, Order, Origin, Recipe, Result, Selection,
                                   SelectionOrigin, Subject, pending_data)
from pyxbotagent.testing import SAMPLE_NOW_MS
from pyxbotagent.tools.sets import _grains, _Members

GRAINS = [("san", "sanbrcd", "sanport", "SAN Brocade", "SAN Port"),
          ("tape", "ibmts4500", "drive", "TS4500 Tape Library", "Drive")]


def _held(store, ctx, item_id: str, klass: str, platform: str, kind: str) -> None:
    store.put_object_ref(ctx, ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_=klass,
                                        platform=platform, kind=kind, name=item_id, verified_by="listing",
                                        verified_at=SAMPLE_NOW_MS, status="determined", candidates_found=1,
                                        origin=Origin(turn_seq=1, how="listed")))


@pytest.mark.parametrize(("klass", "platform", "kind", "_platform_label", "_kind_label"), GRAINS)
def test_members_with_refs_and_rows_without_a_class_are_one_grain(store, tctx, klass, platform, kind,
                                                                  _platform_label, _kind_label):
    # the first page of members got refs (with the class); the rest are rows NG gave without one
    for number in range(4):
        _held(store, tctx.call, f"{kind}-{number}", klass, platform, kind)
    rows = [{"item_id": f"{kind}-{number}", "platform": platform, "kind": kind} for number in range(8)]
    grains = _grains(rows, _Members(tctx, store))
    assert [(one.class_, one.platform, one.kind, one.count) for one in grains] == [(klass, platform, kind, 8)]


@pytest.mark.parametrize(("klass", "platform", "kind", "platform_label", "kind_label"), GRAINS)
def test_a_stored_set_counted_in_two_parts_says_its_kind_once(store, ctx, clock, klass, platform, kind,
                                                              platform_label, kind_label):
    now = clock()
    recipe = Recipe(tool="narrow_selection", args={})
    own = Selection(ref=store.allocate_ref(ctx, "s"), recipe=recipe, item_ids=[f"i-{n}" for n in range(8)],
                    grains=[GrainCount(class_=klass, platform=platform, kind=kind, count=4),
                            GrainCount(class_=None, platform=platform, kind=kind, count=4)],
                    order=Order(label="in the order NG listed them"), complete=True, total_count=8,
                    origin=SelectionOrigin(turn_seq=1, operation="narrow"), created_at=now)
    result = Result(ref=store.allocate_ref(ctx, "r"), tool="narrow_selection", recipe=recipe,
                    subject=Subject(selection_ref=own.ref), shape="rows", complete=True,
                    freshness=Freshness(read_at=now), data=pending_data(now), created_at=now)
    names = DisplayNames(platforms={platform: platform_label}, kinds={(platform, kind): kind_label})
    # each word once: 'SAN Brocade' + 'SAN Port' is 'Brocade SAN Port'
    assert _scope_label(result, own, None, names) == f"{join_platform_kind(platform_label, kind_label)}: 8"
