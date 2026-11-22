"""Q09b keeps the request's window apart from resolution and unsuccessful reads."""

from types import SimpleNamespace

import pytest

from pyxbotagent.core.envelope import ToolAnswer, empty_meaning
from pyxbotagent.core.errors import Refusal
from pyxbotagent.core.period import TurnWindow, period_has_data, same_period

TODAY = {"kind": "calendar", "calendar": "today"}
YESTERDAY = {"kind": "calendar", "calendar": "yesterday"}
WEEK = {"kind": "calendar", "calendar": "last_week"}
DAILY = {"every": "day", "values": "max"}
HOURLY = {"every": "hour", "values": "max"}


def test_daily_graph_can_be_followed_by_one_number_for_the_same_window():
    turn = TurnWindow("And its total?", standing={**WEEK, "step": DAILY})
    turn.check(WEEK)
    assert turn.accepted(WEEK) is None
    assert turn.binds(WEEK)
    with pytest.raises(Refusal) as refused:
        turn.check(TODAY)
    assert "step" not in refused.value.detail["offer"][0]


def test_new_resolution_keeps_the_standing_window():
    turn = TurnWindow("Give the peak per hour", standing={**WEEK, "step": DAILY})
    turn.check({**WEEK, "step": HOURLY})
    with pytest.raises(Refusal) as refused:
        turn.check({**TODAY, "step": HOURLY})
    assert refused.value.detail["why"] == "standing"
    assert refused.value.detail["offer"][0]["step"] == HOURLY
    with pytest.raises(Refusal) as refused:
        turn.check({**WEEK, "step": DAILY})
    assert refused.value.detail["why"] == "other_step"


def test_new_resolution_alone_does_not_name_an_implicit_window():
    turn = TurnWindow("Give the peak per hour")
    period = {**WEEK, "step": HOURLY}
    assert turn.accepted(period) is not None
    with pytest.raises(Refusal) as refused:
        turn.check({**TODAY, "step": HOURLY})
    assert refused.value.detail["why"] == "this_turn"


@pytest.mark.parametrize("first", [TODAY, {"kind": "latest"}])
def test_empty_or_refused_implicit_read_does_not_bind_but_keeps_the_audit(first):
    turn = TurnWindow("CPU of app01?")
    note = turn.accepted(first, successful=False)
    assert note and turn.chosen is None and not turn.binds(first)
    assert len(turn.unnamed) == 1 and same_period(turn.unnamed[0], first)
    turn.check(YESTERDAY)
    turn.accepted(YESTERDAY)
    assert turn.binds(YESTERDAY)
    assert len(turn.unnamed) == 2
    with pytest.raises(Refusal):
        turn.check(TODAY)


@pytest.mark.parametrize("sentence, period", [
    ("CPU of app01 yesterday", YESTERDAY),
    ("CPU app01 včera", {**YESTERDAY, "words": "včera"}),
])
def test_explicit_empty_window_is_binding(sentence, period):
    turn = TurnWindow(sentence)
    turn.check(period)
    assert turn.accepted(period, successful=False) is None
    assert turn.binds(period)
    if "words" in period:
        with pytest.raises(Refusal):
            turn.check(TODAY)
    turn.check(YESTERDAY)


def test_two_successful_implicit_reads_cannot_change_the_window():
    turn = TurnWindow("CPU and memory of app01?")
    turn.accepted(TODAY)
    with pytest.raises(Refusal) as refused:
        turn.check(YESTERDAY)
    assert refused.value.detail["why"] == "this_turn"


@pytest.mark.parametrize("value, expected", [(None, False), (0, True), (25, True)])
def test_metric_null_is_empty_but_measured_zero_is_data(value, expected):
    answer = ToolAnswer(tool="read_metrics", rows=[{"value": value}])
    assert period_has_data(answer) is expected


@pytest.mark.parametrize("answer, expected", [
    (None, False),
    (ToolAnswer(tool="read_metrics"), False),
    (ToolAnswer(tool="read_metrics", summary={"objects": {"with_value": 0}}, rows=[{"value": None}]), False),
    (ToolAnswer(tool="read_metrics", summary={"objects": {"with_value": 1}}, rows=[{"value": 0}]), True),
    (ToolAnswer(tool="read_series", summary={"series": 1, "points": 0}), False),
    (ToolAnswer(tool="read_series", summary={"series": 1, "points": 7}), True),
    (ToolAnswer(tool="read_series", summary={"series": 1, "points": 7},
                empty=empty_meaning("read_series/objects")), False),
    (ToolAnswer(tool="alert_events", summary={"events": 0}, empty=empty_meaning("alert_events")), False),
    (ToolAnswer(tool="alert_events", summary={"events": 2, "count_only": True}), True),
])
def test_only_a_read_with_data_can_choose_a_window(answer, expected):
    assert period_has_data(answer) is expected


def test_result_identity_is_used_without_treating_empty_rows_as_data():
    result = SimpleNamespace(row_count=1, point_count=0, summary={}, empty=None)
    assert period_has_data(ToolAnswer(tool="logs"), result)
    result.empty = empty_meaning("read_metrics")
    assert not period_has_data(ToolAnswer(tool="read_metrics"), result)


# the sample clock is Thu 24 Sep 2026, 10:00 in Prague
PRAGUE = "Europe/Prague"
THIS_WEEK = {"kind": "calendar", "calendar": "this_week"}


def _now() -> int:
    from pyxbotagent.testing import SAMPLE_NOW_MS
    return SAMPLE_NOW_MS


def test_the_bound_day_written_as_a_date_is_read_and_said_as_used():
    # 4 Oct (container-cloud-0581): `date 2026-10-03` was refused while yesterday, midnight to midnight, stood
    turn = TurnWindow("and the memory?", standing=YESTERDAY)
    same_day = {"kind": "date", "date": "2026-09-23"}
    turn.check(same_day, timezone=PRAGUE, now_ms=_now())
    with pytest.raises(Refusal):
        turn.check(same_day)  # without the clock nothing is resolved, so the old law holds


def test_a_window_inside_the_one_the_turn_reads_is_read():
    # 4 Oct (storage-file-object-2048): the weekend refused after this week was read
    turn = TurnWindow("compare the ingest over the weekend days")
    turn.accepted(THIS_WEEK)
    turn.check(YESTERDAY, timezone=PRAGUE, now_ms=_now())
    assert turn.accepted(YESTERDAY) is not None  # the answer says the window it used


def test_counterexample_a_window_apart_from_the_one_the_turn_reads_is_still_refused():
    turn = TurnWindow("CPU and memory of app01?")
    turn.accepted(TODAY)
    with pytest.raises(Refusal) as refused:
        turn.check(YESTERDAY, timezone=PRAGUE, now_ms=_now())
    assert refused.value.detail["why"] == "this_turn"
