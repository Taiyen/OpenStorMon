"""A small made-up installation and whole turns of the service with its real tools and a scripted model."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.agent.runner import default_registry, run_turn
from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.core import schemas
from pyxbotagent.core.config import Config
from pyxbotagent.core.context import ModelConfig
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.testing import StaticCatalog, ask_request, credentials
from pyxbotagent.tools import identity

CLASSES = [{"class": "storage", "label": "Storage", "active": True},
           {"class": "database", "label": "Database", "active": True},
           {"class": "virtualization", "label": "Server", "active": True}]
PLATFORMS = {"storage": [{"hw_type": "3par", "label": "3PAR"}, {"hw_type": "unity", "label": "Dell Unity"}],
             "database": [{"hw_type": "postgres", "label": "PostgreSQL"}],
             "virtualization": [{"hw_type": "vmware", "label": "VMware"}]}
KINDS = {"3par": [{"subsystem": "host", "label": "Host"}, {"subsystem": "pool", "label": "Pool"}],
         "unity": [{"subsystem": "host", "label": "Host"}, {"subsystem": "pool", "label": "Pool"}],
         "postgres": [{"subsystem": "dbfolders", "label": "Cluster"}],
         "vmware": [{"subsystem": "vm", "label": "VM"}]}
CLASS_OF = {row["hw_type"]: class_ for class_, rows in PLATFORMS.items() for row in rows}
ITEMS = "architecture/items"

CLUSTERS = [("pg-1", "pg-alpha.example"), ("pg-2", "pg-beta.example"), ("pg-3", "pg-gamma.example")]
HOSTS = [("h-1", "host-a"), ("h-2", "host-b"), ("h-3", "host-c"), ("h-4", "host-d"), ("h-5", "host-e"),
         ("h-6", "host-f")]
UNITY_HOSTS = [("u-1", "unity-host-a"), ("u-2", "unity-host-b")]
POOLS = [("p-1", "pool-a"), ("p-2", "pool-b")]
VMS = [("vm-1", "app-a"), ("vm-2", "app-b"), ("vm-3", "app-c"), ("vm-4", "app-d")]


def row(item_id: str, name: str, platform: str, kind: str) -> dict[str, Any]:
    return {"item_id": item_id, "label": name, "hw_type": platform, "class": CLASS_OF[platform], "subsystem": kind}


class Estate:
    def __init__(self, ng) -> None:
        self.ng = ng

    def architecture(self) -> "Estate":
        self.ng.add("GET", "architecture/classes", response=CLASSES)
        for class_, rows in PLATFORMS.items():
            self.ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
        for platform, rows in KINDS.items():
            self.ng.add("GET", f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystems",
                        response=rows)
        return self

    def listing(self, platform: str, kind: str, objects: list[tuple[str, str]], *,
                devices: bool = False) -> "Estate":
        """NG's listing and count of one kind on one platform, or of its devices, with or without the class sent."""
        rows = [row(item_id, name, platform, kind) for item_id, name in objects]
        subjects: list[dict[str, Any]] = ([{"devices": True, "hw_type": platform}] if devices else
                                          [{"subsystem": kind, "class": CLASS_OF[platform], "hw_type": platform},
                                           {"subsystem": kind, "hw_type": platform}])
        for subject in subjects:
            self.ng.add("POST", ITEMS, body={"subject": subject, "page": 1, "limit": 1000},
                        response={"count": len(rows), "page": 1, "limit": 1000, "items": rows})
            if not devices:
                self.ng.add("POST", ITEMS, body={"subject": subject, "count": True}, response={"count": len(rows)})
        # a set read again asks NG for its members' configuration; these keep none
        self.ng.add("POST", "exporter/configuration",
                    body={"uuids": [item_id for item_id, _name in objects], "typed": True, "properties": []},
                    response=[{**one, "configuration": {}} for one in rows])
        return self

    def nothing_named(self, query: str) -> "Estate":
        """NG's search of a name no object wears, and of the pieces a close name is looked for by."""
        answer = {"metadata": {"start": 0, "end": 0, "max": 0, "page": 0}, "items": []}
        self.ng.add("GET", "architecture/search", params={"search": query, "limit": identity.SEARCH_READ},
                    response=answer)
        for piece in identity.near_pieces(query):
            self.ng.add("GET", "architecture/search",
                        params={"search": piece, "name_op": "contains", "limit": identity.SEARCH_READ},
                        response=answer)
        return self

    def whole(self) -> "Estate":
        """Every listing and count of the installation."""
        self.architecture()
        self.listing("postgres", "dbfolders", CLUSTERS)
        self.listing("postgres", "dbfolders", CLUSTERS, devices=True)
        self.listing("3par", "host", HOSTS)
        self.listing("unity", "host", UNITY_HOSTS)
        self.listing("3par", "pool", POOLS)
        self.listing("vmware", "vm", VMS)
        return self


@pytest.fixture(autouse=True)
def metadata_cache(clock):
    # a cache of its own per test, so the process-wide cache is left alone
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture
def estate(fake_ng) -> Estate:
    return Estate(fake_ng).whole()


@pytest.fixture
def turn(clock, store, fake_ng, estate):
    """One turn of the service with its real tools: turn(sentence, steps) -> (Message, the scripted model)."""
    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=StaticCatalog(),
                      ng_factory=lambda ctx, creds: fake_ng)
    model = ModelConfig(provider="openai", model="gpt-4.1-2025-04-14",
                        endpoint="https://llm.invalid/v1/chat/completions", api_key="sk-placeholder-000000",
                        project_id=None, enabled=True, source="ng-settings")
    counter = {"n": 0}

    def run(sentence: str, steps: list[Any]) -> tuple[dict[str, Any], ScriptedAdapter]:
        counter["n"] += 1
        adapter = ScriptedAdapter(steps)
        request = ask_request(sentence, credentials=credentials(model=model), turn_token=f"turn-{counter['n']}")
        answer = run_turn(request, runtime, adapter_factory=lambda choice: adapter, registry=default_registry(),
                          environ={})
        assert not schemas.errors(answer, "message"), schemas.errors(answer, "message")
        return answer, adapter

    return run
