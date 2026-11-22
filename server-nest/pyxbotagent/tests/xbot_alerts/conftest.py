"""Fixtures of the alert tests: NG's alert doors shaped as the lab install answered them; names and ids are made up."""

from __future__ import annotations

from datetime import datetime, timezone
from types import SimpleNamespace
from typing import Any

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import identity
from pyxbotagent.tools import state  # noqa: F401 - registers the tools
from pyxbotagent.tools.registry import call_tool

NOW_S = SAMPLE_NOW_MS // 1000
MINUTE_S = 60


def iso(seconds: int) -> str:
    return datetime.fromtimestamp(seconds, tz=timezone.utc).isoformat(timespec="milliseconds").replace("+00:00", "Z")


def rule(rule_id: str, metric: str, limit: float, level: str, *, fired_s: int | None, repeat: int | None = None,
         **more: Any) -> dict[str, Any]:
    """One rule as NG's groups door carries it, with when it last fired in epoch seconds and its own repeat time."""
    return {"alerting_id": rule_id, "metric": metric, "limit": limit, "level": level, "repeat": repeat,
            "triggered": fired_s, "limitGreaterThan": True, **more}


def group(group_id: str, label: str, class_: str, platform: str | None, kind: str, *rules: dict[str, Any],
          alert_type: str = "performance", disabled: bool = False) -> dict[str, Any]:
    return {"alerting_group_id": group_id, "label": label, "alertType": alert_type, "class": class_,
            "hw_type": platform, "subsystem": kind, "disabled": disabled, "alerts": list(rules)}


def status(rule_id: str, group_id: str, *, active: bool, fired_s: int | None) -> dict[str, Any]:
    """NG's own state of one rule, as its group status door answers it."""
    return {"alerting_id": rule_id, "alerting_group_id": group_id, "peak": None, "limit": 1, "repeat": None,
            "metric": "m", "isAlertActive": active, "lastCheck": iso(fired_s) if fired_s is not None else None}


def lab_groups(*, latency_fired_s: int) -> list[dict[str, Any]]:
    """The six alert groups of the lab install: two have fired, one with its own repeat time and one without."""
    return [
        group("g-reach", "Reach", "storage", "customip", "device",
              rule("a-reach", "ping_status", 0, "info", fired_s=None, repeat=1), alert_type="ping"),
        group("g-reach2", "Reach 2", "storage", "customip", "device",
              rule("a-reach2", "ping_status", 0, "critical", fired_s=None), alert_type="ping"),
        group("g-lock", "Lock forecast", "database", "sqlserver", "sqlsfolder",
              rule("a-lock", "LockTimeoutssec", 10, "info", fired_s=None), alert_type="predictive"),
        group("g-lat", "Gateway latency", "cloud", "aws", "api",
              rule("a-lat", "Latency", 50, "critical", fired_s=latency_fired_s)),
        group("g-cpu", "Switch CPU", "lan", None, "device", rule("a-cpu", "cpu_usage", 50, "major", fired_s=None)),
        group("g-io", "Array IO", "storage", None, "device",
              rule("a-io", "io_rate", 1, "warning", fired_s=NOW_S - 2 * MINUTE_S, repeat=5)),
    ]


@pytest.fixture
def lab() -> SimpleNamespace:
    """The helpers above as one fixture, since the test files do not import from conftest."""
    return SimpleNamespace(NOW_S=NOW_S, MINUTE_S=MINUTE_S, iso=iso, rule=rule, group=group, status=status,
                           lab_groups=lab_groups)


@pytest.fixture(autouse=True)
def metadata_cache(clock) -> NgMetadataCache:
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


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


@pytest.fixture
def compose(ctx, store, clock, fake_ng):
    def build(*drafts: dict[str, Any]) -> dict[str, Any]:
        env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                         fresh_results={one.ref for one in store.list_results(ctx)})
        message = build_message(compose_answer(list(drafts), env), thread_id=ctx.thread_id, turn_seq=1,
                                created_at=clock(), trace=[], usage=None, turn_ms=0)
        assert not schemas.errors(message, "message"), schemas.errors(message, "message")
        return message

    return build
