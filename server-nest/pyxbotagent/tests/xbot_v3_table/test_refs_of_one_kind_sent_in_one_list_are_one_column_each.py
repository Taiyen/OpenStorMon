"""Refs of one platform and kind sent inside one columns entry are read as one column each. A column holds one ref per
platform and kind, so such an entry can only be several columns sent in one list.

Live, 4 Oct 2026 (Haiku, smoke): "which sql server databases have the least available space relative to their
size?" sent read_table with columns [["m_4", "m_5"]] and a ratio of column_2 to column_1, was refused three times
("derived_1.a is 'column_2', which is no column of this call") and answered nothing. "list the storage pools with
their free capacity as a percent of total, lowest first" failed the same way."""

from __future__ import annotations

import pytest

from .conftest import LAST_WEEK
from .test_a_share_of_two_columns_is_ranked_by_code import DATABASES, SHARE, _estate, _night_reads, _share


def test_two_refs_of_one_kind_in_one_list_are_two_columns_and_the_share_is_ranked(fake_ng, run):
    estate = _estate(fake_ng)
    estate.ranked("xactrollback", direction="desc", limit=20)
    estate.measured("xactcommit")
    estate.table()
    held = _night_reads(run)
    answer = run("read_table", {"selection_ref": held["selection"], "columns": [[held["rollback"], held["commit"]]],
                                "period": LAST_WEEK, "values": "avg", "derived": SHARE,
                                "order_by": {"column": "derived_2", "direction": "desc", "limit": 13}})
    expected = sorted(DATABASES, key=_share, reverse=True)
    assert [row["name"] for row in answer.rows][:3] == [one[1] for one in expected[:3]]
    assert answer.rows[0]["derived_2"]["value"] == pytest.approx(_share(expected[0]))
    assert any("read as one column per ref" in note for note in answer.notes), answer.notes


def test_a_ref_the_thread_does_not_hold_is_never_split(refused, fake_ng, run):
    estate = _estate(fake_ng)
    estate.ranked("xactrollback", direction="desc", limit=20)
    estate.measured("xactcommit")
    held = _night_reads(run)
    refusal = refused("read_table", {"selection_ref": held["selection"], "columns": [[held["rollback"], "m_99"]],
                                     "period": LAST_WEEK, "values": "avg", "derived": SHARE})
    assert refusal.refusal.code == "malformed_request" and "column_2" in refusal.refusal.message
