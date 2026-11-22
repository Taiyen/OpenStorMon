"""What NG relates below an object that no map read looked for leaves its maps offered, never said as holding none."""

from __future__ import annotations

from . import conftest as fx
from .conftest import ARRAY, SAN_MAP, SERVER_MAP, SERVER_PATHS, san_row, server_row

VMS_BELOW = {"direction": "children", "kind": "vm", "depth": 4}
WHOLE = {"format": "json", "includeItemIds": True}
POOL = "Pool_NVMe_Tier0"
GROUP = "hg_vmware"
MAPS = [SAN_MAP, SERVER_MAP]


def _maps_not_drawing(estate, item_id: str) -> None:
    """Both maps of the lab, read whole: they draw the array and its volumes, never this object."""
    estate.maps("eseries", *MAPS).kind_maps("vmware", "vm")
    for one in MAPS:
        estate.drawn(one, item_id, [])
    estate.ng.add("POST", "exporter/topology", body={"type": SAN_MAP["type"], **WHOLE}, response=[san_row()])
    estate.ng.add("POST", "exporter/topology", body={"type": SERVER_MAP["type"], **WHOLE},
                  response=[server_row(*path) for path in SERVER_PATHS])


def _still_offered(refusal) -> None:
    assert refusal.code == "unsupported"
    assert refusal.detail["types"] == MAPS
    assert "none is offered" not in (refusal.detail.get("next_step") or "")


def test_a_pool_whose_other_volumes_are_hidden_is_never_said_as_holding_none(run, estate, compose):
    # its one visible volume is on no VM path; the two NG hides from you were never looked for
    estate.ng.add("GET", "architecture/relations/p-1", params={"direction": "children"},
                  response={"item": {"item_id": "p-1"}, "direction": "children", "items": [fx.listed("v-5")],
                            "items_dropped": 2})
    estate.below("p-1", kind="vm").no_parents_of_kind("p-1", "vm").below("v-5")
    _maps_not_drawing(estate, "p-1")
    outcome = run("relations", {"object_ref": estate.hold("p-1").ref, **VMS_BELOW})

    refusal = outcome.refusal
    _still_offered(refusal)
    assert refusal.message.endswith(f"The paths of these maps that name {POOL} or what NG relates below it hold no "
                                    f"object of kind 'vm', but 2 objects that NG relates below {POOL} are not visible "
                                    "to you and were not looked for on them.")
    [claim] = compose({"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported"}, fresh=[],
                      refused=(outcome,))
    assert claim["verification"]["passed"], claim
    assert "were not looked for" in claim["text"] and not claim["text"].endswith("of kind 'vm'.")


def test_a_pool_whose_parts_ng_failed_to_give_again_keeps_its_maps_offered(run, estate):
    estate.array()
    estate.below("p-1", kind="vm").no_parents_of_kind("p-1", "vm")
    # the walk read the pool's volumes; the read of them for its maps fails
    estate.ng.add("GET", "architecture/relations/p-1", params={"direction": "children"},
                  error={"status": 500, "body": "boom"})
    _maps_not_drawing(estate, "p-1")
    refusal = run("relations", {"object_ref": estate.hold("p-1").ref, **VMS_BELOW}).refusal

    _still_offered(refusal)
    assert refusal.message.endswith(f"The paths of these maps that name {POOL} hold no object of kind 'vm', but what "
                                    f"NG relates below {POOL} could not be read or looked for on them.")
    assert estate.map_reads() == [SAN_MAP["type"], SERVER_MAP["type"]]


def test_a_host_whose_volumes_ng_did_not_give_leaves_the_maps_of_its_group_offered(run, estate, monkeypatch):
    monkeypatch.setitem(fx.OBJECTS, "g-1", (GROUP, "eseries", "host_group", ARRAY))
    estate.below("g-1", "h-1", "v-5").below("g-1", kind="vm").no_parents_of_kind("g-1", "vm").below("v-5")
    estate.ng.add("GET", "architecture/relations/h-1", params={"direction": "children"},
                  error={"status": 403, "body": "forbidden"})
    _maps_not_drawing(estate, "g-1")
    refusal = run("relations", {"object_ref": estate.hold("g-1").ref, **VMS_BELOW}).refusal

    _still_offered(refusal)
    assert refusal.message.endswith(f"The paths of these maps that name {GROUP} or what NG relates below it hold no "
                                    f"object of kind 'vm', but NG did not give what lies below 1 object that it "
                                    f"relates below {GROUP}, so that was not looked for on them.")
