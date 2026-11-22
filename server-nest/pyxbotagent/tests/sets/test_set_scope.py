"""A set keeps the scope NG knows it by, so a read over the whole set is one call, not a list of ids to send NG."""

from __future__ import annotations

import json

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.core import schemas
from pyxbotagent.tools import identity
from pyxbotagent.tools.companions import TIE_LOOK
from pyxbotagent.tools.sets import selection_scope

LISTED = {"row_kind": "object", "rows_are": "monitored objects"}
VMWARE_VMS = {"scope": {"platform": "vmware", "kind": "vm"}}
READ_ARG = "tools#/$defs/SubjectArg"


def _config(item_id, platform="vmware", label=None):
    return {"item_id": item_id, "label": label or f"vm-{item_id}", "hw_type": platform, "subsystem": "vm",
            "parent": "esx-a", "configuration": {}}


def _members_read(fake_ng, ids, rows=None):
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True, "properties": []},
                response=rows if rows is not None else [_config(one) for one in ids])


def _children(fake_ng, item_id, ids):
    fake_ng.add("GET", f"architecture/relations/{item_id}", params={"direction": "children"},
                response={"item": {"item_id": item_id}, "direction": "children", "items_dropped": 0,
                          "items": [{"item_id": one, "hw_type": "vmware", "subsystem": "vm"} for one in ids]})


@pytest.fixture
def metadata_cache(clock):
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


def _architecture(fake_ng):
    fake_ng.add("GET", "architecture/classes", response=[{"class": "virtualization", "label": "Virtualization",
                                                           "active": True}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_types", response=[{"hw_type": "vmware",
                                                                                 "label": "VMware"}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_type/vmware/subsystems",
                response=[{"subsystem": "vm", "label": "VMs"}, {"subsystem": "cluster", "label": "Clusters"}])


def test_all_vmware_vms_narrowed_to_one_cluster_stay_one_scope(call, fake_ng, make_object, store, ctx, tctx,
                                                               metadata_cache):
    ids = [f"id-vm-{n}" for n in range(6)]
    _architecture(fake_ng)
    fake_ng.add("POST", "architecture/items",
                body={"subject": {"subsystem": "vm", "hw_type": "vmware"}, "page": 1, "limit": 1000},
                response={"count": 6, "page": 1, "limit": 1000,
                          "items": [{"item_id": one, "label": f"vm-{one}", "hw_type": "vmware", "subsystem": "vm",
                                     "parent": "esx-a"} for one in ids]})
    listed = call("list_objects", VMWARE_VMS)
    assert listed.ok, listed.to_json()
    whole = store.get_selection(ctx, listed.answer.refs_out.selection_ref)
    assert selection_scope(tctx, store, whole) == {"kind": "vm", "platforms": ["vmware"]}

    cluster = make_object("id-cl-dr", "DR", kind="cluster")
    _members_read(fake_ng, ids)
    _children(fake_ng, "id-cl-dr", ids[:3] + ["id-vm-elsewhere"])
    outcome = call("narrow_selection", {"selection_ref": whole.ref, "container_ref": cluster.ref})
    assert outcome.ok, outcome.to_json()
    answer = outcome.answer
    narrowed = store.get_selection(ctx, answer.refs_out.selection_ref)
    assert narrowed.item_ids == ids[:3]

    expected = {"kind": "vm", "platforms": ["vmware"], "container_ref": cluster.ref}
    assert answer.extras["scope"] == expected
    assert selection_scope(tctx, store, narrowed) == expected
    # this shape is a valid reading-tool subject, naming the container by ref, never NG's raw id
    assert schemas.errors({"scope": expected}, READ_ARG) == []
    assert "id-cl-dr" not in json.dumps(answer.extras)
    assert any("subject.scope" in one and "one call" in one for one in answer.notes)
    schemas.validate(narrowed.to_json(), "selection")


def test_a_listing_with_names_or_conditions_is_only_its_ids(make_set, store, tctx):
    for args in ({**VMWARE_VMS, "names": ["app01"]},
                 {**VMWARE_VMS, "conditions": [{"key": "power_state", "op": "eq", "value": "on"}]}):
        sel, _ = make_set(["id-1", "id-2"], args=args, summary=LISTED)
        assert selection_scope(tctx, store, sel) is None, args
    # an empty names list and count_only=False count as not set, not as narrowing args
    sel, _ = make_set(["id-1", "id-2"], args={**VMWARE_VMS, "names": [], "count_only": False}, summary=LISTED)
    assert selection_scope(tctx, store, sel) == {"kind": "vm", "platforms": ["vmware"]}


def test_a_set_that_is_only_some_of_a_scope_has_no_scope(make_set, store, tctx):
    # a listing NG answered only in part
    part, _ = make_set(["id-1", "id-2"], args=VMWARE_VMS, summary=LISTED, complete=False)
    # rows that are not the scope's objects but, say, the ones with an alert
    alerting, _ = make_set(["id-1"], args=VMWARE_VMS, summary={"row_kind": "alert"})
    # a result that never said what its rows are
    unsaid, _ = make_set(["id-1"], args=VMWARE_VMS)
    # a ranking read over a scope: its set is the top of the scope, not the scope
    ranked, _ = make_set(["id-1"], tool="read_metrics", summary={"row_kind": "measurement"},
                         args={"subject": VMWARE_VMS, "measure_ref": "m_1", "ordering": {"direction": "desc",
                                                                                           "limit": 1}})
    for sel in (part, alerting, unsaid, ranked):
        assert selection_scope(tctx, store, sel) is None, sel.ref


def test_narrowing_by_platform_keeps_the_scope_with_that_platform(call, make_set, fake_ng, store, ctx, tctx):
    ids = ["id-1", "id-2", "id-3"]
    sel, _ = make_set(ids, args={"scope": {"kind": "vm"}}, summary=LISTED)
    _members_read(fake_ng, ids, [_config("id-1"), _config("id-2", "nutanix"), _config("id-3")])
    answer = call("narrow_selection", {"selection_ref": sel.ref, "platforms": ["VMware"]}).answer
    assert store.get_selection(ctx, answer.refs_out.selection_ref).item_ids == ["id-1", "id-3"]
    assert answer.extras["scope"] == {"kind": "vm", "platforms": ["vmware"]}


def test_a_narrowing_of_a_narrowing_keeps_every_step_the_scope_can_say(call, make_set, make_object, fake_ng, store,
                                                                       ctx, tctx):
    ids = ["id-1", "id-2", "id-3"]
    sel, _ = make_set(ids, args={"scope": {"kind": "vm", "class": "Virtualization"}}, summary=LISTED)
    _members_read(fake_ng, ids, [_config("id-1"), _config("id-2", "nutanix"), _config("id-3")])
    first = call("narrow_selection", {"selection_ref": sel.ref, "platforms": ["vmware"]}).answer
    host = make_object("id-host", "esx-a", kind="host")
    _members_read(fake_ng, ["id-1", "id-3"])
    _children(fake_ng, "id-host", ["id-3"])
    second = call("narrow_selection", {"selection_ref": first.refs_out.selection_ref,
                                       "container_ref": host.ref}).answer
    made = store.get_selection(ctx, second.refs_out.selection_ref)
    assert made.item_ids == ["id-3"]
    assert selection_scope(tctx, store, made) == second.extras["scope"] == {
        "kind": "vm", "class": "virtualization", "platforms": ["vmware"], "container_ref": host.ref}


@pytest.mark.parametrize("narrowing", [
    {"conditions": [{"key": "vcpus", "op": "ge", "value": 1}]},
    {"object_refs": "held"},
    {"name_contains": "vm"},
])
def test_a_narrowing_the_scope_cannot_say_leaves_only_the_ids(narrowing, call, make_set, make_object, fake_ng,
                                                              store, ctx, tctx):
    ids = ["id-1", "id-2"]
    sel, _ = make_set(ids, args=VMWARE_VMS, summary=LISTED)
    rows = [_config(one) for one in ids]
    properties = []
    if "conditions" in narrowing:
        properties = ["vcpus"]
        for row in rows:
            row["configuration"] = {"vcpus": {"raw": "2", "value": 2, "unit": None, "type": "number", "label": "vCPU"}}
    if "object_refs" in narrowing:
        narrowing = {"object_refs": [make_object("id-1", "vm-id-1").ref]}
    if "name_contains" in narrowing:
        fake_ng.add("GET", "architecture/search", params={"search": "vm", "limit": 1000}, response=[])
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True, "properties": properties},
                response=rows)
    outcome = call("narrow_selection", {"selection_ref": sel.ref, **narrowing})
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.extras["kept"] >= 1
    assert outcome.answer.extras["scope"] is None
    assert not any("subject.scope" in one for one in outcome.answer.notes)
    made = store.get_selection(ctx, outcome.answer.refs_out.selection_ref)
    assert selection_scope(tctx, store, made) is None


def test_a_second_container_leaves_only_the_ids_and_the_same_one_changes_nothing(call, make_set, make_object,
                                                                                 fake_ng, store, ctx, tctx):
    ids = ["id-1", "id-2"]
    host = make_object("id-host", "esx-a", kind="host")
    sel, _ = make_set(ids, args={"scope": {"kind": "vm", "container_ref": host.ref}}, summary=LISTED)
    assert selection_scope(tctx, store, sel) == {"kind": "vm", "container_ref": host.ref}

    # a scope holds only one container, so a second one drops the scope
    cluster = make_object("id-cl", "DR", kind="cluster")
    _members_read(fake_ng, ids)
    _children(fake_ng, "id-cl", ["id-1"])
    other = call("narrow_selection", {"selection_ref": sel.ref, "container_ref": cluster.ref}).answer
    assert other.extras["kept"] == 1 and other.extras["scope"] is None

    # a different ref to the same host keeps the scope
    again = make_object("id-host", "esx-a", kind="host")
    _members_read(fake_ng, ids)
    _children(fake_ng, "id-host", ids)
    same = call("narrow_selection", {"selection_ref": sel.ref, "container_ref": again.ref}).answer
    assert same.extras["scope"] == {"kind": "vm", "container_ref": host.ref}


def test_a_narrowing_that_is_not_whole_or_keeps_nothing_has_no_scope(call, make_set, make_object, fake_ng, store,
                                                                      ctx, tctx):
    ids = ["id-1", "id-2", "id-3"]
    sel, _ = make_set(ids, args=VMWARE_VMS, summary=LISTED)
    cluster = make_object("id-cl", "DR", kind="cluster")
    # a missing member means the kept set is not provably the whole scope
    _members_read(fake_ng, ids, [_config("id-1"), _config("id-2")])
    _children(fake_ng, "id-cl", ids)
    partial = call("narrow_selection", {"selection_ref": sel.ref, "container_ref": cluster.ref}).answer
    assert partial.extras["not_returned"] == 1 and partial.extras["scope"] is None

    # an empty result is a proven empty set, unlike a scope re-read that could grow
    others = ["id-4", "id-5"]
    whole, _ = make_set(others, args=VMWARE_VMS, summary=LISTED)
    bare = make_object("id-cl-bare", "QA", kind="cluster")
    _members_read(fake_ng, others)
    _children(fake_ng, "id-cl-bare", [])
    empty = call("narrow_selection", {"selection_ref": whole.ref, "container_ref": bare.ref}).answer
    assert empty.extras["kept"] == 0 and empty.extras["not_returned"] == 0
    assert store.get_selection(ctx, empty.refs_out.selection_ref).complete is True
    assert empty.extras["scope"] is None


def test_set_algebra_and_a_parent_without_a_scope_give_none(call, allow, make_set, make_object, fake_ng, store, ctx,
                                                            tctx):
    a, _ = make_set(["id-1", "id-2"], args=VMWARE_VMS, summary=LISTED)
    b, _ = make_set(["id-2", "id-3"], args=VMWARE_VMS, summary=LISTED)
    allow(["id-2"])
    both = call("combine_selections", {"op": "intersect", "a": a.ref, "b": b.ref}).answer
    assert selection_scope(tctx, store, store.get_selection(ctx, both.refs_out.selection_ref)) is None

    # NG has no scope concept for a custom group's members either
    members, _ = make_set(["id-1", "id-2"], tool="custom_groups", args={"op": "members", "group": "CG1"},
                          summary={"row_kind": "member"})
    host = make_object("id-host", "esx-a", kind="host")
    _members_read(fake_ng, ["id-1", "id-2"])
    _children(fake_ng, "id-host", ["id-1"])
    answer = call("narrow_selection", {"selection_ref": members.ref, "container_ref": host.ref}).answer
    assert answer.extras["kept"] == 1 and answer.extras["scope"] is None


def test_a_narrowing_of_the_whole_scope_a_read_measured_keeps_that_scope(call, make_set, make_object, fake_ng,
                                                                         store, ctx, tctx):
    ids = ["id-1", "id-2", "id-3"]
    measured = {"subject": VMWARE_VMS, "measure_ref": "m_1", "period": {"kind": "rolling", "rolling": "lastHour"}}
    sel, _ = make_set(ids, tool="read_metrics", args=measured,
                      summary={"row_kind": "measurement", "rows_are": "objects, each with its avg CPU"})
    assert selection_scope(tctx, store, sel) == {"kind": "vm", "platforms": ["vmware"]}
    cluster = make_object("id-cl-dr", "DR", kind="cluster")
    _members_read(fake_ng, ids)
    _children(fake_ng, "id-cl-dr", ids[:2])
    answer = call("narrow_selection", {"selection_ref": sel.ref, "container_ref": cluster.ref}).answer
    made = store.get_selection(ctx, answer.refs_out.selection_ref)
    expected = {"kind": "vm", "platforms": ["vmware"], "container_ref": cluster.ref}
    assert made.item_ids == ids[:2]
    assert answer.extras["scope"] == selection_scope(tctx, store, made) == expected

    unsaid, _ = make_set(ids, tool="read_metrics", args=measured)
    assert selection_scope(tctx, store, unsaid) is None

    # a ranking or filter is already a cut of the scope, so narrowing it leaves only ids
    for cut in ({"ordering": {"direction": "desc", "limit": 3}},
                {"filter": {"op": "gt", "value": 80}}):
        ranked, _ = make_set(ids, tool="read_metrics", args={**measured, **cut},
                             summary={"row_kind": "measurement"})
        _members_read(fake_ng, ids)
        _children(fake_ng, "id-cl-dr", ids[:2])
        cut_answer = call("narrow_selection", {"selection_ref": ranked.ref, "container_ref": cluster.ref}).answer
        assert cut_answer.extras["kept"] == 2 and cut_answer.extras["scope"] is None, cut


def test_the_children_of_one_kind_narrowed_by_platform_keep_their_container(call, make_set, make_object, fake_ng,
                                                                            store, ctx, tctx):
    host = make_object("id-host", "esx-a", kind="esxi")
    ids = ["id-1", "id-2"]
    children = {"object_ref": host.ref, "direction": "children", "kind": "VM"}
    sel, _ = make_set(ids, tool="relations", args=children, summary={"row_kind": "related_object",
                                                                     "rows_are": "child"})
    assert selection_scope(tctx, store, sel) == {"kind": "vm", "container_ref": host.ref}

    _members_read(fake_ng, ids, [_config("id-1"), _config("id-2", "nutanix")])
    answer = call("narrow_selection", {"selection_ref": sel.ref, "platforms": ["vmware"]}).answer
    assert answer.extras["scope"] == {"kind": "vm", "container_ref": host.ref, "platforms": ["vmware"]}

    unsaid, _ = make_set(ids, tool="relations", args=children)
    assert selection_scope(tctx, store, unsaid) is None


def test_a_read_over_a_narrowing_of_a_measured_scope_is_one_call_under_the_container(call, make_object, fake_ng,
                                                                                     store, ctx):
    from pyxbotagent.core.model import Grain
    from pyxbotagent.core.refs import MeasureOrigin, MeasureRef
    from pyxbotagent.testing import SAMPLE_NOW_MS
    from pyxbotagent.tools import measure  # noqa: F401 - registers read_metrics

    metric = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                        grain=Grain(platform="vmware", kind="vm"), key="cpu_percent", unit="%", label="CPU",
                        direction="higher_is_worse", source="ng-metadata",
                        origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, metric)
    hour = 3_600_000
    period = {"kind": "rolling", "rolling": "lastHour"}
    ids = ["id-1", "id-2", "id-3"]

    def answered(rows):
        return {"metadata": {"total": len(rows), "returned": len(rows),
                             "coverage": [{"platform": "vmware", "key": "cpu_percent", "items_count": len(rows)}],
                             "windows": [{"label": "custom", "start": (SAMPLE_NOW_MS - hour) // 1000,
                                          "end": SAMPLE_NOW_MS // 1000}]},
                "items": [{"item_id": one, "label": f"vm-{one}", "hw_type": "vmware", "subsystem": "vm",
                           "parent": "esx-a", "contributed_key": "cpu_percent", "unit_shortcut": "%",
                           "value": 20.0} for one in rows]}

    whole = {"kind": "vm", "platforms": ["vmware"]}
    window = {"start": SAMPLE_NOW_MS - hour, "end": SAMPLE_NOW_MS}
    fake_ng.add("POST", "exporter/timeseries/aggregate",
                body={"values": "avg", "metric": ["cpu_percent"], "scope": whole, **window}, response=answered(ids))
    first = call("read_metrics", {"subject": VMWARE_VMS, "measure_ref": metric.ref, "period": period})
    assert first.ok, first.to_json()

    cluster = make_object("id-cl-dr", "DR", kind="cluster")
    _members_read(fake_ng, ids)
    _children(fake_ng, "id-cl-dr", ids[:2])
    narrowed = call("narrow_selection", {"selection_ref": first.answer.refs_out.selection_ref,
                                         "container_ref": cluster.ref})
    assert narrowed.ok, narrowed.to_json()

    under = {**whole, "container": {"item_id": "id-cl-dr"}}
    fake_ng.add("POST", "exporter/timeseries/aggregate",
                body={"values": "avg", "metric": ["cpu_percent"], "scope": under, **window,
                      "ordering": {"direction": "desc", "limit": 2 + TIE_LOOK}}, response=answered(ids[:2]))
    ranked = call("read_metrics", {"subject": {"selection_ref": narrowed.answer.refs_out.selection_ref},
                                   "measure_ref": metric.ref, "period": period,
                                   "ordering": {"direction": "desc", "limit": 2}})
    assert ranked.ok, ranked.to_json()
    last = [payload for _m, path, payload in fake_ng.requests if path == "exporter/timeseries/aggregate"][-1]
    assert last["scope"] == under and "item_ids" not in last["scope"] and "uuids" not in last
