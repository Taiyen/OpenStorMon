"""Fixtures of the answer tests: a small NG estate, held objects, schema-checked tool calls, stored results made by
hand, and the composer run over drafts. Every name, id and number is made up."""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.base import SeenRefusal
from pyxbotagent.core import schemas
from pyxbotagent.core.parts import Coverage, EmptyMeaning, Narrowed
from pyxbotagent.core.refs import (Column, Freshness, GrainCount, ObjectRef, Order, Origin, Recipe, Result, Selection,
                                   SelectionOrigin, Subject, pending_data)
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import identity
from pyxbotagent.tools import state  # noqa: F401 - registers the tools
from pyxbotagent.tools.registry import call_tool

CLASSES = [{"class": "virtualization", "label": "Virtualization", "active": True},
           {"class": "storage", "label": "Storage", "active": True},
           {"class": "network", "label": "LAN", "active": True}]
PLATFORMS = {"virtualization": [{"hw_type": "vmware", "label": "VMware"}, {"hw_type": "hyperv", "label": "Hyper-V"}],
             "storage": [{"hw_type": "3par", "label": "HPE 3PAR"}, {"hw_type": "unity", "label": "Dell Unity"}],
             "network": [{"hw_type": "fortigate", "label": "FortiGate"}]}
KINDS = {"vmware": [{"subsystem": "vm", "label": "VM"}, {"subsystem": "host", "label": "Host"}],
         "hyperv": [{"subsystem": "vm", "label": "VM"}],
         "3par": [{"subsystem": "pool", "label": "Pool"}, {"subsystem": "device", "label": "Device"}],
         "unity": [{"subsystem": "pool", "label": "Pool"}, {"subsystem": "device", "label": "Device"}],
         "fortigate": [{"subsystem": "device", "label": "Device"}]}
CLASS_OF = {row["hw_type"]: class_ for class_, rows in PLATFORMS.items() for row in rows}


def status_row(item_id: str, name: str, status: str | None, *, platform: str = "3par", kind: str = "device",
               ignored: bool = False, connection: str | None = "ok", data: str | None = "ok", note: str | None = None,
               updated: int | None = SAMPLE_NOW_MS - 60_000) -> dict[str, Any]:
    """One row of NG's status page."""
    return {"item_id": item_id, "label": name, "hw_type": platform, "subsystem": kind, "status": status,
            "connection_status": connection, "data_status": data, "ignored": ignored, "note": note,
            "updatedAt": updated}


class Kit:
    """The estate, held objects and hand-made results of one test."""

    def __init__(self, store, ctx, clock, fake_ng) -> None:
        self.store, self.ctx, self.clock, self.ng = store, ctx, clock, fake_ng
        self.fresh: set[str] = set()
        self.refusals: list[SeenRefusal] = []

    def architecture(self) -> "Kit":
        self.ng.add("GET", "architecture/classes", response=CLASSES)
        for class_, rows in PLATFORMS.items():
            self.ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
        for platform, rows in KINDS.items():
            self.ng.add("GET", f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystems",
                        response=rows)
        return self

    def obj(self, name: str, item_id: str, *, platform: str = "3par", kind: str = "device",
            how: str = "named") -> ObjectRef:
        made = ObjectRef(ref=self.store.allocate_ref(self.ctx, "o"), item_id=item_id, class_=CLASS_OF.get(platform),
                         platform=platform, kind=kind, name=name, verified_by="search", verified_at=SAMPLE_NOW_MS,
                         status="determined", candidates_found=1,
                         origin=Origin(turn_seq=1, how=how, phrase=name if how == "named" else None))
        self.store.put_object_ref(self.ctx, made)
        return made

    def selection(self, objects: list[ObjectRef]) -> Selection:
        """A whole set of held objects, as a listing of devices keeps it."""
        grains: dict[tuple[str, str], int] = {}
        for one in objects:
            grains[(one.platform, one.kind)] = grains.get((one.platform, one.kind), 0) + 1
        made = Selection(ref=self.store.allocate_ref(self.ctx, "s"), recipe=Recipe(tool="devices", args={}),
                         item_ids=[one.item_id for one in objects],
                         grains=[GrainCount(platform=platform, kind=kind, count=count)
                                 for (platform, kind), count in grains.items()],
                         order=Order(label="in the order NG listed them"), complete=True, total_count=len(objects),
                         origin=SelectionOrigin(turn_seq=1, operation="tool"), created_at=self.clock())
        self.store.put_selection(self.ctx, made)
        return made

    def run(self, name: str, args: dict[str, Any], *, sentence: str | None = None):
        outcome = call_tool(name, tool_ctx(call=self.ctx, sentence=sentence, catalog=StaticCatalog(),
                                           clock=self.clock), self.store, self.ng, args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        if outcome.answer is not None and outcome.answer.refs_out.result_ref:
            self.fresh.add(outcome.answer.refs_out.result_ref)
        return outcome

    def stored(self, ref: str):
        return self.store.get_result(self.ctx, ref), self.store.read_result_data(self.ctx, ref)

    def result(self, tool: str, data: Any, *, args: dict[str, Any] | None = None, shape: str = "rows",
               window: Any = None, subject: Subject | None = None, rows: int = 0, columns: list[Column] | None = None,
               empty: EmptyMeaning | None = None, narrowed: Narrowed | None = None, complete: bool = True,
               coverage: Coverage | None = None, summary: dict[str, Any] | None = None,
               missing: list[str] | None = None) -> Result:
        now = self.clock()
        made = Result(ref=self.store.allocate_ref(self.ctx, "r"), tool=tool,
                      recipe=Recipe(tool=tool, args=dict(args or {}), window=window), subject=subject or Subject(),
                      shape=shape, columns=list(columns or []), row_count=rows, summary=dict(summary or {}),
                      window=window, values_mode="avg" if tool == "read_metrics" else None, empty=empty,
                      narrowed=narrowed, complete=complete, coverage=coverage, missing_ids=list(missing or []),
                      freshness=Freshness(read_at=now), data=pending_data(now), created_at=now)
        kept = self.store.put_result(self.ctx, made, data)
        self.fresh.add(kept.ref)
        return kept

    def env(self, *, asked: Any = None, named: list[Any] | None = None) -> ComposeEnv:
        env = ComposeEnv(ctx=self.ctx, store=self.store, ng=self.ng, clock=self.clock, turn_seq=1,
                         catalog=StaticCatalog(), fresh_results=set(self.fresh), asked=asked, named=named or [])
        env.refusals = list(self.refusals)
        return env

    def compose(self, *drafts: dict[str, Any], asked: Any = None, named: list[Any] | None = None):
        """(the message, the composed parts) of an answer over these drafts; the message is schema-checked."""
        env = self.env(asked=asked, named=named)
        composed = compose_answer(list(drafts), env)
        message = build_message(composed, thread_id=self.ctx.thread_id, turn_seq=1, created_at=self.clock(),
                                trace=[], usage=None, turn_ms=0)
        assert not schemas.errors(message, "message")
        for claim in message["claims"]:
            print(f"{claim['kind']} {claim['verification']['passed']}: {claim['text']}")  # shown when a test fails
        return message, composed


@pytest.fixture(autouse=True)
def metadata_cache(clock):
    """NG's metadata cache of one test, on the test's clock; the process cache is left alone."""
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture
def bench(store, ctx, clock, fake_ng) -> Kit:
    return Kit(store, ctx, clock, fake_ng)


@pytest.fixture
def rows() -> SimpleNamespace:
    return SimpleNamespace(status=status_row)
