"""The ranking table's title counts its noun by the objects it was cut from: 'Top 1 of 3 objects'."""

from __future__ import annotations

from .test_ranking_by_change import GIB, _pool, _ranking, _unity

BY_CHANGE = {"by": "change", "direction": "desc", "limit": 1}


def test_one_place_cut_from_three_says_the_plural_of_the_three(store, ctx, clock, fake_ng):
    pools = [_pool("a", "unity", 15 * GIB, 10 * GIB), _pool("b", "unity", 8 * GIB, 6 * GIB),
             _pool("c", "unity", 2 * GIB, 1 * GIB)]
    used, answer = _unity(store, ctx, clock, fake_ng, pools, BY_CHANGE)

    message = _ranking(store, ctx, clock, answer, used)
    assert message["blocks"][0]["title"].startswith("Top 1 of 3 objects by change of ")


def test_counterexample_one_place_of_one_stays_singular(store, ctx, clock, fake_ng):
    used, answer = _unity(store, ctx, clock, fake_ng, [_pool("a", "unity", 15 * GIB, 10 * GIB)], BY_CHANGE)

    message = _ranking(store, ctx, clock, answer, used)
    assert message["blocks"][0]["title"].startswith("Top 1 object by change of ")
