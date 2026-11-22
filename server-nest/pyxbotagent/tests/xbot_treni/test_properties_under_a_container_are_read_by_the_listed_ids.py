"""read_properties over a scope under a container lists the objects under it once and reads their configuration by
id (4 Oct: four questions gave up after 'Configuration properties cannot be read for everything under a container
at once'); a container holding more than the read takes keeps the refusal and its next step."""

from __future__ import annotations

from typing import Any

from pyxbotagent.core import schemas
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, tool_ctx
from pyxbotagent.tools import identity, measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.measure import MAX_CONTAINER_MEMBERS
from pyxbotagent.tools.registry import REGISTRY

HOSTS = ["esx-1", "esx-2", "esx-3"]
UNDER = {"subsystem": "esxi", "container": {"item_id": "cl-1"}, "hw_type": "vmware"}


def _cluster(store, ctx) -> str:
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="cl-1", class_="virtualization", platform="vmware",
                    kind="cluster", name="PROD-CL", verified_by="search", verified_at=SAMPLE_NOW_MS,
                    status="determined", candidates_found=1,
                    origin=Origin(turn_seq=1, how="named", phrase="PROD-CL", from_ref=None, matched_words=None))
    store.put_object_ref(ctx, ref)
    return ref.ref


def _estate(fake_ng, count: int) -> None:
    fake_ng.add("GET", "exporter/v1/props/vmware/esxi", response=[{"property_name": "cores", "label": "Cores"}])
    fake_ng.add("POST", "architecture/items", body={"subject": UNDER, "count": True},
                response={"count": count, "items": []})
    fake_ng.add("POST", "architecture/items", body={"subject": UNDER, "page": 1, "limit": 1000},
                response={"count": count, "page": 1, "limit": 1000, "items": [
                    {"item_id": one, "label": one, "hw_type": "vmware", "subsystem": "esxi"} for one in HOSTS]})
    cell = {"raw": "40", "value": 40, "unit": None, "type": "number", "label": "Cores"}
    fake_ng.add("POST", "exporter/configuration", body={"uuids": HOSTS, "typed": True, "properties": ["cores"]},
                response=[{"item_id": one, "label": one, "hw_type": "vmware", "subsystem": "esxi",
                           "configuration": {"cores": cell}} for one in HOSTS])


def _read(store, ctx, fake_ng, catalog, clock) -> Any:
    cluster = _cluster(store, ctx)
    outcome = REGISTRY.call("read_properties", tool_ctx(call=ctx, catalog=catalog, clock=clock,
                                                        sentence="how many cores do the hosts of PROD-CL have?"),
                            store, fake_ng, {"subject": {"scope": {"kind": "esxi", "platform": "vmware",
                                                                   "container_ref": cluster}},
                                             "properties": ["cores"]})
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    return outcome


def test_the_hosts_under_a_cluster_are_listed_and_read_by_id(store, ctx, fake_ng, catalog, clock):
    _estate(fake_ng, len(HOSTS))
    outcome = _read(store, ctx, fake_ng, catalog, clock)
    assert outcome.ok, outcome.to_json()
    data = store.read_result_data(ctx, outcome.answer.refs_out.result_ref)
    assert [row["item_id"] for row in data["rows"]] == HOSTS
    assert any("objects NG lists under the container" in note for note in outcome.answer.notes or [])


def test_counterexample_a_container_holding_more_than_one_read_takes_is_still_refused(store, ctx, fake_ng, catalog,
                                                                                        clock):
    _estate(fake_ng, MAX_CONTAINER_MEMBERS + 1)
    outcome = _read(store, ctx, fake_ng, catalog, clock)
    assert not outcome.ok and outcome.refusal.code == "unsupported", outcome.to_json()
