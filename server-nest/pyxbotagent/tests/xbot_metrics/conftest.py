"""A cold NG metadata cache per test, and the small helpers the metric tests share."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.catalog import NgMetadataCache
from pyxbotagent.core.model import Grain
from pyxbotagent.core.period import parse_period, window_of
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef
from pyxbotagent.testing import SAMPLE_NOW_MS, tool_ctx
from pyxbotagent.tools import identity, measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.registry import REGISTRY

AGGREGATE = "exporter/timeseries/aggregate"
LAST_DAY = {"kind": "rolling", "rolling": "lastDay"}


@pytest.fixture(autouse=True)
def metadata_cache(clock) -> NgMetadataCache:
    cache = NgMetadataCache(clock=clock)
    identity.use_metadata_cache(cache)
    yield cache
    identity.use_metadata_cache(None)


class Kit:
    """Puts refs in the thread and records NG's answers for one read."""

    def __init__(self, store, ctx, fake_ng, catalog, clock) -> None:
        self.store, self.ctx, self.ng, self.catalog, self.clock = store, ctx, fake_ng, catalog, clock

    def metric(self, platform: str, kind: str, key: str, label: str, unit: str = "%") -> str:
        ref = MeasureRef(ref=self.store.allocate_ref(self.ctx, "m"), measure_kind="metric",
                         grain=Grain(platform=platform, kind=kind), key=key, unit=unit, label=label,
                         direction="higher_is_worse", source="ng-metadata",
                         origin=MeasureOrigin(turn_seq=1, how="capabilities"))
        self.store.put_measure_ref(self.ctx, ref)
        return ref.ref

    def window(self, period: dict[str, Any]) -> tuple[int, int]:
        window = window_of(parse_period(period), timezone=self.ctx.timezone, now_ms=SAMPLE_NOW_MS)
        return window.from_, window.to

    def aggregate(self, body: dict[str, Any], rows: list[dict[str, Any]], *, platform: str, key: str,
                  count: int, judged: dict[str, Any] | None = None, error: dict[str, Any] | None = None) -> None:
        start, end = body.get("start", 0), body.get("end", 0)
        metadata: dict[str, Any] = {
            "total": len(rows), "returned": len(rows), "interval": 5, "metric": [key],
            "coverage": [{"platform": platform, "key": key, "items_count": count}],
            "windows": [{"label": "custom", "start": start // 1000, "end": end // 1000}]}
        if judged is not None:
            metadata["filter"] = judged
        if error is not None:
            self.ng.add("POST", AGGREGATE, body=body, error=error)
        else:
            self.ng.add("POST", AGGREGATE, body=body, response={"metadata": metadata, "items": rows})

    @staticmethod
    def row(item_id: str, value: float | None, *, platform: str, kind: str, key: str) -> dict[str, Any]:
        return {"item_id": item_id, "label": item_id, "hw_type": platform, "subsystem": kind, "parent": None,
                "contributed_key": key, "unit": "percent", "unit_shortcut": "%", "value": value}

    def tctx(self, sentence: str | None):
        return tool_ctx(call=self.ctx, sentence=sentence, catalog=self.catalog, clock=self.clock)

    def read(self, sentence: str | None, args: dict[str, Any], tool: str = "read_metrics", *, tctx: Any = None):
        return REGISTRY.call(tool, tctx or self.tctx(sentence), self.store, self.ng, args)


@pytest.fixture
def kit_m(store, ctx, fake_ng, catalog, clock) -> Kit:
    return Kit(store, ctx, fake_ng, catalog, clock)

