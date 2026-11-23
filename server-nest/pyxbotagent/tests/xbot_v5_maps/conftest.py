"""The lab's arrays beside VMware's maps: VMware draws which datastores lie on an E-Series and a 3PAR array, which the
arrays' own maps never draw. Names as on the lab, every id made up."""

from __future__ import annotations

from typing import Any

import pytest

from tests.xbot_map_membership import conftest as fx
from tests.xbot_map_membership.conftest import ask, compose, labelled, run, tools  # noqa: F401

SAN_MAP, SERVER_MAP, VM_STORAGE = fx.SAN_MAP, fx.SERVER_MAP, fx.VM_STORAGE
BACKEND_MAP = {"type": "storage-backend-topology", "label": "Storage - Backend Storage/Volume"}
DATASTORE_MAP = {"type": "vmware-datastore-topology", "label": "Datastore - Storage"}
OWN_MAPS = (SAN_MAP, SERVER_MAP, BACKEND_MAP)
ESERIES, THREEPAR, VPLEX = fx.ARRAY, "SIM - 3par", "SIM - vplex"
VCENTER, VCENTER_2 = "SIM - vmware", fx.VCENTER
ARRAYS = {"s-1": ESERIES, "t-1": THREEPAR, "x-1": VPLEX}
#: The objects the membership estate lacks: id -> (name, platform, kind, the root parent NG names for it).
MORE_OBJECTS: dict[str, tuple[str, str, str, str | None]] = {
    "vcenter-1": (VCENTER, "vmware", "vcenter", None),
    "vcenter-2": (VCENTER_2, "vmware", "vcenter", None),
    "cluster-1": ("Production", "vmware", "cluster", VCENTER),
    "cluster-2": ("Production", "vmware", "cluster", VCENTER_2),
    "d-4": ("vmfs-prod-03", "vmware", "datastore", VCENTER_2),
    "d-5": ("vmfs-prod-05", "vmware", "datastore", VCENTER_2),
    "t-1": (THREEPAR, "3par", "device", None),
    **{f"tv-{n}": (f"vv_vmware_ds_0{n}", "3par", "volume", THREEPAR) for n in range(1, 5)},
    **{f"u-{n}": (f"vmfs-prod-0{n}", "vmware", "datastore", VCENTER) for n in range(1, 5)},
    **{f"w-{n}": (f"lnx-app-10{n}", "vmware", "vm", VCENTER) for n in range(1, 6)},
    "e-9": ("esxi-01.production.lab.local", "vmware", "esxi", VCENTER),
    "c-1": ("SIM - compellent", "arrayx", "device", None),
    "cv-1": ("vol-app-prod-01", "arrayx", "volume", "SIM - compellent"),
    "x-1": (VPLEX, "arrayx", "device", None),
    "xv-1": ("vplex_vol_01", "arrayx", "volume", VPLEX),
    "xp-1": ("director-1-1-B-A0-FC03", "arrayx", "port", VPLEX),
}
#: The datastores VMware's maps put on each array, as the lab answered: E-Series 01, 03, 05 and 3PAR 01 to 04.
ON_ARRAY = {"s-1": ["d-1", "d-4", "d-5"], "t-1": ["u-1", "u-2", "u-3", "u-4"]}
VCENTER_OF = {"s-1": VCENTER_2, "t-1": VCENTER}

DATASTORE_COLUMNS = ("vCenter", "Datastore", "Volume", "Volume Item")
VM_COLUMNS = ("vCenter", "Cluster", "Cluster Item", "Datastore", "Volume", "Volume Item")
#: VMware's 'Datastore - Storage' map, whole: vCenter, datastore, then the array (NG's Volume column) and its volume.
DATASTORE_PATHS = [("vcenter-2", "d-1", "s-1", "v-1"), ("vcenter-2", "d-2", "c-1", "cv-1"),
                   ("vcenter-2", "d-4", "s-1", "v-2"), ("vcenter-2", "d-5", "s-1", "v-3"),
                   *[("vcenter-1", f"u-{n}", "t-1", f"tv-{n}") for n in range(1, 5)]]
#: VMware's 'VM - Storage' map, whole: the VMs of each datastore, then the same array and volume.
ESERIES_VMS = [("m-1", "d-1", "v-1"), ("m-2", "d-1", "v-1"), ("m-3", "d-4", "v-2"), ("m-4", "d-4", "v-2"),
               ("m-5", "d-5", "v-3"), ("m-6", "d-5", "v-3")]
VM_PATHS = [*[("vcenter-2", "cluster-2", vm, datastore, "s-1", volume) for vm, datastore, volume in ESERIES_VMS],
            *[("vcenter-1", "cluster-1", f"w-{n}", f"u-{n}", "t-1", f"tv-{n}") for n in range(1, 5)],
            ("vcenter-1", "cluster-1", "w-5", "u-1", "t-1", "tv-1")]
#: The arrays' own Server/VM map for the 3PAR, and the VPLEX's one SAN path.
THREEPAR_SERVER_PATHS = [("e-9", f"w-{n}", f"tv-{n}", "t-1") for n in range(1, 5)] + [("e-9", "w-5", "tv-1", "t-1")]
WHOLE = {"format": "json", "includeItemIds": True}


def drawn_row(columns: tuple[str, ...], *ids: str) -> dict[str, str]:
    """One map path as NG's JSON export gives it: each column's name, then its ' ID' companion, in NG's order."""
    row: dict[str, str] = {}
    for column, item_id in zip(columns, ids):
        row[column] = fx.OBJECTS[item_id][0]
        row[f"{column} ID"] = item_id
    return row


def vplex_san_row() -> dict[str, str]:
    return {"SAN": fx.OBJECTS["sw-1"][0], "SAN ID": "sw-1", "SAN Item": fx.OBJECTS["sp-1"][0], "SAN Item ID": "sp-1",
            "Storage": VPLEX, "Storage ID": "x-1", "Storage Item": fx.OBJECTS["xp-1"][0], "Storage Item ID": "xp-1"}


def naming(rows: list[dict[str, str]], item_id: str) -> list[dict[str, str]]:
    """The paths NG keeps for row_item_id: those whose id cells name the object."""
    return [row for row in rows if any(key.endswith(" ID") and value == item_id for key, value in row.items())]


WHOLE_MAPS: dict[str, list[dict[str, str]]] = {}


def whole_maps() -> dict[str, list[dict[str, str]]]:
    if not WHOLE_MAPS:
        WHOLE_MAPS.update({
            SAN_MAP["type"]: [fx.san_row(), vplex_san_row()],
            SERVER_MAP["type"]: [fx.server_row(*path) for path in fx.SERVER_PATHS]
                                + [fx.server_row(*path) for path in THREEPAR_SERVER_PATHS],
            BACKEND_MAP["type"]: [],
            VM_STORAGE["type"]: [drawn_row(VM_COLUMNS, *path) for path in VM_PATHS],
            DATASTORE_MAP["type"]: [drawn_row(DATASTORE_COLUMNS, *path) for path in DATASTORE_PATHS],
        })
    return WHOLE_MAPS


class LabEstate(fx.Estate):
    """The membership estate with the lab's 3PAR and VPLEX arrays and VMware's two maps that draw datastores."""

    def kind_maps(self, platform: str, kind: str, *types: dict[str, str]) -> "LabEstate":
        """The maps NG lists for one kind on a platform that records it; with none given, it lists none."""
        self.ng.add("GET", "exporter/topology/types", params={"class": fx.CLASS_OF[platform], "hw_type": platform,
                                                             "subsystem": kind}, response=list(types))
        return self

    def narrowed(self, one: dict[str, str], item_id: str,
                 rows: list[dict[str, str]] | None = None) -> "LabEstate":
        """One map read for one object (row_item_id), as NG narrows the whole map, typed column by column."""
        return self.drawn(one, item_id, naming(whole_maps()[one["type"]], item_id) if rows is None else rows)

    def lab_array(self, item_id: str, *, vm_paths: list[dict[str, str]] | None = None) -> "LabEstate":
        """An array of the lab: its parts relate to nothing below them, its own three maps draw no datastore, and
        NG lists VMware's two datastore maps for kind datastore (and none on Morpheus, which records it too)."""
        parts = {"s-1": ["v-1", "v-2", "v-3", "v-4", "v-5", "p-1", "h-1"], "t-1": ["tv-1", "tv-2", "tv-3", "tv-4"],
                 "x-1": ["xv-1"]}[item_id]
        self.below(item_id, *parts)
        for kind in ("datastore", "vm"):
            self.below(item_id, kind=kind).no_parents_of_kind(item_id, kind)
        if item_id == "s-1":
            self.below("p-1", "v-1", "v-2", "v-3", "v-4", "v-5").below("h-1", "v-3")
            parts = ["v-1", "v-2", "v-3", "v-4", "v-5"]
        for leaf in parts:
            self.below(leaf)
        self.maps(fx.OBJECTS[item_id][1], *OWN_MAPS)
        for one in OWN_MAPS:
            self.narrowed(one, item_id)
            self.ng.add("POST", "exporter/topology", body={"type": one["type"], **WHOLE},
                        response=whole_maps()[one["type"]])
        self.kind_maps("morpheus", "datastore").kind_maps("vmware", "datastore", VM_STORAGE, DATASTORE_MAP)
        self.narrowed(DATASTORE_MAP, item_id)
        self.narrowed(VM_STORAGE, item_id, vm_paths)
        return self

    def kind_map_reads(self) -> list[tuple[str, str | None]]:
        """The maps of another class read, by type, with the object each was narrowed to."""
        own = {one["type"] for one in OWN_MAPS}
        return [(body["type"], body.get("row_item_id")) for method, path, body in self.ng.requests
                if method == "POST" and path == "exporter/topology" and body["type"] not in own]

    def kinds_listed(self) -> list[dict[str, Any]]:
        """Every list of maps asked for one kind."""
        return [params for method, path, params in self.ng.requests
                if method == "GET" and path == "exporter/topology/types" and "subsystem" in (params or {})]


@pytest.fixture(autouse=True)
def lab_objects(monkeypatch):
    """The lab's platforms and objects added to the membership estate for one test."""
    for item_id, one in MORE_OBJECTS.items():
        monkeypatch.setitem(fx.OBJECTS, item_id, one)
    monkeypatch.setitem(fx.PLATFORMS, "storage", [*fx.PLATFORMS["storage"], {"hw_type": "3par", "label": "3PAR"}])
    monkeypatch.setitem(fx.PLATFORMS, "virtualization",
                        [*fx.PLATFORMS["virtualization"], {"hw_type": "morpheus", "label": "Morpheus"}])
    monkeypatch.setitem(fx.KINDS, "3par", [{"subsystem": "device", "label": "Device"},
                                           {"subsystem": "volume", "label": "Volume"}])
    monkeypatch.setitem(fx.KINDS, "morpheus", [{"subsystem": "vm", "label": "VM"},
                                               {"subsystem": "datastore", "label": "Datastore"}])
    monkeypatch.setitem(fx.KINDS, "vmware", [*fx.KINDS["vmware"], {"subsystem": "cluster", "label": "Cluster"}])
    monkeypatch.setitem(fx.KINDS, "arrayx", [*fx.KINDS["arrayx"], {"subsystem": "port", "label": "Port"}])
    monkeypatch.setitem(fx.CLASS_OF, "3par", "storage")
    monkeypatch.setitem(fx.CLASS_OF, "morpheus", "virtualization")
    WHOLE_MAPS.clear()
    yield
    WHOLE_MAPS.clear()


@pytest.fixture
def estate(fake_ng, store, ctx) -> LabEstate:
    return LabEstate(fake_ng, store, ctx)
