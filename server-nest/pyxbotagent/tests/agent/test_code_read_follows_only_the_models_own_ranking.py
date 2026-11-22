"""Review 11 Oct: a declared priority is read by code only as the model's own last ranking in the turn: by value, of
one measure that is exactly one column of the table on the same platform and kind, nothing filtered or compared. A
newer ranking code cannot read again stops it; an older one is never fallen back to."""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any

import pytest

from pyxbotagent.agent.code_read import Binding, Column, NotMade, _the_models_ranking
from pyxbotagent.core.errors import Refusal
from pyxbotagent.core.model import Grain

VOLUME = Grain(class_="storage", platform="eseries", kind="volume")
POOL = Grain(class_="storage", platform="compellent", kind="pool")
WEEK = {"kind": "rolling", "rolling": "lastWeek"}


class Store:
    def __init__(self, results: dict[str, Any], measures: dict[str, Any]) -> None:
        self.results, self.measures = results, measures

    def get_result(self, _ctx: Any, ref: str) -> Any:
        if ref not in self.results:
            raise Refusal("unknown_ref", ref)
        return self.results[ref]

    def get_measure_ref(self, _ctx: Any, ref: str) -> Any:
        if ref not in self.measures:
            raise Refusal("unknown_ref", ref)
        return self.measures[ref]


def read(tool: str, values: str = "max", **args: Any) -> Any:
    return SimpleNamespace(tool=tool, recipe=SimpleNamespace(args={"period": WEEK, **args}), values_mode=values)


def measure(grain: Grain, key: str) -> Any:
    return SimpleNamespace(grain=grain, measure_kind="metric", key=key)


COLUMNS = [Column("iops", "read", "read IOPS", (Binding(VOLUME, "metric", {"key": "read_io"}, "d"),)),
           Column("latency", "write", "write latency", (Binding(VOLUME, "metric", {"key": "resp_t_w"}, "d"),))]


def env(results: dict[str, Any]) -> Any:
    measures = {"m_1": measure(VOLUME, "resp_t_w"), "m_2": measure(POOL, "read_io"), "m_3": measure(VOLUME, "read_io")}
    return SimpleNamespace(fresh_results=set(results), store=Store(results, measures), ctx=None)


def test_the_models_ranking_by_value_is_followed_with_its_direction_limit_window_and_statistic():
    columns, order, period, values = _the_models_ranking(env({"r_4": read(
        "read_metrics", measure_ref="m_1", ordering={"direction": "desc", "limit": 10})}), COLUMNS)
    assert ([one.said for one in columns], order, period, values) == (
        ["write latency", "read IOPS"], (0, "desc", 10), WEEK, "max")


def test_a_newer_ranking_by_change_stops_it_and_an_older_one_is_never_fallen_back_to():
    with pytest.raises(NotMade, match="no column of a table reads"):
        _the_models_ranking(env({
            "r_3": read("read_metrics", measure_ref="m_1", ordering={"direction": "desc", "limit": 3}),
            "r_12": read("read_metrics", measure_ref="m_1", ordering={"by": "change", "direction": "desc", "limit": 3}),
        }), COLUMNS)


@pytest.mark.parametrize("args", [{"filter": {"op": "gt", "value": 5}}, {"compare_period": {"kind": "previous"}}])
def test_a_ranking_of_a_filtered_or_compared_read_is_never_read_again(args):
    with pytest.raises(NotMade, match="not one of values code can read again"):
        _the_models_ranking(env({"r_4": read("read_metrics", measure_ref="m_1",
                                             ordering={"direction": "desc", "limit": 5}, **args)}), COLUMNS)


def test_a_ranking_of_another_kind_by_the_same_key_ranks_no_column():
    # the model ranked Compellent pools by read_io: E-series volumes are never ranked by it
    with pytest.raises(NotMade, match="no one column"):
        _the_models_ranking(env({"r_4": read("read_metrics", measure_ref="m_2",
                                             ordering={"direction": "desc", "limit": 1})}), COLUMNS)


def test_a_table_ranking_of_a_computed_column_is_never_read_again():
    with pytest.raises(NotMade, match="not one of values code can read again"):
        _the_models_ranking(env({"r_4": read("read_table", columns=[["m_3"], ["m_1"]], derived=[{"op": "ratio"}],
                                             order_by={"column": "derived_3", "direction": "asc", "limit": 5})}),
                            COLUMNS)


def test_no_ranking_read_in_the_turn_reads_nothing():
    with pytest.raises(NotMade, match="read no ranking this turn"):
        _the_models_ranking(env({"r_4": read("read_metrics", measure_ref="m_1")}), COLUMNS)
