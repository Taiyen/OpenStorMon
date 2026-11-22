"""A lab-shaped array whose volumes only its maps link to VMs, as NG answers it, with every name and id made up."""

from __future__ import annotations

from typing import Any, Callable

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.agent.runner import run_turn
from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.base import SeenRefusal
from pyxbotagent.core import schemas
from pyxbotagent.core.envelope import RefsOut, ToolAnswer
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, ask_request, credentials, tool_ctx, turn_world
from pyxbotagent.tools import identity
from pyxbotagent.tools import relations as relations_tools
from pyxbotagent.tools.registry import Registry, call_tool

CLASSES = [{"class": "storage", "label": "Storage", "active": True},
           {"class": "virtualization", "label": "Server", "active": True},
           {"class": "san", "label": "SAN", "active": True}]
PLATFORMS = {"storage": [{"hw_type": "eseries", "label": "E-series"}, {"hw_type": "arrayx", "label": "Array X"}],
             "virtualization": [{"hw_type": "vmware", "label": "VMware"}],
             "san": [{"hw_type": "brocade", "label": "Brocade"}]}
KINDS = {"eseries": [{"subsystem": "device", "label": "Device"}, {"subsystem": "volume", "label": "Volume"},
                     {"subsystem": "pool", "label": "Pool"}, {"subsystem": "host", "label": "Host"},
                     {"subsystem": "port", "label": "Port"}],
         "arrayx": [{"subsystem": "device", "label": "Device"}, {"subsystem": "volume", "label": "Volume"}],
         "vmware": [{"subsystem": "vcenter", "label": "vCenter"}, {"subsystem": "esxi", "label": "ESXi"},
                    {"subsystem": "datastore", "label": "Datastore"}, {"subsystem": "vm", "label": "VM"}],
         "brocade": [{"subsystem": "switch", "label": "Switch"}, {"subsystem": "port", "label": "Port"}]}
CLASS_OF = {row["hw_type"]: class_ for class_, rows in PLATFORMS.items() for row in rows}

SAN_MAP = {"type": "switch-storage", "label": "Storage - SAN Switch"}
SERVER_MAP = {"type": "storage-vm-topology", "label": "Storage - Server/VM"}
VM_STORAGE = {"type": "vmware-vm-topology", "label": "VM - Storage"}
ARRAY = "SIM - eseries"
SIBLING = "SIM - eseries - 2"
VCENTER = "SIM - vmware - 2"
SIBLING_VCENTER = "SIM - vmware - 3"
#: Every object of the estate: id -> (name, platform, kind, the root parent NG names for it).
OBJECTS: dict[str, tuple[str, str, str, str | None]] = {
    "s-1": (ARRAY, "eseries", "device", None),
    "v-1": ("vol_oracle_data_01", "eseries", "volume", ARRAY),
    "v-2": ("vol_oracle_redo_01", "eseries", "volume", ARRAY),
    "v-3": ("vol_oracle_data_02", "eseries", "volume", ARRAY),
    "v-4": ("vol_oracle_redo_02", "eseries", "volume", ARRAY),
    "v-5": ("vol_backup_01", "eseries", "volume", ARRAY),
    "p-1": ("Pool_NVMe_Tier0", "eseries", "pool", ARRAY),
    "h-1": ("host_oracle_02", "eseries", "host", ARRAY),
    "ap-1": ("A1", "eseries", "port", ARRAY),
    "e-1": ("esxi-01.production.lab.local", "vmware", "esxi", VCENTER),
    "e-2": ("esxi-03.production.lab.local", "vmware", "esxi", VCENTER),
    "e-3": ("esxi-02.production.lab.local", "vmware", "esxi", VCENTER),
    "m-1": ("lnx-app-001", "vmware", "vm", VCENTER),
    "m-2": ("lnx-app-007", "vmware", "vm", VCENTER),
    "m-3": ("lnx-app-003", "vmware", "vm", VCENTER),
    "m-4": ("lnx-app-009", "vmware", "vm", VCENTER),
    "m-5": ("lnx-app-017", "vmware", "vm", VCENTER),
    "m-6": ("win-app-005", "vmware", "vm", VCENTER),
    "s-2": (SIBLING, "eseries", "device", None),
    "w-3": ("vol_oracle_data_02", "eseries", "volume", SIBLING),
    "f-3": ("esxi-02.production.lab.local", "vmware", "esxi", SIBLING_VCENTER),
    "n-5": ("lnx-app-017", "vmware", "vm", SIBLING_VCENTER),
    "n-6": ("win-app-005", "vmware", "vm", SIBLING_VCENTER),
    "d-1": ("vmfs-prod-01", "vmware", "datastore", VCENTER),
    "d-2": ("vmfs-prod-02", "vmware", "datastore", VCENTER),
    "d-3": ("nfs-iso", "vmware", "datastore", VCENTER),
    "sw-1": ("fab-a-sw01", "brocade", "switch", None),
    "sp-1": ("port 4", "brocade", "port", "fab-a-sw01"),
}
#: The Storage - Server/VM map as NG draws it: (server, vm, volume); lnx-app-001 also maps a volume of its own.
SERVER_PATHS = [("e-1", "m-1", "v-1"), ("e-1", "m-2", "v-1"), ("e-2", "m-3", "v-2"), ("e-2", "m-4", "v-2"),
                ("e-3", "m-5", "v-3"), ("e-3", "m-6", "v-3"), ("e-1", "m-1", "v-4")]
VMS = ["lnx-app-001", "lnx-app-003", "lnx-app-007", "lnx-app-009", "lnx-app-017", "win-app-005"]
DOWN = {"direction": "children"}


def typed(item_id: str) -> dict[str, Any]:
    """One object as NG's typed configuration names it, with its root parent."""
    name, platform, kind, parent = OBJECTS[item_id]
    return {"item_id": item_id, "label": name, "hw_type": platform, "class": CLASS_OF[platform], "subsystem": kind,
            "parent": parent}


def listed(item_id: str) -> dict[str, Any]:
    """One object as NG's relations list it."""
    name, platform, kind, _parent = OBJECTS[item_id]
    return {"item_id": item_id, "label": name, "hw_type": platform, "subsystem": kind, "depth": 1, "is_root": False}


def server_row(server: str, vm: str, volume: str, storage: str = "s-1") -> dict[str, str]:
    return {"Server": OBJECTS[server][0], "Server ID": server, "VM": OBJECTS[vm][0], "VM ID": vm,
            "Storage": OBJECTS[storage][0], "Storage ID": storage, "Volume": OBJECTS[volume][0], "Volume ID": volume}


def san_row() -> dict[str, str]:
    return {"SAN": OBJECTS["sw-1"][0], "SAN ID": "sw-1", "SAN Item": OBJECTS["sp-1"][0], "SAN Item ID": "sp-1",
            "Storage": ARRAY, "Storage ID": "s-1", "Storage Item": OBJECTS["ap-1"][0], "Storage Item ID": "ap-1"}


class Estate:
    """What NG answers in one test."""

    def __init__(self, fake_ng, store, ctx) -> None:
        self.ng = fake_ng
        self.store = store
        self.ctx = ctx

    def labels(self) -> "Estate":
        self.ng.add("GET", "architecture/classes", response=CLASSES)
        for class_, rows in PLATFORMS.items():
            self.ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
        for platform, rows in KINDS.items():
            self.ng.add("GET", f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystems",
                        response=rows)
        return self

    def hold(self, item_id: str) -> ObjectRef:
        """An object ref of this thread, as the search makes it."""
        name, platform, kind, _parent = OBJECTS[item_id]
        ref = ObjectRef(ref=self.store.allocate_ref(self.ctx, "o"), item_id=item_id, class_=CLASS_OF[platform],
                        platform=platform, kind=kind, name=name, verified_by="search", verified_at=SAMPLE_NOW_MS,
                        status="determined", candidates_found=1,
                        origin=Origin(turn_seq=1, how="named", phrase=name))
        self.store.put_object_ref(self.ctx, ref)
        return ref

    def below(self, item_id: str, *children: str, kind: str | None = None) -> "Estate":
        self.ng.add("GET", f"architecture/relations/{item_id}", params={**DOWN, "kind": kind} if kind else DOWN,
                    response={"item": {"item_id": item_id}, "direction": "children",
                              "items": [listed(one) for one in children], "items_dropped": 0})
        return self

    def no_parents_of_kind(self, item_id: str, kind: str) -> "Estate":
        return self.above(item_id, kind=kind)

    def parents(self, item_id: str, *parents: str) -> "Estate":
        """Every parent NG relates the object to, as the tool reads it to tell a part below the object from one beside."""
        self.ng.add("GET", f"architecture/relations/{item_id}", params={"direction": "parents"},
                    response={"item": {"item_id": item_id}, "direction": "parents",
                              "items": [listed(one) for one in parents], "items_dropped": 0})
        return self

    def above(self, item_id: str, *parents: str, kind: str) -> "Estate":
        self.ng.add("GET", f"architecture/relations/{item_id}", params={"direction": "parents", "kind": kind},
                    response={"item": {"item_id": item_id}, "direction": "parents",
                              "items": [listed(one) for one in parents], "items_dropped": 0})
        return self

    def maps(self, platform: str, *types: dict[str, str]) -> "Estate":
        self.ng.add("GET", "exporter/topology/types", params={"class": CLASS_OF[platform], "hw_type": platform},
                    response=list(types))
        return self

    def kind_maps(self, platform: str, kind: str, *types: dict[str, str]) -> "Estate":
        """The maps NG lists for one kind on a platform that records it; with none given, it lists none."""
        self.ng.add("GET", "exporter/topology/types", params={"class": CLASS_OF[platform], "hw_type": platform,
                                                             "subsystem": kind}, response=list(types))
        return self

    def drawn(self, one: dict[str, str], item_id: str, rows: list[dict[str, str]]) -> "Estate":
        """The typed answers are recorded column by column, because the tool asks NG for each map column apart."""
        self.ng.add("POST", "exporter/topology", body={"type": one["type"], "format": "json", "includeItemIds": True,
                                                       "row_item_id": item_id}, response=rows)
        by_column: dict[str, list[str]] = {}
        for row in rows:
            for key, value in row.items():
                if key.endswith(" ID") and value != item_id:
                    ids = by_column.setdefault(key, [])
                    if value not in ids:
                        ids.append(value)
        for ids in by_column.values():
            self.ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True, "properties": []},
                        response=[typed(one) for one in ids])
        return self

    def array(self) -> "Estate":
        """The array: its parts relate to nothing below them, and it has both maps of the lab."""
        parts = ["v-1", "v-2", "v-3", "v-4", "v-5", "p-1", "h-1"]
        self.below("s-1", *parts)
        self.below("s-1", kind="vm")
        self.no_parents_of_kind("s-1", "vm")
        self.below("p-1", "v-1", "v-2", "v-3", "v-4", "v-5")
        self.below("h-1", "v-3")
        for leaf in ("v-1", "v-2", "v-3", "v-4", "v-5"):
            self.below(leaf)
            self.parents(leaf, "s-1", "p-1", *(["h-1"] if leaf == "v-3" else []))
        self.maps("eseries", SAN_MAP, SERVER_MAP)
        self.drawn(SAN_MAP, "s-1", [san_row()])
        self.drawn(SERVER_MAP, "s-1", [server_row(*path) for path in SERVER_PATHS])
        return self

    def bare_volume(self, item_id: str) -> "Estate":
        """A volume NG relates nothing below, on an array with both maps of the lab."""
        platform = OBJECTS[item_id][1]
        self.below(item_id, kind="vm")
        self.below(item_id)
        self.no_parents_of_kind(item_id, "vm")
        self.maps(platform, SAN_MAP, SERVER_MAP)
        self.drawn(SAN_MAP, item_id, [])
        return self

    def map_reads(self) -> list[str]:
        """The maps read, by type, in the order they were read."""
        return [body["type"] for method, path, body in self.ng.requests
                if method == "POST" and path == "exporter/topology"]


@pytest.fixture
def estate(fake_ng, store, ctx) -> Estate:
    return Estate(fake_ng, store, ctx)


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
def run(ctx, store, fake_ng, clock, labelled):
    def call(name: str, args: dict[str, Any], *, sentence: str | None = None):
        outcome = call_tool(name, tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(), clock=clock), store,
                            fake_ng, args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        return outcome

    return call


@pytest.fixture
def compose(ctx, store, fake_ng, clock):
    """Composes claims as a turn would; results its own tools just made are fresh and need no access check."""

    def claims(*drafts: dict[str, Any], fresh: list[str], refused: tuple[Any, ...] = ()) -> list[dict[str, Any]]:
        seen = [SeenRefusal.of(one.tool, one.refusal.code, one.refusal.message, refs=one.refs_in,
                               detail=one.refusal.detail) for one in refused]
        env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                         fresh_results=set(fresh), refusals=seen)
        message = build_message(compose_answer(list(drafts), env), thread_id=ctx.thread_id, turn_seq=1,
                                created_at=clock(), trace=[], usage=None, turn_ms=0)
        problems = schemas.errors(message, "message")
        assert not problems, problems
        return message["claims"]

    return claims


@pytest.fixture
def tools(world) -> Registry:
    """The real relation tools, and a search that finds each object of the estate by its name, once."""
    registry = Registry()

    @registry.tool("search_objects")
    def search_objects(tctx, store, ng, args):
        found = [item_id for item_id, one in OBJECTS.items() if one[0] == args["query"]]
        summaries = []
        for item_id in found:
            name, platform, kind, _parent = OBJECTS[item_id]
            obj = ObjectRef(ref=store.allocate_ref(tctx.call, "o"), item_id=item_id, class_=CLASS_OF[platform],
                            platform=platform, kind=kind, name=name, verified_by="search",
                            verified_at=tctx.now_ms(), status="determined" if len(found) == 1 else "candidate",
                            candidates_found=len(found),
                            origin=Origin(turn_seq=tctx.call.turn_seq, how="named", phrase=args["query"]))
            store.put_object_ref(tctx.call, obj)
            summaries.append(obj.summary())
        groups = [{"name": args["query"], "refs": [one.ref for one in summaries]}] if len(summaries) > 1 else []
        return ToolAnswer(tool="search_objects", refs_out=RefsOut(object_refs=summaries),
                          summary={"candidates_found": len(found)},
                          extras={"candidates": [one.to_json() for one in summaries], "same_name_groups": groups})

    for name in ("relations", "topology", "list_topology_types"):
        registry.tool(name)(getattr(relations_tools, name))
    world.registry = registry
    return registry


@pytest.fixture
def ask(runtime, tools, labelled) -> Callable[..., tuple[dict[str, Any], ScriptedAdapter]]:
    """One turn with a scripted model over the real relation tools, as the chat runs it."""
    counter = {"n": 0}

    def call(message: str, steps: list[Any], *, language: str | None = "en", **fields: Any):
        counter["n"] += 1
        adapter = ScriptedAdapter(steps, language=language)
        request = ask_request(message, credentials=credentials(model=turn_world.model_config()),
                              turn_token=f"turn-{counter['n']}", **fields)
        answer = run_turn(request, runtime, adapter_factory=lambda choice: adapter, registry=tools, environ={})
        return answer, adapter

    return call
