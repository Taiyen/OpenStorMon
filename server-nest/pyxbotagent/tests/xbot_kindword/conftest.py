"""Fixtures for the word right before a name: a small made-up NG estate, the real search and one scripted turn."""

from __future__ import annotations

from typing import Any, Callable

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.agent.runner import run_turn
from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.catalog.catalog import load_catalog
from pyxbotagent.core import schemas
from pyxbotagent.core.envelope import RefsOut, ToolAnswer
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef
from pyxbotagent.testing import ask_request, credentials, tool_ctx, turn_world
from pyxbotagent.tools import identity
from pyxbotagent.tools.registry import Registry, call_tool
from pyxbotagent.testing.ng_rows import search_parents

CLASSES = [{"class": "virtualization", "label": "Server", "active": True},
           {"class": "storage", "label": "Storage", "active": True},
           {"class": "lan", "label": "LAN", "active": True}]
PLATFORMS = {"virtualization": [{"hw_type": "vmware", "label": "VMware"}, {"hw_type": "proxmox", "label": "Proxmox"},
                                {"hw_type": "xenserver", "label": "XenServer"}],
             "storage": [{"hw_type": "eseries", "label": "E-series"}, {"hw_type": "unity", "label": "EMC Unity"},
                         {"hw_type": "storeonce", "label": "HPE StoreOnce"},
                         {"hw_type": "ddnintelliflash", "label": "DDN Intelliflash"}],
             "lan": [{"hw_type": "firewallcisco", "label": "Cisco Firewall"}]}
KINDS = {"vmware": [{"subsystem": "datacenter", "label": "Datacenter"}, {"subsystem": "esxi", "label": "ESXi"},
                    {"subsystem": "vm", "label": "VM"}, {"subsystem": "datastore", "label": "Datastore"}],
         "proxmox": [{"subsystem": "node", "label": "Node"}, {"subsystem": "storage", "label": "Storage"},
                     {"subsystem": "vm", "label": "VM"}],
         "xenserver": [{"subsystem": "storage", "label": "Storage"}, {"subsystem": "vm", "label": "VM"}],
         "eseries": [{"subsystem": "device", "label": "Device"}, {"subsystem": "volume", "label": "Volume"},
                     {"subsystem": "host", "label": "Host"}],
         "unity": [{"subsystem": "nas", "label": "NAS"}, {"subsystem": "pool", "label": "Pool"}],
         "storeonce": [{"subsystem": "nas", "label": "NAS"}, {"subsystem": "cat", "label": "Catalyst"}],
         "ddnintelliflash": [{"subsystem": "oss", "label": "OSS"}],
         "firewallcisco": [{"subsystem": "ha", "label": "HA"}]}
CLASS_OF = {row["hw_type"]: class_ for class_, rows in PLATFORMS.items() for row in rows}


def row(item_id: str, name: str, platform: str, kind: str, *, parent: str | None = None,
        parent_id: str | None = None, parent_kind: str | None = None) -> dict[str, Any]:
    """One object as NG's search lists it."""
    return {"item_id": item_id, "label": name, "hw_type": platform, "class": CLASS_OF[platform], "subsystem": kind,
            **search_parents(parent, parent_id, kind=parent_kind)}


class Estate:
    """What NG answers in one test."""

    row = staticmethod(row)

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

    def search(self, query: str, *rows: dict[str, Any]) -> "Estate":
        self.ng.add("GET", "architecture/search", params={"search": query, "limit": identity.SEARCH_READ},
                    response={"metadata": {"start": 0, "end": 199, "max": max(len(rows) - 1, 0), "page": 0},
                              "items": list(rows)})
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
    """NG's labels recorded and read once into a metadata cache of this test only, as a turn's first tool leaves it."""
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    estate.labels()
    identity.ng_metadata(tool_ctx(call=ctx, catalog=signed_catalog, clock=clock), fake_ng).all_kinds()
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture
def search(ctx, store, fake_ng, clock, estate, signed_catalog, labelled):
    """search(name, sentence, *rows) -> the search_objects answer for a name NG's search finds on those rows."""
    def call(name: str, sentence: str, *rows: dict[str, Any]):
        estate.search(name, *rows)
        outcome = call_tool("search_objects", tool_ctx(call=ctx, sentence=sentence, catalog=signed_catalog,
                                                       clock=clock), store, fake_ng, {"query": name})
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        return outcome.answer

    return call


def _capabilities(tctx, store, ng, args):
    """What the model was offered for its object: NG's CPU % of an ESXi host, as the first measure."""
    obj = store.get_object_ref(tctx.call, args["object_ref"])
    ref = store.allocate_ref(tctx.call, "m")
    store.put_measure_ref(tctx.call, MeasureRef(
        ref=ref, measure_kind="metric", grain=Grain(platform=obj.platform, kind=obj.kind),
        key="cpu_utilization_percent", unit="%", label="CPU %", source="ng-metadata",
        origin=MeasureOrigin(turn_seq=tctx.call.turn_seq or 1, how="capabilities")))
    return ToolAnswer(tool="capabilities", refs_out=RefsOut(), summary={"object": obj.ref, "usual_measure": ref},
                      extras={"measures": [], "grain": {"platform": obj.platform, "kind": obj.kind}})


@pytest.fixture
def tools(world) -> Registry:
    registry = Registry()
    registry.tool("search_objects")(identity.search_objects)
    registry.tool("capabilities")(_capabilities)
    spec = world.registry.get("read_series")
    assert spec is not None
    registry.tool("read_series")(spec.fn)
    return registry


@pytest.fixture
def ask(runtime, tools, labelled) -> Callable[..., tuple[dict[str, Any], ScriptedAdapter]]:
    """One turn with a scripted model over the real search: ask(message, steps) -> (Message, model)."""
    def run(message: str, steps: list[Any], **fields: Any):
        adapter = ScriptedAdapter(steps, language="en")
        request = ask_request(message, credentials=credentials(model=turn_world.model_config()), **fields)
        answer = run_turn(request, runtime, adapter_factory=lambda choice: adapter, registry=tools, environ={})
        return answer, adapter

    return run
