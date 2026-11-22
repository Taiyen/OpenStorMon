"""label_turn_rows fills in NG's labels for bare keys in a turn's rows, reading each kind at most once even on a
cold cache; a warm cache or rows with labels already asks NG nothing, and a failed read leaves rows as they were."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.agent.runner import label_turn_rows
from pyxbotagent.core.refs import Freshness, Recipe, Result, Subject, pending_data
from pyxbotagent.testing import FakeNg, StaticCatalog, tool_ctx

CLASSES = [{"class": "virtualization", "label": "Server", "active": True},
           {"class": "storage", "label": "Storage", "active": True}]
HW_TYPES = {"virtualization": [{"hw_type": "vmware", "label": "VMware"}, {"hw_type": "hyperv", "label": "Hyper-V"}],
            "storage": [{"hw_type": "nimble", "label": "HPE Nimble"}]}
SUBSYSTEMS = {"vmware": [{"subsystem": "respool", "label": "Resource Pool"}, {"subsystem": "vm", "label": "VM"}],
              "hyperv": [{"subsystem": "vm", "label": "VM"}],
              "nimble": [{"subsystem": "volume", "label": "Volume"}, {"subsystem": "pool", "label": ""}]}
CLASS_OF = {"vmware": "virtualization", "hyperv": "virtualization", "nimble": "storage"}
METRICS = [{"metric": "io_rate", "label": "IO rate", "shortcut": "IOPS", "unit": "IOPS"}]


@pytest.fixture
def ng() -> FakeNg:
    """NG of this file's own installation; the metadata cache is the test's own and cold at its start (conftest)."""
    return FakeNg()


def _definitions(ng) -> None:
    ng.add("GET", "architecture/classes", response=CLASSES)
    for class_, rows in HW_TYPES.items():
        ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
    for platform, rows in SUBSYSTEMS.items():
        ng.add("GET", f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystems", response=rows)
    ng.add("GET", "architecture/class/storage/hw_type/nimble/subsystem/volume/metrics", response=METRICS)


def _keep(store, ctx, clock, tool: str, rows: list[dict[str, Any]], shape: str = "rows") -> str:
    ref = store.allocate_ref(ctx, "r")
    store.put_result(ctx, Result(ref=ref, tool=tool, recipe=Recipe(tool=tool, args={}), subject=Subject(),
                                 shape=shape, row_count=len(rows), complete=True, freshness=Freshness(read_at=clock()),
                                 data=pending_data(clock()), created_at=clock()), {"rows": rows})
    return ref


def _rows(store, ctx, ref) -> list[dict[str, Any]]:
    return store.read_result_data(ctx, ref)["rows"]


def _turn(store, ctx, clock):
    relation = _keep(store, ctx, clock, "relations", [
        {"item_id": "rp-1", "name": "Production", "class": "virtualization", "platform": "vmware",
         "kind": "respool"}], shape="relations")
    alerts = _keep(store, ctx, clock, "alerts_active", [
        {"item_id": "v-1", "name": "vol01", "platform": "nimble", "kind": "volume", "metric": "io_rate",
         "metric_label": None, "level": "warning"}])
    return relation, alerts


def test_a_cold_cache_reads_once_per_kind_and_the_rows_say_ngs_labels(store, ctx, clock, ng):
    _definitions(ng)
    relation, alerts = _turn(store, ctx, clock)
    tctx = tool_ctx(call=ctx, sentence="where does Production live, and what alerts fire?", catalog=StaticCatalog(),
                    clock=clock)
    assert label_turn_rows(tctx, store, ng, {relation, alerts}) is None
    [row] = _rows(store, ctx, relation)
    assert (row["kind_label"], row["platform_label"], row["class_label"]) == ("Resource Pool", "VMware", "Server")
    [alert] = _rows(store, ctx, alerts)
    assert alert["metric_label"] == "IO rate" and alert["kind_label"] == "Volume"
    asked = [path for _method, path, _payload in ng.requests]
    # one read of the kinds of each platform the rows name, one of the metrics of the grain an alert names
    assert asked.count("architecture/class/virtualization/hw_type/vmware/subsystems") == 1
    assert asked.count("architecture/class/storage/hw_type/nimble/subsystems") == 1
    assert asked.count("architecture/class/storage/hw_type/nimble/subsystem/volume/metrics") == 1


def test_counterexample_a_kind_the_turn_does_not_name_is_not_read(store, ctx, clock, ng):
    _definitions(ng)
    relation, alerts = _turn(store, ctx, clock)
    tctx = tool_ctx(call=ctx, sentence=None, catalog=StaticCatalog(), clock=clock)
    label_turn_rows(tctx, store, ng, {relation, alerts})
    asked = [path for _method, path, _payload in ng.requests]
    assert "architecture/class/virtualization/hw_type/hyperv/subsystems" not in asked


def test_counterexample_a_warm_cache_asks_ng_nothing(store, ctx, clock, ng):
    _definitions(ng)
    relation, alerts = _turn(store, ctx, clock)
    tctx = tool_ctx(call=ctx, sentence=None, catalog=StaticCatalog(), clock=clock)
    label_turn_rows(tctx, store, ng, {relation, alerts})
    before = len(ng.requests)
    # the next turn names the same kinds: the cache holds them
    again = _keep(store, ctx, clock, "relations", [
        {"item_id": "rp-2", "name": "Test", "class": "virtualization", "platform": "vmware", "kind": "respool"}],
                  shape="relations")
    label_turn_rows(tctx, store, ng, {again})
    assert len(ng.requests) == before
    assert _rows(store, ctx, again)[0]["kind_label"] == "Resource Pool"


def test_counterexample_rows_with_their_labels_ask_nothing_and_keep_them(store, ctx, clock, ng):
    ref = _keep(store, ctx, clock, "search_objects", [
        {"item_id": "vm-1", "name": "app01", "class": "virtualization", "class_label": "Virtualization",
         "platform": "vmware", "platform_label": "VMware vSphere", "kind": "vm", "kind_label": "Virtual machine"}])
    tctx = tool_ctx(call=ctx, sentence=None, catalog=StaticCatalog(), clock=clock)
    assert label_turn_rows(tctx, store, ng, {ref}) is None
    assert ng.requests == []
    assert _rows(store, ctx, ref)[0]["platform_label"] == "VMware vSphere"


def test_counterexample_a_label_ng_does_not_give_stays_out(store, ctx, clock, ng):
    _definitions(ng)
    ref = _keep(store, ctx, clock, "relations", [
        {"item_id": "p-1", "name": "pool01", "class": "storage", "platform": "nimble", "kind": "pool"}],
                shape="relations")
    tctx = tool_ctx(call=ctx, sentence=None, catalog=StaticCatalog(), clock=clock)
    label_turn_rows(tctx, store, ng, {ref})
    [row] = _rows(store, ctx, ref)
    assert not row.get("kind_label") and row["platform_label"] == "HPE Nimble"


def test_counterexample_an_ng_that_cannot_be_read_leaves_the_rows_and_says_so(store, ctx, clock, ng):
    ng.add("GET", "architecture/classes", error={"status": 502, "kind": "status", "body": "Bad Gateway"})
    relation, alerts = _turn(store, ctx, clock)
    tctx = tool_ctx(call=ctx, sentence=None, catalog=StaticCatalog(), clock=clock)
    said = label_turn_rows(tctx, store, ng, {relation, alerts})
    assert said is not None and "could not be read" in said
    assert "kind_label" not in _rows(store, ctx, relation)[0]


def test_counterexample_a_row_that_carries_its_labels_asks_nothing_of_its_platform(store, ctx, clock, ng):
    _definitions(ng)
    ref = _keep(store, ctx, clock, "search_objects", [
        {"item_id": "vm-1", "name": "app01", "class": "virtualization", "class_label": "Server",
         "platform": "hyperv", "platform_label": "Hyper-V", "kind": "vm", "kind_label": "VM"},
        {"item_id": "rp-1", "name": "Production", "class": "virtualization", "platform": "vmware",
         "kind": "respool"}])
    tctx = tool_ctx(call=ctx, sentence=None, catalog=StaticCatalog(), clock=clock)
    label_turn_rows(tctx, store, ng, {ref})
    asked = [path for _method, path, _payload in ng.requests]
    assert "architecture/class/virtualization/hw_type/hyperv/subsystems" not in asked
    assert _rows(store, ctx, ref)[1]["kind_label"] == "Resource Pool"
