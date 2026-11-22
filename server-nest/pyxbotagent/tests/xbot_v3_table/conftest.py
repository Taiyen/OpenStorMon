"""One platform and kind per test: NG's definitions of its measures and the values each table read asks for."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import default_registry, run_turn
from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.core import schemas
from pyxbotagent.core.config import Config
from pyxbotagent.core.context import ModelConfig
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, ask_request, credentials
from pyxbotagent.tools import identity, tabular  # noqa: F401 - registers read_table
from pyxbotagent.tools.companions import TIE_LOOK
from pyxbotagent.tools.measure import AGGREGATE_PATH
from pyxbotagent.tools.registry import call_tool

WEEK_START = SAMPLE_NOW_MS - 7 * 86_400_000
LAST_WEEK = {"kind": "rolling", "rolling": "lastWeek"}
SHORTCUTS = {"bytes": "B", "percent": "%", "quantity": "", "count": "count", "cpu_core": "CPU core"}


class Estate:
    """Members, metrics and properties of one kind as NG keeps them; a value left out is one NG does not return."""

    def __init__(self, ng, *, class_: str, platform: str, kind: str, members: list[tuple[str, str, str]],
                 metrics: dict[str, tuple[str, str, dict[str, Any]]] | None = None,
                 properties: dict[str, tuple[str, str | None, str, dict[str, Any]]] | None = None,
                 labels: tuple[str, str, str] = ("Class", "Platform", "Kind")) -> None:
        self.ng, self.class_, self.platform, self.kind = ng, class_, platform, kind
        self.members, self.metrics, self.properties = members, metrics or {}, properties or {}
        self.ids = [one[0] for one in members]
        ng.add("GET", "architecture/classes", response=[{"class": class_, "label": labels[0], "active": True}])
        ng.add("GET", f"architecture/class/{class_}/hw_types", response=[{"hw_type": platform, "label": labels[1]}])
        grain = f"architecture/class/{class_}/hw_type/{platform}"
        ng.add("GET", f"{grain}/subsystems", response=[{"subsystem": kind, "label": labels[2]}])
        ng.add("GET", f"{grain}/subsystem/{kind}/metrics", response=[
            {"metric": key, "label": label, "unit": unit, "unit_state": "stated", "shortcut": SHORTCUTS.get(unit)}
            for key, (label, unit, _values) in self.metrics.items()])
        ng.add("GET", f"{grain}/subsystem/{kind}/properties", params={"typed": "true"}, response=[
            {"property_name": key, "label": label, "unit": unit, "type": type_}
            for key, (label, unit, type_, _values) in self.properties.items()])
        for subject in ({"class": class_, "hw_type": platform, "subsystem": kind},
                        {"hw_type": platform, "subsystem": kind}):
            ng.add("POST", "architecture/items", body={"subject": subject, "page": 1, "limit": 1000},
                   response={"count": len(members), "items": [self.item(one) for one in members], "page": 1,
                             "limit": 1000})
        self.access(self.ids)

    def item(self, member: tuple[str, str, str]) -> dict[str, Any]:
        item_id, name, parent = member
        return {"item_id": item_id, "label": name, "class": self.class_, "hw_type": self.platform,
                "subsystem": self.kind, "parent": parent}

    def access(self, ids: list[str]) -> None:
        held = {one[0]: one for one in self.members}
        self.ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True, "properties": []},
                    response=[{**self.item(held[item]), "configuration": {}} for item in ids])

    def table(self, ids: list[str] | None = None, *, values: str = "avg", start: int = WEEK_START,
              end: int = SAMPLE_NOW_MS) -> None:
        """What a table over these members reads: each metric over the window, each property as it is now."""
        ids = list(ids or self.ids)
        held = {one[0]: one for one in self.members}
        for key, (_label, unit, numbers) in self.metrics.items():
            rows = [{**self.item(held[item]), "value": numbers[item], "unit": unit,
                     "unit_shortcut": SHORTCUTS.get(unit), "contributed_key": key}
                    for item in ids if numbers.get(item) is not None]
            rows.reverse()  # a join by position would mismatch
            self.ng.add("POST", AGGREGATE_PATH, body={"values": values, "metric": [key], "scope": {
                "kind": self.kind, "platforms": [self.platform], "item_ids": ids}, "start": start, "end": end},
                response={"items": rows, "metadata": {"total": len(rows),
                                                      "windows": [{"start": start // 1000, "end": end // 1000}]}})
        for key, (label, unit, type_, typed) in self.properties.items():
            self.ng.add("POST", "exporter/configuration", body={"uuids": ids, "typed": True, "properties": [key]},
                        response=[{**self.item(held[item]), "configuration": {key: {
                            "value": typed.get(item), "raw": None if typed.get(item) is None else str(typed[item]),
                            "unit": unit, "type": type_, "label": label}}} for item in reversed(ids)])

    def ranked(self, key: str, *, direction: str, limit: int, values: str = "avg") -> None:
        """A metric ranking over the whole scope, as NG's door answers it, and the display reads of its rows."""
        held = {one[0]: one for one in self.members}
        _label, unit, numbers = self.metrics[key]
        rows = sorted(([held[item], numbers[item]] for item in self.ids if numbers.get(item) is not None),
                      key=lambda one: one[1], reverse=direction == "desc")[:limit + TIE_LOOK]
        items = [{**self.item(member), "value": value, "unit": unit, "unit_shortcut": SHORTCUTS.get(unit),
                  "contributed_key": key} for member, value in rows]
        self.ng.add("POST", AGGREGATE_PATH, body={
            "values": values, "metric": [key], "scope": {"class": self.class_, "kind": self.kind,
                                                         "platforms": [self.platform]},
            "start": WEEK_START, "end": SAMPLE_NOW_MS, "ordering": {"direction": direction, "limit": limit + TIE_LOOK}},
            response=self.door(items))
        self.access([one["item_id"] for one in items[:limit]])

    def measured(self, key: str, values: str = "avg") -> None:
        """A metric over the whole scope, unranked."""
        held = {one[0]: one for one in self.members}
        _label, unit, numbers = self.metrics[key]
        items = [{**self.item(held[item]), "value": numbers[item], "unit": unit,
                  "unit_shortcut": SHORTCUTS.get(unit), "contributed_key": key}
                 for item in self.ids if numbers.get(item) is not None]
        self.ng.add("POST", AGGREGATE_PATH, body={
            "values": values, "metric": [key], "scope": {"class": self.class_, "kind": self.kind,
                                                         "platforms": [self.platform]},
            "start": WEEK_START, "end": SAMPLE_NOW_MS}, response=self.door(items))

    def door(self, items: list[dict[str, Any]]) -> dict[str, Any]:
        key = items[0]["contributed_key"] if items else None
        return {"items": items, "metadata": {
            "total": len(self.ids), "returned": len(items), "interval": 1,
            "coverage": [{"platform": self.platform, "key": key, "items_count": len(self.ids)}],
            "windows": [{"label": "custom", "start": WEEK_START // 1000, "end": SAMPLE_NOW_MS // 1000}]}}


@pytest.fixture(autouse=True)
def metadata_cache(clock):
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture
def run(tctx, store, fake_ng):
    def invoke(name: str, args: dict[str, Any]):
        outcome = call_tool(name, tctx, store, fake_ng, args)
        assert outcome.ok, outcome.to_json()
        return outcome.answer
    return invoke


@pytest.fixture
def refused(tctx, store, fake_ng):
    def invoke(name: str, args: dict[str, Any]):
        outcome = call_tool(name, tctx, store, fake_ng, args)
        assert not outcome.ok, outcome.to_json()
        return outcome
    return invoke


@pytest.fixture
def turn(clock, store, fake_ng):
    """One turn of the service with its real tools: turn(sentence, steps) -> (Message, the scripted model)."""
    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=StaticCatalog(),
                      ng_factory=lambda ctx, creds: fake_ng)
    model = ModelConfig(provider="openai", model="gpt-4.1-2025-04-14",
                        endpoint="https://llm.invalid/v1/chat/completions", api_key="sk-placeholder-000000",
                        project_id=None, enabled=True, source="ng-settings")

    def play(sentence: str, steps: list[Any]) -> tuple[dict[str, Any], ScriptedAdapter]:
        adapter = ScriptedAdapter(steps)
        request = ask_request(sentence, credentials=credentials(model=model), turn_token="turn-v3-table")
        answer = run_turn(request, runtime, adapter_factory=lambda choice: adapter, registry=default_registry(),
                          environ={})
        assert not schemas.errors(answer, "message"), schemas.errors(answer, "message")
        return answer, adapter

    return play


def last_answer(request: dict[str, Any]) -> dict[str, Any]:
    """The newest tool answer the scripted model was sent."""
    message = next(one for one in reversed(request["messages"]) if one.get("role") == "tool")
    return json.loads(message["content"])


def call_with(name: str, build) -> Any:
    """A scripted step whose arguments are built from the refs of the newest tool answer."""
    return lambda request: tool_calls((name, build(last_answer(request))))


__all__ = ["Estate", "LAST_WEEK", "WEEK_START", "call_with", "last_answer"]
