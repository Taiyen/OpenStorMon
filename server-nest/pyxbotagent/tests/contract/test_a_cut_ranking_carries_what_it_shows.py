"""A ranking that shows fewer rows than it ranked carries the rows it shows, so a follow-up 'those' means them and not
the whole ranked set behind them; a ranking shown whole carries its set as before."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.core.refs import Column, Order, Recipe, Selection, SelectionOrigin, Subject

COLUMNS = [Column(key="name", label="Object", kind="text"), Column(key="platform", label="Platform", kind="text"),
           Column(key="kind", label="Kind", kind="text"), Column(key="value", label="IO", unit="IOPS", kind="number")]


def _ranked(world, *, platform: str, kind: str, key: str, rows: int, limit: int):
    measure = world.metric(key, label="IO", unit="IOPS", shortcut="IOPS", platform=platform, kind=kind)
    objects = [world.obj(f"{kind}{n:02d}", f"{kind}-{n}", platform=platform, kind=kind) for n in range(rows)]
    data = [{"item_id": one.item_id, "object_ref": one.ref, "name": one.name, "platform": platform, "kind": kind,
             "value": float(100 - n), "unit": "IOPS"} for n, one in enumerate(objects)]
    args: dict[str, Any] = {"measure_ref": measure.ref, "ordering": {"direction": "desc", "limit": limit}}
    result = world.result("read_metrics", {"rows": data}, columns=COLUMNS, values_mode="avg", rows=rows, args=args,
                          window=world.window(), subject=Subject(measure_refs=[measure.ref]))
    selection = Selection(ref=world.store.allocate_ref(world.ctx, "s"), recipe=Recipe(tool="read_metrics", args=args),
                          item_ids=[one.item_id for one in objects], order=Order(by=key, direction="desc", label="IO"),
                          complete=True, total_count=rows, origin=SelectionOrigin(turn_seq=1, operation="tool"),
                          result_ref=result.ref, created_at=world.clock())
    world.store.put_selection(world.ctx, selection)
    return result, selection, objects, measure


@pytest.mark.parametrize("platform, kind, key", [("compellent", "volume", "io_rate"), ("vmware", "vm", "disk_io")])
def test_a_ranking_cut_to_its_top_carries_the_rows_it_shows(world, platform, kind, key):
    result, selection, objects, measure = _ranked(world, platform=platform, kind=kind, key=key, rows=5, limit=5)
    message = world.compose({"kind": "ranking", "result_refs": [result.ref], "top_n": 3})
    assert message["standing"]["refs"] == [one.ref for one in objects[:3]] + [measure.ref]
    assert selection.ref not in message["standing"]["refs"]


def test_counterexample_a_ranking_shown_whole_carries_its_set(world):
    result, selection, _objects, measure = _ranked(world, platform="compellent", kind="volume", key="io_rate",
                                                   rows=5, limit=5)
    for top_n in (5, None):
        draft = {"kind": "ranking", "result_refs": [result.ref], **({"top_n": top_n} if top_n else {})}
        assert world.compose(draft)["standing"]["refs"] == [selection.ref, measure.ref]
