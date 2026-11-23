"""Fixtures for the state tool tests: a fake NG estate, object refs, and schema-checked tool calls."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.core import schemas
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import identity
from pyxbotagent.tools import state  # noqa: F401 - registers the tools
from pyxbotagent.tools.registry import call_tool

CLASSES = [
    {"class": "virtualization", "label": "Virtualization", "active": True},
    {"class": "storage", "label": "Storage", "active": True},
]
PLATFORMS = {
    "virtualization": [{"hw_type": "vmware", "label": "VMware"}, {"hw_type": "hyperv", "label": "Hyper-V"}],
    "storage": [{"hw_type": "3par", "label": "HPE 3PAR"}],
}
KINDS = {
    "vmware": [{"subsystem": "vm", "label": "VMs"}, {"subsystem": "host", "label": "Hosts"}],
    "hyperv": [{"subsystem": "vm", "label": "VMs"}],
    "3par": [{"subsystem": "pool", "label": "Pools"}, {"subsystem": "volume", "label": "Volumes"}],
}
CLASS_OF = {row["hw_type"]: class_ for class_, rows in PLATFORMS.items() for row in rows}


class Estate:
    def __init__(self, fake_ng) -> None:
        self.ng = fake_ng

    def architecture(self) -> "Estate":
        ng = self.ng
        ng.add("GET", "architecture/classes", response=CLASSES)
        for class_, rows in PLATFORMS.items():
            ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
        for platform, rows in KINDS.items():
            ng.add("GET", f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystems", response=rows)
        return self

    def asked(self, path: str) -> list[Any]:
        return [payload for _method, asked, payload in self.ng.requests if asked == path]


@pytest.fixture(autouse=True)
def metadata_cache(clock) -> NgMetadataCache:
    """NG's metadata cache of one test, on the test's clock; the process cache is left alone."""
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture
def estate(fake_ng) -> Estate:
    return Estate(fake_ng)


@pytest.fixture
def put_object(store, ctx):
    def put(item_id: str, name: str, *, platform: str = "vmware", kind: str = "vm") -> str:
        ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_=CLASS_OF.get(platform),
                        platform=platform, kind=kind, name=name, verified_by="search", verified_at=SAMPLE_NOW_MS,
                        status="determined", candidates_found=1,
                        origin=Origin(turn_seq=1, how="named", phrase=name, from_ref=None, matched_words=None))
        store.put_object_ref(ctx, ref)
        return ref.ref

    return put


@pytest.fixture
def run(ctx, store, fake_ng, clock):
    def call(name: str, args: dict[str, Any], *, sentence: str | None = None):
        outcome = call_tool(name, tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(), clock=clock), store,
                            fake_ng, args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        return outcome

    return call


@pytest.fixture
def stored(store, ctx):
    def read(ref: str):
        result = store.get_result(ctx, ref)
        schemas.validate(result.to_json(), "result#/$defs/Result")
        return result, store.read_result_data(ctx, ref)

    return read
