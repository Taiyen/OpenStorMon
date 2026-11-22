"""Access is checked only for ids kept under item_id (real NG objects), never for a map's own cell ids like WWNs."""

from __future__ import annotations

import pytest

from pyxbotagent.compose.base import names_internal
from pyxbotagent.core.refs import Freshness, Recipe, Result, Subject, pending_data
from pyxbotagent.store.access import check_result_access, read_checked
from pyxbotagent.testing import SAMPLE_NOW_MS

NOT_CONFIRMED = "NG did not confirm that you may see every object asked about, so nothing of them is shown."


def _map_row(chain, vm, datastore, lun):
    return {"chain": chain, "item_id": vm, "name": f"lnx-app-{chain:03d}",
            "path": [{"column": "Datastore", "name": f"vmfs-{chain}", "item_id": datastore},
                     {"column": "Volume", "name": "Unknown volume", "node_id": "unmapped-volumes"},
                     {"column": "LUN", "name": lun, "node_id": f"unmapped-{lun}", "wwn": lun}]}


def _stored(store, ctx, vcenter, rows, *, tool="topology", missing=()):
    ref = store.allocate_ref(ctx, "r")
    subject = {"object_ref": vcenter.ref}
    store.put_result(ctx, Result(
        ref=ref, tool=tool, recipe=Recipe(tool=tool, args={"type": "vmware-vm-topology", "subject": subject}),
        subject=Subject(object_refs=[vcenter.ref]), shape="relations", row_count=len(rows),
        missing_ids=list(missing), complete=True, freshness=Freshness(read_at=SAMPLE_NOW_MS),
        data=pending_data(SAMPLE_NOW_MS), created_at=SAMPLE_NOW_MS), rows)
    return ref


def _configuration_bodies(fake_ng):
    return [body for method, path, body in fake_ng.requests if path == "exporter/configuration"]


@pytest.fixture
def vcenter(make_object):
    return make_object("vc-1", "SIM - vmware", kind="vcenter")


def test_a_page_the_composer_and_the_data_page_ask_ng_the_same_objects(call, allow, store, ctx, fake_ng, vcenter):
    rows = [_map_row(1, "vm-73", "ds-1", "500014402347da9a"), _map_row(2, "vm-74", "ds-1", "5000144076a249b9")]
    ref = _stored(store, ctx, vcenter, rows)
    objects = ["vc-1", "vm-73", "ds-1", "vm-74"]
    allow(objects)
    page = call("read_result", {"result_ref": ref})
    assert page.ok, page.to_json()
    assert page.answer.rows[0]["path"][1]["name"] == "Unknown volume"
    assert page.answer.rows[0]["path"][2]["wwn"] == "500014402347da9a"
    read = check_result_access(store, ctx, fake_ng, ref, now_ms=SAMPLE_NOW_MS)
    assert read.outcome == "data_present"
    assert read_checked(store, ctx, fake_ng, ref, now_ms=SAMPLE_NOW_MS).data == rows
    bodies = _configuration_bodies(fake_ng)
    assert len(bodies) == 3
    assert all(body == {"uuids": objects, "typed": True, "properties": []} for body in bodies)
    assert not any(one.startswith("unmapped-") or one.startswith("5000") for one in bodies[0]["uuids"])


def test_an_object_ng_refuses_is_never_dropped_to_let_the_rest_through(call, store, ctx, fake_ng, vcenter):
    rows = [{"chain": 1, "item_id": "vm-73", "name": "lnx-app-073",
             "path": [{"column": "Volume", "name": "Unknown volume", "item_id": "unmapped-volumes"}]}]
    ref = _stored(store, ctx, vcenter, rows)
    asked = ["vc-1", "vm-73", "unmapped-volumes"]
    fake_ng.add("POST", "exporter/configuration", body={"uuids": asked, "typed": True, "properties": []},
                error={"status": 403, "kind": "status", "body": "Item not visible"})
    outcome = call("read_result", {"result_ref": ref})
    assert outcome.refusal_code == "no_access"
    assert outcome.refusal.message == NOT_CONFIRMED
    assert outcome.refusal.detail["ng_said"] == "Item not visible" and outcome.refusal.detail["status"] == 403
    assert outcome.refusal.detail["access"]["outcome"] == "forbidden"
    assert _configuration_bodies(fake_ng) == [{"uuids": asked, "typed": True, "properties": []}]
    read = check_result_access(store, ctx, fake_ng, ref, now_ms=SAMPLE_NOW_MS)
    assert read.outcome == "forbidden" and read.data is None and read.item_ids == asked


def test_a_refusal_is_said_as_what_ng_did_for_every_reader(call, make_set, make_object, fake_ng, store, ctx):
    ids = ["id-1", "id-2"]
    first, _ = make_set(ids)
    second, _ = make_set(["id-2"])
    for asked, properties in ((ids, []), (["id-2"], [])):
        fake_ng.add("POST", "exporter/configuration", body={"uuids": asked, "typed": True, "properties": properties},
                    error={"status": 403, "kind": "status", "body": "Item not visible"})
    outcomes = [call("read_selection", {"selection_ref": first.ref}),
                call("narrow_selection", {"selection_ref": first.ref, "platforms": ["vmware"]}),
                call("combine_selections", {"op": "intersect", "a": first.ref, "b": second.ref})]
    for outcome in outcomes:
        assert outcome.refusal_code == "no_access", outcome.to_json()
        assert outcome.refusal.message == NOT_CONFIRMED
        assert "no longer visible" not in outcome.refusal.message
        assert not names_internal(outcome.refusal.message)


def test_a_refused_licence_is_said_as_ng_said_it_not_as_a_hidden_object(call, allow, store, ctx, fake_ng, vcenter):
    ref = _stored(store, ctx, vcenter, [_map_row(1, "vm-73", "ds-1", "500014402347da9a")])
    licence = "You do not have an active API license for the given technology"
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ["vc-1", "vm-73", "ds-1"], "typed": True,
                                                        "properties": []},
                error={"status": 402, "kind": "status", "body": licence})
    outcome = call("read_result", {"result_ref": ref})
    assert outcome.refusal_code == "no_access"
    assert outcome.refusal.message == "NG has no active API licence for this technology."
    assert outcome.refusal.message != NOT_CONFIRMED and outcome.refusal.detail["ng_said"] == licence


def test_a_missing_subject_without_a_trace_is_left_out_and_said_so(call, allow, make_object, store, ctx, fake_ng):
    app, gone = make_object("vm-1", "app01"), make_object("vm-2", "app02")
    ref = store.allocate_ref(ctx, "r")
    subject = {"object_refs": [app.ref, gone.ref]}
    store.put_result(ctx, Result(
        ref=ref, tool="read_metrics", recipe=Recipe(tool="read_metrics", args={"subject": subject}),
        subject=Subject(object_refs=[app.ref, gone.ref]), shape="rows", row_count=1, missing_ids=["vm-2"],
        complete=True, freshness=Freshness(read_at=SAMPLE_NOW_MS), data=pending_data(SAMPLE_NOW_MS),
        created_at=SAMPLE_NOW_MS), {"rows": [{"item_id": "vm-1", "name": "app01", "value": 12.5}]})
    allow(["vm-1"])
    allow(["vm-1"])
    assert call("read_result", {"result_ref": ref}).ok
    read = check_result_access(store, ctx, fake_ng, ref, now_ms=SAMPLE_NOW_MS)
    assert read.item_ids == ["vm-1"] and read.left_out == ["vm-2"]


def test_a_missing_object_the_data_still_shows_is_checked(make_object, store, ctx, fake_ng, allow):
    app, other = make_object("vm-1", "app01"), make_object("vm-2", "app02")
    ref = store.allocate_ref(ctx, "r")
    store.put_result(ctx, Result(
        ref=ref, tool="read_metrics", recipe=Recipe(tool="read_metrics", args={}),
        subject=Subject(object_refs=[app.ref, other.ref]), shape="rows", row_count=2, missing_ids=["vm-2"],
        complete=True, freshness=Freshness(read_at=SAMPLE_NOW_MS), data=pending_data(SAMPLE_NOW_MS),
        created_at=SAMPLE_NOW_MS), {"rows": [{"item_id": "vm-1", "value": 1.0}, {"item_id": "vm-2", "value": None}]})
    allow(["vm-1", "vm-2"])
    read = check_result_access(store, ctx, fake_ng, ref, now_ms=SAMPLE_NOW_MS)
    assert read.item_ids == ["vm-1", "vm-2"] and read.left_out == []


def test_a_page_of_a_set_checks_the_objects_its_stored_rows_show(call, allow, make_set, fake_ng):
    ids = ["vm-1", "vm-2"]
    rows = [{"item_id": "vm-1", "name": "app01", "host": {"item_id": "esx-1", "name": "esx01"},
             "disk": {"wwn": "600508b1001c4d", "name": "Unknown volume"}},
            {"item_id": "vm-2", "name": "app02", "host": {"item_id": "esx-1", "name": "esx01"}}]
    sel, _ = make_set(ids, rows=rows)
    allow(["vm-1", "vm-2", "esx-1"])
    page = call("read_selection", {"selection_ref": sel.ref})
    assert page.ok, page.to_json()
    assert page.answer.rows[0]["disk"]["name"] == "Unknown volume"
