"""Made-up ESXi hosts asked about in one thread, and Nutanix VMs read and composed on a bench, with the real tools."""

from __future__ import annotations

import json
from typing import Any, Callable

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import default_registry, run_turn, turn_names
from pyxbotagent.agent.translation import SAY_TOOL, translate
from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.catalog.catalog import load_catalog
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.config import Config
from pyxbotagent.core.model import Grain
from pyxbotagent.core.period import parse_period, window_of
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, ask_request, credentials, tool_ctx, turn_world
from pyxbotagent.testing.fake_ng import normalize_path
from pyxbotagent.tools import identity, measure, sets  # noqa: F401 - registers the tools
from pyxbotagent.tools.measure import AGGREGATE_PATH
from pyxbotagent.tools.registry import call_tool
from pyxbotagent.testing.ng_rows import root_parent

GIB = 1024 ** 3
ESXI = {"platform": "vmware", "kind": "esxi"}
SCOPE = {"scope": ESXI}
CONFIGURATION = "exporter/configuration"
GRAIN_PATH = "architecture/class/virtualization/hw_type/vmware/subsystem/{kind}/{what}"
#: Key, label and unit of the ESXi configuration NG's typed door sends.
ESXI_PROPERTIES = [
    ("host_ghz", "CPU total", "hertz"), ("overallCpuUsage_ghz", "CPU used", "hertz"),
    ("host_memorySize_gb", "Memory total", "bytes"), ("hw_numCpuCores", "Cores", None),
    ("hw_numCpuThreads", "Threads", None), ("hw_cpuModel", "Processor", None)]
#: Key, label, unit, shortcut and fuller name of the ESXi metrics NG's metric door lists.
ESXI_METRICS = [("host_hz", "Host", "hertz", "Hz", "CPU Host"),
                ("cpu_total_cores", "Total", "cpu_core", "CPU core", "CPU total"),
                ("cpu_utilization_percent", "Usage", "percent", "%", "CPU %")]
#: The newest sample of every host for the metrics NG's aggregate door answers here, by key: value, unit, shortcut.
SAMPLES = {"cpu_total_cores": (40.0, "cpu_core", "CPU core")}
#: What every host carries, by key: its value on each host and its unit.
EACH = {"hw_numCpuCores": (40, None), "hw_numCpuThreads": (80, None), "host_memorySize_gb": (256 * GIB, "bytes")}
VCENTERS = [("SIM - vmware", 6), ("SIM - vmware - 2", 3), ("SIM - vmware - 3", 3)]


def esxi_hosts() -> list[dict[str, Any]]:
    return [{"item_id": f"vmware_vc{number}_esxi_host-{index}", "label": f"esxi-0{index}.production.lab.local",
             "parent": vcenter}
            for number, (vcenter, count) in enumerate(VCENTERS) for index in range(1, count + 1)]


def _typed(value: Any, label: str, unit: str | None) -> dict[str, Any]:
    kind = "number" if isinstance(value, (int, float)) else "text"
    return {"raw": str(value), "value": value, "unit": unit, "type": kind, "label": label}


class Esxi:
    """NG's ESXi definitions and every host's configuration."""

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
        for key, (each, unit) in EACH.items():
            self.configuration([key], {key: (labels[key], unit, each)})
        self.configuration([], {})
        uuids = [host["item_id"] for host in esxi_hosts()]
        for properties in [[key] for key in EACH] + [[]]:
            self.ng.add("POST", CONFIGURATION, body={"uuids": uuids, "typed": True, "properties": properties},
                        response=self._rows({key: (labels[key], EACH[key][1], EACH[key][0]) for key in properties}))
        return self

    def _rows(self, cells: dict[str, tuple[str, str | None, Any]]) -> list[dict[str, Any]]:
        return [{"item_id": host["item_id"], "label": host["label"], "hw_type": "vmware", "subsystem": "esxi",
                 "parent": host["parent"],
                 "configuration": {key: _typed(value, label, unit) for key, (label, unit, value) in cells.items()}}
                for host in esxi_hosts()]

    def configuration(self, properties: list[str], cells: dict[str, tuple[str, str | None, Any]]) -> None:
        for subject in ({"subsystem": "esxi"}, {"subsystem": "esxi", "hw_type": "vmware"},
                        {"subsystem": "esxi", "hw_type": "vmware", "class": "virtualization"}):
            self.ng.add("POST", CONFIGURATION, body={"subject": subject, "typed": True, "properties": properties},
                        response=self._rows(cells))


def _sampled(body: dict[str, Any]) -> dict[str, Any] | None:
    """NG's aggregate door over the hosts' newest samples, for the metrics sampled here only."""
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


@pytest.fixture(autouse=True)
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
def ask(clock, store, fake_ng, esxi) -> Callable[..., tuple[dict[str, Any], ScriptedAdapter]]:
    """One turn of the hosts' thread from a sentence and the model's scripted steps; gives the answer and the model."""
    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=load_catalog(None),
                      ng_factory=lambda ctx, creds: fake_ng)
    registry = default_registry()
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


def last(request: dict[str, Any]) -> dict[str, Any]:
    """What the newest tool answered, as the model read it."""
    return json.loads(request["messages"][-1]["content"])


def offered(request: dict[str, Any], label: str, unit: str | None = None) -> str:
    return next(one["ref"] for one in last(request)["extras"]["measures"]
                if one["label"] == label and (unit is None or one["unit"] == unit))


def made(request: dict[str, Any], what: str = "result_ref") -> str:
    return last(request)["refs_out"][what]


def compose(claims: list[dict[str, Any]], asked: list[dict[str, Any]] | None, language: str = "en") -> dict[str, Any]:
    args: dict[str, Any] = {"claims": claims, "language": language}
    if asked is not None:
        args["asked"] = asked
    return tool_calls(("compose_answer", args))


def numbers(message: dict[str, Any]) -> list[Any]:
    """The number of every value and count claim, in the order the answer says them."""
    return [(claim.get("value") or {}).get("number") if claim["kind"] == "value" else claim.get("count")
            for claim in message["claims"] if claim["kind"] in ("value", "count")]


def said(message: dict[str, Any]) -> str:
    """Everything the person reads: titles, sentences and badges."""
    return json.dumps([[block.get("title"), block.get("fallback_text"), [one["text"] for one in block["badges"]]]
                       for block in message["blocks"]], ensure_ascii=False)


# ---------------------------------------------------------------------------------------------- the Nutanix bench

CLASSES = [{"class": "virtualization", "label": "Server", "active": True}]
CPU_KEY = "cpu_utilization_percent"
CLUSTER = ("b3f6f7c7-8b3a-4f60-a410-2e8a9d712041", "NTNX-57A7B317-NUTANIX-1")
NUTANIX_VM = {"platform": "nutanix", "kind": "vm"}
LAST_DAY = {"kind": "rolling", "rolling": "lastDay", "count": 1, "words": "last 24 hours"}
#: Key, label, unit and shortcut of the CPU metrics NG keeps for a Nutanix VM, as an offer for "cpu" lists them.
NUTANIX_CPU = [(CPU_KEY, "CPU %", "percent", "%"), ("cpu_cores", "CPU", "cpu_core", "CPU core"),
               ("cpu_peak_cores", "CPU (Peak)", "cpu_core", "CPU core"),
               ("cpu_peak_percent", "CPU (Peak)", "percent", "%"),
               ("cpu_virtual_cores", "CPU Virtual", "cpu_core", "CPU core")]


class Bench:
    """One turn: NG's listings and aggregate answer, the measure refs, the tool calls and the composed answer."""

    def __init__(self, store, ctx, clock, fake_ng) -> None:
        self.store, self.ctx, self.clock, self.ng = store, ctx, clock, fake_ng
        self.fresh: set[str] = set()
        self.ng.add("GET", "architecture/classes", response=CLASSES)
        self.ng.add("GET", "architecture/class/virtualization/hw_types",
                    response=[{"hw_type": "nutanix", "label": "Nutanix"}])
        self.ng.add("GET", "architecture/class/virtualization/hw_type/nutanix/subsystems",
                    response=[{"subsystem": "vm", "label": "VM"}])

    def cpu(self, *, offered_under: str | None = None, phrase: str | None = None) -> str:
        """The CPU % ref; given a word, every CPU metric of the kind is held as the offer for that word left it."""
        refs = []
        for key, label, unit, shortcut in NUTANIX_CPU if offered_under else NUTANIX_CPU[:1]:
            ref = MeasureRef(ref=self.store.allocate_ref(self.ctx, "m"), measure_kind="metric",
                             grain=Grain(class_="virtualization", platform="nutanix", kind="vm"), key=key, unit=unit,
                             label=label, shortcut=shortcut, direction="higher_is_worse", source="ng-metadata",
                             precision=0, origin=MeasureOrigin(turn_seq=1, how="capabilities", phrase=phrase,
                                                               offered_under=offered_under))
            self.store.put_measure_ref(self.ctx, ref)
            refs.append(ref.ref)
        return refs[0]

    def aggregate(self, values: dict[tuple[str, str], float], *, checked: int, op: str | None = None,
                  threshold: float | None = None, statistic: str = "avg") -> None:
        """NG's answer, rows in NG's order; without an operator nothing is tested against a threshold."""
        window = window_of(parse_period(LAST_DAY), timezone=self.ctx.timezone, now_ms=SAMPLE_NOW_MS)
        body: dict[str, Any] = {"values": statistic, "metric": [CPU_KEY],
                                "scope": {"kind": "vm", "platforms": ["nutanix"]}, "start": window.from_,
                                "end": window.to}
        if op is not None:
            body["metricFilter"] = {"metric": CPU_KEY, "operator": op, "value": threshold, "statistic": statistic}
        items = [{"item_id": item_id, "label": name, "hw_type": "nutanix", "subsystem": "vm",
                  **root_parent(CLUSTER[1], CLUSTER[0]), "contributed_key": CPU_KEY, "unit": "percent",
                  "unit_shortcut": "%",
                  "value": value} for (item_id, name), value in values.items()]
        metadata = {"total": len(items), "returned": len(items), "interval": 5, "metric": [CPU_KEY],
                    "coverage": [{"platform": "nutanix", "key": CPU_KEY, "items_count": checked}],
                    "windows": [{"label": "custom", "start": window.from_ // 1000, "end": window.to // 1000}]}
        if op is not None:
            metadata["filter"] = {"statistic": statistic, "operator": op, "value": threshold, "evaluated": checked,
                                  "passed": len(items), "no_data": 0, "resolution_minutes": 5}
        self.ng.add("POST", AGGREGATE_PATH, body=body, response={"metadata": metadata, "items": items})

    def run(self, name: str, args: dict[str, Any], *, sentence: str | None = None):
        outcome = call_tool(name, tool_ctx(call=self.ctx, sentence=sentence, catalog=StaticCatalog(),
                                           clock=self.clock), self.store, self.ng, args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        assert outcome.ok, outcome.to_json()
        if outcome.answer.refs_out.result_ref:
            self.fresh.add(outcome.answer.refs_out.result_ref)
        return outcome.answer

    def compose(self, *drafts: dict[str, Any], asked: Any = None, sentence: str | None = None) -> dict[str, Any]:
        names = turn_names(tool_ctx(call=self.ctx, catalog=StaticCatalog(), clock=self.clock), self.store, self.fresh)
        env = ComposeEnv(ctx=self.ctx, store=self.store, ng=self.ng, clock=self.clock, turn_seq=1,
                         catalog=StaticCatalog(), fresh_results=set(self.fresh), names=names, asked=asked)
        env.sentence = sentence
        message = build_message(compose_answer(list(drafts), env), thread_id=self.ctx.thread_id, turn_seq=1,
                                created_at=self.clock(), trace=[], usage=None, turn_ms=0)
        assert not schemas.errors(message, "message"), schemas.errors(message, "message")
        for claim in message["claims"]:
            print(f"{claim['kind']} {claim['verification']['passed']}: {claim['text']}")  # shown when a test fails
        return message


@pytest.fixture
def bench(store, ctx, clock, fake_ng) -> Bench:
    return Bench(store, ctx, clock, fake_ng)


def only(message: dict[str, Any]) -> dict[str, Any]:
    [claim] = message["claims"]
    return claim


def table_of(message: dict[str, Any]) -> dict[str, Any]:
    [table] = [one for one in message["blocks"] if one["type"] == "table"]
    return table


def column_of(block: dict[str, Any], key: str) -> dict[str, Any]:
    return next(one for one in block["config"]["columns"] if one["key"] == key)


def cells_of(block: dict[str, Any], key: str) -> list[Any]:
    index = [one["key"] for one in block["config"]["columns"]].index(key)
    return [row[index] for row in block["config"]["rows_inline"]]


def notes_of(message: dict[str, Any]) -> list[str]:
    return [badge["text"] for block in message["blocks"] for badge in block["badges"]
            if badge["kind"] == "note" and "also records" in badge["text"]]


def in_czech(message: dict[str, Any], czech: dict[str, str]) -> Any:
    """The message said in Czech by a scripted model that says each English text as given, the rest with a prefix."""
    def model(request: dict[str, Any]) -> dict[str, Any]:
        asked = json.loads(request["messages"][-1]["content"])["texts"]
        return tool_calls((SAY_TOOL, {"texts": [czech.get(one, f"Česky: {one}") for one in asked]}))

    return translate(message, "cs", adapter=ScriptedAdapter([model]), profile_id="P-TEST", max_output_tokens=8000,
                     timeout_s=10.0, metadata={"thread_id": None, "turn_seq": 1, "call_no": 3})
