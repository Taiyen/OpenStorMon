"""Datastores and nodes of several platforms as on the lab: each platform keeps the same measure under its own key."""

from __future__ import annotations

import json
from typing import Any, Callable

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import default_registry, run_turn
from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.core import schemas
from pyxbotagent.core.config import Config
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.testing import StaticCatalog, ask_request, credentials, turn_world
from pyxbotagent.testing.fake_ng import normalize_path
from pyxbotagent.tools import identity
from pyxbotagent.tools.measure import AGGREGATE_PATH, DISTRIBUTION_PATH, SERIES_PATH
from pyxbotagent.tools.registry import load_tool_modules
from pyxbotagent.testing.ng_rows import root_parent

load_tool_modules()

GIB = 1024 ** 3
TIB = 1024 ** 4
CLASSES = [{"class": "virtualization", "label": "Server", "active": True},
           {"class": "backup", "label": "Backup", "active": True},
           {"class": "container", "label": "Container", "active": True}]
PLATFORMS = {"virtualization": [{"hw_type": "vmware", "label": "VMware"},
                                {"hw_type": "morpheus", "label": "HPE Morpheus VME"},
                                {"hw_type": "proxmox", "label": "Proxmox"}],
             "backup": [{"hw_type": "cohesity", "label": "Cohesity"}],
             "container": [{"hw_type": "kubernetes", "label": "Kubernetes"}]}
CLASS_OF = {row["hw_type"]: class_ for class_, rows in PLATFORMS.items() for row in rows}
KIND_OF = {"vmware": "datastore", "morpheus": "datastore", "proxmox": "datastore", "cohesity": "node",
           "kubernetes": "node"}
KIND_LABEL = {"datastore": "Datastore", "node": "Node"}


def metric(key: str, label: str, unit: str, family: str, *, usual: bool = False, roles: tuple[str, ...] = (),
           long_label: str | None = None, grain_default: bool = False) -> dict[str, Any]:
    shortcut = {"bytes": "B", "percent": "%", "millisecond": "ms", "MBps": "MB/s"}[unit]
    row = {"metric": key, "label": label, "unit": unit, "shortcut": shortcut, "family": family,
           "grain_default": grain_default, "family_default": usual, "unit_state": "stated"}
    if roles:
        row["capacity_roles"] = list(roles)
    if long_label:
        row["long_label"] = long_label
    return row


#: NG's metrics as its public route gives them on .40: families and capacity roles from NG, keys per platform.
METRICS = {
    "morpheus": [metric("capacity_used", "Used", "bytes", "capacity_used", roles=("used",),
                        long_label="Capacity used"),
                 metric("capacity_used_percent", "Used", "percent", "utilization", usual=True, grain_default=True,
                        long_label="Capacity used"),
                 metric("capacity_total", "Total", "bytes", "capacity_total", roles=("total",)),
                 metric("capacity_free", "Free", "bytes", "capacity_free", roles=("free",))],
    "vmware": [metric("disk_used", "Used", "bytes", "capacity", roles=("used",), long_label="Capacity Used"),
               metric("disk_capacity", "Total", "bytes", "capacity", roles=("total",)),
               metric("free_space", "Free", "bytes", "capacity", roles=("free",)),
               metric("disk_percent_used", "Used %", "percent", "capacity", usual=True, grain_default=True),
               metric("disk_provisioned", "Provisioned", "bytes", "capacity")],
    "proxmox": [metric("read", "Read", "MBps", "throughput"), metric("write", "Write", "MBps", "throughput")],
    "cohesity": [metric("memory_used_percent", "Memory Used", "percent", "memory"),
                 metric("resp_t", "Latency", "millisecond", "latency", usual=True),
                 metric("resp_t_r", "Latency Read", "millisecond", "latency"),
                 metric("resp_t_w", "Latency Write", "millisecond", "latency"),
                 metric("cpu_system", "CPU", "percent", "cpu_utilization", usual=True, grain_default=True)],
    "kubernetes": [metric("memory", "Used", "bytes", "memory", long_label="Memory Used"),
                   metric("memory_usage", "Usage", "percent", "memory", long_label="Memory Usage"),
                   metric("memory_capacity", "Capacity", "bytes", "memory", long_label="Memory Capacity"),
                   metric("container_fs_write_latency", "Write", "millisecond", "latency",
                          long_label="Write Latency"),
                   metric("container_fs_read_latency", "Read", "millisecond", "latency", long_label="Read Latency"),
                   metric("cpu_usage", "CPU", "percent", "cpu_utilization", usual=True, grain_default=True)],
}

#: Objects as item, name, platform and per key the value now and (for two windows) the one before.
OBJECTS = [
    ("ds-502", "ds-iscsi-bronze-03", "morpheus", {"capacity_used": (23104222835441.79, 23096407767905.977)}),
    ("ds-500", "ds-vsan-01", "morpheus", {"capacity_used": (7104294615058.285, 7104800960267.145)}),
    ("ds-501", "ds-nfs-gold-02", "morpheus", {"capacity_used": (9672239086613.596, 9675332374140.73)}),
    ("vm-ds-a", "datastore-a", "vmware", {"disk_used": (2 * TIB + 50 * GIB, 2 * TIB)}),
    ("vm-ds-b", "datastore-b", "vmware", {"disk_used": (TIB + 20 * GIB, TIB)}),
    ("vm-ds-c", "datastore-c", "vmware", {"disk_used": (TIB - GIB, TIB)}),
    ("vm-ds-d", "datastore-d", "vmware", {"disk_used": (TIB, TIB)}),
    ("pve-1", "pve-local", "proxmox", {"read": (12.0, 11.0)}),
    ("pve-2", "pve-ceph", "proxmox", {"read": (30.0, 29.0)}),
    ("coh-1", "coh-node-1", "cohesity", {"memory_used_percent": (41.0, 40.0), "resp_t_w": (3.0, 3.0)}),
    ("coh-2", "coh-node-2", "cohesity", {"memory_used_percent": (55.0, 50.0), "resp_t_w": (4.0, 4.0)}),
    ("coh-3", "coh-node-3", "cohesity", {"memory_used_percent": (38.0, 30.0), "resp_t_w": (2.0, 2.0)}),
    ("k8s-1", "k8s-node-1", "kubernetes", {"memory_usage": (12.0, 10.0), "container_fs_write_latency": (8.0, 8.0)}),
    ("k8s-2", "k8s-node-2", "kubernetes", {"memory_usage": (91.0, 80.0), "container_fs_write_latency": (35.0, 9.0)}),
    ("k8s-3", "k8s-node-3", "kubernetes", {"memory_usage": (47.0, 47.0), "container_fs_write_latency": (11.0, 9.0)}),
]
_OPS = {"gt": lambda a, b: a > b, "ge": lambda a, b: a >= b, "lt": lambda a, b: a < b, "le": lambda a, b: a <= b,
        "eq": lambda a, b: a == b}


def _row(one: tuple[str, str, str, dict[str, Any]]) -> dict[str, Any]:
    item, name, platform, _values = one
    return {"item_id": item, "label": name, "hw_type": platform, "class": CLASS_OF[platform],
            "subsystem": KIND_OF[platform], **root_parent(f"SIM - {platform}")}


def _metric_row(platform: str, key: str) -> dict[str, Any] | None:
    return next((row for row in METRICS[platform] if row["metric"] == key), None)


def _family_pick(platform: str, family: str, unit: str) -> tuple[str | None, str | None]:
    """The key NG's family door reads, or why none: as MetricFamilies.metricFor picks it."""
    members = [row for row in METRICS[platform] if row["family"] == family]
    if not members:
        return None, "no_family"
    usual = [row for row in members if row["family_default"]]
    picked = usual[0] if usual else members[0] if len(members) == 1 else None
    if picked is None:
        return None, "ambiguous"
    return (picked["metric"], None) if picked["unit"] == unit else (None, "unit")


class Grains:
    """NG answered from METRICS and OBJECTS: metadata, listings, and the aggregate and distribution doors by scope."""

    def __init__(self, ng) -> None:
        self.ng = ng
        played = ng._play

        def play(method: str, path: str, payload: Any) -> Any:
            answer = self.answer(method, normalize_path(path), payload)
            if answer is None:
                return played(method, path, payload)
            ng.requests.append((method, normalize_path(path), json.loads(json.dumps(payload))))
            return json.loads(json.dumps(answer))

        ng._play = play

    def bodies(self, path: str = AGGREGATE_PATH) -> list[dict[str, Any]]:
        return [payload for method, at, payload in self.ng.requests
                if method == "POST" and at == path and isinstance(payload, dict) and "scope" in payload]

    def answer(self, method: str, path: str, payload: Any) -> Any:
        parts = path.split("/")
        if method == "GET" and path == "architecture/classes":
            return CLASSES
        if method == "GET" and len(parts) == 4 and parts[3] == "hw_types":
            return PLATFORMS.get(parts[2], [])
        if method == "GET" and len(parts) >= 6 and parts[0] == "architecture" and parts[3] == "hw_type":
            platform = parts[4]
            if parts[5:] == ["subsystems"]:
                return [{"subsystem": KIND_OF[platform], "label": KIND_LABEL[KIND_OF[platform]]}]
            if parts[5] == "subsystem" and parts[7:] == ["metrics"]:
                return METRICS[platform]
            if parts[5] == "subsystem" and parts[7:] == ["properties"]:
                return []
            if parts[5] == "subsystem" and parts[7:] in (["charts"], ["metrics", "withheld"]):
                return []
            return None
        if method != "POST" or not isinstance(payload, dict):
            return None
        if path == "architecture/items" and isinstance(payload.get("subject"), dict):
            rows = [_row(one) for one in self._in(payload["subject"])]
            if payload.get("count"):
                return {"count": len(rows)}
            return {"count": len(rows), "page": 1, "limit": 1000, "items": rows}
        if path == "exporter/configuration" and isinstance(payload.get("uuids"), list):
            return [{**_row(one), "configuration": {}} for one in OBJECTS if one[0] in payload["uuids"]]
        if path in (AGGREGATE_PATH, DISTRIBUTION_PATH):
            return self._aggregate(payload, distribution=path == DISTRIBUTION_PATH)
        if path == SERIES_PATH and isinstance(payload.get("uuids"), list):
            key = payload["metric"][0]
            return {"metadata": {"start": payload["start"], "end": payload["end"]}, "items": [
                {**_row(one), "metric": f"{key} [B]", "timeseries": {"2026-09-24T07:55:00.000Z": one[3][key][0]}}
                for one in OBJECTS if one[0] in payload["uuids"] and key in one[3]]}
        return None

    @staticmethod
    def _in(subject: dict[str, Any]) -> list[tuple[str, str, str, dict[str, Any]]]:
        kind = subject.get("subsystem") or subject.get("kind")
        platforms = subject.get("platforms") or ([subject["hw_type"]] if subject.get("hw_type") else [])
        return [one for one in OBJECTS if KIND_OF[one[2]] == kind
                and (not subject.get("class") or CLASS_OF[one[2]] == subject["class"])
                and (not platforms or one[2] in platforms)
                and (not subject.get("item_ids") or one[0] in subject["item_ids"])]

    def _aggregate(self, body: dict[str, Any], *, distribution: bool) -> dict[str, Any]:
        if isinstance(body.get("uuids"), list):
            # the by-id door that says when each newest sample was taken
            key = body["metric"][0]
            picked = [one for one in OBJECTS if one[0] in body["uuids"] and key in one[3]]
            return {"metadata": {"total": len(picked), "interval": 1},
                    "items": [{**_row(one), "metric": f"{key} [x]",
                               "timeseries": {"2026-09-24T07:55:00.000Z": one[3][key][0]}} for one in picked]}
        scope = body["scope"]
        held = self._in(scope)
        two = isinstance(body.get("windows"), list)
        coverage: list[dict[str, Any]] = []
        rows: list[dict[str, Any]] = []
        for platform in dict.fromkeys(one[2] for one in held):
            mine = [one for one in held if one[2] == platform]
            if body.get("metric_family"):
                key, why = _family_pick(platform, body["metric_family"], body["unit"])
                asked = [key] if key else []
                if why:
                    coverage.append({"platform": platform, "key": None, "reason": why, "items_count": len(mine)})
            else:
                asked = [key for key in body["metric"] if _metric_row(platform, key)]
                coverage += [{"platform": platform, "key": None, "reason": "no_metric", "keys": [key],
                              "items_count": len(mine)} for key in body["metric"] if key not in asked]
            for key in asked:
                coverage.append({"platform": platform, "key": key, "items_count": len(mine)})
                unit = _metric_row(platform, key)["unit"]
                for one in mine:
                    now, before = one[3].get(key, (None, None))
                    row = {**_row(one), "contributed_key": key, "unit": unit, "unit_shortcut": None}
                    row.update({"values": [now, before]} if two else {"value": now})
                    rows.append(row)
        judged = None
        cut = body.get("metricFilter")
        if isinstance(cut, dict):
            evaluated = [row for row in rows if row.get("value") is not None]
            rows = [row for row in evaluated if _OPS[cut["operator"]](row["value"], cut["value"])]
            judged = {"evaluated": len(evaluated), "passed": len(rows), "no_data": 0, "resolution_minutes": 5}
        ordering = body.get("ordering")
        if isinstance(ordering, dict):
            rows = sorted([row for row in rows if row.get("value") is not None], key=lambda row: row["value"],
                          reverse=ordering["direction"] == "desc")[:ordering["limit"]]
        windows = (body["windows"] if two else
                   [{"start": int(body.get("start") or 0) // 1000, "end": int(body.get("end") or 0) // 1000}])
        answer: dict[str, Any] = {"metadata": {"total": len(held), "returned": len(rows), "interval": 1,
                                               "coverage": coverage, "windows": windows,
                                               **({"filter": judged} if judged else {})},
                                  "items": rows}
        if distribution:
            answer["distribution"] = {"bins_requested": body.get("bins", 10), "histograms": [
                {"platform": platform, "kind": KIND_OF[platform], "key": key, "label": key, "unit": None,
                 "item_count": count, "measured_count": count, "missing_count": 0, "bins": []}
                for (platform, key), count in self._groups(rows).items()]}
        return answer

    @staticmethod
    def _groups(rows: list[dict[str, Any]]) -> dict[tuple[str, str], int]:
        out: dict[tuple[str, str], int] = {}
        for row in rows:
            out[(row["hw_type"], row["contributed_key"])] = out.get((row["hw_type"], row["contributed_key"]), 0) + 1
        return out


@pytest.fixture
def lab(fake_ng, clock) -> Grains:
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield Grains(fake_ng)
    identity.use_metadata_cache(None)


@pytest.fixture
def turn(clock, store, fake_ng, lab) -> Callable[..., tuple[dict[str, Any], ScriptedAdapter]]:
    """One turn of the lab's thread: turn(sentence, steps) -> (Message, the scripted model)."""
    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=StaticCatalog(),
                      ng_factory=lambda ctx, creds: fake_ng)

    def run_one(sentence: str, steps: list[Any]) -> tuple[dict[str, Any], ScriptedAdapter]:
        adapter = ScriptedAdapter(steps, language="en")
        request = ask_request(sentence, credentials=credentials(model=turn_world.model_config()))
        answer = run_turn(request, runtime, adapter_factory=lambda choice: adapter, registry=default_registry(),
                          environ={})
        assert not schemas.errors(answer, "message"), schemas.errors(answer, "message")
        return answer, adapter

    return run_one


def answers(request: dict[str, Any]) -> list[dict[str, Any]]:
    """What the tools answered so far in the conversation the model reads, oldest first."""
    return [json.loads(one["content"]) for one in request["messages"] if one.get("role") == "tool"]


def ref_of(request: dict[str, Any], key: str) -> str:
    """The measure ref the last capabilities answer gave for a key, as the model reads it there."""
    offered = answers(request)[-1]
    for one in offered["refs_out"]["measure_refs"]:
        if one.get("key") == key:
            return one["ref"]
    raise AssertionError(f"{key} not offered: {json.dumps(offered)[:2000]}")


def call(name: str, args: dict[str, Any]) -> dict[str, Any]:
    return tool_calls((name, args))


def stop() -> dict[str, Any]:
    return tool_calls()


def table_rows(message: dict[str, Any]) -> list[list[Any]]:
    return [row for block in message["blocks"] if block["type"] == "table"
            for row in block["config"].get("rows_inline") or []]


def names(rows: list[list[Any]]) -> list[str]:
    return [row[0]["text"] if isinstance(row[0], dict) else row[0] for row in rows]


def badges(message: dict[str, Any]) -> list[str]:
    return [badge["text"] for block in message["blocks"] for badge in block.get("badges") or []]
