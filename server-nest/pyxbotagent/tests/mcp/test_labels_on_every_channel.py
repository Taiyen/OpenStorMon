"""Object rows/summaries carry NG's labels beside their keys, read through the metadata cache on MCP too - not only
after the chat runner labels them; a label NG can't give is left out (never made up), and NG's own row label wins."""

from __future__ import annotations

from typing import Any

from pyxbotagent.tools import identity
from pyxbotagent.testing.ng_rows import search_parents

CLASSES = [{"class": "virtualization", "label": "Virtualization", "active": True}]
PLATFORMS = [{"hw_type": "vmware", "label": "VMware"}]
KINDS = [{"subsystem": "esxi", "label": "ESXi"}, {"subsystem": "datacenter", "label": "Datacenter"},
         {"subsystem": "cluster", "label": "Cluster"}, {"subsystem": "vcenter", "label": "vCenter"},
         {"subsystem": "datastore", "label": "Datastore"}]
HOST = {"item_id": "esx-4", "label": "esxi-04.dr.lab.local", "hw_type": "vmware", "class": "virtualization",
        "subsystem": "esxi", **search_parents("DR", "cl-1", kind="cluster"),
        "ui_path": "/virtualization/vmware/esxi-cpu?item_id=esx-4"}


def _related(item_id: str, name: str, kind: str, **more: Any) -> dict[str, Any]:
    """One row of NG's relations: an object with its platform and kind, and no class nor label of its own."""
    return {"item_id": item_id, "label": name, "hw_type": "vmware", "subsystem": kind, "depth": 1, "is_root": False,
            **more}


#: The page NG's relations give each parent.
PAGES = {"dc-1": "/virtualization/vmware/datacenter?item_id=dc-1",
         "cl-1": "/virtualization/vmware/cluster-totals?item_id=cl-1",
         "vc-1": "/virtualization/vmware/vcenter-totals?item_id=vc-1",
         "ds-1": "/virtualization/vmware/datastore?item_id=ds-1"}
PARENTS = [_related("dc-1", "DC-Simulator", "datacenter", ui_path=PAGES["dc-1"]),
           _related("cl-1", "DR", "cluster", ui_path=PAGES["cl-1"]),
           _related("vc-1", "SIM - vmware", "vcenter", ui_path=PAGES["vc-1"]),
           _related("ds-1", "vmfs-prod-01", "datastore", ui_path=PAGES["ds-1"])]


def _architecture(ng, *, classes_fail: bool = False) -> None:
    if classes_fail:
        ng.add("GET", "architecture/classes", error={"status": 500, "body": "Internal Server Error"})
        return
    ng.add("GET", "architecture/classes", response=CLASSES)
    ng.add("GET", "architecture/class/virtualization/hw_types", response=PLATFORMS)
    ng.add("GET", "architecture/class/virtualization/hw_type/vmware/subsystems", response=KINDS)


def _search(ng) -> None:
    ng.add("GET", "architecture/search", params={"search": "esxi-04", "limit": identity.SEARCH_READ},
           response={"metadata": {"start": 0, "end": 199, "max": 0, "page": 0}, "items": [dict(HOST)]})


def _parents(ng, rows: list[dict[str, Any]] = PARENTS) -> None:
    ng.add("GET", "architecture/relations/esx-4", params={"direction": "parents"},
           response={"item": {"item_id": "esx-4"}, "direction": "parents", "items": rows, "items_dropped": 0})


def _stored(mcp, answer: dict[str, Any]) -> list[dict[str, Any]]:
    """The rows the call kept, as the person's table reads them (the model's page leaves the labels out)."""
    ref = answer["refs_out"]["result_ref"]
    data = mcp.store.read_result_data(mcp.contexts[-1], ref)
    return data["rows"] if isinstance(data, dict) else data


def test_a_search_over_mcp_names_the_object_by_ngs_labels(mcp, fake_ng):
    _architecture(fake_ng)
    _search(fake_ng)
    context = mcp.begin()
    answer = mcp.call("search_objects", {"query": "esxi-04", "context_id": context})["body"]["answer"]
    [found] = answer["refs_out"]["object_refs"]
    assert (found["class"], found["platform_label"], found["kind_label"]) == ("virtualization", "VMware", "ESXi")
    assert found["ui_path"] == HOST["ui_path"]
    [row] = _stored(mcp, answer)
    assert (row["class_label"], row["platform_label"], row["kind_label"]) == ("Virtualization", "VMware", "ESXi")
    # labels NG gave are not said to be missing
    assert not _labels_unread(answer)


def _labels_unread(answer: dict[str, Any]) -> list[str]:
    return [note for note in answer.get("notes") or [] if "labels could not be read" in note]


def test_the_parents_of_an_object_over_mcp_carry_ngs_labels_on_a_cold_cache(mcp, fake_ng):
    _architecture(fake_ng)
    _search(fake_ng)
    _parents(fake_ng)
    context = mcp.begin()
    [host] = mcp.call("search_objects", {"query": "esxi-04", "context_id": context})["body"]["answer"][
        "refs_out"]["object_refs"]
    # the cache went cold between the two calls (a day passed, the service restarted): nothing warms it for relations
    identity.forget_ng_metadata()
    answer = mcp.call("relations", {"object_ref": host["ref"], "direction": "parents",
                                    "context_id": context})["body"]["answer"]
    summaries = answer["refs_out"]["object_refs"]
    assert len(summaries) == 4
    for one in summaries:
        assert one["class"] == "virtualization" and one["platform_label"] == "VMware", one
        assert one["kind_label"] == {row["subsystem"]: row["label"] for row in KINDS}[one["kind"]], one
    rows = _stored(mcp, answer)
    assert {row["name"] for row in rows} == {"DC-Simulator", "DR", "SIM - vmware", "vmfs-prod-01"}
    for row in rows:
        assert (row["class"], row["class_label"], row["platform_label"]) == ("virtualization", "Virtualization",
                                                                             "VMware"), row
        assert row["ui_path"] == PAGES[row["item_id"]], row


def test_counterexample_ng_refusing_its_classes_still_answers_with_the_keys(mcp, fake_ng):
    _architecture(fake_ng, classes_fail=True)
    _search(fake_ng)
    _parents(fake_ng)
    context = mcp.begin()
    called = mcp.call("search_objects", {"query": "esxi-04", "context_id": context})
    assert called["is_error"] is False, called
    # the answer says why its keys stand without labels, once, and names the read NG did not answer
    [said] = _labels_unread(called["body"]["answer"])
    assert "architecture/classes" in said and "500" in said
    [host] = called["body"]["answer"]["refs_out"]["object_refs"]
    answer = mcp.call("relations", {"object_ref": host["ref"], "direction": "parents", "context_id": context})
    assert answer["is_error"] is False, answer
    body = answer["body"]["answer"]
    assert len(_labels_unread(body)) == 1
    for one in body["refs_out"]["object_refs"]:
        assert one["platform"] == "vmware" and one["kind"] and one["platform_label"] is None
    for row in _stored(mcp, body):
        # the keys NG gave stand; the labels it could not give are left out, never made up
        assert row["platform"] == "vmware" and row["kind"] and row["class_label"] is None and row["kind_label"] is None
    # the failed read of NG's classes is in the record of the call
    records = mcp.store.list_tool_calls(mcp.contexts[-1])
    failed = [call.status for record in records if record.tool == "relations" for call in record.ng_calls or []
              if call.path == "architecture/classes"]
    assert failed and set(failed) == {500}


def test_counterexample_a_label_ngs_own_row_carries_is_kept(mcp, fake_ng):
    _architecture(fake_ng)
    _search(fake_ng)
    _parents(fake_ng, [_related("cl-1", "DR", "cluster", subsystem_label="Cluster (compute)",
                                hw_type_label="VMware vSphere")])
    context = mcp.begin()
    [host] = mcp.call("search_objects", {"query": "esxi-04", "context_id": context})["body"]["answer"][
        "refs_out"]["object_refs"]
    answer = mcp.call("relations", {"object_ref": host["ref"], "direction": "parents",
                                    "context_id": context})["body"]["answer"]
    [row] = _stored(mcp, answer)
    assert (row["kind_label"], row["platform_label"]) == ("Cluster (compute)", "VMware vSphere")
    assert row["class_label"] == "Virtualization"  # what the row does not carry comes from the metadata
