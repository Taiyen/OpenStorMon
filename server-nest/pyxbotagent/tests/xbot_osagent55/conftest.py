"""A stand-in of the .40 OS Agent estate with NG's OS Agent list door: 55 rows over five kinds."""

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
           {"class": "san", "label": "SAN", "active": True}]
PLATFORMS = {
    "virtualization": [{"hw_type": "linux", "label": "OS Agent"}, {"hw_type": "as400", "label": "OS Agent (IBM i)"},
                       {"hw_type": "solaris", "label": "Solaris"}, {"hw_type": "windows", "label": "Windows / Hyper-V"},
                       {"hw_type": "vmware", "label": "VMware"}, {"hw_type": "power", "label": "IBM Power Systems"}],
    "serversp": [{"hw_type": "supermicro", "label": "Supermicro"}],
    "san": [{"hw_type": "sanbrcd", "label": "SAN Brocade"},
            {"hw_type": "sanbrcdrestapi", "label": "SAN Brocade REST API"}],
}
KINDS = {
    "linux": [{"subsystem": "group", "label": "Linux Group"}, {"subsystem": "server", "label": "Server"},
              {"subsystem": "job", "label": "Job"}, {"subsystem": "lan", "label": "LAN interface"}],
    "as400": [{"subsystem": "server", "label": "Server"}, {"subsystem": "job", "label": "JOB"}],
    "solaris": [{"subsystem": "cdom", "label": "CDOM"}, {"subsystem": "ldom", "label": "LDOM"},
                {"subsystem": "osagent", "label": "OS Agent"}, {"subsystem": "osagent_zone", "label": "Zone OS Agent"}],
    "windows": [{"subsystem": "server", "label": "Server"}, {"subsystem": "vm", "label": "VM"},
                {"subsystem": "cluster", "label": "Cluster"}],
    "vmware": [{"subsystem": "vm", "label": "VM"}, {"subsystem": "esxi", "label": "ESXi"}],
    "power": [{"subsystem": "server", "label": "Server"}, {"subsystem": "lpar", "label": "LPAR"}],
    "supermicro": [{"subsystem": "device", "label": "Device"}],
    "sanbrcd": [{"subsystem": "device", "label": "Device"}, {"subsystem": "sanport", "label": "SAN Port"}],
    "sanbrcdrestapi": [{"subsystem": "device", "label": "Device"}, {"subsystem": "sanport", "label": "SAN Port"}],
}
CLASS_OF = {row["hw_type"]: class_ for class_, rows in PLATFORMS.items() for row in rows}
LABEL_OF = {row["hw_type"]: row["label"] for rows in PLATFORMS.values() for row in rows}
KIND_LABEL = {(platform, row["subsystem"]): row["label"] for platform, rows in KINDS.items() for row in rows}


def cpu(metric: str, label: str, *, default: bool, family: str = "cpu_utilization") -> dict[str, Any]:
    return {"metric": metric, "label": label, "unit": "percent", "shortcut": "%", "family": family,
            "grain_default": default}


#: NG's CPU definitions of the five kinds of the list, keys as on .40; IBM i servers record no CPU.
METRICS = {
    ("linux", "server"): [cpu("cpu_util", "Usage", default=True), cpu("cpu_idle", "Idle", default=False)],
    ("as400", "server"): [{"metric": "active_jobs_in_system", "label": "JOBS active", "unit": "count",
                           "shortcut": "count", "family": "count", "grain_default": True}],
    ("windows", "server"): [cpu("cpu_usage_perc", "Usage", default=True)],
    ("solaris", "osagent"): [cpu("cpu_user", "User", default=False), cpu("cpu_idle", "Idle", default=False),
                             cpu("load_avrg_perc", "Load Average %", default=True, family="utilization")],
    ("solaris", "cdom"): [cpu("cpu_utilization", "Usage", default=True)],
}
AGGREGATE = "exporter/timeseries/aggregate"
ITEMS = "architecture/items"
AGENT_LIST = "architecture/os_agents"
VERSION = "architecture/metadata/version"
#: The .40 counts: the five kinds NG's OS Agent page lists hold 55 objects; Solaris zones it does not list.
HELD = {("linux", "server"): 36, ("as400", "server"): 6, ("solaris", "osagent"): 8, ("windows", "server"): 3,
        ("solaris", "cdom"): 2, ("solaris", "osagent_zone"): 7, ("solaris", "ldom"): 4, ("power", "server"): 2,
        ("linux", "job"): 3, ("as400", "job"): 2, ("sanbrcd", "sanport"): 3, ("sanbrcdrestapi", "sanport"): 2}
LISTED = [("linux", "server"), ("as400", "server"), ("solaris", "osagent"), ("windows", "server"), ("solaris", "cdom")]
EVERY_AGENT = 55
#: The agent type NG's page gives the servers of OS Agent: IBM Power 28, Linux 2, none 6.
LINUX_AGENT_TYPES = ["IBM Power"] * 28 + ["Linux"] * 2 + [None] * 6
AGENT_TYPE = {("as400", "server"): "IBM i", ("solaris", "osagent"): "Solaris (LDOM)",
              ("windows", "server"): "Windows / Hyper-V", ("solaris", "cdom"): "Solaris (CDOM)"}


def row(platform: str, kind: str, number: int) -> dict[str, Any]:
    return {"item_id": f"{platform}-{kind}-{number}", "label": f"{platform}-{kind}-{number:02d}", "hw_type": platform,
            "class": CLASS_OF[platform], "subsystem": kind, **root_parent()}


def rows(platform: str, kind: str) -> list[dict[str, Any]]:
    return [row(platform, kind, number) for number in range(1, HELD.get((platform, kind), 0) + 1)]


def display(one: dict[str, Any]) -> dict[str, Any]:
    platform, kind = one["hw_type"], one["subsystem"]
    return {"item_id": one["item_id"], "label": one["label"], "class": one["class"], "hw_type": platform,
            "subsystem": kind, "class_label": "Server", "hw_type_label": LABEL_OF[platform],
            "subsystem_label": KIND_LABEL[(platform, kind)],
            "ui_path": f"/{one['class']}/{platform}/{kind}?item_id={one['item_id']}"}


def agent_rows(grains=LISTED) -> list[dict[str, Any]]:
    """NG's OS Agent list as its public door answers it, ordered by label as NG orders it."""
    out: list[dict[str, Any]] = []
    for platform, kind in grains:
        for index, one in enumerate(rows(platform, kind)):
            agent_type = (LINUX_AGENT_TYPES[index] if (platform, kind) == ("linux", "server")
                          else AGENT_TYPE.get((platform, kind)))
            lpar = {**row("power", "lpar", index + 1), "hw_type": "power", "subsystem": "lpar"}
            out.append({**display(one), "agent_type": agent_type, "agent_version": "xormon-agent 4.7.2",
                        "last_data": "2026-09-30T07:51:00.000Z", "ip_address": f"10.0.{index}.1",
                        "mapped_to": display(lpar) if agent_type == "IBM Power" else None})
    return sorted(out, key=lambda one: one["label"])


class Estate:
    def __init__(self, fake_ng) -> None:
        self.ng = fake_ng

    def architecture(self) -> "Estate":
        ng = self.ng
        ng.add("GET", VERSION, response={"definitions_revision": "rev-40"})
        ng.add("GET", "architecture/classes", response=CLASSES)
        for class_, listed in PLATFORMS.items():
            ng.add("GET", f"architecture/class/{class_}/hw_types", response=listed)
        for platform, listed in KINDS.items():
            ng.add("GET", f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystems", response=listed)
        for (platform, kind), defined in METRICS.items():
            grain = f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}/subsystem/{kind}"
            ng.add("GET", f"{grain}/metrics", response=defined)
            ng.add("GET", f"{grain}/properties", params={"typed": "true"}, response=[])
            for what in ("charts", "metrics/withheld"):
                ng.add("GET", f"{grain}/{what}", error={"status": 404, "kind": "status", "body": "not here"})
        return self

    def agent_list(self, items: list[dict[str, Any]] | None = None) -> "Estate":
        listed = agent_rows() if items is None else items
        self.ng.add("GET", AGENT_LIST, response={"statusCode": 200, "data": {"count": len(listed), "items": listed}})
        return self

    def agent_list_fails(self, status: int | None) -> "Estate":
        self.ng.add("GET", AGENT_LIST, error={"status": status, "kind": "status" if status else "connection",
                                              "body": "Cannot GET /api/public/v1/architecture/os_agents"})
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

    def every_listed_kind(self) -> "Estate":
        for platform, kind in LISTED:
            self.items(platform, kind)
        for kind in ("osagent", "cdom", "server"):
            self.items(None, kind)
        return self

    def search(self, query: str, *found: dict[str, Any]) -> "Estate":
        # the search lists the objects with their direct parents, where a listing names the root parent
        answer = {"metadata": {"start": 0, "end": 199, "max": max(len(found) - 1, 0), "page": 0},
                  "items": [as_search_row(row) for row in found]}
        self.ng.add("GET", "architecture/search", params={"search": query, "limit": identity.SEARCH_READ},
                    response=answer)
        return self

    def agent_list_reads(self) -> int:
        return sum(1 for method, path, _payload in self.ng.requests if method == "GET" and path == AGENT_LIST)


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
                   "value": 90.0 - 0.5 * index - 3 * platforms.index(platform)} for index, one in enumerate(held)]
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
    """The service's cache: it asks NG for its definitions revision, as the running chat does."""
    cache = NgMetadataCache(clock=clock, revision_every_s=60)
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
    """One whole turn over the real tools with a scripted model; it gives the answer and the model."""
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
    def call(name: str, args: dict[str, Any], *, sentence: str | None = None, call_ctx=None):
        outcome = call_tool(name, tool_ctx(call=call_ctx or ctx, sentence=sentence, catalog=real_catalog,
                                           clock=clock), store, fake_ng, args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        return outcome

    return call
