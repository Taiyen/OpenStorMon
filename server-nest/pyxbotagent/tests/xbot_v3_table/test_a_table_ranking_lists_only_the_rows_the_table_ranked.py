"""A ranking over a read_table result lists only the rows the table ranked, never a row it had no value for."""

from __future__ import annotations

import pytest

from .test_a_quantity_ng_types_from_its_print_keeps_that_unit import NOT_READ, _composed, _pool_args, _pools

SEEN = {"pool-a": "2026-09-20T10:00:00.000Z", "pool-b": "never", "pool-c": "2026-09-28T10:00:00.000Z"}


def _ranked(ctx, store, ng, clock, run, key: str, direction: str, limit: int):
    answer = run("read_table", _pool_args(run, (key,), {"order_by": {"column": "column_1", "direction": direction,
                                                                      "limit": limit}}))
    composed = _composed(ctx, store, ng, clock, answer.refs_out.result_ref, "ranking")
    assert not composed.failed, composed.failed
    return composed.parts[0]


def _labels(part) -> list[str]:
    return [one["label"] for one in part.claim["top"]]


@pytest.mark.parametrize("direction, order", [("desc", ["pool_c", "pool_e", "pool_a", "pool_d"]),
                                              ("asc", ["pool_d", "pool_a", "pool_e", "pool_c"])])
def test_a_number_ng_could_not_read_inside_the_limit_is_not_ranked(fake_ng, run, ctx, store, clock, direction,
                                                                   order):
    _pools(fake_ng, NOT_READ)
    part = _ranked(ctx, store, fake_ng, clock, run, "size", direction, 5)
    assert _labels(part) == order
    assert part.claim["text"].startswith("Top 4 Pools by Size")
    assert "N/A" not in part.claim["text"]
    assert "1 of the 5 had no value for Size, so it is not ranked." in part.claim["text"]
    assert part.title.startswith("Top 4 of 5 ")
    assert [row[0]["text"] for row in part.config["rows_inline"]] == order


def test_a_time_ng_could_not_read_inside_the_limit_is_not_ranked(fake_ng, run, ctx, store, clock):
    _pools(fake_ng, NOT_READ, seen=SEEN)
    part = _ranked(ctx, store, fake_ng, clock, run, "last_seen", "desc", 3)
    assert _labels(part) == ["pool_c", "pool_a"]
    assert "never" not in part.claim["text"].casefold()
    assert "3 of the 5 had no value for Last Seen, so they are not ranked." in part.claim["text"]
    assert part.title.startswith("Top 2 of 5 ")


def test_a_limit_that_ends_before_the_rows_without_a_value_still_lists_every_place(fake_ng, run, ctx, store, clock):
    _pools(fake_ng, NOT_READ)
    part = _ranked(ctx, store, fake_ng, clock, run, "size", "desc", 3)
    assert _labels(part) == ["pool_c", "pool_e", "pool_a"]
    assert "1 of the 5 had no value for Size, so it is not ranked." in part.claim["text"]


def test_a_text_order_lists_every_row_holding_text_and_none_without(fake_ng, run, ctx, store, clock):
    _pools(fake_ng, NOT_READ)
    part = _ranked(ctx, store, fake_ng, clock, run, "state", "asc", 5)
    assert _labels(part) == ["pool_c", "pool_a", "pool_b"]
    assert "2 of the 5 had no value for State, so they are not ranked." in part.claim["text"]
