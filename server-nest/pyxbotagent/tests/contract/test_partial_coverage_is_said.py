"""Numbers over a window stand on the samples that have a value: when a real part of the window has none, the chart
says so beside the numbers; two objects with the very same samples are said to have them. Both are said from what
the claims read, never by asking NG, and the claims keep their own sentences."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.gaps import falls_short, window_cover
from pyxbotagent.compose.plain import program_words
from pyxbotagent.compose.sentences import moment
from pyxbotagent.core import schemas
from pyxbotagent.core.period import periods_said
from pyxbotagent.core.refs import Subject
from pyxbotagent.testing import StaticCatalog

MINUTE_MS = 60_000
FIVE_MINUTES_MS = 5 * MINUTE_MS
HOUR_MS = 60 * MINUTE_MS
LAST_HOUR = {"kind": "rolling", "rolling": "lastHour"}
LAST_DAY = {"kind": "rolling", "rolling": "lastDay"}
LAST_WEEK = {"kind": "rolling", "rolling": "lastWeek"}


def _series(world, objects: list[Any], values: list[list[float | None]], *, period: dict[str, Any],
            step_ms: int, measure):
    window = world.window(period)
    series = [{"item_id": obj.item_id, "object_ref": obj.ref, "unit": "%",
               "points": [[window.from_ + index * step_ms, value] for index, value in enumerate(own)]}
              for obj, own in zip(objects, values)]
    return window, world.result("read_series", {"series": series}, shape="series", window=window,
                                summary={"bucket_minutes": step_ms // MINUTE_MS},
                                subject=Subject(object_refs=[obj.ref for obj in objects],
                                                measure_refs=[measure.ref]))


def _value(obj, measure, result, **row: Any) -> dict[str, Any]:
    return {"kind": "value", "subject": {"object_refs": [obj.ref], "selection_ref": None},
            "result_refs": [result.ref], "measure_ref": measure.ref, "row": {"object_ref": obj.ref, **row}}


def _comparison(one, two, measure, refs: list[str]) -> dict[str, Any]:
    return {"kind": "comparison", "subject": {"object_refs": [one.ref, two.ref], "selection_ref": None},
            "result_refs": refs, "measure_ref": measure.ref, "row": {"object_ref": one.ref},
            "row_b": {"object_ref": two.ref}}


def _asked(world, sentence: str, *drafts: dict[str, Any]) -> dict[str, Any]:
    """Composed as the person's own words ask (a statistic they named is said alone)."""
    env = ComposeEnv(ctx=world.ctx, store=world.store, ng=world.ng, clock=world.clock, turn_seq=1,
                     catalog=StaticCatalog(), fresh_results=set(world.fresh), names=world.names(),
                     said=periods_said(sentence))
    message = build_message(compose_answer(list(drafts), env), thread_id=world.ctx.thread_id, turn_seq=1,
                            created_at=world.clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    assert world.ng.calls == []
    return message


def _notes(block: dict[str, Any]) -> list[str]:
    return [badge["text"] for badge in block["badges"]
            if badge["kind"] == "note" and "time zone" not in badge["text"]]


def _said(message: dict[str, Any]) -> list[str]:
    return [text for block in message["blocks"] for text in _notes(block)]


def _checks(message: dict[str, Any], rule: str) -> list[str]:
    return [line for claim in message["claims"] for line in claim["verification"]["checks"]
            if line.startswith(rule)]


def _plain(texts: list[str], names: list[str]) -> None:
    for text in texts:
        assert program_words(text, names) == [], text


def _week(values: dict[int, float], length: int = 168) -> list[float | None]:
    return [values.get(index) for index in range(length)]


# two stretches of a day each in a week read hourly, the newest hour not written yet
STRETCHES = {index: 10.0 + index % 7 for index in list(range(24, 48)) + list(range(143, 167))}


def test_an_hour_with_two_empty_samples_says_which_and_what_the_numbers_are_over(world):
    cpu = world.metric(kind="esxi")
    host = world.obj("esxi-04", "esx-4", kind="esxi")
    values = [20.0, 21.0, 22.0, 30.0, 25.0, None, 24.0, 26.0, 27.0, 23.0, 22.0, None]
    window, result = _series(world, [host], [values], period=LAST_HOUR, step_ms=FIVE_MINUTES_MS, measure=cpu)
    message = world.compose(_value(host, cpu, result))
    chart = message["blocks"][-1]
    assert chart["type"] == "timeseries"
    empty = [moment(window.from_ + index * FIVE_MINUTES_MS, window.timezone) for index in (5, 11)]
    day = empty[0].rsplit(" ", 1)[0]
    assert _notes(chart) == [f"esxi-04 has no value at 2 of the 12 samples taken every 5 minutes ({empty[0]} and "
                             f"{empty[1].removeprefix(day + ' ')}); the numbers here are over the other 10."]
    assert _checks(message, "R-COVERAGE") == ["R-COVERAGE: 10 of the 12 samples of esxi-04 in "
                                              f"{result.ref} have a value; said beside the answer"]
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and "no value" not in claim["text"]
    _plain(_notes(chart), ["esxi-04"])


def test_counterexample_only_the_newest_sample_not_written_yet_is_said_nothing(world):
    cpu = world.metric(kind="esxi")
    host = world.obj("esxi-04", "esx-4", kind="esxi")
    values = [20.0, 21.0, 22.0, 30.0, 25.0, 23.0, 24.0, 26.0, 27.0, 23.0, 22.0, None]
    _window, result = _series(world, [host], [values], period=LAST_HOUR, step_ms=FIVE_MINUTES_MS, measure=cpu)
    message = world.compose(_value(host, cpu, result))
    assert _said(message) == [] and _checks(message, "R-COVERAGE") == []


def test_a_week_compared_over_two_days_of_data_names_both_and_their_same_samples(world):
    cpu = world.metric(platform="nutanix")
    one, two = world.obj("app01", "vm-1", platform="nutanix"), world.obj("app02", "vm-2", platform="nutanix")
    window, result = _series(world, [one, two], [_week(STRETCHES), _week(STRETCHES)], period=LAST_WEEK,
                             step_ms=HOUR_MS, measure=cpu)
    message = world.compose(_comparison(one, two, cpu, [result.ref]))
    [claim] = message["claims"]
    assert claim["kind"] == "comparison" and claim["verification"]["passed"]
    [block] = [block for block in message["blocks"] if block["type"] == "comparison"]
    first = moment(window.from_ + 24 * HOUR_MS, window.timezone)
    last = moment(window.from_ + 166 * HOUR_MS, window.timezone)
    assert _notes(block) == [
        f"app01 and app02 have data for only 48 of the 168 hourly samples of the period asked (between {first} and "
        f"{last}); the numbers here are over those only.",
        "app01 and app02 have exactly the same value at every one of their 48 samples."]
    assert len(_checks(message, "R-COVERAGE")) == 2 and len(_checks(message, "R-SAME-SAMPLES")) == 1
    _plain(_notes(block), ["app01", "app02"])


@pytest.mark.parametrize("second", [
    pytest.param({index: value + 1 for index, value in STRETCHES.items()}, id="different values"),
    pytest.param({index: 0.0 for index in STRETCHES}, id="flat zero on both sides"),
])
def test_counterexample_samples_that_differ_or_stay_flat_are_not_said_the_same(world, second):
    cpu = world.metric(platform="nutanix")
    one, two = world.obj("app01", "vm-1", platform="nutanix"), world.obj("app02", "vm-2", platform="nutanix")
    first = STRETCHES if second[24] != 0.0 else second
    _window, result = _series(world, [one, two], [_week(first), _week(second)], period=LAST_WEEK, step_ms=HOUR_MS,
                              measure=cpu)
    message = world.compose(_comparison(one, two, cpu, [result.ref]))
    assert _checks(message, "R-SAME-SAMPLES") == []
    notes = _said(message)
    # the gaps are the same on both sides, so one sentence names both
    assert len(notes) == 1 and notes[0].startswith("app01 and app02 have data for only 48 of the 168 hourly samples")


def test_counterexample_one_object_in_two_weeks_is_never_its_own_twin_and_each_week_is_named(world):
    cpu = world.metric()
    one = world.obj("pve001", "vm-1")
    refs, labels = [], []
    for period in ({"kind": "calendar", "calendar": "last_week"}, LAST_WEEK):
        window, result = _series(world, [one], [_week(STRETCHES)], period=period, step_ms=HOUR_MS, measure=cpu)
        refs.append(result.ref)
        labels.append(window.label)
    draft = {"kind": "comparison", "subject": {"object_refs": [one.ref], "selection_ref": None},
             "result_refs": refs, "measure_ref": cpu.ref, "row": {"object_ref": one.ref}}
    message = world.compose(draft)
    assert message["claims"][0]["verification"]["passed"], message["claims"][0]["text"]
    assert _checks(message, "R-SAME-SAMPLES") == []
    notes = _said(message)
    assert len(notes) == 2 and all(f"of {label} (" in " ".join(notes) for label in labels), notes


def test_data_that_starts_late_says_from_when(world):
    io = world.metric("io_rate", label="IO", unit="IOPS", shortcut="IOPS", platform="3par", kind="pool")
    pool = world.obj("pool1", "pool-1", platform="3par", kind="pool", class_="storage")
    window, result = _series(world, [pool], [_week({index: 400.0 + index for index in range(138, 168)})],
                             period=LAST_WEEK, step_ms=HOUR_MS, measure=io)
    message = world.compose(_value(pool, io, result))
    start = moment(window.from_ + 138 * HOUR_MS, window.timezone)
    said = (f"pool1 has data only from {start} (30 of the 168 hourly samples of the period asked); the numbers here "
            "are over that part only.")
    # so little data is said in the sentence above the chart, not beside it
    [claim] = message["claims"]
    assert claim["text"].endswith(" " + said) and _said(message) == []
    _plain([claim["text"]], ["pool1"])


def test_two_courses_of_one_read_with_the_same_gaps_get_one_sentence_on_their_chart(world):
    cpu = world.metric()
    web1, web2 = world.obj("web01", "vm-11"), world.obj("web02", "vm-12")
    # a day read hourly, six hours in the middle without data on both
    first = [None if 8 <= index < 14 else 30.0 + index for index in range(24)]
    second = [None if 8 <= index < 14 else 50.0 - index for index in range(24)]
    window, result = _series(world, [web1, web2], [first, second], period=LAST_DAY, step_ms=HOUR_MS, measure=cpu)
    message = world.compose(_value(web1, cpu, result), _value(web2, cpu, result))
    charts = [block for block in message["blocks"] if block["type"] == "timeseries"]
    assert len(charts) == 1
    begin, end = (moment(window.from_ + index * HOUR_MS, window.timezone) for index in (0, 23))
    assert _said(message) == [f"web01 and web02 have data for only 18 of the 24 hourly samples of the period asked "
                              f"(between {begin} and {end.rsplit(' ', 1)[1] if end[:6] == begin[:6] else end}); "
                              "the numbers here are over those only."]
    assert _notes(charts[0]) == _said(message)
    assert len(_checks(message, "R-COVERAGE")) == 2 and _checks(message, "R-SAME-SAMPLES") == []


def test_a_named_average_over_a_partial_course_still_says_what_it_stands_on(world):
    cpu = world.metric(platform="sanbrcd", kind="port")
    port = world.obj("port07", "port-7", platform="sanbrcd", kind="port", class_="san")
    values = [5.0, None, 7.0, 8.0, None, 6.0, 5.0, None, 9.0, 4.0, 6.0, 5.0]
    window, result = _series(world, [port], [values], period=LAST_HOUR, step_ms=FIVE_MINUTES_MS, measure=cpu)
    # the person named the average: it leads, with the peak beside it, in a sentence above the card that also
    # says what the numbers stand on
    message = _asked(world, "What was the average usage of port07 in the last hour?", _value(port, cpu, result))
    [claim] = message["claims"]
    assert claim["values_mode"] == "avg" and "average" in claim["text"], claim["text"]
    assert "port07 has no value at 3 of the 12 samples taken every 5 minutes" in claim["text"]
    assert claim["text"].endswith("the numbers here are over the other 9.") and _said(message) == []
    # the newest sample asked for stands on one sample, not the window
    latest = _asked(world, "What is the usage of port07 right now?", _value(port, cpu, result, pick="last"))
    assert _said(latest) == [] and _checks(latest, "R-COVERAGE") == []


def test_a_device_sampling_coarser_than_asked_has_no_gaps(world):
    window = world.window(LAST_HOUR).to_json()
    # a 15-minute device on a 5-minute grid: the empty points between its samples are not missing samples
    points = [[window["from"] + index * FIVE_MINUTES_MS, 10.0 if index % 3 == 0 else None] for index in range(12)]
    cover = window_cover(points, window, 5, window["to"])
    assert cover is not None and cover.spacing_ms == 15 * MINUTE_MS and not falls_short(cover)
    assert window_cover(points, {**window, "kind": "latest"}, 5, window["to"]) is None
