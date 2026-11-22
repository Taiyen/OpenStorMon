"""Fixtures for the relation tools: a small made-up installation, no real data."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import identity
from pyxbotagent.tools.registry import call_tool

CLASSES = [
    {"class": "virtualization", "label": "Virtualization", "active": True},
    {"class": "san", "label": "SAN", "active": True},
]
PLATFORMS = {
    "virtualization": [{"hw_type": "vmware", "label": "VMware"}],
    "san": [{"hw_type": "sanbrcd", "label": "Brocade"}],
}
KINDS = {
    "vmware": [{"subsystem": "vm", "label": "VMs"}, {"subsystem": "esxi", "label": "ESXi"},
               {"subsystem": "cluster", "label": "Clusters"}, {"subsystem": "datastore", "label": "Datastores"}],
    "sanbrcd": [{"subsystem": "switch", "label": "Switches"}, {"subsystem": "sanport", "label": "Ports"},
                {"subsystem": "fabric", "label": "Fabrics"}],
}
CLASS_OF = {row["hw_type"]: class_ for class_, rows in PLATFORMS.items() for row in rows}


class Estate:
    """The recorded NG of one test and the refs its thread holds."""

    def __init__(self, fake_ng, store, ctx) -> None:
        self.ng = fake_ng
        self.store = store
        self.ctx = ctx

    def architecture(self) -> "Estate":
        ng = self.ng
        ng.add("GET", "architecture/classes", response=CLASSES)
        for class_, rows in PLATFORMS.items():
            ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
        for platform, rows in KINDS.items():
            ng.add("GET", f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystems", response=rows)
        return self

    def hold(self, item_id: str, name: str, platform: str, kind: str, *, status: str = "determined") -> ObjectRef:
        """An object ref of this thread, as search_objects would have made it."""
        ref = ObjectRef(ref=self.store.allocate_ref(self.ctx, "o"), item_id=item_id, class_=CLASS_OF[platform],
                        platform=platform, kind=kind, name=name, verified_by="search", verified_at=SAMPLE_NOW_MS,
                        status=status, candidates_found=1 if status == "determined" else 2,
                        origin=Origin(turn_seq=1, how="named", phrase=name))
        self.store.put_object_ref(self.ctx, ref)
        return ref

    def relations(self, item_id: str, params: dict[str, Any], items: list[dict[str, Any]], *,
                  hidden: int = 0) -> "Estate":
        self.ng.add("GET", f"architecture/relations/{item_id}", params=params,
                    response={"item": {"item_id": item_id}, "direction": params["direction"], "items": items,
                              "items_dropped": hidden})
        return self

    @staticmethod
    def related(item_id: str, name: str, platform: str, kind: str, depth: int = 1) -> dict[str, Any]:
        return {"item_id": item_id, "label": name, "hw_type": platform, "subsystem": kind, "depth": depth,
                "is_root": False}

    def paths(self, method: str | None = None) -> list[str]:
        return [path for asked, path, _payload in self.ng.requests if method is None or asked == method]

    def bodies(self, path: str) -> list[Any]:
        return [payload for _asked, asked_path, payload in self.ng.requests if asked_path == path]


@pytest.fixture(autouse=True)
def metadata_cache(clock) -> NgMetadataCache:
    """NG's metadata cache of one test, on the test's clock; the process cache is left alone."""
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture
def estate(fake_ng, store, ctx) -> Estate:
    return Estate(fake_ng, store, ctx)


@pytest.fixture
def words() -> StaticCatalog:
    return StaticCatalog(kind_words={"port": [("sanbrcd", "sanport")], "virtual machine": [("vmware", "vm")]})


@pytest.fixture
def run(ctx, store, fake_ng, words, clock):
    def call(name: str, args: dict[str, Any], *, sentence: str | None = None):
        outcome = call_tool(name, tool_ctx(call=ctx, sentence=sentence, catalog=words, clock=clock), store, fake_ng,
                            args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        return outcome

    return call


@pytest.fixture
def compose(ctx, store, fake_ng, clock):
    """Composes claims on stored results; `fresh` marks results this turn's own tools just made (no access check)."""

    def claims(*drafts: dict[str, Any], fresh: list[str]) -> list[dict[str, Any]]:
        env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                         fresh_results=set(fresh))
        composed = compose_answer(list(drafts), env)
        message = build_message(composed, thread_id=ctx.thread_id, turn_seq=1, created_at=clock(), trace=[],
                                usage=None, turn_ms=0)
        problems = schemas.errors(message, "message")
        assert not problems, problems
        return message["claims"]

    return claims

