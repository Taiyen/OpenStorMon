"""Made-up ESXi hosts and storage pools, whole turns of one thread with the real tools and a scripted model."""

from __future__ import annotations

import json
from typing import Any, Callable

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import default_registry, run_turn
from pyxbotagent.agent.translation import SAY_TOOL
from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.catalog.catalog import load_catalog
from pyxbotagent.core import schemas
from pyxbotagent.core.config import Config
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, ask_request, credentials, tool_ctx, turn_world
from pyxbotagent.testing.fake_ng import normalize_path
from pyxbotagent.tools import identity, measure
from pyxbotagent.tools.companions import TIE_LOOK
from pyxbotagent.tools.measure import AGGREGATE_PATH
from pyxbotagent.testing.ng_rows import root_parent

GIB = 1024 ** 3
TIB = 1024 ** 4
ESXI = {"platform": "vmware", "kind": "esxi"}
SCOPE = {"scope": ESXI}
CONFIGURATION = "exporter/configuration"
GRAIN_PATH = "architecture/class/virtualization/hw_type/vmware/subsystem/{kind}/{what}"
#: Key, label and unit of the ESXi configuration NG's typed door sends.
ESXI_PROPERTIES = [
    ("vcente_name", "vCenter", None), ("cluste_name", "Cluster", None), ("host_ghz", "CPU total", "hertz"),
    ("overallCpuUsage_ghz", "CPU used", "hertz"), ("host_memorySize_gb", "Memory total", "bytes"),
    ("overallMemoryUsage_gb", "Memory used", "bytes"), ("hw_numCpuCores", "Cores", None),
    ("hw_numCpuThreads", "Threads", None), ("sw_fullName", "Version", None), ("hw_cpuModel", "Processor", None)]
#: Key, label, unit, shortcut and fuller name of the ESXi metrics NG's metric door lists.
ESXI_METRICS = [("host_hz", "Host", "hertz", "Hz", "CPU Host"), ("cpu_alloc", "Total", "hertz", "Hz", "CPU Total"),
                ("cpu_total_cores", "Total", "cpu_core", "CPU core", "Total"),
                ("cpu_utilization_percent", "Usage", "percent", "%", "CPU %")]
#: What every host carries: key -> (value per host, unit).
EACH = {"hw_numCpuCores": (40, None), "hw_numCpuThreads": (80, None), "host_memorySize_gb": (256 * GIB, "bytes")}
SAMPLES = {"cpu_total_cores": (40.0, "cpu_core", "CPU core")}
VCENTERS = [("SIM - vmware", 6), ("SIM - vmware - 2", 3), ("SIM - vmware - 3", 3)]

LATEST = {"kind": "latest"}
POOLS = {"class": "storage", "kind": "pool"}
CAPACITY = {"metric_family": "capacity_total", "unit": "bytes"}
START = SAMPLE_NOW_MS - 3_600_000
POOL_PLATFORMS = [{"hw_type": "datadomain", "label": "Data Domain"}, {"hw_type": "netapp", "label": "NetApp"}]
#: Nine pools on two platforms, largest first: item, name, platform, total capacity in bytes.
CAPACITIES = [("dd-pool0", "pool0", "datadomain", 1024 * TIB), ("dd-fb", "fb-prod-01", "datadomain", 698.5 * TIB),
              ("na-data", "DATA", "netapp", 480 * TIB), ("na-nlsas", "pool_nlsas_01", "netapp", 320 * TIB),
              ("na-sas", "pool_sas_01", "netapp", 160 * TIB), ("dd-pool1", "pool1", "datadomain", 96 * TIB),
              ("na-ssd", "aggr0_ssd", "netapp", 12 * TIB), ("dd-pool2", "pool2", "datadomain", 4 * TIB),
              ("na-small", "aggr1_ssd", "netapp", 202 * GIB)]


def esxi_hosts() -> list[dict[str, Any]]:
    return [{"item_id": f"vmware_vc{number}_esxi_host-{index}", "label": f"esxi-0{index}.production.lab.local",
             "parent": vcenter}
            for number, (vcenter, count) in enumerate(VCENTERS) for index in range(1, count + 1)]


def _typed(value: Any, label: str, unit: str | None) -> dict[str, Any]:
    kind = "number" if isinstance(value, (int, float)) else "text"
    return {"raw": str(value), "value": value, "unit": unit, "type": kind, "label": label}


class Esxi:
    """NG's ESXi definitions, every host's configuration and the access check of a held set."""

    def __init__(self, ng) -> None:
        self.ng = ng

    def labels(self) -> "Esxi":
        self.ng.add("GET", "architecture/classes", response=[{"class": "virtualization", "label": "Server",
                                                              "active": True}])
        self.ng.add("GET", "architecture/class/virtualization/hw_types",
                    response=[{"hw_type": "vmware", "label": "VMware"}])
        self.ng.add("GET", "architecture/class/virtualization/hw_type/vmware/subsystems",
                    response=[{"subsystem": "vcenter", "label": "vCenter"}, {"subsystem": "esxi", "label": "ESXi"}])
        return self

    def estate(self) -> "Esxi":
        self.ng.add("GET", GRAIN_PATH.format(kind="esxi", what="properties"), params={"typed": "true"},
                    response=[{"property_name": key, "label": label, "type": None, "unit": unit}
                              for key, label, unit in ESXI_PROPERTIES])
        self.ng.add("GET", measure.property_definitions_path("vmware", "esxi"),
                    response=[{"property_name": key, "label": label} for key, label, _unit in ESXI_PROPERTIES])
        self.ng.add("GET", GRAIN_PATH.format(kind="esxi", what="metrics"),
                    response=[{"metric": key, "label": label, "unit": unit, "shortcut": shortcut,
                               "long_label": fuller} for key, label, unit, shortcut, fuller in ESXI_METRICS])
        labels = {key: label for key, label, _unit in ESXI_PROPERTIES}
        hosts = esxi_hosts()
        for key, (each, unit) in EACH.items():
            self.configuration([key], {key: (labels[key], unit, each)})
        self.configuration([], {})
        # every property at once, as a read naming none asks for them
        self.configuration([key for key, _label, _unit in ESXI_PROPERTIES],
                           {key: (labels[key], unit, each) for key, (each, unit) in EACH.items()})
        uuids = [host["item_id"] for host in hosts]
        for properties in [[key] for key in EACH] + [[]]:
            self.ng.add("POST", CONFIGURATION, body={"uuids": uuids, "typed": True, "properties": properties},
                        response=self._rows({key: (labels[key], EACH[key][1], EACH[key][0]) for key in properties}))
        # the stored keys of the first hosts, read once when no host returned an asked key
        self.ng.add("POST", CONFIGURATION, body={"uuids": uuids[:5], "typed": True},
                    response=self._rows({key: (labels[key], unit, each) for key, (each, unit) in EACH.items()})[:5])
        return self

    def _rows(self, cells: dict[str, tuple[str, str | None, Any]]) -> list[dict[str, Any]]:
        return [{"item_id": host["item_id"], "label": host["label"], "hw_type": "vmware", "subsystem": "esxi",
                 "parent": host["parent"],
                 "configuration": {key: _typed(value, label, unit) for key, (label, unit, value) in cells.items()}}
                for host in esxi_hosts()]

    def configuration(self, properties: list[str], cells: dict[str, tuple[str, str | None, Any]]) -> None:
        for subject in ({"subsystem": "esxi", "hw_type": "vmware"},
                        {"subsystem": "esxi", "hw_type": "vmware", "class": "virtualization"}):
            self.ng.add("POST", CONFIGURATION, body={"subject": subject, "typed": True, "properties": properties},
                        response=self._rows(cells))


def _pool(item_id: str, name: str, platform: str, total: float) -> dict[str, Any]:
    return {"item_id": item_id, "label": name, "hw_type": platform, "subsystem": "pool",
            **root_parent(f"SIM - {platform}", f"SIM - {platform}"), "contributed_key": "capacity_total",
            "unit": "bytes",
            "unit_shortcut": "B", "value": total}


def _aggregate(items: list[dict[str, Any]], whole: list[dict[str, Any]], sampled: bool = False) -> dict[str, Any]:
    coverage: dict[str, int] = {}
    for one in whole:
        coverage[one["hw_type"]] = coverage.get(one["hw_type"], 0) + 1
    return {"metadata": {"total": len(whole), "returned": len(items), "interval": 1,
                         "coverage": [{"platform": platform, "key": "capacity_total", "items_count": count}
                                      for platform, count in coverage.items()],
                         "windows": [{"label": "custom", "start": START // 1000, "end": SAMPLE_NOW_MS // 1000}]},
            "items": [{**one, "timeseries": {"2026-09-24T07:55:00.000Z": one["value"]}} if sampled else one
                      for one in items]}


class Pools:
    """NG's pool definitions and their newest total capacity as each read asks for it."""

    def __init__(self, ng) -> None:
        self.ng = ng
        self.pools = [_pool(*one) for one in CAPACITIES]
        ng.add("GET", "architecture/classes", response=[{"class": "storage", "label": "Storage", "active": True}])
        ng.add("GET", "architecture/class/storage/hw_types", response=POOL_PLATFORMS)
        for platform in ("datadomain", "netapp"):
            grain = f"architecture/class/storage/hw_type/{platform}"
            ng.add("GET", f"{grain}/subsystems", response=[{"subsystem": "pool", "label": "Pool"}])
            ng.add("GET", f"{grain}/subsystem/pool/metrics",
                   response=[{"metric": "capacity_total", "label": "Total", "family": "capacity_total",
                              "shortcut": "B", "unit": "bytes", "grain_default": True}])
            ng.add("GET", f"{grain}/subsystem/pool/properties", params={"typed": True}, response=[])

    def more(self, count: int) -> "Pools":
        """More mid-sized pools, so a listing of all of them is longer than one table shows."""
        self.pools += [_pool(f"na-mid-{at}", f"pool_mid_{at:02d}", "netapp", (at + 1) * TIB) for at in range(count)]
        self.pools.sort(key=lambda one: -one["value"])
        return self

    def newest(self, ordering: dict[str, Any] | None = None) -> list[dict[str, Any]]:
        """One read of the newest totals of every pool, ordered and cut as asked; answers the rows it keeps."""
        body: dict[str, Any] = {"values": "last", **CAPACITY, "scope": POOLS, "start": START, "end": SAMPLE_NOW_MS}
        items = self.pools
        if ordering is not None:
            items = sorted(items, key=lambda one: one["value"], reverse=ordering["direction"] == "desc")
            items = items[:ordering["limit"] + TIE_LOOK]
            body["ordering"] = {"direction": ordering["direction"], "limit": ordering["limit"] + TIE_LOOK}
        self.ng.add("POST", AGGREGATE_PATH, body=body, response=_aggregate(items, self.pools))
        cut = items[:ordering["limit"]] if ordering is not None else items
        for shown in (items, cut):
            self.ng.add("POST", CONFIGURATION,
                        body={"uuids": [one["item_id"] for one in shown], "typed": True, "properties": []},
                        response=[{key: one[key] for key in ("item_id", "label", "hw_type", "subsystem")}
                                  | {"configuration": {}} for one in shown])
        self.ng.add("POST", AGGREGATE_PATH, body={"uuids": [one["item_id"] for one in cut],
                                                  "metric": ["capacity_total"], "values": "last",
                                                  "start": START, "end": SAMPLE_NOW_MS},
                    response=_aggregate(cut, cut, sampled=True))
        return cut


def _sampled(body: dict[str, Any]) -> dict[str, Any] | None:
    """NG's aggregate door over the hosts' newest samples, for a metric of SAMPLES only."""
    metric = body.get("metric")
    if not isinstance(metric, list) or len(metric) != 1 or metric[0] not in SAMPLES:
        return None
    each, unit, shortcut = SAMPLES[metric[0]]
    items = [{"item_id": host["item_id"], "label": host["label"], "hw_type": "vmware", "subsystem": "esxi",
              "parent": host["parent"], "contributed_key": metric[0], "unit": unit, "unit_shortcut": shortcut,
              "value": each, "time": body.get("end")} for host in esxi_hosts()]
    start, end = int(body.get("start") or 0) // 1000, int(body.get("end") or 0) // 1000
    out = {"metadata": {"total": len(items), "returned": len(items), "interval": 1, "metric": metric,
                        "coverage": [{"platform": "vmware", "key": metric[0], "items_count": len(items)}],
                        "windows": [{"label": "custom", "start": start, "end": end}]},
           "items": items}
    if body.get("set_aggregate") == "sum":
        out["set"] = {"label": "esxi", "value": each * len(items), "unit": unit, "unit_shortcut": shortcut,
                      "items_count": len(items), "items_dropped": {"acl": 0, "no_data": 0}}
    return out


@pytest.fixture
def fake_ng(fake_ng):
    played = fake_ng._play

    def play(method, path, payload):
        if method == "POST" and normalize_path(path) == AGGREGATE_PATH and isinstance(payload, dict):
            answer = _sampled(payload)
            if answer is not None:
                fake_ng.requests.append((method, AGGREGATE_PATH, payload))
                return json.loads(json.dumps(answer))
        return played(method, path, payload)

    fake_ng._play = play
    return fake_ng


@pytest.fixture
def metadata_cache(clock):
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture
def esxi(fake_ng, clock, ctx, metadata_cache) -> Esxi:
    """The hosts, with NG's labels read once into this test's cache as a turn's first tool leaves them."""
    hosts = Esxi(fake_ng).labels()
    identity.ng_metadata(tool_ctx(call=ctx, catalog=load_catalog(None), clock=clock), fake_ng).all_kinds()
    return hosts.estate()


@pytest.fixture
def pools(fake_ng, metadata_cache) -> Pools:
    return Pools(fake_ng)


def _runner(clock, store, fake_ng, catalog: Any, registry: Any) -> Callable[..., tuple[dict[str, Any], Any]]:
    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=catalog,
                      ng_factory=lambda ctx, creds: fake_ng)
    counter = {"n": 0}

    def run(sentence: str, steps: list[Any]) -> tuple[dict[str, Any], ScriptedAdapter]:
        counter["n"] += 1
        adapter = ScriptedAdapter(steps, language="en")
        request = ask_request(sentence, credentials=credentials(model=turn_world.model_config()),
                              turn_token=f"turn-{counter['n']}")
        answer = run_turn(request, runtime, adapter_factory=lambda choice: adapter, registry=registry, environ={})
        assert not schemas.errors(answer, "message"), schemas.errors(answer, "message")
        return answer, adapter

    return run


@pytest.fixture
def ask(clock, store, fake_ng, esxi):
    """One turn of the hosts' thread: ask(sentence, steps) -> (Message, the scripted model)."""
    return _runner(clock, store, fake_ng, load_catalog(None), default_registry())


@pytest.fixture
def turn(clock, store, fake_ng, pools):
    """One turn of the pools' thread: turn(sentence, steps) -> (Message, the scripted model)."""
    return _runner(clock, store, fake_ng, StaticCatalog(), default_registry())


def last(request: dict[str, Any]) -> dict[str, Any]:
    """What the newest tool answered, as the model read it."""
    return json.loads(request["messages"][-1]["content"])


def offered(request: dict[str, Any], label: str, unit: str | None = None) -> str:
    return next(one["ref"] for one in last(request)["extras"]["measures"]
                if one["label"] == label and (unit is None or one["unit"] == unit))


def made(request: dict[str, Any], what: str = "result_ref") -> str:
    return last(request)["refs_out"][what]


def compose(claims: list[dict[str, Any]], asked: list[dict[str, Any]], language: str = "en") -> dict[str, Any]:
    return tool_calls(("compose_answer", {"claims": claims, "asked": asked, "language": language}))


def czech(request: dict[str, Any]) -> dict[str, Any]:
    asked = json.loads(request["messages"][-1]["content"])
    return tool_calls((SAY_TOOL, {"texts": [f"Česky: {one}" for one in asked["texts"]]}))


def texts(message: dict[str, Any]) -> list[str]:
    return [claim["text"] for claim in message["claims"]]


def numbers(message: dict[str, Any]) -> list[Any]:
    """The number of every value and count claim, in the order the answer says them."""
    return [(claim.get("value") or {}).get("number") if claim["kind"] == "value" else claim.get("count")
            for claim in message["claims"] if claim["kind"] in ("value", "count")]
