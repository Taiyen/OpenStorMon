"""A lab-like stand-in for the V6-STEER-FILTERS turns: VMware VMs that keep their CPU reservation as NG's property
Reserved_MHz ('Reserved'), and LAN Cisco devices that keep their uptime as up_time ('Days up'), with NG's own keys and
labels (Virtualization.ts, Lan.ts). `run(tool, args)` calls a tool through the registry; `chat(sentence, steps)`
replays a whole turn with the scripted model."""

from __future__ import annotations

from copy import deepcopy
from typing import Any

import pytest

from pyxbotagent.adapters.scripted import ScriptedAdapter
from pyxbotagent.agent.runner import run_turn
from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.core import schemas
from pyxbotagent.testing import StaticCatalog, ask_request, credentials, tool_ctx, turn_world
from pyxbotagent.tools import identity
from pyxbotagent.tools import measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.registry import call_tool
from tools.offline_pilot import World, item

VM = "architecture/class/virtualization/hw_type/vmware/subsystem/vm"
DEVICE = "architecture/class/lan/hw_type/lancisco/subsystem/device"
VM_METRICS = [
    {"metric": "cpu_usage", "label": "CPU usage", "shortcut": "%", "unit": "percent"},
    {"metric": "cpu_ready", "label": "CPU ready", "shortcut": "%", "unit": "percent"},
    {"metric": "memory_active", "label": "Active memory", "shortcut": "B", "unit": "bytes"},
]
VM_PROPERTIES = [
    {"property_name": "vCPU", "label": "vCPU", "type": "number", "unit": None},
    {"property_name": "Reserved_MHz", "label": "Reserved", "type": "number", "unit": "hertz"},
    {"property_name": "Limit_MHz", "label": "Limit", "type": "number", "unit": "hertz"},
    {"property_name": "powerState", "label": "Power state", "type": "text", "unit": None},
]
DEVICE_METRICS = [{"metric": "cpu_usage", "label": "CPU usage", "shortcut": "%", "unit": "percent"}]
DEVICE_PROPERTIES = [
    {"property_name": "up_time", "label": "Days up", "type": "number", "unit": None},
    {"property_name": "serial", "label": "Serial", "type": "text", "unit": None},
    {"property_name": "stackport1_status", "label": "Stack Port 1 status", "type": "text", "unit": None},
    {"property_name": "fan1_state", "label": "Fan1 state", "type": "text", "unit": None},
]
#: The CPU each VM has reserved (MHz), as NG keeps it.
RESERVED = (1000, 0, 500, 0)


class Lab(World):
    """The metadata above, the VMs with their reservations, and NG's answers to a listing with conditions."""

    def __init__(self) -> None:
        super().__init__()
        self.items = [item(f"vm-{n}", "vmware", "vm", attrs={"Reserved_MHz": mhz, "vCPU": 2})
                      for n, mhz in enumerate(RESERVED)]
        self.items.append(item("sw-1", "lancisco", "device", class_="lan", attrs={"up_time": 12, "serial": "S1"}))
        self.add("GET", "architecture/classes", response=[{"class": "virtualization", "label": "Server", "active": True},
                                                          {"class": "lan", "label": "LAN", "active": True}])
        self.add("GET", "architecture/class/virtualization/hw_types", response=[{"hw_type": "vmware",
                                                                                 "label": "VMware"}])
        self.add("GET", "architecture/class/lan/hw_types", response=[{"hw_type": "lancisco", "label": "LAN Cisco"}])
        self.add("GET", "architecture/class/virtualization/hw_type/vmware/subsystems",
                 response=[{"subsystem": "vm", "label": "VM"}])
        self.add("GET", "architecture/class/lan/hw_type/lancisco/subsystems",
                 response=[{"subsystem": "device", "label": "Device"}])
        for path, metrics, properties in ((VM, VM_METRICS, VM_PROPERTIES),
                                          (DEVICE, DEVICE_METRICS, DEVICE_PROPERTIES)):
            self.add("GET", f"{path}/metrics", response=metrics)
            self.add("GET", f"{path}/properties", params={"typed": "true"}, response=properties)
            self.add("GET", f"{path}/properties", response=properties)
            for suffix in ("charts", "metrics/withheld"):
                self.add("GET", f"{path}/{suffix}", error={"status": 404})
        self.add("GET", "exporter/v1/props/vmware/vm", response=VM_PROPERTIES)

    def _play(self, method, path, payload):
        if method == "POST" and path == "architecture/items" and isinstance(payload, dict) and payload.get("conditions"):
            self.requests.append((method, path, deepcopy(payload)))
            subject = payload.get("subject") or {}
            found = [row for row in self.items if row["subsystem"] == subject.get("subsystem")
                     and all(_passes(row["configuration"].get(one["key"]), one) for one in payload["conditions"])]
            if payload.get("count"):
                return {"count": len(found)}
            return {"count": len(found), "items": found, "page": payload.get("page", 1),
                    "limit": payload.get("limit", 1000)}
        return super()._play(method, path, payload)


def _passes(value: Any, condition: dict[str, Any]) -> bool:
    if not isinstance(value, (int, float)):
        return False
    return {"gt": value > condition["value"], "eq": value == condition["value"]}.get(condition["op"], False)


@pytest.fixture(autouse=True)
def metadata_cache(clock) -> NgMetadataCache:
    # a cache of its own per test, so the process-wide cache is left alone
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture
def lab() -> Lab:
    return Lab()


@pytest.fixture
def run(ctx, store, lab, clock):
    def call(name: str, args: dict[str, Any], *, sentence: str | None = None):
        outcome = call_tool(name, tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(), clock=clock), store,
                            lab, args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        return outcome

    return call


@pytest.fixture
def chat(runtime, lab):
    def turn(sentence: str, steps: list[Any]):
        runtime.ng_factory = lambda _ctx, _credentials: lab
        model = ScriptedAdapter(steps, language="en")
        message = run_turn(ask_request(sentence, credentials=credentials(model=turn_world.model_config())), runtime,
                           adapter_factory=lambda _choice: model, environ={})
        return message, model

    return turn
