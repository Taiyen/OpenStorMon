"""Whole turns with the real tools and a scripted model, so a ranking's follow-up meets the calls NG answers."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import default_registry, run_turn
from pyxbotagent.agent.translation import SAY_TOOL
from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.core import schemas
from pyxbotagent.core.config import Config
from pyxbotagent.core.context import ModelConfig
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, ask_request, credentials
from pyxbotagent.tools import identity
from pyxbotagent.tools.companions import TIE_LOOK
from pyxbotagent.tools.measure import AGGREGATE_PATH
from pyxbotagent.testing.ng_rows import root_parent

START = SAMPLE_NOW_MS - 3_600_000
SAMPLED = "2026-09-24T07:55:00.000Z"
LATEST = {"kind": "latest"}
DATABASES = {"kind": "db", "platform": "postgres"}
#: The databases as the door is sent them.
DATABASES_DOOR = {"class": "database", "kind": "db", "platforms": ["postgres"]}
POOLS = {"class": "storage", "kind": "pool"}
SIZE = {"metric": ["size"]}
CAPACITY = {"metric_family": "capacity_total", "unit": "bytes"}
TIB = 1024 ** 4

CLASSES = [{"class": "database", "label": "Database", "active": True},
           {"class": "storage", "label": "Storage", "active": True}]
PLATFORMS = {"database": [{"hw_type": "postgres", "label": "PostgreSQL"}],
             "storage": [{"hw_type": "datadomain", "label": "Data Domain"}, {"hw_type": "netapp", "label": "NetApp"}]}
KINDS = {"postgres": [{"subsystem": "db", "label": "Instance"}],
         "datadomain": [{"subsystem": "pool", "label": "Pool"}],
         "netapp": [{"subsystem": "pool", "label": "Pool"}]}
CLASS_OF = {row["hw_type"]: class_ for class_, rows in PLATFORMS.items() for row in rows}

#: Sizes spread so the smallest of all 13 lies far below the smallest of any top 5.
SIZES = [("pg_prod_01_db_logging", "logging", "pg-prod-01.corp.local", 329125134336),
         ("pg_prod_01_db_analytics_prod", "analytics_prod", "pg-prod-01.corp.local", 254956077056),
         ("pg_prod_01_db_inventory", "inventory", "pg-prod-01.corp.local", 87747592192),
         ("pg_prod_01_db_payments", "payments", "pg-prod-01.corp.local", 72277630976),
         ("pg_staging_01_db_analytics_stg", "analytics_stg", "pg-staging-01.corp.local", 63456751616),
         ("pg_staging_01_db_payments", "payments", "pg-staging-01.corp.local", 18637158400),
         ("pg_prod_01_db_auth_service", "auth_service", "pg-prod-01.corp.local", 12629245952),
         ("pg_dev_01_db_sandbox", "sandbox", "pg-dev-01.corp.local", 8995015680),
         ("pg_staging_01_db_auth_service", "auth_service", "pg-staging-01.corp.local", 6352956416),
         ("pg_dev_01_db_experiments", "experiments", "pg-dev-01.corp.local", 4334308352),
         ("pg_prod_01_db_config_store", "config_store", "pg-prod-01.corp.local", 2087112192),
         ("pg_dev_01_db_auth_service", "auth_service", "pg-dev-01.corp.local", 1041641344),
         ("pg_staging_01_db_config_store", "config_store", "pg-staging-01.corp.local", 1024759104)]
#: Nine pools on two platforms: item, name, platform and total capacity in bytes, largest first.
CAPACITIES = [("dd-pool0", "pool0", "datadomain", 1024 * TIB), ("dd-fb", "fb-prod-01", "datadomain", 698.5 * TIB),
              ("na-data", "DATA", "netapp", 480 * TIB), ("na-nlsas", "pool_nlsas_01", "netapp", 320 * TIB),
              ("na-sas", "pool_sas_01", "netapp", 160 * TIB), ("dd-pool1", "pool1", "datadomain", 96 * TIB),
              ("na-ssd", "aggr0_ssd", "netapp", 12 * TIB), ("dd-pool2", "pool2", "datadomain", 4 * TIB),
              ("na-small", "aggr1_ssd", "netapp", 0.2 * TIB)]


def aggregate(items: list[dict[str, Any]], *, whole: list[dict[str, Any]] | None = None, sampled: bool = False,
              unmeasured: dict[str, int] | None = None) -> dict[str, Any]:
    """The door's answer: `items` returned out of `whole` in scope, and each platform's count, read or not."""
    whole = items if whole is None else whole
    coverage: dict[str, int] = {}
    for one in whole:
        coverage[one["hw_type"]] = coverage.get(one["hw_type"], 0) + 1
    return {"metadata": {"total": len(whole), "returned": len(items), "interval": 1,
                         "coverage": [{"platform": platform, "key": whole[0]["contributed_key"], "items_count": count}
                                      for platform, count in coverage.items()]
                         + [{"platform": platform, "key": None, "items_count": count, "reason": "no_family"}
                            for platform, count in (unmeasured or {}).items()],
                         "windows": [{"label": "custom", "start": START // 1000, "end": SAMPLE_NOW_MS // 1000}]},
            "items": [{**one, "timeseries": {SAMPLED: one["value"]}} if sampled else one for one in items]}


def _item(item_id: str, name: str, platform: str, kind: str, parent: str, key: str, value: float) -> dict[str, Any]:
    return {"item_id": item_id, "label": name, "hw_type": platform, "subsystem": kind, **root_parent(parent, parent),
            "contributed_key": key, "unit": "bytes", "unit_shortcut": "B", "value": value}


class Estate:
    """NG's definitions of the databases and pools, and their newest values as each read asks for them."""

    def __init__(self, ng) -> None:
        self.ng = ng
        ng.add("GET", "architecture/classes", response=CLASSES)
        for class_, rows in PLATFORMS.items():
            ng.add("GET", f"architecture/class/{class_}/hw_types", response=rows)
        for platform, rows in KINDS.items():
            kind = rows[0]["subsystem"]
            grain = f"architecture/class/{CLASS_OF[platform]}/hw_type/{platform}"
            ng.add("GET", f"{grain}/subsystems", response=rows)
            metric = ({"metric": "size", "label": "Size", "family": "size"} if kind == "db" else
                      {"metric": "capacity_total", "label": "Total", "family": "capacity_total"})
            ng.add("GET", f"{grain}/subsystem/{kind}/metrics",
                   response=[{**metric, "shortcut": "B", "unit": "bytes", "grain_default": True}])
            ng.add("GET", f"{grain}/subsystem/{kind}/properties", params={"typed": True}, response=[])
        self.databases = [_item(item_id, name, "postgres", "db", host, "size", size)
                          for item_id, name, host, size in SIZES]
        self.pools = [_item(item_id, name, platform, "pool", f"SIM - {platform}", "capacity_total", total)
                      for item_id, name, platform, total in CAPACITIES]

    def newest(self, items: list[dict[str, Any]], asked: dict[str, Any], scope: dict[str, Any], *,
               ordering: dict[str, Any] | None = None, unmeasured: dict[str, int] | None = None) -> None:
        """One read of the newest values: the door's answer, the members' display and their sample times."""
        body: dict[str, Any] = {"values": "last", **asked, "scope": scope, "start": START, "end": SAMPLE_NOW_MS}
        whole = items
        if ordering is not None:
            items = sorted(items, key=lambda one: one["value"], reverse=ordering["direction"] == "desc")
            items = items[:ordering["limit"] + TIE_LOOK]
            body["ordering"] = {"direction": ordering["direction"], "limit": ordering["limit"] + TIE_LOOK}
        self.ng.add("POST", AGGREGATE_PATH, body=body, response=aggregate(items, whole=whole, unmeasured=unmeasured))
        cut = items[:ordering["limit"]] if ordering is not None else items
        for shown in (items, cut):
            self.ng.add("POST", "exporter/configuration",
                        body={"uuids": [one["item_id"] for one in shown], "typed": True, "properties": []},
                        response=[{key: one[key] for key in ("item_id", "label", "hw_type", "subsystem")}
                                  | {"configuration": {}} for one in shown])
        self.ng.add("POST", AGGREGATE_PATH, body={"uuids": [one["item_id"] for one in cut],
                                                  "metric": [cut[0]["contributed_key"]], "values": "last",
                                                  "start": START, "end": SAMPLE_NOW_MS},
                    response=aggregate(cut, sampled=True))

    def of_set(self, items: list[dict[str, Any]], asked: dict[str, Any], *,
               ordering: dict[str, Any] | None = None) -> None:
        """The newest values of a held set, asked by its members."""
        scope = {"item_ids": [one["item_id"] for one in items], "kind": items[0]["subsystem"],
                 "platforms": list(dict.fromkeys(one["hw_type"] for one in items))}
        self.newest(items, asked, scope, ordering=ordering)


@pytest.fixture(autouse=True)
def metadata_cache(clock):
    # a cache of its own per test, so the process-wide cache is left alone
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


@pytest.fixture
def estate(fake_ng) -> Estate:
    return Estate(fake_ng)


@pytest.fixture
def turn(clock, store, fake_ng, estate):
    """One turn of the service with its real tools: turn(sentence, steps) -> (Message, the scripted model)."""
    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=StaticCatalog(),
                      ng_factory=lambda ctx, creds: fake_ng)
    model = ModelConfig(provider="openai", model="gpt-4.1-2025-04-14",
                        endpoint="https://llm.invalid/v1/chat/completions", api_key="sk-placeholder-000000",
                        project_id=None, enabled=True, source="ng-settings")
    counter = {"n": 0}

    def run(sentence: str, steps: list[Any]) -> tuple[dict[str, Any], ScriptedAdapter]:
        counter["n"] += 1
        adapter = ScriptedAdapter(steps)
        request = ask_request(sentence, credentials=credentials(model=model), turn_token=f"turn-{counter['n']}")
        answer = run_turn(request, runtime, adapter_factory=lambda choice: adapter, registry=default_registry(),
                          environ={})
        assert not schemas.errors(answer, "message"), schemas.errors(answer, "message")
        return answer, adapter

    return run


def compose(*claims: dict[str, Any], language: str = "en"):
    return tool_calls(("compose_answer", {"claims": list(claims), "language": language}))


def czech(request: dict[str, Any]) -> dict[str, Any]:
    asked = json.loads(request["messages"][-1]["content"])
    return tool_calls((SAY_TOOL, {"texts": [f"Česky: {one}" for one in asked["texts"]]}))


def working_state(model: ScriptedAdapter) -> str:
    return model.requests[0]["messages"][1]["content"]


def ranking_lines(working: str) -> list[str]:
    return [line for line in working.splitlines() if line.startswith("- Ranking:")]


def refused(message: dict[str, Any]) -> list[str]:
    """Each tool call of the turn that was refused, with the words of its refusal."""
    return [step["summary"] for step in message["trace"] if step["kind"] == "tool" and not step["ok"]]


def texts(message: dict[str, Any]) -> list[str]:
    return [claim["text"] for claim in message["claims"]]
