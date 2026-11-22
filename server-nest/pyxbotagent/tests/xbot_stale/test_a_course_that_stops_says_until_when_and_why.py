"""A course whose data stops says until when, and why when NG's data status says no data comes now."""

from __future__ import annotations

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest

from pyxbotagent.compose.sentences import moment

LAST_DAY = {"kind": "rolling", "rolling": "lastDay"}
YESTERDAY = {"kind": "calendar", "calendar": "yesterday"}


def _course(bench, made, names: dict[str, str], hours: list[int] | dict[str, list[int]], *, platform: str, kind: str,
            sentence: str, period: dict = LAST_DAY, start: int | None = None):
    """Reads the window hourly, with values only at the given hours after `start`; (claims, message, start)."""
    refs = {item_id: bench.obj(item_id, name, platform, kind) for item_id, name in names.items()}
    metric = bench.metric(platform, kind, "io", "IO", "IOPS")
    start = made.NOW - made.DAY if start is None else start
    for index, item_id in enumerate(names):
        own = hours[item_id] if isinstance(hours, dict) else hours
        bench.samples[item_id] = {start + hour * made.HOUR: 100.0 + hour % 3 + 10 * index for hour in own}
    subject = {"object_ref": next(iter(refs.values()))} if len(refs) == 1 else {"object_refs": list(refs.values())}
    _outcome, message = bench.ask(
        "read_series", {"subject": subject, "measure_ref": metric, "period": period, "interval_minutes": 60},
        sentence, lambda ref: [{"kind": "value", "subject": {"object_refs": [one]}, "result_refs": [ref],
                                "measure_ref": metric, "row": {"object_ref": one}} for one in refs.values()])
    assert all(claim["verification"]["passed"] for claim in message["claims"]), message["claims"]
    return message["claims"], message, start


def test_a_course_that_stops_while_every_run_fails_says_until_when_and_why(bench, made, ctx):
    kept_since = made.NOW - 17 * made.HOUR
    bench.status["sy-1"] = made.connection_row(
        ["sy-1"], "sy", platform="synology", data=("error", "no available stats: error"),
        last_success=made.NOW - 18 * made.HOUR,
        runs={"kept": 17, "kept_since": kept_since, "last_at": made.NOW - made.HOUR, "last_status": "error",
              "last_success_at": None, "failed_since_success": 17})

    [claim], _message, start = _course(bench, made, {"sy-1": "sy"}, list(range(7)), platform="synology",
                                       kind="device", sentence="Show IO of sy for the last 24 hours")

    last = moment(start + 6 * made.HOUR, ctx.timezone)
    assert (f"sy has data only until {last} (7 of the 24 hourly samples of the period asked); the numbers here are "
            "over that part only.") in claim["text"]
    assert claim["text"].endswith(f"Every data collection from sy since at least {moment(kept_since, ctx.timezone)} "
                                  "has failed. XorMon says: no available stats: error.")
    assert "The last data came" not in claim["text"]
    assert any("with NG's data status now" in line for line in claim["verification"]["checks"])


def test_a_course_of_a_switched_off_connection_says_so(bench, made, ctx):
    bench.status["pve-1"] = made.connection_row(["pve-1"], "SIM - proxmox", enabled=False, link=None, data=None,
                                                last_success=made.NOW - 20 * made.HOUR)

    [claim], _message, _start = _course(bench, made, {"pve-1": "pve001"}, list(range(4)), platform="proxmox",
                                        kind="node", sentence="Show IO of pve001 for the last 24 hours")

    assert "pve001 has data only until" in claim["text"]
    assert claim["text"].endswith("The connection SIM - proxmox that collects pve001 is switched off in XorMon.")


def test_objects_of_one_chart_that_share_a_switched_off_connection_hear_it_once(bench, made):
    row = made.connection_row(["pve-1", "pve-2"], "SIM - proxmox", enabled=False, link=None, data=None,
                              last_success=made.NOW - 20 * made.HOUR)
    bench.status.update({"pve-1": row, "pve-2": row})

    _claims, message, _start = _course(bench, made, {"pve-1": "pve001", "pve-2": "pve002"}, list(range(4)),
                                       platform="proxmox", kind="node",
                                       sentence="Show IO of pve001 and pve002 for the last 24 hours")

    shown = made.said(message)
    assert shown.count("switched off") == 1, shown
    assert "The connection SIM - proxmox that collects pve001 and pve002 is switched off in XorMon." in shown
    assert "pve001 and pve002 have data only until" in shown


def test_counterexample_an_outage_ng_recorded_in_the_window_is_said_as_before(bench, made, ctx):
    start = made.NOW - made.DAY
    gap = (start + 6 * made.HOUR, start + 17 * made.HOUR + 30 * 60_000)
    bench.status["cmp-1"] = made.connection_row(
        ["cmp-1"], "compellent01", platform="compellent", last_success=made.NOW - 10 * 60_000,
        events=[made.outage("connection", gap[0], gap[1], "Connection failed!")])

    [claim], _message, _start = _course(bench, made, {"cmp-1": "compellent01"}, [*range(6), *range(18, 24)],
                                        platform="compellent", kind="device",
                                        sentence="Show IO of compellent01 for the last 24 hours")

    assert claim["text"].endswith(f"XorMon could not connect to compellent01 from {moment(gap[0], ctx.timezone)} to "
                                  f"{moment(gap[1], ctx.timezone)} (Connection failed!).")
    assert "has data for only 12 of the 24 hourly samples" in claim["text"]


def test_counterexample_a_thin_course_collected_normally_says_no_reason(bench, made):
    bench.status["lun-1"] = made.connection_row(["lun-1"], "unity01", platform="unity",
                                                last_success=made.NOW - 10 * 60_000)

    [claim], _message, _start = _course(bench, made, {"lun-1": "lun7"}, list(range(5)), platform="unity",
                                        kind="volume", sentence="Show IO of lun7 for the last 24 hours")

    assert "lun7 has data" in claim["text"] and "NG" not in claim["text"].rsplit("the numbers here", 1)[1]


def _yesterday_start(made, ctx) -> int:
    today = datetime.fromtimestamp(made.NOW / 1000, ZoneInfo(ctx.timezone)).replace(hour=0, minute=0, second=0,
                                                                                    microsecond=0)
    return int((today - timedelta(days=1)).timestamp() * 1000)


@pytest.mark.parametrize("case,hours,last_success", [
    ("data comes only from midday to the window's end", list(range(12, 24)), 32),
    ("data stops at midday and comes again after the window", [*range(13), 30, 31], 32),
    ("data stops at midday and NG collected again later that day", list(range(13)), 18),
    ("data starts late and stops early", list(range(6, 13)), 12),
])
def test_counterexample_the_state_of_now_is_not_said_when_data_came_after_the_gap(bench, made, ctx, case, hours,
                                                                                   last_success):
    start = _yesterday_start(made, ctx)
    bench.status["pve-1"] = made.connection_row(["pve-1"], "SIM - proxmox", enabled=False, link=None, data=None,
                                                last_success=start + last_success * made.HOUR)

    [claim], message, _start = _course(bench, made, {"pve-1": "pve001"}, hours, platform="proxmox", kind="node",
                                       sentence="Show IO of pve001 yesterday", period=YESTERDAY, start=start)

    assert "pve001 has data" in claim["text"], claim["text"]
    assert "switched off" not in made.said(message) and "SIM - proxmox" not in made.said(message), made.said(message)
    assert not any("NG's data status now" in line for line in claim["verification"]["checks"])


def test_a_course_of_yesterday_that_stops_with_the_last_collection_says_why(bench, made, ctx):
    start = _yesterday_start(made, ctx)
    bench.status["pve-1"] = made.connection_row(["pve-1"], "SIM - proxmox", enabled=False, link=None, data=None,
                                                last_success=start + 12 * made.HOUR + 30 * 60_000)

    [claim], _message, _start = _course(bench, made, {"pve-1": "pve001"}, list(range(13)), platform="proxmox",
                                        kind="node", sentence="Show IO of pve001 yesterday", period=YESTERDAY,
                                        start=start)

    assert f"pve001 has data only until {moment(start + 12 * made.HOUR, ctx.timezone)}" in claim["text"]
    assert claim["text"].endswith("The connection SIM - proxmox that collects pve001 is switched off in XorMon.")


def test_objects_of_one_chart_hear_the_state_of_now_only_for_the_course_it_explains(bench, made, ctx):
    start = _yesterday_start(made, ctx)
    row = made.connection_row(["pve-1", "pve-2"], "SIM - proxmox", enabled=False, link=None, data=None,
                              last_success=start + 12 * made.HOUR + 30 * 60_000)
    bench.status.update({"pve-1": row, "pve-2": row})

    _claims, message, _start = _course(bench, made, {"pve-1": "pve001", "pve-2": "pve002"},
                                       {"pve-1": list(range(13)), "pve-2": list(range(12, 24))}, platform="proxmox",
                                       kind="node", sentence="Show IO of pve001 and pve002 yesterday",
                                       period=YESTERDAY, start=start)

    shown = made.said(message)
    assert "The connection SIM - proxmox that collects pve001 is switched off in XorMon." in shown, shown
    assert shown.count("switched off") == 1, shown


def test_more_reasons_than_one_chart_takes_are_counted_never_dropped(bench, made):
    names = {f"sy-{index}": f"sy0{index}" for index in range(1, 5)}
    for item_id, name in names.items():
        bench.status[item_id] = made.connection_row([item_id], name, platform="synology",
                                                    data=("error", f"stats of {name} unavailable"),
                                                    last_success=made.NOW - 20 * made.HOUR)

    _claims, message, _start = _course(bench, made, names, list(range(4)), platform="synology", kind="device",
                                       sentence="Show IO of sy01, sy02, sy03 and sy04 for the last 24 hours")

    shown = made.said(message)
    assert shown.count("XorMon says: stats of") == 3, shown
    assert "XorMon also holds a reason why sy04 has little data." in shown, shown


def test_an_outage_ng_recorded_for_one_connection_is_said_once_for_its_objects_on_one_chart(bench, made, ctx):
    start = made.NOW - made.DAY
    gap = (start + 6 * made.HOUR, start + 17 * made.HOUR + 30 * 60_000)
    row = made.connection_row(["vol-1", "vol-2"], "compellent01", platform="compellent",
                              last_success=made.NOW - 10 * 60_000,
                              events=[made.outage("connection", gap[0], gap[1], "Connection failed!")])
    bench.status.update({"vol-1": row, "vol-2": row})

    _claims, message, _start = _course(bench, made, {"vol-1": "vol1", "vol-2": "vol2"}, [*range(6), *range(18, 24)],
                                       platform="compellent", kind="volume",
                                       sentence="Show IO of vol1 and vol2 for the last 24 hours")

    shown = made.said(message)
    assert shown.count("XorMon could not connect") == 1, shown
    assert (f"XorMon could not connect to compellent01, the connection that collects vol1 and vol2, from "
            f"{moment(gap[0], ctx.timezone)} to {moment(gap[1], ctx.timezone)} (Connection failed!).") in shown, shown
