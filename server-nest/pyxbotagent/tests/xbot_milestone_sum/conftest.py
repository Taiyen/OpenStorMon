"""Twelve made-up ESXi hosts with NG's ESXi definitions, the tools through the registry and a scripted model."""

from __future__ import annotations

import json
from typing import Any, Callable

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.agent.runner import run_turn
from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.catalog.catalog import load_catalog
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.testing import ask_request, credentials, tool_ctx, turn_world
from pyxbotagent.testing.fake_ng import normalize_path
from pyxbotagent.tools import identity, measure
from pyxbotagent.tools.registry import REGISTRY, Registry, call_tool

GIB = 1024 ** 3
HZ = 96_000_000_000
ESXI = {"platform": "vmware", "kind": "esxi"}
SCOPE = {"scope": ESXI}
VM = {"platform": "vmware", "kind": "vm"}
CLASSES = [{"class": "virtualization", "label": "Server", "active": True}]
PLATFORMS = [{"hw_type": "vmware", "label": "VMware"}]
KINDS = [{"subsystem": "vcenter", "label": "vCenter"}, {"subsystem": "esxi", "label": "ESXi"},
         {"subsystem": "vm", "label": "VM"}]
GRAIN_PATH = "architecture/class/virtualization/hw_type/vmware/subsystem/{kind}/{what}"
CONFIGURATION = "exporter/configuration"
AGGREGATE = "exporter/timeseries/aggregate"
#: NG's ESXi configuration dictionary as its typed door sends it: key, label, unit.
ESXI_PROPERTIES = [
    ("vcente_name", "vCenter", None), ("cluste_name", "Cluster", None), ("host_ghz", "CPU total", "hertz"),
    ("overallCpuUsage_ghz", "CPU used", "hertz"), ("host_memorySize_gb", "Memory total", "bytes"),
    ("overallMemoryUsage_gb", "Memory used", "bytes"), ("hw_numCpuCores", "Cores", None),
    ("hw_numCpuThreads", "Threads", None), ("sw_fullName", "Version", None), ("esxi_uptime_days", "Uptime", "days"),
    ("hw_vendor", "Vendor", None), ("hw_model", "Model", None), ("hw_cpuModel", "Processor", None),
    ("config_status", "Config Status", None), ("overall_status", "Overall Status", None), ("serial", "Serial", None)]
#: NG's ESXi metrics as its metric door lists them: key, label, unit, shortcut, fuller name.
ESXI_METRICS = [
    ("memory_active", "Active", "bytes", "B", "Memory Active"), ("memory_baloon", "Baloon", "bytes", "B",
                                                                   "Memory Baloon"),
    ("memory_granted", "Granted", "bytes", "B", "Memory Granted"), ("host_hz", "Host", "hertz", "Hz", "CPU Host"),
    ("memory_host_size", "Host Size", "bytes", "B", "Memory Host Size"),
    ("network_received", "In", "bytes_per_second", "B/s", "LAN In"),
    ("network_transmitted", "Out", "bytes_per_second", "B/s", "LAN Out"),
    ("disk_read", "Read", "bytes_per_second", "B/s", "Data Read"), ("cpu_alloc", "Total", "hertz", "Hz", "CPU Total"),
    ("cpu_total_cores", "Total", "cpu_core", "CPU core", "Total"),
    ("cpu_utilization_percent", "Usage", "percent", "%", "CPU %"), ("cpu_usage", "Usage", "hertz", "Hz", "CPU Hz"),
    ("power_usage", "Usage", "watt", "W", "Power Usage"),
    ("cpu_utilization_cores", "Usage", "cpu_core", "CPU core", "Usage"),
    ("cpu_utilization_percent_max", "Usage (Peak)", "percent", "%", "CPU % (Peak)"),
    ("cpu_usage_max", "Usage (Peak)", "hertz", "Hz", "CPU (Peak)"),
    ("disk_write", "Write", "bytes_per_second", "B/s", "Data Write")]
#: NG's VMware VM dictionary, the part a vCPU or memory question reads.
VM_PROPERTIES = [("ip_address", "IP Address", None), ("vCPU", "vCPU", None), ("Reserved_MHz", "Reserved", "hertz"),
                 ("Memory_size", "Memory", "bytes"), ("Provisioned_Space_GB", "Disk Provisioned", "bytes"),
                 ("powerState", "Power State", None)]
#: What every host carries: key -> (value per host, unit).
EACH = {"hw_numCpuCores": (40, None), "hw_numCpuThreads": (80, None), "host_memorySize_gb": (256 * GIB, "bytes"),
        "host_ghz": (HZ, "hertz"), "overallCpuUsage_ghz": (20_000_000_000, "hertz"), "esxi_uptime_days": (30, "days"),
        "overallMemoryUsage_gb": (100 * GIB, "bytes")}
#: What every host's newest sample of a metric is.
SAMPLES = {"cpu_total_cores": (40.0, "cpu_core", "CPU core"), "cpu_utilization_cores": (6.5, "cpu_core", "CPU core")}
VCENTERS = [("SIM - vmware", 6), ("SIM - vmware - 2", 3), ("SIM - vmware - 3", 3)]


def esxi_hosts() -> list[dict[str, Any]]:
    """The twelve ESXi objects: esxi-01 to -03 stand under each of the three vCenters, as the lab's clones do."""
    return [{"item_id": f"vmware_vc{number}_esxi_host-{index}", "label": f"esxi-0{index}.production.lab.local",
             "parent": vcenter}
            for number, (vcenter, count) in enumerate(VCENTERS) for index in range(1, count + 1)]


def vms(count: int = 5) -> list[dict[str, Any]]:
    return [{"item_id": f"vmware_vm-{index}", "label": f"vm-app-{index:02d}", "parent": "SIM - vmware"}
            for index in range(1, count + 1)]


def _typed(value: Any, label: str, unit: str | None) -> dict[str, Any]:
    if value is None:
        return {"raw": None, "value": None, "unit": unit, "type": "number", "label": label}
    kind = "number" if isinstance(value, (int, float)) else "text"
    return {"raw": str(value), "value": value, "unit": unit, "type": kind, "label": label}


class Estate:
    """What NG answers in one test."""

    def __init__(self, fake_ng) -> None:
        self.ng = fake_ng
        self.samples: dict[str, dict[str, float | None]] = {}

    def labels(self) -> "Estate":
        self.ng.add("GET", "architecture/classes", response=CLASSES)
        self.ng.add("GET", "architecture/class/virtualization/hw_types", response=PLATFORMS)
        self.ng.add("GET", "architecture/class/virtualization/hw_type/vmware/subsystems", response=KINDS)
        return self

    def dictionary(self, kind: str, properties: list[tuple[str, str, str | None]],
                   metrics: list[tuple[str, str, str, str, str]] = ()) -> "Estate":
        """NG's definitions of a kind at its typed door, its list door and its metric door."""
        self.ng.add("GET", GRAIN_PATH.format(kind=kind, what="properties"), params={"typed": "true"},
                    response=[{"property_name": key, "label": label, "type": None, "unit": unit}
                              for key, label, unit in properties])
        self.ng.add("GET", measure.property_definitions_path("vmware", kind),
                    response=[{"property_name": key, "label": label} for key, label, _unit in properties])
        self.ng.add("GET", GRAIN_PATH.format(kind=kind, what="metrics"),
                    response=[{"metric": key, "label": label, "unit": unit, "shortcut": shortcut,
                               "long_label": fuller} for key, label, unit, shortcut, fuller in metrics])
        return self

    def esxi(self, *, without: dict[str, list[str]] | None = None) -> "Estate":
        """The ESXi dictionary and every host's configuration; `without` leaves a key out on some hosts."""
        self.dictionary("esxi", ESXI_PROPERTIES, ESXI_METRICS)
        labels = {key: label for key, label, _unit in ESXI_PROPERTIES}
        for key, (each, unit) in EACH.items():
            left = set((without or {}).get(key, []))
            self.configuration(key, labels[key], unit, {host["item_id"]: each for host in esxi_hosts()
                                                        if host["item_id"] not in left})
        return self

    def configuration(self, name: str, label: str, unit: str | None, values: dict[str, Any], *, kind: str = "esxi",
                      hosts: list[dict[str, Any]] | None = None) -> "Estate":
        rows = [{"item_id": host["item_id"], "label": host["label"], "hw_type": "vmware", "subsystem": kind,
                 "parent": host["parent"],
                 "configuration": {name: _typed(values[host["item_id"]], label, unit)} if host["item_id"] in values
                 else {}}
                for host in hosts or esxi_hosts()]
        for subject in ({"subsystem": kind, "hw_type": "vmware"},
                        {"subsystem": kind, "hw_type": "vmware", "class": "virtualization"}):
            self.ng.add("POST", CONFIGURATION, body={"subject": subject, "typed": True, "properties": [name]},
                        response=rows)
        return self


class SamplingNg:
    """Answers NG's aggregate door from the newest samples of SAMPLES, whatever window the read asks for."""

    def __init__(self, inner) -> None:
        self.inner = inner

    def answer(self, body: dict[str, Any]) -> dict[str, Any]:
        [key] = body["metric"]
        each, unit, shortcut = SAMPLES[key]
        items = [{"item_id": host["item_id"], "label": host["label"], "hw_type": "vmware", "subsystem": "esxi",
                  "parent": host["parent"], "contributed_key": key, "unit": unit, "unit_shortcut": shortcut,
                  "value": each, "time": body.get("end")} for host in esxi_hosts()]
        start, end = int(body.get("start") or 0) // 1000, int(body.get("end") or 0) // 1000
        out = {"metadata": {"total": len(items), "returned": len(items), "interval": 1, "metric": [key],
                            "coverage": [{"platform": "vmware", "key": key, "items_count": len(items)}],
                            "windows": [{"label": "custom", "start": start, "end": end}]},
               "items": items}
        if body.get("set_aggregate") in ("sum", "avg", "min", "max"):
            value = each * len(items) if body["set_aggregate"] == "sum" else each
            out["set"] = {"label": "esxi", "value": value, "unit": unit, "unit_shortcut": shortcut,
                          "items_count": len(items), "items_dropped": {"acl": 0, "no_data": 0}}
        return out


@pytest.fixture
def fake_ng(fake_ng):
    """The shared test NG, with the aggregate door answered from SAMPLES."""
    sampling = SamplingNg(fake_ng)
    played = fake_ng._play

    def play(method, path, payload):
        if method == "POST" and normalize_path(path) == AGGREGATE and isinstance(payload, dict):
            fake_ng.requests.append((method, AGGREGATE, payload))
            return json.loads(json.dumps(sampling.answer(payload)))
        return played(method, path, payload)

    fake_ng._play = play
    return fake_ng


@pytest.fixture(scope="session")
def signed_catalog():
    return load_catalog(None)


@pytest.fixture
def agent_catalog(signed_catalog):
    return signed_catalog


@pytest.fixture
def estate(fake_ng) -> Estate:
    return Estate(fake_ng)


@pytest.fixture
def labelled(fake_ng, clock, ctx, estate, signed_catalog):
    """NG's labels read once into a metadata cache of this test only, as a turn's first tool leaves it."""
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    estate.labels()
    identity.ng_metadata(tool_ctx(call=ctx, catalog=signed_catalog, clock=clock), fake_ng).all_kinds()
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture
def tools() -> Registry:
    """The read tools as the service registers them, so every call is checked against the public schema."""
    registry = Registry()
    for name in ("capabilities", "read_properties", "read_metrics"):
        spec = REGISTRY.get(name)
        assert spec is not None
        registry.tool(name)(spec.fn)
    return registry


@pytest.fixture
def ask(runtime, tools, labelled) -> Callable[..., tuple[dict[str, Any], ScriptedAdapter]]:
    """One turn of the same thread with a scripted model: ask(message, steps) -> (Message, model)."""
    counter = {"n": 0}

    def run(message: str, steps: list[Any]):
        counter["n"] += 1
        adapter = ScriptedAdapter(steps, language="en")
        request = ask_request(message, credentials=credentials(model=turn_world.model_config()),
                              turn_token=f"turn-{counter['n']}")
        answer = run_turn(request, runtime, adapter_factory=lambda choice: adapter, registry=tools, environ={})
        return answer, adapter

    return run


class Bench:
    """Schema-checked tool calls and the composed answer with an ask, without a model."""

    def __init__(self, store, ctx, clock, fake_ng, catalog) -> None:
        self.store, self.ctx, self.clock, self.ng, self.catalog = store, ctx, clock, fake_ng, catalog
        self.fresh: set[str] = set()

    def run(self, name: str, args: dict[str, Any], *, sentence: str | None = None):
        outcome = call_tool(name, tool_ctx(call=self.ctx, sentence=sentence, catalog=self.catalog,
                                           clock=self.clock), self.store, self.ng, args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        if outcome.answer is not None and outcome.answer.refs_out.result_ref:
            self.fresh.add(outcome.answer.refs_out.result_ref)
        return outcome

    def env(self, asked: list[dict[str, Any]] | None = None) -> ComposeEnv:
        return ComposeEnv(ctx=self.ctx, store=self.store, ng=self.ng, clock=self.clock, turn_seq=1,
                          catalog=self.catalog, fresh_results=set(self.fresh), asked=asked)

    def compose(self, *drafts: dict[str, Any], asked: list[dict[str, Any]] | None = None):
        env = self.env(asked)
        composed = compose_answer(list(drafts), env)
        message = build_message(composed, thread_id=self.ctx.thread_id, turn_seq=1, created_at=self.clock(),
                                trace=[], usage=None, turn_ms=0)
        assert not schemas.errors(message, "message"), schemas.errors(message, "message")
        return composed, env, message


@pytest.fixture
def bench(store, ctx, clock, fake_ng, signed_catalog, labelled) -> Bench:
    return Bench(store, ctx, clock, fake_ng, signed_catalog)
