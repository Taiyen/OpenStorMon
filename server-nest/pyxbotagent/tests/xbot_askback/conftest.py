"""Fixtures of the ask-back tests: a small NG estate with the labels NG gives its classes, platforms and kinds, the
real search, address and relation tools, and one whole turn with a scripted model over them. Every name, id and
address is made up."""

from __future__ import annotations

from typing import Any, Callable

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.agent.runner import run_turn
from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.testing import ask_request, credentials, tool_ctx, turn_world
from pyxbotagent.tools import identity, relations
from pyxbotagent.tools.registry import Registry
from pyxbotagent.testing.ng_rows import search_parents

CLASSES = [{"class": "virtualization", "label": "Virtualization", "active": True},
           {"class": "storage", "label": "Storage", "active": True},
           {"class": "backup", "label": "Backup", "active": True},
           {"class": "tape", "label": "Tape", "active": True}]
PLATFORMS = {"virtualization": [{"hw_type": "vmware", "label": "VMware"}],
             "storage": [{"hw_type": "compellent", "label": "Dell Compellent"},
                         {"hw_type": "eseries", "label": "E-series"}],
             "backup": [{"hw_type": "commvault", "label": "Commvault"}, {"hw_type": "veeam", "label": "Veeam B&R"}],
             "tape": [{"hw_type": "ts3500", "label": "TS3500 Tape Library"}]}
KINDS = {"vmware": [{"subsystem": "esxi", "label": "ESXi"}, {"subsystem": "vcenter", "label": "vCenter"},
                    {"subsystem": "datacenter", "label": "Datacenter"}, {"subsystem": "vm", "label": "VM"},
                    {"subsystem": "datastore", "label": "Datastore"}],
         "compellent": [{"subsystem": "device", "label": "Device"}],
         "eseries": [{"subsystem": "volume", "label": "Volume"}, {"subsystem": "device", "label": "Device"},
                     {"subsystem": "host", "label": "Host"}],
         "commvault": [{"subsystem": "device", "label": "Device"}],
         "veeam": [{"subsystem": "job", "label": "Job"}],
         "ts3500": [{"subsystem": "device", "label": "Device"}]}
CLASS_OF = {row["hw_type"]: class_ for class_, rows in PLATFORMS.items() for row in rows}
PLACE_READ = {"direction": "ancestry", "depth": identity.ABOVE_DEPTH}


def row(item_id: str, name: str, platform: str, kind: str, *, parent: str | None = None,
        parent_id: str | None = None, parent_kind: str | None = None, **more: Any) -> dict[str, Any]:
    """One object as NG's search lists it."""
    return {"item_id": item_id, "label": name, "hw_type": platform, "class": CLASS_OF[platform], "subsystem": kind,
            **search_parents(parent, parent_id, kind=parent_kind), **more}


def _page(rows: list[dict[str, Any]], **metadata: Any) -> dict[str, Any]:
    return {"metadata": {"start": 0, "end": 199, "max": max(len(rows) - 1, 0), "page": 0, **metadata},
            "items": list(rows)}


class Estate:
    """What NG answers in one test."""

    row = staticmethod(row)

    def __init__(self, fake_ng) -> None:
        self.ng = fake_ng

    def labels(self) -> "Estate":
        self.ng.add("GET", "architecture/classes", response=CLASSES)
        for class_, rows in PLATFORMS.items():
            self.ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
        for platform, rows in KINDS.items():
            self.ng.add("GET", f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystems",
                        response=rows)
        return self

    def search(self, query: str, *rows: dict[str, Any]) -> "Estate":
        self.ng.add("GET", "architecture/search", params={"search": query, "limit": identity.SEARCH_READ},
                    response=_page(list(rows)))
        return self

    def near(self, query: str, *rows: dict[str, Any]) -> "Estate":
        """Nothing wears the name; NG's contains-search of each part of it answers the rows whose name holds it."""
        self.search(query)
        for part in identity.near_pieces(query):
            found = [one for one in rows if part.casefold() in one["label"].casefold()]
            self.ng.add("GET", "architecture/search",
                        params={"search": part, "name_op": "contains", "limit": identity.SEARCH_READ},
                        response=_page(found, total=len(found), limit=identity.SEARCH_READ,
                                       name_filter={"version": 1, "op": "contains", "value": part}))
        return self

    def address(self, value: str, *rows: dict[str, Any]) -> "Estate":
        self.ng.add("GET", "architecture/search", params={"ip_op": "eq", "limit": 10, "ip": value},
                    response=_page(list(rows)))
        return self

    def above(self, item_id: str, *places: tuple[str, str, str, str, int]) -> "Estate":
        """What NG lists above an object: (item id, name, platform, kind, depth), nearest first."""
        self.ng.add("GET", f"architecture/relations/{item_id}", params=PLACE_READ, response={
            "direction": "ancestry", "items": [{"item_id": one, "label": name, "hw_type": platform, "subsystem": kind,
                                                "depth": depth, "is_root": False}
                                               for one, name, platform, kind, depth in places]})
        return self


@pytest.fixture
def estate(fake_ng) -> Estate:
    return Estate(fake_ng)


@pytest.fixture
def labelled(fake_ng, clock, ctx, estate):
    """NG's labels recorded and read once into a metadata cache of this test only, as earlier turns leave it."""
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    estate.labels()
    identity.ng_metadata(tool_ctx(call=ctx, clock=clock), fake_ng).all_kinds()
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture
def tools(world) -> Registry:
    world.registry = Registry()
    for name, fn in (("search_objects", identity.search_objects), ("find_by_address", identity.find_by_address),
                     ("relations", relations.relations), ("custom_groups", relations.custom_groups),
                     ("tags", relations.tags)):
        world.registry.tool(name)(fn)
    return world.registry


@pytest.fixture
def ask(runtime, tools, labelled) -> Callable[..., tuple[dict[str, Any], ScriptedAdapter]]:
    """One turn with a scripted model over the real tools: ask(message, steps, **ask fields) -> (Message, model)."""
    counter = {"n": 0}

    def run(message: str, steps: list[Any], **fields: Any):
        counter["n"] += 1
        adapter = ScriptedAdapter(steps, language="en")
        request = ask_request(message, credentials=credentials(model=turn_world.model_config()),
                              turn_token=f"turn-{counter['n']}", **fields)
        answer = run_turn(request, runtime, adapter_factory=lambda choice: adapter, registry=tools, environ={})
        return answer, adapter

    return run
