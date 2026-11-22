"""A threshold or ranking read by the real read_metrics over FakeNg and composed, with the lab's names and values."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import turn_names
from pyxbotagent.agent.translation import SAY_TOOL, translate
from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.period import parse_period, window_of
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import identity, measure, sets  # noqa: F401 - registers the tools
from pyxbotagent.tools.measure import AGGREGATE_PATH
from pyxbotagent.tools.registry import call_tool
from pyxbotagent.testing.ng_rows import root_parent

CLASSES = [{"class": "virtualization", "label": "Server", "active": True}]
PLATFORMS = {"virtualization": [{"hw_type": "nutanix", "label": "Nutanix"}]}
KINDS = {"nutanix": [{"subsystem": "vm", "label": "VM"}]}
CPU_KEY = "cpu_utilization_percent"
CLUSTER = ("b3f6f7c7-8b3a-4f60-a410-2e8a9d712041", "NTNX-57A7B317-NUTANIX-1")
SCOPE = {"platform": "nutanix", "kind": "vm"}
LAST_DAY = {"kind": "rolling", "rolling": "lastDay", "count": 1, "words": "last 24 hours"}


@pytest.fixture(autouse=True)
def metadata_cache(clock) -> NgMetadataCache:
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


class Bench:
    """One turn: NG's listings and aggregate answer, the measure ref, the tool calls and the composed answer."""

    def __init__(self, store, ctx, clock, fake_ng) -> None:
        self.store, self.ctx, self.clock, self.ng = store, ctx, clock, fake_ng
        self.fresh: set[str] = set()
        self.ng.add("GET", "architecture/classes", response=CLASSES)
        for class_, rows in PLATFORMS.items():
            self.ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
        for platform, rows in KINDS.items():
            self.ng.add("GET", f"architecture/class/virtualization/hw_type/{platform}/subsystems", response=rows)

    def cpu(self) -> str:
        ref = MeasureRef(ref=self.store.allocate_ref(self.ctx, "m"), measure_kind="metric",
                         grain=Grain(class_="virtualization", platform="nutanix", kind="vm"), key=CPU_KEY,
                         unit="percent", label="CPU %", direction="higher_is_worse", source="ng-metadata", precision=0,
                         origin=MeasureOrigin(turn_seq=1, how="capabilities"))
        self.store.put_measure_ref(self.ctx, ref)
        return ref.ref

    def aggregate(self, values: dict[tuple[str, str], float], *, checked: int, op: str | None = None,
                  threshold: float | None = None, statistic: str = "avg", shown: str | None = None,
                  ordering: dict[str, Any] | None = None, passed: int | None = None) -> None:
        """NG's answer, rows in NG's order; no op reads without a threshold, `shown` is a statistic not tested."""
        window = window_of(parse_period(LAST_DAY), timezone=self.ctx.timezone, now_ms=SAMPLE_NOW_MS)
        body: dict[str, Any] = {"values": shown or statistic, "metric": [CPU_KEY],
                                "scope": {"kind": "vm", "platforms": ["nutanix"]}, "start": window.from_,
                                "end": window.to}
        if op is not None:
            body["metricFilter"] = {"metric": CPU_KEY, "operator": op, "value": threshold, "statistic": statistic}
        if ordering is not None:
            body["ordering"] = ordering
        items = [{"item_id": item_id, "label": name, "hw_type": "nutanix", "subsystem": "vm",
                  **root_parent(CLUSTER[1], CLUSTER[0]), "contributed_key": CPU_KEY, "unit": "percent",
                  "unit_shortcut": "%",
                  "value": value} for (item_id, name), value in values.items()]
        passed = len(items) if passed is None else passed
        metadata = {"total": len(items), "returned": len(items), "interval": 5, "metric": [CPU_KEY],
                    "coverage": [{"platform": "nutanix", "key": CPU_KEY, "items_count": checked}],
                    "windows": [{"label": "custom", "start": window.from_ // 1000, "end": window.to // 1000}]}
        if op is not None:
            metadata["filter"] = {"statistic": statistic, "operator": op, "value": threshold, "evaluated": checked,
                                  "passed": passed, "no_data": 0, "resolution_minutes": 5}
        self.ng.add("POST", AGGREGATE_PATH, body=body, response={"metadata": metadata, "items": items})

    def allow(self, ids: list[str], *, times: int = 1) -> None:
        for _ in range(times):
            self.ng.add("POST", "exporter/configuration", body={"uuids": list(ids), "typed": True, "properties": []},
                        response=[{"item_id": one} for one in ids])

    def run(self, name: str, args: dict[str, Any], *, sentence: str | None = None):
        outcome = call_tool(name, tool_ctx(call=self.ctx, sentence=sentence, catalog=StaticCatalog(),
                                           clock=self.clock), self.store, self.ng, args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        assert outcome.ok, outcome.to_json()
        if outcome.answer.refs_out.result_ref:
            self.fresh.add(outcome.answer.refs_out.result_ref)
        return outcome.answer

    def compose(self, *drafts: dict[str, Any], asked: Any = None) -> dict[str, Any]:
        # the labels the runner fixes before composing
        names = turn_names(tool_ctx(call=self.ctx, catalog=StaticCatalog(), clock=self.clock), self.store, self.fresh)
        env = ComposeEnv(ctx=self.ctx, store=self.store, ng=self.ng, clock=self.clock, turn_seq=1,
                         catalog=StaticCatalog(), fresh_results=set(self.fresh), names=names, asked=asked)
        message = build_message(compose_answer(list(drafts), env), thread_id=self.ctx.thread_id, turn_seq=1,
                                created_at=self.clock(), trace=[], usage=None, turn_ms=0)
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


def table_of(message: dict[str, Any]) -> dict[str, Any]:
    [table] = [one for one in message["blocks"] if one["type"] == "table"]
    return table


def column(block: dict[str, Any], key: str) -> list[Any]:
    index = [one["key"] for one in block["config"]["columns"]].index(key)
    return [row[index] for row in block["config"]["rows_inline"]]


def names(block: dict[str, Any]) -> list[str]:
    return [cell["text"] for cell in column(block, "name")]


def in_czech(message: dict[str, Any], czech: dict[str, str]) -> Any:
    """The message said in Czech by a scripted model that says each English text as given, the rest with a prefix."""
    def model(request: dict[str, Any]) -> dict[str, Any]:
        asked = json.loads(request["messages"][-1]["content"])["texts"]
        return tool_calls((SAY_TOOL, {"texts": [czech.get(one, f"Česky: {one}") for one in asked]}))

    return translate(message, "cs", adapter=ScriptedAdapter([model]), profile_id="P-TEST", max_output_tokens=8000,
                     timeout_s=10.0, metadata={"thread_id": None, "turn_seq": 1, "call_no": 3})
