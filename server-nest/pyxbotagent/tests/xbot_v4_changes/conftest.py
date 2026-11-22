"""A stand-in installation and NG's answers of its changes door; every name and id is a placeholder."""

from __future__ import annotations

import hashlib
from types import SimpleNamespace
from typing import Any

import pytest
from starlette.testclient import TestClient

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.core import schemas
from pyxbotagent.core.config import Config
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.service import create_app, placeholder_run_turn
from pyxbotagent.testing import MemoryStore, StaticCatalog, tool_ctx
from pyxbotagent.agent.runner import default_registry
from pyxbotagent.tools import identity
from pyxbotagent.tools.registry import call_tool

#: NG's public door of its Change Tracker, under api/public/v1.
DOOR = "configuration/changes"
#: The most rows one page of the door holds, which the tool always asks for.
PAGE = 1000
CLASSES = [{"class": "virtualization", "label": "Server", "active": True},
           {"class": "storage", "label": "Storage", "active": True}]
PLATFORMS = {"virtualization": [{"hw_type": "vmware", "label": "VMware"}, {"hw_type": "nutanix", "label": "Nutanix"}],
             "storage": [{"hw_type": "oceanstor", "label": "Huawei OceanStor"}, {"hw_type": "3par", "label": "3PAR"}]}
KINDS = {"vmware": [{"subsystem": "vm", "label": "VM"}, {"subsystem": "esxi", "label": "ESXi"}],
         "nutanix": [{"subsystem": "vm", "label": "VM"}],
         "oceanstor": [{"subsystem": "device", "label": "Device"}, {"subsystem": "pool", "label": "Pool"}],
         "3par": [{"subsystem": "device", "label": "Device"}]}
#: Last month for a person in Europe/Prague on Sep 24 2026: Aug 1 to Sep 1, local time.
AUG_FROM = 1785535200000
AUG_TO = 1788213600000
LAST_MONTH = {"kind": "calendar", "calendar": "last_month"}
TOKEN = "service-token-for-change-tests"
AUTH = {"Authorization": f"Bearer {TOKEN}"}
CALLER_KEY = "0123456789abcdef0123456789abcdef"
#: What Nest sends for the key: a digest, never the key.
KEY_DIGEST = hashlib.sha256(f"pyxbotagent-mcp-key/v1:{CALLER_KEY}".encode()).hexdigest()


def vm(item_id: str, name: str, platform: str = "vmware", *, deleted: bool = False) -> dict[str, Any]:
    """The object fields NG gives every row of the door."""
    return {"item_id": item_id, "label": name, "root_parent": f"{platform}-center", "class": "virtualization",
            "hw_type": platform, "subsystem": "vm", "class_label": "Server",
            "hw_type_label": "VMware" if platform == "vmware" else "Nutanix", "subsystem_label": "VM",
            "ui_path": None if deleted else f"/virtualization/{platform}/vm?item_id={item_id}", "deleted": deleted}


def changed(item_id: str, name: str, *, events: int, properties: dict[str, int], last: str, first: str,
            created: int = 0, deleted: bool = False) -> dict[str, Any]:
    """A row of the objects view."""
    return {**vm(item_id, name, deleted=deleted), "events": events, "property_changes": sum(properties.values()),
            "created_events": created, "deleted_events": 1 if deleted else 0,
            "properties": [{"property": key.lower().replace(" ", "_"), "property_label": key, "changes": count}
                           for key, count in properties.items()],
            "first_detected_at": first, "last_detected_at": last}


def event(item_id: str, name: str, *, at: str, kind: str = "property_changed", label: str | None = "Memory",
          old: str | None = "4294967296", new: str | None = "8589934592", old_display: str | None = "4 GB",
          new_display: str | None = "8 GB", via_os_agent: bool = False, deleted: bool = False) -> dict[str, Any]:
    """A row of the events view."""
    changed_one = kind == "property_changed"
    return {**vm(item_id, name, deleted=deleted), "event_id": f"ev-{item_id}-{at}", "event_kind": kind,
            "property": (label or "").lower().replace(" ", "_") if changed_one else None,
            "property_label": label if changed_one else None, "unit": "bytes" if changed_one else None,
            "old_value": old if changed_one else None, "new_value": new if changed_one else None,
            "old_display": old_display if changed_one else None, "new_display": new_display if changed_one else None,
            "detected_at": at, "via_os_agent": via_os_agent}


def history(*, begins: str | None = "2026-08-24T14:09:09.833000Z", gaps: tuple[str, ...] = ("before_records_begin",),
            untracked: tuple[tuple[str, str], ...] = (("nutanix", "vm"),), tracked: bool = True,
            retention: int | None = None, deleted_objects: str = "included",
            not_tracked: tuple[str, ...] = ()) -> dict[str, Any]:
    """What NG says of its records, as its door answers it."""
    return {"retention_days": retention, "kept_from": None, "records_begin_at": begins,
            "coverage": "partial" if gaps else "unknown", "gaps": list(gaps), "deleted_objects": deleted_objects,
            "tracked": [{"hw_type": "vmware", "subsystem": "vm",
                         "properties": [{"property": "memory", "property_label": "Memory"},
                                        {"property": "vcpu", "property_label": "vCPU"},
                                        {"property": "power_state", "property_label": "Power State"}]}]
            if tracked else [],
            "untracked": [{"hw_type": platform, "subsystem": kind} for platform, kind in untracked],
            "properties_not_tracked": list(not_tracked)}


def answer(view: str, items: list[dict[str, Any]], *, events: int, objects: int, scope_objects: int = 313,
           next_cursor: str | None = None, **told: Any) -> dict[str, Any]:
    """One page of the door, wrapped as NG answers it."""
    return {"statusCode": 200, "data": {
        "view": view, "window": {"start": "2026-07-31T22:00:00.000Z", "end": "2026-08-31T22:00:00.000Z",
                                 "start_ms": AUG_FROM, "end_ms": AUG_TO, "bounds": "[start, end)"},
        "as_of": "2026-09-24T08:00:00.000000Z", "items": items, "scope_objects": scope_objects,
        "totals": {"events": events, "objects": objects}, "has_more": next_cursor is not None,
        "next_cursor": next_cursor, "history": history(**told)}}


#: VMs changed last month, one of them deleted since, with NG's records beginning on Aug 24.
AUGUST = [changed("5000-029", "lnx-app-029", events=907, properties={"Memory": 254, "vCPU": 207, "Power State": 36},
                  last="2026-08-31T21:58:09.628000Z", first="2026-08-24T14:09:09.833000Z", created=1),
          changed("5000-006", "lnx-app-006", events=870, properties={"Memory": 244, "vCPU": 199},
                  last="2026-08-31T21:48:09.628000Z", first="2026-08-24T14:19:09.833000Z"),
          changed("5000-777", "old-vm-777", events=3, properties={"Memory": 2},
                  last="2026-08-25T10:00:00.000000Z", first="2026-08-24T15:00:00.000000Z", deleted=True)]


class Door:
    """NG's public changes door: what a test records it to answer, and what it was asked."""

    def __init__(self, fake_ng) -> None:
        self.ng = fake_ng

    def architecture(self) -> "Door":
        self.ng.add("GET", "architecture/classes", response=CLASSES)
        for class_, platforms in PLATFORMS.items():
            self.ng.add("GET", f"architecture/class/{class_}/hw_types", response=platforms)
            for platform in platforms:
                self.ng.add("GET", f"architecture/class/{class_}/hw_type/{platform['hw_type']}/subsystems",
                            response=KINDS[platform["hw_type"]])
        return self

    def answers(self, body: dict[str, Any], response: dict[str, Any] | None = None, *,
                error: dict[str, Any] | None = None) -> "Door":
        self.ng.add("POST", DOOR, body=body, response=response, error=error)
        return self

    def asked(self) -> list[dict[str, Any]]:
        return [payload for method, path, payload in self.ng.requests if method == "POST" and path.endswith(DOOR)]


def body(subject: dict[str, Any] | None = None, *, view: str = "objects", start: int = AUG_FROM, end: int = AUG_TO,
         **more: Any) -> dict[str, Any]:
    """What the tool sends the door for one scope."""
    named = {"subject": subject} if subject is not None else {}
    return {**named, "start": start, "end": end, **more, "view": view, "limit": PAGE}


@pytest.fixture(autouse=True)
def metadata_cache(clock) -> NgMetadataCache:
    # a cache of its own per test, so the process-wide cache is left alone
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture
def kit() -> SimpleNamespace:
    """The builders of NG's answers and the test constants, since test files do not import conftest."""
    return SimpleNamespace(vm=vm, changed=changed, event=event, history=history, answer=answer, body=body,
                           AUGUST=AUGUST, AUG_FROM=AUG_FROM, AUG_TO=AUG_TO, LAST_MONTH=LAST_MONTH, DOOR=DOOR)


@pytest.fixture
def door(fake_ng) -> Door:
    """The door alone, for a whole turn: the turn's own stand-in world records NG's definitions."""
    return Door(fake_ng)


@pytest.fixture
def estate(door) -> Door:
    """The door with NG's definitions of the stand-in installation, for a tool called alone."""
    return door.architecture()


@pytest.fixture
def run(ctx, store, fake_ng, clock):
    default_registry()  # every tool module the service has, as a turn has them

    def call(name: str, args: dict[str, Any], *, sentence: str | None = None):
        outcome = call_tool(name, tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(), clock=clock), store,
                            fake_ng, args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        return outcome

    return call


class Mcp:
    """One MCP service over the test's NG, called as Nest calls it."""

    def __init__(self, clock, ng) -> None:
        self.clock = clock
        runtime = Runtime(config=Config(service_token=TOKEN), clock=clock, store=MemoryStore(clock=clock),
                          ng_factory=lambda ctx, creds: ng, catalog=StaticCatalog())
        self.client = TestClient(create_app(runtime=runtime, runner=placeholder_run_turn))

    def tools(self) -> dict[str, Any]:
        response = self.client.get("/v1/mcp/tools", headers=AUTH)
        assert response.status_code == 200, response.text
        return response.json()

    def call(self, tool: str, args: dict[str, Any]) -> dict[str, Any]:
        now = int(self.clock())
        caller = {"installation_id": "lab-test", "user_id": 7, "group_ids": [3], "timezone": "Europe/Prague",
                  "api_key_digest": KEY_DIGEST, "client": {"kind": "mcp-client", "name": "pytest", "version": None},
                  "issued_at": now, "expires_at": now + 300_000}
        request = {"schema_version": "agent.mcp/1", "tool": tool, "arguments": args, "caller": caller,
                   "credentials": {"ng_api_key": CALLER_KEY, "ng_base_url": None, "model": None}}
        response = self.client.post("/v1/mcp/call", json=request, headers=AUTH)
        assert response.status_code == 200, response.text
        return response.json()


@pytest.fixture
def mcp(clock, fake_ng) -> Mcp:
    return Mcp(clock, fake_ng)
