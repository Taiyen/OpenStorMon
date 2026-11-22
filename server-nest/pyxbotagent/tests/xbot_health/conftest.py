"""Fixtures of the health tests: rows of NG's status page, schema-checked tool calls and the composer."""

from __future__ import annotations

import json
from pathlib import Path
from types import SimpleNamespace
from typing import Any

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.testing.fake_ng import request_key
from pyxbotagent.tools import identity
from pyxbotagent.tools import state  # noqa: F401 - registers the tools
from pyxbotagent.tools.registry import call_tool


def status_row(item_id: str, name: str, status: str | None, *, platform: str = "vmware", kind: str = "vm",
               ignored: bool = False, connection: str | None = "ok", data: str | None = "ok", note: str | None = None,
               updated: int | None = SAMPLE_NOW_MS - 60_000) -> dict[str, Any]:
    """One row of NG's status page, as its public door writes it."""
    return {"item_id": item_id, "label": name, "hw_type": platform, "subsystem": kind, "status": status,
            "connection_status": connection, "data_status": data, "ignored": ignored, "note": note,
            "updatedAt": updated}


def device(item_id: str, name: str, *, platform: str = "vmware", kind: str = "vm") -> dict[str, Any]:
    """One device as NG's device listing answers it."""
    return {"item_id": item_id, "label": name, "hw_type": platform, "subsystem": kind, "class": "virtualization"}


@pytest.fixture(autouse=True)
def metadata_cache(clock):
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture
def lab() -> SimpleNamespace:
    """The helpers above as one fixture, since the test files do not import from conftest."""
    return SimpleNamespace(status=status_row, device=device)


@pytest.fixture
def run(ctx, store, fake_ng, clock):
    def call(name: str, args: dict[str, Any], *, sentence: str | None = None):
        outcome = call_tool(name, tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(), clock=clock), store,
                            fake_ng, args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        return outcome

    return call


@pytest.fixture
def compose(ctx, store, clock, fake_ng):
    def build(*drafts: dict[str, Any], asked: Any = None) -> dict[str, Any]:
        env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                         fresh_results={one.ref for one in store.list_results(ctx)}, asked=asked)
        message = build_message(compose_answer(list(drafts), env), thread_id=ctx.thread_id, turn_seq=1,
                                created_at=clock(), trace=[], usage=None, turn_ms=0)
        assert not schemas.errors(message, "message"), schemas.errors(message, "message")
        for claim in message["claims"]:
            print(claim["kind"], claim["verification"]["passed"], claim["text"])  # shown when a test fails
        return message

    return build


#: The lab frozen as NG's public doors answered it: status page, devices, data status, OS agents, parts and classes.
LAB40 = Path(__file__).with_name("lab40_health.json")
DEVICES_READ = {"subject": {"devices": True}, "page": 1, "limit": 1000}
#: The stand-in world's definitions the lab's own replace.
_STAND_IN_DEFINITIONS = ("architecture/classes", "architecture/class/virtualization/hw_types")


def record_lab40(fake_ng, held: dict[str, Any], *, status: list[dict[str, Any]] | None = None) -> None:
    """Every door of the lab as NG answered it; `status` replaces the rows of the status page."""
    rows = held["global_status"] if status is None else status
    for key in _STAND_IN_DEFINITIONS:
        fake_ng._queues.pop(request_key("GET", key), None)
    fake_ng.add("GET", "global_status", response=rows)
    for row in rows:
        fake_ng.add("GET", "global_status", params={"item_id": row["item_id"]}, response=[row])
    for platform in sorted({row["hw_type"] for row in rows}):
        fake_ng.add("GET", "global_status", params={"hw_type": platform},
                    response=[row for row in rows if row["hw_type"] == platform])
    fake_ng.add("POST", "architecture/items", body=DEVICES_READ,
                response={"count": len(held["devices"]), "items": held["devices"]})
    now = held["recorded_at"]
    fake_ng.add("POST", "data_status", body={"start": now, "end": now, "problems_only": True},
                response=held["data_status"])
    for item_id, related in held["relations"].items():
        fake_ng.add("GET", f"architecture/relations/{item_id}", params={"direction": "children"}, response=related)
    fake_ng.add("GET", "architecture/os_agents", response={"count": len(held["os_agents"]),
                                                           "items": held["os_agents"]})
    fake_ng.add("GET", "architecture/classes", response=held["classes"])
    for klass, platforms in held["hw_types"].items():
        fake_ng.add("GET", f"architecture/class/{klass}/hw_types", response=platforms)


@pytest.fixture
def lab40_held(fake_ng, clock) -> SimpleNamespace:
    """The lab's recording, unplayed, with the clock at its time; its record function plays it."""
    held = json.loads(LAB40.read_text(encoding="utf-8"))
    clock.set(held["recorded_at"])
    return SimpleNamespace(**held, record=lambda **kwargs: record_lab40(fake_ng, held, **kwargs))


@pytest.fixture
def lab40(lab40_held) -> SimpleNamespace:
    """The lab's recording played by the fake NG as it was recorded."""
    lab40_held.record()
    return lab40_held
