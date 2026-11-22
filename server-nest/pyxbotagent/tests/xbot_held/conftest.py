"""Follow-up turns over real tools and FakeNg; names and numbers replay the .40 lab, the rest is made up."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.display import names_from
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.parts import Coverage
from pyxbotagent.core.period import window_of
from pyxbotagent.core.refs import (Column, Freshness, GrainCount, MeasureOrigin, MeasureRef, Order, Recipe, Result,
                                   Selection, SelectionOrigin, Subject, pending_data)
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools import identity, measure, sets, state  # noqa: F401 - registers the tools
from pyxbotagent.tools.registry import call_tool

CLASSES = [{"class": "database", "label": "Database", "active": True},
           {"class": "storage", "label": "Storage", "active": True}]
PLATFORMS = {"database": [{"hw_type": "postgres", "label": "PostgreSQL"}],
             "storage": [{"hw_type": "3par", "label": "3PAR"}, {"hw_type": "unity", "label": "EMC Unity"},
                         {"hw_type": "cohesity", "label": "Cohesity"}]}
KINDS = {"postgres": [{"subsystem": "db", "label": "Instance"}],
         "3par": [{"subsystem": "pool", "label": "Pool"}], "unity": [{"subsystem": "pool", "label": "Pool"}],
         "cohesity": [{"subsystem": "pool", "label": "Pool"}]}
CLASS_OF = {row["hw_type"]: class_ for class_, rows in PLATFORMS.items() for row in rows}


@pytest.fixture(autouse=True)
def metadata_cache(clock) -> NgMetadataCache:
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


class Bench:
    """One conversation: NG's listings, measure refs, tool calls and the composed answer of each turn."""

    def __init__(self, store, ctx, clock, fake_ng) -> None:
        self.store, self.ctx, self.clock, self.ng = store, ctx, clock, fake_ng
        self.turn_seq = 1
        self.fresh: set[str] = set()

    def architecture(self) -> "Bench":
        self.ng.add("GET", "architecture/classes", response=CLASSES)
        for class_, rows in PLATFORMS.items():
            self.ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
        for platform, rows in KINDS.items():
            self.ng.add("GET", f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystems",
                        response=rows)
        return self

    def next_turn(self) -> None:
        """A follow-up: what the earlier turn read stays held, only this turn's reads are fresh."""
        self.turn_seq += 1
        self.ctx = self.ctx.model_copy(update={"turn_seq": self.turn_seq})
        self.fresh = set()

    def metric(self, platform: str, kind: str, key: str, label: str, unit: str, *, family: str | None = None,
               precision: int | None = None) -> str:
        ref = MeasureRef(ref=self.store.allocate_ref(self.ctx, "m"), measure_kind="metric",
                         grain=Grain(class_=CLASS_OF.get(platform), platform=platform, kind=kind), key=key,
                         family=family, unit=unit, label=label, direction="higher_is_worse", source="ng-metadata",
                         precision=precision, origin=MeasureOrigin(turn_seq=1, how="capabilities"))
        self.store.put_measure_ref(self.ctx, ref)
        return ref.ref

    def listed(self, rows: list[dict[str, Any]], *, scope: dict[str, Any]) -> Selection:
        """The whole set a listing keeps, whatever page the model was shown."""
        grains: dict[tuple[str, str], int] = {}
        for one in rows:
            grains[(one["platform"], one["kind"])] = grains.get((one["platform"], one["kind"]), 0) + 1
        made = Selection(ref=self.store.allocate_ref(self.ctx, "s"),
                         recipe=Recipe(tool="list_objects", args={"scope": scope}),
                         item_ids=[one["item_id"] for one in rows],
                         grains=[GrainCount(class_=CLASS_OF.get(platform), platform=platform, kind=kind, count=count)
                                 for (platform, kind), count in grains.items()],
                         order=Order(label="in the order NG listed them"), complete=True, total_count=len(rows),
                         origin=SelectionOrigin(turn_seq=1, operation="tool"), created_at=self.clock())
        self.store.put_selection(self.ctx, made)
        return made

    def result(self, tool: str, data: dict[str, Any], *, measures: list[str], selection: Selection | None = None,
               scope: dict[str, Any] | None = None, complete: bool = True, coverage: Coverage | None = None) -> Result:
        """A stored read of the newest values, made by hand where the test replays no door."""
        now = self.clock()
        window = window_of({"kind": "latest"}, timezone=self.ctx.timezone, now_ms=now)
        subject = Subject(selection_ref=selection.ref if selection else None, scope=scope, measure_refs=measures)
        made = Result(ref=self.store.allocate_ref(self.ctx, "r"), tool=tool,
                      recipe=Recipe(tool=tool, args={"measure_ref": measures[0], "period": {"kind": "latest"}},
                                    window=window),
                      subject=subject, shape="rows", row_count=len(data.get("rows") or []),
                      columns=[Column(key="value", label="Total, right now", unit="B", unit_key="bytes",
                                      kind="number")],
                      summary={"measure": {"ref": measures[0]}}, window=window, values_mode="last",
                      complete=complete, coverage=coverage, freshness=Freshness(read_at=now),
                      data=pending_data(now), created_at=now)
        kept = self.store.put_result(self.ctx, made, data)
        self.fresh.add(kept.ref)
        return kept

    def call(self, name: str, args: dict[str, Any], *, sentence: str | None = None):
        outcome = call_tool(name, tool_ctx(call=self.ctx, sentence=sentence, catalog=StaticCatalog(),
                                           clock=self.clock), self.store, self.ng, args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        if outcome.ok and outcome.answer.refs_out.result_ref:
            self.fresh.add(outcome.answer.refs_out.result_ref)
        return outcome

    def run(self, name: str, args: dict[str, Any], *, sentence: str | None = None):
        outcome = self.call(name, args, sentence=sentence)
        assert outcome.ok, outcome.to_json()
        return outcome.answer

    def compose(self, *drafts: dict[str, Any], asked: Any = None) -> dict[str, Any]:
        names = names_from(identity.ng_metadata(tool_ctx(call=self.ctx, catalog=StaticCatalog(), clock=self.clock),
                                                self.ng).view)
        env = ComposeEnv(ctx=self.ctx, store=self.store, ng=self.ng, clock=self.clock, turn_seq=self.turn_seq,
                         catalog=StaticCatalog(), fresh_results=set(self.fresh), names=names, asked=asked)
        message = build_message(compose_answer(list(drafts), env), thread_id=self.ctx.thread_id,
                                turn_seq=self.turn_seq, created_at=self.clock(), trace=[], usage=None, turn_ms=0)
        assert not schemas.errors(message, "message"), schemas.errors(message, "message")
        for claim in message["claims"]:
            print(f"{claim['kind']} {claim['verification']['passed']}: {claim['text']}")  # shown when a test fails
        return message


@pytest.fixture
def bench(store, ctx, clock, fake_ng) -> Bench:
    return Bench(store, ctx, clock, fake_ng)


def only(message: dict[str, Any]) -> dict[str, Any]:
    [claim] = message["claims"]
    return claim


def column(block: dict[str, Any], key: str) -> list[Any]:
    index = [one["key"] for one in block["config"]["columns"]].index(key)
    return [row[index] for row in block["config"]["rows_inline"]]
