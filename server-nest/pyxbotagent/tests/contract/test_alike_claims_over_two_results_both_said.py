"""Two claims in the same words over two reads (Data in and Data out of the same interfaces) are two answers, each
with its table; only the same claim over the same read is said once."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import Column, Subject
from pyxbotagent.testing import StaticCatalog


def _read(world, measure, objects, unit: str) -> Any:
    rows = [{"item_id": one.item_id, "object_ref": one.ref, "name": one.name, "platform": one.platform,
             "kind": one.kind, "value": float(10 + n), "unit": unit} for n, one in enumerate(objects)]
    columns = [Column(key="name", label="Object", kind="text"),
               Column(key="value", label=measure.label, unit=unit, kind="number")]
    return world.result("read_metrics", {"rows": rows}, columns=columns, values_mode="avg", rows=len(rows),
                        args={"measure_ref": measure.ref}, window=world.window(),
                        subject=Subject(object_refs=[one.ref for one in objects], measure_refs=[measure.ref]))


def _compose(world, *drafts: dict[str, Any]) -> tuple[dict[str, Any], list[str]]:
    env = ComposeEnv(ctx=world.ctx, store=world.store, ng=world.ng, clock=world.clock, turn_seq=1,
                     catalog=StaticCatalog(), fresh_results=set(world.fresh), names=world.names())
    composed = compose_answer(list(drafts), env)
    message = build_message(composed, thread_id=world.ctx.thread_id, turn_seq=1, created_at=world.clock(), trace=[],
                            usage=None, turn_ms=0)
    assert not schemas.errors(message, "message")
    return message, composed.notes


@pytest.mark.parametrize("platform, kind, sides, unit", [
    ("fortigate", "physical", (("data_in", "Data in"), ("data_out", "Data out")), "bits_per_second"),
    ("storwize", "volume", (("read_iops", "Read IOPS"), ("write_iops", "Write IOPS")), "IOPS"),
])
def test_alike_claims_over_two_reads_are_both_said_with_their_tables(world, platform, kind, sides, unit):
    objects = [world.obj(f"{kind}{n}", f"{kind}-{n}", platform=platform, kind=kind, class_=None) for n in range(3)]
    reads = [_read(world, world.metric(key, label=label, unit=unit, shortcut=None, platform=platform, kind=kind),
                   objects, unit) for key, label in sides]
    message, notes = _compose(world, *({"kind": "count", "result_refs": [one.ref]} for one in reads))
    first, second = message["claims"]
    assert first["verification"]["passed"] and second["verification"]["passed"]
    assert first["text"] == second["text"]
    assert [claim["source"]["result_refs"] for claim in message["claims"]] == [[one.ref] for one in reads]
    assert len([block for block in message["blocks"] if block["type"] == "table"]) == 2
    assert not any("repeated word for word" in note for note in notes)


def test_counterexample_the_same_claim_over_one_read_is_said_once(world):
    objects = [world.obj(f"physical{n}", f"physical-{n}", platform="fortigate", kind="physical", class_=None)
               for n in range(3)]
    read = _read(world, world.metric("data_in", label="Data in", unit="bits_per_second", shortcut=None,
                                     platform="fortigate", kind="physical"), objects, "bits_per_second")
    message, notes = _compose(world, {"kind": "count", "result_refs": [read.ref]},
                              {"kind": "count", "result_refs": [read.ref]})
    assert len(message["claims"]) == 1
    assert "a count claim repeated word for word was said once" in notes
