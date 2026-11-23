"""A set keeps NG's own scope (kind/container/tag) where it can, so reading over all of it is one call, not an id list."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef
from pyxbotagent.testing import SAMPLE_NOW_MS
from pyxbotagent.tools import measure  # noqa: F401 - registers read_metrics
from pyxbotagent.tools import relations as rel
from pyxbotagent.tools.companions import TIE_LOOK
from pyxbotagent.tools.measure import AGGREGATE_PATH
from pyxbotagent.tools.sets import ng_scopes, selection_scope

HOUR_MS = 3_600_000
LAST_HOUR = {"kind": "rolling", "rolling": "lastHour"}
READ_ARG = "tools#/$defs/SubjectArg"
# keys of NG's aggregate/distribution scope, per aggregate-body.schema.ts
NG_SCOPE_KEYS = {"class", "kind", "platforms", "container", "tags"}


def _ng_scope_shape(scope: dict[str, Any]) -> None:
    assert set(scope) <= NG_SCOPE_KEYS, scope
    assert isinstance(scope["kind"], str) and scope["kind"]
    if "platforms" in scope:
        assert scope["platforms"] and all(isinstance(one, str) and one for one in scope["platforms"])
    if "container" in scope:
        assert set(scope["container"]) == {"item_id"} and scope["container"]["item_id"]
    if "tags" in scope:
        assert scope["tags"] and all(isinstance(one, str) and one for one in scope["tags"])


def _has_id_list(value: Any) -> bool:
    if isinstance(value, dict):
        return any(key in ("item_ids", "uuids") or _has_id_list(inner) for key, inner in value.items())
    if isinstance(value, list):
        return any(_has_id_list(inner) for inner in value)
    return False


def _cpu(store, ctx) -> str:
    ref = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric", grain=Grain(platform="vmware", kind="vm"),
                     key="cpu_percent", unit="%", label="CPU", direction="higher_is_worse", source="ng-metadata",
                     origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, ref)
    return ref.ref


def _aggregate_answer(ids: list[str]) -> dict[str, Any]:
    start_s, end_s = (SAMPLE_NOW_MS - HOUR_MS) // 1000, SAMPLE_NOW_MS // 1000
    return {"metadata": {"total": len(ids), "returned": len(ids),
                         "coverage": [{"platform": "vmware", "key": "cpu_percent", "items_count": len(ids)}],
                         "windows": [{"label": "custom", "start": start_s, "end": end_s}]},
            "items": [{"item_id": one, "label": f"vm-{one}", "hw_type": "vmware", "subsystem": "vm",
                       "parent": "esxi-04", "contributed_key": "cpu_percent", "unit_shortcut": "%", "value": 12.0}
                      for one in ids]}


def _vms(ids: list[str]) -> list[dict[str, Any]]:
    return [{"item_id": one, "label": f"vm-{one}", "hw_type": "vmware", "subsystem": "vm", "depth": 1,
             "is_root": False} for one in ids]


def test_the_vms_on_a_host_are_that_kind_under_the_host_and_are_read_in_one_call(run, estate, store, ctx, tctx):
    host = estate.architecture().hold("id-esx-4", "esxi-04", "vmware", "esxi")
    ids = [f"id-vm-{n}" for n in range(13)]
    estate.relations("id-esx-4", {"direction": "children", "kind": "vm"}, _vms(ids))

    listed = run("relations", {"object_ref": host.ref, "direction": "children", "kind": "vm"})
    assert listed.ok, listed.to_json()
    answer = listed.answer
    selection = store.get_selection(ctx, answer.refs_out.selection_ref)
    expected = {"kind": "vm", "container_ref": host.ref}
    assert selection_scope(tctx, store, selection) == expected
    # the scope is given in a reading tool's own words, naming the host by its ref
    assert answer.extras["scope"] == expected
    assert schemas.errors({"scope": expected}, READ_ARG) == []
    assert any("subject.scope" in note and "one call" in note for note in answer.notes)
    assert answer.summary["row_kind"] == "related_object" and answer.summary["rows_are"] == "child"
    [scope] = ng_scopes(tctx, store, selection)
    assert scope == {"kind": "vm", "container": {"item_id": "id-esx-4"}}
    _ng_scope_shape(scope)

    cpu = _cpu(store, ctx)
    body = {"values": "avg", "metric": ["cpu_percent"], "scope": scope, "start": SAMPLE_NOW_MS - HOUR_MS,
            "end": SAMPLE_NOW_MS, "ordering": {"direction": "desc", "limit": 5 + TIE_LOOK}}
    estate.ng.add("POST", AGGREGATE_PATH, body=body, response=_aggregate_answer(ids[:5]))
    ranked = run("read_metrics", {"subject": {"selection_ref": selection.ref}, "measure_ref": cpu,
                                  "period": LAST_HOUR, "ordering": {"direction": "desc", "limit": 5}})
    assert ranked.ok, ranked.to_json()
    [sent] = estate.bodies(AGGREGATE_PATH)
    assert sent["scope"] == scope and not _has_id_list(sent)


@pytest.mark.parametrize("asked", [
    {"direction": "children"},                    # every kind: NG's scope names one
    {"direction": "parents", "kind": "esxi"},     # the objects above are no container's children
    {"direction": "ancestry", "kind": "esxi"},
])
def test_related_objects_that_are_no_kind_under_one_container_stay_ids(asked, run, estate, store, ctx, tctx):
    vm = estate.architecture().hold("id-vm-1", "app01", "vmware", "vm")
    related = [{"item_id": "id-esx-4", "label": "esxi-04", "hw_type": "vmware", "subsystem": "esxi", "depth": 1,
                "is_root": False}]
    estate.relations("id-vm-1", asked, related)
    answer = run("relations", {"object_ref": vm.ref, **asked}).answer
    selection = store.get_selection(ctx, answer.refs_out.selection_ref)
    assert selection_scope(tctx, store, selection) is None
    assert ng_scopes(tctx, store, selection) is None
    assert "scope" not in answer.extras


def test_children_hidden_from_the_caller_leave_the_set_to_its_ids(run, estate, store, ctx, tctx):
    host = estate.architecture().hold("id-esx-4", "esxi-04", "vmware", "esxi")
    estate.relations("id-esx-4", {"direction": "children", "kind": "vm"}, _vms(["id-vm-1", "id-vm-2"]), hidden=1)
    answer = run("relations", {"object_ref": host.ref, "direction": "children", "kind": "vm"}).answer
    selection = store.get_selection(ctx, answer.refs_out.selection_ref)
    assert not selection.complete
    assert selection_scope(tctx, store, selection) is None and "scope" not in answer.extras


TAGS = [{"tag_id": "t-7", "label": "prod", "category": "env"}]


def _tagged(estate, items: list[dict[str, Any]]) -> None:
    estate.ng.add("GET", "tags", response=TAGS)
    estate.ng.add("GET", "tags/t-7/items", response={"tag_id": "t-7", "label": "prod", "category": "env",
                                                     "items": items})


def _item(item_id: str, kind: str, platform: str = "vmware") -> dict[str, Any]:
    return {"item_id": item_id, "label": f"{kind}-{item_id}", "hw_type": platform, "subsystem": kind}


def test_a_tag_over_two_kinds_is_one_scope_per_kind_by_the_tag_id(run, estate, store, ctx, tctx):
    _tagged(estate, [_item("id-vm-1", "vm"), _item("id-esx-1", "esxi"), _item("id-vm-2", "vm", "nutanix")])
    answer = run("tags", {"op": "items", "tag": "prod"}).answer
    selection = store.get_selection(ctx, answer.refs_out.selection_ref)
    assert answer.summary["row_kind"] == "tag_item"

    scopes = ng_scopes(tctx, store, selection)
    assert scopes == [{"kind": "vm", "tags": ["t-7"]}, {"kind": "esxi", "tags": ["t-7"]}]
    for scope in scopes:
        _ng_scope_shape(scope)
    # subject.scope has no word for a tag, so none is offered here either
    assert selection_scope(tctx, store, selection) is None
    assert "scope" not in answer.extras


def test_a_tag_on_one_kind_is_never_read_as_the_whole_kind(run, estate, store, ctx, tctx):
    ids = ["id-vm-1", "id-vm-2"]
    _tagged(estate, [_item(one, "vm") for one in ids])
    answer = run("tags", {"op": "items", "tag": "prod"}).answer
    selection = store.get_selection(ctx, answer.refs_out.selection_ref)
    assert ng_scopes(tctx, store, selection) == [{"kind": "vm", "tags": ["t-7"]}]

    # a scope-only reader gets nothing for this set, so it falls back to naming the VMs by id
    estate.architecture()
    cpu = _cpu(store, ctx)
    body = {"values": "avg", "metric": ["cpu_percent"], "scope": {"kind": "vm", "platforms": ["vmware"],
                                                                  "item_ids": ids},
            "start": SAMPLE_NOW_MS - HOUR_MS, "end": SAMPLE_NOW_MS}
    estate.ng.add("POST", AGGREGATE_PATH, body=body, response=_aggregate_answer(ids))
    read = run("read_metrics", {"subject": {"selection_ref": selection.ref}, "measure_ref": cpu,
                                "period": LAST_HOUR})
    assert read.ok, read.to_json()
    assert estate.bodies(AGGREGATE_PATH)[-1]["scope"]["item_ids"] == ids


def test_a_tagged_object_whose_kind_ng_left_out_leaves_the_tag_set_to_its_ids(run, estate, store, ctx, tctx):
    _tagged(estate, [_item("id-vm-1", "vm"), {"item_id": "id-x", "label": "x"}])
    answer = run("tags", {"op": "items", "tag": "prod"}).answer
    selection = store.get_selection(ctx, answer.refs_out.selection_ref)
    assert selection.item_ids == ["id-vm-1", "id-x"]
    assert ng_scopes(tctx, store, selection) is None


def test_a_tag_set_narrowed_keeps_its_tag_by_container_and_leaves_ids_by_platforms(run, estate, store, ctx, tctx):
    items = [_item("id-vm-1", "vm"), _item("id-vm-2", "vm"), _item("id-esx-1", "esxi")]
    _tagged(estate, items)
    tagged = run("tags", {"op": "items", "tag": "prod"}).answer.refs_out.selection_ref
    host = estate.hold("id-esx-4", "esxi-04", "vmware", "esxi")
    config = [{**one, "parent": "esxi-04", "configuration": {}} for one in items]
    ids = [one["item_id"] for one in items]
    for _read in range(2):
        estate.ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True, "properties": []},
                      response=config)
    estate.ng.add("GET", "architecture/relations/id-esx-4", params={"direction": "children"},
                  response={"item": {"item_id": "id-esx-4"}, "direction": "children", "items_dropped": 0,
                            "items": [_item("id-vm-1", "vm")]})

    # under one host: the tag and the container together, and only the kind still in the set
    under = run("narrow_selection", {"selection_ref": tagged, "container_ref": host.ref})
    assert under.ok, under.to_json()
    narrowed = store.get_selection(ctx, under.answer.refs_out.selection_ref)
    assert narrowed.item_ids == ["id-vm-1"]
    assert ng_scopes(tctx, store, narrowed) == [
        {"kind": "vm", "container": {"item_id": "id-esx-4"}, "tags": ["t-7"]}]
    assert selection_scope(tctx, store, narrowed) is None and under.answer.extras["scope"] is None

    # platforms over two kinds: which platform records which kind is not known here, so the ids name the set
    by_platform = run("narrow_selection", {"selection_ref": tagged, "platforms": ["vmware"]})
    assert by_platform.ok, by_platform.to_json()
    made = store.get_selection(ctx, by_platform.answer.refs_out.selection_ref)
    assert made.item_ids == ids and ng_scopes(tctx, store, made) is None


def test_a_custom_groups_members_stay_ids_and_the_answer_says_so(run, estate, store, ctx, tctx):
    estate.ng.add("GET", "custom_groups", response=[{"custom_group_id": "g-1", "label": "Prod DB",
                                                      "class": "virtualization", "hw_type": "vmware",
                                                      "subsystem": "vm", "group_id": 2, "shared": True}])
    estate.ng.add("GET", "custom_groups/g-1/items", response=[_item("id-db1", "vm"), _item("id-db2", "vm")])
    answer = run("custom_groups", {"op": "members", "group": "Prod DB"}).answer
    selection = store.get_selection(ctx, answer.refs_out.selection_ref)
    assert selection_scope(tctx, store, selection) is None
    assert ng_scopes(tctx, store, selection) is None
    assert rel.GROUP_READ_BY_IDS in answer.notes and "scope" not in answer.extras
    assert answer.summary["row_kind"] == "member"


BOOKKEEPING = {"item_id": "tsdb-synology", "label": "Synology", "hw_type": "timescaledb", "subsystem": "hw_type"}


def test_a_tag_never_lists_ngs_database_bookkeeping_rows(run, estate, store, ctx):
    _tagged(estate, [_item("id-vm-1", "vm"), BOOKKEEPING])
    answer = run("tags", {"op": "items", "tag": "prod"}).answer
    assert store.get_selection(ctx, answer.refs_out.selection_ref).item_ids == ["id-vm-1"]
    assert answer.summary["count"] == 1


def test_a_custom_group_never_lists_ngs_database_bookkeeping_rows(run, estate, store, ctx):
    estate.ng.add("GET", "custom_groups", response=[{"custom_group_id": "g-1", "label": "Prod DB",
                                                      "class": "virtualization", "hw_type": "vmware",
                                                      "subsystem": "vm", "group_id": 2, "shared": True}])
    estate.ng.add("GET", "custom_groups/g-1/items", response=[_item("id-db1", "vm"), BOOKKEEPING])
    answer = run("custom_groups", {"op": "members", "group": "Prod DB"}).answer
    assert store.get_selection(ctx, answer.refs_out.selection_ref).item_ids == ["id-db1"]
    assert answer.summary["count"] == 1
