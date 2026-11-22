"""Both sides of a pair read as two listings (Data in and Data out of the same interfaces) are both shown, each
titled by its own measure; a side NG's page chart also draws but no read of the answer covers is said beside the
listing, from the measure the read measured, even when the claim names none. The same claim over one read is still
said once."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.names import measure_name
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import Column, MeasureOrigin, MeasureRef, PageChart, Subject
from pyxbotagent.testing import StaticCatalog

#: (platform, kind, the two sides, the unit, NG's chart drawing both)
PAIRS = [("fortigate", "physical", (("bits_data_in", "Data in"), ("bits_data_out", "Data out")), "bits_per_second",
          "WAN Data [b]"),
         ("storwize", "volume", (("read_iops", "Read IOPS"), ("write_iops", "Write IOPS")), "IOPS", "IO")]


def _measure(world, platform: str, kind: str, key: str, label: str, unit: str,
             chart: PageChart | None = None) -> MeasureRef:
    made = MeasureRef(ref=world.store.allocate_ref(world.ctx, "m"), measure_kind="metric",
                      grain=Grain(platform=platform, kind=kind), key=key, unit=unit, label=label,
                      source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities", page_chart=chart,
                                                                 offered_under="wan" if chart else None))
    world.store.put_measure_ref(world.ctx, made)
    return made


def _listing(world, measure: MeasureRef, objects: list, unit: str):
    rows = [{"item_id": one.item_id, "object_ref": one.ref, "name": one.name, "platform": one.platform,
             "kind": one.kind, "value": float(10 + n), "unit": unit} for n, one in enumerate(objects)]
    columns = [Column(key="name", label="Object", kind="text"),
               Column(key="value", label=measure.label, unit=unit, kind="number")]
    return world.result("read_metrics", {"rows": rows}, columns=columns, values_mode="last", rows=len(rows),
                        args={"measure_ref": measure.ref}, window=world.window(),
                        summary={"measure": {"ref": measure.ref, "label": measure.label}},
                        subject=Subject(object_refs=[one.ref for one in objects], measure_refs=[measure.ref]))


def _compose(world, *drafts: dict[str, Any]) -> tuple[dict[str, Any], list[str]]:
    env = ComposeEnv(ctx=world.ctx, store=world.store, ng=world.ng, clock=world.clock, turn_seq=1,
                     catalog=StaticCatalog(), fresh_results=set(world.fresh), names=world.names())
    composed = compose_answer(list(drafts), env)
    message = build_message(composed, thread_id=world.ctx.thread_id, turn_seq=1, created_at=world.clock(), trace=[],
                            usage=None, turn_ms=0)
    assert not schemas.errors(message, "message")
    return message, composed.notes


def _objects(world, platform: str, kind: str, count: int) -> list:
    return [world.obj(f"{kind}{n}", f"{kind}-{n}", platform=platform, kind=kind, class_=None) for n in range(count)]


@pytest.mark.parametrize("platform, kind, sides, unit, title", PAIRS)
def test_two_listings_of_a_pair_are_both_shown_each_named_by_its_measure(world, platform, kind, sides, unit, title):
    objects = _objects(world, platform, kind, 15)
    measures = [_measure(world, platform, kind, key, label, unit) for key, label in sides]
    reads = [_listing(world, one, objects, unit) for one in measures]
    message, notes = _compose(world, *({"kind": "count", "result_refs": [one.ref]} for one in reads))
    first, second = message["claims"]
    assert first["verification"]["passed"] and second["verification"]["passed"]
    assert first["text"] != second["text"]
    names = [measure_name(one) for one in measures]
    assert [f"with a value of {name}" in claim["text"] for claim, name in zip(message["claims"], names)] == [True] * 2
    tables = [block for block in message["blocks"] if block["type"] == "table"]
    assert [f"with a value of {name}" in table["title"] for table, name in zip(tables, names)] == [True, True]
    assert not any("repeated word for word" in note for note in notes)


@pytest.mark.parametrize("platform, kind, sides, unit, title", PAIRS)
def test_a_side_ngs_chart_also_draws_is_said_beside_a_listing_of_the_other(world, platform, kind, sides, unit, title):
    chart = PageChart(title=title, children=True, total=True)
    (in_key, in_label), (out_key, out_label) = sides
    shown = _measure(world, platform, kind, in_key, in_label, unit, chart)
    _measure(world, platform, kind, out_key, out_label, unit, chart)
    read = _listing(world, shown, _objects(world, platform, kind, 3), unit)
    message, _notes = _compose(world, {"kind": "count", "result_refs": [read.ref]})
    [table] = [block for block in message["blocks"] if block["type"] == "table"]
    said = [badge["text"] for badge in table["badges"]]
    assert any(f"XorMon's {title} chart also shows" in one and "not in this answer" in one for one in said), said


def test_counterexample_the_same_listing_drafted_twice_is_said_once(world):
    objects = _objects(world, "fortigate", "physical", 3)
    read = _listing(world, _measure(world, "fortigate", "physical", "bits_data_in", "Data in", "bits_per_second"),
                    objects, "bits_per_second")
    message, notes = _compose(world, {"kind": "count", "result_refs": [read.ref]},
                              {"kind": "count", "result_refs": [read.ref]})
    assert len(message["claims"]) == 1
    assert "a count claim repeated word for word was said once" in notes


def test_counterexample_a_listing_whose_read_names_no_measure_keeps_its_plain_words(world):
    objects = _objects(world, "fortigate", "physical", 2)
    rows = [{"item_id": one.item_id, "object_ref": one.ref, "name": one.name, "value": 1.0} for one in objects]
    read = world.result("read_metrics", {"rows": rows}, values_mode="last", rows=len(rows), window=world.window(),
                        subject=Subject(object_refs=[one.ref for one in objects]))
    message, _notes = _compose(world, {"kind": "count", "result_refs": [read.ref]})
    [claim] = message["claims"]
    assert "objects with a value" in claim["text"] and "of " not in claim["text"].split("with a value")[1][:4]
