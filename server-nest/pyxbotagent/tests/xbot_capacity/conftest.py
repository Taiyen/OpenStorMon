"""Pools on three platforms: capacity only as metrics, the same keys as metrics and properties, no total metric."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.core import schemas
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import identity
from pyxbotagent.tools import measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.measure import AGGREGATE_PATH
from pyxbotagent.tools.registry import call_tool
from pyxbotagent.testing.ng_rows import root_parent

POOLS_SCOPE = {"class": "storage", "kind": "pool"}
#: The same scope as NG's listing door spells it.
LISTED = {"class": "storage", "subsystem": "pool"}
ITEMS = "architecture/items"
TIB = 2 ** 40
GIB = 2 ** 30
SAMPLED_AT = SAMPLE_NOW_MS - 5 * 60_000
SAMPLED_ISO = "2026-09-24T07:55:00.000Z"

CLASSES = [{"class": "storage", "label": "Storage", "active": True}]
PLATFORMS = [{"hw_type": "3par", "label": "3PAR"}, {"hw_type": "eseries", "label": "E-Series"},
             {"hw_type": "unity", "label": "EMC Unity"}]
POOL_KIND = [{"subsystem": "pool", "label": "Pool"}]


def _metric(key: str, label: str, unit: str, family: str | None) -> dict[str, Any]:
    shortcut = {"bytes": "B", "percent": "%", "IOPS": "IOPS"}[unit]
    return {"metric": key, "label": label, "shortcut": shortcut, "unit": unit, "family": family,
            "grain_default": False}


def _property(key: str, label: str, unit: str | None = None) -> dict[str, Any]:
    return {"property_name": key, "label": label, "type": None, "unit": unit}


TOTAL, USED, FREE = (_metric("capacity_total", "Total", "bytes", "capacity_total"),
                     _metric("capacity_used", "Used", "bytes", "capacity_used"),
                     _metric("capacity_free", "Free", "bytes", "capacity_free"))
METRICS = {
    "unity": [TOTAL, USED, FREE, _metric("read_io", "IO Read", "IOPS", "io")],
    "eseries": [TOTAL, USED, FREE, _metric("read_io", "IO Read", "IOPS", "io")],
    # NG keeps no total of these pools as a metric: allocated is used plus free
    "3par": [_metric("capacity_allocated", "Allocated", "bytes", "capacity"),
             _metric("sum_capacity_used", "Used Total", "bytes", "capacity"), FREE],
}
#: 3PAR pools as NG on the lab serves them: no total, used or free metric, no capacity family default either.
LAB_3PAR_METRICS = [{**_metric(key, label, unit, family), "unit_state": "stated", "family_default": key == "io_rate"}
                    for key, label, unit, family in (
                        ("capacity_allocated", "Allocated", "bytes", "capacity"),
                        ("sum_capacity_used", "Used Total", "bytes", "capacity"),
                        ("user_capacity_used", "Used", "bytes", "capacity"),
                        ("user_capacity_free", "Free", "bytes", "capacity"),
                        ("sum_capacity_used_percent", "Used Total", "percent", "capacity"),
                        ("io_rate", "IO", "IOPS", "iops"))]
LAB_3PAR_POOLS = [(f"p-3par-{name.lower()}", name, "3par", "SIM - 3par", None, None)
                  for name in ("FC_archive", "FC_r6", "NL_r6", "SSD_r5", "SSD_vmware")]
PROPERTIES = {
    "unity": [_property("raid_level", "RAID level")],
    "eseries": [_property("capacity_total", "Total capacity"), _property("capacity_used", "Used capacity"),
                _property("capacity_free", "Free capacity"), _property("raid_level", "RAID level")],
    "3par": [_property("capacity_total", "Total capacity"), _property("raid_level", "RAID level")],
}
#: (item id, pool, platform, device, total, used)
POOLS = [
    ("p-3par-1", "FC_r6", "3par", "3PAR-8400", None, None),
    ("p-es-1", "Pool_NVMe_Critical", "eseries", "SIM - eseries", 285.4 * GIB, 241.9 * GIB),
    ("p-es-2", "Pool_NVMe_Tier0", "eseries", "SIM - eseries", 373.9 * GIB, 194.2 * GIB),
    ("p-unity-1", "pool_nlsas_01", "unity", "UNITY-480F-PROD01", 320.0 * TIB, 165.81 * TIB),
    ("p-unity-2", "pool_ssd_01", "unity", "UNITY-480F-PROD01", 80.0 * TIB, 51.2 * TIB),
]


class Estate:
    def __init__(self, fake_ng) -> None:
        self.ng = fake_ng

    def architecture(self, metrics: dict[str, list[dict[str, Any]]] | None = None,
                     properties: dict[str, list[dict[str, Any]]] | None = None) -> "Estate":
        ng, base = self.ng, "architecture/class/storage/hw_type"
        ng.add("GET", "architecture/classes", response=CLASSES)
        ng.add("GET", "architecture/class/storage/hw_types", response=PLATFORMS)
        for row in PLATFORMS:
            platform = row["hw_type"]
            ng.add("GET", f"{base}/{platform}/subsystems", response=POOL_KIND)
            ng.add("GET", f"{base}/{platform}/subsystem/pool/metrics",
                   response=(metrics if metrics is not None else METRICS).get(platform, []))
            ng.add("GET", f"{base}/{platform}/subsystem/pool/properties", params={"typed": "true"},
                   response=(properties if properties is not None else PROPERTIES).get(platform, []))
        return self

    def pools(self) -> "Estate":
        """NG's listing of every pool of the class."""
        rows = [{"item_id": item_id, "label": name, "hw_type": platform, "class": "storage", "subsystem": "pool",
                 **root_parent(device)} for item_id, name, platform, device, _t, _u in POOLS]
        self.ng.add("POST", ITEMS, body={"subject": LISTED, "page": 1, "limit": 1000},
                    response={"count": len(rows), "page": 1, "limit": 1000, "items": rows})
        return self

    def latest(self, key: str, family: str, values: dict[str, float], *, start: int) -> "Estate":
        """NG's newest sample of one family over the pools' scope, and the times of those samples by id."""
        pools = [one for one in POOLS if one[0] in values]
        items = [{"item_id": item_id, "label": name, "hw_type": platform, "subsystem": "pool", "parent": device,
                  "contributed_key": key, "unit": "bytes", "unit_shortcut": "B", "value": values[item_id]}
                 for item_id, name, platform, device, _t, _u in pools]
        coverage = []
        for row in PLATFORMS:
            platform = row["hw_type"]
            count = sum(1 for one in POOLS if one[2] == platform)
            kept = any(one["family"] == family for one in METRICS[platform])
            coverage.append({"platform": platform, "items_count": count,
                             **({"key": key} if kept else {"reason": "no_family"})})
        self.ng.add("POST", AGGREGATE_PATH,
                    body={"values": "last", "metric_family": family, "unit": "bytes", "scope": POOLS_SCOPE,
                          "start": start, "end": SAMPLE_NOW_MS},
                    response={"metadata": {"total": len(items), "returned": len(items), "interval": 1,
                                           "metric_family": family, "unit": "bytes", "coverage": coverage,
                                           "windows": [{"label": "custom", "start": start // 1000,
                                                        "end": SAMPLE_NOW_MS // 1000}]},
                              "items": items})
        self.ng.add("POST", AGGREGATE_PATH,
                    body={"uuids": [one["item_id"] for one in items], "metric": [key], "values": "last",
                          "start": start, "end": SAMPLE_NOW_MS},
                    response={"metadata": {"total": len(items), "interval": 1},
                              "items": [{**one, "metric": f"{key} [B]", "timeseries": {SAMPLED_ISO: one["value"]}}
                                        for one in items]})
        return self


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
def run(ctx, store, fake_ng, clock):
    def call(name: str, args: dict[str, Any], *, sentence: str | None = None):
        outcome = call_tool(name, tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(), clock=clock),
                            store, fake_ng, args)
        schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
        assert outcome.ok, outcome.to_json()
        return outcome.answer

    return call


def offered(answer, store, ctx) -> list[tuple[str, str, list[str]]]:
    """Each offered measure as (metric or property, NG's key, the platforms it stands for)."""
    return [(one["measure_kind"], store.get_measure_ref(ctx, one["ref"]).key, one["platforms"])
            for one in answer.extras["measures"]]
