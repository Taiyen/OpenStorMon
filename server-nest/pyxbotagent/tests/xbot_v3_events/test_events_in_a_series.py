"""read_series detect lists the events of its samples, or says none was found; the course stays as before."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.period import parse_period, window_of
from pyxbotagent.core.refs import MeasureOrigin, MeasureRef, ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import measure  # noqa: F401 - registers the tools
from pyxbotagent.tools.registry import REGISTRY

NOW = SAMPLE_NOW_MS
MINUTE = 60_000
HOUR = 60 * MINUTE
SERIES = "exporter/timeseries"
THREE_MONTHS = {"kind": "rolling", "rolling": "lastMonth", "count": 3}
TODAY = {"kind": "calendar", "calendar": "today"}
PASSED_80 = {"kind": "threshold_cross", "op": "ge", "value": 80, "unit": "%"}


def _array(store, ctx) -> tuple[str, str]:
    obj = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="3par-1", class_="storage", platform="3par",
                    kind="device", name="SIM - 3par", verified_by="search", verified_at=NOW, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase="SIM - 3par"))
    store.put_object_ref(ctx, obj)
    used = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                      grain=Grain(class_="storage", platform="3par", kind="device"), key="capacity_used_percent",
                      unit="percent", label="Capacity Used", shortcut="%", direction="higher_is_worse",
                      source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, used)
    return obj.ref, used.ref


def _bounds(ctx, period: dict[str, Any]) -> tuple[int, int]:
    window = window_of(parse_period(period), timezone=ctx.timezone, now_ms=NOW, steps=True)
    return window.from_ // 1000, max(window.to // 1000, window.from_ // 1000 + 1)


def _stamp(ms: int) -> str:
    return datetime.fromtimestamp(ms / 1000, tz=timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")


def _record(fake_ng, ctx, period: dict[str, Any], minutes: int, samples: dict[int, float | None]) -> None:
    start, end = _bounds(ctx, period)
    fake_ng.add("POST", SERIES, body={"uuids": ["3par-1"], "metric": ["capacity_used_percent"], "start": start,
                                      "end": end, "overrideInterval": minutes, "format": "json"},
                response={"metadata": {"start": start, "end": end},
                          "items": [{"item_id": "3par-1", "label": "SIM - 3par", "metric": "capacity_used_percent",
                                     "unit": "percent", "timeseries": {_stamp(at): value
                                                                       for at, value in samples.items()}}]})


def _read(store, ctx, clock, fake_ng, args: dict[str, Any], sentence: str):
    outcome = REGISTRY.call("read_series", tool_ctx(call=ctx, sentence=sentence, catalog=StaticCatalog(),
                                                    clock=clock), store, fake_ng, args)
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    return outcome


def _composed(store, ctx, clock, answer, kind: str = "count") -> dict[str, Any]:
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={answer.refs_out.result_ref})
    draft = {"kind": kind, "result_refs": [answer.refs_out.result_ref]}
    message = build_message(compose_answer([draft], env), thread_id=ctx.thread_id, turn_seq=1, created_at=clock(),
                            trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    return message


def _hourly_last_two_weeks(peak: float) -> dict[int, float | None]:
    """343 hourly samples at the end of a three-month window, a few missing, the highest `peak`."""
    newest = NOW - NOW % HOUR - HOUR
    samples: dict[int, float | None] = {}
    for back in range(343):
        samples[newest - back * HOUR] = None if back % 50 == 7 else 50 + (back % 12)
    samples[newest - 100 * HOUR] = peak
    return samples


@pytest.mark.parametrize("kind", ["count", "absence"])
def test_replay_is_the_array_slower_since_it_passed_80_percent_says_it_never_did(store, ctx, clock, fake_ng, kind):
    obj, used = _array(store, ctx)
    _record(fake_ng, ctx, THREE_MONTHS, 60, _hourly_last_two_weeks(61.9))

    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": used,
                                                 "period": THREE_MONTHS, "detect": PASSED_80},
                    "is SIM - 3par slower since it passed 80% full?")

    assert outcome.ok, outcome.to_json()
    answer = outcome.answer
    assert answer.summary["detect"]["found"] == 0 and answer.summary["detect"]["resolution_minutes"] == 60
    assert answer.extras["series"][0]["events"]["found"] == 0
    assert answer.extras["series"][0]["peak"]["value"] == 61.9  # the course is summarised as before
    message = _composed(store, ctx, clock, answer, kind)
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["count"] == 0 and claim["counted"] == "events"
    assert claim["text"].startswith("No stretch with Capacity Used at or above 80 % was found for SIM - 3par in "
                                    "the last 3 months")
    assert ("in XorMon's samples 1 hour apart. XorMon holds only 336 of the 2160 samples of the window for SIM - 3par, "
            "between ") in claim["text"]
    assert claim["text"].endswith("events were looked for in those samples only, and the rest of the window is not "
                                  "known.")
    notes = [badge["text"] for badge in message["blocks"][0]["badges"] if badge["kind"] == "note"]
    assert any(note.startswith("Times are those of XorMon's samples 1 hour apart") for note in notes)


def test_stretches_past_the_threshold_are_listed_with_their_sample_times(store, ctx, clock, fake_ng):
    obj, used = _array(store, ctx)
    start, _end = _bounds(ctx, TODAY)
    first = start * 1000
    values = [70, 79, 82, 85, 78, None, 81, 90, 75]
    _record(fake_ng, ctx, TODAY, 5, {first + index * 5 * MINUTE: value for index, value in enumerate(values)})

    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": used,
                                                 "period": TODAY, "detect": PASSED_80},
                    "when was SIM - 3par above 80 % today?")

    assert outcome.ok, outcome.to_json()
    data = store.read_result_data(ctx, outcome.answer.refs_out.result_ref)
    rows = data["events"]["rows"]
    assert [(row["start"], row["end"], row["minutes"]) for row in rows] == [
        (first + 10 * MINUTE, first + 15 * MINUTE, 10), (first + 30 * MINUTE, first + 35 * MINUTE, 10)]
    assert [row.get("before_text") for row in rows] == ["79 %", None]  # the sample before 81 is across a gap
    assert [row["peak_text"] for row in rows] == ["85 %", "90 %"]
    assert data["series"][0]["points"]  # the course is still stored for the chart

    message = _composed(store, ctx, clock, outcome.answer)
    [claim] = message["claims"]
    assert claim["count"] == 2
    assert claim["text"].startswith("2 stretches with Capacity Used at or above 80 % found for SIM - 3par today")
    assert "in XorMon's samples 5 minutes apart" in claim["text"] and "(10 minutes, peak 85 %)" in claim["text"]
    table = message["blocks"][0]
    assert table["type"] == "table" and len(table["config"]["rows_inline"]) == 2
    assert [one["label"] for one in table["config"]["columns"]] == ["Object", "Start", "End", "Duration", "Before",
                                                                     "After", "Peak"]


def test_a_jump_in_percent_lists_when_the_value_fell(store, ctx, clock, fake_ng):
    obj, used = _array(store, ctx)
    start, _end = _bounds(ctx, TODAY)
    first = start * 1000
    _record(fake_ng, ctx, TODAY, 5, {first: 60.0, first + 5 * MINUTE: 61.0, first + 10 * MINUTE: 20.0,
                                     first + 15 * MINUTE: 21.0})

    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": used,
                                                 "period": TODAY,
                                                 "detect": {"kind": "jump", "value": 50, "jump": "percent"}},
                    "when did it drop today?")

    assert outcome.ok, outcome.to_json()
    [claim] = _composed(store, ctx, clock, outcome.answer)["claims"]
    assert claim["count"] == 1
    assert "from 61 % at" in claim["text"] and "to 20 % at" in claim["text"]
    assert "(-41 percentage points)" in claim["text"]


def test_a_threshold_in_another_unit_of_the_same_ladder_is_converted_and_a_foreign_one_refused(
        store, ctx, clock, fake_ng):
    obj = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="3par-1", class_="storage", platform="3par",
                    kind="device", name="SIM - 3par", verified_by="search", verified_at=NOW, status="determined",
                    candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase="SIM - 3par"))
    store.put_object_ref(ctx, obj)
    used = MeasureRef(ref=store.allocate_ref(ctx, "m"), measure_kind="metric",
                      grain=Grain(class_="storage", platform="3par", kind="device"), key="capacity_used_percent",
                      unit="bytes", label="Used", shortcut="B", source="ng-metadata",
                      origin=MeasureOrigin(turn_seq=1, how="capabilities"))
    store.put_measure_ref(ctx, used)
    start, end = _bounds(ctx, TODAY)
    first = start * 1000
    gib = 2 ** 30
    fake_ng.add("POST", SERIES, body={"uuids": ["3par-1"], "metric": ["capacity_used_percent"], "start": start,
                                      "end": end, "overrideInterval": 5, "format": "json"},
                response={"metadata": {"start": start, "end": end},
                          "items": [{"item_id": "3par-1", "label": "SIM - 3par", "unit": "bytes",
                                     "timeseries": {_stamp(first): 400 * gib, _stamp(first + 5 * MINUTE): 600 * gib}}]})
    args = {"subject": {"object_ref": obj.ref}, "measure_ref": used.ref, "period": TODAY,
            "detect": {"kind": "threshold_cross", "op": "gt", "value": 500, "unit": "GiB"}}

    outcome = _read(store, ctx, clock, fake_ng, args, "when was it above 500 GiB today?")
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.summary["detect"]["found"] == 1
    refused = _read(store, ctx, clock, fake_ng, {**args, "detect": {**args["detect"], "unit": "%"}}, "x")
    assert refused.refusal_code == "malformed_request" and "detect.unit" in refused.refusal.message


def test_detect_with_a_stepped_period_is_refused_before_ng_is_asked(store, ctx, clock, fake_ng):
    obj, used = _array(store, ctx)
    outcome = _read(store, ctx, clock, fake_ng, {
        "subject": {"object_ref": obj}, "measure_ref": used, "detect": PASSED_80,
        "period": {"kind": "rolling", "rolling": "lastWeek", "step": {"every": "day", "values": "max"}}},
        "peak of each day")
    assert outcome.refusal_code == "malformed_request" and fake_ng.requests == []
    assert "leave period.step out" in outcome.refusal.message


def test_a_detect_without_its_threshold_is_refused_before_ng_is_asked(store, ctx, clock, fake_ng):
    obj, used = _array(store, ctx)
    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": used,
                                                 "period": TODAY, "detect": {"kind": "count_above", "value": 80}},
                    "how many times above 80 today")
    assert outcome.refusal_code == "malformed_request" and "needs op" in outcome.refusal.message
    assert fake_ng.requests == []


def test_counterexample_a_course_read_without_detect_is_unchanged(store, ctx, clock, fake_ng):
    obj, used = _array(store, ctx)
    _record(fake_ng, ctx, THREE_MONTHS, 60, _hourly_last_two_weeks(61.9))
    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": used,
                                                 "period": THREE_MONTHS}, "capacity used of SIM - 3par")
    assert outcome.ok and "detect" not in outcome.answer.summary
    assert "events" not in outcome.answer.extras["series"][0]
    assert "events" not in store.read_result_data(ctx, outcome.answer.refs_out.result_ref)
    [claim] = _composed(store, ctx, clock, outcome.answer, "value")["claims"]
    assert claim["kind"] == "value"


def test_a_czech_question_finds_the_same_events(store, ctx, clock, fake_ng):
    obj, used = _array(store, ctx)
    _record(fake_ng, ctx, THREE_MONTHS, 60, _hourly_last_two_weeks(83.0))
    outcome = _read(store, ctx, clock, fake_ng, {"subject": {"object_ref": obj}, "measure_ref": used,
                                                 "period": THREE_MONTHS, "detect": PASSED_80},
                    "je SIM - 3par pomalejší od chvíle, kdy překročilo 80 % zaplnění?")
    assert outcome.ok, outcome.to_json()
    [claim] = _composed(store, ctx, clock, outcome.answer)["claims"]
    assert claim["count"] == 1 and claim["text"].startswith("1 stretch with Capacity Used at or above 80 % found")


def test_detect_keeps_the_series_tool_small_in_the_first_request():
    import json

    from pyxbotagent.agent.prompt import offered_tools, tool_schemas
    from pyxbotagent.agent.runner import default_registry
    from pyxbotagent.core.tokens import estimate_tokens

    registry = default_registry()
    [tool] = [one for one in tool_schemas(registry, offered_tools(registry)) if one["name"] == "read_series"]
    detect = tool["parameters"]["properties"]["detect"]
    assert detect["properties"]["kind"]["enum"] == ["threshold_cross", "jump", "zero", "gap", "flatline",
                                                    "count_above", "longest_above"]
    assert estimate_tokens(json.dumps(detect)) <= 240
