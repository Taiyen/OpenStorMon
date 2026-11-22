"""K16: a statistic of a window the person names alone is read with the others NG's samples hold (the average and
the highest sample with its time, how many samples have a value), in the same call and never by the model. The
samples are kept apart from a course, NG failing on them fails nothing, and reads that are no one value per named
object (a ranking, a filter, a set total, right now, too many objects, no words, two statistics) read no samples.
Every name here is made up."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.sentences import moment
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.period import periods_said, window_of
from pyxbotagent.core.refs import (GrainCount, MeasureOrigin, MeasureRef, ObjectRef, Order, Origin, Recipe, Selection,
                                   SelectionOrigin)
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.companions import MAX_BESIDE_OBJECTS
from pyxbotagent.tools.measure import AGGREGATE_PATH, SERIES_PATH
from pyxbotagent.tools.registry import REGISTRY

ZONE = "Europe/Prague"
YESTERDAY = {"kind": "calendar", "calendar": "yesterday"}
LAST_WEEK = {"kind": "calendar", "calendar": "last_week"}
LATEST = {"kind": "latest"}
FIVE_MINUTES_MS = 300_000


def _window(period: dict[str, Any]):
    return window_of(period, timezone=ZONE, now_ms=SAMPLE_NOW_MS)


def _object(store, ctx, item_id: str, name: str, platform: str, kind: str = "device") -> str:
    ref = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=item_id, class_="network", platform=platform, kind=kind,
                    name=name, verified_by="search", verified_at=SAMPLE_NOW_MS, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase=name))
    store.put_object_ref(ctx, ref)
    return ref.ref


def _metric(store, ctx, platform: str, key: str, label: str, unit: str, kind: str = "device") -> str:
    ref = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric", grain=Grain(platform=platform, kind=kind),
                     key=key, unit=unit, label=label, source="ng-metadata",
                     origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, ref)
    return ref.ref


# the two cases of the survey's class: an average of a firewall's CPU, a peak of a storage array's IO
CPU = dict(platform="fortigate", key="cpu_usage", label="CPU Usage", unit="percent", shortcut="%")
IO = dict(platform="compellent", key="io_rate", label="IO", unit="IOPS", shortcut="IOPS")


def _aggregate(fake_ng, case: dict[str, Any], values: str, window, ids_values: list[tuple[str, str, float]],
               **more: Any) -> None:
    ids = [one for one, _name, _value in ids_values]
    scope = {"kind": "device", "platforms": [case["platform"]], "item_ids": ids}
    body = {"values": values, "metric": [case["key"]], "scope": more.pop("scope", scope), "start": window.from_,
            "end": window.to, **more}
    items = [{"item_id": one, "label": name, "hw_type": case["platform"], "subsystem": "device",
              "contributed_key": case["key"], "unit": case["unit"], "unit_shortcut": case["shortcut"], "value": value}
             for one, name, value in ids_values]
    fake_ng.add("POST", AGGREGATE_PATH, body=body, response={
        "metadata": {"total": len(items), "returned": len(items), "interval": 1, "metric": [case["key"]],
                     "coverage": [{"platform": case["platform"], "key": case["key"], "items_count": len(items)}],
                     "windows": [{"label": "custom", "start": window.from_ // 1000, "end": window.to // 1000}]},
        "items": items})


def _iso(ms: int) -> str:
    return datetime.fromtimestamp(ms / 1000, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")


def _samples(fake_ng, case: dict[str, Any], window, series: dict[str, list[float | None]], *,
             error: dict[str, Any] | None = None) -> None:
    body = {"uuids": list(series), "metric": [case["key"]], "start": window.from_ // 1000, "end": window.to // 1000,
            "overrideInterval": 5, "format": "json"}
    if error is not None:
        fake_ng.add("POST", SERIES_PATH, body=body, error=error)
        return
    items = [{"item_id": one, "label": one, "timeseries": {_iso(window.from_ + index * FIVE_MINUTES_MS): value
                                                             for index, value in enumerate(values)}}
             for one, values in series.items()]
    fake_ng.add("POST", SERIES_PATH, body=body, response={"metadata": {}, "items": items})


def _read(store, ctx, fake_ng, clock, sentence: str | None, args: dict[str, Any]):
    outcome = REGISTRY.call("read_metrics", tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(),
                                                      clock=clock), store, fake_ng, args)
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    return outcome


def _compose(store, ctx, clock, fake_ng, sentence: str, draft: dict[str, Any]) -> dict[str, Any]:
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={one.ref for one in store.list_results(ctx)}, said=periods_said(sentence))
    message = build_message(compose_answer([draft], env), thread_id=ctx.thread_id, turn_seq=1, created_at=clock(),
                            trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    return message


def _draft(obj: str, metric: str, result: str) -> dict[str, Any]:
    return {"kind": "value", "subject": {"object_refs": [obj], "selection_ref": None}, "result_refs": [result],
            "measure_ref": metric, "row": {"object_ref": obj}}


def _a_day(peak_at: int, peak: float, empty: tuple[int, ...] = ()) -> list[float | None]:
    return [None if index in empty else peak if index == peak_at else 20.0 + index % 7 for index in range(288)]


@pytest.mark.parametrize(("case", "name"), [(CPU, "FgT1"), (IO, "array01")])
def test_an_average_named_is_read_with_its_peak_and_time_and_how_many_samples_hold_a_value(
        store, ctx, fake_ng, clock, case, name):
    window = _window(YESTERDAY)
    obj = _object(store, ctx, "dev-1", name, case["platform"])
    metric = _metric(store, ctx, case["platform"], case["key"], case["label"], case["unit"])
    _aggregate(fake_ng, case, "avg", window, [("dev-1", name, 38.6)])
    _samples(fake_ng, case, window, {"dev-1": _a_day(199, 80.0, empty=(2, 3, 4, 277))})
    sentence = f"What was the average {case['label']} of {name} yesterday?"

    outcome = _read(store, ctx, fake_ng, clock, sentence, {"subject": {"object_ref": obj}, "measure_ref": metric,
                                                           "period": YESTERDAY})

    assert outcome.ok, outcome.to_json()
    peak_at = window.from_ + 199 * FIVE_MINUTES_MS
    result = store.get_result(ctx, outcome.answer.refs_out.result_ref)
    data = store.read_result_data(ctx, result.ref)
    [row] = data["rows"]
    beside = row["beside"]
    assert (beside["peak"], beside["peak_at"], beside["sample_minutes"]) == (80.0, peak_at, 5)
    assert beside["samples"] == {"valued": 284, "expected": 288} and row["value"] == 38.6
    # the samples are kept apart: the read stays one value per object, never a course
    assert "series" not in data and [one["item_id"] for one in data["beside_series"]] == ["dev-1"]
    assert "beside" in outcome.answer.summary
    [page] = outcome.answer.rows
    assert page["beside"]["highest_sample"].startswith("80") and page["beside"]["samples"] == "284 of 288"

    message = _compose(store, ctx, clock, fake_ng, sentence, _draft(obj, metric, result.ref))
    [claim] = message["claims"]
    assert [block["type"] for block in message["blocks"]] == ["text", "value"]
    shown = case["shortcut"]
    assert f"average 38.6 {shown}, peak 80 {shown} at {moment(peak_at, ZONE)}." in claim["text"]
    assert [(one["what"], one["value"]["number"], one["at"]) for one in claim["beside"]] == [("peak", 80.0, peak_at)]
    assert not schemas.errors(claim, "claim#/$defs/Claim")
    # 4 of 288 missing is routine: not said
    assert "has no value" not in claim["text"] and "has data" not in claim["text"]


def test_a_peak_named_keeps_its_time_when_a_sample_is_ngs_maximum_and_says_the_average_and_a_short_week(
        store, ctx, fake_ng, clock):
    window = _window(LAST_WEEK)
    obj = _object(store, ctx, "cmp-1", "array01", IO["platform"])
    metric = _metric(store, ctx, IO["platform"], IO["key"], IO["label"], IO["unit"])
    values: list[float | None] = [None] * 2016
    for index in range(700, 900):
        values[index] = 200.0 + index % 50
    values[801] = 370.0
    _aggregate(fake_ng, IO, "max", window, [("cmp-1", "array01", 370.0)])
    _samples(fake_ng, IO, window, {"cmp-1": values})
    sentence = "What was the peak IO on array01 last calendar week?"

    outcome = _read(store, ctx, fake_ng, clock, sentence, {"subject": {"object_ref": obj}, "measure_ref": metric,
                                                           "period": LAST_WEEK})

    assert outcome.ok, outcome.to_json()
    [row] = store.read_result_data(ctx, outcome.answer.refs_out.result_ref)["rows"]
    at = window.from_ + 801 * FIVE_MINUTES_MS
    assert row["beside"]["peak_at"] == at and "time_dropped" not in row["beside"]
    message = _compose(store, ctx, clock, fake_ng, sentence, _draft(obj, metric, outcome.answer.refs_out.result_ref))
    [claim] = message["claims"]
    assert claim["at"] == at and f"maximum 370 IOPS at {moment(at, ZONE)}, average " in claim["text"]
    assert [one["what"] for one in claim["beside"]] == ["average"]
    # 200 of 2016 samples: the week is said to be short in the answer's own sentence
    assert "array01 has data for only 200 of the 2016 samples taken every 5 minutes" in claim["text"]


def test_counterexample_a_maximum_no_sample_equals_is_said_without_a_time(store, ctx, fake_ng, clock):
    window = _window(YESTERDAY)
    obj = _object(store, ctx, "dev-2", "FgT2", CPU["platform"])
    metric = _metric(store, ctx, CPU["platform"], CPU["key"], CPU["label"], CPU["unit"])
    _aggregate(fake_ng, CPU, "max", window, [("dev-2", "FgT2", 91.0)])
    _samples(fake_ng, CPU, window, {"dev-2": _a_day(100, 80.0)})
    sentence = "What was the highest CPU Usage of FgT2 yesterday?"

    outcome = _read(store, ctx, fake_ng, clock, sentence, {"subject": {"object_ref": obj}, "measure_ref": metric,
                                                           "period": YESTERDAY})

    [row] = store.read_result_data(ctx, outcome.answer.refs_out.result_ref)["rows"]
    assert row["beside"]["peak_at"] is None and "time is not known" in row["beside"]["time_dropped"]
    message = _compose(store, ctx, clock, fake_ng, sentence, _draft(obj, metric, outcome.answer.refs_out.result_ref))
    [claim] = message["claims"]
    assert claim["at"] is None and ": maximum 91 %, average " in claim["text"] and " at " not in claim["text"]
    assert any("time is not known" in line for line in claim["verification"]["checks"])


def test_ng_failing_on_the_samples_leaves_the_value_standing_with_a_note(store, ctx, fake_ng, clock):
    window = _window(YESTERDAY)
    obj = _object(store, ctx, "dev-1", "FgT1", CPU["platform"])
    metric = _metric(store, ctx, CPU["platform"], CPU["key"], CPU["label"], CPU["unit"])
    _aggregate(fake_ng, CPU, "avg", window, [("dev-1", "FgT1", 38.6)])
    _samples(fake_ng, CPU, window, {"dev-1": []}, error={"status": 502, "body": "Bad Gateway"})

    outcome = _read(store, ctx, fake_ng, clock, "What was the average CPU Usage of FgT1 yesterday?",
                    {"subject": {"object_ref": obj}, "measure_ref": metric, "period": YESTERDAY})

    assert outcome.ok and outcome.answer.rows[0]["value"] == 38.6 and "beside" not in outcome.answer.rows[0]
    assert any("NG did not answer the samples of the window" in note for note in outcome.answer.notes)
    assert "beside_series" not in store.read_result_data(ctx, outcome.answer.refs_out.result_ref)


def _held(store, ctx, clock, ids: list[str]) -> str:
    ref = store.allocate_ref(ctx, "s")
    store.put_selection(ctx, Selection(
        ref=ref, recipe=Recipe(tool="list_objects", args={}), item_ids=ids,
        grains=[GrainCount(platform=CPU["platform"], kind="device", count=len(ids))],
        order=Order(label="in the order NG listed them"), filters=[], complete=True, total_count=len(ids),
        origin=SelectionOrigin(turn_seq=1, operation="tool"), result_ref=None, created_at=clock()))
    return ref


@pytest.mark.parametrize("how", ["no words", "two statistics", "ranking", "filter", "right now", "too many"])
def test_counterexample_reads_that_are_no_one_statistic_of_named_objects_read_no_samples(
        store, ctx, fake_ng, clock, how):
    window = _window(LATEST if how == "right now" else YESTERDAY)
    obj = _object(store, ctx, "dev-1", "FgT1", CPU["platform"])
    metric = _metric(store, ctx, CPU["platform"], CPU["key"], CPU["label"], CPU["unit"])
    args: dict[str, Any] = {"subject": {"object_ref": obj}, "measure_ref": metric, "period": YESTERDAY}
    sentence: str | None = "What was the average CPU Usage of FgT1 yesterday?"
    more: dict[str, Any] = {}
    values = "avg"
    if how == "no words":
        sentence, args["values"] = None, "avg"
    elif how == "two statistics":
        sentence = "What were the average and the peak CPU Usage of FgT1 yesterday?"
        args["values"] = "avg"
    elif how == "ranking":
        args["ordering"] = {"direction": "desc", "limit": 1}
        more["ordering"] = {"direction": "desc", "limit": 6}
    elif how == "filter":
        args["filter"] = {"op": "gt", "value": 10}
        more["metricFilter"] = {"metric": "cpu_usage", "operator": "gt", "value": 10, "statistic": "avg"}
    elif how == "right now":
        sentence, args["period"], values = "What is the CPU Usage of FgT1 right now?", LATEST, "last"
    ids_values = [("dev-1", "FgT1", 38.6)]
    if how == "too many":
        ids = [f"dev-{n}" for n in range(MAX_BESIDE_OBJECTS + 1)]
        for one in ids[1:]:
            _object(store, ctx, one, one, CPU["platform"])
        args["subject"] = {"selection_ref": _held(store, ctx, clock, ids)}
        ids_values = [(one, one, 30.0) for one in ids]
    _aggregate(fake_ng, CPU, values, window, ids_values, **more)
    if how == "right now":
        fake_ng.add("POST", AGGREGATE_PATH, body={"uuids": ["dev-1"], "metric": ["cpu_usage"], "values": "last",
                                                  "start": window.from_, "end": window.to}, response={"items": []})

    outcome = _read(store, ctx, fake_ng, clock, sentence, args)

    assert outcome.ok, outcome.to_json()
    assert not [path for _method, path, _body in fake_ng.requests if path == SERIES_PATH]
    assert "beside" not in outcome.answer.summary


def test_samples_ng_answered_coarser_than_asked_are_said_as_hourly_averages_never_as_a_moment(
        store, ctx, fake_ng, clock):
    window = _window(YESTERDAY)
    obj = _object(store, ctx, "dev-1", "FgT1", CPU["platform"])
    metric = _metric(store, ctx, CPU["platform"], CPU["key"], CPU["label"], CPU["unit"])
    _aggregate(fake_ng, CPU, "avg", window, [("dev-1", "FgT1", 38.6)])
    # asked every 5 minutes, NG answered one sample an hour
    hourly = [None if index % 12 else 30.0 + index // 12 for index in range(288)]
    _samples(fake_ng, CPU, window, {"dev-1": hourly})
    sentence = "What was the average CPU Usage of FgT1 yesterday?"

    outcome = _read(store, ctx, fake_ng, clock, sentence, {"subject": {"object_ref": obj}, "measure_ref": metric,
                                                           "period": YESTERDAY})

    [row] = store.read_result_data(ctx, outcome.answer.refs_out.result_ref)["rows"]
    assert row["beside"]["sample_minutes"] == 60
    message = _compose(store, ctx, clock, fake_ng, sentence, _draft(obj, metric, outcome.answer.refs_out.result_ref))
    [claim] = message["claims"]
    assert "highest hourly average 53 %" in claim["text"] and " peak " not in claim["text"]
