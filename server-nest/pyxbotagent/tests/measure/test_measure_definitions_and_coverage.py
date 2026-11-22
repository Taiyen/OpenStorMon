"""Tests for metric definitions and scope coverage: unmeasured-platform reasons, precision, units, withheld metrics."""

from __future__ import annotations

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.catalog.metadata import grain_path, version_path
from pyxbotagent.core.errors import Refusal
from pyxbotagent.core.model import Grain
from pyxbotagent.core.period import parse_period
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, FakeNg, StaticCatalog, tool_ctx
from pyxbotagent.tools import identity, measure
from pyxbotagent.tools.identity import (NgMetadata, definition_facts, measure_offer, unit_evidence, unit_not_confirmed,
                                  withheld_matching)

TODAY = {"kind": "calendar", "calendar": "today"}
METRICS_PATH = "architecture/class/virtualization/hw_type/vmware/subsystem/vm/metrics"
CPU = {"metric": "cpu_percent", "label": "CPU", "shortcut": None, "unit": "percent", "precision": 1,
       "unit_state": "stated"}
SPEED = {"metric": "read_max", "label": "Read", "shortcut": None, "unit": "TB/h", "precision": None,
         "unit_state": "needs_evidence", "unit_note": "the report may give MiB, not MB"}


@pytest.fixture(autouse=True)
def metadata_cache(clock):
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


def _architecture(ng, *, metrics=(CPU, SPEED)) -> None:
    ng.add("GET", "architecture/classes", response=[{"class": "virtualization", "label": "Virtualization",
                                                     "active": True}])
    ng.add("GET", "architecture/class/virtualization/hw_types", response=[{"hw_type": "vmware", "label": "VMware"}])
    ng.add("GET", "architecture/class/virtualization/hw_type/vmware/subsystems",
           response=[{"subsystem": "vm", "label": "VM"}])
    ng.add("GET", METRICS_PATH, response=list(metrics))


def _object(store, ctx, item_id: str = "vm-1", name: str = "app01") -> str:
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_="virtualization", platform="vmware",
                    kind="vm", name=name, verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase=name))
    store.put_object_ref(ctx, ref)
    return ref.ref


def _measure(key: str, label: str, unit: str | None = None) -> MeasureRef:
    return MeasureRef(ref="m_9", measure_kind="metric", grain=Grain(platform="vmware", kind="vm"), key=key, unit=unit,
                      label=label, source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities"))


def test_the_door_code_for_a_platform_not_measured_is_kept_and_an_unknown_one_is_other():
    coverage, unmeasured = measure._coverage({"coverage": [
        {"platform": "nutanix", "reason": "no_metric", "items_count": 3},
        {"platform": "hpe3par", "reason": "something_new", "items_count": 2},
        {"platform": "vmware", "key": "cpu_percent", "items_count": 4}]}, "vm")
    codes = {one.platform: one.reason_code for one in coverage.platforms}
    assert codes == {"nutanix": "no_metric", "hpe3par": "other", "vmware": None}
    assert unmeasured == ["nutanix", "hpe3par"]


def test_the_facts_a_definition_states_are_kept_and_nothing_else():
    assert definition_facts(SPEED) == {"unit_state": "needs_evidence", "unit_note": "the report may give MiB, not MB"}
    assert definition_facts(CPU) == {"precision": 1, "unit_state": "stated"}
    # counterpart: a precision outside what a measure may carry is no precision, never a guess
    assert "precision" not in definition_facts({"precision": 99}) and "precision" not in definition_facts(
        {"precision": True})


def test_the_decimal_places_of_a_metric_ride_on_its_measure_ref(store, ctx, fake_ng, clock):
    _architecture(fake_ng)
    tctx = tool_ctx(call=ctx, sentence=None, catalog=StaticCatalog(), clock=clock)
    offer = measure_offer(tctx, store, fake_ng, Grain(class_="virtualization", platform="vmware", kind="vm"),
                          kinds=("metric",))
    places = {one.key: one.precision for one in offer.refs}
    assert places == {"cpu_percent": 1, "read_max": None}


def test_a_unit_ng_has_not_confirmed_is_said_and_a_settled_one_is_not(store, ctx, fake_ng, clock):
    _architecture(fake_ng)
    tctx = tool_ctx(call=ctx, sentence=None, catalog=StaticCatalog(), clock=clock)
    meta = identity.ng_metadata(tctx, fake_ng)
    meta.view.metrics("vmware", "vm")  # the definitions are held, as after capabilities
    said = unit_not_confirmed(meta, _measure("read_max", "Read", "TB/h"))
    # the person reads that the unit is not confirmed; NG's evidence stays in the data, never in the sentence
    assert said.startswith("XorMon has not confirmed the unit of Read (TB/h)") and "MiB" not in said
    assert unit_evidence(meta, _measure("read_max", "Read", "TB/h")) == "the report may give MiB, not MB"
    assert unit_not_confirmed(meta, _measure("cpu_percent", "CPU", "percent")) is None
    assert unit_not_confirmed(None, _measure("read_max", "Read", "TB/h")) is None


def _tape(ctx, clock, *, checked: bool) -> NgMetadata:
    ng = FakeNg()
    ng.add("GET", "architecture/classes", response=[{"class": "tape", "label": "Tape", "active": True}])
    ng.add("GET", "architecture/class/tape/hw_types", response=[{"hw_type": "ibmts4500", "label": "TS4500"}])
    ng.add("GET", version_path(), response={"definitions_revision": "r1"})
    ng.add("GET", grain_path("tape", "ibmts4500", "drive", "metrics/withheld"),
           response=[{"metric": "utilization_percent", "reason": "NG does not compute it for a drive"}])
    cache = NgMetadataCache(clock=clock, revision_every_s=60 if checked else None)
    return NgMetadata(cache.view(ctx, ng))


def test_a_metric_ng_withholds_is_found_with_its_reason(ctx, clock):
    meta = _tape(ctx, clock, checked=True)
    grain = Grain(class_="tape", platform="ibmts4500", kind="drive")
    assert withheld_matching(meta, grain, "utilization") == [{"metric": "utilization_percent",
                                                             "reason": "NG does not compute it for a drive"}]
    assert withheld_matching(meta, grain, "errors") == []


def test_an_older_ng_is_not_asked_what_it_withholds(ctx, clock):
    meta = _tape(ctx, clock, checked=False)
    grain = Grain(class_="tape", platform="ibmts4500", kind="drive")
    assert withheld_matching(meta, grain, "utilization") == []


def test_a_measured_scope_is_read_under_the_class_of_its_platform(store, ctx, fake_ng, clock):
    _architecture(fake_ng)
    tctx = tool_ctx(call=ctx, sentence=None, catalog=StaticCatalog(), clock=clock)
    identity.ng_metadata(tctx, fake_ng)  # the cache the read's measure came with
    scope = measure._scope_of(tctx, store, {"kind": "vm", "class": "server", "platform": "vmware"})
    assert scope.class_ == "virtualization"
    assert measure._scope_of(tctx, store, {"kind": "vm", "platform": "vmware"}).class_ == "virtualization"


def test_without_the_metadata_at_hand_the_class_stays_as_sent(store, ctx, clock):
    tctx = tool_ctx(call=ctx, sentence=None, catalog=StaticCatalog(), clock=clock)
    assert measure._scope_of(tctx, store, {"kind": "vm", "class": "server", "platform": "vmware"}).class_ == "server"


def test_no_statistic_named_asks_for_the_course_whatever_the_call_sent(store, ctx, clock):
    obj = _object(store, ctx)
    tctx = tool_ctx(call=ctx, sentence="Show CPU of app01 today", catalog=StaticCatalog(), clock=clock)
    target = measure._target(tctx, store, {"object_ref": obj})
    with pytest.raises(Refusal) as refused:
        measure._values_mode(tctx, {"values": "max"}, parse_period(TODAY), target)
    assert refused.value.detail["why"] == "course_asked"


def test_the_statistic_the_sentence_names_is_read(store, ctx, clock):
    obj = _object(store, ctx)
    tctx = tool_ctx(call=ctx, sentence="What was the peak CPU of app01 today?", catalog=StaticCatalog(), clock=clock)
    target = measure._target(tctx, store, {"object_ref": obj})
    assert measure._values_mode(tctx, {"values": "max"}, parse_period(TODAY), target) == ("max", None)


def test_a_read_of_properties_naming_none_reads_every_property_ng_defines(store, ctx, fake_ng, clock):
    obj = _object(store, ctx)
    fake_ng.add("GET", measure.property_definitions_path("vmware", "vm"), response=[
        {"property_name": "os", "label": "OS Type"}, {"property_name": "ip_address", "label": "IP Address"}])
    tctx = tool_ctx(call=ctx, sentence="What is app01?", catalog=StaticCatalog(), clock=clock)
    target = measure._target(tctx, store, {"object_ref": obj})
    labels: dict[str, str] = {}
    assert measure._property_names(tctx, store, fake_ng, target, {}, labels) == ["os", "ip_address"]
    assert labels == {"os": "OS Type", "ip_address": "IP Address"}


def test_a_read_that_names_its_properties_reads_only_those(store, ctx, fake_ng, clock):
    obj = _object(store, ctx)
    fake_ng.add("GET", measure.property_definitions_path("vmware", "vm"), response=[
        {"property_name": "os", "label": "OS Type"}, {"property_name": "ip_address", "label": "IP Address"}])
    tctx = tool_ctx(call=ctx, sentence="What is the OS of app01?", catalog=StaticCatalog(), clock=clock)
    target = measure._target(tctx, store, {"object_ref": obj})
    assert measure._property_names(tctx, store, fake_ng, target, {"properties": ["os"]}) == ["os"]
