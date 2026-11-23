"""An empty measurement is still stored as a result, carrying the same statement as the answer, with no ref in it."""

from __future__ import annotations

import re
from datetime import datetime
from zoneinfo import ZoneInfo

from pyxbotagent.core.envelope import EMPTY_MEANINGS
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef
from pyxbotagent.testing import SAMPLE_NOW_MS
from pyxbotagent.tools import measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.registry import REGISTRY

REF = re.compile(r"\b[osrmp]_\d+\b")
TODAY_MS = int(datetime(2026, 9, 24, tzinfo=ZoneInfo("Europe/Prague")).timestamp() * 1000)


def test_a_window_without_a_value_is_a_result_with_the_same_statement(store, ctx, fake_ng, tctx):
    metric = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                        grain=Grain(platform="vmware", kind="vm"), key="cpu_percent", unit="%", label="CPU",
                        direction="higher_is_worse", source="ng-metadata",
                        origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, metric)
    body = {"values": "avg", "metric": ["cpu_percent"], "scope": {"kind": "vm", "platforms": ["vmware"]},
            "start": TODAY_MS, "end": SAMPLE_NOW_MS}
    fake_ng.add("POST", "exporter/timeseries/aggregate", body=body, response={
        "metadata": {"total": 0, "returned": 0, "interval": 1, "metric": ["cpu_percent"],
                     "coverage": [{"platform": "vmware", "key": "cpu_percent", "items_count": 0}],
                     "windows": [{"label": "custom", "start": TODAY_MS // 1000, "end": SAMPLE_NOW_MS // 1000}]},
        "items": []})

    answer = REGISTRY.call("read_metrics", tctx, store, fake_ng, {
        "subject": {"scope": {"kind": "vm", "platform": "vmware"}}, "measure_ref": metric.ref,
        "period": {"kind": "calendar", "calendar": "today"}}).answer

    assert answer.empty.statement == EMPTY_MEANINGS["read_metrics"][0]
    result = store.get_result(ctx, answer.refs_out.result_ref)
    assert result.empty == answer.empty and result.complete
    assert not REF.search(answer.empty.statement)
