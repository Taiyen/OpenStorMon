"""F25 (factory follow-ups round, 11 Oct): after a capacity table, "which one has the least free space?" picked
nothing ("holds no value to pick") because the table's cells are typed ({value, text, unit}). A pick reads a typed
cell's value, takes the measure of that column's read, and a value over it is said as that measure only."""

from __future__ import annotations

from pyxbotagent.compose.base import ComposeEnv
from pyxbotagent.compose.claims import compose_answer
from pyxbotagent.testing import StaticCatalog
from pyxbotagent.tools import sets  # noqa: F401 - registers the tool

from .test_capacity_table import world
from .test_capacity_table_review_regressions import _access


def _picked(fake_ng, run, rule: str):
    table = run("read_capacity_table", world(fake_ng, kind="datastore"))
    _access(fake_ng, ["id-0", "id-1"])
    picked = run("pick_from_result", {"result_ref": table.refs_out.result_ref, "rule": rule, "column": "free"})
    return table, picked


def _compose(ctx, store, clock, fake_ng, refs, draft):
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results=set(refs))
    [part] = compose_answer([draft], env).parts
    return part.claim


def test_the_least_free_is_picked_and_said_as_free(fake_ng, run, ctx, store, clock):
    table, picked = _picked(fake_ng, run, "min")
    free = next(one["measure_ref"] for one in table.summary["sources"] if one["column"] == "free")
    assert picked.summary["picked"]["value"] == 1024 and picked.summary["measure_ref"] == free
    claim = _compose(ctx, store, clock, fake_ng, [table.refs_out.result_ref, picked.refs_out.result_ref],
                     {"kind": "value", "result_refs": [picked.refs_out.result_ref]})
    assert claim["verification"]["passed"] and claim["text"].startswith("Free of same-name right now: latest 1 KiB")


def test_the_most_free_is_the_other_row(fake_ng, run):
    _table, picked = _picked(fake_ng, run, "max")
    assert picked.summary["picked"]["value"] == 2048


def test_a_cell_of_free_is_never_said_as_another_column(fake_ng, run, ctx, store, clock):
    table, picked = _picked(fake_ng, run, "min")
    total = next(one["measure_ref"] for one in table.summary["sources"] if one["column"] == "total")
    claim = _compose(ctx, store, clock, fake_ng, [table.refs_out.result_ref, picked.refs_out.result_ref],
                     {"kind": "value", "result_refs": [picked.refs_out.result_ref], "measure_ref": total})
    assert not claim["verification"]["passed"], claim["text"]


def test_a_computed_column_or_cells_in_two_units_or_a_tie_are_never_picked_as_one_measures_value(store, ctx):
    # review 11 Oct: a derived column of a one-measure table was said as that measure; cells of two units were
    # compared by their numbers; of equal rows the first was named
    from types import SimpleNamespace

    import pytest

    from pyxbotagent.core.errors import Refusal
    from pyxbotagent.tools.sets import _column_measure, _pick_rows

    source = SimpleNamespace(ref="r_1", summary={"sources": [{"column": "column_1", "measure_ref": "m_1"}]})
    assert _column_measure(source, {"column": "derived_2", "row": {}}) is None
    assert _column_measure(source, {"column": "column_1", "row": {}}) == "m_1"
    cells = [{"total": {"value": 900, "unit": "MB"}}, {"total": {"value": 2, "unit": "GB"}}]
    result = SimpleNamespace(ref="r_1", columns=[])
    with pytest.raises(Refusal, match="2 units"):
        _pick_rows(result, cells, {"rule": "min", "column": "total"})
    tied = [{"total": {"value": 5, "unit": "B"}}, {"total": {"value": 5, "unit": "B"}}, {"total": {"value": 9,
                                                                                                   "unit": "B"}}]
    with pytest.raises(Refusal, match="2 rows of r_1 share the lowest total"):
        _pick_rows(result, tied, {"rule": "min", "column": "total"})
