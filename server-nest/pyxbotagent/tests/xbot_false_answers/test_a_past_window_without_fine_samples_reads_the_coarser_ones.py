"""A series of a past window that NG answers without a single sample is read once more in the coarser samples NG
keeps longer (hourly, then daily), and the answer says so (4 Oct: "NG has no Size data for 4 Sep" while NG's daily
rollup held 241 GiB for that day). A recent window that came back empty stays empty."""

from __future__ import annotations

from typing import Any

from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, tool_ctx
from pyxbotagent.tools import measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.registry import REGISTRY

NOW_S = SAMPLE_NOW_MS // 1000
DAY_MS = 86_400_000
SERIES = "exporter/timeseries"


def _refs(store, ctx) -> tuple[str, str]:
    obj = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="db-1", platform="postgres", kind="db",
                    name="analytics_prod", verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase="analytics_prod",
                                                      from_ref=None, matched_words=None))
    store.put_object_ref(ctx, obj)
    size = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                      grain=Grain(platform="postgres", kind="db"), key="size", unit="bytes", label="Size",
                      direction="higher_is_worse", source="ng-metadata",
                      origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, size)
    return obj.ref, size.ref


def _answer(start_s: int, points: dict[str, Any]) -> dict[str, Any]:
    return {"metadata": {"start": start_s, "end": NOW_S},
            "items": [{"item_id": "db-1", "label": "analytics_prod", "unit": "bytes", "timeseries": points}]}


def _read(store, ctx, fake_ng, catalog, clock, period: dict[str, Any], sentence: str):
    obj, size = _refs(store, ctx)
    outcome = REGISTRY.call("read_series", tool_ctx(call=ctx, sentence=sentence, catalog=catalog, clock=clock),
                            store, fake_ng, {"subject": {"object_refs": [obj]}, "measure_ref": size, "period": period})
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    assert outcome.ok, outcome.to_json()
    return outcome.answer


def test_a_month_back_without_hourly_samples_is_read_in_daily_ones(store, ctx, fake_ng, catalog, clock):
    start_s = (SAMPLE_NOW_MS - 30 * DAY_MS) // 1000
    body = {"uuids": ["db-1"], "metric": ["size"], "start": start_s, "end": NOW_S, "format": "json"}
    fake_ng.add("POST", SERIES, body={**body, "overrideInterval": 60}, response=_answer(start_s, {}))
    fake_ng.add("POST", SERIES, body={**body, "overrideInterval": 1440},
                response=_answer(start_s, {"2026-09-04T00:00:00.000Z": 258_000_000_000.0}))
    answer = _read(store, ctx, fake_ng, catalog, clock, {"kind": "rolling", "rolling": "lastMonth"},
                   "how did the size of analytics_prod go over the last month?")
    data = store.read_result_data(ctx, answer.refs_out.result_ref)
    [series] = data["series"] if isinstance(data, dict) and "series" in data else data["rows"]
    assert [point[1] for point in series["points"] if point[1] is not None] == [258_000_000_000.0]
    assert any("its daily samples were read" in note for note in answer.notes or []), answer.notes


def test_counterexample_a_recent_window_that_came_back_empty_stays_empty(store, ctx, fake_ng, catalog, clock):
    start_s = (SAMPLE_NOW_MS - 3_600_000) // 1000
    fake_ng.add("POST", SERIES, body={"uuids": ["db-1"], "metric": ["size"], "start": start_s, "end": NOW_S,
                                      "overrideInterval": 5, "format": "json"}, response=_answer(start_s, {}))
    answer = _read(store, ctx, fake_ng, catalog, clock, {"kind": "rolling", "rolling": "lastHour"},
                   "how did the size of analytics_prod go over the last hour?")
    assert answer.empty is not None
    assert not any("samples were read" in note for note in answer.notes or [])
