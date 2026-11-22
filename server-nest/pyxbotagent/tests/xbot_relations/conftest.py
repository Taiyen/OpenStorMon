"""A made-up storage array with its volumes, pools, datastores and VMs, for reading several relations down."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.base import SeenRefusal
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx, turn_world
from pyxbotagent.testing.fake_ng import Recording
from pyxbotagent.tools import identity
from pyxbotagent.tools import relations as relations_tools
from pyxbotagent.tools.registry import call_tool

CLASSES = [
    {"class": "storage", "label": "Storage", "active": True},
    {"class": "virtualization", "label": "Server", "active": True},
]
PLATFORMS = {
    "storage": [{"hw_type": "arrayx", "label": "Array X"}],
    "virtualization": [{"hw_type": "virtx", "label": "Virt X"}],
}
KINDS = {
    "arrayx": [{"subsystem": "device", "label": "Device"}, {"subsystem": "volume", "label": "Volume"},
               {"subsystem": "pool", "label": "Pool"}, {"subsystem": "host", "label": "Host"},
               {"subsystem": "drive", "label": "Drive"}],
    "virtx": [{"subsystem": "datastore", "label": "Datastore"}, {"subsystem": "vm", "label": "VM"},
              {"subsystem": "esx", "label": "Hypervisor"}, {"subsystem": "esx_vm", "label": "VM on Hypervisor"}],
}
CLASS_OF = {row["hw_type"]: class_ for class_, rows in PLATFORMS.items() for row in rows}
DOWN = {"direction": "children"}
UP = {"direction": "parents"}


class Estate:
    """The recorded NG of one test and the refs its thread holds."""

    def __init__(self, fake_ng, store, ctx, *, definitions: bool = True) -> None:
        self.ng = fake_ng
        self.store = store
        self.ctx = ctx
        self.cards: dict[str, dict[str, Any]] = {}
        self.ups: dict[str, Recording] = {}
        self.ups_given: set[str] = set()
        if definitions:
            self.define()

    def define(self) -> None:
        """NG's definitions of the two platforms, as the public API answers them."""
        self.ng.add("GET", "architecture/classes", response=CLASSES)
        for class_, rows in PLATFORMS.items():
            self.ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
        for platform, rows in KINDS.items():
            self.ng.add("GET", f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystems",
                        response=rows)

    def hold(self, item_id: str, name: str, platform: str, kind: str) -> ObjectRef:
        """An object ref of this thread, as search_objects would have made it."""
        self._card(self.row(item_id, name, platform, kind))
        ref = ObjectRef(ref=self.store.allocate_ref(self.ctx, "o"), item_id=item_id, class_=CLASS_OF[platform],
                        platform=platform, kind=kind, name=name, verified_by="search", verified_at=SAMPLE_NOW_MS,
                        status="determined", candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase=name))
        self.store.put_object_ref(self.ctx, ref)
        return ref

    def below(self, item: str | dict[str, Any], *rows: dict[str, Any], hidden: int = 0,
              kind: str | None = None) -> "Estate":
        """What NG lists as the children of one object, given by id or row; each child lists it among its parents."""
        above = self._card(item)
        item_id = above["item_id"]
        params = {**DOWN, "kind": kind} if kind else DOWN
        self.ng.add("GET", f"architecture/relations/{item_id}", params=params,
                    response={"item": {"item_id": item_id}, "direction": "children", "items": list(rows),
                              "items_dropped": hidden})
        if kind is None:
            for one in rows:
                self._card(one)
                parents = self._up(one["item_id"]).response["items"]
                if one["item_id"] not in self.ups_given and all(up["item_id"] != item_id for up in parents):
                    parents.append(above)
        return self

    def up(self, item_id: str, *rows: dict[str, Any], hidden: int = 0,
           error: dict[str, Any] | None = None) -> "Estate":
        """What NG lists as all the parents of one object, in place of what the children recorded make it."""
        recording = self._up(item_id)
        self.ups_given.add(item_id)
        if error is not None:
            recording.response, recording.error = None, dict(error)
        else:
            recording.response = {"item": {"item_id": item_id}, "direction": "parents",
                                  "items": [self._card(one) for one in rows], "items_dropped": hidden}
        return self

    def _card(self, item: str | dict[str, Any]) -> dict[str, Any]:
        """The row an object is listed by among the parents of others, filled in once its row is seen."""
        item_id = item if isinstance(item, str) else item["item_id"]
        card = self.cards.setdefault(item_id, {"item_id": item_id})
        if isinstance(item, dict):
            card.update(item)
        return card

    def _up(self, item_id: str) -> Recording:
        """NG's answer for the parents of one object: recorded once, and grown as children are recorded."""
        if item_id not in self.ups:
            self.ups[item_id] = Recording(method="GET", path=f"architecture/relations/{item_id}", params=dict(UP),
                                          response={"item": {"item_id": item_id}, "direction": "parents",
                                                    "items": [], "items_dropped": 0})
            self.ng.add_recording(self.ups[item_id])
        return self.ups[item_id]

    def above(self, item_id: str, *rows: dict[str, Any], kind: str) -> "Estate":
        """What NG lists as the parents of one kind of one object."""
        self.ng.add("GET", f"architecture/relations/{item_id}", params={"direction": "parents", "kind": kind},
                    response={"item": {"item_id": item_id}, "direction": "parents", "items": list(rows),
                              "items_dropped": 0})
        return self

    @staticmethod
    def row(item_id: str, name: str, platform: str, kind: str) -> dict[str, Any]:
        """One object as NG's relations list it."""
        return {"item_id": item_id, "label": name, "hw_type": platform, "subsystem": kind, "depth": 1,
                "is_root": False}

    def refused(self, item_id: str, status: int) -> "Estate":
        self.ng.add("GET", f"architecture/relations/{item_id}", params=DOWN,
                    error={"status": status, "body": "refused"})
        return self

    def maps(self, platform: str, *types: dict[str, str]) -> "Estate":
        self.ng.add("GET", "exporter/topology/types", params={"class": CLASS_OF[platform], "hw_type": platform},
                    response=list(types))
        return self

    def storage_with_datastores(self) -> ObjectRef:
        """stor-a with a host, a pool and two volumes, each volume holding a datastore and vm-2 on both of them."""
        row = self.row
        stor = self.hold("s-1", "stor-a", "arrayx", "device")
        self.below("s-1", row("h-1", "ha-1", "arrayx", "host"), row("p-1", "pool-1", "arrayx", "pool"),
                   row("v-1", "vol-1", "arrayx", "volume"), row("v-2", "vol-2", "arrayx", "volume"))
        for kind in ("vm", "datastore"):
            self.below("s-1", kind=kind)
            self.above("s-1", kind=kind)
        self.below("h-1", row("v-1", "vol-1", "arrayx", "volume"))
        self.below("p-1", row("v-1", "vol-1", "arrayx", "volume"), row("v-2", "vol-2", "arrayx", "volume"))
        self.below("v-1", row("d-1", "ds-1", "virtx", "datastore"))
        self.below("v-2", row("d-2", "ds-2", "virtx", "datastore"))
        self.below("d-1", row("m-1", "vm-1", "virtx", "vm"), row("m-2", "vm-2", "virtx", "vm"))
        self.below("d-2", row("m-2", "vm-2", "virtx", "vm"))
        # never reached from stor-a: the hypervisor is above vol-1, not below the array
        self.below(row("e-1", "esx-1", "virtx", "esx"), row("v-1", "vol-1", "arrayx", "volume"),
                   row("m-3", "vm-3", "virtx", "vm"))
        self.below(row("d-3", "ds-3", "virtx", "datastore"), row("m-3", "vm-3", "virtx", "vm"))
        self.maps("arrayx")
        return stor

    def read_below(self) -> list[str]:
        """The objects whose children were read, in the order they were read."""
        return self._read(DOWN)

    def read_above(self) -> list[str]:
        """The objects whose parents were read, in the order they were read."""
        return self._read(UP)

    def _read(self, params: dict[str, Any]) -> list[str]:
        return [path.rsplit("/", 1)[1] for method, path, payload in self.ng.requests
                if method == "GET" and path.startswith("architecture/relations/") and payload == params]


@pytest.fixture(autouse=True)
def metadata_cache(clock) -> NgMetadataCache:
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture
def estate(fake_ng, store, ctx) -> Estate:
    return Estate(fake_ng, store, ctx)


@pytest.fixture
def run(ctx, store, fake_ng, clock):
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
        composed = compose_answer(list(drafts), env)
        message = build_message(composed, thread_id=ctx.thread_id, turn_seq=1, created_at=clock(), trace=[],
                                usage=None, turn_ms=0)
        problems = schemas.errors(message, "message")
        assert not problems, problems
        return message["claims"]

    return claims


@pytest.fixture
def world_estate(fake_ng, store, ctx, world, monkeypatch) -> Estate:
    """The same estate for a whole turn, with the real relation tools and a stand-in search that finds stor-a."""
    for name in ("relations", "list_topology_types", "topology"):
        world.registry.tool(name)(getattr(relations_tools, name))
    monkeypatch.setitem(turn_world.OBJECTS, "stor-a", [{"item_id": "s-1", "name": "stor-a", "platform": "arrayx",
                                                        "kind": "device", "parent": "site-a"}])
    # asked before the turn, so these definitions are the ones NG answers first
    return Estate(fake_ng, store, ctx)
