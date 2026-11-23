"""A measure of one kind sent for one object of another kind that holds objects of that kind (a node's CPU sent for
the cluster) is refused with the call put right to a scope under the object, when NG lists such members there
(4 Oct: "CPU % is a measure of kubernetes node; it cannot be read on SIM - kubernetes", and the model gave up)."""

from __future__ import annotations

from typing import Any

from pyxbotagent.core.errors import PUT_RIGHT
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, tool_ctx
from pyxbotagent.tools import measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.registry import REGISTRY

UNDER = {"subsystem": "node", "hw_type": "kubernetes", "container": {"item_id": "k8s-1"}}


def _read(store, ctx, fake_ng, catalog, clock, members: int) -> Any:
    cluster = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="k8s-1", class_="container",
                        platform="kubernetes", kind="cluster", name="SIM - kubernetes", verified_by="search",
                        verified_at=SAMPLE_NOW_MS, status="determined", candidates_found=1,
                        origin=Origin(turn_seq=1, how="named", phrase="SIM - kubernetes", from_ref=None,
                                      matched_words=None))
    store.put_object_ref(ctx, cluster)
    cpu = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                     grain=Grain(class_="container", platform="kubernetes", kind="node"), key="cpu_percent",
                     unit="percent", label="CPU %", direction="higher_is_worse", source="ng-metadata",
                     origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, cpu)
    fake_ng.add("POST", "architecture/items", body={"subject": UNDER, "count": True},
                response={"count": members, "items": []})
    return REGISTRY.call("read_series", tool_ctx(call=ctx, catalog=catalog, clock=clock,
                                                 sentence="how fast is cpu usage growing on SIM - kubernetes?"),
                         store, fake_ng, {"subject": {"object_ref": cluster.ref}, "measure_ref": cpu.ref,
                                          "period": {"kind": "rolling", "rolling": "lastDay"}}), cluster.ref


def test_the_nodes_under_the_cluster_are_the_call_put_right(store, ctx, fake_ng, catalog, clock):
    outcome, cluster = _read(store, ctx, fake_ng, catalog, clock, members=4)
    assert not outcome.ok and outcome.refusal.code == "unknown_measure", outcome.to_json()
    detail = outcome.refusal.detail
    assert detail["retry_with"]["subject"] == {"scope": {"kind": "node", "platform": "kubernetes",
                                                         "container_ref": cluster}}
    assert "NG lists 4 node objects under SIM - kubernetes" in detail["next_step"]


def test_counterexample_an_object_holding_none_of_them_gets_no_put_right(store, ctx, fake_ng, catalog, clock):
    outcome, _cluster = _read(store, ctx, fake_ng, catalog, clock, members=0)
    assert not outcome.ok and PUT_RIGHT not in outcome.refusal.detail and "retry_with" not in outcome.refusal.detail
