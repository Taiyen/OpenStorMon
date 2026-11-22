"""A set that's exactly one scope's objects goes to NG as that scope, never as a list of member ids."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.period import LATEST_WINDOW_MS
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import identity, measure, sets  # noqa: F401 - registers the tools
from pyxbotagent.tools.companions import TIE_LOOK
from pyxbotagent.tools.measure import AGGREGATE_PATH, CONFIGURATION_PATH, DISTRIBUTION_PATH
from pyxbotagent.tools.registry import REGISTRY

HOUR_MS = 3_600_000
NOW_S = SAMPLE_NOW_MS // 1000
LAST_HOUR = {"kind": "rolling", "rolling": "lastHour"}
START = SAMPLE_NOW_MS - HOUR_MS
VMWARE_VMS = {"platform": "vmware", "kind": "vm"}
NG_SCOPE_KEYS = {"class", "kind", "platforms", "container"}


@pytest.fixture(autouse=True)
def metadata_cache(clock):
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


def architecture(fake_ng, *, subsystems=("vm", "cluster")):
    fake_ng.add("GET", "architecture/classes", response=[{"class": "virtualization", "label": "Virtualization",
                                                           "active": True}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_types", response=[{"hw_type": "vmware",
                                                                                 "label": "VMware"}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_type/vmware/subsystems",
                response=[{"subsystem": one, "label": one} for one in subsystems])


def listing(fake_ng, ids):
    fake_ng.add("POST", "architecture/items", body={"subject": {"subsystem": "vm", "hw_type": "vmware"}, "page": 1,
                                                    "limit": 1000},
                response={"count": len(ids), "page": 1, "limit": 1000,
                          "items": [{"item_id": one, "label": f"vm-{one}", "hw_type": "vmware", "subsystem": "vm",
                                     "parent": "esx-a"} for one in ids]})


def put_measure(store, ctx):
    ref = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric", grain=Grain(platform="vmware", kind="vm"),
                     key="cpu_percent", unit="%", label="CPU", direction="higher_is_worse", source="ng-metadata",
                     origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, ref)
    return ref.ref


def put_object(store, ctx, item_id, name, *, kind="cluster"):
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_="virtualization", platform="vmware",
                    kind=kind, name=name, verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase=name))
    store.put_object_ref(ctx, ref)
    return ref.ref


def row(item_id, value, *, platform="vmware", unit="%", **extra):
    return {"item_id": item_id, "label": f"vm-{item_id}", "hw_type": platform, "subsystem": "vm",
            "parent": "esx-a", "contributed_key": "cpu_percent", "unit_shortcut": unit, "value": value, **extra}


def aggregate_answer(items, *, count=None, platforms=("vmware",), **extra):
    counts = count if isinstance(count, dict) else {one: (len(items) if count is None else count)
                                                    for one in platforms}
    return {"metadata": {"total": len(items), "returned": len(items),
                         "coverage": [{"platform": one, "key": "cpu_percent", "items_count": counts[one]}
                                      for one in platforms],
                         "windows": [{"label": "custom", "start": START // 1000, "end": NOW_S}]},
            "items": items, **extra}


def configuration_row(item_id):
    return {"item_id": item_id, "label": f"vm-{item_id}", "hw_type": "vmware", "subsystem": "vm", "parent": "esx-a",
            "configuration": {"os": {"raw": "Linux", "value": "Linux", "unit": None, "type": "string",
                                     "label": "Linux"}}}


def call(name, tctx, store, fake_ng, args):
    outcome = REGISTRY.call(name, tctx, store, fake_ng, args)
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    return outcome


def sent(fake_ng, path):
    """The bodies NG received on one door, in order."""
    return [payload for _method, where, payload in fake_ng.requests if where == path]


def has_id_list(value: Any) -> bool:
    if isinstance(value, dict):
        return any(key in ("item_ids", "uuids") or has_id_list(inner) for key, inner in value.items())
    if isinstance(value, list):
        return any(has_id_list(inner) for inner in value)
    return False


def assert_one_scope_call(body, expected_scope):
    """The body is one call over a scope NG's own tests read, and no id list goes out."""
    assert not has_id_list(body), body
    assert set(body["scope"]) <= NG_SCOPE_KEYS
    assert body["scope"] == expected_scope


VMWARE_VM_SCOPE = {"class": "virtualization", "kind": "vm", "platforms": ["vmware"]}


def listed_vms(tctx, store, fake_ng, ids):
    architecture(fake_ng)
    listing(fake_ng, ids)
    listed = call("list_objects", tctx, store, fake_ng, {"scope": VMWARE_VMS})
    assert listed.ok, listed.to_json()
    return listed.answer.refs_out.selection_ref


def test_a_listed_kind_is_read_as_its_scope_by_every_reading_tool(store, ctx, fake_ng, tctx):
    ids = [f"vm-{n}" for n in range(6)]
    s_1 = listed_vms(tctx, store, fake_ng, ids)
    metric = put_measure(store, ctx)
    scope = {"class": "virtualization", "kind": "vm", "platforms": ["vmware"]}

    # a ranking over the listing: one call over the kind, NG ranks it
    fake_ng.add("POST", AGGREGATE_PATH, body={"values": "avg", "metric": ["cpu_percent"], "scope": scope,
                                              "start": START, "end": SAMPLE_NOW_MS,
                                              "ordering": {"direction": "desc", "limit": 2 + TIE_LOOK}},
                response=aggregate_answer([row("vm-4", 91.0), row("vm-2", 77.0)], count=6))
    ranked = call("read_metrics", tctx, store, fake_ng, {"subject": {"selection_ref": s_1}, "measure_ref": metric,
                                                         "period": LAST_HOUR,
                                                         "ordering": {"direction": "desc", "limit": 2}})
    assert ranked.ok, ranked.to_json()
    assert_one_scope_call(sent(fake_ng, AGGREGATE_PATH)[-1], scope)
    answer = ranked.answer
    assert (answer.narrowed.asked, answer.narrowed.outside) == (6, 4)
    assert answer.summary["objects"]["held"] == 6
    assert not any("NG counts" in note for note in answer.notes)
    # "those two" is a cut the caller holds now: the ranked selection keeps its ids
    top = store.get_selection(ctx, answer.refs_out.selection_ref)
    assert top.item_ids == ["vm-4", "vm-2"] and top.origin.derived_from == [s_1]

    # the spread over the listing: the same scope, no ids
    fake_ng.add("POST", DISTRIBUTION_PATH, body={"values": "avg", "metric": ["cpu_percent"], "scope": scope,
                                                 "start": START, "end": SAMPLE_NOW_MS},
                response={**aggregate_answer([row(one, 10.0 * n) for n, one in enumerate(ids)]),
                          "distribution": {"bins_requested": None, "histograms": []}})
    spread = call("distribution", tctx, store, fake_ng, {"subject": {"selection_ref": s_1}, "measure_ref": metric,
                                                         "period": LAST_HOUR})
    assert spread.ok, spread.to_json()
    assert_one_scope_call(sent(fake_ng, DISTRIBUTION_PATH)[-1], scope)

    # the properties of the listing: the configuration door by platform and kind
    fake_ng.add("GET", "exporter/v1/props/vmware/vm", response=[{"property_name": "os", "label": "Guest OS"}])
    fake_ng.add("POST", CONFIGURATION_PATH, body={"subject": {"class": "virtualization", "hw_type": "vmware",
                                                              "subsystem": "vm"},
                                                  "typed": True, "properties": ["os"]},
                response=[configuration_row(one) for one in ids])
    props = call("read_properties", tctx, store, fake_ng, {"subject": {"selection_ref": s_1}, "properties": ["os"]})
    assert props.ok, props.to_json()
    assert not has_id_list(sent(fake_ng, CONFIGURATION_PATH)[-1])
    assert props.answer.missing_ids == [] and len(props.answer.rows) == 6
    assert not fake_ng.unplayed()


def test_a_listed_kind_right_now_is_one_scope_call_and_the_sample_times_are_read_for_the_rows_it_returned(
        store, ctx, fake_ng, tctx):
    ids = ["vm-1", "vm-2", "vm-3"]
    s_1 = listed_vms(tctx, store, fake_ng, ids)
    metric = put_measure(store, ctx)
    start = SAMPLE_NOW_MS - LATEST_WINDOW_MS
    fake_ng.add("POST", AGGREGATE_PATH, body={"values": "last", "metric": ["cpu_percent"],
                                              "scope": {"class": "virtualization", "kind": "vm", "platforms": ["vmware"]},
                                              "start": start, "end": SAMPLE_NOW_MS,
                                              "ordering": {"direction": "desc", "limit": 1 + TIE_LOOK}},
                response=aggregate_answer([row("vm-2", 88.0)], count=3))
    # NG's scope rows carry no sample time; the time is read for the one row NG ranked, by its id
    fake_ng.add("POST", AGGREGATE_PATH, body={"uuids": ["vm-2"], "metric": ["cpu_percent"], "values": "last",
                                              "start": start, "end": SAMPLE_NOW_MS},
                response={"items": [{"item_id": "vm-2", "metric": "cpu_percent [%]",
                                     "timeseries": {"2026-09-24T07:55:00.000Z": 88.0}}]})

    outcome = call("read_metrics", tctx, store, fake_ng, {"subject": {"selection_ref": s_1}, "measure_ref": metric,
                                                          "period": {"kind": "latest"},
                                                          "ordering": {"direction": "desc", "limit": 1}})

    assert outcome.ok, outcome.to_json()
    assert not fake_ng.unplayed()
    assert not has_id_list(sent(fake_ng, AGGREGATE_PATH)[0])
    assert outcome.answer.rows[0]["time"] is not None


def test_a_set_narrowed_to_a_container_is_read_under_that_container_and_its_properties_by_its_ids(
        store, ctx, fake_ng, tctx):
    ids = [f"vm-{n}" for n in range(6)]
    s_1 = listed_vms(tctx, store, fake_ng, ids)
    cluster = put_object(store, ctx, "cl-dr", "DR")
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True, "properties": []},
                response=[configuration_row(one) for one in ids])
    fake_ng.add("GET", "architecture/relations/cl-dr", params={"direction": "children"},
                response={"item": {"item_id": "cl-dr"}, "direction": "children", "items_dropped": 0,
                          "items": [{"item_id": one, "hw_type": "vmware", "subsystem": "vm"} for one in ids[:3]]})
    narrowed = call("narrow_selection", tctx, store, fake_ng, {"selection_ref": s_1, "container_ref": cluster})
    assert narrowed.ok, narrowed.to_json()
    s_2 = narrowed.answer.refs_out.selection_ref
    assert store.get_selection(ctx, s_2).item_ids == ids[:3]
    metric = put_measure(store, ctx)
    under = {"class": "virtualization", "kind": "vm", "platforms": ["vmware"], "container": {"item_id": "cl-dr"}}

    fake_ng.add("POST", AGGREGATE_PATH, body={"values": "avg", "metric": ["cpu_percent"], "scope": under,
                                              "start": START, "end": SAMPLE_NOW_MS,
                                              "ordering": {"direction": "desc", "limit": 5 + TIE_LOOK}},
                response=aggregate_answer([row(one, 50.0) for one in ids[:3]]))
    ranked = call("read_metrics", tctx, store, fake_ng, {"subject": {"selection_ref": s_2}, "measure_ref": metric,
                                                         "period": LAST_HOUR,
                                                         "ordering": {"direction": "desc", "limit": 5}})
    assert ranked.ok, ranked.to_json()
    assert_one_scope_call(sent(fake_ng, AGGREGATE_PATH)[-1], under)

    fake_ng.add("POST", DISTRIBUTION_PATH, body={"values": "avg", "metric": ["cpu_percent"], "scope": under,
                                                 "start": START, "end": SAMPLE_NOW_MS},
                response={**aggregate_answer([row(one, 50.0) for one in ids[:3]]),
                          "distribution": {"histograms": []}})
    assert call("distribution", tctx, store, fake_ng, {"subject": {"selection_ref": s_2}, "measure_ref": metric,
                                                       "period": LAST_HOUR}).ok
    assert_one_scope_call(sent(fake_ng, DISTRIBUTION_PATH)[-1], under)

    # the configuration door names no container, so the held set goes by its ids
    fake_ng.add("GET", "exporter/v1/props/vmware/vm", response=[{"property_name": "os", "label": "Guest OS"}])
    fake_ng.add("POST", CONFIGURATION_PATH, body={"uuids": ids[:3], "typed": True, "properties": ["os"]},
                response=[configuration_row(one) for one in ids[:3]])
    props = call("read_properties", tctx, store, fake_ng, {"subject": {"selection_ref": s_2}, "properties": ["os"]})
    assert props.ok, props.to_json()
    assert not fake_ng.unplayed()


def test_the_whole_scope_a_read_measured_is_read_again_as_that_scope(store, ctx, fake_ng, tctx):
    metric = put_measure(store, ctx)
    scope = {"kind": "vm", "platforms": ["vmware"]}
    fake_ng.add("POST", AGGREGATE_PATH, body={"values": "avg", "metric": ["cpu_percent"], "scope": scope,
                                              "start": START, "end": SAMPLE_NOW_MS},
                response=aggregate_answer([row("vm-1", 10.0), row("vm-2", 20.0), row("vm-3", None)]))
    first = call("read_metrics", tctx, store, fake_ng, {"subject": {"scope": VMWARE_VMS}, "measure_ref": metric,
                                                        "period": LAST_HOUR})
    s_1 = first.answer.refs_out.selection_ref
    assert store.get_selection(ctx, s_1).item_ids == ["vm-1", "vm-2", "vm-3"]

    fake_ng.add("POST", AGGREGATE_PATH, body={"values": "max", "metric": ["cpu_percent"], "scope": scope,
                                              "start": START, "end": SAMPLE_NOW_MS},
                response=aggregate_answer([row("vm-1", 15.0), row("vm-2", 25.0), row("vm-3", None)]))
    again = call("read_metrics", tctx, store, fake_ng, {"subject": {"selection_ref": s_1}, "measure_ref": metric,
                                                        "period": LAST_HOUR, "values": "max"})
    assert again.ok, again.to_json()
    assert_one_scope_call(sent(fake_ng, AGGREGATE_PATH)[-1], scope)
    assert again.answer.missing_ids == ["vm-3"]   # the held object without a value stays named

    fake_ng.add("GET", "exporter/v1/props/vmware/vm", response=[{"property_name": "os", "label": "Guest OS"}])
    fake_ng.add("POST", CONFIGURATION_PATH, body={"subject": {"hw_type": "vmware", "subsystem": "vm"},
                                                  "typed": True, "properties": ["os"]},
                response=[configuration_row(one) for one in ("vm-1", "vm-2", "vm-3")])
    assert call("read_properties", tctx, store, fake_ng, {"subject": {"selection_ref": s_1},
                                                          "properties": ["os"]}).ok
    assert not has_id_list(sent(fake_ng, CONFIGURATION_PATH)[-1])
    assert not fake_ng.unplayed()


def test_a_cut_the_caller_holds_still_goes_by_its_ids(store, ctx, fake_ng, tctx):
    metric = put_measure(store, ctx)
    fake_ng.add("POST", AGGREGATE_PATH, body={"values": "avg", "metric": ["cpu_percent"],
                                              "scope": {"kind": "vm", "platforms": ["vmware"]},
                                              "start": START, "end": SAMPLE_NOW_MS,
                                              "ordering": {"direction": "desc", "limit": 2 + TIE_LOOK}},
                response=aggregate_answer([row("vm-4", 91.0), row("vm-2", 77.0)], count=5))
    top = call("read_metrics", tctx, store, fake_ng, {"subject": {"scope": VMWARE_VMS}, "measure_ref": metric,
                                                      "period": LAST_HOUR,
                                                      "ordering": {"direction": "desc", "limit": 2}})
    s_top = top.answer.refs_out.selection_ref

    # "the memory of those two" is about those two, whatever the scope holds by now
    fake_ng.add("POST", AGGREGATE_PATH, body={"values": "avg", "metric": ["cpu_percent"],
                                              "scope": {"kind": "vm", "platforms": ["vmware"],
                                                        "item_ids": ["vm-4", "vm-2"]},
                                              "start": START, "end": SAMPLE_NOW_MS},
                response=aggregate_answer([row("vm-4", 90.0), row("vm-2", 70.0)]))
    those = call("read_metrics", tctx, store, fake_ng, {"subject": {"selection_ref": s_top}, "measure_ref": metric,
                                                        "period": LAST_HOUR})
    assert those.ok, those.to_json()
    assert not fake_ng.unplayed()
    assert "held" not in those.answer.summary["objects"]


def test_a_count_other_than_the_one_the_set_held_is_said(store, ctx, fake_ng, tctx):
    s_1 = listed_vms(tctx, store, fake_ng, ["vm-1", "vm-2", "vm-3"])
    metric = put_measure(store, ctx)
    fake_ng.add("POST", AGGREGATE_PATH, body={"values": "avg", "metric": ["cpu_percent"],
                                              "scope": {"class": "virtualization", "kind": "vm", "platforms": ["vmware"]},
                                              "start": START, "end": SAMPLE_NOW_MS},
                response=aggregate_answer([row(one, 5.0) for one in ("vm-1", "vm-2", "vm-3", "vm-9")], count=4))

    outcome = call("read_metrics", tctx, store, fake_ng, {"subject": {"selection_ref": s_1}, "measure_ref": metric,
                                                          "period": LAST_HOUR})

    answer = outcome.answer
    assert answer.summary["objects"]["asked"] == 4 and answer.summary["objects"]["held"] == 3
    said = [note for note in answer.notes if "NG counts" in note]
    assert len(said) == 1 and "held 3 objects" in said[0] and "NG counts 4" in said[0]
    assert s_1 not in said[0]   # the sentence may be shown beside the answer, so it names no ref


def test_ng_failing_on_a_set_read_as_its_scope_holds_for_the_same_scope_asked_outright(store, ctx, fake_ng, tctx):
    s_1 = listed_vms(tctx, store, fake_ng, ["vm-1", "vm-2", "vm-3"])
    metric = put_measure(store, ctx)
    ordering = {"direction": "desc", "limit": 2}
    fake_ng.add("POST", AGGREGATE_PATH, body={"values": "avg", "metric": ["cpu_percent"],
                                              "scope": {"class": "virtualization", "kind": "vm", "platforms": ["vmware"]},
                                              "start": START, "end": SAMPLE_NOW_MS,
                                              "ordering": {**ordering, "limit": 2 + TIE_LOOK}},
                error={"status": 500, "body": "Internal error"})
    failed = call("read_metrics", tctx, store, fake_ng, {"subject": {"selection_ref": s_1}, "measure_ref": metric,
                                                         "period": LAST_HOUR, "ordering": ordering})
    assert failed.refusal_code == "ng_error"
    asked = len(fake_ng.requests)

    # the same body again, only through the scope instead of the listing: NG is not asked a second time
    outright = call("read_metrics", tctx, store, fake_ng, {"subject": {"scope": VMWARE_VMS}, "measure_ref": metric,
                                                           "period": LAST_HOUR, "ordering": ordering})
    assert outright.refusal_code == "ng_error"
    assert "again" in outright.refusal.detail["not_asked"]
    assert len(fake_ng.requests) == asked


def test_values_in_different_units_are_not_put_under_one_unit_nor_ranked_as_one_measure(store, ctx, fake_ng, tctx):
    metric = put_measure(store, ctx)
    fake_ng.add("POST", AGGREGATE_PATH, body={"values": "avg", "metric": ["cpu_percent"], "scope": {"kind": "vm"},
                                              "start": START, "end": SAMPLE_NOW_MS,
                                              "ordering": {"direction": "desc", "limit": 2 + TIE_LOOK}},
                response=aggregate_answer([row("vm-1", 2_000_000_000.0, platform="other", unit="Hz"),
                                           row("vm-2", 40.0)], platforms=("vmware", "other"), count=2))

    outcome = call("read_metrics", tctx, store, fake_ng, {"subject": {"scope": {"kind": "vm"}}, "measure_ref": metric,
                                                          "period": LAST_HOUR,
                                                          "ordering": {"direction": "desc", "limit": 2}})

    answer = outcome.answer
    assert outcome.ok and answer.extras["unit"] is None
    assert [one["unit"] for one in answer.rows] == ["Hz", "%"]
    said = [note for note in answer.notes if "different units" in note]
    assert len(said) == 1 and "Hz on other" in said[0] and "% on vmware" in said[0]
    assert "not those of one measure" in said[0]
    assert "not all there is" in answer.page.shows   # a ranking across units is not the ranking asked for


def test_a_sibling_platform_is_named_only_when_it_records_the_kind_read(store, ctx, fake_ng, clock):
    catalog = StaticCatalog(families={"vmware": ["vmware", "tanzu", "vmwarex"]})
    tctx = tool_ctx(call=ctx, catalog=catalog, clock=clock)
    fake_ng.add("GET", "architecture/classes", response=[
        {"class": "virtualization", "label": "Virtualization", "active": True},
        {"class": "container", "label": "Containers", "active": True}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_types", response=[
        {"hw_type": "vmware", "label": "VMware"}, {"hw_type": "vmwarex", "label": "VMware X"}])
    fake_ng.add("GET", "architecture/class/container/hw_types", response=[{"hw_type": "tanzu", "label": "Tanzu"}])
    fake_ng.add("GET", "architecture/class/container/hw_type/tanzu/subsystems",
                response=[{"subsystem": "pod", "label": "Pods"}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_type/vmwarex/subsystems",
                response=[{"subsystem": "vm", "label": "VMs"}])
    metric = put_measure(store, ctx)
    fake_ng.add("POST", AGGREGATE_PATH, body={"values": "avg", "metric": ["cpu_percent"],
                                              "scope": {"kind": "vm", "platforms": ["vmware"]},
                                              "start": START, "end": SAMPLE_NOW_MS},
                response=aggregate_answer([row("vm-1", 10.0)]))
    # only a sibling that records the kind is counted
    fake_ng.add("POST", "architecture/items", body={"subject": {"hw_type": "vmwarex", "subsystem": "vm"},
                                                    "count": True}, response={"count": 2})

    outcome = call("read_metrics", tctx, store, fake_ng, {"subject": {"scope": VMWARE_VMS}, "measure_ref": metric,
                                                          "period": LAST_HOUR})

    assert outcome.ok, outcome.to_json()
    assert [one.platform for one in outcome.answer.also_platforms] == ["vmwarex"]   # tanzu records no vm
