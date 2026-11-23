"""Ref ids have one shape per kind, counters hand out each number once."""

from __future__ import annotations

import pytest

from pyxbotagent.core.ids import RefCounters, block_id, is_ref, new_mcp_context_id, parse_ref, ref_id, refs_in
from pyxbotagent.core.model import check_mcp_context_id


def test_ref_shapes():
    assert parse_ref("o_12") == ("o", 12)
    assert ref_id("m", 3) == "m_3" and is_ref("p_7", "m", "p")
    assert block_id(2) == "b_2"
    for bad in ("o_0", "o_01", "x_1", "o_", "o_1a", "b_1", "o-1", 5, None, "o_１"):
        assert parse_ref(bad) is None
    assert not is_ref("s_1", "o")
    with pytest.raises(ValueError):
        ref_id("o", 0)


def test_counters_hand_out_each_number_once_per_kind():
    counters = RefCounters()
    assert [counters.take("o"), counters.take("o"), counters.take("s"), counters.take("o")] == [
        "o_1", "o_2", "s_1", "o_3"]
    assert counters.to_json() == {"o": 3, "s": 1, "r": 0, "m": 0, "p": 0, "c": 0, "q": 0}
    with pytest.raises(ValueError):
        counters.take("b")


def test_refs_in_arguments_in_order_each_once():
    args = {"subject": {"object_refs": ["o_2", "o_1", "o_2"]}, "measure_ref": "m_4",
            "period": {"kind": "calendar", "calendar": "today"}, "note": "o_x"}
    assert refs_in(args) == ["o_2", "o_1", "m_4"]


def test_mcp_context_ids():
    assert check_mcp_context_id(new_mcp_context_id())
    with pytest.raises(ValueError):
        check_mcp_context_id("tc_XYZ")


def test_the_run_floor_counts_seconds_from_its_epoch_and_stays_within_what_nest_reads():
    from datetime import datetime, timezone

    from pyxbotagent.core.ids import RUN_FLOOR_EPOCH_MS, is_from_earlier_run, run_floor

    assert RUN_FLOOR_EPOCH_MS == int(datetime(2026, 9, 1, tzinfo=timezone.utc).timestamp() * 1000)
    assert run_floor(RUN_FLOOR_EPOCH_MS - 5_000) == 0 and run_floor(RUN_FLOOR_EPOCH_MS + 61_999) == 61
    # Nest takes a result ref of at most nine digits (r_[1-9][0-9]{0,8}); the floor stays under that until 2058
    late = int(datetime(2058, 1, 1, tzinfo=timezone.utc).timestamp() * 1000)
    assert len(str(run_floor(late) + 100_000)) <= 9
    # only what a window sends back is judged, and only against a floor above zero
    assert is_from_earlier_run("r_61", 61) and is_from_earlier_run("q_3", 61) and not is_from_earlier_run("r_62", 61)
    assert not is_from_earlier_run("o_1", 61) and not is_from_earlier_run("s_1", 61)
    assert not is_from_earlier_run("r_1", 0) and not is_from_earlier_run("not a ref", 61)
