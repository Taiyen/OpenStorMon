"""One object's numbers over a window with data at less than 80 % of it say so in their own sentence, with the
outages NG recorded in that window when the read kept them; 80 % and more keeps the note beside the answer, and a
chart of several objects, a card or a comparison (no sentence of their own shown) keep it beside them."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.compose.sentences import moment
from pyxbotagent.core.period import periods_said
from pyxbotagent.core.refs import Subject
from pyxbotagent.testing import StaticCatalog

MINUTE_MS = 60_000
HOUR_MS = 60 * MINUTE_MS
THIS_MONTH = {"kind": "calendar", "calendar": "this_month"}
LAST_WEEK = {"kind": "rolling", "rolling": "lastWeek"}


def utc(text: str) -> int:
    return int(datetime.fromisoformat(text).replace(tzinfo=timezone.utc).timestamp() * 1000)


def fact(item_id: str, name: str, connection: str, outages: list[tuple[int, int | None, str]],
         kind: str = "connection") -> dict[str, Any]:
    return {"item_id": item_id, "name": name, "item_ids": [item_id], "devices": [name], "connection": connection,
            "platform": None, "platform_label": None, "enabled": True, "connection_state": "ok", "data_state": "ok",
            "situation": "collecting", "since": None, "since_at_least": False, "why": None, "as_of": None,
            "last_good_at": None, "outages_total": len(outages),
            "outages": [{"type": kind, "started": start, "ended": end, "reason": reason}
                        for start, end, reason in outages]}


def hourly(world, objects, values: list[list[float | None]], *, period, measure, collection=(), unit="IOPS"):
    window = world.window(period)
    series = [{"item_id": obj.item_id, "object_ref": obj.ref, "unit": unit,
               "points": [[window.from_ + index * HOUR_MS, value] for index, value in enumerate(own)]}
              for obj, own in zip(objects, values)]
    data: dict[str, Any] = {"series": series}
    if collection:
        data["collection"] = list(collection)
    return window, world.result("read_series", data, shape="series", window=window, summary={"bucket_minutes": 60},
                                subject=Subject(object_refs=[obj.ref for obj in objects],
                                                measure_refs=[measure.ref]))


def value(obj, measure, result) -> dict[str, Any]:
    return {"kind": "value", "subject": {"object_refs": [obj.ref], "selection_ref": None},
            "result_refs": [result.ref], "measure_ref": measure.ref, "row": {"object_ref": obj.ref}}


def notes(message) -> list[str]:
    return [badge["text"] for block in message["blocks"] for badge in block["badges"] if badge["kind"] == "note"]


def coverage_checks(message) -> list[str]:
    return [line for claim in message["claims"] for line in claim["verification"]["checks"]
            if line.startswith("R-COVERAGE")]


def test_a_month_with_data_only_at_its_end_says_so_with_the_outage_before_it(world):
    io = world.metric("io_rate", label="IO", unit="IOPS", shortcut="IOPS", platform="compellent", kind="device")
    array = world.obj("compellent01", "cmp-1", platform="compellent", kind="device", class_="storage")
    window = world.window(THIS_MONTH)
    hours = (window.to - window.from_) // HOUR_MS
    outage = (utc("2026-08-26T12:41:00"), utc("2026-09-22T09:55:00"), "Connection failed!")
    _window, result = hourly(world, [array], [[None] * (hours - 49) + [230.0 + index % 5 for index in range(49)]],
                             period=THIS_MONTH, measure=io,
                             collection=[fact("cmp-1", "compellent01", "compellent01", [outage])])

    message = world.compose(value(array, io, result))

    [claim] = message["claims"]
    assert claim["verification"]["passed"], claim["text"]
    start = moment(window.from_ + (hours - 49) * HOUR_MS, window.timezone)
    assert (f"compellent01 has data only from {start} (49 of the {hours} hourly samples of the period asked); the "
            "numbers here are over that part only. XorMon could not connect to compellent01 from Aug 26 14:41 to Sep 22 "
            "11:55 (Connection failed!).") in claim["text"]
    assert not [one for one in notes(message) if "has data" in one]
    [line] = coverage_checks(message)
    assert "said in the answer's own sentence" in line and "with NG's outages in the window" in line


def test_a_week_with_many_short_drops_says_how_many_and_the_last(world):
    traffic = world.metric("rx_bits", label="Traffic in", unit="bits/s", shortcut="b/s", platform="fortigate",
                           kind="interface")
    port = world.obj("FgT1 port1", "fgt-p1", platform="fortigate", kind="interface", class_="lan")
    window = world.window(LAST_WEEK)
    drops = [(window.from_ + day * 12 * HOUR_MS, window.from_ + day * 12 * HOUR_MS + 5 * MINUTE_MS, "Timeout")
             for day in range(13)]
    values = [None if index % 5 in (1, 2) else 100.0 + index for index in range(168)]
    _window, result = hourly(world, [port], [values], period=LAST_WEEK, measure=traffic, unit="b/s",
                             collection=[fact("fgt-p1", "FgT1 port1", "FgT1", drops)])

    message = world.compose(value(port, traffic, result))

    [claim] = message["claims"]
    start, end = (moment(at, window.timezone) for at in drops[-1][:2])
    assert "FgT1 port1 has data for only 100 of the 168 hourly samples of the period asked" in claim["text"]
    # the connection is named, not the port it collects
    assert claim["text"].endswith(f"XorMon lost the connection to FgT1, the connection that collects FgT1 port1, 13 times "
                                  f"in this period, the last time from {start} to {end} (Timeout).")
    assert not [one for one in notes(message) if "has data" in one]


def test_counterexample_ninety_percent_keeps_the_note_beside_and_the_sentence_as_it_was(world):
    io = world.metric("io_rate", label="IO", unit="IOPS", shortcut="IOPS", platform="3par", kind="pool")
    pool = world.obj("pool1", "pool-1", platform="3par", kind="pool", class_="storage")
    values = [None if index % 10 == 3 else 400.0 + index for index in range(168)]
    _window, result = hourly(world, [pool], [values], period=LAST_WEEK, measure=io)

    message = world.compose(value(pool, io, result))

    [claim] = message["claims"]
    assert "pool1 has" not in claim["text"]
    assert [one for one in notes(message) if one.startswith("pool1 has data for only")]
    assert [line for line in coverage_checks(message) if line.endswith("said beside the answer")]


def test_counterexample_a_chart_of_two_objects_keeps_its_note_beside_the_chart(world):
    io = world.metric("io_rate", label="IO", unit="IOPS", shortcut="IOPS", platform="3par", kind="pool")
    one = world.obj("pool1", "pool-1", platform="3par", kind="pool", class_="storage")
    two = world.obj("pool2", "pool-2", platform="3par", kind="pool", class_="storage")
    thin = [None if index < 100 else 50.0 + index % 3 for index in range(168)]
    _window, result = hourly(world, [one, two], [thin, thin], period=LAST_WEEK, measure=io)

    message = world.compose(value(one, io, result), value(two, io, result))

    assert all("has data only" not in claim["text"] and "have data only" not in claim["text"]
               for claim in message["claims"])
    assert [text for text in notes(message) if "pool1 and pool2 have data only from" in text]


def test_a_named_average_says_the_cover_and_the_outage_in_its_sentence_above_the_card(world):
    io = world.metric("io_rate", label="IO", unit="IOPS", shortcut="IOPS", platform="3par", kind="pool")
    pool = world.obj("pool7", "pool-7", platform="3par", kind="pool", class_="storage")
    window = world.window(LAST_WEEK)
    outage = (window.from_ + 10 * HOUR_MS, window.from_ + 90 * HOUR_MS, "Connection failed!")
    values = [None if 10 <= index < 90 else 300.0 + index % 4 for index in range(168)]
    _window, result = hourly(world, [pool], [values], period=LAST_WEEK, measure=io,
                             collection=[fact("pool-7", "pool7", "3par01", [outage])])
    # the person named the average: its card gets a sentence above it (the peak beside the average), and what the
    # numbers stand on joins that sentence
    env = ComposeEnv(ctx=world.ctx, store=world.store, ng=world.ng, clock=world.clock, turn_seq=1,
                     catalog=StaticCatalog(), fresh_results=set(world.fresh), names=world.names(),
                     said=periods_said("What was the average IO of pool7 in the last 7 days?"))
    message = build_message(compose_answer([value(pool, io, result)], env), thread_id=world.ctx.thread_id,
                            turn_seq=1, created_at=world.clock(), trace=[], usage=None, turn_ms=0)

    [claim] = message["claims"]
    assert [block["type"] for block in message["blocks"]] == ["text", "value"] and claim["values_mode"] == "avg"
    assert "highest hourly average" in claim["text"]
    assert "pool7 has data for only 88 of the 168 hourly samples" in claim["text"]
    start, end = (moment(at, window.timezone) for at in outage[:2])
    assert claim["text"].endswith(f"XorMon could not connect to 3par01, the connection that collects pool7, from {start} "
                                  f"to {end} (Connection failed!).")
    assert not [one for one in notes(message) if "has data" in one]
