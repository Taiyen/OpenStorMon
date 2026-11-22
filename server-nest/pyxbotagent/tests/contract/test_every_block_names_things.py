from __future__ import annotations

from typing import Any

from pyxbotagent.core import schemas
from pyxbotagent.core.parts import Narrowed
from pyxbotagent.core.refs import Column, Subject

BLOCK_TYPES = ["value", "table", "comparison", "timeseries", "distribution", "relations", "text", "question"]


def subject(*refs: str) -> dict[str, Any]:
    return {"object_refs": list(refs), "selection_ref": None}


def metric_row(obj, value: float | None, page: str | None = None) -> dict[str, Any]:
    # the stored row carries no unit of its own: the measure's unit is the one said; its page is the one NG gave
    return {"item_id": obj.item_id, "object_ref": obj.ref, "name": obj.name, "platform": obj.platform,
            "kind": obj.kind, "value": value, **({"ui_path": page} if page else {})}


def every_block(world, *, names=None) -> dict[str, Any]:
    cpu = world.metric()
    window = world.window()
    app, other = world.obj("app01", "vm-1"), world.obj("app02", "vm-2")
    cluster = world.obj("cluster-a", "cl-1", kind="cluster")
    measured = [metric_row(app, 25.0, "/virtualization/vmware/vm?item_id=vm-1"), metric_row(other, 40.5)]
    metrics = world.result("read_metrics", {"rows": measured},
                           window=window, values_mode="avg", rows=2,
                           columns=[Column(key="name", label="Object", kind="text"),
                                    Column(key="platform", label="Platform", kind="text"),
                                    Column(key="value", label="Usage", unit="percent", kind="number")],
                           args={"ordering": {"direction": "desc", "limit": 2}},
                           narrowed=Narrowed(by="ranking", asked=2, outside=0),
                           subject=Subject(object_refs=[app.ref, other.ref], measure_refs=[cpu.ref]))
    samples = [[window.from_, 5.0], [window.from_ + 3_600_000, 9.0]]
    series = world.result("read_series", {"series": [{"item_id": app.item_id, "object_ref": app.ref,
                                                       "points": samples}]},
                          shape="series", window=window, subject=Subject(object_refs=[app.ref],
                                                                         measure_refs=[cpu.ref]))
    histogram = {"platform": "vmware", "kind": "vm", "key": "cpu_usage_proc", "unit": "percent", "item_count": 2,
                 "measured_count": 2, "missing_count": 0, "bins": [{"lower": 0, "upper": 50, "count": 2}]}
    spread = world.result("distribution", {"histograms": [histogram]}, shape="distribution", window=window,
                          subject=Subject(measure_refs=[cpu.ref]))
    tree = world.result("relations", {"rows": [{"item_id": cluster.item_id, "object_ref": cluster.ref,
                                                "name": cluster.name, "platform": "vmware", "kind": "cluster",
                                                "ui_path": "/virtualization/vmware/cluster-totals?item_id=cl-1"}]},
                        shape="relations", args={"object_ref": app.ref, "direction": "parents"},
                        subject=Subject(object_refs=[app.ref]))
    return world.compose(
        {"kind": "value", "subject": subject(app.ref), "result_refs": [metrics.ref], "measure_ref": cpu.ref,
         "row": {"object_ref": app.ref}},
        {"kind": "ranking", "subject": subject(), "result_refs": [metrics.ref]},
        {"kind": "comparison", "subject": subject(app.ref, other.ref), "result_refs": [metrics.ref],
         "measure_ref": cpu.ref, "row": {"object_ref": app.ref}, "row_b": {"object_ref": other.ref}},
        {"kind": "value", "subject": subject(app.ref), "result_refs": [series.ref], "measure_ref": cpu.ref,
         "row": {"object_ref": app.ref, "pick": "max"}},
        {"kind": "distribution", "subject": subject(), "result_refs": [spread.ref]},
        {"kind": "relation", "subject": subject(app.ref), "result_refs": [tree.ref], "relation": "parent",
         "row": {"object_ref": cluster.ref}},
        {"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported"},
        {"kind": "question", "result_refs": [], "question": {"text": "", "why": "missing_period",
                                                             "allow_free_text": True,
                                                             "options": [{"value": "today"}, {"value": "lastDay"}]}},
        names=world.names(measured) if names is None else names)


def ref_labels(message: dict[str, Any]) -> list[dict[str, Any]]:
    found = []
    for block in message["blocks"]:
        config = block["config"]
        holders = [config] + list(config.get("sides") or []) + list(config.get("series") or [])
        for holder in holders:
            for key in ("subject", "root"):
                if isinstance(holder.get(key), dict):
                    found.append(holder[key])
    return found


def test_every_block_type_carries_ng_labels_beside_the_keys(world):
    message = every_block(world)
    assert [one["type"] for one in message["blocks"]] == BLOCK_TYPES
    for block in message["blocks"]:
        assert not schemas.errors(block, "message#/$defs/Block"), block["type"]
    labels = ref_labels(message)
    assert labels
    app = next(one for one in labels if one["label"] == "app01")
    assert app["platform"] == "vmware" and app["platform_label"] == "VMware"
    assert app["kind"] == "vm" and app["kind_label"] == "VM"
    assert app["link"] == "/virtualization/vmware/vm?item_id=vm-1"
    relations = message["blocks"][BLOCK_TYPES.index("relations")]["config"]
    cluster = next(node for node in relations["nodes"] if node["label"] == "cluster-a")
    assert (cluster["kind"], cluster["kind_label"]) == ("cluster", "Cluster")
    assert (cluster["platform"], cluster["platform_label"]) == ("vmware", "VMware")
    assert cluster["link"] == "/virtualization/vmware/cluster-totals?item_id=cl-1"
    spread = message["blocks"][BLOCK_TYPES.index("distribution")]["config"]["histograms"][0]
    assert (spread["kind"], spread["kind_label"], spread["platform_label"]) == ("vm", "VM", "VMware")
    measure = message["blocks"][0]["config"]["measure"]
    assert measure == {"ref": measure["ref"], "label": "CPU usage", "key": "cpu_usage_proc", "unit": "%",
                       "unit_key": "percent"}


def test_without_labels_the_keys_stay_and_the_labels_are_null(world, kit):
    message = every_block(world, names=kit.NO_NAMES)
    assert [one["type"] for one in message["blocks"]] == BLOCK_TYPES
    for label in ref_labels(message):
        if label.get("item_id"):
            assert label["platform"] == "vmware" and label["kind"] in ("vm", "cluster")
            assert label["platform_label"] is None and label["kind_label"] is None
    spread = message["blocks"][BLOCK_TYPES.index("distribution")]["config"]["histograms"][0]
    assert spread["kind"] == "vm" and spread["kind_label"] is None and spread["platform_label"] is None


def test_a_label_the_object_carries_from_ng_is_said_before_any_other(world, kit):
    # the kind label a tool read into the ref is NG's own; the names of the turn do not replace it
    host = world.obj("esxi-01", "esx-1", kind="esxi", kind_label="ESXi host")
    cpu = world.metric()
    window = world.window()
    measured = [metric_row(host, 12.0, "/virtualization/vmware/esxi-cpu?item_id=esx-1")]
    result = world.result("read_metrics", {"rows": measured}, window=window, values_mode="avg",
                          rows=1, subject=Subject(object_refs=[host.ref], measure_refs=[cpu.ref]))
    message = world.compose({"kind": "value", "subject": subject(host.ref), "result_refs": [result.ref],
                             "measure_ref": cpu.ref, "row": {"object_ref": host.ref}}, names=world.names(measured))
    drawn = message["blocks"][0]["config"]["subject"]
    assert drawn["kind"] == "esxi" and drawn["kind_label"] == "ESXi host"
    assert drawn["link"] == "/virtualization/vmware/esxi-cpu?item_id=esx-1"


def test_two_kinds_with_one_label_stay_apart_by_their_keys(world):
    vm = world.obj("nx-vm", "nx-1", platform="nutanix", kind="vm")
    view = world.obj("nx-vm", "nx-host-1", platform="nutanix", kind="host_vm")
    cpu = world.metric(platform="nutanix")
    window = world.window()
    measured = [metric_row(vm, 1.0, "/virtualization/nutanix/vm?item_id=nx-1"), metric_row(view, 2.0)]
    result = world.result("read_metrics", {"rows": measured}, window=window,
                          values_mode="avg", rows=2, subject=Subject(object_refs=[vm.ref, view.ref],
                                                                     measure_refs=[cpu.ref]))
    message = world.compose({"kind": "value", "subject": subject(vm.ref), "result_refs": [result.ref],
                             "measure_ref": cpu.ref, "row": {"object_ref": vm.ref}},
                            {"kind": "value", "subject": subject(view.ref), "result_refs": [result.ref],
                             "measure_ref": cpu.ref, "row": {"object_ref": view.ref}}, names=world.names(measured))
    drawn = [block["config"]["subject"] for block in message["blocks"]]
    assert [one["kind_label"] for one in drawn] == ["VM", "VM"]
    assert [one["kind"] for one in drawn] == ["vm", "host_vm"]
    # NG keeps no page for a nutanix host_vm: its name is plain text, never a made-up link
    assert drawn[0]["link"] == "/virtualization/nutanix/vm?item_id=nx-1" and drawn[1]["link"] is None


def test_something_that_is_not_one_object_is_named_by_its_label_alone(world):
    # a count over a scope describes a set, not one NG object, so it carries no keys or link
    result = world.result("list_objects", {"count": 42, "count_only": True}, shape="value",
                          subject=Subject(scope={"platform": "vmware", "kind": "vm"}),
                          summary={"count": 42, "count_only": True})
    message = world.compose({"kind": "count", "subject": subject(), "result_refs": [result.ref]})
    drawn = message["blocks"][0]["config"]["subject"]
    assert drawn["item_id"] is None and drawn["link"] is None
    assert drawn["platform"] is None and drawn["platform_label"] is None and drawn["kind_label"] is None
    assert message["claims"][0]["text"] == "XorMon counts 42 VMware VMs."
