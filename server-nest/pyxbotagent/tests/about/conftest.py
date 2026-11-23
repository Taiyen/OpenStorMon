"""Fake installation and helpers for the about-tool tests; nothing here describes a real customer. `run(args)`
calls the tool through a registry and checks its answer against the envelope schema."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.core import schemas
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools import about as about_tool
from pyxbotagent.tools import identity
from pyxbotagent.tools.registry import Registry, load_tool_modules

CLASSES = [
    {"class": "virtualization", "label": "Server", "active": True},
    {"class": "storage", "label": "Storage", "active": True},
    {"class": "backup", "label": "Backup", "active": True},
    {"class": "database", "label": "Database", "active": False},
]
PLATFORMS = {
    "virtualization": [{"hw_type": "vmware", "label": "VMware"}, {"hw_type": "power", "label": "IBM Power Systems"}],
    "storage": [{"hw_type": "3par", "label": "3PAR"}, {"hw_type": "netapp", "label": "NetApp"},
                {"hw_type": "unity", "label": "EMC Unity"}, {"hw_type": "pure", "label": "Pure Storage"},
                {"hw_type": "isilon", "label": "Isilon"}, {"hw_type": "ds8k", "label": "IBM DS8k"}],
    "backup": [{"hw_type": "veeambr", "label": "Veeam B&R"}],
}
KINDS = {
    "vmware": [{"subsystem": "vm", "label": "VM"}, {"subsystem": "esxi_vm", "label": "ESXI VM"},
               {"subsystem": "esxi", "label": "ESXi"}, {"subsystem": "vcenter", "label": "vCenter"},
               {"subsystem": "vm_folder", "label": "VM Folder"}],
    "3par": [{"subsystem": "device", "label": "Storage system"}, {"subsystem": "volume", "label": "Volume"}],
    "power": [{"subsystem": "server", "label": "Server"}],
}
CLASS_OF = {row["hw_type"]: class_ for class_, rows in PLATFORMS.items() for row in rows}
METRICS = {
    ("3par", "device"): [{"metric": "io_rate", "label": "IO", "shortcut": "IOPS", "unit": "IOPS"},
                         {"metric": "resp_t", "label": "Latency", "shortcut": "ms", "unit": "millisecond"}],
    ("vmware", "vm"): [{"metric": "cpu_utilization_percent", "label": "Usage", "shortcut": "%", "unit": "percent"}],
    ("vmware", "vcenter"): [],
}


def device(item_id: str, name: str, platform: str, kind: str = "device") -> dict[str, Any]:
    """One row of NG's device listing."""
    return {"item_id": item_id, "label": name, "hw_type": platform, "class": CLASS_OF[platform], "subsystem": kind,
            "parent": None}


def devices_body(class_: str | None = None, platform: str | None = None) -> dict[str, Any]:
    """The body of NG's device listing, narrowed by NG to a class or platform."""
    subject: dict[str, Any] = {"devices": True}
    if class_:
        subject["class"] = class_
    if platform:
        subject["hw_type"] = platform
    return {"subject": subject, "page": 1, "limit": 1000}


def record_devices(ng, rows: list[dict[str, Any]], classes: Any = (), platforms: Any = ()) -> None:
    """NG's device listing of these rows: the whole of it, and as NG narrows it to each class and platform."""
    def answer(kept: list[dict[str, Any]]) -> dict[str, Any]:
        return {"count": len(kept), "page": 1, "limit": 1000, "items": kept}

    ng.add("POST", "architecture/items", body=devices_body(), response=answer(list(rows)))
    for class_ in classes:
        ng.add("POST", "architecture/items", body=devices_body(class_=class_),
               response=answer([row for row in rows if row.get("class") == class_]))
    for platform in platforms:
        ng.add("POST", "architecture/items", body=devices_body(platform=platform),
               response=answer([row for row in rows if row.get("hw_type") == platform]))


#: The devices of the usual estate: six storage platforms (3PAR busiest), two server platforms, no backup.
DEVICES = [
    device("d-3par-1", "3par-a", "3par"), device("d-3par-2", "3par-b", "3par"), device("d-3par-3", "3par-c", "3par"),
    device("d-netapp-1", "netapp-01", "netapp"), device("d-netapp-2", "netapp-02", "netapp"),
    device("d-unity-1", "unity-01", "unity"), device("d-pure-1", "pure-01", "pure"),
    device("d-isilon-1", "isilon-01", "isilon"), device("d-ds8k-1", "ds8k-01", "ds8k"),
    device("d-vc-1", "vcenter-01", "vmware", "vcenter"), device("d-vc-2", "vcenter-02", "vmware", "vcenter"),
    device("d-power-1", "p10-01", "power", "server"),
    {"item_id": "", "label": "no id", "hw_type": "3par", "class": "storage", "subsystem": "device"},
]
#: How many objects of each VMware kind the key sees, and the first of them in NG's order.
VMWARE_COUNTS = {"vm": (146, "lnx-app-001"), "esxi_vm": (157, "lnx-app-001"), "esxi": (12, "esxi-01"),
                 "vcenter": (2, "vcenter-01"), "vm_folder": (0, None)}


class Estate:
    """The recorded NG of one test, and the made-up installation it is recorded from."""

    CLASSES = CLASSES
    PLATFORMS = PLATFORMS
    KINDS = KINDS
    METRICS = METRICS
    DEVICES = DEVICES
    VMWARE_COUNTS = VMWARE_COUNTS
    device = staticmethod(device)

    def __init__(self, fake_ng) -> None:
        self.ng = fake_ng

    def ng_words(self) -> set[str]:
        """Every name NG gave in this estate: platform, class and kind labels, object names, metric labels."""
        return ({row["label"] for rows in PLATFORMS.values() for row in rows} | {row["label"] for row in CLASSES}
                | {row["label"] for rows in KINDS.values() for row in rows}
                | {row["label"] for row in DEVICES} | {first for _count, first in VMWARE_COUNTS.values() if first}
                | {row["label"] for rows in METRICS.values() for row in rows})

    def architecture(self) -> "Estate":
        ng = self.ng
        ng.add("GET", "architecture/classes", response=CLASSES)
        for class_, rows in PLATFORMS.items():
            ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
        for platform, rows in KINDS.items():
            ng.add("GET", f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystems", response=rows)
        for (platform, kind), rows in METRICS.items():
            ng.add("GET", f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystem/{kind}/metrics",
                   response=rows)
        return self

    def devices(self, *rows: dict[str, Any]) -> "Estate":
        record_devices(self.ng, list(rows), classes=list(PLATFORMS), platforms=list(CLASS_OF))
        return self

    def device_reads(self) -> int:
        """How many times NG's device listing was read."""
        return sum(1 for method, path, payload in self.ng.requests if method == "POST" and path == "architecture/items"
                   and isinstance(payload, dict) and (payload.get("subject") or {}).get("devices") is True)

    def kind_counts(self, platform: str, counts: dict[str, tuple[int, str | None]]) -> "Estate":
        for kind, (count, first) in counts.items():
            body = {"subject": {"hw_type": platform, "subsystem": kind, "class": CLASS_OF[platform]}, "limit": 1,
                    "page": 1}
            items = [{"item_id": f"{kind}-1", "label": first, "hw_type": platform, "subsystem": kind,
                      "parent": None}] if first else []
            self.ng.add("POST", "architecture/items", body=body,
                        response={"count": count, "page": 1, "limit": 1, "items": items})
        return self

    def paths(self, method: str | None = None) -> list[str]:
        return [path for asked, path, _payload in self.ng.requests if method is None or asked == method]


@pytest.fixture(scope="session", autouse=True)
def service_tools() -> list[str]:
    """Every tool module loaded, so the service's registry holds the tools it really answers with."""
    return load_tool_modules()


@pytest.fixture(autouse=True)
def metadata_cache(clock) -> NgMetadataCache:
    """NG's metadata cache of one test, on the test's clock; the process cache is left alone."""
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture
def estate(fake_ng) -> Estate:
    return Estate(fake_ng)


@pytest.fixture
def registry() -> Registry:
    """A registry of its own with the about tool in it; the service's registry is left as it is."""
    held = Registry()
    about_tool.register(held)
    return held


@pytest.fixture
def run(ctx, store, fake_ng, clock, registry):
    def call(args: dict[str, Any], *, ng: Any = "fake"):
        outcome = registry.call("about", tool_ctx(call=ctx, catalog=StaticCatalog(), clock=clock), store,
                                fake_ng if ng == "fake" else ng, args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        return outcome

    return call
