"""Storage pools whose capacity NG keeps as metrics on most platforms and as a sparsely filled property on a few."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.agent.runner import turn_names
from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import identity, measure, sets  # noqa: F401 - registers the tools
from pyxbotagent.tools.measure import AGGREGATE_PATH
from pyxbotagent.tools.registry import call_tool
from pyxbotagent.testing.ng_rows import root_parent

POOLS_SCOPE = {"class": "storage", "kind": "pool"}
LISTED = {"class": "storage", "subsystem": "pool"}
THREE_PAR = {"platform": "3par", "kind": "pool"}
ITEMS = "architecture/items"
CONFIGURATION = "exporter/configuration"
TIB = 2 ** 40
SAMPLED_ISO = "2026-09-24T07:55:00.000Z"
LATEST = {"kind": "latest"}
USED_PERCENT = "capacity_used_percent"

CLASSES = [{"class": "storage", "label": "Storage", "active": True}]
PLATFORMS = [{"hw_type": "vspg", "label": "HDS VSP-G"}, {"hw_type": "eseries", "label": "E-Series"},
             {"hw_type": "unity", "label": "EMC Unity"}, {"hw_type": "3par", "label": "3PAR"},
             {"hw_type": "cohesity", "label": "Cohesity"}]
POOL_KIND = [{"subsystem": "pool", "label": "Pool"}]


def _metric(key: str, label: str, unit: str, family: str | None, long_label: str | None = None) -> dict[str, Any]:
    shortcut = {"bytes": "B", "percent": "%", "ratio": "ratio", "bytes_per_second": "B/s", "IOPS": "IOPS",
                "millisecond": "ms"}[unit]
    return {"metric": key, "label": label, "long_label": long_label, "shortcut": shortcut, "unit": unit,
            "family": family, "grain_default": False}


def _property(key: str, label: str, unit: str | None = None) -> dict[str, Any]:
    return {"property_name": key, "label": label, "type": None, "unit": unit}


USED_PCT = _metric(USED_PERCENT, "Capacity Used", "percent", "utilization")
FREE = _metric("capacity_free", "Free", "bytes", "capacity_free")
#: NG's metric definitions of a 3PAR pool: no capacity_total, capacity_used or capacity_free among them
THREE_PAR_METRICS = [_metric(key, label, unit, family, long_label) for key, label, long_label, unit, family in (
    ("capacity_allocated", "Allocated", "Capacity Allocated", "bytes", "capacity"),
    ("snapshot_capacity_allocated", "Allocated Snapshot", "Capacity Allocated Snapshot", "bytes", "capacity"),
    ("user_capacity_allocated", "Allocated User", "Capacity Allocated User", "bytes", "capacity"),
    ("block_size", "Block Size", "Block Size", "bytes", "generic"),
    ("block_size_r", "Block Size Read", "Block Size Read", "bytes", "generic"),
    ("block_size_w", "Block Size Write", "Block Size Write", "bytes", "generic"),
    ("compaction_ratio", "Compaction Ratio", "Compaction Ratio", "ratio", "ratio"),
    ("compression_ratio", "Compression Ratio", "Compression Ratio", "ratio", "ratio"),
    ("data_rate", "Data", "Data", "bytes_per_second", "throughput"),
    ("data_reduction_ratio", "Data Reduction Ratio", "Data Reduction Ratio", "ratio", "ratio"),
    ("dedupe_ratio", "Dedupe Ratio", "Dedupe Ratio", "ratio", "ratio"),
    ("user_capacity_free", "Free", "Capacity User Free", "bytes", "capacity"),
    ("io_rate", "IO", "IO", "IOPS", "iops"),
    ("read_io", "IO Read", "IO Read", "IOPS", "iops"),
    ("write_io", "IO Write", "IO Write", "IOPS", "iops"),
    ("resp_t", "Latency", "Latency", "millisecond", "latency"),
    ("resp_t_r", "Latency Read", "Latency Read", "millisecond", "latency"),
    ("resp_t_w", "Latency Write", "Latency Write", "millisecond", "latency"),
    ("read", "Read", "Data Read", "bytes_per_second", "throughput"),
    ("snapshot_capacity_used", "Snapshot", "Snapshot Capacity Used", "bytes", "capacity"),
    ("snapshot_capacity_free", "Snapshot free", "Snapshot free", "bytes", "capacity"),
    ("user_capacity_used", "Used", "Capacity User Used", "bytes", "capacity"),
    ("sum_capacity_used", "Used Total", "Capacity Total Used", "bytes", "capacity"),
    ("sum_capacity_used_percent", "Used Total", "Capacity Total Used", "percent", "capacity"),
    ("write", "Write", "Data Write", "bytes_per_second", "throughput"))]
#: The 3PAR pool metrics a byte capacity property stands beside: the word 'capacity' covers them, in bytes
THREE_PAR_BYTE_CAPACITY = [one["metric"] for one in THREE_PAR_METRICS
                           if "capacity" in one["metric"] and one["unit"] == "bytes"]
METRICS = {
    "vspg": [USED_PCT, FREE],
    "eseries": [USED_PCT, FREE],
    "unity": [USED_PCT, FREE],
    "3par": THREE_PAR_METRICS,
    "cohesity": [],
}
CAPACITY = ["capacity_total", "capacity_used", "capacity_free"]
POOL_CAPACITY = [_property("capacity_total", "Total capacity", "bytes"),
                 _property("capacity_used", "Used capacity", "bytes"),
                 _property("capacity_free", "Free capacity", "bytes")]
PROPERTIES = {
    "vspg": [_property(USED_PERCENT, "Capacity used", "percent")] + POOL_CAPACITY,
    "eseries": [_property(USED_PERCENT, "Capacity used", "percent")],
    "unity": [_property("raid_level", "RAID level")],
    "3par": POOL_CAPACITY,
    "cohesity": [_property(USED_PERCENT, "Capacity used", "percent")],
}
#: (item id, pool, platform, device, newest Capacity Used % sample, the configuration snapshot of it)
POOLS = [
    ("p-vsp-0", "DP_Pool_00", "vspg", "VSP-G900-PROD01", 75.2, 71.0),
    ("p-vsp-1", "DP_Pool_01", "vspg", "VSP-G900-PROD01", 74.3, 69.0),
    ("p-vsp-2", "DP_Pool_02", "vspg", "VSP-G900-PROD01", 51.7, 40.0),
    ("p-es-1", "Pool_NVMe_Critical", "eseries", "SIM - eseries", 84.8, None),
    ("p-es-2", "Pool_NVMe_Tier0", "eseries", "SIM - eseries", 51.9, None),
    ("p-unity-1", "pool_nlsas_01", "unity", "UNITY-480F-PROD01", 51.8, None),
    ("p-unity-2", "pool_ssd_01", "unity", "UNITY-480F-PROD01", 64.0, None),
    ("p-3par-1", "FC_r6", "3par", "3PAR-8400", None, None),
    ("p-3par-2", "NL_r6", "3par", "3PAR-8400", None, None),
    ("p-coh-1", "Archive-Tier", "cohesity", "SIM - cohesity", None, 77.0),
]
#: NG's newest 3PAR pool samples: item, capacity_allocated, sum_capacity_used, stored capacity_free, user_capacity_free
THREE_PAR_CAPACITY = [("p-3par-1", 5988258152448, 4803169091584, 1185089060864, 748613009408),
                      ("p-3par-2", 13836237144064, 11097712099328, 2738525044736, 1729476165632)]
#: Where each 3PAR pool metric stands in a THREE_PAR_CAPACITY row
THREE_PAR_AT = {"capacity_allocated": 1, "sum_capacity_used": 2, "user_capacity_free": 4}


def pool(item_id: str) -> tuple:
    return next(one for one in POOLS if one[0] == item_id)


class Estate:
    def __init__(self, fake_ng) -> None:
        self.ng = fake_ng

    def architecture(self) -> "Estate":
        ng, base = self.ng, "architecture/class/storage/hw_type"
        ng.add("GET", "architecture/classes", response=CLASSES)
        ng.add("GET", "architecture/class/storage/hw_types", response=PLATFORMS)
        for row in PLATFORMS:
            platform = row["hw_type"]
            ng.add("GET", f"{base}/{platform}/subsystems", response=POOL_KIND)
            ng.add("GET", f"{base}/{platform}/subsystem/pool/metrics", response=METRICS[platform])
            ng.add("GET", f"{base}/{platform}/subsystem/pool/properties", params={"typed": "true"},
                   response=PROPERTIES[platform])
            ng.add("GET", f"exporter/v1/props/{platform}/pool", response=PROPERTIES[platform])
        return self

    def listing(self, platform: str | None = None) -> list[str]:
        """NG's listing of the pools of the class, or of one platform; their ids in NG's order."""
        rows = [{"item_id": item_id, "label": name, "hw_type": hw, "class": "storage", "subsystem": "pool",
                 **root_parent(device)} for item_id, name, hw, device, _m, _p in POOLS
                if platform in (None, hw)]
        subject = LISTED if platform is None else {"hw_type": platform, "subsystem": "pool"}
        self.ng.add("POST", ITEMS, body={"subject": subject, "page": 1, "limit": 1000},
                    response={"count": len(rows), "page": 1, "limit": 1000, "items": rows})
        return [row["item_id"] for row in rows]

    def configuration(self, ids: list[str], key: str, *, times: int = 1) -> None:
        """The access check of a narrowing, with the configuration snapshot of `key` where NG holds one."""
        rows = []
        for item_id in ids:
            _i, name, platform, device, _metric_value, snapshot = pool(item_id)
            row: dict[str, Any] = {"item_id": item_id, "label": name, "hw_type": platform, "subsystem": "pool",
                                   "parent": device, "configuration": {}}
            if snapshot is not None:
                row["configuration"][key] = {"value": snapshot, "unit": "percent", "label": "Capacity used",
                                             "raw": str(snapshot)}
            rows.append(row)
        for _ in range(times):
            self.ng.add("POST", CONFIGURATION, body={"uuids": ids, "typed": True, "properties": [key]},
                        response=rows)

    def properties_not_set(self, platform: str, keys: list[str]) -> None:
        """A configuration read of a platform's pools NG answers with every pool and none of the asked properties."""
        rows = [{"item_id": item_id, "label": name, "hw_type": hw, "subsystem": "pool", "parent": device,
                 "configuration": {}} for item_id, name, hw, device, _m, _p in POOLS if hw == platform]
        self.ng.add("POST", CONFIGURATION, body={"subject": {"class": "storage", "hw_type": platform,
                                                             "subsystem": "pool"}, "typed": True, "properties": keys},
                    response=rows)
        # the stored keys of the first pools, read once when no pool returned an asked key: none spells one otherwise
        ids = [row["item_id"] for row in rows][:5]
        self.ng.add("POST", CONFIGURATION, body={"uuids": ids, "typed": True}, response=rows[:5])

    def capacity_row(self, *, by_ids: bool = True) -> None:
        """NG's capacity row of each 3PAR pool: allocated as the total, used total as the used, stored free as free."""
        items = [{"item_id": item_id, "label": pool(item_id)[1], "parent": pool(item_id)[3],
                  "data": {"capacity_free": free, "capacity_used": used, "capacity_total": allocated,
                           "days_to_90%": 120, "days_to_100%": 300}}
                 for item_id, allocated, used, free, _user_free in THREE_PAR_CAPACITY]
        asked = {"uuids": [one["item_id"] for one in items]} if by_ids else {}
        self.ng.add("POST", "exporter/capacity", body={"format": "json", "include_analyzer_state": True,
                                                       "subject": {"hw_type": "3par", "subsystem": "pool"},
                                                       "subsystem": "pool", **asked},
                    response={"analyzer_active": True, "items": items})

    def allow(self, ids: list[str], *, times: int = 1) -> None:
        for _ in range(times):
            self.ng.add("POST", CONFIGURATION, body={"uuids": ids, "typed": True, "properties": []},
                        response=[{"item_id": one} for one in ids])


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
def row_counted(monkeypatch):
    """Sets whether tools.json lets a count rest on capacity_forecast, the tool that reads NG's capacity row."""

    def set_to(counted: bool) -> None:
        signature = schemas.tool_signatures()["capacity_forecast"]
        claims = [one for one in signature.get("x-claims") or [] if one != "count"]
        monkeypatch.setitem(signature, "x-claims", claims + ["count"] if counted else claims)

    return set_to


class Bench:
    """The tools called as the .40 turns called them, and the answer composed from their results."""

    def __init__(self, store, ctx, clock, fake_ng) -> None:
        self.store, self.ctx, self.clock, self.ng = store, ctx, clock, fake_ng
        self.fresh: set[str] = set()

    def call(self, name: str, args: dict[str, Any], *, sentence: str | None = None):
        outcome = call_tool(name, tool_ctx(call=self.ctx, sentence=sentence, catalog=StaticCatalog(),
                                           clock=self.clock), self.store, self.ng, args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        if outcome.ok and outcome.answer.refs_out.result_ref:
            self.fresh.add(outcome.answer.refs_out.result_ref)
        return outcome

    def run(self, name: str, args: dict[str, Any], *, sentence: str | None = None):
        outcome = self.call(name, args, sentence=sentence)
        assert outcome.ok, outcome.to_json()
        return outcome.answer

    def compose(self, *drafts: dict[str, Any], asked: Any = None) -> dict[str, Any]:
        names = turn_names(tool_ctx(call=self.ctx, catalog=StaticCatalog(), clock=self.clock), self.store, self.fresh)
        env = ComposeEnv(ctx=self.ctx, store=self.store, ng=self.ng, clock=self.clock, turn_seq=1,
                         catalog=StaticCatalog(), fresh_results=set(self.fresh), names=names, asked=asked)
        message = build_message(compose_answer(list(drafts), env), thread_id=self.ctx.thread_id, turn_seq=1,
                                created_at=self.clock(), trace=[], usage=None, turn_ms=0)
        assert not schemas.errors(message, "message"), schemas.errors(message, "message")
        for claim in message["claims"]:
            print(f"{claim['kind']} {claim['verification']['passed']}: {claim['text']}")  # shown when a test fails
        return message


@pytest.fixture
def bench(store, ctx, clock, fake_ng) -> Bench:
    return Bench(store, ctx, clock, fake_ng)


def metric_ref(answer, store, ctx, key: str) -> str:
    """The ref an offer gave for the metric of this key."""
    return next(one["ref"] for one in answer.extras["measures"] if one["measure_kind"] == "metric"
                and store.get_measure_ref(ctx, one["ref"]).key == key)


def table_of(message: dict[str, Any]) -> dict[str, Any]:
    [table] = [one for one in message["blocks"] if one["type"] == "table"]
    return table


def column(block: dict[str, Any], key: str) -> list[Any]:
    index = [one["key"] for one in block["config"]["columns"]].index(key)
    return [row[index] for row in block["config"]["rows_inline"]]


__all__ = ["AGGREGATE_PATH", "SAMPLE_NOW_MS"]
