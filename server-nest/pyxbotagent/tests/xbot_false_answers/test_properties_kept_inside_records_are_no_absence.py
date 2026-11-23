"""Properties NG's catalog declares for a kind that the objects keep only as fields of the records of another
property (iLO memory modules: Device Locator and Capacity MiB inside the records of hwinv) are pointed to those
records by the read, and an absence drafted over that read is refused (4 Oct: "NG shows no configuration for the
objects asked" over 8 DIMMs whose hwinv held every slot)."""

from __future__ import annotations

import json
from typing import Any

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog
from pyxbotagent.tools import identity, measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.registry import REGISTRY

IDS = ["dimm-1", "dimm-2"]
ASKED = ["devicelocator", "capacitymib"]


def _put(store, ctx, item_id: str) -> str:
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_="server", platform="hpeilo",
                    kind="memory", name=item_id, verified_by="search", verified_at=SAMPLE_NOW_MS,
                    status="determined", candidates_found=1,
                    origin=Origin(turn_seq=1, how="named", phrase=item_id, from_ref=None, matched_words=None))
    store.put_object_ref(ctx, ref)
    return ref.ref


def _hwinv(n: int) -> dict[str, Any]:
    records = {"Memory": {"data": [{"Id": f"DIMM.{n}", "Name": f"DIMM A{n}", "DeviceLocator": f"PROC 1 DIMM {n}",
                                    "CapacityMiB": 32768, "Status": {"Health": "OK"}}]}}
    text = json.dumps(records)
    return {"raw": text, "value": text, "unit": None, "type": "string", "label": "hwinv"}


def _row(item_id: str, configuration: dict[str, Any]) -> dict[str, Any]:
    return {"item_id": item_id, "label": item_id, "hw_type": "hpeilo", "subsystem": "memory",
            "configuration": configuration}


def _stored(fake_ng) -> None:
    fake_ng.add("GET", "exporter/v1/props/hpeilo/memory",
                response=[{"property_name": "devicelocator", "label": "Device Locator"},
                          {"property_name": "capacitymib", "label": "Capacity MiB"}])
    fake_ng.add("POST", "exporter/configuration", body={"uuids": IDS, "typed": True, "properties": ASKED},
                response=[_row(one, {}) for one in IDS])
    fake_ng.add("POST", "exporter/configuration", body={"uuids": IDS, "typed": True},
                response=[_row(one, {"hwinv": _hwinv(n + 1)}) for n, one in enumerate(IDS)])


def test_declared_properties_kept_inside_records_point_to_them_and_refuse_an_absence(store, ctx, fake_ng, tctx,
                                                                                      clock):
    refs = [_put(store, ctx, one) for one in IDS]
    _stored(fake_ng)
    outcome = REGISTRY.call("read_properties", tctx, store, fake_ng, {"subject": {"object_refs": refs},
                                                                     "properties": ASKED})
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    assert outcome.ok, outcome.to_json()
    answer = outcome.answer
    assert answer.summary["kept_in_records"] == {"hwinv": ASKED}
    assert any("inside the records of the property hwinv" in note for note in answer.notes or [])
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={answer.refs_out.result_ref})
    message = build_message(compose_answer([{"kind": "absence", "result_refs": [answer.refs_out.result_ref]}], env),
                            thread_id=ctx.thread_id, turn_seq=1, created_at=clock(), trace=[], usage=None, turn_ms=0)
    [claim] = message["claims"]
    assert not claim["verification"]["passed"], claim
    assert any("inside the records of hwinv" in one for one in claim["verification"]["failed"]), claim
