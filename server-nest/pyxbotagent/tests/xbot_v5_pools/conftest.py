"""Pools of three classes as on the lab: tools on the scope tests' stand-in, whole turns on a world of their own."""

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
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, ask_request, credentials, turn_world
from pyxbotagent.testing.fake_ng import normalize_path
from pyxbotagent.tools import identity
from pyxbotagent.tools.measure import AGGREGATE_PATH
from pyxbotagent.tools.registry import load_tool_modules
from tests.xbot_scope.conftest import (CLASS_OF, Estate, at, estate, meta, metadata_cache, run,  # noqa: F401
                                       words)
from pyxbotagent.testing.ng_rows import root_parent

load_tool_modules()

STORAGE_POOLS = (("p-1", "eseries"), ("p-2", "netapp"))
SERVER_POOLS = (("x-1", "xenserver"),)
POOLS = {"class": "storage", "kind": "pool"}
LATEST = {"kind": "latest"}
ITEMS = "architecture/items"
CONFIGURATION = "exporter/configuration"
GIB = 1024 ** 3
TIB = 1024 ** 4


def pool_rows(estate: Estate, pools: tuple[tuple[str, str], ...]) -> list[dict[str, Any]]:
    return [estate.row(item, item, platform, "pool") for item, platform in pools]


@pytest.fixture
def pools(estate: Estate) -> Estate:
    """NG's pools listed and counted by kind alone, every class, and by kind and class."""
    every = pool_rows(estate, STORAGE_POOLS + SERVER_POOLS)
    storage = pool_rows(estate, STORAGE_POOLS)
    estate.items({"subsystem": "pool"}, *every).items({"subsystem": "pool", "class": "storage"}, *storage)
    estate.count({"subsystem": "pool"}, len(every)).count({"subsystem": "pool", "class": "storage"}, len(storage))
    for rows in (every, storage):
        ids = [row["item_id"] for row in rows]
        estate.ng.add("POST", CONFIGURATION, body={"uuids": ids, "typed": True, "properties": []},
                      response=[{"item_id": one, "configuration": {}} for one in ids])
    return estate


def classes_of(rows: list[dict[str, Any]]) -> set[str]:
    return {CLASS_OF[row["platform"]] for row in rows}


LAB_CLASSES = [{"class": "storage", "label": "Storage", "active": True},
               {"class": "backup", "label": "Backup", "active": True},
               {"class": "virtualization", "label": "Server", "active": True}]
LAB_PLATFORMS = {"storage": [{"hw_type": "datadomain", "label": "Data Domain"}, {"hw_type": "netapp",
                                                                                  "label": "NetApp"}],
                 "backup": [{"hw_type": "netbackup", "label": "NetBackup"}],
                 "virtualization": [{"hw_type": "xenserver", "label": "XenServer"}]}
LAB_CLASS_OF = {row["hw_type"]: class_ for class_, rows in LAB_PLATFORMS.items() for row in rows}
#: Pools largest first as item, name, platform and total bytes; None where the platform keeps no capacity metric.
LAB_POOLS = [("dd-pool0", "pool0", "datadomain", 1024 * TIB), ("dd-fb", "fb-prod-01", "datadomain", 698.5 * TIB),
             ("na-data", "DATA", "netapp", 480 * TIB), ("na-nlsas", "pool_nlsas_01", "netapp", 320 * TIB),
             ("na-sas", "pool_sas_01", "netapp", 160 * TIB), ("dd-pool1", "pool1", "datadomain", 96 * TIB),
             ("nb-1", "MSDP_POOL_01", "netbackup", 300 * GIB), ("na-small", "aggr1_ssd", "netapp", 202.5 * GIB),
             ("nb-2", "MSDP_POOL_02", "netbackup", 187.2 * GIB), ("xen-1", "xen-pool-prod", "xenserver", None)]
CAPACITY = {"metric": "capacity_total", "label": "Total", "family": "capacity_total", "shortcut": "B",
            "unit": "bytes", "grain_default": True}


def _pool(item_id: str, name: str, platform: str) -> dict[str, Any]:
    return {"item_id": item_id, "label": name, "hw_type": platform, "class": LAB_CLASS_OF[platform],
            "subsystem": "pool", **root_parent(f"SIM - {platform}")}


def _in_scope(pool: tuple[str, str, str, float | None], subject: dict[str, Any]) -> bool:
    item, _name, platform, _total = pool
    kind = subject.get("subsystem") or subject.get("kind")
    platforms = subject.get("platforms") or ([subject["hw_type"]] if subject.get("hw_type") else [])
    return (kind == "pool" and (not subject.get("class") or LAB_CLASS_OF[platform] == subject["class"])
            and (not platforms or platform in platforms)
            and (not subject.get("item_ids") or item in subject["item_ids"]))


class LabPools:
    """NG's pools answered from LAB_POOLS by subject, scope or ids, so a read of the wrong scope gets wrong pools."""

    def __init__(self, ng) -> None:
        self.ng = ng
        ng.add("GET", "architecture/classes", response=LAB_CLASSES)
        for class_, rows in LAB_PLATFORMS.items():
            ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
            for row in rows:
                grain = f"architecture/class/{class_}/hw_type/{row['hw_type']}"
                ng.add("GET", f"{grain}/subsystems", response=[{"subsystem": "pool", "label": "Pool"}])
                ng.add("GET", f"{grain}/subsystem/pool/metrics",
                       response=[] if row["hw_type"] == "xenserver" else [CAPACITY])
                ng.add("GET", f"{grain}/subsystem/pool/properties", params={"typed": True}, response=[])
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
        if path == ITEMS and isinstance(payload.get("subject"), dict):
            rows = [_pool(*one[:3]) for one in LAB_POOLS if _in_scope(one, payload["subject"])]
            if payload.get("count"):
                return {"count": len(rows)}
            return {"count": len(rows), "page": 1, "limit": 1000, "items": rows}
        if path == CONFIGURATION and isinstance(payload.get("uuids"), list):
            return [{**_pool(*one[:3]), "configuration": {}} for one in LAB_POOLS if one[0] in payload["uuids"]]
        if path == AGGREGATE_PATH:
            return self._aggregate(payload)
        return None

    def _aggregate(self, body: dict[str, Any]) -> dict[str, Any]:
        start, end = int(body.get("start") or 0), int(body.get("end") or SAMPLE_NOW_MS)
        if isinstance(body.get("uuids"), list):
            # the by-id door that says when each newest sample was taken
            picked = [one for one in LAB_POOLS if one[0] in body["uuids"] and one[3] is not None]
            return {"metadata": {"total": len(picked), "interval": 1},
                    "items": [{**self._item(one), "metric": "capacity_total [B]",
                               "timeseries": {"2026-09-24T07:55:00.000Z": one[3]}} for one in picked]}
        scope = body.get("scope") or {}
        held = [one for one in LAB_POOLS if _in_scope(one, scope)]
        valued = [one for one in held if one[3] is not None]
        ordering = body.get("ordering")
        if isinstance(ordering, dict):
            valued.sort(key=lambda one: one[3], reverse=ordering.get("direction") == "desc")
            valued = valued[:int(ordering.get("limit") or len(valued))]
        coverage: dict[str, int] = {}
        for one in held:
            coverage[one[2]] = coverage.get(one[2], 0) + 1
        return {"metadata": {"total": len(held), "returned": len(valued), "interval": 1,
                             "coverage": [{"platform": platform, "items_count": count,
                                           **({"reason": "no_family"} if platform == "xenserver"
                                              else {"key": "capacity_total"})}
                                          for platform, count in coverage.items()],
                             "windows": [{"label": "custom", "start": start // 1000, "end": end // 1000}]},
                "items": [self._item(one) for one in valued]}

    @staticmethod
    def _item(one: tuple[str, str, str, float | None]) -> dict[str, Any]:
        return {**_pool(*one[:3]), "contributed_key": "capacity_total", "unit": "bytes", "unit_shortcut": "B",
                "value": one[3]}


@pytest.fixture
def lab(fake_ng, clock) -> LabPools:
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield LabPools(fake_ng)
    identity.use_metadata_cache(None)


@pytest.fixture
def turn(clock, store, fake_ng, lab) -> Callable[..., tuple[dict[str, Any], ScriptedAdapter]]:
    """One turn of the lab's thread: turn(sentence, steps) -> (Message, the scripted model)."""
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


def compose(claims: list[dict[str, Any]]) -> dict[str, Any]:
    return tool_calls(("compose_answer", {"claims": claims, "language": "en"}))


class Model:
    """A scripted model: a refused call is sent again as its refusal puts it right, else the next planned step."""

    def __init__(self, *plan: Any) -> None:
        self.plan = list(plan)
        self.sent: list[tuple[str, dict[str, Any]]] = []

    def __call__(self, request: dict[str, Any]) -> dict[str, Any]:
        last = request["messages"][-1]
        answer = json.loads(last["content"]) if last.get("role") == "tool" else {}
        retry = ((answer.get("error") or {}).get("detail") or {}).get("retry_with")
        if retry is not None and self.sent:
            return self.send(self.sent[-1][0], retry)
        step = self.plan.pop(0)
        made = step(request) if callable(step) else step
        return self.send(*made) if isinstance(made, tuple) else made

    def send(self, name: str, args: dict[str, Any]) -> dict[str, Any]:
        self.sent.append((name, args))
        return tool_calls((name, args))

    def steps(self) -> list[Any]:
        return [self] * 12
