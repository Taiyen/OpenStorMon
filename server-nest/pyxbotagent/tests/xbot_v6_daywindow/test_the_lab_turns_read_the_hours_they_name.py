"""Lab turns that name some hours of each day, replayed with the call a period with hours makes (scripted model, real
tools): day hours against night hours over 14 days (storage-block-1967, turn 0634b65f refused a step per day and
answered nothing), 2 to 4 am yesterday and then the same hours last week (database-0862, turns 9b534385 and 440986ac
read whole days and were refused twice), and what spiked last night (container-cloud-0581, turn 66271699 ranked the
nodes over the whole of yesterday)."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.tools.measure import AGGREGATE_PATH, SERIES_PATH
from tests.xbot_v6_daywindow.conftest import HOUR, NOW, YESTERDAY, ZONE, answers, at, posted


def _compose(*claims: dict[str, Any]):
    def step(request: dict[str, Any]) -> dict[str, Any]:
        result = answers(request)[-1]["refs_out"]["result_ref"]
        return tool_calls(("compose_answer", {"claims": [{**one, "result_refs": [result]} for one in claims],
                                              "language": "en"}))
    return step


def _local_hour(ms: int) -> int:
    return datetime.fromtimestamp(ms / 1000, tz=ZONE).hour


def test_day_hours_are_compared_with_night_hours_over_fourteen_days(turn, held, fake_ng):
    array = held["object"]("unity-1")
    latency = held["measure"]("unity", "device", "latency")
    read = {"subject": {"object_ref": array}, "measure_ref": latency, "values": "avg",
            "period": {"kind": "rolling", "rolling": "lastDay", "count": 14, "hours": {"from": "08:00", "to": "18:00"}},
            "compare_period": {"kind": "rolling", "rolling": "lastDay", "count": 14,
                               "hours": {"from": "18:00", "to": "08:00"}}}

    message, model = turn("compare average latency of UNITY-480F-PROD01-57a7b317-unity-1 during 8 to 18 with the "
                          "night hours over the last 14 days",
                          [tool_calls(("read_metrics", read)),
                           _compose({"kind": "comparison", "row": {"object_ref": array}})])

    [read_answer] = [one for one in answers(model.requests[-1]) if one.get("tool") == "read_metrics"]
    assert "error" not in read_answer, read_answer
    calls = posted(fake_ng, AGGREGATE_PATH)
    # one call per stretch of hours, never one over the whole 14 days
    assert len(calls) == 15 + 14
    day = [one for one in calls if 8 <= _local_hour(one["start"]) < 18 and one["end"] - one["start"] <= 10 * HOUR]
    night = [one for one in calls if _local_hour(one["start"]) == 18 and one["end"] - one["start"] == 14 * HOUR]
    assert len(day) == 15 and len(night) == 14
    assert all("ordering" not in one and "windows" not in one for one in calls)
    [claim] = message["claims"]
    assert claim["kind"] == "comparison" and claim["verification"]["passed"], claim
    # the whole days would average 2.25 ms; the hours read 4 ms by day and 1 ms by night
    assert "4 ms" in claim["text"] and "1 ms" in claim["text"] and "2.25" not in claim["text"]
    assert "08:00 to 18:00" in claim["text"] or "08:00 to 18:00" in str(message["blocks"])


def test_two_to_four_am_yesterday_then_the_same_hours_last_week(turn, held, fake_ng):
    database = held["object"]("pg-inv")
    latency = held["measure"]("postgres", "db", "latency")
    hours = {"from": "02:00", "to": "04:00"}
    first = {"subject": {"object_ref": database}, "measure_ref": latency,
             "period": {"kind": "calendar", "calendar": "yesterday", "hours": hours}}

    message, _model = turn("latency of inventory yesterday between 2 and 4 am",
                           [tool_calls(("read_series", first)), _compose({"kind": "value"})])

    [series] = posted(fake_ng, SERIES_PATH)
    # the series door is asked for the two hours only, not for the whole day
    assert (series["start"], series["end"]) == (at(YESTERDAY, 2) // 1000, at(YESTERDAY, 4) // 1000)
    [claim] = message["claims"]
    assert claim["verification"]["passed"], claim
    assert "9 ms" in claim["text"] and "1.67" not in claim["text"]

    compare = {"subject": {"object_ref": database}, "measure_ref": latency, "values": "avg", "carried": True,
               "period": {"kind": "calendar", "calendar": "yesterday", "hours": hours},
               "compare_period": {"kind": "calendar", "calendar": "last_week", "hours": hours}}
    message, model = turn("was it worse than last week at that time?",
                          [tool_calls(("read_metrics", compare)),
                           _compose({"kind": "comparison", "row": {"object_ref": database}})])

    said = [one for one in answers(model.requests[-1]) if one.get("tool") == "read_metrics"]
    assert said and "error" not in said[0], said
    calls = posted(fake_ng, AGGREGATE_PATH)
    # yesterday's two hours and the same two hours of each day of last week
    assert len(calls) == 1 + 7 and all(one["end"] - one["start"] == 2 * HOUR for one in calls)
    [claim] = message["claims"]
    assert claim["kind"] == "comparison" and claim["verification"]["passed"], claim
    assert "9 ms" in claim["text"] and "3 ms" in claim["text"]


def test_what_spiked_last_night_ranks_the_night_hours_only(turn, held, fake_ng):
    cluster = held["object"]("ocp-1")
    cpu = held["measure"]("openshift", "node", "cpu")
    read = {"subject": {"scope": {"kind": "node", "container_ref": cluster}}, "measure_ref": cpu, "values": "max",
            "period": {"kind": "calendar", "calendar": "yesterday", "hours": {"from": "22:00", "to": "06:00"},
                       "words": "last nite"},
            "ordering": {"direction": "desc", "limit": 5}}

    message, _model = turn("wat spiked cpu on SIM - openshift last nite",
                           [tool_calls(("read_metrics", read)), _compose({"kind": "ranking", "top_n": 3})])

    [call] = posted(fake_ng, AGGREGATE_PATH)
    # the night from yesterday 22:00 to this morning 06:00, one stretch
    assert (call["start"], call["end"]) == (at(YESTERDAY, 22), at(YESTERDAY, 22) + 8 * HOUR)
    assert call["end"] <= NOW and "ordering" not in call
    [claim] = message["claims"]
    assert claim["kind"] == "ranking" and claim["verification"]["passed"], claim
    text = claim["text"]
    # worker-b's 99 % was at 14:00 yesterday, outside the night; worker-a's 95 % was at midnight
    assert text.index("worker-a.ocp.lab") < text.index("worker-c.ocp.lab") < text.index("worker-b.ocp.lab")
    assert "95" in text and "99" not in text


def test_a_series_of_some_hours_of_each_day_counts_only_those_hours_as_its_samples(turn, held, fake_ng):
    # storage-block-1967 (5 Oct, morning): every one of the 140 day hours was read and said as "data for only 140 of
    # the 322 hourly samples of the period asked"
    array = held["object"]("unity-1")
    latency = held["measure"]("unity", "device", "latency")
    read = {"subject": {"object_ref": array}, "measure_ref": latency,
            "period": {"kind": "rolling", "rolling": "lastDay", "count": 14, "hours": {"from": "08:00", "to": "18:00"}}}

    message, model = turn("compare average latency of UNITY-480F-PROD01-57a7b317-unity-1 during 8 to 18 with the "
                          "night hours over the last 14 days",
                          [tool_calls(("read_series", read)), _compose({"kind": "value", "row": {"object_ref": array}})])

    [read_answer] = [one for one in answers(model.requests[-1]) if one.get("tool") == "read_series"]
    assert "error" not in read_answer, read_answer
    said = " ".join(claim["text"] for claim in message["claims"])
    assert message["claims"] and "has data for only" not in said, said


def test_counterexample_a_stretch_shorter_than_the_spacing_still_expects_one_sample_and_a_missing_day_is_said():
    # review of 5 Oct: one hour a day at a daily spacing counted no expected sample, so two missing days went unsaid
    from pyxbotagent.compose.gaps import window_cover
    from pyxbotagent.core.period import StepSpan

    day = 24 * HOUR
    first = NOW - 14 * day
    spans = [StepSpan(from_=first + n * day + 8 * HOUR, to=first + n * day + 9 * HOUR, label=f"day {n}", partial=False)
             for n in range(14)]
    points = [[one.from_, 1.0] for n, one in enumerate(spans) if n not in (3, 9)]
    cover = window_cover(points, {"kind": "rolling", "from": first, "to": NOW}, 60, NOW, spans=spans)
    assert (cover.expected, cover.valued) == (14, 12), cover
