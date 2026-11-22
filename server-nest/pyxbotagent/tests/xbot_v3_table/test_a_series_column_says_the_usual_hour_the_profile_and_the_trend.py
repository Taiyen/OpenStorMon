"""A table can add columns computed from each object's samples: the latest value against the same hour of the days
before it, the profile by hour of the day, and the trend by least squares to a threshold. Too few samples give no
number and say why; an empty sample is never 0."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, compose_answer
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog
from pyxbotagent.tools.series_stats import hour_profile, same_hour, trend

from .conftest import LAST_WEEK, WEEK_START, Estate

HOUR = 3_600_000
DAY = 24 * HOUR


def _hourly(start: int, hours: int, value) -> list[list[Any]]:
    return [[start + at * HOUR, value(start + at * HOUR)] for at in range(hours)]


def _hour_utc(at: int) -> int:
    return datetime.fromtimestamp(at / 1000, tz=timezone.utc).hour


# ---- the computations


def test_the_profile_finds_the_busy_hour_of_every_day_and_needs_three_days():
    start = int(datetime(2026, 9, 17, tzinfo=timezone.utc).timestamp() * 1000)
    points = _hourly(start, 24 * 5, lambda at: 700.0 if _hour_utc(at) == 9 else 100.0 + _hour_utc(at))
    got = hour_profile(points, "UTC")
    assert got["busiest_hour"] == 9 and got["busiest"] == 700.0
    assert got["quietest_hour"] == 0 and got["days"] == 5
    assert (got["peak_days"], got["peak_of"], got["peak_hour"]) == (5, 5, 9)
    short = hour_profile(points[:48], "UTC")
    assert "why" in short and "2 days" in short["why"]


def test_the_profile_counts_in_the_persons_zone():
    start = int(datetime(2026, 9, 17, tzinfo=timezone.utc).timestamp() * 1000)
    points = _hourly(start, 24 * 4, lambda at: 700.0 if _hour_utc(at) == 7 else 100.0)
    assert hour_profile(points, "Europe/Prague")["busiest_hour"] == 9


def test_the_latest_is_judged_against_the_same_hour_of_the_days_before():
    start = int(datetime(2026, 9, 17, tzinfo=timezone.utc).timestamp() * 1000)
    points = _hourly(start, 24 * 6 + 11, lambda at: 30.0 + (_hour_utc(at) == 10) * (at - start) / DAY)
    points[-1][1] = 90.0  # the newest sample, at 10:00 of the seventh day
    got = same_hour(points, "UTC")
    assert got["hour"] == 10 and got["days"] == 6
    assert got["usual"] == pytest.approx(30 + sum(range(6)) / 6 + 10 / 24)
    assert got["verdict"] == "above the usual range" and got["deviation_percent"] > 100
    points[-1][1] = got["usual"]
    assert same_hour(points, "UTC")["verdict"] == "within the usual range"


def test_too_few_earlier_days_or_a_zero_usual_level_give_no_number():
    start = int(datetime(2026, 9, 21, tzinfo=timezone.utc).timestamp() * 1000)
    points = _hourly(start, 24 * 2 + 11, lambda at: 5.0)
    got = same_hour(points, "UTC")
    assert "why" in got and "2 earlier days" in got["why"] and got["now"] == 5.0
    zero = same_hour(_hourly(start - 3 * DAY, 24 * 5 + 11, lambda at: 0.0 if _hour_utc(at) == 10 else 3.0), "UTC")
    assert zero["usual"] == 0 and zero["deviation_percent"] is None


def test_an_empty_sample_is_left_out_never_read_as_zero():
    start = int(datetime(2026, 9, 17, tzinfo=timezone.utc).timestamp() * 1000)
    points = _hourly(start, 24 * 6 + 11, lambda at: None if _hour_utc(at) == 10 and at < start + 3 * DAY else 40.0)
    points[-1][1] = 40.0
    got = same_hour(points, "UTC")
    assert got["days"] == 3 and got["usual"] == 40.0 and got["verdict"] == "within the usual range"


def test_a_trend_is_the_line_through_the_samples_and_says_when_it_reaches_the_threshold():
    start = int(datetime(2026, 9, 1, tzinfo=timezone.utc).timestamp() * 1000)
    points = _hourly(start, 24 * 20, lambda at: 1000.0 + 10.0 * (at - start) / DAY)
    got = trend(points, per="week", threshold=1500.0)
    assert got["per_day"] == pytest.approx(10.0) and got["per_period"] == pytest.approx(70.0)
    assert got["direction"] == "rising" and got["fit"] == pytest.approx(1.0)
    left = (1500.0 - points[-1][1]) / 10.0
    assert got["days_to"] == pytest.approx(left, rel=1e-6)
    assert got["reaches_at"] == pytest.approx(points[-1][0] + left * DAY, rel=1e-9)


def test_a_flat_or_falling_trend_never_reaches_a_threshold_and_one_above_it_is_there():
    start = int(datetime(2026, 9, 1, tzinfo=timezone.utc).timestamp() * 1000)
    flat = trend(_hourly(start, 24 * 10, lambda at: 500.0 + (at // HOUR) % 2), threshold=900.0)
    assert flat["direction"] == "flat" and flat["days_to"] is None and "not rising toward it" in flat["reaches"]
    falling = trend(_hourly(start, 24 * 10, lambda at: 900.0 - (at - start) / DAY * 20), threshold=1000.0)
    assert falling["direction"] == "falling" and falling["days_to"] is None
    above = trend(_hourly(start, 24 * 10, lambda at: 1200.0 + (at - start) / DAY), threshold=1000.0)
    assert above["days_to"] == 0.0 and above["reaches"] == "already at or above it"
    assert "why" in trend(_hourly(start, 4, lambda at: 1.0))
    assert "why" in trend(_hourly(start, 20, lambda at: 1.0 + at))  # less than a day of samples


# ---- the table


PORTS = [("p-11", "TenGigE1/0/11", "sw-acc-dc1-03"), ("p-12", "TenGigE1/0/12", "sw-acc-dc1-03")]
SCOPE = {"platform": "lancisco", "kind": "port"}


def _estate(ng) -> Estate:
    return Estate(ng, class_="network", platform="lancisco", kind="port", members=PORTS,
                  metrics={"traffic_in": ("Traffic In", "bytes", {"p-11": 4.0e6, "p-12": 1.0e6})},
                  labels=("Network", "Cisco LAN", "Port"))


def _series(ng, ids: list[str], values) -> None:
    """The hourly samples NG keeps for each port over the last week."""
    start, end = WEEK_START // 1000, SAMPLE_NOW_MS // 1000
    first = WEEK_START - WEEK_START % HOUR
    items = []
    for item_id in ids:
        stamps = {}
        at = first
        while at <= SAMPLE_NOW_MS:
            value = values(item_id, at)
            stamps[datetime.fromtimestamp(at / 1000, tz=timezone.utc).isoformat().replace("+00:00", "Z")] = value
            at += HOUR
        items.append({"item_id": item_id, "label": dict((one[0], one[1]) for one in PORTS)[item_id],
                      "timeseries": stamps})
    ng.add("POST", "exporter/timeseries", body={"uuids": ids, "metric": ["traffic_in"], "start": start, "end": end,
                                                "overrideInterval": 60, "format": "json"}, response={"items": items})


def _env(ctx, store, ng, clock, *refs: str) -> ComposeEnv:
    return ComposeEnv(ctx=ctx, store=store, ng=ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                      fresh_results=set(refs))


def _held(run, estate: Estate) -> dict[str, Any]:
    traffic = run("capabilities", {"scope": SCOPE, "query": "traffic"}).refs_out.measure_refs[0].ref
    estate.ranked("traffic_in", direction="desc", limit=2)
    ranked = run("read_metrics", {"subject": {"scope": SCOPE}, "measure_ref": traffic, "period": LAST_WEEK,
                                  "ordering": {"direction": "desc", "limit": 2}})
    return {"traffic": traffic, "refs": {row["name"]: row["object_ref"] for row in ranked.rows},
            "selection": ranked.refs_out.selection_ref}


def _newest_hour(at: int) -> bool:
    return at >= SAMPLE_NOW_MS - SAMPLE_NOW_MS % HOUR


def test_is_this_port_normal_for_this_time_is_one_value_with_the_usual_range(fake_ng, run, ctx, store, clock):
    estate = _estate(fake_ng)
    held = _held(run, estate)
    estate.access(["p-11"])
    estate.table(["p-11"])
    _series(fake_ng, ["p-11"], lambda item, at: 9.0e6 if _newest_hour(at) else 3.0e6 + (at // HOUR) % 3 * 1.0e5)
    answer = run("read_table", {"object_refs": [held["refs"]["TenGigE1/0/11"]], "columns": [[held["traffic"]]],
                                "period": LAST_WEEK, "values": "avg",
                                "series": {"column": "column_1", "analysis": "same_hour_baseline"}})
    row = answer.rows[0]
    assert row["series_verdict"] == "above the usual range"
    assert row["series_now"]["value"] == 9.0e6 and row["series_days"]["value"] >= 4
    result = answer.refs_out.result_ref
    composed = compose_answer([{"kind": "value", "result_refs": [result],
                                "row": {"object_ref": held["refs"]["TenGigE1/0/11"]}}],
                              _env(ctx, store, fake_ng, clock, result))
    assert not composed.failed, composed.parts[0].claim["verification"]
    claim = composed.parts[0].claim
    # 'is it normal for this time' is said by the verdict, with the levels it was judged by
    assert claim["value"] == {"number": None, "unit": None, "text": "above the usual range"}
    assert "same-hour range before" in claim["text"] and "against the usual level +" in claim["text"], claim["text"]
    deviation = compose_answer([{"kind": "value", "result_refs": [result], "column": "series_deviation_percent",
                                 "row": {"object_ref": held["refs"]["TenGigE1/0/11"]}}],
                               _env(ctx, store, fake_ng, clock, result))
    assert deviation.parts[0].claim["value"]["number"] > 100
    usual = compose_answer([{"kind": "value", "result_refs": [result], "column": "series_usual",
                             "row": {"object_ref": held["refs"]["TenGigE1/0/11"]}}],
                           _env(ctx, store, fake_ng, clock, result))
    assert usual.parts[0].claim["value"]["text"] == "above the usual range"


def test_which_port_deviates_most_from_its_usual_hour_is_ranked_by_code(fake_ng, run, ctx, store, clock):
    estate = _estate(fake_ng)
    held = _held(run, estate)
    estate.access(["p-11", "p-12"])
    estate.table(["p-11", "p-12"])
    _series(fake_ng, ["p-11", "p-12"], lambda item, at: (
        (1.0e6 if item == "p-11" else 9.0e6) if _newest_hour(at) else 3.0e6))
    answer = run("read_table", {"selection_ref": held["selection"], "columns": [[held["traffic"]]],
                                "period": LAST_WEEK, "values": "avg",
                                "series": {"column": "column_1", "analysis": "same_hour_baseline"},
                                "order_by": {"column": "series_deviation_size", "direction": "desc", "limit": 2}})
    assert [row["name"] for row in answer.rows] == ["TenGigE1/0/12", "TenGigE1/0/11"]
    result = answer.refs_out.result_ref
    composed = compose_answer([{"kind": "ranking", "result_refs": [result], "top_n": 2}],
                              _env(ctx, store, fake_ng, clock, result))
    assert not composed.failed, composed.failed
    text = composed.parts[0].claim["text"]
    assert text.index("TenGigE1/0/12") < text.index("TenGigE1/0/11")


def test_a_period_naming_no_days_reads_the_days_the_analysis_needs_and_a_named_day_stays():
    from pyxbotagent.core.period import Window
    from pyxbotagent.tools.tabular import _series_window

    now = Window(kind="latest", label="right now", from_=SAMPLE_NOW_MS - 300_000, to=SAMPLE_NOW_MS,
                 timezone="Europe/Prague")
    wider, said = _series_window({"series": {"column": "column_1", "analysis": "same_hour_baseline"}}, now)
    assert wider.to - wider.from_ == 7 * DAY and "7 days up to" in said
    trend_back, _said = _series_window({"series": {"column": "column_1", "analysis": "trend"}}, now)
    assert trend_back.to - trend_back.from_ == 30 * DAY
    day = Window(kind="rolling", label="the last 24 hours", from_=SAMPLE_NOW_MS - DAY, to=SAMPLE_NOW_MS,
                 timezone="Europe/Prague")
    assert _series_window({"series": {"column": "column_1", "analysis": "hour_of_day"}}, day) == (day, None)


def test_a_threshold_is_crossed_only_the_way_asked():
    start = int(datetime(2026, 9, 1, tzinfo=timezone.utc).timestamp() * 1000)
    free = _hourly(start, 24 * 10, lambda at: 6000.0 - 400.0 * (at - start) / DAY)  # falls 400 a day
    down = trend(free, threshold=1000.0, crossing="down")
    assert down["direction"] == "falling" and down["crossing"] == "drops to it"
    assert down["days_to"] == pytest.approx((free[-1][1] - 1000.0) / 400.0, rel=1e-6)
    # the same falling line never 'reaches' a level above it, and a rising free space never runs out
    assert trend(free, threshold=9000.0)["days_to"] is None
    rising = _hourly(start, 24 * 10, lambda at: 2000.0 + 50.0 * (at - start) / DAY)
    assert trend(rising, threshold=1000.0, crossing="down")["days_to"] is None
    assert trend(rising, threshold=1000.0)["reaches"] == "already at or above it"


def test_a_line_that_explains_almost_nothing_gives_no_direction_and_no_date():
    import math
    start = int(datetime(2026, 9, 1, tzinfo=timezone.utc).timestamp() * 1000)
    noisy = _hourly(start, 24 * 10, lambda at: 50.0 + 40.0 * math.sin(at / HOUR) - 0.2 * (at - start) / DAY)
    got = trend(noisy, threshold=0.0, crossing="down")
    assert got["direction"] == "no clear trend" and got["days_to"] is None


def test_a_day_the_person_named_is_read_as_named_never_a_week(fake_ng, run):
    estate = _estate(fake_ng)
    held = _held(run, estate)
    estate.access(["p-11"])
    estate.table(["p-11"], start=SAMPLE_NOW_MS - DAY)
    start, end = (SAMPLE_NOW_MS - DAY) // 1000, SAMPLE_NOW_MS // 1000
    first = SAMPLE_NOW_MS - DAY
    stamps = {datetime.fromtimestamp(at / 1000, tz=timezone.utc).isoformat().replace("+00:00", "Z"):
              (8.0e6 if _hour_utc(at) == 7 else 1.0e6) for at in range(first, SAMPLE_NOW_MS + 1, HOUR)}
    fake_ng.add("POST", "exporter/timeseries", body={"uuids": ["p-11"], "metric": ["traffic_in"], "start": start,
                                                     "end": end, "overrideInterval": 60, "format": "json"},
                response={"items": [{"item_id": "p-11", "label": "TenGigE1/0/11", "timeseries": stamps}]})
    answer = run("read_table", {"object_refs": [held["refs"]["TenGigE1/0/11"]], "columns": [[held["traffic"]]],
                                "period": {"kind": "rolling", "rolling": "lastDay"}, "values": "avg",
                                "series": {"column": "column_1", "analysis": "hour_of_day"}})
    # the busiest hour of the day asked, from that day's samples alone
    assert answer.rows[0]["series_busiest_hour"] == "09:00-10:00"
    assert "7 days" not in " ".join(answer.notes)


def test_a_misshapen_series_is_said_whole(fake_ng, run, refused):
    estate = _estate(fake_ng)
    held = _held(run, estate)
    outcome = refused("read_table", {"object_refs": [held["refs"]["TenGigE1/0/11"]], "columns": [[held["traffic"]]],
                                     "period": LAST_WEEK, "values": "last",
                                     "series": {"column": "column_3", "analysis": "baseline"}})
    message = outcome.to_json()["error"]["message"]
    assert "series" in message and "'baseline' is not one of" in message and "same_hour_baseline" in message
    wrong = refused("read_table", {"object_refs": [held["refs"]["TenGigE1/0/11"]], "columns": [[held["traffic"]]],
                                   "period": LAST_WEEK, "values": "last",
                                   "series": {"column": "column_3", "analysis": "trend"}})
    assert "series.column is 'column_3'" in wrong.to_json()["error"]["message"]


def test_the_busiest_hour_of_a_port_is_one_value_with_its_hour(fake_ng, run, ctx, store, clock):
    estate = _estate(fake_ng)
    held = _held(run, estate)
    estate.access(["p-11"])
    estate.table(["p-11"])
    _series(fake_ng, ["p-11"], lambda item, at: 8.0e6 if _hour_utc(at) == 7 else 1.0e6)
    answer = run("read_table", {"object_refs": [held["refs"]["TenGigE1/0/11"]], "columns": [[held["traffic"]]],
                                "period": LAST_WEEK, "values": "avg",
                                "series": {"column": "column_1", "analysis": "hour_of_day"}})
    row = answer.rows[0]
    assert row["series_busiest_hour"] == "09:00-10:00"  # 07:00 UTC is 09:00 in Prague, the caller's zone
    result = answer.refs_out.result_ref
    env = _env(ctx, store, fake_ng, clock, result)
    # 'when is it busiest' is said by the hour, with the averages it was found by
    unnamed = compose_answer([{"kind": "value", "result_refs": [result]}], env)
    assert not unnamed.failed, unnamed.parts[0].claim["verification"]
    claim = unnamed.parts[0].claim
    assert claim["value"]["text"] == "09:00-10:00" and claim["text"].startswith("Busiest hour of Traffic In")
    assert "highest hourly average 7.63 MiB" in claim["text"] and "daily peak" in claim["text"], claim["text"]
    quietest = compose_answer([{"kind": "value", "result_refs": [result], "column": "series_quietest_hour"}], env)
    assert not quietest.failed, quietest.failed
    said = quietest.parts[0].claim["text"]
    assert said.startswith("Quietest hour of Traffic In") and quietest.parts[0].claim["value"]["text"] != "09:00-10:00"
    lowest = compose_answer([{"kind": "value", "result_refs": [result], "column": "series_quietest"}], env)
    assert lowest.parts[0].claim["text"].startswith("Quietest hour of Traffic In")


def test_a_trend_reaches_a_share_of_the_objects_own_total(fake_ng, run, ctx, store, clock):
    estate = Estate(fake_ng, class_="storage", platform="unity", kind="pool",
                    members=[("pool-1", "pool_ssd_01", "UNITY-480F"), ("pool-2", "pool_hdd_01", "UNITY-480F")],
                    metrics={"traffic_in": ("Used", "bytes", {"pool-1": 50.0e12, "pool-2": 10.0e12}),
                             "capacity_total": ("Total", "bytes", {"pool-1": 100.0e12, "pool-2": 100.0e12})},
                    labels=("Storage", "Unity", "Pool"))
    used = run("capabilities", {"scope": {"platform": "unity", "kind": "pool"}, "query": "used"})
    total = run("capabilities", {"scope": {"platform": "unity", "kind": "pool"}, "query": "total"})
    used_ref, total_ref = used.refs_out.measure_refs[0].ref, total.refs_out.measure_refs[0].ref
    estate.ranked("traffic_in", direction="desc", limit=2)
    ranked = run("read_metrics", {"subject": {"scope": {"platform": "unity", "kind": "pool"}}, "measure_ref": used_ref,
                                  "period": LAST_WEEK, "ordering": {"direction": "desc", "limit": 2}})
    estate.access(["pool-1", "pool-2"])
    estate.table(["pool-1", "pool-2"])
    start, end = WEEK_START // 1000, SAMPLE_NOW_MS // 1000
    first = WEEK_START - WEEK_START % HOUR
    growth = {"pool-1": 1.0e12, "pool-2": 0.0}  # TB per day
    items = [{"item_id": item, "label": label, "timeseries": {
        datetime.fromtimestamp(at / 1000, tz=timezone.utc).isoformat().replace("+00:00", "Z"):
            (44.0e12 if item == "pool-1" else 10.0e12) + growth[item] * (at - first) / DAY
        for at in range(first, SAMPLE_NOW_MS + 1, HOUR)}} for item, label in (("pool-1", "pool_ssd_01"),
                                                                           ("pool-2", "pool_hdd_01"))]
    fake_ng.add("POST", "exporter/timeseries", body={"uuids": ["pool-1", "pool-2"], "metric": ["traffic_in"],
                                                     "start": start, "end": end, "overrideInterval": 60,
                                                     "format": "json"}, response={"items": items})
    answer = run("read_table", {"selection_ref": ranked.refs_out.selection_ref, "columns": [[used_ref], [total_ref]],
                                "period": LAST_WEEK, "values": "avg",
                                "series": {"column": "column_1", "analysis": "trend", "per": "month",
                                           "threshold": {"percent": 80, "of": "column_2"}},
                                "order_by": {"column": "series_days_to", "direction": "asc", "limit": 2}})
    rows = {row["name"]: row for row in answer.rows}
    assert rows["pool_ssd_01"]["series_direction"] == "rising"
    assert rows["pool_ssd_01"]["series_per_period"]["value"] == pytest.approx(30.4375e12, rel=1e-6)
    assert rows["pool_ssd_01"]["series_days_to"]["value"] == pytest.approx(80 - 51, abs=0.1)
    assert rows["pool_hdd_01"]["series_direction"] == "flat" and rows["pool_hdd_01"]["series_days_to"] is None
    assert answer.rows[0]["name"] == "pool_ssd_01"
    result = answer.refs_out.result_ref
    composed = compose_answer([{"kind": "value", "result_refs": [result],
                                "row": {"object_ref": rows["pool_ssd_01"]["ref"]}}],
                              _env(ctx, store, fake_ng, clock, result))
    assert not composed.failed, composed.failed
    claim = composed.parts[0].claim
    assert "per month" in claim["value"]["text"] and "days until the threshold 29" in claim["text"], claim["text"]


def test_a_trend_per_week_is_the_unit_of_its_rate_never_a_step_the_period_misses():
    from pyxbotagent.core.errors import Refusal
    from pyxbotagent.core.period import check_period_mismatch

    sentence = "how fast is storage domain hosted_storage growing per week?"
    month = {"kind": "rolling", "rolling": "lastMonth"}
    with pytest.raises(Refusal):
        check_period_mismatch(month, sentence)
    check_period_mismatch(month, sentence, rate_per="week")
    with pytest.raises(Refusal):
        check_period_mismatch(month, sentence, rate_per="day")


def test_computed_values_that_differ_only_by_floating_point_noise_tie_at_the_cut():
    from pyxbotagent.tools.tabular import _ties

    rows = [{"name": f"port{at}", "series_deviation_percent": {"value": value, "text": "-17.7 %", "unit": "%"}}
            for at, value in enumerate([-17.664578769241732, -17.66457876924176, -17.664578769241775, -9.0])]
    keys = [one["series_deviation_percent"]["value"] for one in rows]
    tie = _ties(rows, keys, 1, "series_deviation_percent")
    assert tie is not None and tie["count"] == 2


def test_a_threshold_without_its_unit_or_a_share_of_a_percentage_is_refused(fake_ng, run, refused):
    estate = _estate(fake_ng)
    held = _held(run, estate)
    estate.access(["p-11"])
    bare = refused("read_table", {"object_refs": [held["refs"]["TenGigE1/0/11"]], "columns": [[held["traffic"]]],
                                  "period": LAST_WEEK, "values": "avg",
                                  "series": {"column": "column_1", "analysis": "trend", "threshold": {"value": 80}}})
    assert "has no unit" in bare.to_json()["error"]["message"]
    itself = refused("read_table", {"object_refs": [held["refs"]["TenGigE1/0/11"]], "columns": [[held["traffic"]]],
                                    "period": LAST_WEEK, "values": "avg",
                                    "series": {"column": "column_1", "analysis": "trend",
                                               "threshold": {"percent": 80, "of": "column_1"}}})
    assert "never of" in itself.to_json()["error"]["message"]
    # database-0774 (5 Oct): told nothing more, the model worked out '80 % of the volume' itself and sent it as a value
    totalless = refused("read_table", {"object_refs": [held["refs"]["TenGigE1/0/11"]], "columns": [[held["traffic"]]],
                                       "period": LAST_WEEK, "values": "avg",
                                       "series": {"column": "column_1", "analysis": "trend",
                                                  "threshold": {"percent": 80, "crossing": "up"}}})
    said = totalless.to_json()["error"]["message"]
    assert "names no total" in said and "never work out the level yourself" in said, said
    assert "a column that is itself a percentage takes {value: N}" in said  # review of 5 Oct


def test_the_trend_says_the_threshold_it_followed_and_how_it_was_taken(fake_ng, run, ctx, store, clock):
    estate = _estate(fake_ng)
    held = _held(run, estate)
    estate.access(["p-11"])
    estate.table(["p-11"])
    _series(fake_ng, ["p-11"], lambda item, at: 1.0e6 + (at - WEEK_START) / DAY * 1.0e6)
    answer = run("read_table", {"object_refs": [held["refs"]["TenGigE1/0/11"]], "columns": [[held["traffic"]]],
                                "period": LAST_WEEK, "values": "avg",
                                "series": {"column": "column_1", "analysis": "trend",
                                           "threshold": {"value": 10, "unit": "MiB"}}})
    row = answer.rows[0]
    assert row["series_threshold"]["value"] == pytest.approx(10 * 1024 * 1024)
    result = answer.refs_out.result_ref
    composed = compose_answer([{"kind": "value", "result_refs": [result], "column": "series_reaches_on",
                                "row": {"object_ref": held["refs"]["TenGigE1/0/11"]}}],
                              _env(ctx, store, fake_ng, clock, result))
    assert not composed.failed, composed.parts[0].claim["verification"]
    text = composed.parts[0].claim["text"]
    assert "threshold 10 MiB, crossed upward" in text and "reaches it on" in text, text


def test_a_percentage_says_its_differences_in_percentage_points(fake_ng, run, ctx, store, clock):
    estate = Estate(fake_ng, class_="network", platform="lancisco", kind="port", members=PORTS,
                    metrics={"traffic_in": ("Utilization", "percent", {"p-11": 60.0, "p-12": 30.0})},
                    labels=("Network", "Cisco LAN", "Port"))
    held = _held(run, estate)
    estate.access(["p-11"])
    estate.table(["p-11"])
    _series(fake_ng, ["p-11"], lambda item, at: 60.0 if _newest_hour(at) else 40.0)
    answer = run("read_table", {"object_refs": [held["refs"]["TenGigE1/0/11"]], "columns": [[held["traffic"]]],
                                "period": LAST_WEEK, "values": "avg",
                                "series": {"column": "column_1", "analysis": "same_hour_baseline"}})
    row = answer.rows[0]
    assert row["series_deviation"]["text"] == "+20 percentage points"
    assert row["series_deviation_percent"]["text"] == "+50 %"


def test_a_computed_column_beside_a_series_needs_the_column_named(fake_ng, run, ctx, store, clock):
    estate = _estate(fake_ng)
    held = _held(run, estate)
    estate.access(["p-11"])
    estate.table(["p-11"])
    _series(fake_ng, ["p-11"], lambda item, at: 9.0e6 if _newest_hour(at) else 3.0e6)
    answer = run("read_table", {"object_refs": [held["refs"]["TenGigE1/0/11"]], "columns": [[held["traffic"]]],
                                "period": LAST_WEEK, "values": "avg",
                                "derived": [{"op": "difference", "a": "column_1", "b": 1000, "unit": "B"}],
                                "series": {"column": "column_1", "analysis": "same_hour_baseline"}})
    result = answer.refs_out.result_ref
    composed = compose_answer([{"kind": "value", "result_refs": [result],
                                "row": {"object_ref": held["refs"]["TenGigE1/0/11"]}}],
                              _env(ctx, store, fake_ng, clock, result))
    assert composed.failed and composed.parts[0].claim["verification"]["rule"] == "R-MEASURE"


def test_a_label_with_a_comma_is_said_whole(fake_ng, run, ctx, store, clock):
    estate = Estate(fake_ng, class_="network", platform="lancisco", kind="port", members=PORTS,
                    metrics={"traffic_in": ("Read, hot region", "bytes", {"p-11": 500.0, "p-12": 300.0})},
                    labels=("Network", "Cisco LAN", "Port"))
    traffic = run("capabilities", {"scope": SCOPE, "query": "read"}).refs_out.measure_refs[0].ref
    estate.ranked("traffic_in", direction="desc", limit=2)
    ranked = run("read_metrics", {"subject": {"scope": SCOPE}, "measure_ref": traffic, "period": LAST_WEEK,
                                  "ordering": {"direction": "desc", "limit": 2}})
    ref = next(row["object_ref"] for row in ranked.rows if row["name"] == "TenGigE1/0/11")
    estate.access(["p-11"])
    estate.table(["p-11"])
    answer = run("read_table", {"object_refs": [ref], "columns": [[traffic]], "period": LAST_WEEK, "values": "avg"})
    result = answer.refs_out.result_ref
    composed = compose_answer([{"kind": "value", "result_refs": [result], "row": {"object_ref": ref}}],
                              _env(ctx, store, fake_ng, clock, result))
    assert not composed.failed, composed.parts[0].claim["verification"]
    assert "read, hot region of TenGigE1/0/11" in composed.parts[0].claim["text"]


def test_today_is_read_as_today_however_short_and_now_reads_the_days_before():
    from pyxbotagent.core.period import Window, parse_period
    from pyxbotagent.tools.tabular import _series_window

    short = Window(kind="calendar", label="today so far", from_=SAMPLE_NOW_MS - 10 * HOUR, to=SAMPLE_NOW_MS,
                   timezone="Europe/Prague")
    hour = {"series": {"column": "column_1", "analysis": "hour_of_day"}}
    assert _series_window(hour, short, parse_period({"kind": "calendar", "calendar": "today"})) == (short, None)
    this_hour = Window(kind="calendar", label="this hour", from_=SAMPLE_NOW_MS - 20 * 60_000, to=SAMPLE_NOW_MS,
                       timezone="Europe/Prague")
    wider, said = _series_window(hour, this_hour, parse_period({"kind": "calendar", "calendar": "this_hour"}))
    assert wider.to - wider.from_ == 7 * DAY and said


def test_a_fall_toward_a_lower_level_gets_no_date_unless_the_crossing_is_said():
    start = int(datetime(2026, 9, 1, tzinfo=timezone.utc).timestamp() * 1000)
    free = _hourly(start, 24 * 10, lambda at: 6000.0 - 400.0 * (at - start) / DAY)
    unsaid = trend(free, threshold=1000.0)
    assert unsaid["days_to"] is None and "crossing down" in unsaid["reaches"]
    assert trend(free, threshold=1000.0, crossing="down")["days_to"] is not None


def test_a_cut_window_goes_with_the_names_a_ranking_says():
    from pyxbotagent.core.period import Window
    from pyxbotagent.tools.tabular import _Operand, _series_operands

    known = {"column_1": _Operand("column_1", "avg Traffic In", "avg Traffic In", "bytes", True, False, True)}
    cut = Window(kind="explicit", label="the 16 days up to Sep 24 10:00", from_=SAMPLE_NOW_MS - 16 * DAY,
                 to=SAMPLE_NOW_MS, timezone="Europe/Prague")
    names = _series_operands({"series": {"column": "column_1", "analysis": "hour_of_day"}}, known, (), cut)
    assert "over the 16 days up to Sep 24 10:00" in names["series_busiest"].name


def test_the_usual_level_reads_the_days_before_even_when_a_day_was_asked():
    from pyxbotagent.core.period import Window, parse_period
    from pyxbotagent.tools.tabular import _series_window

    day = Window(kind="rolling", label="the last 24 hours", from_=SAMPLE_NOW_MS - DAY, to=SAMPLE_NOW_MS,
                 timezone="Europe/Prague")
    wider, said = _series_window({"series": {"column": "column_1", "analysis": "same_hour_baseline"}}, day,
                                 parse_period({"kind": "rolling", "rolling": "lastDay"}))
    assert wider.to - wider.from_ == 7 * DAY and "7 days up to" in said
    week = Window(kind="rolling", label="the last 7 days", from_=SAMPLE_NOW_MS - 7 * DAY, to=SAMPLE_NOW_MS,
                  timezone="Europe/Prague")
    assert _series_window({"series": {"column": "column_1", "analysis": "same_hour_baseline"}}, week,
                          parse_period({"kind": "rolling", "rolling": "lastWeek"})) == (week, None)
