"""Missing values describe the requested source and fields; measured zero and successful rows stay visible."""

from __future__ import annotations

import pytest

from pyxbotagent.core.envelope import empty_meaning
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, Subject
from pyxbotagent.core.model import Grain


def _absence(result, obj=None):
    return {"kind": "absence", "result_refs": [result.ref],
            **({"subject": {"object_refs": [obj.ref]}} if obj else {})}


def _visible(message):
    return "\n".join(block["fallback_text"] for block in message["blocks"])


@pytest.mark.parametrize("subject_kind", ["object", "scope"])
@pytest.mark.parametrize("by_ref", [False, True])
def test_selected_missing_property_names_only_the_requested_property(world, subject_kind, by_ref):
    host = world.obj("archive-node", "host-a")
    subject = Subject(object_refs=[host.ref]) if subject_kind == "object" else Subject(
        scope={"platform": "vmware", "kind": "vm"})
    prop = MeasureRef(ref=world.store.allocate_ref(world.ctx, "p"), measure_kind="property", key="raid_level",
                      label="RAID level", grain=Grain(platform="vmware", kind="vm"), source="ng-metadata",
                      origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    world.store.put_measure_ref(world.ctx, prop)
    args = {"property_refs": [prop.ref]} if by_ref else {"properties": ["raid_level"]}
    result = world.result("read_properties", {"rows": []}, args=args, subject=subject,
                          empty=empty_meaning("read_properties"),
                          summary={"every_property": False, "properties": ["raid_level"],
                                   "property_refs": [{"ref": prop.ref, "key": "raid_level", "label": "RAID level"}]})
    message = world.compose(_absence(result))
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["kind"] == "absence"
    assert "RAID level" in claim["text"] and "RAID level" in _visible(message)
    assert "no configuration" not in claim["text"].lower()
    assert "no configuration" not in claim["statement"].lower()
    assert claim["source"]["result_refs"] == [result.ref]
    assert ("archive-node" if subject_kind == "object" else "VMware") in _visible(message)


def test_a_complete_configuration_read_keeps_its_configuration_absence(world):
    host = world.obj("archive-node", "host-a")
    result = world.result("read_properties", {"rows": []}, subject=Subject(object_refs=[host.ref]),
                          summary={"every_property": True, "properties": ["raid_level", "serial"]},
                          empty=empty_meaning("read_properties"))
    message = world.compose(_absence(result))
    [claim] = message["claims"]
    assert claim["verification"]["passed"]
    assert claim["text"] == "XorMon shows no configuration for archive-node."
    assert claim["text"] in _visible(message)


@pytest.mark.parametrize("tool", ["read_metrics", "read_series"])
def test_empty_metric_names_the_measure_object_and_read_window(world, tool):
    host = world.obj("archive-node", "host-a")
    measure = world.metric(label="CPU usage")
    window = world.window({"kind": "rolling", "rolling": "lastDay"})
    result = world.result(tool, {"series" if tool == "read_series" else "rows": []},
                          shape="series" if tool == "read_series" else "rows", window=window,
                          subject=Subject(object_refs=[host.ref], measure_refs=[measure.ref]),
                          args={"measure_ref": measure.ref}, empty=empty_meaning(tool))
    message = world.compose(_absence(result))
    [claim] = message["claims"]
    assert claim["verification"]["passed"]
    assert all(word in claim["text"] for word in ("CPU usage", "archive-node", "24 hours"))
    assert claim["window"]["from"] == window.from_ and claim["window"]["to"] == window.to
    assert "zero" in claim["does_not_mean"]
    assert claim["text"] in _visible(message)


def test_incomplete_empty_read_cannot_claim_absence_for_the_whole_scope(world):
    result = world.result("read_properties", {"rows": []}, complete=False,
                          args={"properties": ["serial"]}, summary={"every_property": False},
                          empty=empty_meaning("read_properties"),
                          subject=Subject(scope={"platform": "vmware", "kind": "vm"}))
    message = world.compose(_absence(result))
    [claim] = message["claims"]
    assert not claim["verification"]["passed"]
    assert any("R-COMPLETE" in failed for failed in claim["verification"]["failed"])
    assert "no configuration" not in _visible(message).lower()


def test_partial_properties_keep_the_measured_zero_beside_only_the_missing_property(world):
    host = world.obj("archive-node", "host-a")
    result = world.result("read_properties", {"rows": [{"item_id": host.item_id, "object_ref": host.ref,
                          "name": host.name, "properties": {"retry_count": {"value": 0, "label": "Retry count"}}}]},
                          subject=Subject(object_refs=[host.ref]), args={"properties": ["retry_count", "serial"]},
                          summary={"every_property": False, "properties": ["retry_count", "serial"]}, rows=1)
    result.missing_ids = [host.item_id]
    world.store.put_result(world.ctx, result, world.store.read_result_data(world.ctx, result.ref))
    message = world.compose({"kind": "property", "property": "retry_count", "result_refs": [result.ref],
                             "subject": {"object_refs": [host.ref]}}, _absence(result, host))
    good, missing = message["claims"]
    assert good["verification"]["passed"] and good["value"] == 0
    assert missing["verification"]["passed"] and "Serial" in missing["text"]
    assert "retry" not in missing["text"].lower() and "no configuration" not in _visible(message).lower()
    assert good["text"] in _visible(message) and missing["text"] in _visible(message)
