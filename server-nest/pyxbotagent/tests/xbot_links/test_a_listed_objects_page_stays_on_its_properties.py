"""The lab's 'show me all powered off vms': properties read over a listing link each VM to the page NG gave in it."""

from __future__ import annotations

import logging

from pyxbotagent.core import schemas
from pyxbotagent.tools import identity, measure, sets  # noqa: F401 - registers the tools
from pyxbotagent.tools.measure import CONFIGURATION_PATH
from pyxbotagent.tools.registry import REGISTRY

NUTANIX_VM = "b3f6f7c7-401d-4abc-90ab-00000001001d"
MORPHEUS_VMS = ["07c79fd8-457f-4832-a698-6fba9e03f363_vm_2c757b8e-1929-4564-a753-1897e8c295f4",
                "07c79fd8-457f-4832-a698-6fba9e03f363_vm_08e50b7f-dffa-4ca9-af2f-1c183f59c0f9"]
#: The lab's VMs as NG's listing sent them, each with the page NG's UI opens it on.
LISTED = [{"item_id": NUTANIX_VM, "label": "vm-test-scratch", "hw_type": "nutanix", "subsystem": "vm",
           "class": "virtualization", "parent": "NTNX-57A7B317-NUTANIX-1",
           "ui_path": f"/virtualization/nutanix/vm?item_id={NUTANIX_VM}"},
          *[{"item_id": item_id, "label": name, "hw_type": "morpheus", "subsystem": "vm", "class": "virtualization",
             "parent": "HPEMorpheus", "ui_path": f"/virtualization/morpheus/item?item_id={item_id}"}
            for item_id, name in zip(MORPHEUS_VMS, ["vm11-1", "vm11-2"])]]
PAGES = {row["item_id"]: row["ui_path"] for row in LISTED}
#: The model's two calls on the lab; the property is named by its key rather than by the lab's p_ refs.
LAB_LISTING = {"scope": {"kind": "vm"}}
POWER_STATE = ["power_state"]


def _configured(row: dict) -> dict:
    """NG's configuration row for a listed VM: the object and its typed value, and no page."""
    return {"item_id": row["item_id"], "label": row["label"], "hw_type": row["hw_type"], "subsystem": "vm",
            "parent": row["parent"], "configuration": {"power_state": {
                "raw": "off", "value": "off", "unit": None, "type": "string", "label": "Power State"}}}


def _lab(fake_ng, listed: list[dict]) -> None:
    fake_ng.add("GET", "architecture/classes", response=[{"class": "virtualization", "label": "Server",
                                                          "active": True}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_types",
                response=[{"hw_type": "nutanix", "label": "Nutanix"},
                          {"hw_type": "morpheus", "label": "HPE Morpheus VME"}])
    for platform in ("nutanix", "morpheus"):
        fake_ng.add("GET", f"architecture/class/virtualization/hw_type/{platform}/subsystems",
                    response=[{"subsystem": "vm", "label": "VM"}])
        fake_ng.add("GET", f"exporter/v1/props/{platform}/vm",
                    response=[{"property_name": "power_state", "label": "Power State"}])
    fake_ng.add("POST", "architecture/items", body={"subject": {"subsystem": "vm"}, "page": 1, "limit": 1000},
                response={"count": len(listed), "page": 1, "limit": 1000, "items": [dict(row) for row in listed]})
    fake_ng.add("POST", CONFIGURATION_PATH, body={"subject": {"subsystem": "vm"}, "typed": True,
                                                  "properties": POWER_STATE},
                response=[_configured(row) for row in listed])


def _call(name, tctx, store, fake_ng, args):
    outcome = REGISTRY.call(name, tctx, store, fake_ng, args)
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    assert outcome.ok, outcome.refusal
    return outcome


def _pages(store, ctx, outcome) -> dict[str, str | None]:
    data = store.read_result_data(ctx, outcome.answer.refs_out.result_ref)
    return {row["item_id"]: row["ui_path"] for row in (data["rows"] if isinstance(data, dict) else data)}


def _replayed(fake_ng, tctx, store, ctx, listed: list[dict]):
    _lab(fake_ng, listed)
    listing = _call("list_objects", tctx, store, fake_ng, LAB_LISTING)
    properties = _call("read_properties", tctx, store, fake_ng, {
        "subject": {"selection_ref": listing.answer.refs_out.selection_ref}, "properties": POWER_STATE})
    return _pages(store, ctx, listing), _pages(store, ctx, properties)


def test_the_properties_of_a_listing_link_each_object_to_the_page_ng_gave_in_the_listing(
        fake_ng, tctx, store, ctx, caplog):
    caplog.set_level(logging.INFO, logger="pyxbotagent.tools")
    listing, properties = _replayed(fake_ng, tctx, store, ctx, LISTED)
    assert listing == PAGES
    assert properties == PAGES
    said = [record.getMessage() for record in caplog.records if " link: " in record.getMessage()]
    assert said == ["tool list_objects link: 3 from NG", "tool read_properties link: 3 from NG earlier"]


def test_counterexample_a_vm_ng_listed_without_a_page_gets_no_link_on_its_properties(fake_ng, tctx, store, ctx):
    unpaged = [{**LISTED[0], "ui_path": None}, *LISTED[1:]]
    listing, properties = _replayed(fake_ng, tctx, store, ctx, unpaged)
    assert listing[NUTANIX_VM] is None and properties[NUTANIX_VM] is None
