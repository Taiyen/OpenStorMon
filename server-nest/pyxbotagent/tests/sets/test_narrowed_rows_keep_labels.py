"""A narrowing keeps the listing's display labels (platform_label etc.) for members it keeps, but re-reads the name."""

from __future__ import annotations

from typing import Any


def _config(item_id: str, label: str, **props: Any) -> dict[str, Any]:
    return {"item_id": item_id, "label": label, "hw_type": "proxmox", "subsystem": "vm", "parent": "node-a",
            "configuration": {key: {"raw": str(value), "value": value, "unit": None, "type": "number", "label": key}
                              for key, value in props.items()}}


def _listed(item_id: str, name: str, *, labels: bool) -> dict[str, Any]:
    row = {"item_id": item_id, "name": name, "platform": "proxmox", "kind": "vm"}
    if labels:
        row.update(platform_label="Proxmox", kind_label="VM", class_label="Server",
                   ui_path=f"/virtualization/proxmox/vm?item_id={item_id}")
    return row


def _narrow(call, make_set, fake_ng, *, labels: bool):
    ids = ["px-1", "px-2", "px-3"]
    sel, _ = make_set(ids, rows=[_listed(one, f"listed-{one}", labels=labels) for one in ids])
    fake_ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True, "properties": ["vcpus"]},
                response=[_config(one, f"pve-{one}", vcpus=n * 4) for n, one in enumerate(ids)])
    outcome = call("narrow_selection", {"selection_ref": sel.ref, "conditions": [{"key": "vcpus", "op": "ge",
                                                                                   "value": 4}]})
    assert outcome.ok, outcome.to_json()
    return outcome.answer


def test_the_members_kept_carry_the_labels_the_listing_stored(call, make_set, fake_ng, store, ctx):
    answer = _narrow(call, make_set, fake_ng, labels=True)
    rows = store.read_result_data(ctx, answer.refs_out.result_ref)["rows"]
    assert [row["item_id"] for row in rows] == ["px-2", "px-3"]
    assert all((row["platform_label"], row["kind_label"]) == ("Proxmox", "VM") for row in rows)
    assert rows[0]["ui_path"] == "/virtualization/proxmox/vm?item_id=px-2"
    assert [row["name"] for row in rows] == ["pve-px-2", "pve-px-3"]
    assert all("platform_label" not in row for row in answer.rows)


def test_counterexample_a_listing_without_labels_gives_none(call, make_set, fake_ng, store, ctx):
    answer = _narrow(call, make_set, fake_ng, labels=False)
    rows = store.read_result_data(ctx, answer.refs_out.result_ref)["rows"]
    assert rows and all("platform_label" not in row for row in rows)
