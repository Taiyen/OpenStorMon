"""'top 5 VMware VMs by CPU' right after a chat restart: the ranking links each VM and its vCenter by the pages NG's
aggregate answer gives (each row's ui_path, its root_parent's ui_path), with nothing listed before (5 Oct: 0 of 10
cells linked)."""

from __future__ import annotations

import logging
from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

import pytest

from pyxbotagent.compose import links
from pyxbotagent.compose.tables import page_of
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef
from pyxbotagent.testing import SAMPLE_NOW_MS
from pyxbotagent.tools import identity, measure, sets  # noqa: F401 - registers the tools
from pyxbotagent.tools.companions import TIE_LOOK
from pyxbotagent.tools.registry import REGISTRY

AGGREGATE = "exporter/timeseries/aggregate"
VCENTER = ("vmware_vc_1", "vcenter-a")
#: The VMs NG ranks, the page NG gives each and its vCenter's page; the last one has no root parent.
VMS = [("vmware_vm_501", "db01", 91.5), ("vmware_vm_502", "web01", 77.0), ("vmware_vm_503", "app01", 64.25),
       ("vmware_vm_504", "mail01", 42.0), ("vmware_vm_505", "lonely01", 12.5)]
VC_PAGE = f"/virtualization/vmware/vcenter-totals?item_id={VCENTER[0]}"
CALL = {"subject": {"scope": {"kind": "vm", "platform": "vmware"}}, "measure_ref": "m_1",
        "period": {"kind": "calendar", "calendar": "this_week"}, "ordering": {"direction": "desc", "limit": 5}}
MONDAY_MS = int(datetime(2026, 9, 21, tzinfo=ZoneInfo("Europe/Prague")).timestamp() * 1000)
BODY = {"values": "avg", "metric": ["cpu_usage_percent"], "scope": {"kind": "vm", "platforms": ["vmware"]},
        "start": MONDAY_MS, "end": SAMPLE_NOW_MS, "ordering": {"direction": "desc", "limit": 5 + TIE_LOOK}}


def _page(item_id: str) -> str:
    return f"/virtualization/vmware/vm?item_id={item_id}"


def _with_parent(item_id: str) -> bool:
    return item_id != VMS[-1][0]


def _vcenter(item_id: str) -> dict[str, Any] | None:
    """The root parent as NG names it inside the row, with its display names and page; null for a VM without one."""
    if not _with_parent(item_id):
        return None
    return {"item_id": VCENTER[0], "label": VCENTER[1], "hw_type": "vmware", "subsystem": "vcenter",
            "class": "virtualization", "class_label": "Server", "hw_type_label": "VMware", "subsystem_label": "vCenter",
            "ui_path": VC_PAGE}


def _door_answer() -> dict[str, Any]:
    items = [{"item_id": item_id, "label": name, "hw_type": "vmware", "subsystem": "vm",
              # what NG sends now: the root parent as one object with its page, null where there is none
              "root_parent": _vcenter(item_id),
              "contributed_key": "cpu_usage_percent", "metric_label": "CPU", "unit": "percent", "unit_shortcut": "%",
              "value": value, "display": {"value": value, "unit": "%"},
              # and the object's own page
              "ui_path": _page(item_id)}
             for item_id, name, value in VMS]
    return {"metadata": {"total": 152, "returned": len(items), "interval": 3600, "metric": ["cpu_usage_percent"],
                         "coverage": [{"platform": "vmware", "key": "cpu_usage_percent", "items_count": 152}],
                         "windows": [{"label": "this_week", "start": BODY["start"] // 1000, "end": BODY["end"] // 1000}]},
            "items": items}


def _ranked(store, ctx, fake_ng, tctx, answer: dict[str, Any] | None = None):
    metric = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                        grain=Grain(platform="vmware", kind="vm"), key="cpu_usage_percent", unit="%", label="CPU",
                        direction="higher_is_worse", source="ng-metadata",
                        origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, metric)
    fake_ng.add("GET", "architecture/classes", response=[{"class": "virtualization", "label": "Server",
                                                          "active": True}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_types", response=[{"hw_type": "vmware",
                                                                                "label": "VMware"}])
    fake_ng.add("POST", AGGREGATE, body=BODY, response=answer or _door_answer())
    outcome = REGISTRY.call("read_metrics", tctx, store, fake_ng, {**CALL, "measure_ref": metric.ref})
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    assert outcome.ok, outcome.refusal
    ref = outcome.answer.refs_out.result_ref
    return store.get_result(ctx, ref), store.read_result_data(ctx, ref)


def _cells(result, data, key: str) -> list[Any]:
    page = page_of(result, data, access_checked_at=0)
    at = [column["key"] for column in page["columns"]].index(key)
    return [row[at] for row in page["rows"]]


def _links(cells: list[Any]) -> list[str | None]:
    return [cell.get("link") if isinstance(cell, dict) else None for cell in cells]


@pytest.fixture
def said(caplog):
    caplog.set_level(logging.INFO, logger="pyxbotagent.tools")
    return lambda: [record.getMessage() for record in caplog.records if " link: " in record.getMessage()]


def test_a_ranking_after_a_restart_links_every_vm_and_its_vcenter_by_ngs_own_answer(store, ctx, fake_ng, tctx, said):
    links.forget_paths()  # a chat restart: nothing listed, nothing kept
    result, data = _ranked(store, ctx, fake_ng, tctx)

    assert [row["name"] for row in data["rows"]] == [name for _, name, _ in VMS]
    names = _cells(result, data, "name")
    assert _links(names) == [_page(item_id) for item_id, _, _ in VMS]
    assert [cell["item_id"] for cell in names] == [item_id for item_id, _, _ in VMS]
    parents = _cells(result, data, "parent")
    # each vCenter cell links its page; the VM without a root parent keeps an empty cell, never a guessed link
    assert _links(parents) == [VC_PAGE] * 4 + [None]
    assert [cell.get("item_id") if isinstance(cell, dict) else None for cell in parents] == [VCENTER[0]] * 4 + [None]
    # the pages came with this answer, and the log says so
    assert said() == [f"tool read_metrics link: 5 {links.FROM_NG}"]
    # and stay kept for the next table of the same objects
    assert links.path_given(VCENTER[0]) == VC_PAGE


def test_ngs_nested_root_parent_keeps_the_object_and_parent_links_with_the_rows_after_the_pages_are_forgotten(
        store, ctx, fake_ng, tctx):
    # NG's answer names each VM's root parent as one object (root_parent) and no flat parent field: the chat reads its
    # name, id, kind and page from it where the answer comes in, so the table keeps both links even once every page
    # the chat remembered is gone (a restart between the read and the table)
    answer = _door_answer()
    assert not any(key in row for row in answer["items"] for key in links.PARENT_KEYS)
    links.forget_paths()
    result, data = _ranked(store, ctx, fake_ng, tctx, answer)
    links.forget_paths()

    assert _links(_cells(result, data, "name")) == [_page(item_id) for item_id, _, _ in VMS]
    parents = _cells(result, data, "parent")
    assert [cell.get("text") if isinstance(cell, dict) else cell for cell in parents][:4] == [VCENTER[1]] * 4
    assert [cell.get("item_id") if isinstance(cell, dict) else None for cell in parents] == [VCENTER[0]] * 4 + [None]
    assert _links(parents) == [VC_PAGE] * 4 + [None]


def test_a_null_from_ng_is_no_link_though_an_older_answer_gave_a_page(store, ctx, fake_ng, tctx, said):
    links.forget_paths()
    # pages an older answer gave: web01's own, and that of the vCenter mail01 now hangs under
    older = {"vmware_vm_502": _page("vmware_vm_502"), "vmware_vc_2": "/virtualization/vmware/vcenter-totals?item_id=vmware_vc_2"}
    for item_id, page in older.items():
        links.remember_path(item_id, page)
    answer = _door_answer()
    answer["items"][1]["ui_path"] = None
    answer["items"][3]["root_parent"] = {"item_id": "vmware_vc_2", "label": "vcenter-b", "hw_type": "vmware",
                                         "subsystem": "vcenter", "ui_path": None}
    result, data = _ranked(store, ctx, fake_ng, tctx, answer)

    # NG's null is NG saying there is no page: no link, though the memory still holds the older one
    assert _links(_cells(result, data, "name")) == [_page("vmware_vm_501"), None, _page("vmware_vm_503"),
                                                    _page("vmware_vm_504"), _page("vmware_vm_505")]
    parents = _cells(result, data, "parent")
    assert [cell.get("item_id") if isinstance(cell, dict) else None for cell in parents] == [
        VCENTER[0], VCENTER[0], VCENTER[0], "vmware_vc_2", None]
    assert _links(parents) == [VC_PAGE, VC_PAGE, VC_PAGE, None, None]
    assert said() == [f"tool read_metrics link: 4 {links.FROM_NG}, 1 {links.NO_PAGE}"]


def test_every_ng_answer_shape_leaves_the_pages_it_gives_kept():
    links.forget_paths()
    answers = [
        [{"item_id": "cfg-1", "ui_path": "/storage/type/vspg/volume?item_id=cfg-1", "root_parent": {
            "item_id": "dev-1", "ui_path": "/storage/type/vspg/device?item_id=dev-1"}, "configuration": {}}],
        {"statusCode": 200, "data": {"items": [{"item_id": "vm-9", "ui_path": "/virtualization/vmware/vm?item_id=vm-9",
                                                "parents": [{"item_id": "esxi-9", "ui_path": "/virtualization/vmware/esxi?item_id=esxi-9"}]}]}},
        {"statusCode": 200, "data": [{"connection_id": "h-1", "objects": {"count": 3, "devices": [
            {"item_id": "dev-2", "label": "array-2", "ui_path": "/storage/type/vspg/device?item_id=dev-2"}]}}]},
        {"statusCode": 200, "data": [{"asked_item_ids": ["vol-3"], "recorded_for": {
            "item_id": "dev-3", "label": "array-3", "ui_path": "/storage/type/vspg/device?item_id=dev-3"}, "devices": []}]},
        {"analyzer_active": True, "items": [{"item_id": "pool-4", "label": "p", "data": {}, "ui_path": None}]},
        # platform events: each source lists its objects with their pages, the events name them by id
        {"statusCode": 200, "data": {"count": 1, "sources": [{"type": "hmc_events", "items": [
            {"item_id": "lpar-5", "label": "lpar05", "ui_path": "/virtualization/power/vm?item_id=lpar-5"}]}],
            "events": [{"event_id": 1, "item_id": "lpar-5", "label": "lpar05"}]}},
    ]
    for answer in answers:
        links.remember_pages(answer)
    assert {one: links.path_given(one) for one in ("cfg-1", "dev-1", "vm-9", "esxi-9", "dev-2", "dev-3", "pool-4",
                                                   "lpar-5")} == {
        "cfg-1": "/storage/type/vspg/volume?item_id=cfg-1", "dev-1": "/storage/type/vspg/device?item_id=dev-1",
        "vm-9": "/virtualization/vmware/vm?item_id=vm-9", "esxi-9": "/virtualization/vmware/esxi?item_id=esxi-9",
        "dev-2": "/storage/type/vspg/device?item_id=dev-2", "dev-3": "/storage/type/vspg/device?item_id=dev-3",
        # NG's null keeps nothing, and nothing is made up for it
        "pool-4": None, "lpar-5": "/virtualization/power/vm?item_id=lpar-5"}
