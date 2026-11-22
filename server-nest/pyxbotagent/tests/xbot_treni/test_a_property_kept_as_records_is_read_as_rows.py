"""A property whose stored value is a list of records is answered from those records read as rows: a property
draft over it is sent back with the read that gives them (4 Oct: Postgres relations and tablespaces said as "in the
JSON export"); a list of plain values (addresses) stays one value."""

from __future__ import annotations

import json
from typing import Any

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog
from pyxbotagent.tools import identity, measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.registry import REGISTRY


def _db(store, ctx) -> str:
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="db-1", class_="database", platform="postgres",
                    kind="db", name="analytics_prod", verified_by="search", verified_at=SAMPLE_NOW_MS,
                    status="determined", candidates_found=1,
                    origin=Origin(turn_seq=1, how="named", phrase="analytics_prod", from_ref=None, matched_words=None))
    store.put_object_ref(ctx, ref)
    return ref.ref


def _cell(value: Any) -> dict[str, Any]:
    text = json.dumps(value)
    return {"raw": text, "value": text, "unit": None, "type": "string", "label": None}


def _read(store, ctx, fake_ng, tctx, key: str, value: Any):
    obj = _db(store, ctx)
    fake_ng.add("GET", "exporter/v1/props/postgres/db", response=[{"property_name": key, "label": key.title()}])
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ["db-1"], "typed": True, "properties": [key]},
                response=[{"item_id": "db-1", "label": "analytics_prod", "hw_type": "postgres", "subsystem": "db",
                           "configuration": {key: _cell(value)}}])
    outcome = REGISTRY.call("read_properties", tctx, store, fake_ng, {"subject": {"object_ref": obj},
                                                                     "properties": [key]})
    assert outcome.ok, outcome.to_json()
    return outcome.answer, obj


def _claim(store, ctx, clock, fake_ng, answer, obj, key: str) -> dict[str, Any]:
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={answer.refs_out.result_ref})
    message = build_message(compose_answer([{"kind": "property", "result_refs": [answer.refs_out.result_ref],
                                             "property": key, "subject": {"object_refs": [obj]}}], env),
                            thread_id=ctx.thread_id, turn_seq=1, created_at=clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message")
    [claim] = message["claims"]
    return claim


def test_a_list_of_records_is_sent_back_to_be_read_as_rows(store, ctx, fake_ng, tctx, clock):
    answer, obj = _read(store, ctx, fake_ng, tctx, "relations",
                        [{"Schema": "public", "Table": "orders", "TotalSpace": 512}, {"Schema": "public",
                                                                                      "Table": "items",
                                                                                      "TotalSpace": 64}])
    claim = _claim(store, ctx, clock, fake_ng, answer, obj, "relations")
    assert not claim["verification"]["passed"], claim
    [failed] = claim["verification"]["failed"]
    assert failed.startswith("R-PROPERTY-ASKED") and "rows {property: 'relations'}" in failed
    assert "Schema, Table, TotalSpace" in failed


def test_counterexample_a_list_of_plain_values_stays_one_value(store, ctx, fake_ng, tctx, clock):
    answer, obj = _read(store, ctx, fake_ng, tctx, "addresses", ["10.0.0.1", "10.0.0.2"])
    claim = _claim(store, ctx, clock, fake_ng, answer, obj, "addresses")
    assert claim["verification"]["passed"], claim
