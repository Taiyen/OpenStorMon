"""A period may name hours of each day: named days keep each day's hours whole, also past midnight; a period counted
back keeps what lies inside it; the period before keeps the same hours; day and night hours of the same days never
overlap; a read that takes whole days refuses hours rather than dropping them; a follow-up keeps the hours it read.
Beside it, 'per day' with a change per day is the rate's unit, not a step (power-os-1551, turn 766b2cb2)."""

from __future__ import annotations

import pytest

from pyxbotagent.core import period
from pyxbotagent.core.errors import Refusal
from pyxbotagent.core.period import TurnWindow, check_period_mismatch, compared_windows, period_label, same_period
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools.registry import REGISTRY
from tests.xbot_v6_daywindow.conftest import GIB, HOUR, NOW, YESTERDAY, at

ZONE = "Europe/Prague"
NIGHT = {"from": "22:00", "to": "06:00"}
EARLY = {"from": "02:00", "to": "04:00"}


def _window(asked, **more):
    return period.window_of(asked, timezone=ZONE, now_ms=NOW, hours=True, **more)


def test_named_days_keep_their_hours_whole_and_a_counted_period_what_lies_inside():
    early = _window({"kind": "calendar", "calendar": "yesterday", "hours": EARLY})
    assert (early.from_, early.to, early.label) == (at(YESTERDAY, 2), at(YESTERDAY, 4), "Wed 23 Sep from 02:00 to 04:00")
    # the night that starts yesterday ends this morning, though yesterday ends at midnight
    night = _window({"kind": "date", "date": "2026-09-23", "hours": NIGHT})
    assert (night.from_, night.to) == (at(YESTERDAY, 22), at(YESTERDAY, 22) + 8 * HOUR)
    assert night.label == "from Wed 23 Sep 22:00 to Thu 24 Sep 06:00"
    # 14 days counted back from 10:00: the first day's hours start at 10:00, the last day's end now
    days = _window({"kind": "rolling", "rolling": "lastDay", "count": 14, "hours": {"from": "08:00", "to": "18:00"}})
    spans = period.hour_spans(days)
    assert len(spans) == 15 and spans[0].partial and spans[-1].partial and not any(one.partial for one in spans[1:-1])
    assert spans[-1].to == NOW and days.label == "the last 14 days, only 08:00 to 18:00, each day"
    # a step of a day is each day's hours
    stepped = _window({"kind": "calendar", "calendar": "last_week", "hours": NIGHT,
                       "step": {"every": "day", "values": "max"}}, steps=True)
    assert [one.to - one.from_ for one in period.hour_spans(stepped)] == [8 * HOUR] * 7


def test_hours_not_come_yet_are_refused_and_a_whole_day_read_refuses_hours():
    with pytest.raises(Refusal) as refused:
        _window({"kind": "calendar", "calendar": "today", "hours": {"from": "22:00", "to": "23:00"}})
    assert refused.value.code == "period_mismatch" and "holds none of the hours" in refused.value.message
    with pytest.raises(Refusal) as refused:
        period.window_of({"kind": "calendar", "calendar": "yesterday", "hours": EARLY}, timezone=ZONE, now_ms=NOW)
    assert refused.value.code == "unsupported" and "02:00 to 04:00" in refused.value.message
    with pytest.raises(Refusal) as refused:
        period.window_of({"kind": "calendar", "calendar": "yesterday", "hours": {"from": "2:00", "to": "04:00"}},
                  timezone=ZONE, now_ms=NOW, hours=True)
    assert refused.value.code == "malformed_request"


def test_day_and_night_hours_of_the_same_days_are_compared_and_the_same_hours_overlap():
    days = {"kind": "rolling", "rolling": "lastDay", "count": 14}
    both = compared_windows({**days, "hours": {"from": "08:00", "to": "18:00"}},
                            {**days, "hours": {"from": "18:00", "to": "08:00"}}, timezone=ZONE, now_ms=NOW)
    assert "only 08:00 to 18:00" in both.reading and "only 18:00 to 08:00 the next day" in both.reading
    with pytest.raises(Refusal) as refused:
        compared_windows({**days, "hours": {"from": "08:00", "to": "18:00"}},
                         {**days, "hours": {"from": "12:00", "to": "20:00"}}, timezone=ZONE, now_ms=NOW)
    assert refused.value.detail["why"] == "overlap"
    # the day before keeps the same hours
    before = compared_windows({"kind": "calendar", "calendar": "yesterday", "hours": EARLY}, {"kind": "previous"},
                              timezone=ZONE, now_ms=NOW)
    assert (before.second.from_, before.second.to) == (at(YESTERDAY, 2) - 24 * HOUR, at(YESTERDAY, 4) - 24 * HOUR)


def test_a_follow_up_without_period_words_keeps_the_hours_it_read():
    standing = {"kind": "calendar", "calendar": "yesterday", "hours": EARLY}
    assert not same_period(standing, {"kind": "calendar", "calendar": "yesterday"})
    assert period_label(standing) == "yesterday, only 02:00 to 04:00, each day"
    window = TurnWindow("which database had the highest IO then?", standing=standing)
    window.check(standing)
    with pytest.raises(Refusal) as refused:
        window.check({"kind": "calendar", "calendar": "yesterday"})
    [offer] = refused.value.detail["offer"]
    assert (offer["calendar"], offer["hours"]) == ("yesterday", EARLY)


def test_the_days_of_a_night_are_the_days_it_starts_on():
    # 'yesterday' names Wed 23 Sep: its night runs into Thursday morning and is still yesterday's
    check_period_mismatch({"kind": "date", "date": "2026-09-23", "hours": NIGHT}, "write throughput of datadomain "
                          "yesterday night", timezone=ZONE, now_ms=NOW)
    with pytest.raises(Refusal) as refused:
        check_period_mismatch({"kind": "date", "date": "2026-09-22", "hours": NIGHT}, "write throughput of "
                              "datadomain yesterday night", timezone=ZONE, now_ms=NOW)
    assert refused.value.detail["why"] == "other_day"


GROWTH = "disk usage growth per day on HV-NODE01 over the last 7 days"


def test_growth_per_day_is_the_rate_of_a_change_not_a_step(estate, held, store, ctx, clock, fake_ng):
    server = held["object"]("hv-1")
    used = held["measure"]("windows", "server", "disk usage")
    week = {"kind": "rolling", "rolling": "lastWeek"}
    rate = {"subject": {"object_ref": server}, "measure_ref": used, "period": week,
            "compare_period": {"kind": "start_to_end"},
            "ordering": {"by": "change_per_day", "direction": "desc", "limit": 1}}
    tctx = tool_ctx(call=ctx, sentence=GROWTH, catalog=StaticCatalog(), clock=clock)

    out = REGISTRY.call("read_metrics", tctx, store, fake_ng, rate)

    assert out.refusal is None, out.refusal
    [row] = out.answer.rows
    assert abs(row["change_per_day"] - 2 * GIB) < 0.01 * GIB, row
    # the turn's own check lets the rate through, and still asks for a step from a read of one value
    TurnWindow(GROWTH).check(week, rate_per_day=True)
    with pytest.raises(Refusal) as refused:
        TurnWindow(GROWTH).check(week)
    assert refused.value.detail["why"] == "step_left_out"
    plain = REGISTRY.call("read_metrics", tctx, store, fake_ng,
                          {"subject": {"object_ref": server}, "measure_ref": used, "period": week, "values": "avg"})
    assert plain.refusal is not None and plain.refusal.detail["why"] == "step_left_out"
