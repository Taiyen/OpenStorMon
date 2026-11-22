"""A comparison over a course is of the statistic the person named, the newest sample when they asked for now,
else of the window's averages - and its sentence says which, never a bare number per side."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.period import periods_said
from pyxbotagent.core.refs import Subject
from pyxbotagent.testing import StaticCatalog
from pyxbotagent.tools.sets import DERIVED_OPERATION

FIVE_MINUTES = 5
HOURLY = 60
LAST_WEEK = {"kind": "rolling", "rolling": "lastWeek"}
Z1 = "Compare CPU utilization on pve001 vs pve002 over the last week"
FIRST, SECOND = [10.0, 30.0, 16.0], [20.0, 12.0, 17.0]


def _courses(world, *, period: dict[str, Any] | None = None, minutes: int = FIVE_MINUTES):
    cpu = world.metric()
    one, two = world.obj("pve001", "vm-1"), world.obj("pve002", "vm-2")
    window = world.window(period) if period else world.window()
    series = [{"item_id": obj.item_id, "object_ref": obj.ref, "unit": "%",
               "points": [[window.from_ + index * minutes * 60_000, value] for index, value in enumerate(values)]}
              for obj, values in ((one, FIRST), (two, SECOND))]
    result = world.result("read_series", {"series": series}, shape="series", window=window,
                          summary={"bucket_minutes": minutes},
                          subject=Subject(object_refs=[one.ref, two.ref], measure_refs=[cpu.ref]))
    return one, two, cpu, result


def _draft(one, two, cpu, result_refs: list[str], **row: Any) -> dict[str, Any]:
    return {"kind": "comparison", "subject": {"object_refs": [one.ref, two.ref], "selection_ref": None},
            "result_refs": result_refs, "measure_ref": cpu.ref,
            "row": {"object_ref": one.ref, **row}, "row_b": {"object_ref": two.ref, **row}}


def _claim(world, sentence: str | None, draft: dict[str, Any]) -> dict[str, Any]:
    env = ComposeEnv(ctx=world.ctx, store=world.store, ng=world.ng, clock=world.clock, turn_seq=1,
                     catalog=StaticCatalog(), fresh_results=set(world.fresh), names=world.names(),
                     said=periods_said(sentence) if sentence is not None else None)
    message = build_message(compose_answer([draft], env), thread_id=world.ctx.thread_id, turn_seq=1,
                            created_at=world.clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    [claim] = message["claims"]
    assert claim["kind"] == "comparison" and claim["verification"]["passed"], claim["text"]
    return claim


def _numbers(claim: dict[str, Any]) -> list[float]:
    return [side["value"]["number"] for side in claim["sides"]]


def test_a_week_compared_with_no_statistic_named_is_of_the_window_averages(world):
    one, two, cpu, result = _courses(world, period=LAST_WEEK, minutes=HOURLY)
    claim = _claim(world, Z1, _draft(one, two, cpu, [result.ref]))
    assert _numbers(claim) == pytest.approx([sum(FIRST) / 3, sum(SECOND) / 3])
    assert claim["values_mode"] == "avg"
    assert "pve001 average " in claim["text"] and "pve002 average " in claim["text"], claim["text"]


def test_a_latest_pick_the_words_do_not_ask_for_is_read_as_the_average(world):
    one, two, cpu, result = _courses(world, period=LAST_WEEK, minutes=HOURLY)
    claim = _claim(world, Z1, _draft(one, two, cpu, [result.ref], pick="last"))
    assert _numbers(claim) == pytest.approx([sum(FIRST) / 3, sum(SECOND) / 3])
    assert "latest" not in claim["text"] and "average" in claim["text"]


def test_counterexample_the_newest_sample_asked_for_is_the_latest_of_both(world):
    one, two, cpu, result = _courses(world)
    claim = _claim(world, "Compare the current CPU of pve001 and pve002", _draft(one, two, cpu, [result.ref]))
    assert _numbers(claim) == [FIRST[-1], SECOND[-1]] and claim["values_mode"] == "last"
    assert "pve001 latest " in claim["text"] and "pve002 latest " in claim["text"], claim["text"]


def test_the_peak_named_is_the_highest_sample_of_both(world):
    one, two, cpu, result = _courses(world)
    claim = _claim(world, "Compare the peak CPU of pve001 and pve002 today", _draft(one, two, cpu, [result.ref]))
    assert _numbers(claim) == [max(FIRST), max(SECOND)] and claim["values_mode"] == "max"
    assert "pve001 maximum " in claim["text"] and "pve002 maximum " in claim["text"], claim["text"]


def test_the_peak_of_hourly_averages_is_said_as_the_highest_hourly_average(world):
    one, two, cpu, result = _courses(world, period=LAST_WEEK, minutes=HOURLY)
    claim = _claim(world, "Compare the peak CPU of pve001 and pve002 over the last week",
                   _draft(one, two, cpu, [result.ref]))
    assert _numbers(claim) == [max(FIRST), max(SECOND)]
    assert claim["text"].count("highest hourly average") == 2, claim["text"]


def test_without_the_persons_words_a_side_with_no_pick_is_the_average_and_a_pick_stands(world):
    one, two, cpu, result = _courses(world)
    claim = _claim(world, None, _draft(one, two, cpu, [result.ref]))
    assert _numbers(claim) == pytest.approx([sum(FIRST) / 3, sum(SECOND) / 3])
    assert "average" in claim["text"]
    claim = _claim(world, None, _draft(one, two, cpu, [result.ref], pick="max"))
    assert _numbers(claim) == [max(FIRST), max(SECOND)] and "maximum" in claim["text"]


def _average_pick(world, obj, cpu, source, index: int, value: float) -> Any:
    # shaped as pick_from_result stores an average: one row with no sample time, and the source it came from
    record = {"rule": "avg", "item_id": obj.item_id, "object_ref": obj.ref, "unit": "%", "series_index": index,
              "value": value, "row": {"item_id": obj.item_id, "object_ref": obj.ref, "unit": "%"}}
    return world.result("pick_from_result", {"rows": [record]}, shape="value", window=source.window, rows=1,
                        values_mode="avg", args={"result_ref": source.ref, "rule": "avg", "series_index": index},
                        summary={"derived": {"operation": DERIVED_OPERATION["avg"], "from_result": source.ref},
                                 "rule": "avg", "measure_ref": cpu.ref, "measure_refs": [cpu.ref]},
                        subject=Subject(object_refs=[obj.ref], measure_refs=[cpu.ref]))


def test_an_average_picked_with_the_tool_is_said_as_the_average_without_a_time(world):
    one, _two, cpu, result = _courses(world)
    mean = _average_pick(world, one, cpu, result, 0, sum(FIRST) / 3)
    env = ComposeEnv(ctx=world.ctx, store=world.store, ng=world.ng, clock=world.clock, turn_seq=1,
                     catalog=StaticCatalog(), fresh_results=set(world.fresh), names=world.names(),
                     said=periods_said("What was the average CPU of pve001 today?"))
    draft = {"kind": "value", "subject": {"object_refs": [one.ref], "selection_ref": None},
             "result_refs": [mean.ref], "measure_ref": cpu.ref, "row": {"object_ref": one.ref}}
    message = build_message(compose_answer([draft], env), thread_id=world.ctx.thread_id, turn_seq=1,
                            created_at=world.clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    [claim] = message["claims"]
    assert claim["verification"]["passed"], claim
    assert claim["value"]["number"] == pytest.approx(sum(FIRST) / 3) and claim["at"] is None
    assert claim["values_mode"] == "avg" and ": average " in claim["text"], claim["text"]
    assert claim["source"]["derived"] == {"operation": "mean", "from_result": result.ref}


def test_one_object_in_two_read_weeks_is_compared_by_the_average_of_each(world):
    cpu = world.metric()
    one = world.obj("pve001", "vm-1")
    courses = []
    for period, values in (({"kind": "calendar", "calendar": "last_week"}, FIRST),
                           ({"kind": "calendar", "calendar": "this_week"}, SECOND)):
        window = world.window(period)
        points = [[window.from_ + index * HOURLY * 60_000, value] for index, value in enumerate(values)]
        courses.append(world.result("read_series", {"series": [{"item_id": one.item_id, "object_ref": one.ref,
                                                                "unit": "%", "points": points}]},
                                    shape="series", window=window, summary={"bucket_minutes": HOURLY},
                                    subject=Subject(object_refs=[one.ref], measure_refs=[cpu.ref])))
    sentence = "Compare CPU of pve001 last week and this week"
    draft = {"kind": "comparison", "subject": {"object_refs": [one.ref], "selection_ref": None},
             "measure_ref": cpu.ref, "row": {"object_ref": one.ref}}
    claim = _claim(world, sentence, {**draft, "result_refs": [course.ref for course in courses]})
    assert _numbers(claim) == pytest.approx([sum(FIRST) / 3, sum(SECOND) / 3])
    assert claim["text"].count(" average ") == 2, claim["text"]
    claim = _claim(world, sentence, {**draft, "result_refs": [course.ref for course in courses],
                                     "row": {"object_ref": one.ref, "pick": "newest"}})
    assert _numbers(claim) == pytest.approx([sum(FIRST) / 3, sum(SECOND) / 3])
    assert "latest" not in claim["text"], claim["text"]


def test_counterexample_an_average_picked_that_the_words_do_not_name_is_read_as_its_course(world):
    one, _two, cpu, result = _courses(world)
    mean = _average_pick(world, one, cpu, result, 0, sum(FIRST) / 3)
    env = ComposeEnv(ctx=world.ctx, store=world.store, ng=world.ng, clock=world.clock, turn_seq=1,
                     catalog=StaticCatalog(), fresh_results=set(world.fresh), names=world.names(),
                     said=periods_said("Show CPU of pve001 today"))
    draft = {"kind": "value", "subject": {"object_refs": [one.ref], "selection_ref": None},
             "result_refs": [mean.ref], "measure_ref": cpu.ref, "row": {"object_ref": one.ref}}
    message = build_message(compose_answer([draft], env), thread_id=world.ctx.thread_id, turn_seq=1,
                            created_at=world.clock(), trace=[], usage=None, turn_ms=0)
    assert [block["type"] for block in message["blocks"]] == ["text", "timeseries"]
    [claim] = message["claims"]
    assert "average" in claim["text"] and "peak 30 %" in claim["text"], claim["text"]
    assert claim["source"]["result_refs"] == [result.ref]
