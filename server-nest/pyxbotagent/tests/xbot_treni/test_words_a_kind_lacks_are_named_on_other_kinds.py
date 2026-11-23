"""An offer of capabilities that lacks the asked words names the other kinds of the same platform that have them
(4 Oct: 'snapshot' asked of a Huawei OceanStor volume, kept by OceanStor as a Snapshot kind of its own; the model
said NG keeps no snapshots). A kind that has the words adds nothing."""

from __future__ import annotations

from typing import Any

from pyxbotagent.core import schemas
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools.registry import call_tool

BASE = "architecture/class/storage/hw_type/oceanstor"


def _estate(fake_ng) -> None:
    fake_ng.add("GET", "architecture/classes", response=[{"class": "storage", "label": "Storage", "active": True}])
    fake_ng.add("GET", "architecture/class/storage/hw_types", response=[{"hw_type": "oceanstor",
                                                                         "label": "Huawei OceanStor"}])
    fake_ng.add("GET", f"{BASE}/subsystems", response=[{"subsystem": "volume", "label": "Volume"},
                                                       {"subsystem": "snapshot", "label": "Snapshot"},
                                                       {"subsystem": "pool", "label": "Pool"}])
    metrics = {"volume": [{"metric": "iops", "label": "IOPS", "unit": "count"},
                          {"metric": "capacity_used", "label": "Used", "unit": "bytes"}],
               "snapshot": [{"metric": "physical_capacity_used", "label": "Physical Used", "unit": "bytes"}],
               "pool": [{"metric": "capacity_free", "label": "Free", "unit": "bytes"}]}
    for kind, rows in metrics.items():
        fake_ng.add("GET", f"{BASE}/subsystem/{kind}/metrics", response=rows)
        fake_ng.add("GET", f"{BASE}/subsystem/{kind}/properties", params={"typed": "true"},
                    response=[{"property_name": "source_volume", "label": "Source Volume", "type": "string",
                               "unit": None}] if kind == "snapshot" else [])


def _volume(store, ctx) -> str:
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="vol-1", class_="storage", platform="oceanstor",
                    kind="volume", name="LUN-PROD-01", verified_by="search", verified_at=SAMPLE_NOW_MS,
                    status="determined", candidates_found=1,
                    origin=Origin(turn_seq=1, how="named", phrase="LUN-PROD-01", from_ref=None, matched_words=None))
    store.put_object_ref(ctx, ref)
    return ref.ref


def _offer(ctx, store, fake_ng, clock, args: dict[str, Any]):
    outcome = call_tool("capabilities", tool_ctx(call=ctx, catalog=StaticCatalog(), clock=clock,
                                                 sentence="how much space do the snapshots of LUN-PROD-01 use?"),
                        store, fake_ng, args)
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    assert outcome.ok, outcome.to_json()
    return outcome.answer


def test_a_word_the_volume_lacks_names_the_snapshot_kind_of_the_platform(ctx, store, fake_ng, clock):
    _estate(fake_ng)
    answer = _offer(ctx, store, fake_ng, clock, {"object_ref": _volume(store, ctx), "query": "snapshot"})
    [other] = answer.summary["on_other_kinds"]
    assert other["kind"] == "snapshot" and other["label"] == "Snapshot"
    assert any("Snapshot (snapshot)" in note and "Never say NG has no such measure" in note
               for note in answer.notes or [])


def test_the_scope_of_one_platform_names_them_too(ctx, store, fake_ng, clock):
    _estate(fake_ng)
    answer = _offer(ctx, store, fake_ng, clock, {"scope": {"platform": "oceanstor", "kind": "volume"},
                                                 "query": "snapshot"})
    assert [one["kind"] for one in answer.summary["on_other_kinds"]] == ["snapshot"]


def test_counterexample_a_kind_that_has_the_words_adds_nothing(ctx, store, fake_ng, clock):
    _estate(fake_ng)
    answer = _offer(ctx, store, fake_ng, clock, {"object_ref": _volume(store, ctx), "query": "used"})
    assert "on_other_kinds" not in answer.summary


SAN = "architecture/class/san/hw_type"


def _san(fake_ng) -> None:
    # 6 Oct: 'unused ports on SAN devices' was read on ports; NG keeps Unused ports on the switch (device) instead
    fake_ng.add("GET", "architecture/classes", response=[{"class": "san", "label": "SAN", "active": True}])
    fake_ng.add("GET", "architecture/class/san/hw_types", response=[
        {"hw_type": "sanbrcd", "label": "SAN Brocade"}, {"hw_type": "sanbrcdrestapi", "label": "SAN Brocade REST API"}])
    for platform in ("sanbrcd", "sanbrcdrestapi"):
        fake_ng.add("GET", f"{SAN}/{platform}/subsystems", response=[{"subsystem": "device", "label": "Device"},
                                                                     {"subsystem": "sanport", "label": "SAN Port"}])
        fake_ng.add("GET", f"{SAN}/{platform}/subsystem/sanport/metrics",
                    response=[{"metric": "data_in", "label": "Data In", "unit": "bytes_per_second"}])
        fake_ng.add("GET", f"{SAN}/{platform}/subsystem/sanport/properties", params={"typed": "true"},
                    response=[{"property_name": "speed", "label": "Speed", "type": "number", "unit": None}])
        fake_ng.add("GET", f"{SAN}/{platform}/subsystem/device/metrics", response=[])
        fake_ng.add("GET", f"{SAN}/{platform}/subsystem/device/properties", params={"typed": "true"},
                    response=[{"property_name": "unused_ports", "label": "Unused ports", "type": "number",
                               "unit": None},
                              {"property_name": "free_ports", "label": "Free ports", "type": "number", "unit": None}])


def test_a_scope_of_several_platforms_names_the_kind_that_keeps_the_words_on_each(ctx, store, fake_ng, clock):
    _san(fake_ng)
    answer = _offer(ctx, store, fake_ng, clock, {"scope": {"class": "san", "kind": "sanport"}, "query": "unused"})
    assert [(one["platform"], one["kind"], one["measures"]) for one in answer.summary["on_other_kinds"]] == [
        ("sanbrcd", "device", ["Unused ports"]), ("sanbrcdrestapi", "device", ["Unused ports"])]
    assert any("Unused ports" in note and "Never say NG has no such measure" in note for note in answer.notes or [])


def test_the_measure_ng_names_with_the_words_asked_is_marked_in_the_offer(ctx, store, fake_ng, clock):
    # 6 Oct: 'top VMware VMs by CPU Hz' read CPU Reserved; NG names cpu_usage 'CPU Hz'
    base = "architecture/class/virtualization/hw_type/vmware"
    fake_ng.add("GET", "architecture/classes", response=[{"class": "virtualization", "label": "Server",
                                                          "active": True}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_types", response=[{"hw_type": "vmware",
                                                                                "label": "VMware"}])
    fake_ng.add("GET", f"{base}/subsystems", response=[{"subsystem": "vm", "label": "VM"}])
    fake_ng.add("GET", f"{base}/subsystem/vm/metrics", response=[
        {"metric": "cpu_usage", "label": "Usage", "long_label": "CPU Hz", "unit": "hertz"},
        {"metric": "cpu_usage_max", "label": "Usage (Peak)", "long_label": "CPU Hz (Peak)", "unit": "hertz"},
        {"metric": "cpu_alloc", "label": "Reserved", "long_label": "CPU Reserved", "unit": "hertz"}])
    fake_ng.add("GET", f"{base}/subsystem/vm/properties", params={"typed": "true"}, response=[])
    answer = _offer(ctx, store, fake_ng, clock, {"scope": {"platform": "vmware", "kind": "vm"}, "query": "CPU Hz"})
    marked = store.get_measure_ref(ctx, answer.summary["named_as_asked"])
    assert marked.key == "cpu_usage"
    assert any("NG names 'CPU Hz'" in note for note in answer.notes or [])


def test_counterexample_a_short_label_hiding_a_peak_is_not_named_as_asked(ctx, store, fake_ng, clock):
    base = "architecture/class/virtualization/hw_type/nutanix"
    fake_ng.add("GET", "architecture/classes", response=[{"class": "virtualization", "label": "Server",
                                                          "active": True}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_types", response=[{"hw_type": "nutanix",
                                                                                "label": "Nutanix"}])
    fake_ng.add("GET", f"{base}/subsystems", response=[{"subsystem": "host", "label": "Host"}])
    fake_ng.add("GET", f"{base}/subsystem/host/metrics", response=[
        {"metric": "cpu_utilization_percent", "label": "CPU", "long_label": "CPU %", "unit": "percent"},
        {"metric": "cpu_utilization_percent_max", "label": "CPU", "long_label": "CPU % (Peak)", "unit": "percent"}])
    fake_ng.add("GET", f"{base}/subsystem/host/properties", params={"typed": "true"}, response=[])
    answer = _offer(ctx, store, fake_ng, clock, {"scope": {"platform": "nutanix", "kind": "host"}, "query": "CPU"})
    marked = answer.summary.get("named_as_asked")
    assert marked is None or store.get_measure_ref(ctx, marked).key == "cpu_utilization_percent"
