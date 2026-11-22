"""Made-up hosts and VMs of three hypervisors with their power states, the real tools and a scripted model."""

from __future__ import annotations

import json
from types import SimpleNamespace
from typing import Any, Callable

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.agent.runner import run_turn
from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.catalog.catalog import load_catalog
from pyxbotagent.catalog.files import read_catalog_files
from pyxbotagent.core.envelope import RefsOut, ToolAnswer
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, ask_request, credentials, tool_ctx, turn_world
from pyxbotagent.tools import identity, measure  # noqa: F401 - measure registers read_properties
from pyxbotagent.tools import relations as relations_tools
from pyxbotagent.tools import sets as set_tools
from pyxbotagent.tools.registry import Registry, call_tool

CLASSES = [{"class": "virtualization", "label": "Server", "active": True}]
PLATFORMS = [{"hw_type": "vmware", "label": "VMware"}, {"hw_type": "morpheus", "label": "HPE Morpheus VME"},
             {"hw_type": "nutanix", "label": "Nutanix"}]
KINDS = {"vmware": [{"subsystem": "vcenter", "label": "vCenter"}, {"subsystem": "esxi", "label": "ESXi"},
                    {"subsystem": "vm", "label": "VM"}],
         "morpheus": [{"subsystem": "host", "label": "Host"}, {"subsystem": "vm", "label": "VM"}],
         "nutanix": [{"subsystem": "host", "label": "Host"}, {"subsystem": "vm", "label": "VM"}]}
#: Every property each platform keeps the power state NG publishes under, with its label: VMware under two.
POWER = {"vmware": {"power_state": "Power State", "powerState": "Power State"},
         "morpheus": {"power_state": "Power State"}, "nutanix": {"power_state": "Power State"}}
ESXI = "esxi-02.production.lab.local"
VME = "vmehost4"
NUTANIX = "NTNX-Block-1B"
#: Each host by id: its name, platform and kind, and its VMs with their power state, None where NG publishes none.
HOSTS: dict[str, tuple[str, str, str, list[tuple[str, str, str | None]]]] = {
    "e-2": (ESXI, "vmware", "esxi",
            [(f"vm-{n:02d}", f"app-{n:02d}", "poweredOn" if n <= 8 else "poweredOff") for n in range(1, 15)]),
    "h-4": (VME, "morpheus", "host", [("vme-1", "vm11-2", "off")]),
    "n-1": (NUTANIX, "nutanix", "host", [(f"ntnx-{n}", f"ntnx-app-{n}", None) for n in range(1, 9)]),
}
DOWN = {"direction": "children", "kind": "vm"}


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

    def host(self, host_id: str, *, states: dict[str, str | None] | None = None,
             keys: list[str] | None = None) -> "Estate":
        """The host's VMs as NG relates them, with the power state NG publishes; `states` changes some, `keys` keeps
        it under only those of the platform's properties."""
        name, platform, _kind, vms = HOSTS[host_id]
        self.ng.add("GET", f"architecture/relations/{host_id}", params=DOWN,
                    response={"item": {"item_id": host_id}, "direction": "children", "items_dropped": 0,
                              "items": [{"item_id": vm, "label": label, "hw_type": platform, "subsystem": "vm",
                                         "depth": 1, "is_root": False} for vm, label, _state in vms]})
        held = {key: label for key, label in POWER[platform].items() if keys is None or key in keys}
        states = {vm: (states or {}).get(vm, state) for vm, _label, state in vms}

        def rows(asked: list[str]) -> list[dict[str, Any]]:
            return [{"item_id": vm, "label": vm_label, "hw_type": platform, "subsystem": "vm", "parent": name,
                     "configuration": {key: {"raw": states[vm], "value": states[vm], "unit": None, "type": "text",
                                             "label": held[key]}
                                       for key in asked if key in held and states[vm] is not None}}
                    for vm, vm_label, _state in vms]

        for asked in ([], ["power_state"], ["powerState"]):
            self.ng.add("POST", "exporter/configuration",
                        body={"uuids": [vm for vm, _label, _state in vms], "typed": True, "properties": asked},
                        response=rows(asked))
        return self

    def definitions(self, platform: str, kind: str) -> "Estate":
        """NG's dictionary of a kind: its power state properties only."""
        path = f"architecture/class/virtualization/hw_type/{platform}/subsystem/{kind}/properties"
        self.ng.add("GET", path, params={"typed": "true"},
                    response=[{"property_name": key, "label": label, "type": None, "unit": None}
                              for key, label in POWER[platform].items()])
        self.ng.add("GET", measure.property_definitions_path(platform, kind),
                    response=[{"property_name": key, "label": label} for key, label in POWER[platform].items()])
        return self

    def narrow_calls(self) -> list[dict[str, Any]]:
        return [body for method, path, body in self.ng.requests
                if method == "POST" and path == "exporter/configuration" and body.get("properties")]


class _StateWordsCatalog:
    """The signed catalog, with the state words reader the catalog module is asked to carry until it does."""

    def __init__(self, signed, entries: list[dict[str, Any]]) -> None:
        self._signed = signed
        self._words = [SimpleNamespace(phrase=one["phrase"], platform=one["grain"]["platform"],
                                       kind=one["grain"]["kind"], property=one["property"], value=one["value"],
                                       source=one["source"]) for one in entries]

    def state_words(self, platform: str, kind: str) -> list[Any]:
        return [one for one in self._words if one.platform == platform and one.kind == kind]

    def __getattr__(self, name: str) -> Any:
        return getattr(self._signed, name)


@pytest.fixture(scope="session")
def signed_catalog():
    signed = load_catalog(None)
    if callable(getattr(signed, "state_words", None)):
        return signed
    return _StateWordsCatalog(signed, read_catalog_files(None).entries.get("state_words", []))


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
def tools(world) -> Registry:
    """The real relation and set tools, and a search that finds each host by its name."""
    registry = Registry()

    @registry.tool("search_objects")
    def search_objects(tctx, store, ng, args):
        found = [host_id for host_id, one in HOSTS.items() if one[0] == args["query"]]
        summaries = []
        for host_id in found:
            name, platform, kind, _vms = HOSTS[host_id]
            obj = ObjectRef(ref=store.allocate_ref(tctx.call, "o"), item_id=host_id, class_="virtualization",
                            platform=platform, kind=kind, name=name, verified_by="search",
                            verified_at=tctx.now_ms(), status="determined", candidates_found=1,
                            origin=Origin(turn_seq=tctx.call.turn_seq, how="named", phrase=args["query"]))
            store.put_object_ref(tctx.call, obj)
            summaries.append(obj.summary())
        return ToolAnswer(tool="search_objects", refs_out=RefsOut(object_refs=summaries),
                          summary={"candidates_found": len(found)},
                          extras={"candidates": [one.to_json() for one in summaries], "same_name_groups": []})

    registry.tool("relations")(relations_tools.relations)
    registry.tool("narrow_selection")(set_tools.narrow_selection)
    world.registry = registry
    return registry


@pytest.fixture
def ask(runtime, tools, labelled) -> Callable[..., tuple[dict[str, Any], ScriptedAdapter]]:
    """One turn with a scripted model over the real tools, as the chat runs it: ask(message, steps)."""
    counter = {"n": 0}

    def call(message: str, steps: list[Any]):
        counter["n"] += 1
        adapter = ScriptedAdapter(steps, language="en")
        request = ask_request(message, credentials=credentials(model=turn_world.model_config()),
                              turn_token=f"turn-{counter['n']}")
        answer = run_turn(request, runtime, adapter_factory=lambda choice: adapter, registry=tools, environ={})
        return answer, adapter

    return call


def last(request: dict[str, Any]) -> dict[str, Any]:
    """The newest tool answer the model read, as JSON."""
    return json.loads(request["messages"][-1]["content"])


@pytest.fixture
def run(ctx, store, fake_ng, clock, labelled, signed_catalog):
    """A tool called the way the service calls it, with the signed catalog's state words."""

    def call(name: str, args: dict[str, Any]):
        return call_tool(name, tool_ctx(call=ctx, catalog=signed_catalog, clock=clock), store, fake_ng, args)

    return call


@pytest.fixture
def vms_of(run, estate, store, ctx):
    """The set of a host's VMs as relations children make it: vms_of(host id, states, keys) -> its s_ ref."""

    def read(host_id: str, states: dict[str, str | None] | None = None, keys: list[str] | None = None) -> str:
        estate.host(host_id, states=states, keys=keys)
        name, platform, kind, _vms = HOSTS[host_id]
        obj = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=host_id, class_="virtualization", platform=platform,
                        kind=kind, name=name, verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined",
                        candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase=name))
        store.put_object_ref(ctx, obj)
        outcome = run("relations", {"object_ref": obj.ref, "direction": "children", "kind": "vm"})
        assert outcome.answer is not None, outcome.to_json()
        return outcome.answer.refs_out.selection_ref

    return read
