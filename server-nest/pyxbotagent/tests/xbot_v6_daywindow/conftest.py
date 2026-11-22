"""Stand-ins shaped like the lab's evidence turns (a Unity array, a PostgreSQL database, the nodes of an OpenShift
cluster), answered by the real tools under a scripted model. Every object keeps an hourly level by the local hour
of the day, so a read of some hours of each day and a read of whole days answer differently; every name and number is
made up."""

from __future__ import annotations

import json
from datetime import date, datetime, timedelta, timezone
from typing import Any, Callable
from zoneinfo import ZoneInfo

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.agent.runner import default_registry, run_turn
from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.core import schemas
from pyxbotagent.core.config import Config
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, ObjectRef, Origin
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, ask_request, credentials, turn_world
from pyxbotagent.testing.fake_ng import normalize_path
from pyxbotagent.tools import identity
from pyxbotagent.tools.measure import AGGREGATE_PATH, SERIES_PATH
from pyxbotagent.tools.registry import load_tool_modules

load_tool_modules()

#: Thursday 24 Sep 2026, 10:00 in Prague: yesterday is Wed 23 Sep, last week Mon 14 to Sun 20 Sep.
NOW = SAMPLE_NOW_MS
ZONE = ZoneInfo("Europe/Prague")
HOUR = 3_600_000
DAY = 24 * HOUR
YESTERDAY = date(2026, 9, 23)
GIB = 1024 ** 3
CLASSES = [{"class": "storage", "label": "Storage", "active": True},
           {"class": "virtualization", "label": "Server", "active": True},
           {"class": "database", "label": "Database", "active": True},
           {"class": "container", "label": "Container", "active": True}]
PLATFORMS = {"storage": [{"hw_type": "unity", "label": "Dell Unity"}],
             "virtualization": [{"hw_type": "windows", "label": "Windows / Hyper-V"}],
             "database": [{"hw_type": "postgres", "label": "PostgreSQL"}],
             "container": [{"hw_type": "openshift", "label": "Red Hat OpenShift"}]}
KINDS = {"unity": [{"subsystem": "device", "label": "Device"}],
         "windows": [{"subsystem": "server", "label": "Server"}],
         "postgres": [{"subsystem": "db", "label": "Database"}],
         "openshift": [{"subsystem": "cluster", "label": "Cluster"}, {"subsystem": "node", "label": "Node"}]}
METRICS = {("unity", "device"): [{"metric": "resp_t", "label": "Latency", "unit": "millisecond"}],
           ("windows", "server"): [{"metric": "used_bytes", "label": "Used", "unit": "bytes"}],
           ("postgres", "db"): [{"metric": "query_latency", "label": "Latency", "unit": "millisecond"}],
           ("openshift", "node"): [{"metric": "cpu_usage", "label": "CPU %", "unit": "percent"}]}
UNITS = {"used_bytes": ("bytes", "B"), "resp_t": ("millisecond", "ms"), "query_latency": ("millisecond", "ms"), "cpu_usage": ("percent", "%")}
#: (item, name, platform, kind, parent item, parent name)
ITEMS = [("unity-1", "UNITY-480F-PROD01-57a7b317-unity-1", "unity", "device", None, None),
         ("hv-1", "HV-NODE01", "windows", "server", None, None),
         ("pg-inv", "inventory", "postgres", "db", None, None),
         ("ocp-1", "SIM - openshift", "openshift", "cluster", None, None),
         ("node-a", "worker-a.ocp.lab", "openshift", "node", "ocp-1", "SIM - openshift"),
         ("node-b", "worker-b.ocp.lab", "openshift", "node", "ocp-1", "SIM - openshift"),
         ("node-c", "worker-c.ocp.lab", "openshift", "node", "ocp-1", "SIM - openshift")]


def level(item_id: str, at_ms: int) -> float:
    """The object's hourly sample that starts at `at_ms`, by the local hour of the day."""
    local = datetime.fromtimestamp(at_ms / 1000, tz=ZONE)
    hour, day = local.hour, local.date()
    if item_id == "unity-1":
        return 4.0 if 8 <= hour < 18 else 1.0
    if item_id == "hv-1":
        # the disk fills by 2 GiB a day
        return 100 * GIB + 2 * GIB * (at_ms - (NOW - 7 * DAY)) / DAY
    if item_id == "pg-inv":
        if 2 <= hour < 4:
            return 9.0 if day == YESTERDAY else 3.0
        return 1.0
    if item_id == "node-a":
        night = (day == YESTERDAY and hour >= 23) or (day == YESTERDAY + timedelta(days=1) and hour < 1)
        return 95.0 if night else 20.0
    if item_id == "node-b":
        return 99.0 if day == YESTERDAY and hour == 14 else 20.0
    return 30.0


def statistic(item_id: str, start: int, end: int, values: str) -> float | None:
    """What NG's door takes of the hourly samples inside [start, end)."""
    first = -(-start // HOUR) * HOUR
    samples = [level(item_id, at) for at in range(first, end, HOUR)]
    if not samples:
        return None
    if values == "avg":
        return round(sum(samples) / len(samples), 6)
    return {"max": max, "min": min}.get(values, lambda found: found[-1])(samples)


class Estate:
    """NG's metadata of the three platforms and the aggregate and series doors over the hourly levels; every door
    call is kept in fake_ng.requests."""

    def __init__(self, ng) -> None:
        self.ng = ng
        ng.add("GET", "architecture/classes", response=CLASSES)
        for class_, rows in PLATFORMS.items():
            ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
            for row in rows:
                grain = f"architecture/class/{class_}/hw_type/{row['hw_type']}"
                ng.add("GET", f"{grain}/subsystems", response=KINDS[row["hw_type"]])
                for kind in KINDS[row["hw_type"]]:
                    metrics = METRICS.get((row["hw_type"], kind["subsystem"]), [])
                    ng.add("GET", f"{grain}/subsystem/{kind['subsystem']}/metrics", response=metrics)
                    ng.add("GET", f"{grain}/subsystem/{kind['subsystem']}/properties", params={"typed": True},
                           response=[])
        played = ng._play

        def play(method: str, path: str, payload: Any) -> Any:
            answer = self.answer(method, normalize_path(path), payload)
            if answer is None:
                return played(method, path, payload)
            ng.requests.append((method, normalize_path(path), json.loads(json.dumps(payload))))
            return json.loads(json.dumps(answer))

        ng._play = play

    def answer(self, method: str, path: str, payload: Any) -> Any:
        if method == "POST" and path == AGGREGATE_PATH and isinstance(payload, dict):
            return self.aggregate(payload)
        if method == "POST" and path == SERIES_PATH and isinstance(payload, dict):
            return self.series(payload)
        return None

    @staticmethod
    def _members(body: dict[str, Any]) -> list[tuple[Any, ...]]:
        scope = body.get("scope") or {}
        ids = body.get("uuids") or scope.get("item_ids")
        container = (scope.get("container") or {}).get("item_id")
        return [one for one in ITEMS if (one[0] in ids if ids else
                                         one[3] == scope.get("kind") and (not container or one[4] == container))]

    def aggregate(self, body: dict[str, Any]) -> dict[str, Any]:
        windows = ([(one["start"] * 1000, one["end"] * 1000) for one in body["windows"]] if body.get("windows")
                   else [(body["start"], body["end"])])
        [key] = body["metric"]
        unit, shortcut = UNITS[key]
        rows = []
        for item, name, platform, kind, _parent, parent_name in self._members(body):
            found = [statistic(item, start, end, body["values"]) for start, end in windows]
            rows.append({"item_id": item, "label": name, "hw_type": platform, "subsystem": kind,
                         "parent": parent_name, "contributed_key": key, "unit": unit, "unit_shortcut": shortcut,
                         **({"values": found} if len(windows) > 1 else {"value": found[0]})})
        ordering = body.get("ordering")
        if ordering:
            rows.sort(key=lambda row: (row.get("values") or [row.get("value")])[0],
                      reverse=ordering["direction"] == "desc")
            rows = rows[:ordering["limit"]]
        platforms = sorted({row["hw_type"] for row in rows})
        return {"metadata": {"total": len(rows), "returned": len(rows), "interval": 3600,
                             "coverage": [{"platform": one, "key": key, "items_count": len(rows)} for one in platforms],
                             "windows": [{"label": "custom", "start": start // 1000, "end": end // 1000}
                                         for start, end in windows]},
                "items": rows}

    def series(self, body: dict[str, Any]) -> dict[str, Any]:
        [key] = body["metric"]
        unit, shortcut = UNITS[key]
        start, end, minutes = body["start"] * 1000, body["end"] * 1000, body["overrideInterval"]
        step = minutes * 60_000
        items = []
        for item, name, _platform, _kind, _parent, parent_name in self._members(body):
            stamps = range(-(-start // step) * step, end, step)
            points = {datetime.fromtimestamp(at / 1000, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z"):
                      level(item, at - at % HOUR) for at in stamps}
            items.append({"item_id": item, "label": name, "parent": parent_name, "unit": unit,
                          "unit_shortcut": shortcut, "timeseries": points})
        return {"metadata": {"start": body["start"], "end": body["end"]}, "items": items}


@pytest.fixture
def estate(fake_ng, clock) -> Estate:
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield Estate(fake_ng)
    identity.use_metadata_cache(None)


@pytest.fixture
def held(store, ctx):
    """What the thread already holds before the replayed turn: a found object, a measure capabilities offered."""

    def obj(item_id: str) -> str:
        [(item, name, platform, kind, _parent, _parent_name)] = [one for one in ITEMS if one[0] == item_id]
        class_ = next(class_ for class_, rows in PLATFORMS.items() if any(row["hw_type"] == platform for row in rows))
        ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item, class_=class_, platform=platform, kind=kind,
                        name=name, verified_by="search", verified_at=NOW, status="determined", candidates_found=1,
                        origin=Origin(turn_seq=1, how="named", phrase=name))
        store.put_object_ref(ctx, ref)
        return ref.ref

    def measure(platform: str, kind: str, phrase: str) -> str:
        [row] = METRICS[(platform, kind)]
        class_ = next(class_ for class_, rows in PLATFORMS.items() if any(one["hw_type"] == platform for one in rows))
        ref = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                         grain=Grain(class_=class_, platform=platform, kind=kind), key=row["metric"],
                         unit=row["unit"], label=row["label"], source="ng-metadata",
                         origin=MeasureOrigin(turn_seq=1, how="capabilities", phrase=phrase))
        store.put_measure_ref(ctx, ref)
        return ref.ref

    return {"object": obj, "measure": measure}


@pytest.fixture
def turn(clock, store, fake_ng, estate) -> Callable[..., tuple[dict[str, Any], ScriptedAdapter]]:
    """One turn of the replayed thread: turn(sentence, steps) -> (Message, the scripted model)."""
    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=StaticCatalog(),
                      ng_factory=lambda ctx, creds: fake_ng)
    counter = {"n": 0}

    def run_one(sentence: str, steps: list[Any]) -> tuple[dict[str, Any], ScriptedAdapter]:
        counter["n"] += 1
        adapter = ScriptedAdapter(steps, language="en")
        request = ask_request(sentence, credentials=credentials(model=turn_world.model_config()),
                              turn_token=f"turn-{counter['n']}")
        answer = run_turn(request, runtime, adapter_factory=lambda choice: adapter, registry=default_registry(),
                          environ={})
        assert not schemas.errors(answer, "message"), schemas.errors(answer, "message")
        return answer, adapter

    return run_one


def answers(request: dict[str, Any]) -> list[dict[str, Any]]:
    """What the tools answered so far in the conversation the model reads, oldest first."""
    return [json.loads(one["content"]) for one in request["messages"] if one.get("role") == "tool"]


def posted(fake_ng, path: str) -> list[dict[str, Any]]:
    return [payload for method, called, payload in fake_ng.requests if method == "POST" and called == path]


def at(day: date, hour: int) -> int:
    """Epoch ms of a local full hour."""
    return int(datetime(day.year, day.month, day.day, hour, tzinfo=ZONE).timestamp() * 1000)
