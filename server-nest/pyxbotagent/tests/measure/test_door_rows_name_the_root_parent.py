"""NG's value rows carry the root parent's name/id/subsystem/platform; the agent turns a parent named by id into a link
cell (name, id, page path), keeps a name-only parent as plain text, and never lets the model read a parent's id."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose.tables import page_of
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, ObjectRef, Origin
from pyxbotagent.store.access import item_ids_in
from pyxbotagent.testing import SAMPLE_NOW_MS
from pyxbotagent.tools import identity, measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.companions import TIE_LOOK
from pyxbotagent.tools.registry import REGISTRY
from pyxbotagent.testing.ng_rows import root_parent

NOW_S = SAMPLE_NOW_MS // 1000
HOUR_MS = 3_600_000
VCENTER_PAGE = "/virtualization/vmware/vcenter-totals?item_id=vc-1"
#: The parent as the person's table names it: its name, its id and its page, the id only where the link goes.
PARENT_LINK = {"text": "SIM - vmware", "item_id": "vc-1", "link": VCENTER_PAGE, "link_only": True}


def _call(name, tctx, store, fake_ng, args):
    outcome = REGISTRY.call(name, tctx, store, fake_ng, args)
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    assert outcome.ok, outcome.refusal
    return outcome


def _stored(store, ctx, ref):
    return store.get_result(ctx, ref), store.read_result_data(ctx, ref)


def _metadata(fake_ng) -> None:
    """NG's classes and platforms, which name the class of the parent's platform for the path of its page."""
    fake_ng.add("GET", "architecture/classes", response=[{"class": "virtualization", "label": "Server",
                                                          "active": True}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_types", response=[{"hw_type": "vmware",
                                                                                "label": "VMware"}])


def _vcenter_listed() -> None:
    """NG listed the vCenter earlier, with the page NG's UI opens it on, and the listing stored its row."""
    vcenter = {"item_id": "vc-1", "label": "SIM - vmware", "hw_type": "vmware", "subsystem": "vcenter",
               "class": "virtualization", "ui_path": VCENTER_PAGE}
    identity.display_fields(None, class_="virtualization", platform="vmware", kind="vcenter", item_id="vc-1",
                            hit=identity.hit_of(vcenter))


def _parent(name: str | None, item_id: str | None = None, kind: str | None = None,
            platform: str | None = None) -> dict[str, Any]:
    """The four parent fields as the door writes them, one after another right behind the object's own identity."""
    return root_parent(name, item_id, kind=kind, platform=platform)


def _value_row(item_id: str, name: str, value: float, parent: dict[str, Any]) -> dict[str, Any]:
    """One row of POST exporter/timeseries/aggregate, key for key in the order the door builds it."""
    return {"item_id": item_id, "label": name, "hw_type": "vmware", "subsystem": "esxi", **parent,
            "contributed_key": "cpu_percent", "unit": "percent", "unit_shortcut": "%", "value": value,
            "metric_label": "CPU", "display": {"value": value, "unit": "%"}}


def _ranked(store, ctx, fake_ng, tctx, items):
    metric = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                        grain=Grain(platform="vmware", kind="esxi"), key="cpu_percent", unit="%", label="CPU",
                        direction="higher_is_worse", source="ng-metadata",
                        origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, metric)
    start = SAMPLE_NOW_MS - HOUR_MS
    body = {"values": "avg", "metric": ["cpu_percent"], "scope": {"kind": "esxi", "platforms": ["vmware"]},
            "start": start, "end": SAMPLE_NOW_MS, "ordering": {"direction": "desc", "limit": 5 + TIE_LOOK}}
    fake_ng.add("POST", "exporter/timeseries/aggregate", body=body, response={
        "metadata": {"total": len(items), "returned": len(items), "interval": 1, "metric": ["cpu_percent"],
                     "coverage": [{"platform": "vmware", "key": "cpu_percent", "items_count": len(items)}],
                     "windows": [{"label": "custom", "start": start // 1000, "end": NOW_S}]},
        "items": items})
    outcome = _call("read_metrics", tctx, store, fake_ng, {
        "subject": {"scope": {"kind": "esxi", "platform": "vmware"}}, "measure_ref": metric.ref,
        "period": {"kind": "rolling", "rolling": "lastHour"}, "ordering": {"direction": "desc", "limit": 5}})
    return outcome.answer


def test_a_ranking_from_the_door_links_the_parent_it_names_by_id_and_keeps_the_other_names(
        store, ctx, fake_ng, tctx):
    _metadata(fake_ng)
    _vcenter_listed()
    answer = _ranked(store, ctx, fake_ng, tctx, [
        _value_row("h-1", "esxi-01", 71.0, _parent("SIM - vmware", "vc-1", "vcenter", "vmware")),
        # a parent NG names by its name alone: nothing is linked by a name
        _value_row("h-2", "esxi-02", 64.0, _parent("SIM - vmware - 3")),
        # an object without a root parent
        _value_row("h-3", "esxi-03", 52.0, _parent(None))])
    result, data = _stored(store, ctx, answer.refs_out.result_ref)

    rows = data["rows"]
    assert rows[0]["parent_cell"] == PARENT_LINK
    assert [("parent_cell" in row) for row in rows] == [True, False, False]
    assert [row["parent"] for row in rows] == ["SIM - vmware", "SIM - vmware - 3", None]

    # the person's table draws the Parent column as that link, and the other parents as their names
    assert {one.key: one.kind for one in result.columns}["parent"] == "link"
    page = page_of(result, data, access_checked_at=0)
    at = [column["key"] for column in page["columns"]].index("parent")
    cells = [row[at] for row in page["rows"]]
    assert cells[0] == PARENT_LINK
    assert cells[1] == "SIM - vmware - 3"
    assert not isinstance(cells[2], dict)

    # the model reads the parent's name and never its id or its page
    assert [row["parent"] for row in answer.rows] == ["SIM - vmware", "SIM - vmware - 3", None]
    assert not [row for row in answer.rows if {"parent_cell", "parent_id", "ui_path"} & set(row)]

    # the access check of the stored result asks about the objects ranked, never about the parent's link
    assert set(item_ids_in(data)) == {"h-1", "h-2", "h-3"}


def _put_vm(store, ctx, item_id: str, name: str) -> str:
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_="virtualization", platform="vmware",
                    kind="vm", name=name, verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase=name, from_ref=None,
                                                      matched_words=None))
    store.put_object_ref(ctx, ref)
    return ref.ref


def test_typed_configuration_rows_from_the_door_link_the_parent_named_by_id(store, ctx, fake_ng, tctx):
    _metadata(fake_ng)
    _vcenter_listed()
    first, second = _put_vm(store, ctx, "vm-1", "app01"), _put_vm(store, ctx, "vm-2", "app02")
    fake_ng.add("GET", "exporter/v1/props/vmware/vm", response=[{"property_name": "os", "label": "Guest OS"}])
    os_cell = {"raw": "Linux", "value": "Linux", "unit": None, "type": "string", "label": "Guest OS"}
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ["vm-1", "vm-2"], "typed": True,
                                                        "properties": ["os"]}, response=[
        {"item_id": "vm-1", "label": "app01", "hw_type": "vmware", "subsystem": "vm",
         **_parent("SIM - vmware", "vc-1", "vcenter", "vmware"), "configuration": {"os": os_cell}},
        {"item_id": "vm-2", "label": "app02", "hw_type": "vmware", "subsystem": "vm",
         **_parent("SIM - vmware - 3"), "configuration": {"os": os_cell}}])

    answer = _call("read_properties", tctx, store, fake_ng, {
        "subject": {"object_refs": [first, second]}, "properties": ["os"]}).answer
    _result, data = _stored(store, ctx, answer.refs_out.result_ref)

    rows = {row["item_id"]: row for row in data["rows"]}
    assert rows["vm-1"]["parent_cell"] == PARENT_LINK
    assert "parent_cell" not in rows["vm-2"] and rows["vm-2"]["parent"] == "SIM - vmware - 3"
    assert not [row for row in answer.rows if {"parent_cell", "parent_id"} & set(row)]
