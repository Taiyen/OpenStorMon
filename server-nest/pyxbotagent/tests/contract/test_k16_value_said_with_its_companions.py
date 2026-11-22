"""K16: one statistic of a window the person names leads, and the numbers NG's samples hold beside it follow in the
same sentence, which stands above the value card: the peak and its time beside an average, the average beside a
peak. Points that each hold an hour's average are said as the highest hourly average, never as a moment; a course
that never moved says so. What the samples beside a value stand on is said like a course's. Every name is made up."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.sentences import moment, step_when
from pyxbotagent.core import schemas
from pyxbotagent.core.period import periods_said
from pyxbotagent.core.refs import Subject
from pyxbotagent.testing import StaticCatalog

HOUR_MS = 3_600_000
FIVE_MINUTES_MS = 300_000
LAST_WEEK = {"kind": "calendar", "calendar": "last_week"}
YESTERDAY = {"kind": "calendar", "calendar": "yesterday"}

CASES = [dict(key="cpu_usage_proc", label="Usage", unit="percent", shortcut="%", platform="vmware", kind="vm",
              class_="virtualization", name="app01", said="%"),
         dict(key="io_rate", label="IO", unit="IOPS", shortcut="IOPS", platform="3par", kind="pool",
              class_="storage", name="pool7", said="IOPS")]


def _said(world, sentence: str, draft: dict[str, Any]) -> dict[str, Any]:
    env = ComposeEnv(ctx=world.ctx, store=world.store, ng=world.ng, clock=world.clock, turn_seq=1,
                     catalog=StaticCatalog(), fresh_results=set(world.fresh), names=world.names(),
                     said=periods_said(sentence))
    message = build_message(compose_answer([draft], env), thread_id=world.ctx.thread_id, turn_seq=1,
                            created_at=world.clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    return message


def _setup(world, case: dict[str, Any]):
    metric = world.metric(case["key"], label=case["label"], unit=case["unit"], shortcut=case["shortcut"],
                          platform=case["platform"], kind=case["kind"])
    obj = world.obj(case["name"], f"id-{case['name']}", platform=case["platform"], kind=case["kind"],
                    class_=case["class_"])
    return metric, obj


def _hourly(world, obj, metric, values: list[float | None]):
    window = world.window(LAST_WEEK)
    points = [[window.from_ + index * HOUR_MS, value] for index, value in enumerate(values)]
    return window, world.result("read_series", {"series": [{"item_id": obj.item_id, "object_ref": obj.ref,
                                                            "unit": metric.shortcut, "points": points}]},
                                shape="series", window=window, summary={"bucket_minutes": 60},
                                subject=Subject(object_refs=[obj.ref], measure_refs=[metric.ref]))


def _draft(obj, metric, result) -> dict[str, Any]:
    return {"kind": "value", "subject": {"object_refs": [obj.ref], "selection_ref": None},
            "result_refs": [result.ref], "measure_ref": metric.ref, "row": {"object_ref": obj.ref}}


@pytest.mark.parametrize("case", CASES)
def test_an_average_named_over_hourly_points_says_the_highest_hourly_average_beside_it(world, case):
    metric, obj = _setup(world, case)
    values = [30.0 + index % 5 for index in range(168)]
    values[50] = 75.0
    window, result = _hourly(world, obj, metric, values)

    message = _said(world, f"What was the average {case['label']} of {case['name']} last week?",
                    _draft(obj, metric, result))

    [claim] = message["claims"]
    assert [block["type"] for block in message["blocks"]] == ["text", "value"]
    when = step_when("hour", window.from_ + 50 * HOUR_MS, window.timezone)
    assert f", highest hourly average 75 {case['said']} {when}." in claim["text"]
    assert " peak " not in claim["text"]
    [beside] = claim["beside"]
    assert beside["what"] == "peak" and beside["of_step"] == "hour" and beside["at"] == window.from_ + 50 * HOUR_MS
    assert not schemas.errors(claim, "claim#/$defs/Claim"), schemas.errors(claim, "claim#/$defs/Claim")


@pytest.mark.parametrize("case", CASES)
def test_a_course_that_never_moved_is_said_the_same_at_every_sample_never_with_a_peak(world, case):
    metric, obj = _setup(world, case)
    _window, result = _hourly(world, obj, metric, [3.0] * 168)

    message = _said(world, f"What was the average {case['label']} of {case['name']} last week?",
                    _draft(obj, metric, result))

    [claim] = message["claims"]
    assert claim["text"].endswith(f": average 3 {case['said']}, the same at every sample.")
    assert "beside" not in claim and "peak" not in claim["text"]


def _metrics_read(world, obj, metric, values: list[float | None], headline: float, beside: dict[str, Any]):
    """A read_metrics result as the tool stores a named average with the samples beside it."""
    window = world.window(YESTERDAY)
    points = [[window.from_ + index * FIVE_MINUTES_MS, value] for index, value in enumerate(values)]
    row = {"item_id": obj.item_id, "object_ref": obj.ref, "name": obj.name, "platform": obj.platform,
           "kind": obj.kind, "unit": metric.shortcut, "value": headline, "text": f"{headline} {metric.shortcut}",
           "beside": beside}
    return window, world.result("read_metrics", {"rows": [row], "beside_series": [
        {"item_id": obj.item_id, "object_ref": obj.ref, "unit": metric.shortcut, "points": points}],
        "beside_minutes": 5}, window=window, values_mode="avg", rows=1,
        subject=Subject(object_refs=[obj.ref], measure_refs=[metric.ref]))


@pytest.mark.parametrize("case", CASES)
def test_a_read_value_with_samples_missing_says_what_it_stands_on_beside_its_sentence(world, case):
    metric, obj = _setup(world, case)
    # 250 of 288 samples hold a value: short enough to say, not so short that it leads the sentence
    values: list[float | None] = [None if index % 8 == 3 else 20.0 + index % 4 for index in range(288)]
    values[100] = 60.0
    window = world.window(YESTERDAY)
    at = window.from_ + 100 * FIVE_MINUTES_MS
    beside = {"average": 21.5, "peak": 60.0, "peak_at": at, "low": 20.0, "sample_minutes": 5,
              "samples": {"valued": 252, "expected": 288}}
    _window, result = _metrics_read(world, obj, metric, values, 21.4, beside)

    message = _said(world, f"What was the average {case['label']} of {case['name']} yesterday?",
                    _draft(obj, metric, result))

    [claim] = message["claims"]
    assert f"average 21.4 {case['said']}, peak 60 {case['said']} at {moment(at, window.timezone)}." in claim["text"]
    notes = [badge["text"] for block in message["blocks"] for badge in block["badges"] if badge["kind"] == "note"]
    assert [one for one in notes if one.startswith(f"{case['name']} has data for only 252 of the 288 samples taken "
                                                   "every 5 minutes")]
    assert any(line.startswith("R-COVERAGE") for line in claim["verification"]["checks"])


def test_counterexample_a_value_read_without_samples_beside_it_stays_a_card_without_a_sentence(world):
    metric, obj = _setup(world, CASES[0])
    window = world.window(YESTERDAY)
    row = {"item_id": obj.item_id, "object_ref": obj.ref, "name": obj.name, "platform": obj.platform,
           "kind": obj.kind, "unit": "%", "value": 21.4, "text": "21.4 %"}
    result = world.result("read_metrics", {"rows": [row]}, window=window, values_mode="avg", rows=1,
                          subject=Subject(object_refs=[obj.ref], measure_refs=[metric.ref]))

    message = _said(world, "What was the average Usage of app01 yesterday?", _draft(obj, metric, result))

    assert [block["type"] for block in message["blocks"]] == ["value"]
    assert "beside" not in message["claims"][0]
