"""A small stand-in installation for the claim tests, whose every name and id is a placeholder."""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.base import SeenRefusal
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import Freshness, ObjectRef, Origin, Recipe, Result, Subject, pending_data
from pyxbotagent.testing import StaticCatalog, turn_world
from pyxbotagent.testing.fake_ng import MissingRecording, normalize_path
from pyxbotagent.tools import identity
from pyxbotagent.tools.registry import Registry
from pyxbotagent.testing.ng_rows import search_parents

CLASSES = [{"class": "virtualization", "label": "Server", "active": True},
           {"class": "storage", "label": "Storage", "active": True}]
PLATFORMS = {
    "virtualization": [{"hw_type": "linux", "label": "OS Agent"}, {"hw_type": "solaris", "label": "Solaris"},
                       {"hw_type": "vmware", "label": "VMware"}, {"hw_type": "hyperv", "label": "Hyper-V"},
                       {"hw_type": "morpheus", "label": "Morpheus"}],
    "storage": [{"hw_type": "compellent", "label": "Compellent"}, {"hw_type": "rubrik", "label": "Rubrik"}],
}
KINDS = {
    "linux": [{"subsystem": "server", "label": "Server"}, {"subsystem": "fs", "label": "Filesystem"}],
    "solaris": [{"subsystem": "osagent", "label": "OS Agent"}, {"subsystem": "cdom", "label": "CDOM"}],
    "vmware": [{"subsystem": "vm", "label": "VM"}, {"subsystem": "esxi", "label": "ESXi"}],
    "hyperv": [{"subsystem": "vm", "label": "VM"}],
    "morpheus": [{"subsystem": "host", "label": "Host"}, {"subsystem": "vm", "label": "VM"}],
    "compellent": [{"subsystem": "pool", "label": "Pool"}],
    "rubrik": [{"subsystem": "pool", "label": "Pool"}],
}
CLASS_OF = {row["hw_type"]: class_ for class_, rows in PLATFORMS.items() for row in rows}


def record_estate(ng) -> None:
    ng.add("GET", "architecture/classes", response=CLASSES)
    for class_, rows in PLATFORMS.items():
        ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
    for platform, rows in KINDS.items():
        ng.add("GET", f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystems", response=rows)


SEARCH_PATH = "architecture/search"


@pytest.fixture
def fake_ng(fake_ng):
    """A search a test did not record finds nothing."""
    play = fake_ng._play

    def answer(method, path, payload):
        try:
            return play(method, path, payload)
        except MissingRecording:
            if method == "GET" and normalize_path(path) == SEARCH_PATH:
                return search_answer()
            raise

    fake_ng._play = answer
    return fake_ng


@pytest.fixture
def ng_definitions(fake_ng, clock, tctx):
    """This installation's definitions in place of the shared world's, read into a cache of the test's own."""
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    record_estate(fake_ng)
    identity.ng_metadata(tctx, fake_ng).all_kinds()
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture
def world() -> turn_world.World:
    """A turn's tools are the real ones each test registers, never the shared world's stand-ins."""
    held = turn_world.World()
    held.registry = Registry()
    return held


def search_answer(*rows: dict[str, Any]) -> dict[str, Any]:
    return {"metadata": {"start": 0, "end": 199, "max": max(len(rows) - 1, 0), "page": 0}, "items": list(rows)}


def host(item_id: str, name: str, parent: str) -> dict[str, Any]:
    return {"item_id": item_id, "label": name, "hw_type": "morpheus", "subsystem": "host", "class": "virtualization",
            **search_parents(parent, f"p-{parent}")}


@pytest.fixture
def made():
    """Answers of this installation as NG writes them."""
    return SimpleNamespace(search_answer=search_answer, host=host, SEARCH_READ=identity.SEARCH_READ)


class Bench:
    """Held objects and stored results made by hand, and the composer run over drafts of them."""

    def __init__(self, store, ctx, clock, fake_ng) -> None:
        self.store, self.ctx, self.clock, self.ng = store, ctx, clock, fake_ng
        self.fresh: set[str] = set()

    def obj(self, name: str, item_id: str, *, platform: str = "vmware", kind: str = "vm",
            how: str = "named") -> ObjectRef:
        made = ObjectRef(ref=self.store.allocate_ref(self.ctx, "o"), item_id=item_id, platform=platform, kind=kind,
                         name=name, verified_by="search", verified_at=self.clock(), status="determined",
                         candidates_found=1, origin=Origin(turn_seq=1, how=how, phrase=name))
        self.store.put_object_ref(self.ctx, made)
        return made

    def result(self, tool: str, rows: list[dict[str, Any]], *, args: dict[str, Any], subject: Subject,
               shape: str = "rows", complete: bool = True) -> Result:
        now = self.clock()
        made = Result(ref=self.store.allocate_ref(self.ctx, "r"), tool=tool, recipe=Recipe(tool=tool, args=args),
                      subject=subject, shape=shape, columns=[], row_count=len(rows), summary={}, window=None,
                      complete=complete, freshness=Freshness(read_at=now), data=pending_data(now), created_at=now)
        kept = self.store.put_result(self.ctx, made, {"rows": rows})
        self.fresh.add(kept.ref)
        return kept

    def compose(self, *drafts: dict[str, Any], refusals: tuple[SeenRefusal, ...] = ()) -> dict[str, Any]:
        env = ComposeEnv(ctx=self.ctx, store=self.store, ng=self.ng, clock=self.clock, turn_seq=1,
                         catalog=StaticCatalog(), fresh_results=set(self.fresh), refusals=list(refusals))
        message = build_message(compose_answer(list(drafts), env), thread_id=self.ctx.thread_id, turn_seq=1,
                                created_at=self.clock(), trace=[], usage=None, turn_ms=0)
        assert not schemas.errors(message, "message")
        return message


@pytest.fixture
def bench(store, ctx, clock, fake_ng) -> Bench:
    return Bench(store, ctx, clock, fake_ng)
