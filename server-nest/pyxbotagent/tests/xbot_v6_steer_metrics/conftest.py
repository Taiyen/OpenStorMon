"""Stand-ins shaped like the lab's evidence turns (power shared CPU pools, a VMware datastore, a PostgreSQL cluster
named like a server), answered by the real tools under a scripted model; every name and number is made up."""

from __future__ import annotations

import json
from typing import Any, Callable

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
from pyxbotagent.tools.measure import AGGREGATE_PATH
from pyxbotagent.tools.registry import load_tool_modules

load_tool_modules()

NOW = SAMPLE_NOW_MS
DAY = 86_400_000
GIB = 1024 ** 3
CLASSES = [{"class": "virtualization", "label": "Server", "active": True},
           {"class": "database", "label": "Database", "active": True}]
PLATFORMS = {"virtualization": [{"hw_type": "power", "label": "IBM Power Systems"},
                                {"hw_type": "vmware", "label": "VMware"}],
             "database": [{"hw_type": "postgres", "label": "PostgreSQL"}]}
KINDS = {"power": [{"subsystem": "pool", "label": "Shared CPU Pool"}],
         "vmware": [{"subsystem": "datastore", "label": "Datastore"}],
         "postgres": [{"subsystem": "cluster", "label": "Cluster"}]}
PEAK_KEY = "totalUtilizedProcUnitsPercent_max"
METRICS = {("power", "pool"): [{"metric": "totalUtilizedProcUnitsPercent", "label": "CPU Phys %", "unit": "percent"},
                               {"metric": PEAK_KEY, "label": "CPU Phys % (Peak)", "unit": "percent"}],
           ("vmware", "datastore"): [{"metric": "capacity_free", "label": "Free", "unit": "bytes"}]}
#: The shared CPU pools of three frames: (item, name, frame, weekly average of the peak measure, its weekly maximum).
POOLS = [("pool-1", "DefaultPool", "p10-srv-02", 25.4, 61.0), ("pool-2", "SharedPool-2-1", "p10-srv-02", 23.2, 88.5),
         ("pool-3", "SharedPool-2-0", "p10-srv-01", 22.5, 47.0), ("pool-4", "DefaultPool", "p10-srv-01", 15.8, 93.25),
         ("pool-5", "DefaultPool", "Power10", 13.9, 30.0), ("pool-6", "aix73", "Power10", 4.7, 12.0)]
#: Free space of one datastore: (the first day of the window, its last day).
FREE = {"ds-1": (812.0 * GIB, 655.0 * GIB)}


class Lab:
    """NG's metadata of the three platforms, the pools' and the datastore's measures by the statistic and windows
    each read sends, and the outages of the cluster's connection."""

    def __init__(self, ng) -> None:
        self.ng = ng
        self.outages: list[dict[str, Any]] = []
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
        if method != "POST" or not isinstance(payload, dict):
            return None
        metric = payload.get("metric")
        keys = metric if isinstance(metric, list) else [metric]
        if path == AGGREGATE_PATH and keys == [PEAK_KEY]:
            return self._pools(payload)
        if path == AGGREGATE_PATH and keys == ["capacity_free"]:
            return self._free(payload)
        if path == "data_status":
            return {"data": [self._cluster(payload)]}
        return None

    @staticmethod
    def _pools(body: dict[str, Any]) -> dict[str, Any]:
        rows = [{"item_id": item, "label": name, "hw_type": "power", "subsystem": "pool", "parent": frame,
                 "contributed_key": PEAK_KEY, "unit": "percent", "unit_shortcut": "%",
                 "value": peak if body.get("values") == "max" else average}
                for item, name, frame, average, peak in POOLS]
        ordering = body.get("ordering") or {}
        rows.sort(key=lambda row: row["value"], reverse=ordering.get("direction") == "desc")
        kept = rows[:int(ordering.get("limit") or len(rows))]
        return {"metadata": {"total": len(rows), "returned": len(kept), "interval": 300,
                             "coverage": [{"platform": "power", "key": PEAK_KEY, "items_count": len(rows)}],
                             "windows": [{"label": "custom", "start": body["start"] // 1000,
                                          "end": body["end"] // 1000}]},
                "items": kept}

    @staticmethod
    def _free(body: dict[str, Any]) -> dict[str, Any]:
        later, earlier = body["windows"]
        items = [{"item_id": item, "label": "vmfs-prod-01", "hw_type": "vmware", "subsystem": "datastore",
                  "parent": "DC-Simulator", "contributed_key": "capacity_free", "unit": "bytes", "unit_shortcut": "B",
                  "values": [last, first]} for item, (first, last) in FREE.items()
                 if item in (body.get("uuids") or (body.get("scope") or {}).get("item_ids") or [item])]
        return {"metadata": {"total": len(items), "returned": len(items), "interval": 3600,
                             "coverage": [{"platform": "vmware", "key": "capacity_free", "items_count": len(items)}],
                             "windows": [{"label": "a", **later}, {"label": "b", **earlier}]},
                "items": items}

    def _cluster(self, body: dict[str, Any]) -> dict[str, Any]:
        return {"asked_item_ids": list(body.get("item_ids") or []),
                "connection": {"hostcfg_id": "hc-pg", "label": "SIM - postgres", "hw_type": "postgres",
                               "hw_type_label": "PostgreSQL", "enabled": True},
                "devices": [{"item_id": "pg-1", "label": "pg-prod-01.corp.local"}],
                "state": {"connection": {"status": "ok", "updated_at": NOW - 300_000, "reason": None},
                          "data": {"status": "ok", "updated_at": NOW - 300_000, "reason": None}},
                "last_success_at": NOW - 300_000, "runs": None, "events": list(self.outages),
                "events_total": len(self.outages)}


def outage(started: int, ended: int | None, reason: str = "Connection failed!") -> dict[str, Any]:
    return {"type": "connection", "status": "error", "started_at": started, "ended_at": ended, "reason": reason}


@pytest.fixture
def lab(fake_ng, clock) -> Lab:
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield Lab(fake_ng)
    identity.use_metadata_cache(None)


@pytest.fixture
def held(store, ctx):
    """What the thread already holds before the replayed turn: a picked object, or a measure capabilities offered."""

    def obj(item_id: str, name: str, *, class_: str, platform: str, kind: str) -> str:
        ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_=class_, platform=platform,
                        kind=kind, name=name, verified_by="search", verified_at=NOW, status="determined",
                        candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase=name))
        store.put_object_ref(ctx, ref)
        return ref.ref

    def measure(key: str, label: str, unit: str, *, platform: str, kind: str, phrase: str) -> str:
        ref = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                         grain=Grain(class_="virtualization", platform=platform, kind=kind), key=key, unit=unit,
                         label=label, source="ng-metadata",
                         origin=MeasureOrigin(turn_seq=1, how="capabilities", phrase=phrase))
        store.put_measure_ref(ctx, ref)
        return ref.ref

    return {"object": obj, "measure": measure}


@pytest.fixture
def turn(clock, store, fake_ng, lab) -> Callable[..., tuple[dict[str, Any], ScriptedAdapter]]:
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


def offered(request: dict[str, Any], name: str) -> dict[str, Any]:
    """The tool as the model was offered it in that request."""
    [tool] = [one for one in request["tools"] if one["name"] == name]
    return tool


def answers(request: dict[str, Any]) -> list[dict[str, Any]]:
    """What the tools answered so far in the conversation the model reads, oldest first."""
    return [json.loads(one["content"]) for one in request["messages"] if one.get("role") == "tool"]
