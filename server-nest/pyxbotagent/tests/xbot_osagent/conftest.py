"""A small stand-in of the .40 labels for the OS Agent names, with a few placeholder objects per kind."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.agent.runner import default_registry, run_turn
from pyxbotagent.catalog import NgMetadataCache, load_catalog
from pyxbotagent.core import schemas
from pyxbotagent.core.config import Config
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.testing import ask_request, credentials, tool_ctx, turn_world
from pyxbotagent.testing.fake_ng import normalize_path
from pyxbotagent.tools import identity
from pyxbotagent.tools.registry import call_tool
from pyxbotagent.testing.ng_rows import as_search_row, root_parent

CLASSES = [{"class": "virtualization", "label": "Server", "active": True},
           {"class": "serversp", "label": "Server SP", "active": True},
           {"class": "container", "label": "Container", "active": True},
           {"class": "san", "label": "SAN", "active": True}]
PLATFORMS = {
    "virtualization": [{"hw_type": "linux", "label": "OS Agent"}, {"hw_type": "as400", "label": "OS Agent (IBM i)"},
                       {"hw_type": "solaris", "label": "Solaris"}, {"hw_type": "windows", "label": "Windows / Hyper-V"},
                       {"hw_type": "vmware", "label": "VMware"}, {"hw_type": "power", "label": "IBM Power Systems"}],
    "serversp": [{"hw_type": "supermicro", "label": "Supermicro"}],
    "container": [{"hw_type": "kubernetes", "label": "Kubernetes"},
                  {"hw_type": "openshift", "label": "Red Hat OpenShift"},
                  {"hw_type": "tanzu", "label": "VMware Tanzu"}],
    "san": [{"hw_type": "sanbrcd", "label": "SAN Brocade"},
            {"hw_type": "sanbrcdrestapi", "label": "SAN Brocade REST API"},
            {"hw_type": "sancisco", "label": "SAN Cisco"}],
}
KINDS = {
    "linux": [{"subsystem": "group", "label": "Linux Group"}, {"subsystem": "server", "label": "Server"},
              {"subsystem": "job", "label": "Job"}, {"subsystem": "lan", "label": "LAN interface"},
              {"subsystem": "fs", "label": "FS"}],
    "as400": [{"subsystem": "server", "label": "Server"}, {"subsystem": "job", "label": "JOB"},
              {"subsystem": "asp", "label": "ASP"}],
    "solaris": [{"subsystem": "cdom", "label": "CDOM"}, {"subsystem": "ldom", "label": "LDOM"},
                {"subsystem": "osagent", "label": "OS Agent"}, {"subsystem": "osagent_zone", "label": "Zone OS Agent"}],
    "windows": [{"subsystem": "server", "label": "Server"}, {"subsystem": "vm", "label": "VM"},
                {"subsystem": "cluster", "label": "Cluster"}],
    "vmware": [{"subsystem": "vm", "label": "VM"}, {"subsystem": "esxi", "label": "ESXi"},
               {"subsystem": "cluster", "label": "Cluster"}],
    "power": [{"subsystem": "server", "label": "Server"}, {"subsystem": "lpar", "label": "LPAR"}],
    "supermicro": [{"subsystem": "device", "label": "Device"}],
    "kubernetes": [{"subsystem": "cluster", "label": "Cluster"}, {"subsystem": "node", "label": "Node"}],
    "openshift": [{"subsystem": "cluster", "label": "Cluster"}, {"subsystem": "node", "label": "Node"}],
    "tanzu": [{"subsystem": "cluster", "label": "Cluster"}, {"subsystem": "node", "label": "Node"},
              {"subsystem": "vm", "label": "VM"}],
    "sanbrcd": [{"subsystem": "device", "label": "Device"}, {"subsystem": "sanport", "label": "SAN Port"}],
    "sanbrcdrestapi": [{"subsystem": "device", "label": "Device"}, {"subsystem": "sanport", "label": "SAN Port"}],
    "sancisco": [{"subsystem": "device", "label": "Device"}, {"subsystem": "sanport", "label": "SAN Port"}],
}
#: A few of NG's metric definitions of the OS Agent grains, keys and families as on .40: IBM i servers record no CPU.
METRICS = {
    ("linux", "server"): [
        {"metric": "cpu_util", "label": "Usage", "unit": "percent", "shortcut": "%", "family": "cpu_utilization",
         "grain_default": True},
        {"metric": "cpu_idle", "label": "Idle", "unit": "percent", "shortcut": "%", "family": "cpu_utilization",
         "grain_default": False},
        {"metric": "mem_util", "label": "Memory %", "unit": "percent", "shortcut": "%", "family": "memory",
         "grain_default": False}],
    ("as400", "server"): [
        {"metric": "active_jobs_in_system", "label": "JOBS active", "unit": "count", "shortcut": "count",
         "family": "count", "grain_default": True}],
    ("solaris", "osagent"): [
        {"metric": "cpu_user", "label": "User", "unit": "percent", "shortcut": "%", "family": "cpu_utilization",
         "grain_default": False},
        {"metric": "cpu_idle", "label": "Idle", "unit": "percent", "shortcut": "%", "family": "cpu_utilization",
         "grain_default": False},
        {"metric": "load_avrg_perc", "label": "Load Average %", "unit": "percent", "shortcut": "%",
         "family": "utilization", "grain_default": True}],
}
AGGREGATE = "exporter/timeseries/aggregate"
CLASS_OF = {row["hw_type"]: class_ for class_, rows in PLATFORMS.items() for row in rows}
ITEMS = "architecture/items"
#: How many objects each grain holds here, never the .40 counts.
HELD = {("linux", "server"): 4, ("as400", "server"): 2, ("solaris", "osagent"): 3, ("solaris", "cdom"): 1,
        ("windows", "server"): 2, ("power", "server"): 2, ("kubernetes", "cluster"): 1, ("openshift", "cluster"): 1,
        ("vmware", "cluster"): 2, ("vmware", "vm"): 3, ("tanzu", "cluster"): 1, ("sanbrcd", "sanport"): 3,
        ("sanbrcdrestapi", "sanport"): 2, ("sancisco", "sanport"): 2}


def row(platform: str, kind: str, number: int) -> dict[str, Any]:
    return {"item_id": f"{platform}-{kind}-{number}", "label": f"{platform}-{kind}-{number:02d}", "hw_type": platform,
            "class": CLASS_OF[platform], "subsystem": kind, **root_parent()}


def rows(platform: str, kind: str) -> list[dict[str, Any]]:
    return [row(platform, kind, number) for number in range(1, HELD.get((platform, kind), 0) + 1)]


class Estate:
    def __init__(self, fake_ng) -> None:
        self.ng = fake_ng

    def architecture(self) -> "Estate":
        ng = self.ng
        ng.add("GET", "architecture/classes", response=CLASSES)
        for class_, listed in PLATFORMS.items():
            ng.add("GET", f"architecture/class/{class_}/hw_types", response=listed)
        for platform, listed in KINDS.items():
            ng.add("GET", f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystems", response=listed)
        for (platform, kind), defined in METRICS.items():
            grain = f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystem/{kind}"
            ng.add("GET", f"{grain}/metrics", response=defined)
            ng.add("GET", f"{grain}/properties", params={"typed": "true"}, response=[])
        return self

    def items(self, platform: str | None, kind: str, *, class_: str | None = None) -> "Estate":
        """NG's listing and count of one grain, or of a kind on every platform when no platform is given."""
        subject: dict[str, Any] = {"subsystem": kind}
        if class_:
            subject["class"] = class_
        if platform:
            subject["hw_type"] = platform
        held = rows(platform, kind) if platform else [one for (owner, own), _n in HELD.items() if own == kind
                                                        for one in rows(owner, own)]
        self.ng.add("POST", ITEMS, body={"subject": subject, "page": 1, "limit": 1000},
                    response={"count": len(held), "page": 1, "limit": 1000, "items": held})
        self.ng.add("POST", ITEMS, body={"subject": subject, "count": True}, response={"count": len(held)})
        return self

    def search(self, query: str, *found: dict[str, Any]) -> "Estate":
        # the search lists the objects with their direct parents, where a listing names the root parent
        answer = {"metadata": {"start": 0, "end": 199, "max": max(len(found) - 1, 0), "page": 0},
                  "items": [as_search_row(row) for row in found]}
        self.ng.add("GET", "architecture/search", params={"search": query, "limit": identity.SEARCH_READ},
                    response=answer)
        return self


def aggregate(body: dict[str, Any]) -> dict[str, Any]:
    """NG's aggregate door over a scope: each platform's own key, a coverage row each, a made-up value per object."""
    scope = body.get("scope") or {}
    kind = scope.get("kind")
    platforms = [scope["platform"]] if scope.get("platform") else list(scope.get("platforms") or [])
    coverage, items = [], []
    for platform in platforms:
        defined = METRICS.get((platform, kind), [])
        if body.get("metric"):
            keys = [one["metric"] for one in defined if one["metric"] in body["metric"]]
            reason = "no_metric"
        else:
            keys = [one["metric"] for one in defined if one["family"] == body.get("metric_family")
                    and one["unit"] == body.get("unit")]
            reason = "no_family"
        held = rows(platform, kind)
        if not keys:
            coverage.append({"platform": platform, "reason": reason, "items_count": len(held)})
            continue
        coverage.append({"platform": platform, "key": keys[0], "items_count": len(held)})
        items += [{**one, "contributed_key": keys[0], "unit": "percent", "unit_shortcut": "%",
                   "value": 90.0 - 7 * index - 3 * platforms.index(platform)} for index, one in enumerate(held)]
    ordering = body.get("ordering") or {}
    items.sort(key=lambda one: one["value"], reverse=ordering.get("direction") != "asc")
    items = items[:ordering.get("limit") or len(items)]
    return {"metadata": {"total": len(items), "returned": len(items), "interval": 3600, "coverage": coverage,
                         "windows": [{"label": "custom", "start": body["start"] // 1000, "end": body["end"] // 1000}]},
            "items": items}


@pytest.fixture
def fake_ng(fake_ng):
    """The shared stand-in NG: it grants every access check as NG does an admin, and answers the aggregate door."""
    play = fake_ng._play

    def granted(method, path, payload):
        if method == "POST" and normalize_path(path) == "exporter/configuration" and isinstance(payload, dict):
            fake_ng.requests.append((method, normalize_path(path), payload))
            return [{**row(*one.split("-")[:2], int(one.split("-")[2])), "configuration": {}}
                    for one in payload.get("uuids") or []]
        if method == "POST" and normalize_path(path) == AGGREGATE and isinstance(payload, dict):
            fake_ng.requests.append((method, AGGREGATE, payload))
            return aggregate(payload)
        return play(method, path, payload)

    fake_ng._play = granted
    return fake_ng


@pytest.fixture(autouse=True)
def metadata_cache(clock) -> NgMetadataCache:
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture(scope="session")
def real_catalog():
    return load_catalog(None)


@pytest.fixture
def estate(fake_ng) -> Estate:
    return Estate(fake_ng).architecture()


@pytest.fixture
def at(ctx, real_catalog, clock):
    def make(sentence: str | None):
        return tool_ctx(call=ctx, sentence=sentence, catalog=real_catalog, clock=clock)

    return make


@pytest.fixture
def meta(estate, fake_ng, at):
    """NG's metadata of the estate, read into the test's cache the way a turn's first tool reads it."""
    held = identity.ng_metadata(at(None), fake_ng)
    held.all_kinds()
    return held


@pytest.fixture
def real_turn(clock, store, fake_ng, real_catalog, estate):
    """One whole turn over the real tools with a scripted model: real_turn(message, steps) -> (Message, model)."""
    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=real_catalog,
                      ng_factory=lambda ctx, creds: fake_ng)
    counter = {"n": 0}

    def run(message: str, steps: list[Any], **fields: Any):
        counter["n"] += 1
        adapter = ScriptedAdapter(steps, language="en")
        request = ask_request(message, credentials=credentials(model=turn_world.model_config()),
                              turn_token=f"turn-{counter['n']}", **fields)
        answer = run_turn(request, runtime, adapter_factory=lambda choice: adapter, registry=default_registry(),
                          environ={})
        return answer, adapter

    return run


@pytest.fixture
def run(ctx, store, fake_ng, real_catalog, clock):
    def call(name: str, args: dict[str, Any], *, sentence: str | None = None):
        outcome = call_tool(name, tool_ctx(call=ctx, sentence=sentence, catalog=real_catalog, clock=clock), store,
                            fake_ng, args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        return outcome

    return call
