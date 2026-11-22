"""Twelve made-up ESXi hosts under three vCenters, the real read tools and one turn with a scripted model."""

from __future__ import annotations

from typing import Any, Callable

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.agent.runner import run_turn
from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.catalog.catalog import load_catalog
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.period import window_of
from pyxbotagent.core.refs import Freshness, MeasureOrigin, MeasureRef, Recipe, Result, Subject, pending_data
from pyxbotagent.testing import ask_request, credentials, tool_ctx, turn_world
from pyxbotagent.tools import identity, measure
from pyxbotagent.tools.registry import REGISTRY, Registry, call_tool

CLASSES = [{"class": "virtualization", "label": "Server", "active": True}]
PLATFORMS = [{"hw_type": "vmware", "label": "VMware"}, {"hw_type": "nutanix", "label": "Nutanix"}]
KINDS = {"vmware": [{"subsystem": "vcenter", "label": "vCenter"}, {"subsystem": "esxi", "label": "ESXi"},
                    {"subsystem": "vm", "label": "VM"}],
         "nutanix": [{"subsystem": "host", "label": "Host"}, {"subsystem": "vm", "label": "VM"}]}
CONFIGURATION = "exporter/configuration"
GIB = 1024 ** 3
#: NG's dictionary of the ESXi kind: cores and threads carry no unit, memory is in bytes.
ESXI_PROPERTIES = [("hw_numCpuCores", "Cores", None), ("hw_numCpuThreads", "Threads", None),
                   ("host_memorySize_gb", "Memory total", "bytes"), ("hw_cpuModel", "Processor", None)]
VCENTERS = [("SIM - vmware", 6), ("SIM - vmware - 2", 3), ("SIM - vmware - 3", 3)]


def esxi_hosts() -> list[dict[str, Any]]:
    """The twelve ESXi objects: the same three host names stand under each vCenter, as the lab's clones do."""
    hosts = []
    for number, (vcenter, count) in enumerate(VCENTERS):
        for index in range(1, count + 1):
            hosts.append({"item_id": f"vmware_vc{number}_esxi_host-{index}",
                          "label": f"esxi-0{index}.production.lab.local", "parent": vcenter})
    return hosts


def typed(value: Any, label: str, unit: str | None = None) -> dict[str, Any]:
    """A value as NG's typed configuration door sends it."""
    if value is None:
        return {"raw": None, "value": None, "unit": unit, "type": "number", "label": label}
    kind = "number" if isinstance(value, (int, float)) else "text"
    return {"raw": str(value), "value": value, "unit": unit, "type": kind, "label": label}


class Estate:
    """What NG answers in one test."""

    def __init__(self, fake_ng) -> None:
        self.ng = fake_ng

    def labels(self) -> "Estate":
        self.ng.add("GET", "architecture/classes", response=CLASSES)
        self.ng.add("GET", "architecture/class/virtualization/hw_types", response=PLATFORMS)
        for platform, rows in KINDS.items():
            self.ng.add("GET", f"architecture/class/virtualization/hw_type/{platform}/subsystems", response=rows)
        return self

    def definitions(self, platform: str = "vmware", kind: str = "esxi",
                    rows: list[tuple[str, str, str | None]] | None = None) -> "Estate":
        self.ng.add("GET", measure.property_definitions_path(platform, kind),
                    response=[{"property_name": key, "label": label} for key, label, _unit in rows or ESXI_PROPERTIES])
        return self

    def configuration(self, name: str, values: dict[str, Any], *, platform: str = "vmware", kind: str = "esxi",
                      label: str | None = None, unit: str | None = None,
                      hosts: list[dict[str, Any]] | None = None) -> "Estate":
        """NG's typed configuration of every host for one property by item id; a host left out has none."""
        said = label or next(one[1] for one in ESXI_PROPERTIES if one[0] == name)
        rows = [{"item_id": host["item_id"], "label": host["label"], "hw_type": platform, "subsystem": kind,
                 "parent": host["parent"],
                 "configuration": {name: typed(values[host["item_id"]], said, unit)} if host["item_id"] in values
                 else {}}
                for host in hosts or esxi_hosts()]
        for subject in ({"subsystem": kind, "hw_type": platform},
                        {"subsystem": kind, "hw_type": platform, "class": "virtualization"}):
            self.ng.add("POST", CONFIGURATION, body={"subject": subject, "typed": True, "properties": [name]},
                        response=rows)
        return self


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
    registry = Registry()
    for name in ("read_properties", "read_metrics"):
        spec = REGISTRY.get(name)
        assert spec is not None
        registry.tool(name)(spec.fn)
    return registry


@pytest.fixture
def ask(runtime, tools, labelled) -> Callable[..., tuple[dict[str, Any], ScriptedAdapter]]:
    """One turn with a scripted model over the real tools: ask(message, steps) -> (Message, model)."""
    def run(message: str, steps: list[Any], **fields: Any):
        adapter = ScriptedAdapter(steps, language=fields.pop("scripted_language", "en"))
        request = ask_request(message, credentials=credentials(model=turn_world.model_config()), **fields)
        answer = run_turn(request, runtime, adapter_factory=lambda choice: adapter, registry=tools, environ={})
        return answer, adapter

    return run


class Bench:
    """Schema-checked tool calls and the composed answer, without a model."""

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

    def metric_total(self, rows: list[dict[str, Any]], total: dict[str, Any], *, key: str, label: str, unit: str,
                     period: dict[str, Any]) -> tuple[str, str]:
        """A read_metrics result over the ESXi kind with its set total; its ref and the metric's."""
        measure = MeasureRef(ref=self.store.allocate_ref(self.ctx, "m"), measure_kind="metric",
                             grain=Grain(class_="virtualization", platform="vmware", kind="esxi"), key=key,
                             unit=unit, label=label, source="ng-metadata",
                             origin=MeasureOrigin(turn_seq=1, how="capabilities"))
        self.store.put_measure_ref(self.ctx, measure)
        window = window_of(period, timezone=self.ctx.timezone, now_ms=self.clock())
        now = self.clock()
        args = {"subject": {"scope": {"platform": "vmware", "kind": "esxi"}}, "measure_ref": measure.ref,
                "period": period, "set_aggregate": total["mode"]}
        result = Result(ref=self.store.allocate_ref(self.ctx, "r"), tool="read_metrics",
                        recipe=Recipe(tool="read_metrics", args=args, window=window),
                        subject=Subject(scope={"platform": "vmware", "kind": "esxi"}, measure_refs=[measure.ref]),
                        shape="rows", columns=[], row_count=len(rows), summary={}, window=window,
                        values_mode="last", complete=True, freshness=Freshness(read_at=now),
                        data=pending_data(now), created_at=now)
        kept = self.store.put_result(self.ctx, result, {"rows": rows, "set": total,
                                                        "windows": [window.to_json()]})
        self.fresh.add(kept.ref)
        return kept.ref, measure.ref

    def compose(self, *drafts: dict[str, Any]) -> dict[str, Any]:
        env = ComposeEnv(ctx=self.ctx, store=self.store, ng=self.ng, clock=self.clock, turn_seq=1,
                         catalog=self.catalog, fresh_results=set(self.fresh))
        message = build_message(compose_answer(list(drafts), env), thread_id=self.ctx.thread_id, turn_seq=1,
                                created_at=self.clock(), trace=[], usage=None, turn_ms=0)
        assert not schemas.errors(message, "message"), schemas.errors(message, "message")
        for claim in message["claims"]:
            print(f"{claim['kind']} {claim['verification']['passed']}: {claim['text']}")  # shown when a test fails
        return message


@pytest.fixture
def bench(store, ctx, clock, fake_ng, signed_catalog, labelled) -> Bench:
    return Bench(store, ctx, clock, fake_ng, signed_catalog)
