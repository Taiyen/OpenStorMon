"""Fixtures for reading the whole sentence: NG's classes, platforms and kinds, short and plural words among them."""

from __future__ import annotations

from types import SimpleNamespace
from typing import Any

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.catalog.catalog import load_catalog
from pyxbotagent.core import schemas
from pyxbotagent.testing import tool_ctx, turn_world
from pyxbotagent.tools import identity
from pyxbotagent.tools.registry import Registry, call_tool

CLASSES = [{"class": "virtualization", "label": "Server", "active": True},
           {"class": "storage", "label": "Storage", "active": True},
           {"class": "lan", "label": "LAN", "active": True},
           {"class": "container", "label": "Container", "active": True},
           {"class": "database", "label": "Database", "active": True},
           {"class": "backup", "label": "Backup", "active": True},
           {"class": "tape", "label": "Tape", "active": True},
           {"class": "cloud", "label": "Cloud", "active": True},
           {"class": "serversp", "label": "Server Hardware", "active": True}]
PLATFORMS = {"virtualization": [{"hw_type": "vmware", "label": "VMware"}, {"hw_type": "linux", "label": "OS Agent"},
                                {"hw_type": "gpu", "label": "Linux GPU"}, {"hw_type": "power",
                                                                          "label": "IBM Power Systems"}],
             "storage": [{"hw_type": "unity", "label": "EMC Unity"}, {"hw_type": "storeonce", "label": "HPE StoreOnce"},
                         {"hw_type": "ddnintelliflash", "label": "DDN Intelliflash"}],
             "lan": [{"hw_type": "firewallcisco", "label": "Cisco Firewall"}, {"hw_type": "fortigate",
                                                                             "label": "FortiGate"},
                     {"hw_type": "lanothers", "label": "LAN Others"}],
             "container": [{"hw_type": "kubernetes", "label": "Kubernetes"}],
             "database": [{"hw_type": "oracledb", "label": "Oracle Database"}],
             "backup": [{"hw_type": "veeam", "label": "Veeam B&R"}, {"hw_type": "netbackup",
                                                                    "label": "Cohesity (Veritas) NetBackup"}],
             "tape": [{"hw_type": "ibmts4500", "label": "TS4500 Tape Library"}],
             "cloud": [{"hw_type": "aws", "label": "Amazon Web Services"}],
             "serversp": [{"hw_type": "hpeilo", "label": "HPE iLO"}]}
KINDS = {"vmware": [{"subsystem": "esxi", "label": "ESXi"}, {"subsystem": "vm", "label": "VM"},
                    {"subsystem": "datastore", "label": "Datastore"}],
         "linux": [{"subsystem": "server", "label": "Server"}, {"subsystem": "job", "label": "Job"}],
         "power": [{"subsystem": "vm", "label": "LPAR"}, {"subsystem": "server", "label": "Server"},
                   {"subsystem": "sysbus", "label": "IO Buses"}],
         "gpu": [{"subsystem": "gpu", "label": "GPU"}, {"subsystem": "process", "label": "GPU Process"}],
         "unity": [{"subsystem": "nas", "label": "NAS"}, {"subsystem": "pool", "label": "Pool"}],
         "storeonce": [{"subsystem": "nas", "label": "NAS"}, {"subsystem": "cat", "label": "Catalyst"}],
         "ddnintelliflash": [{"subsystem": "oss", "label": "OSS"}],
         "firewallcisco": [{"subsystem": "ha", "label": "HA"}, {"subsystem": "qos", "label": "QoS"}],
         "fortigate": [{"subsystem": "hamember", "label": "HA"}],
         "kubernetes": [{"subsystem": "job", "label": "Job"}, {"subsystem": "storageclass",
                                                                "label": "Storage Class"}],
         "oracledb": [{"subsystem": "waitclass", "label": "Wait Class"}, {"subsystem": "service",
                                                                          "label": "Service"}],
         "veeam": [{"subsystem": "jobs", "label": "Jobs"}, {"subsystem": "jobservertotals",
                                                            "label": "Job Server Totals"}],
         "netbackup": [{"subsystem": "job", "label": "Job"}],
         "ibmts4500": [{"subsystem": "iostation", "label": "I/O Station"},
                       {"subsystem": "iostations", "label": "I/O Stations"},
                       {"subsystem": "accessor", "label": "Robotic Accessors"}],
         "lanothers": [{"subsystem": "device", "label": "Device"}],
         "aws": [{"subsystem": "ec2", "label": "Elastic Compute Cloud"}],
         "hpeilo": [{"subsystem": "system", "label": "System"}]}
CLASS_OF = {row["hw_type"]: class_ for class_, rows in PLATFORMS.items() for row in rows}


def row(item_id: str, name: str, platform: str, kind: str) -> dict[str, Any]:
    """One object as NG's search lists it."""
    return {"item_id": item_id, "label": name, "hw_type": platform, "class": CLASS_OF[platform], "subsystem": kind}


@pytest.fixture(scope="session")
def signed_catalog():
    return load_catalog(None)


@pytest.fixture
def agent_catalog(signed_catalog):
    return signed_catalog


@pytest.fixture
def world() -> turn_world.World:
    """A turn's tools are the real ones: the search a test registers, and the answer."""
    held = turn_world.World()
    held.registry = Registry()
    return held


@pytest.fixture
def ng_definitions(fake_ng, clock):
    """NG's vocabulary recorded, with a metadata cache of this test only; a whole turn reads it the same way."""
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    fake_ng.add("GET", "architecture/classes", response=CLASSES)
    for class_, rows in PLATFORMS.items():
        fake_ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
    for platform, rows in KINDS.items():
        fake_ng.add("GET", f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystems", response=rows)
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture
def meta(ng_definitions, fake_ng, clock, ctx, signed_catalog):
    """NG's vocabulary read once, every platform's kinds held."""
    held = identity.ng_metadata(tool_ctx(call=ctx, catalog=signed_catalog, clock=clock), fake_ng)
    held.all_kinds()
    return held


@pytest.fixture
def sentence(ctx, clock, signed_catalog):
    """sentence(text) -> the tool context of a turn whose person wrote that text."""
    return lambda text: tool_ctx(call=ctx, sentence=text, catalog=signed_catalog, clock=clock)


@pytest.fixture
def read(meta, sentence):
    """read(text) -> {word the person wrote: the kinds the sentence-wide reading reads it as}."""
    def call(text: str) -> dict[str, set[str]]:
        tctx = sentence(text)
        said = identity.said_vocabulary(tctx, meta, platforms=identity._held_platforms(meta))
        return {word.written: {one.kind for one in word.readings if one.as_ == "kind"} for word in said}

    return call


def _named(one) -> set[tuple[str, str]]:
    if one.as_ == "platform":
        return {("platform", platform) for platform in one.platforms}
    return {(one.as_, one.kind if one.as_ == "kind" else one.class_ or one.label)}


@pytest.fixture
def read_as(meta, sentence):
    """read_as(text) -> {word the person wrote: {(read as, the platform, class or kind it names)}}."""
    def call(text: str) -> dict[str, set[tuple[str, str]]]:
        said = identity.said_vocabulary(sentence(text), meta, platforms=identity._held_platforms(meta))
        return {word.written: set().union(*(_named(one) for one in word.readings)) for word in said}

    return call


@pytest.fixture
def scope_of(meta, sentence):
    """scope_of(text) -> {word: {(read as, the platform, class or kind)}} as asked_scope takes the sentence."""
    def call(text: str) -> dict[str, set[tuple[str, str]]]:
        out: dict[str, set[tuple[str, str]]] = {}
        for word in identity.asked_scope(sentence(text), meta):
            named = {("platform", one) for one in word.platforms} if word.as_ == "platform" else \
                {(word.as_, word.kind if word.as_ == "kind" else word.class_ or "")}
            out.setdefault(word.word, set()).update(named)
        return out

    return call


@pytest.fixture
def asked(meta, sentence):
    """asked(text) -> {word: the kinds asked_scope takes from it}, the reading check_kind puts a refusal right by."""
    def call(text: str) -> dict[str, set[str]]:
        out: dict[str, set[str]] = {}
        for word in identity.asked_scope(sentence(text), meta):
            if word.as_ == "kind" and word.kind:
                out.setdefault(word.word, set()).add(word.kind)
        return out

    return call


def record_names_starting(fake_ng, query: str, *rows: dict[str, Any]) -> None:
    """NG's search answering the objects whose names start with `query`, and saying it matched them so."""
    fake_ng.add("GET", "architecture/search",
                params={"search": query, "name_op": "prefix", "limit": identity.SEARCH_READ},
                response={"metadata": {"start": 0, "end": 199, "max": max(len(rows) - 1, 0), "page": 0,
                                       "name_filter": {"op": "prefix"}},
                          "items": list(rows)})


@pytest.fixture
def names_starting(ctx, store, fake_ng, clock, signed_catalog, meta):
    """names_starting(text, query, *rows) -> search_objects over the names that start with `query`."""
    def call(text: str, query: str, *rows: dict[str, Any]):
        record_names_starting(fake_ng, query, *rows)
        outcome = call_tool("search_objects", tool_ctx(call=ctx, sentence=text, catalog=signed_catalog, clock=clock),
                            store, fake_ng, {"query": query, "name_op": "prefix"})
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        return outcome.answer

    return call


@pytest.fixture
def name_found(ctx, store, fake_ng, clock, signed_catalog, meta):
    """name_found(text, name, *rows) -> search_objects for a name NG's search finds on those rows."""
    def call(text: str, name: str, *rows: dict[str, Any]):
        fake_ng.add("GET", "architecture/search", params={"search": name, "limit": identity.SEARCH_READ},
                    response={"metadata": {"start": 0, "end": 199, "max": max(len(rows) - 1, 0), "page": 0},
                              "items": list(rows)})
        outcome = call_tool("search_objects", tool_ctx(call=ctx, sentence=text, catalog=signed_catalog, clock=clock),
                            store, fake_ng, {"query": name})
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        return outcome.answer

    return call


@pytest.fixture
def made(fake_ng) -> SimpleNamespace:
    """Objects and search answers as NG writes them, for test files, which never import from conftest."""
    return SimpleNamespace(row=row, names_starting=lambda query, *rows: record_names_starting(fake_ng, query, *rows))
