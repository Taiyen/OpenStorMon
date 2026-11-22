"""A fake NG installation for the identity tools. `estate.architecture()` and `estate.search()` seed its responses;
`run(tool, args, sentence=...)` calls a tool through the registry, like the service does."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.core import schemas
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools import identity
from pyxbotagent.tools.registry import call_tool
from pyxbotagent.testing.ng_rows import search_parents

CLASSES = [
    {"class": "virtualization", "label": "Virtualization", "active": True},
    {"class": "backup", "label": "Backup", "active": True},
    {"class": "database", "label": "Database", "active": False},
]
PLATFORMS = {
    "virtualization": [{"hw_type": "vmware", "label": "VMware"}, {"hw_type": "hyperv", "label": "Hyper-V"}],
    "backup": [{"hw_type": "veeam", "label": "Veeam"}, {"hw_type": "veeambr", "label": "Veeam B&R"}],
}
KINDS = {
    "vmware": [{"subsystem": "vm", "label": "VMs"}, {"subsystem": "host", "label": "Hosts"},
               {"subsystem": "cluster", "label": "Clusters"}],
    "hyperv": [{"subsystem": "vm", "label": "VMs"}, {"subsystem": "host", "label": "Hosts"}],
    "veeam": [{"subsystem": "job", "label": "Jobs"}],
    "veeambr": [{"subsystem": "job", "label": "Jobs"}],
}
CLASS_OF = {row["hw_type"]: class_ for class_, rows in PLATFORMS.items() for row in rows}
METRICS = {("vmware", "vm"): [
    {"metric": "cpu_util", "label": "CPU utilization", "shortcut": "CPU", "unit": "%"},
    {"metric": "mem_used", "label": "Memory used", "shortcut": "MEM", "unit": "GiB"},
    {"metric": "disk_read", "label": "Disk read", "shortcut": None, "unit": "MB/s"},
]}
PROPERTIES = {("vmware", "vm"): [{"property_name": "power_state", "label": "Power state", "type": "string",
                                  "unit": None, "defaultPrefix": None}]}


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
        for (platform, kind), rows in METRICS.items():
            ng.add("GET", f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystem/{kind}/metrics",
                   response=rows)
        for (platform, kind), rows in PROPERTIES.items():
            ng.add("GET", f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystem/{kind}/properties",
                   params={"typed": "true"}, response=rows)
        return self

    @staticmethod
    def found(item_id: str, name: str, platform: str, kind: str, *, parent: str | None = None,
              parent_id: str | None = None) -> dict[str, Any]:
        return {"item_id": item_id, "label": name, "hw_type": platform, "class": CLASS_OF[platform],
                "subsystem": kind, **search_parents(parent, parent_id, kind="host" if parent_id else None)}

    def search(self, query: str, *rows: dict[str, Any]) -> "Estate":
        # metadata.max is the last index of the whole match set, not of the rows returned here
        answer = {"metadata": {"start": 0, "end": 199, "max": max(len(rows) - 1, 0), "page": 0}, "items": list(rows)}
        self.ng.add("GET", "architecture/search", params={"search": query, "limit": identity.SEARCH_READ},
                    response=answer)
        return self

    def contains(self, part: str, *rows: dict[str, Any]) -> "Estate":
        """NG's literal contains-search of one part of a name, answering the rows whose label holds it."""
        found = [row for row in rows if part.casefold() in str(row.get("label") or "").casefold()]
        answer = {"metadata": {"start": 0, "end": 199, "max": max(len(found) - 1, 0), "page": 0,
                               "total": len(found), "limit": identity.SEARCH_READ,
                               "name_filter": {"version": 1, "op": "contains", "value": part}},
                  "items": found}
        self.ng.add("GET", "architecture/search", params={"search": part, "name_op": "contains",
                                                         "limit": identity.SEARCH_READ}, response=answer)
        return self

    def near(self, query: str, *rows: dict[str, Any]) -> "Estate":
        """The reads of names close to one nothing wears: each part of it answers the rows holding that part (none
        when no rows are given, as for a name nothing is close to)."""
        for part in identity.near_pieces(query):
            self.contains(part, *rows)
        return self

    def children(self, item_id: str, *rows: dict[str, Any]) -> "Estate":
        """The objects NG lists directly under one object."""
        self.ng.add("GET", f"architecture/relations/{item_id}", params={"direction": "children"},
                    response={"direction": "children", "items": list(rows)})
        return self

    def paths(self, method: str = "GET") -> list[str]:
        return [path for asked, path, _payload in self.ng.requests if asked == method]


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
    return StaticCatalog(families={"veeam": ["veeam", "veeambr"]},
                         platform_words={"hyper-v": ["hyperv"], "vsphere": ["vmware"]},
                         kind_words={"virtual machine": [("vmware", "vm"), ("hyperv", "vm")]},
                         default_measures={("vmware", "vm"): "mem_used"})


@pytest.fixture
def run(ctx, store, fake_ng, words, clock):
    def call(name: str, args: dict[str, Any], *, sentence: str | None = None):
        outcome = call_tool(name, tool_ctx(call=ctx, sentence=sentence, catalog=words, clock=clock), store, fake_ng,
                            args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        return outcome

    return call
