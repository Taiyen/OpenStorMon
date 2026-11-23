"""The lab's words that NG knows as a platform or a kind but no object wears as its name, as NG answers them:
FortiGate's access points (kind managedap, labelled FortiAP), the Dell platforms beside VMware's ESXi hosts, Commvault's
storage pools beside a StoreOnce store whose name holds 'COMMVAULT'. Names, kinds and labels as on the lab, every id
made up."""

from __future__ import annotations

import json
from typing import Any, Callable

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.agent.runner import run_turn
from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.core import schemas
from pyxbotagent.testing import ask_request, credentials, turn_world
from pyxbotagent.tools import identity, measure, relations
from pyxbotagent.tools.registry import Registry
from tools.offline_pilot import World, item

CLASSES = {"lan": "LAN", "virtualization": "Server", "serversp": "Server SP", "storage": "Storage",
           "backup": "Backup", "san": "SAN"}
#: platform -> (NG's name, its class, its kinds as (key, NG's label)), as the lab lists them
PLATFORMS: dict[str, tuple[str, str, list[tuple[str, str]]]] = {
    "fortigate": ("FortiGate", "lan", [("device", "Device"), ("physical", "Interface"), ("managedap", "FortiAP"),
                                       ("hamember", "HA"), ("cpucore", "CPU")]),
    "fortiswitch": ("FortiSwitch", "lan", [("device", "FortiSwitch"), ("physical", "Port")]),
    "vmware": ("VMware", "virtualization", [("esxi", "ESXi"), ("vm", "VM"), ("cluster", "Cluster")]),
    "didrac": ("Dell iDRAC", "serversp", [("system", "System"), ("fan", "Fan"), ("memory", "Memory")]),
    "dellome": ("Dell OpenManage Enterprise", "serversp", [("system", "System")]),
    "compellent": ("Dell Compellent", "storage", [("device", "Device"), ("pool", "Pool"), ("host", "Host")]),
    "storeonce": ("HPE StoreOnce", "storage", [("cat", "Catalyst"), ("pool", "Pool"), ("cpu", "CPU")]),
    "commvault": ("Commvault", "backup", [("storagepool", "Storage Pool"), ("library", "Library")]),
    "veeambr": ("Veeam Backup & Replication", "backup", [("repository", "Repository"), ("job", "Job")]),
    "datadomain": ("EMC Datadomain", "storage", [("pool", "Pool")]),
    "solaris": ("Solaris", "virtualization", [("pool", "Pool LDOM")]),
    "morpheus": ("HPE Morpheus VME", "virtualization", [("datastore", "Datastore"), ("filesystem", "Filesystem")]),
    "sanbrcd": ("SAN Brocade", "san", [("switch", "Switch"), ("port", "Port")]),
}
#: the measures NG lists per grain: (key, label)
METRICS = {("fortigate", "managedap"): [("radio_retries_out", "Radio Retries")]}
ESXI = {"hw_numCpuCores": 40, "host_memorySize_gb": 256}


class LabWorld(World):
    """NG of the lab for these words: its labels, and the objects its items door counts and lists."""

    def __init__(self) -> None:
        super().__init__()
        self.connections = []
        self.items = [item(f"AP-DC1-0{n}", "fortigate", "managedap", "lan") for n in (1, 2, 3)]
        self.items += [item("FGT-DC1-01", "fortigate", "device", "lan")]
        self.items += [item(f"esxi-0{n}.production.lab.local", "vmware", "esxi", attrs=ESXI) for n in (1, 2, 3)]
        self.items += [item(f"app-vm-{n:02}", "vmware", "vm", parent="esxi-02.production.lab.local")
                       for n in range(1, 11)]
        self.items += [item("SRV-R740-01", "didrac", "system", "serversp")]
        self.items += [item("SC-01", "compellent", "device", "storage")]
        self.items += [item(name, "commvault", "storagepool", "backup")
                       for name in ("Archive-Pool", "Primary-Pool", "Secondary-Pool", "Cloud-Tier-Pool")]
        self.items += [item("COMMVAULT_PROD", "storeonce", "cat", "storage")]
        self.items += [item(name, "veeambr", "repository", "backup")
                       for name in ("Default Backup Repository", "Primary-Repo", "Offsite-Repo", "Archive-Repo")]
        self.items += [item(name, "veeambr", "job", "backup") for name in ("Daily-VM-Backup", "Weekly-SQL-Backup")]
        # names a shortened kind could swallow: a Solaris pool named datapool beside EMC Datadomain's pool, a Morpheus
        # filesystem named morpheus-data beside its datastores (review of 5 Oct)
        self.items += [item("dd-pool-01", "datadomain", "pool", "storage"), item("datapool", "solaris", "pool"),
                       item("morpheus-data", "morpheus", "filesystem")]
        self.items += [item(name, "morpheus", "datastore") for name in ("ds-local-01", "ds-nfs-02")]
        # a FortiSwitch whose ports are its kind physical, labelled Port; kind port is SAN Brocade's (network-1161)
        self.items += [item("FSW-DC1-01", "fortiswitch", "device", "lan")]
        self.items += [item(f"port{n}", "fortiswitch", "physical", "lan", parent="FSW-DC1-01") for n in (1, 2, 3)]
        self.items += [item("sw-san-01", "sanbrcd", "switch", "san")]
        self.items += [item(f"fc{n}", "sanbrcd", "port", "san", parent="sw-san-01") for n in (1, 2)]
        # three VMware clusters named Production, one under each vCenter
        self.items += [{**item(f"cl-prod-{n}", "vmware", "cluster", parent=f"SIM - vmware - {n}"), "label": "Production"}
                       for n in (1, 2, 3)]
        self.add("GET", "architecture/classes",
                 response=[{"class": key, "label": label, "active": True} for key, label in CLASSES.items()])
        for class_ in CLASSES:
            self.add("GET", f"architecture/class/{class_}/hw_types",
                     response=[{"hw_type": platform, "label": name} for platform, (name, owner, _kinds)
                               in PLATFORMS.items() if owner == class_])
        for platform, (_name, class_, kinds) in PLATFORMS.items():
            base = f"architecture/class/{class_}/hw_type/{platform}"
            self.add("GET", f"{base}/subsystems", response=[{"subsystem": key, "label": label} for key, label in kinds])
            for kind, _label in kinds:
                path = f"{base}/subsystem/{kind}"
                keys = sorted({key for row in self.items if (row["hw_type"], row["subsystem"]) == (platform, kind)
                               for key in row["configuration"]})
                props = [{"property_name": key, "label": key, "type": "number", "unit": None} for key in keys]
                self.add("GET", f"{path}/properties", params={"typed": "true"}, response=props)
                self.add("GET", f"{path}/properties", response=props)
                self.add("GET", f"{path}/metrics", response=[{"metric": key, "label": label, "unit": "count"}
                                                             for key, label in METRICS.get((platform, kind), [])])
                for suffix in ("charts", "metrics/withheld"):
                    self.add("GET", f"{path}/{suffix}", error={"status": 404})
        self.add("GET", "exporter/v1/props/vmware/esxi", response=[
            {"property_name": "hw_numCpuCores", "label": "Cores", "type": "number", "unit": None},
            {"property_name": "host_memorySize_gb", "label": "Memory total", "type": "number", "unit": "gibibytes"}])

    def children(self, item_id: str, kind: str) -> "LabWorld":
        """NG's children of one object of one kind."""
        rows = [{**row, "depth": 1, "is_root": False} for row in self.items
                if row["parent_id"] == item_id and row["subsystem"] == kind]
        self.add("GET", f"architecture/relations/{item_id}", params={"direction": "children", "kind": kind},
                 response={"item": {"item_id": item_id}, "direction": "children", "items": rows, "items_dropped": 0})
        return self

    def counted(self) -> list[dict[str, Any]]:
        """The subjects NG was asked to count, in order."""
        return [body["subject"] for method, path, body in self.requests
                if method == "POST" and path == "architecture/items" and body.get("count")]

    def searched(self) -> list[dict[str, Any]]:
        return [payload for method, path, payload in self.requests if path == "architecture/search"]


@pytest.fixture
def fake_ng() -> LabWorld:
    return LabWorld()


@pytest.fixture(autouse=True)
def metadata_cache(clock):
    """NG's metadata of one test, on its clock; the process cache is left alone."""
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture
def tools(world) -> Registry:
    """The real tools of the replayed turns."""
    registry = Registry()
    for name, fn in (("search_objects", identity.search_objects), ("list_objects", identity.list_objects),
                     ("platforms", identity.platforms), ("capabilities", identity.capabilities),
                     ("relations", relations.relations), ("read_properties", measure.read_properties)):
        registry.tool(name)(fn)
    world.registry = registry
    return registry


@pytest.fixture
def ask(runtime, tools) -> Callable[..., tuple[dict[str, Any], ScriptedAdapter]]:
    """One turn with a scripted model over the real tools, as the chat runs it."""
    counter = {"n": 0}

    def call(message: str, steps: list[Any]):
        counter["n"] += 1
        adapter = ScriptedAdapter(steps, language="en")
        request = ask_request(message, credentials=credentials(model=turn_world.model_config()),
                              turn_token=f"turn-{counter['n']}")
        answer = run_turn(request, runtime, adapter_factory=lambda choice: adapter, registry=tools, environ={})
        assert not schemas.errors(answer, "message"), schemas.errors(answer, "message")
        return answer, adapter

    return call


def replies(adapter: ScriptedAdapter) -> list[dict[str, Any]]:
    """What the tools answered in the turn, oldest first, as the model read it last."""
    return [json.loads(one["content"]) for one in adapter.requests[-1]["messages"] if one.get("role") == "tool"]


def said(message: dict[str, Any]) -> str:
    """Everything the answer says to the person."""
    return " ".join([str(block.get("fallback_text") or "") for block in message["blocks"]]
                    + [claim["text"] for claim in message["claims"]])


def passed(message: dict[str, Any], kind: str) -> list[dict[str, Any]]:
    return [one for one in message["claims"] if one["kind"] == kind and one["verification"]["passed"]]
