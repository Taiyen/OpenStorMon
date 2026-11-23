"""NG's catalog may spell a property otherwise than the objects store it (AWS EBS: the catalog's Size and VolumeType,
labelled Type, are stored as size and type). A read of the catalog's keys that no object returned reads the one
stored key that folds to the key or its label, and says so; it is never answered as 'NG does not show them'."""

from __future__ import annotations

from typing import Any

from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS
from pyxbotagent.tools import identity, measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.registry import REGISTRY

IDS = ["vol-1", "vol-2"]


def _put(store, ctx, item_id: str) -> str:
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_="cloud", platform="aws", kind="ebs",
                    name=item_id, verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase=item_id, from_ref=None,
                                                      matched_words=None))
    store.put_object_ref(ctx, ref)
    return ref.ref


def _cell(value: Any, label: str | None = None) -> dict[str, Any]:
    return {"raw": str(value), "value": value, "unit": None, "type": "string", "label": label}


def _row(item_id: str, configuration: dict[str, Any]) -> dict[str, Any]:
    return {"item_id": item_id, "label": item_id, "hw_type": "aws", "subsystem": "ebs",
            "configuration": configuration}


def _stored(fake_ng) -> None:
    fake_ng.add("GET", "exporter/v1/props/aws/ebs", response=[{"property_name": "Size", "label": "Size"},
                                                              {"property_name": "VolumeType", "label": "Type"}])
    # the catalog's keys: the door answers the objects without them
    fake_ng.add("POST", "exporter/configuration", body={"uuids": IDS, "typed": True,
                                                        "properties": ["Size", "VolumeType"]},
                response=[_row(one, {}) for one in IDS])
    # every stored key of the objects
    fake_ng.add("POST", "exporter/configuration", body={"uuids": IDS, "typed": True},
                response=[_row(one, {"size": _cell(100 * (n + 1)), "type": _cell("gp3"), "region": _cell("eu")})
                          for n, one in enumerate(IDS)])
    fake_ng.add("POST", "exporter/configuration", body={"uuids": IDS, "typed": True, "properties": ["size", "type"]},
                response=[_row(one, {"size": _cell(100 * (n + 1)), "type": _cell("gp3")})
                          for n, one in enumerate(IDS)])


def test_a_catalog_key_the_objects_store_otherwise_is_read_under_the_stored_key(store, ctx, fake_ng, tctx):
    refs = [_put(store, ctx, one) for one in IDS]
    _stored(fake_ng)
    outcome = REGISTRY.call("read_properties", tctx, store, fake_ng, {
        "subject": {"object_refs": refs}, "properties": ["Size", "VolumeType"]})
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    assert outcome.ok, outcome.to_json()
    answer = outcome.answer
    data = store.read_result_data(ctx, answer.refs_out.result_ref)
    values = {row["item_id"]: {key: cell["value"] for key, cell in row["properties"].items()} for row in data["rows"]}
    assert values == {"vol-1": {"Size": 100, "VolumeType": "gp3"}, "vol-2": {"Size": 200, "VolumeType": "gp3"}}
    assert not answer.summary.get("not_returned")
    said = " ".join(answer.notes or [])
    assert "store it as size" in said and "store it as type" in said


def test_counterexample_a_key_no_stored_key_spells_stays_not_returned(store, ctx, fake_ng, tctx):
    refs = [_put(store, ctx, one) for one in IDS]
    fake_ng.add("GET", "exporter/v1/props/aws/ebs", response=[{"property_name": "Iops", "label": "IOPS"}])
    fake_ng.add("POST", "exporter/configuration", body={"uuids": IDS, "typed": True, "properties": ["Iops"]},
                response=[_row(one, {}) for one in IDS])
    fake_ng.add("POST", "exporter/configuration", body={"uuids": IDS, "typed": True},
                response=[_row(one, {"size": _cell(100), "type": _cell("gp3")}) for one in IDS])
    outcome = REGISTRY.call("read_properties", tctx, store, fake_ng, {
        "subject": {"object_refs": refs}, "properties": ["Iops"]})
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.summary["not_returned"] == {"Iops": 2}
