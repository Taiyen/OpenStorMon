"""An alert row keeps NG's own labels and ui_path for its object; without them, nothing is made up to fill the gap."""

from __future__ import annotations

from typing import Any

from pyxbotagent.tools import state

FIRST_PAGE = {"page": 1, "limit": state.ALERT_PAGE}


def _item(**more: Any) -> dict[str, Any]:
    return {"item_id": "i-1", "label": "app01", "hw_type": "vmware", "subsystem": "vm", "overlimit": 150,
            "triggered": "2026-09-24T07:50:00.000Z", **more}


def _active(item: dict[str, Any]) -> dict[str, Any]:
    rule = {"alerting_id": "a-1", "state": "active", "level": "warning",
            "metric": {"key": "io_latency", "label": "IO latency", "unit": "ms"}, "limit": 100,
            "triggered": "2026-09-24T07:50:00.000Z",
            "alerting_group": {"alerting_group_id": "g-1", "label": "Latency"}, "items": [item]}
    return {"as_of": "2026-09-24T07:59:30.000Z", "state": "active", "count": 1, "page": 1,
            "limit": state.ALERT_PAGE, "events": [rule]}


def _stored_row(run, fake_ng, store, ctx, item: dict[str, Any]) -> dict[str, Any]:
    fake_ng.add("GET", "alerting/active", params=FIRST_PAGE, response=_active(item))
    ref = run("alerts_active", {}, sentence="show active alerts").answer.refs_out.result_ref
    data = store.read_result_data(ctx, ref)
    return (data["rows"] if isinstance(data, dict) else data)[0]


def test_an_alert_row_keeps_the_labels_and_the_page_ngs_item_gave(run, fake_ng, store, ctx):
    row = _stored_row(run, fake_ng, store, ctx, _item(
        **{"class": "virtualization", "class_label": "Virtualization", "hw_type_label": "VMware",
           "subsystem_label": "VM", "ui_path": "/virtualization/vmware/vm?item_id=i-1"}))
    assert (row["class_label"], row["platform_label"], row["kind_label"]) == ("Virtualization", "VMware", "VM")
    assert row["ui_path"] == "/virtualization/vmware/vm?item_id=i-1"


def test_without_labels_on_the_item_nothing_is_made_up(run, fake_ng, store, ctx):
    row = _stored_row(run, fake_ng, store, ctx, _item())
    assert row["platform_label"] is None and row["kind_label"] is None and row["class_label"] is None


def test_the_level_of_an_alert_is_a_word_of_the_alert_palette():
    level = next(one for one in state._alert_columns(active=True) if one.key == "level")
    assert (level.kind, level.palette) == ("status", "alerts")
