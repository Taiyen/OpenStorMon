"""Fixtures of the address tests: the four objects NG on .40 lists for 10.50.10.13 - three ESXi hosts of one name,
one under each of three vCenters, and one server with an OS agent - with the labels NG gives their classes,
platforms and kinds, the real search, address and relation tools, the real catalog, and whole turns with a scripted
model over them."""

from __future__ import annotations

from typing import Any, Callable

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.agent.runner import run_turn
from pyxbotagent.catalog import NgMetadataCache, load_catalog
from pyxbotagent.testing import ask_request, credentials, tool_ctx, turn_world
from pyxbotagent.tools import identity, relations
from pyxbotagent.tools.registry import Registry

ADDRESS = "10.50.10.13"
HOST = "esxi-03.production.lab.local"
SERVER = "pg-prod-01.corp.local"
#: The three vCenters, in the order NG's address search lists their hosts.
VCENTERS = ["SIM - vmware - 2", "SIM - vmware - 3", "SIM - vmware"]
#: NG's labels as .40 serves them: the class virtualization is labelled Server, and VM is the label of more kinds
#: than vm (proxmox node_vm), so both words of 'which vm or server' read more than one way, as there.
CLASSES = [{"class": "virtualization", "label": "Server", "active": True},
           {"class": "storage", "label": "Storage", "active": True},
           {"class": "cloud", "label": "Cloud", "active": True},
           {"class": "container", "label": "Container", "active": True}]
PLATFORMS = {"virtualization": [{"hw_type": "vmware", "label": "VMware"}, {"hw_type": "linux", "label": "OS Agent"},
                                {"hw_type": "windows", "label": "Windows / Hyper-V"},
                                {"hw_type": "proxmox", "label": "Proxmox"}],
             "storage": [{"hw_type": "exagrid", "label": "ExaGrid"}],
             "cloud": [{"hw_type": "azure", "label": "Azure"}],
             "container": [{"hw_type": "openshift", "label": "OpenShift"}]}
KINDS = {"vmware": [{"subsystem": "esxi", "label": "ESXi"}, {"subsystem": "vcenter", "label": "vCenter"},
                    {"subsystem": "datacenter", "label": "Datacenter"}, {"subsystem": "cluster", "label": "Cluster"},
                    {"subsystem": "vm", "label": "VM"}],
         "linux": [{"subsystem": "server", "label": "Server"}],
         "windows": [{"subsystem": "server", "label": "Server"}, {"subsystem": "vm", "label": "VM"}],
         "proxmox": [{"subsystem": "vm", "label": "VM"}, {"subsystem": "node_vm", "label": "VM"}],
         "exagrid": [{"subsystem": "server", "label": "Server"}],
         "azure": [{"subsystem": "vm", "label": "Azure Virtual Machine"}],
         "openshift": [{"subsystem": "vm", "label": "VM"}]}
CLASS_OF = {row["hw_type"]: class_ for class_, rows in PLATFORMS.items() for row in rows}
PLACE_READ = {"direction": "ancestry", "depth": identity.ABOVE_DEPTH}


def _page(rows: list[dict[str, Any]], total: int | None = None) -> dict[str, Any]:
    return {"metadata": {"start": 0, "end": 199, "max": max(len(rows) - 1, 0), "page": 0,
                         "total": len(rows) if total is None else total, "limit": 10}, "items": list(rows)}


def carriers(address: str = ADDRESS, vcenters: list[str] = VCENTERS, server: bool = True) -> list[dict[str, Any]]:
    """The objects NG's address search lists for the address, as .40 lists them: one ESXi host of one name under each
    vCenter (parent the datacenter, the first of its parents by name), then the server, which has no parent."""
    rows = []
    for vcenter in vcenters:
        key = f"vc{len(rows) + 1}"
        rows.append({"item_id": f"vmware_{key}_esxi_host-3", "label": HOST, "hw_type": "vmware",
                     "class": "virtualization", "subsystem": "esxi", "matched_ips": [address],
                     "parents": [{"item_id": f"vmware_{key}_datacenter-1", "label": "DC-Simulator",
                                  "hw_type": "vmware", "subsystem": "datacenter"},
                                 {"item_id": f"vmware_{key}_cluster", "label": "Production", "hw_type": "vmware",
                                  "subsystem": "cluster"},
                                 {"item_id": f"vmware_{key}", "label": vcenter, "hw_type": "vmware",
                                  "subsystem": "vcenter"}]})
    if server:
        rows.append({"item_id": "lx_db_001", "label": SERVER, "hw_type": "linux", "class": "virtualization",
                     "subsystem": "server", "parents": [], "matched_ips": [address]})
    return rows


class Estate:
    """What NG answers in one test."""

    def __init__(self, fake_ng) -> None:
        self.ng = fake_ng

    def labels(self) -> "Estate":
        self.ng.add("GET", "architecture/classes", response=CLASSES)
        for class_, rows in PLATFORMS.items():
            self.ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
        for platform, rows in KINDS.items():
            self.ng.add("GET", f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystems",
                        response=rows)
        return self

    def address(self, rows: list[dict[str, Any]], value: str = ADDRESS, total: int | None = None) -> "Estate":
        """NG's eq search of one address (NG counting `total` objects, when more than it lists), and what NG lists
        above each object it finds."""
        self.ng.add("GET", "architecture/search", params={"ip_op": "eq", "limit": 10, "ip": value},
                    response=_page(rows, total))
        return self.above(rows)

    def search(self, query: str, rows: list[dict[str, Any]]) -> "Estate":
        """NG's search of one name, and what NG lists above each object it finds."""
        self.ng.add("GET", "architecture/search", params={"search": query, "limit": identity.SEARCH_READ},
                    response=_page(rows))
        return self.above(rows)

    def above(self, rows: list[dict[str, Any]]) -> "Estate":
        """What NG lists above each ESXi host: its datacenter, then its vCenter."""
        for row in rows:
            above = [one for one in row.get("parents") or [] if one["subsystem"] in ("datacenter", "vcenter")]
            if above:
                self.ng.add("GET", f"architecture/relations/{row['item_id']}", params=PLACE_READ, response={
                    "direction": "ancestry", "items": [
                        {"item_id": one["item_id"], "label": one["label"], "hw_type": one["hw_type"],
                         "subsystem": one["subsystem"], "depth": depth, "is_root": one["subsystem"] == "vcenter"}
                        for depth, one in enumerate(above, start=1)]})
        return self


@pytest.fixture
def estate(fake_ng) -> Estate:
    return Estate(fake_ng)


@pytest.fixture
def agent_catalog():
    """The real catalog, as the chat on .40 reads the person's words with it."""
    return load_catalog(None)


@pytest.fixture
def labelled(fake_ng, clock, ctx, estate):
    """NG's labels recorded and read once into a metadata cache of this test only, as earlier turns leave it."""
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    estate.labels()
    identity.ng_metadata(tool_ctx(call=ctx, clock=clock), fake_ng).all_kinds()
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture
def tools(world) -> Registry:
    world.registry = Registry()
    for name, fn in (("search_objects", identity.search_objects), ("find_by_address", identity.find_by_address),
                     ("relations", relations.relations)):
        world.registry.tool(name)(fn)
    return world.registry


@pytest.fixture
def ask(runtime, tools, labelled) -> Callable[..., tuple[dict[str, Any], ScriptedAdapter]]:
    """One turn with a scripted model over the real tools: ask(message, steps, **ask fields) -> (Message, model)."""
    counter = {"n": 0}

    def run(message: str, steps: list[Any], **fields: Any):
        counter["n"] += 1
        adapter = ScriptedAdapter(steps, language="en")
        request = ask_request(message, credentials=credentials(model=turn_world.model_config()),
                              turn_token=f"turn-{counter['n']}", **fields)
        answer = run_turn(request, runtime, adapter_factory=lambda choice: adapter, registry=tools, environ={})
        return answer, adapter

    return run
