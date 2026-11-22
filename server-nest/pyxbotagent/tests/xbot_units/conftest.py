"""The names and numbers replay what the .40 lab showed; the rest of the estate is made up."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import (Freshness, GrainCount, MeasureOrigin, MeasureRef, ObjectRef, Order, Origin, Recipe,
                                   Result, Selection, SelectionOrigin, Subject, pending_data)
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import identity, measure, state  # noqa: F401 - registers the tools
from pyxbotagent.tools.registry import call_tool

CLASSES = [{"class": "virtualization", "label": "Virtualization", "active": True},
           {"class": "storage", "label": "Storage", "active": True}]
PLATFORMS = {"virtualization": [{"hw_type": "vmware", "label": "VMware"}, {"hw_type": "proxmox", "label": "Proxmox"}],
             "storage": [{"hw_type": "3par", "label": "3PAR"}, {"hw_type": "nimble", "label": "HPE Nimble"},
                         {"hw_type": "datadomain", "label": "EMC Datadomain"}]}
KINDS = {"vmware": [{"subsystem": "esxi", "label": "ESXi"}], "proxmox": [{"subsystem": "node", "label": "Node"}],
         "3par": [{"subsystem": "device", "label": "Device"}], "nimble": [{"subsystem": "device", "label": "Device"}],
         "datadomain": [{"subsystem": "device", "label": "Device"}]}
CLASS_OF = {row["hw_type"]: class_ for class_, rows in PLATFORMS.items() for row in rows}


@pytest.fixture(autouse=True)
def metadata_cache(clock) -> NgMetadataCache:
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


class Bench:
    """NG's listings, measure refs, schema-checked tool calls and the composed answer of one test."""

    def __init__(self, store, ctx, clock, fake_ng) -> None:
        self.store, self.ctx, self.clock, self.ng = store, ctx, clock, fake_ng
        self.fresh: set[str] = set()

    def architecture(self) -> "Bench":
        self.ng.add("GET", "architecture/classes", response=CLASSES)
        for class_, rows in PLATFORMS.items():
            self.ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
        for platform, rows in KINDS.items():
            self.ng.add("GET", f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystems",
                        response=rows)
        return self

    def metric(self, platform: str, kind: str, key: str, label: str, unit: str, *,
               precision: int | None = None) -> str:
        ref = MeasureRef(ref=self.store.allocate_ref(self.ctx, "m"), measure_kind="metric",
                         grain=Grain(class_=CLASS_OF.get(platform), platform=platform, kind=kind), key=key,
                         unit=unit, label=label, direction="higher_is_worse", source="ng-metadata",
                         precision=precision, origin=MeasureOrigin(turn_seq=1, how="capabilities"))
        self.store.put_measure_ref(self.ctx, ref)
        return ref.ref

    def obj(self, name: str, item_id: str, *, platform: str, kind: str) -> ObjectRef:
        made = ObjectRef(ref=self.store.allocate_ref(self.ctx, "o"), item_id=item_id, class_=CLASS_OF.get(platform),
                         platform=platform, kind=kind, name=name, verified_by="search", verified_at=SAMPLE_NOW_MS,
                         status="determined", candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase=name))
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

    def result(self, tool: str, data: Any, *, shape: str = "rows", subject: Subject | None = None,
               summary: dict[str, Any] | None = None, rows: int = 0) -> Result:
        """A stored result made by hand, for a read whose door the test does not replay."""
        now = self.clock()
        made = Result(ref=self.store.allocate_ref(self.ctx, "r"), tool=tool, recipe=Recipe(tool=tool, args={}),
                      subject=subject or Subject(), shape=shape, columns=[], row_count=rows,
                      summary=dict(summary or {}), window=None, values_mode=None, empty=None, narrowed=None,
                      complete=True, coverage=None, missing_ids=[], freshness=Freshness(read_at=now),
                      data=pending_data(now), created_at=now)
        kept = self.store.put_result(self.ctx, made, data)
        self.fresh.add(kept.ref)
        return kept

    def run(self, name: str, args: dict[str, Any], *, sentence: str | None = None):
        outcome = call_tool(name, tool_ctx(call=self.ctx, sentence=sentence, catalog=StaticCatalog(),
                                           clock=self.clock), self.store, self.ng, args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        assert outcome.ok, outcome.to_json()
        if outcome.answer.refs_out.result_ref:
            self.fresh.add(outcome.answer.refs_out.result_ref)
        return outcome.answer

    def compose(self, *drafts: dict[str, Any]) -> dict[str, Any]:
        env = ComposeEnv(ctx=self.ctx, store=self.store, ng=self.ng, clock=self.clock, turn_seq=1,
                         catalog=StaticCatalog(), fresh_results=set(self.fresh))
        message = build_message(compose_answer(list(drafts), env), thread_id=self.ctx.thread_id, turn_seq=1,
                                created_at=self.clock(), trace=[], usage=None, turn_ms=0)
        assert not schemas.errors(message, "message"), schemas.errors(message, "message")
        for claim in message["claims"]:
            print(f"{claim['kind']} {claim['verification']['passed']}: {claim['text']}")  # shown when a test fails
        return message


@pytest.fixture
def bench(store, ctx, clock, fake_ng) -> Bench:
    return Bench(store, ctx, clock, fake_ng)


def column(block: dict[str, Any], key: str) -> dict[str, Any]:
    return next(one for one in block["config"]["columns"] if one["key"] == key)


def cells(block: dict[str, Any], key: str) -> list[Any]:
    index = [one["key"] for one in block["config"]["columns"]].index(key)
    return [row[index] for row in block["config"]["rows_inline"]]
