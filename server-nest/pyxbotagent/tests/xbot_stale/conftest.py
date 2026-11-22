"""Stale-data fixtures: held objects, NG's doors answered from code, one read composed; every name is made up."""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any, Callable

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.testing.fake_ng import normalize_path
from pyxbotagent.tools import data_status as _status  # noqa: F401 - registers the tool
from pyxbotagent.tools import identity
from pyxbotagent.tools import measure as _measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.registry import REGISTRY

NOW = SAMPLE_NOW_MS
HOUR = 3_600_000
DAY = 24 * HOUR


State = tuple[str, str | None] | None


def connection_row(asked: list[str], label: str, *, platform: str = "proxmox", enabled: bool = True,
                   link: State = ("ok", None), data: State = ("ok", None),
                   updated: int | None = NOW - 5 * 60_000, last_success: int | None = None,
                   runs: dict[str, Any] | None = None, events: list[dict[str, Any]] = (),
                   ignored: bool = False, ignore_reason: str | None = None) -> dict[str, Any]:
    """One row of NG's data status door: a connection and the asked objects it collects."""
    def state(held: State) -> dict[str, Any] | None:
        return None if held is None else {"status": held[0], "updated_at": updated, "reason": held[1]}

    return {"asked_item_ids": list(asked),
            "connection": {"hostcfg_id": f"hc-{label}", "label": label, "hw_type": platform,
                           "hw_type_label": platform.title(), "enabled": enabled, "ignored": ignored,
                           "ignore_reason": ignore_reason},
            "recorded_for": None, "devices": [{"item_id": f"dev-{label}", "label": label}],
            "state": {"connection": state(link), "data": state(data)}, "last_success_at": last_success,
            "runs": runs, "events": list(events), "events_total": len(events)}


def outage(kind: str, started: int, ended: int | None, reason: str) -> dict[str, Any]:
    return {"type": kind, "status": "error", "started_at": started, "ended_at": ended, "reason": reason}


class Bench:
    """Held objects and metrics, NG's doors answered from code, and one read composed over drafts."""

    def __init__(self, store, ctx, clock, fake_ng) -> None:
        self.store, self.ctx, self.clock, self.ng = store, ctx, clock, fake_ng
        self.status: dict[str, dict[str, Any]] = {}
        self.samples: dict[str, dict[int, float]] = {}
        self.asked: list[tuple[str, Any]] = []
        played = fake_ng._play

        def play(method: str, path: str, payload: Any) -> Any:
            said = self._answer(method, normalize_path(path), payload)
            if said is None:
                return played(method, path, payload)
            self.asked.append((normalize_path(path), payload))
            return said

        fake_ng._play = play

    def obj(self, item_id: str, name: str, platform: str, kind: str) -> str:
        ref = ObjectRef(ref=self.store.allocate_ref(self.ctx, "o"), item_id=item_id, platform=platform, kind=kind,
                        name=name, verified_by="search", verified_at=NOW, status="determined", candidates_found=1,
                        origin=Origin(turn_seq=1, how="named", phrase=name))
        self.store.put_object_ref(self.ctx, ref)
        return ref.ref

    def metric(self, platform: str, kind: str, key: str, label: str, unit: str) -> str:
        ref = MeasureRef(ref=self.store.allocate_ref(self.ctx, "m"), measure_kind="metric",
                         grain=Grain(platform=platform, kind=kind), key=key, unit=unit, label=label,
                         source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities"))
        self.store.put_measure_ref(self.ctx, ref)
        return ref.ref

    def _answer(self, method: str, path: str, payload: Any) -> Any:
        if method != "POST":
            return None
        if path == "data_status":
            asked = payload.get("item_ids") or []
            rows = []
            for item_id in asked:
                row = self.status.get(item_id)
                if row is not None and row not in rows:
                    rows.append(row)
            return {"statusCode": 200, "data": [{**row, "asked_item_ids": [one for one in row["asked_item_ids"]
                                                                            if one in asked]} for row in rows]}
        if path == "exporter/timeseries":
            return {"metadata": {"start": payload["start"], "end": payload["end"]},
                    "items": [{"item_id": one, "label": one,
                               "timeseries": {str(at): value for at, value in self.samples.get(one, {}).items()}}
                              for one in payload["uuids"]]}
        if path == "exporter/timeseries/aggregate":
            # the newest sample a month back, asked for an object collected normally
            newest = {one: max((at for at in self.samples.get(one, {}) if at <= payload["end"]), default=None)
                      for one in payload["uuids"]}
            return {"metadata": {}, "items": [{"item_id": one, "label": one, "metric": payload["metric"][0],
                                               "contributed_key": payload["metric"][0],
                                               "timeseries": {str(at): self.samples[one][at]} if at else {}}
                                              for one, at in newest.items()]}
        return None

    def ask(self, tool: str, args: dict[str, Any], sentence: str,
            drafts: Callable[[str], list[dict[str, Any]]]) -> tuple[Any, dict[str, Any]]:
        outcome = REGISTRY.call(tool, tool_ctx(call=self.ctx, sentence=sentence, catalog=StaticCatalog(),
                                               clock=self.clock), self.store, self.ng, args)
        assert outcome.ok, outcome.refusal
        ref = outcome.answer.refs_out.result_ref
        env = ComposeEnv(ctx=self.ctx, store=self.store, ng=self.ng, clock=self.clock, turn_seq=1,
                         catalog=StaticCatalog(), fresh_results={ref})
        message = build_message(compose_answer(drafts(ref), env), thread_id=self.ctx.thread_id, turn_seq=1,
                                created_at=self.clock(), trace=[], usage=None, turn_ms=0)
        assert not schemas.errors(message, "message"), schemas.errors(message, "message")
        for block in message["blocks"]:
            print(block["type"], block["fallback_text"], [badge["text"] for badge in block["badges"]])  # on failure
        return outcome, message


@pytest.fixture(autouse=True)
def metadata_cache(clock) -> NgMetadataCache:
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture
def bench(store, ctx, clock, fake_ng) -> Bench:
    return Bench(store, ctx, clock, fake_ng)


def said(message: dict[str, Any]) -> str:
    """Everything a person reads in the answer: every block's text and every badge beside it."""
    return " ".join([block["fallback_text"] or "" for block in message["blocks"]]
                    + [badge["text"] for block in message["blocks"] for badge in block["badges"]])


@pytest.fixture
def made() -> SimpleNamespace:
    """Helpers the test files use, since they do not import from conftest."""
    return SimpleNamespace(NOW=NOW, HOUR=HOUR, DAY=DAY, connection_row=connection_row, outage=outage, said=said)
