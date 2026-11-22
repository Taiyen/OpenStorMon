"""A small stand-in installation for the scope tests: several classes, platforms and kinds that share words (a
cluster on three platforms, a pool in storage and a storage pool on a server platform, a server kind of a class
labelled Server, databases and backup jobs of the same technology). `estate.architecture()` records NG's definitions; `run(tool, args, sentence=...)` calls a tool
through the registry. Every name and id is a placeholder."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.core import schemas
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools import identity
from pyxbotagent.tools.registry import call_tool
from pyxbotagent.testing.ng_rows import as_search_row, root_parent

CLASSES = [
    {"class": "virtualization", "label": "Server", "active": True},
    {"class": "storage", "label": "Storage", "active": True},
    {"class": "container", "label": "Container", "active": True},
    {"class": "database", "label": "Database", "active": True},
    {"class": "backup", "label": "Backup", "active": True},
]
PLATFORMS = {
    "virtualization": [{"hw_type": "vmware", "label": "VMware"}, {"hw_type": "nutanix", "label": "Nutanix"},
                       {"hw_type": "xenserver", "label": "XenServer"}, {"hw_type": "power", "label": "IBM Power"}],
    "storage": [{"hw_type": "eseries", "label": "E-Series"}, {"hw_type": "netapp", "label": "NetApp"}],
    "container": [{"hw_type": "kubernetes", "label": "Kubernetes"}, {"hw_type": "openshift", "label": "OpenShift"}],
    "database": [{"hw_type": "postgres", "label": "PostgreSQL"}, {"hw_type": "sqlserver", "label": "SQL Server"}],
    "backup": [{"hw_type": "commvault", "label": "Commvault"}],
}
KINDS = {
    "vmware": [{"subsystem": "vm", "label": "VM"}, {"subsystem": "esxi", "label": "ESXi"},
               {"subsystem": "cluster", "label": "Cluster"}, {"subsystem": "datastore", "label": "Datastore"}],
    "nutanix": [{"subsystem": "vm", "label": "VM"}, {"subsystem": "cluster", "label": "Cluster"},
                {"subsystem": "host", "label": "Host"}, {"subsystem": "storage_pool", "label": "Storage pool"},
                {"subsystem": "storage_volume", "label": "Storage volume"}],
    "xenserver": [{"subsystem": "vm", "label": "VM"}, {"subsystem": "pool", "label": "Pool"},
                  {"subsystem": "ha", "label": "HA"}],
    "power": [{"subsystem": "server", "label": "Server"}, {"subsystem": "lpar", "label": "LPAR"}],
    "eseries": [{"subsystem": "pool", "label": "Pool"}, {"subsystem": "volume", "label": "Volume"}],
    "netapp": [{"subsystem": "pool", "label": "Pool"}, {"subsystem": "volume", "label": "Volume"}],
    "kubernetes": [{"subsystem": "cluster", "label": "Cluster"}, {"subsystem": "node", "label": "Node"}],
    "openshift": [{"subsystem": "cluster", "label": "Cluster"}, {"subsystem": "node", "label": "Node"}],
    "postgres": [{"subsystem": "db", "label": "Instance"}],
    "sqlserver": [{"subsystem": "db", "label": "Instance"}],
    "commvault": [{"subsystem": "postgresqlbackup", "label": "PostgreSQL backup"}],
}
CLASS_OF = {row["hw_type"]: class_ for class_, rows in PLATFORMS.items() for row in rows}
ITEMS = "architecture/items"


class Estate:
    def __init__(self, fake_ng) -> None:
        self.ng = fake_ng

    def architecture(self) -> "Estate":
        ng = self.ng
        ng.add("GET", "architecture/classes", response=CLASSES)
        for class_, rows in PLATFORMS.items():
            ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
        for platform, rows in KINDS.items():
            ng.add("GET", f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystems", response=rows)
        for class_ in PLATFORMS:
            # no devices: the note naming platforms not read stays out of these scope tests
            ng.add("POST", ITEMS, body={"subject": {"devices": True, "class": class_}, "page": 1, "limit": 1000},
                   response={"count": 0, "page": 1, "limit": 1000, "items": []})
        return self

    @staticmethod
    def row(item_id: str, name: str, platform: str, kind: str, *, parent: str | None = None,
            parent_id: str | None = None) -> dict[str, Any]:
        return {"item_id": item_id, "label": name, "hw_type": platform, "class": CLASS_OF[platform],
                "subsystem": kind, **root_parent(parent, parent_id)}

    def items(self, subject: dict[str, Any], *rows: dict[str, Any], **more: Any) -> "Estate":
        """NG's listing of one subject, answering the rows given."""
        self.ng.add("POST", ITEMS, body={"subject": subject, "page": 1, "limit": 1000, **more},
                    response={"count": len(rows), "page": 1, "limit": 1000, "items": list(rows)})
        return self

    def count(self, subject: dict[str, Any], total: int) -> "Estate":
        self.ng.add("POST", ITEMS, body={"subject": subject, "count": True}, response={"count": total})
        return self

    def search(self, query: str, *rows: dict[str, Any]) -> "Estate":
        # the search lists the same objects with their direct parents, where the listing names the root parent
        answer = {"metadata": {"start": 0, "end": 199, "max": max(len(rows) - 1, 0), "page": 0},
                  "items": [as_search_row(row) for row in rows]}
        self.ng.add("GET", "architecture/search", params={"search": query, "limit": identity.SEARCH_READ},
                    response=answer)
        return self

    def posted(self) -> list[Any]:
        return [payload for method, _path, payload in self.ng.requests if method == "POST"]


@pytest.fixture(autouse=True)
def metadata_cache(clock) -> NgMetadataCache:
    # a cache of its own per test, so the process-wide cache is left alone
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture
def estate(fake_ng) -> Estate:
    return Estate(fake_ng)


@pytest.fixture
def words() -> StaticCatalog:
    # as the catalog view reads it at run time: its own words, then NG's platform keys and labels
    own = {row["label"]: [row["hw_type"]] for rows in PLATFORMS.values() for row in rows}
    return StaticCatalog(platform_words={"k8s": ["kubernetes"], **own},
                         kind_words={"database": [("postgres", "db"), ("sqlserver", "db")],
                                     "databases": [("postgres", "db"), ("sqlserver", "db")]})


@pytest.fixture
def at(ctx, words, clock):
    """The tool context of one sentence."""
    def make(sentence: str | None):
        return tool_ctx(call=ctx, sentence=sentence, catalog=words, clock=clock)

    return make


@pytest.fixture
def meta(estate, fake_ng, at):
    """NG's metadata of the estate, read once into the test's cache (as a turn's first tool would)."""
    estate.architecture()
    held = identity.ng_metadata(at(None), fake_ng)
    held.all_kinds()
    return held


@pytest.fixture
def run(ctx, store, fake_ng, words, clock):
    def call(name: str, args: dict[str, Any], *, sentence: str | None = None):
        outcome = call_tool(name, tool_ctx(call=ctx, sentence=sentence, catalog=words, clock=clock), store, fake_ng,
                            args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        return outcome

    return call
