"""A listing of 49 storage pools that holds only the first 20, then a read over it; names and values are made up."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.display import names_from
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import identity, measure, sets, state  # noqa: F401 - registers the tools
from pyxbotagent.tools.companions import TIE_LOOK
from pyxbotagent.tools.measure import AGGREGATE_PATH
from pyxbotagent.tools.registry import call_tool
from pyxbotagent.testing.ng_rows import root_parent

HOUR_MS = 3_600_000
START = SAMPLE_NOW_MS - HOUR_MS
LATEST = {"kind": "latest"}
ITEMS = "architecture/items"
POOLS = {"class": "storage", "kind": "pool"}
TIB = 1024 ** 4
PLATFORMS = [("3par", "3PAR"), ("netapp", "NetApp"), ("unity", "EMC Unity"), ("ds8k", "IBM DS8k"),
             ("cohesity", "Cohesity")]
#: 49 pools as NG lists them; the listing may hold only the first 20.
POOL_ROWS = ([(f"3par-{n}", f"CPG_{n:02d}", "3par") for n in range(15)]
             + [(f"netapp-{n}", f"aggr{n}_ssd", "netapp") for n in range(12)]
             + [(f"unity-{n}", f"Pool {n}", "unity") for n in range(10)]
             + [(f"ds8k-{n}", f"P{n}", "ds8k") for n in range(7)]
             + [(f"cohesity-{n}", f"Tier-{n}", "cohesity") for n in range(5)])
HELD = 20


@pytest.fixture(autouse=True)
def metadata_cache(clock) -> NgMetadataCache:
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


class Bench:
    """One conversation: NG's listings and reads, the tool calls and the composed answer of each turn."""

    def __init__(self, store, ctx, clock, fake_ng) -> None:
        self.store, self.ctx, self.clock, self.ng = store, ctx, clock, fake_ng
        self.turn_seq = 1
        self.fresh: set[str] = set()

    def architecture(self) -> "Bench":
        self.ng.add("GET", "architecture/classes", response=[{"class": "storage", "label": "Storage",
                                                               "active": True}])
        self.ng.add("GET", "architecture/class/storage/hw_types",
                    response=[{"hw_type": key, "label": label} for key, label in PLATFORMS])
        for key, _label in PLATFORMS:
            self.ng.add("GET", f"architecture/class/storage/hw_type/{key}/subsystems",
                        response=[{"subsystem": "pool", "label": "Pool"}])
        return self

    def capacity_metrics(self, *, without: tuple[str, ...] = ()) -> None:
        """NG's metric list of each pool kind; the platforms in `without` keep no metric of the capacity family."""
        total = {"metric": "capacity_total", "label": "Total", "shortcut": "B", "unit": "bytes",
                 "family": "capacity_total", "grain_default": True}
        other = {"metric": "data_reduction", "label": "Data reduction", "shortcut": "", "unit": "ratio",
                 "family": "data_reduction", "grain_default": True}
        for key, _label in PLATFORMS:
            self.ng.add("GET", f"architecture/class/storage/hw_type/{key}/subsystem/pool/metrics",
                        response=[other if key in without else total])

    def list_pools(self, rows: list[tuple[str, str, str]], *, conditions: list[dict[str, Any]] | None = None,
                   sentence: str = "how many storage pools are there?") -> Any:
        items = [{"item_id": item_id, "label": name, "hw_type": platform, "class": "storage", "subsystem": "pool",
                  **root_parent(f"{platform}-array", f"{platform}-array")} for item_id, name, platform in rows]
        body: dict[str, Any] = {"subject": {"class": "storage", "subsystem": "pool"}}
        args: dict[str, Any] = {"scope": POOLS}
        if conditions is not None:
            body["conditions"] = args["conditions"] = conditions
        self.ng.add("POST", ITEMS, body={**body, "page": 1, "limit": 1000},
                    response={"count": len(items), "page": 1, "limit": 1000, "items": items})
        return self.run("list_objects", args, sentence=sentence)

    def next_turn(self) -> None:
        """A follow-up: what the earlier turn read stays held, only this turn's reads are fresh."""
        self.turn_seq += 1
        self.ctx = self.ctx.model_copy(update={"turn_seq": self.turn_seq})
        self.fresh = set()

    def metric(self, *, turn_seq: int = 1) -> str:
        """The capacity metric as an offer of turn `turn_seq` made it."""
        ref = MeasureRef(ref=self.store.allocate_ref(self.ctx, "m"), measure_kind="metric",
                         grain=Grain(class_="storage", platform="3par", kind="pool"), key="capacity_total",
                         family="capacity_total", unit="bytes", label="Total", direction="higher_is_worse",
                         source="ng-metadata", precision=1,
                         origin=MeasureOrigin(turn_seq=turn_seq, how="capabilities"))
        self.store.put_measure_ref(self.ctx, ref)
        return ref.ref

    def aggregate(self, scope: dict[str, Any], rows: list[tuple[str, str, str]], *, family: bool,
                  coverage: list[dict[str, Any]], unmeasured: tuple[str, ...] = (), top: int | None = None) -> None:
        """NG's newest capacity of the pools a read sends, then the sample times of those with a value."""
        items = [{"item_id": item_id, "label": name, "hw_type": platform, "subsystem": "pool",
                  **root_parent(f"{platform}-array", f"{platform}-array"), "contributed_key": "capacity_total",
                  "unit": "bytes", "unit_shortcut": "B", "value": (n + 1) * TIB}
                 for n, (item_id, name, platform) in enumerate(rows) if platform not in unmeasured]
        asked = ({"metric_family": "capacity_total", "unit": "bytes"} if family
                 else {"metric": ["capacity_total"]})
        body = {"values": "last", **asked, "scope": scope, "start": START, "end": SAMPLE_NOW_MS}
        if top is not None:
            items = sorted(items, key=lambda one: one["value"], reverse=True)[:top + TIE_LOOK]
            body["ordering"] = {"direction": "desc", "limit": top + TIE_LOOK}
        self.ng.add("POST", AGGREGATE_PATH, body=body, response=_aggregate(items, coverage))
        items = items[:top]
        if items:
            self.ng.add("POST", AGGREGATE_PATH, body={"uuids": [one["item_id"] for one in items],
                                                      "metric": ["capacity_total"], "values": "last", "start": START,
                                                      "end": SAMPLE_NOW_MS},
                        response=_aggregate(items, coverage, sampled=True))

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


def _aggregate(items: list[dict[str, Any]], coverage: list[dict[str, Any]], *,
               sampled: bool = False) -> dict[str, Any]:
    return {"metadata": {"total": len(items), "returned": len(items), "interval": 1, "coverage": coverage,
                         "windows": [{"label": "custom", "start": START // 1000, "end": SAMPLE_NOW_MS // 1000}]},
            "items": [{**one, "timeseries": {"2026-09-24T07:55:00.000Z": one["value"]}} if sampled else one
                      for one in items]}


def coverage_of(rows: list[tuple[str, str, str]], *, unmeasured: tuple[str, ...] = ()) -> list[dict[str, Any]]:
    """The door's coverage: how many pools each platform has, and why a platform was not read."""
    counts: dict[str, int] = {}
    for _item_id, _name, platform in rows:
        counts[platform] = counts.get(platform, 0) + 1
    return [{"platform": platform, "key": None, "items_count": count, "reason": "no_family"}
            if platform in unmeasured else {"platform": platform, "key": "capacity_total", "items_count": count}
            for platform, count in counts.items()]


@pytest.fixture
def bench(store, ctx, clock, fake_ng) -> Bench:
    return Bench(store, ctx, clock, fake_ng)


@pytest.fixture
def cut(monkeypatch) -> int:
    """A listing keeps at most HELD rows, as one past its limit does."""
    monkeypatch.setattr(identity, "MAX_SELECTION_ROWS", HELD)
    return HELD


def only(message: dict[str, Any]) -> dict[str, Any]:
    [claim] = message["claims"]
    return claim


def table_of(message: dict[str, Any]) -> dict[str, Any]:
    [table] = [one for one in message["blocks"] if one["type"] == "table"]
    return table
