"""Test doubles for one MCP test service: a memory store, a recorded NG and the calls Nest makes to it."""

from __future__ import annotations

import hashlib
from typing import Any

import pytest
from starlette.testclient import TestClient

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.core.config import Config
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.service import create_app, placeholder_run_turn
from pyxbotagent.testing import SAMPLE_NOW_MS, FakeNg, MemoryStore, StaticCatalog
from pyxbotagent.tools import identity
from pyxbotagent.testing.ng_rows import search_parents

TOKEN = "service-token-for-mcp-tests"
AUTH = {"Authorization": f"Bearer {TOKEN}"}
#: The caller's own NG API key, as Nest hands it over; never a real one.
CALLER_KEY = "0123456789abcdef0123456789abcdef"
OTHER_KEY = "fedcba9876543210fedcba9876543210"
LIFETIME_MS = 300_000

CLASSES = [{"class": "virtualization", "label": "Virtualization", "active": True}]
PLATFORMS = {"virtualization": [{"hw_type": "vmware", "label": "VMware"}]}
KINDS = {"vmware": [{"subsystem": "vm", "label": "VMs"}, {"subsystem": "host", "label": "Hosts"}]}
METRICS = [{"metric": "cpu_util", "label": "CPU utilization", "shortcut": "CPU", "unit": "%"},
           {"metric": "mem_used", "label": "Memory used", "shortcut": "MEM", "unit": "GiB"}]
PROPERTIES = [{"property_name": "power_state", "label": "Power state", "type": "string", "unit": None,
               "defaultPrefix": None}]


def digest_of(key: str) -> str:
    """What Nest sends for a key: a digest, never the key."""
    return hashlib.sha256(f"pyxbotagent-mcp-key/v1:{key}".encode()).hexdigest()


class Estate:
    def __init__(self, ng: FakeNg) -> None:
        self.ng = ng

    def architecture(self) -> "Estate":
        ng = self.ng
        ng.add("GET", "architecture/classes", response=CLASSES)
        ng.add("GET", "architecture/class/virtualization/hw_types", response=PLATFORMS["virtualization"])
        ng.add("GET", "architecture/class/virtualization/hw_type/vmware/subsystems", response=KINDS["vmware"])
        ng.add("GET", "architecture/class/virtualization/hw_type/vmware/subsystem/vm/metrics", response=METRICS)
        ng.add("GET", "architecture/class/virtualization/hw_type/vmware/subsystem/vm/properties",
               params={"typed": "true"}, response=PROPERTIES)
        return self

    def search(self, query: str, *rows: dict[str, Any]) -> "Estate":
        answer = {"metadata": {"start": 0, "end": 199, "max": max(len(rows) - 1, 0), "page": 0}, "items": list(rows)}
        self.ng.add("GET", "architecture/search", params={"search": query, "limit": identity.SEARCH_READ},
                    response=answer)
        return self

    @staticmethod
    def vm(item_id: str, name: str) -> dict[str, Any]:
        return {"item_id": item_id, "label": name, "hw_type": "vmware", "class": "virtualization", "subsystem": "vm",
                **search_parents()}


class McpService:
    CALLER_KEY = CALLER_KEY
    OTHER_KEY = OTHER_KEY
    digest_of = staticmethod(digest_of)

    def __init__(self, clock, store: MemoryStore, ng: FakeNg) -> None:
        self.clock = clock
        self.store = store
        self.ng = ng
        #: The credentials every NG client was made with, in order.
        self.credentials: list[Any] = []
        self.contexts: list[Any] = []
        self.runtime = Runtime(config=Config(service_token=TOKEN), clock=clock, store=store,
                               ng_factory=self._factory, catalog=StaticCatalog())
        self.client = TestClient(create_app(runtime=self.runtime, runner=placeholder_run_turn))

    def _factory(self, ctx, creds):
        self.contexts.append(ctx)
        self.credentials.append(creds)
        return self.ng

    def caller(self, *, key: str = CALLER_KEY, user_id: int = 7, **overrides: Any) -> dict[str, Any]:
        now = int(self.clock())
        fields = {"installation_id": "lab-test", "user_id": user_id, "group_ids": [3], "timezone": "Europe/Prague",
                  "api_key_digest": digest_of(key), "client": {"kind": "mcp-client", "name": "pytest", "version": None},
                  "issued_at": now, "expires_at": now + LIFETIME_MS}
        fields.update(overrides)
        return fields

    def request(self, tool: str, args: dict[str, Any] | None = None, *, key: str = CALLER_KEY, user_id: int = 7,
                **caller: Any) -> dict[str, Any]:
        return {"schema_version": "agent.mcp/1", "tool": tool, "arguments": dict(args or {}),
                "caller": self.caller(key=key, user_id=user_id, **caller),
                "credentials": {"ng_api_key": key, "ng_base_url": None, "model": None}}

    def call(self, tool: str, args: dict[str, Any] | None = None, **caller: Any) -> dict[str, Any]:
        response = self.client.post("/v1/mcp/call", json=self.request(tool, args, **caller), headers=AUTH)
        assert response.status_code == 200, response.text
        return response.json()

    def tools(self) -> dict[str, Any]:
        response = self.client.get("/v1/mcp/tools", headers=AUTH)
        assert response.status_code == 200, response.text
        return response.json()

    def begin(self, label: str | None = None, **caller: Any) -> str:
        answer = self.call("begin_context", {"label": label} if label else {}, **caller)
        assert answer["is_error"] is False, answer
        return answer["body"]["answer"]["context_id"]


@pytest.fixture(autouse=True)
def metadata_cache(clock) -> NgMetadataCache:
    """NG's metadata cache of one test, on the test's clock; the process cache is left alone."""
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture
def mcp_store(clock) -> MemoryStore:
    return MemoryStore(clock=clock)


@pytest.fixture
def mcp(clock, mcp_store, fake_ng) -> McpService:
    return McpService(clock, mcp_store, fake_ng)


@pytest.fixture
def make_mcp():
    # lets a test build a second service with its own clock/store/NG (e.g. simulating a restart)
    return McpService


@pytest.fixture
def estate(fake_ng) -> Estate:
    return Estate(fake_ng)


__all__ = ["AUTH", "CALLER_KEY", "Estate", "McpService", "OTHER_KEY", "SAMPLE_NOW_MS", "TOKEN", "digest_of"]
