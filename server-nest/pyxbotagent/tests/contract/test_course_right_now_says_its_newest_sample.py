from __future__ import annotations

import re
from typing import Any

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.sentences import moment
from pyxbotagent.core import schemas
from pyxbotagent.core.period import LATEST_LABEL, periods_said
from pyxbotagent.core.refs import Subject
from pyxbotagent.testing import StaticCatalog

FIVE_MINUTES_MS = 300_000
LATEST = {"kind": "latest"}
LAST_HOUR = {"kind": "rolling", "rolling": "lastHour"}


def _times(window, count: int, *, age_ms: int = 60_000) -> list[int]:
    # the newest sample is `age_ms` old, the others five minutes apart before it
    return [window.to - age_ms - (count - 1 - index) * FIVE_MINUTES_MS for index in range(count)]


def _course(world, values: list[float], *, period: dict[str, Any] = LATEST, age_ms: int = 60_000, measure=None,
            unit: str = "%"):
    measure = measure or world.metric(kind="esxi")
    host = world.obj("esxi-04", "esx-4", kind="esxi")
    window = world.window(period)
    points = [[at, value] for at, value in zip(_times(window, len(values), age_ms=age_ms), values)]
    result = world.result("read_series", {"series": [{"item_id": host.item_id, "object_ref": host.ref, "unit": unit,
                                                      "points": points}]},
                          shape="series", window=window, summary={"bucket_minutes": 5},
                          subject=Subject(object_refs=[host.ref], measure_refs=[measure.ref]))
    return host, measure, window, result, points


def _draft(host, measure, result, **row) -> dict[str, Any]:
    return {"kind": "value", "subject": {"object_refs": [host.ref], "selection_ref": None},
            "result_refs": [result.ref], "measure_ref": measure.ref, "row": {"object_ref": host.ref, **row}}


def _compose(world, sentence: str | None, *drafts: dict[str, Any]) -> dict[str, Any]:
    env = ComposeEnv(ctx=world.ctx, store=world.store, ng=world.ng, clock=world.clock, turn_seq=1,
                     catalog=StaticCatalog(), fresh_results=set(world.fresh), names=world.names(),
                     said=periods_said(sentence) if sentence is not None else None)
    message = build_message(compose_answer(list(drafts), env), thread_id=world.ctx.thread_id, turn_seq=1,
                            created_at=world.clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    return message


def test_a_course_read_for_right_now_says_its_newest_sample_and_when_above_the_chart(world):
    host, cpu, window, result, points = _course(world, [20.0, 61.0, 21.0])
    message = _compose(world, None, _draft(host, cpu, result))
    assert [block["type"] for block in message["blocks"]] == ["text", "timeseries"]
    [claim] = message["claims"]
    above, chart = message["blocks"]
    newest_at = points[-1][0]
    assert f"latest 21 % as of {moment(newest_at, window.timezone)}." in claim["text"]
    assert LATEST_LABEL in claim["text"] and above["config"]["markdown"] == claim["text"]
    # the hour only stands in for "now": its average and peak are not the answer
    assert "average" not in claim["text"] and "peak" not in claim["text"] and "peak" not in claim
    assert claim["values_mode"] == "last" and claim["at"] == newest_at
    assert claim["value"] == {"number": 21.0, "unit": "%", "text": "21 %"}
    assert claim["source"]["derived"] == {"operation": "last", "from_result": result.ref}
    assert not schemas.errors(claim, "claim#/$defs/Claim"), schemas.errors(claim, "claim#/$defs/Claim")
    # the chart keeps the hour it was read over, with its own footer
    assert [point[1] for point in chart["config"]["series"][0]["points_inline"]] == [20.0, 61.0, 21.0]
    assert chart["config"]["stats"]["last"]["number"] == 21.0
    assert not [badge for badge in chart["badges"] if badge["kind"] == "stale"]


def test_right_now_or_currently_in_the_words_is_said_as_the_newest_sample(world):
    for sentence in ("show graph of CPU of esxi-04 for right now", "What is the CPU of esxi-04 currently?",
                     "CPU of esxi-04 at the moment"):
        host, cpu, window, result, points = _course(world, [20.0, 61.0, 21.0])
        [claim] = _compose(world, sentence, _draft(host, cpu, result))["claims"]
        assert f"latest 21 % as of {moment(points[-1][0], window.timezone)}." in claim["text"], sentence
        assert "average" not in claim["text"] and "peak" not in claim, sentence


# a WAN link's traffic in NG's own bits per second; the newest sample is 55 537 509 b/s
WAN_SAMPLES = [141539762.0, 48000000.0, 55537509.0]


def test_wan_traffic_right_now_is_its_newest_sample_in_mbps_never_a_raw_count_of_bits(world):
    wan = world.metric("bits_data_in", label="WAN Data in", unit="bits_per_second", shortcut="b/s",
                       platform="fortigate", kind="physical")
    host, _wan, window, result, points = _course(world, WAN_SAMPLES, measure=wan, unit="b/s")
    message = _compose(world, "show graph wan data for now", _draft(host, wan, result))
    [claim] = message["claims"]
    assert f"latest 55.5 Mb/s as of {moment(points[-1][0], window.timezone)}." in claim["text"]
    assert "average" not in claim["text"] and "peak" not in claim["text"]
    assert claim["value"]["number"] == 55537509.0
    assert not re.search(r"\d{4,} b/s", message["blocks"][0]["config"]["markdown"])


def test_a_newest_sample_older_than_the_freshness_limit_is_marked_stale(world):
    host, cpu, _window, result, _points = _course(world, [20.0, 61.0, 21.0], age_ms=40 * 60_000)
    message = _compose(world, None, _draft(host, cpu, result))
    assert "latest 21 %" in message["claims"][0]["text"]
    assert any(badge["kind"] == "stale" for badge in message["blocks"][-1]["badges"])


def test_a_course_over_several_objects_right_now_lists_each_newest_sample_and_its_time(world):
    cpu = world.metric(kind="esxi")
    window = world.window(LATEST)
    times = _times(window, 3)
    hosts, series = [], []
    for index in range(3):
        host = world.obj(f"esxi-0{index}", f"esx-{index}", kind="esxi")
        hosts.append(host)
        # each host's newest sample is one step older than the one before, so each row says its own time
        own = times[:3 - index]
        series.append({"item_id": host.item_id, "object_ref": host.ref, "name": host.name, "platform": "vmware",
                       "kind": "esxi", "unit": "%", "points": [[at, 10.0 * (index + 1) + step]
                                                               for step, at in enumerate(own)]})
    result = world.result("read_series", {"series": series}, shape="series", window=window,
                          summary={"bucket_minutes": 5},
                          subject=Subject(object_refs=[host.ref for host in hosts], measure_refs=[cpu.ref]))
    message = _compose(world, "CPU of these hosts right now", *[_draft(host, cpu, result) for host in hosts])
    assert [block["type"] for block in message["blocks"]] == ["text", "table", "timeseries"]
    text, table, _chart = message["blocks"]
    # the objects are named, and right now is said alone: each row says when its sample was taken
    assert text["config"]["markdown"] == f"CPU usage of esxi-00, esxi-01 and esxi-02 {LATEST_LABEL}."
    config = table["config"]
    assert [column["key"] for column in config["columns"]] == ["subject", "latest", "when"]
    assert [column["label"] for column in config["columns"]] == ["Object", "Latest", "As of"]
    assert [row[1] for row in config["rows_inline"]] == [12.0, 21.0, 30.0]
    assert [row[2]["time"] for row in config["rows_inline"]] == [times[2], times[1], times[0]]
    assert all("average" not in claim["text"] and "peak" not in claim for claim in message["claims"])


def test_counterexample_the_last_hour_asked_as_a_window_keeps_its_average_and_peak(world):
    # the same length as the right-now stand-in, but a window the person asked for
    host, cpu, window, result, points = _course(world, [20.0, 61.0, 21.0], period=LAST_HOUR)
    [claim] = _compose(world, "Show CPU of esxi-04 over the last hour", _draft(host, cpu, result))["claims"]
    assert f"average 34 %, peak 61 % at {moment(points[1][0], window.timezone)}." in claim["text"]
    assert claim["values_mode"] == "avg" and claim["peak"]["value"]["number"] == 61.0


def test_counterexample_a_statistic_named_for_right_now_is_that_statistic(world):
    host, cpu, window, result, points = _course(world, [20.0, 61.0, 21.0])
    message = _compose(world, "What is the peak CPU of esxi-04 right now?", _draft(host, cpu, result))
    [claim] = message["claims"]
    assert claim["value"]["number"] == 61.0 and claim["at"] == points[1][0]
    assert "latest" not in claim["text"]
