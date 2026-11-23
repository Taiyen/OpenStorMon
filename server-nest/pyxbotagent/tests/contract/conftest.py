from __future__ import annotations

from types import SimpleNamespace
from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.display import NO_NAMES, DisplayNames, grains_in, names_from
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.parts import Coverage, EmptyMeaning, Narrowed
from pyxbotagent.core.period import window_of
from pyxbotagent.core.refs import (Column, Freshness, MeasureOrigin, MeasureRef, ObjectRef, Origin, Parent, Recipe, Result,
                             Subject, pending_data)
from pyxbotagent.testing import StaticCatalog

TODAY = {"kind": "calendar", "calendar": "today"}
HOUR_MS = 3_600_000

# shaped as the public API returns it (architecture/classes, hw_types, subsystems, metrics)
CLASSES = [{"class": "virtualization", "label": "Server"}, {"class": "storage", "label": "Storage"},
           {"class": "san", "label": "SAN"}]
PLATFORMS = [{"hw_type": "vmware", "label": "VMware", "class": "virtualization"},
             {"hw_type": "nutanix", "label": "Nutanix", "class": "virtualization"},
             {"hw_type": "3par", "label": "HPE 3PAR", "class": "storage"},
             {"hw_type": "sanbrcd", "label": "Brocade", "class": "san"}]
KINDS = {("vmware", "vm"): "VM", ("vmware", "esxi"): "ESXi", ("vmware", "cluster"): "Cluster",
         ("nutanix", "vm"): "VM", ("nutanix", "host_vm"): "VM", ("3par", "pool"): "Pool", ("sanbrcd", "port"): "Port"}
# unit key plus the short form NG prints for it
METRICS = [{"metric": "cpu_usage_proc", "label": "Usage", "shortcut": "%", "unit": "percent"},
           {"metric": "mem_used", "label": "Memory used", "shortcut": "B", "unit": "bytes"},
           {"metric": "power", "label": "Power", "shortcut": "W", "unit": "watt"},
           {"metric": "io_rate", "label": "IO", "shortcut": "IOPS", "unit": "IOPS"}]


class FakeMetadata:
    def __init__(self) -> None:
        self.asked: list[tuple[str, str]] = []

    def classes(self) -> list[dict[str, Any]]:
        return [dict(one) for one in CLASSES]

    def platforms(self) -> list[dict[str, Any]]:
        return [dict(one) for one in PLATFORMS]

    def kind_label(self, platform: str, kind: str) -> str | None:
        self.asked.append((platform, kind))
        return KINDS.get((platform, kind))


class RefusingNg:
    """An NG client for the composer: composing never asks NG anything, so every call fails the test."""

    def __init__(self) -> None:
        self.calls: list[str] = []

    def get(self, path: str, params: Any = None, *, timeout_s: float | None = None) -> Any:
        self.calls.append(f"GET {path}")
        raise AssertionError(f"the composer asked NG: GET {path}")

    def post(self, path: str, body: Any = None, *, timeout_s: float | None = None) -> Any:
        self.calls.append(f"POST {path}")
        raise AssertionError(f"the composer asked NG: POST {path}")

    def take_calls(self) -> list[Any]:
        return []


class World:
    def __init__(self, store, ctx, clock) -> None:
        self.store, self.ctx, self.clock = store, ctx, clock
        self.fresh: set[str] = set()
        self.ng = RefusingNg()

    def obj(self, name: str, item_id: str, *, platform: str = "vmware", kind: str = "vm",
            class_: str | None = "virtualization", kind_label: str | None = None, status: str = "determined",
            parent: str | None = None) -> ObjectRef:
        ref = self.store.allocate_ref(self.ctx, "o")
        made = ObjectRef(ref=ref, item_id=item_id, class_=class_, platform=platform, kind=kind, name=name,
                         parent=Parent(item_id=f"p-{parent}", name=parent) if parent else None,
                         verified_by="search", verified_at=self.clock(), status=status, candidates_found=1,
                         origin=Origin(turn_seq=1, how="named", phrase=name), kind_label=kind_label)
        self.store.put_object_ref(self.ctx, made)
        return made

    def metric(self, key: str = "cpu_usage_proc", *, label: str | None = "Usage", unit: str | None = "percent",
               shortcut: str | None = "%", platform: str = "vmware", kind: str = "vm") -> MeasureRef:
        ref = self.store.allocate_ref(self.ctx, "m")
        made = MeasureRef(ref=ref, measure_kind="metric", grain=Grain(platform=platform, kind=kind), key=key,
                          unit=unit, shortcut=shortcut, label=label, source="ng-metadata",
                          origin=MeasureOrigin(turn_seq=1, how="capabilities"))
        self.store.put_measure_ref(self.ctx, made)
        return made

    def window(self, period: dict[str, Any] = TODAY):
        return window_of(period, timezone=self.ctx.timezone, now_ms=self.clock())

    def result(self, tool: str, data: Any, *, args: dict[str, Any] | None = None, shape: str = "rows",
               window: Any = None, values_mode: str | None = None, columns: list[Column] | None = None,
               empty: EmptyMeaning | None = None, narrowed: Narrowed | None = None, complete: bool = True,
               subject: Subject | None = None, summary: dict[str, Any] | None = None, rows: int = 0,
               coverage: Coverage | None = None) -> Result:
        ref = self.store.allocate_ref(self.ctx, "r")
        now = self.clock()
        result = Result(ref=ref, tool=tool, recipe=Recipe(tool=tool, args=dict(args or {}), window=window),
                        subject=subject or Subject(), shape=shape, columns=list(columns or []), row_count=rows,
                        summary=dict(summary or {}), window=window, values_mode=values_mode, empty=empty,
                        narrowed=narrowed, complete=complete, freshness=Freshness(read_at=now),
                        data=pending_data(now), created_at=now, coverage=coverage)
        kept = self.store.put_result(self.ctx, result, data)
        self.fresh.add(ref)
        return kept

    def names(self, rows: list[dict[str, Any]] = ()) -> DisplayNames:
        return names_from(FakeMetadata(), grains_in(self.store, self.ctx), rows)

    def compose(self, *drafts: dict[str, Any], names: DisplayNames | None = None) -> dict[str, Any]:
        env = ComposeEnv(ctx=self.ctx, store=self.store, ng=self.ng, clock=self.clock, turn_seq=1,
                         catalog=StaticCatalog(), fresh_results=set(self.fresh),
                         names=self.names() if names is None else names)
        composed = compose_answer(list(drafts), env)
        message = build_message(composed, thread_id=self.ctx.thread_id, turn_seq=1, created_at=self.clock(),
                                trace=[], usage=None, turn_ms=0)
        problems = schemas.errors(message, "message")
        assert not problems, problems
        assert self.ng.calls == [], self.ng.calls
        return message


@pytest.fixture
def world(store, ctx, clock) -> World:
    return World(store, ctx, clock)


@pytest.fixture
def kit() -> SimpleNamespace:
    """The data of this world for the tests (test files do not import from conftest)."""
    return SimpleNamespace(TODAY=TODAY, HOUR_MS=HOUR_MS, CLASSES=CLASSES, PLATFORMS=PLATFORMS, KINDS=KINDS,
                           METRICS=METRICS, NO_NAMES=NO_NAMES, FakeMetadata=FakeMetadata, RefusingNg=RefusingNg)
