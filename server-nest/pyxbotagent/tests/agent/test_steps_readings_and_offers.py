"""What an answer over measured values says beside a plain number: steps of a stepped read, which reading a
comparison is, a sample offered from before a too-short window (never as its value), and a property named like
health kept apart from health."""

from __future__ import annotations

from typing import Any

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.period import window_of
from pyxbotagent.core.refs import (Column, Freshness, MeasureOrigin, MeasureRef, ObjectRef, Origin, Recipe, Result,
                             Subject, pending_data)
from pyxbotagent.testing import StaticCatalog

DAY_MS = 86_400_000
WEEK = {"kind": "calendar", "calendar": "this_week", "step": {"every": "day", "values": "max"}}


class Held:
    def __init__(self, store, ctx, clock, fake_ng) -> None:
        self.store, self.ctx, self.clock, self.ng = store, ctx, clock, fake_ng
        self.fresh: set[str] = set()

    def obj(self, name: str, item_id: str, *, kind: str = "vm") -> ObjectRef:
        made = ObjectRef(ref=self.store.allocate_ref(self.ctx, "o"), item_id=item_id, platform="vmware", kind=kind,
                         name=name, verified_by="search", verified_at=self.clock(), status="determined",
                         candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase=name))
        self.store.put_object_ref(self.ctx, made)
        return made

    def measure(self, key: str, label: str, unit: str | None, *, kind: str = "metric") -> MeasureRef:
        made = MeasureRef(ref=self.store.allocate_ref(self.ctx, "m" if kind == "metric" else "p"), measure_kind=kind,
                          grain=Grain(platform="vmware", kind="vm"), key=key, unit=unit, label=label,
                          source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities"))
        self.store.put_measure_ref(self.ctx, made)
        return made

    def result(self, tool: str, data: Any, *, shape: str = "rows", window: Any = None, subject: Subject,
               summary: dict[str, Any] | None = None, values_mode: str | None = None, args: dict | None = None,
               columns: list[Column] = (), fresh: bool = True) -> Result:
        ref = self.store.allocate_ref(self.ctx, "r")
        now = self.clock()
        kept = self.store.put_result(self.ctx, Result(
            ref=ref, tool=tool, recipe=Recipe(tool=tool, args=dict(args or {}), window=window), subject=subject,
            shape=shape, columns=list(columns), row_count=1, summary=dict(summary or {}), window=window,
            values_mode=values_mode, complete=True, freshness=Freshness(read_at=now), data=pending_data(now),
            created_at=now), data)
        if fresh:
            self.fresh.add(ref)
        return kept

    def compose(self, *drafts: dict[str, Any]) -> dict[str, Any]:
        env = ComposeEnv(ctx=self.ctx, store=self.store, ng=self.ng, clock=self.clock, turn_seq=1,
                         catalog=StaticCatalog(), fresh_results=set(self.fresh))
        message = build_message(compose_answer(list(drafts), env), thread_id=self.ctx.thread_id, turn_seq=1,
                                created_at=self.clock(), trace=[], usage=None, turn_ms=0)
        assert not schemas.errors(message, "message"), schemas.errors(message, "message")
        return message


def _held(store, ctx, clock, fake_ng) -> Held:
    return Held(store, ctx, clock, fake_ng)


def _stepped(held: Held, *, values: str = "max", days: int = 3, gap: int | None = None):
    array = held.obj("NIMBLE-AF40-PROD01", "nimble-1", kind="volume")
    iops = held.measure("iops", "IOPS", "IOPS")
    period = {**WEEK, "step": {"every": "day", "values": values}}
    window = window_of(period, timezone=held.ctx.timezone, now_ms=held.clock(), steps=True)
    steps = []
    for day in range(days):
        start = window.from_ + day * DAY_MS
        value = None if day == gap else 80.0 + day
        at = start + 10 * 3_600_000 if values != "avg" and value is not None else None
        steps.append({"from": start, "to": start + DAY_MS, "label": f"Day {day + 1}", "partial": day == days - 1,
                      "value": value, "text": "no value" if value is None else f"{value:g} IOPS", "at": at,
                      "samples": 0 if value is None else 288})
    points = [[cell["at"] if cell["at"] is not None else cell["from"], cell["value"]] for cell in steps]
    result = held.result("read_series", {"series": [{"item_id": array.item_id, "object_ref": array.ref,
                                                     "name": array.name, "unit": "IOPS", "points": points,
                                                     "steps": steps}]},
                         shape="series", window=window, subject=Subject(object_refs=[array.ref],
                                                                        measure_refs=[iops.ref]),
                         summary={"step": {"every": "day", "values": values, "steps": days}, "bucket_minutes": 1440},
                         values_mode=values, args={"period": period, "measure_ref": iops.ref})
    return array, iops, result


def test_the_peak_of_each_day_is_answered_with_every_day_and_the_time_of_each_peak(store, ctx, clock, fake_ng):
    held = _held(store, ctx, clock, fake_ng)
    array, iops, result = _stepped(held)
    message = held.compose({"kind": "value", "result_refs": [result.ref], "subject": {"object_refs": [array.ref],
                                                                                       "selection_ref": None}})
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["values_mode"] == "max"
    assert [cell["value"]["number"] for cell in claim["steps"]] == [80.0, 81.0, 82.0]
    assert "the highest sample of each day: Day 1 80 IOPS at 10:00; Day 2 81 IOPS at 10:00" in claim["text"]
    assert "(part of it)" in claim["text"]  # the last day is not over yet
    [block] = message["blocks"]
    assert block["type"] == "table" and block["config"]["total_rows"] == 3
    assert [column["label"] for column in block["config"]["columns"]][-1] == "Time of the sample"
    assert block["config"]["rows_inline"][0][:2] == ["Day 1", 80.0]


def test_the_average_of_each_day_is_said_for_its_day_never_as_a_moment(store, ctx, clock, fake_ng):
    held = _held(store, ctx, clock, fake_ng)
    array, _iops, result = _stepped(held, values="avg", gap=1)
    [claim] = held.compose({"kind": "value", "result_refs": [result.ref],
                            "subject": {"object_refs": [array.ref], "selection_ref": None}})["claims"]
    assert "the average of each day: Day 1 80 IOPS; Day 2 no sample; Day 3 82 IOPS" in claim["text"]
    assert " at " not in claim["text"].split(":", 1)[1]
    assert all(cell["at"] is None for cell in claim["steps"])


def test_a_pick_over_the_steps_is_still_one_value(store, ctx, clock, fake_ng):
    """The counterpart: a draft that picks (the highest of the days) is one value, said with its time."""
    held = _held(store, ctx, clock, fake_ng)
    array, _iops, result = _stepped(held)
    [claim] = held.compose({"kind": "value", "result_refs": [result.ref], "row": {"object_ref": array.ref,
                                                                                  "pick": "max"}})["claims"]
    assert claim["value"]["number"] == 82.0 and "steps" not in claim


def test_a_series_not_read_step_by_step_is_not_cut_into_days(store, ctx, clock, fake_ng):
    """The counterpart: "CPU over the last week" without "per day" is one series, never a table of days."""
    held = _held(store, ctx, clock, fake_ng)
    app = held.obj("app01", "vm-1")
    cpu = held.measure("cpu_util", "CPU", "%")
    window = window_of({"kind": "rolling", "rolling": "lastWeek"}, timezone=ctx.timezone, now_ms=clock())
    result = held.result("read_series", {"series": [{"item_id": app.item_id, "object_ref": app.ref, "name": "app01",
                                                     "unit": "%", "points": [[window.from_ + 3_600_000, 20.0],
                                                                             [window.from_ + 7_200_000, 30.0]]}]},
                         shape="series", window=window, subject=Subject(object_refs=[app.ref],
                                                                        measure_refs=[cpu.ref]),
                         summary={"bucket_minutes": 60})
    message = held.compose({"kind": "value", "result_refs": [result.ref], "row": {"object_ref": app.ref}})
    [claim] = message["claims"]
    # one series with its sentence above it, never a table of days
    assert "steps" not in claim and [block["type"] for block in message["blocks"]] == ["text", "timeseries"]
    assert not any(block["type"] == "table" for block in message["blocks"])


def test_steps_too_many_for_the_block_are_drawn_as_their_chart(store, ctx, clock, fake_ng):
    held = _held(store, ctx, clock, fake_ng)
    array, _iops, result = _stepped(held, days=24)
    message = held.compose({"kind": "value", "result_refs": [result.ref], "row": {"object_ref": array.ref}})
    [claim] = message["claims"]
    assert len(claim["steps"]) == 24 and claim["text"].endswith("; and 17 more.")
    [block] = message["blocks"]
    assert block["type"] == "timeseries" and len(block["config"]["series"][0]["points_inline"]) == 24


def _compared(held: Held, *, reading: str | None):
    app = held.obj("app01", "vm-1")
    cpu = held.measure("cpu_util", "CPU", "%")
    first = window_of({"kind": "rolling", "rolling": "lastWeek"}, timezone=held.ctx.timezone, now_ms=held.clock())
    second = window_of({"kind": "rolling", "rolling": "lastWeek", "count": 2}, timezone=held.ctx.timezone,
                       now_ms=held.clock())
    row = {"item_id": app.item_id, "object_ref": app.ref, "name": "app01", "unit": "%", "value": 30.0,
           "text": "30 %", "compare_value": 40.0, "compare_text": "40 %", "change": -10.0, "direction": "down"}
    summary = {"reading": reading} if reading else {}
    windows = [first.to_json(), second.to_json()] if reading else [first.to_json()]
    result = held.result("read_metrics", {"rows": [row], "set": None, "windows": windows}, window=first,
                         subject=Subject(object_refs=[app.ref], measure_refs=[cpu.ref]), summary=summary,
                         values_mode="avg", args={"measure_ref": cpu.ref})
    return app, cpu, result


def test_an_answer_over_two_windows_says_which_reading_of_the_change_it_is(store, ctx, clock, fake_ng):
    held = _held(store, ctx, clock, fake_ng)
    reading = "the last 7 days, against the 7 days before them"
    app, _cpu, result = _compared(held, reading=reading)
    message = held.compose({"kind": "value", "result_refs": [result.ref], "row": {"object_ref": app.ref}})
    badges = [one["text"] for one in message["blocks"][0]["badges"]]
    assert f"Compared as {reading}." in badges


def test_a_read_of_one_window_says_no_reading(store, ctx, clock, fake_ng):
    held = _held(store, ctx, clock, fake_ng)
    app, _cpu, result = _compared(held, reading=None)
    message = held.compose({"kind": "value", "result_refs": [result.ref], "row": {"object_ref": app.ref}})
    assert not [one for one in message["blocks"][0]["badges"] if one["text"].startswith("Compared as")]


def test_the_newest_sample_before_a_short_window_is_an_offer_with_its_own_time(store, ctx, clock, fake_ng):
    held = _held(store, ctx, clock, fake_ng)
    app = held.obj("app01", "vm-1")
    cpu = held.measure("cpu_util", "CPU", "%")
    window = window_of({"kind": "rolling", "rolling": "lastMinute", "count": 5}, timezone=ctx.timezone,
                       now_ms=clock())
    said = ("the last 5 minutes (5 minutes) holds no sample of CPU for these objects: XorMon's samples of it are 20 "
            "minutes apart, longer than the window. The newest sample before the window's end is offered with the "
            "time it was taken; it is not the value of the window and is never said as one.")
    sample = {"item_id": app.item_id, "object_ref": app.ref, "name": "app01", "value": 31.5, "unit": "%",
              "text": "31.5 %", "time": clock() - 600_000}
    result = held.result("read_metrics", {"rows": [{"item_id": app.item_id, "object_ref": app.ref, "name": "app01",
                                                    "unit": "%", "value": None, "text": "no value"}],
                                          "set": None, "windows": [window.to_json()],
                                          "newest_before_window": {"said": said, "samples": [sample]}},
                         window=window, subject=Subject(object_refs=[app.ref], measure_refs=[cpu.ref]),
                         values_mode="avg", args={"measure_ref": cpu.ref})
    message = held.compose({"kind": "value", "result_refs": [result.ref], "row": {"object_ref": app.ref}})
    [claim] = message["claims"]
    # the window has no value: that is the answer, and 31.5 is never its value
    assert claim["kind"] == "unavailable" and "31.5" not in claim["text"]
    badges = [one["text"] for one in message["blocks"][0]["badges"]]
    assert any(text.startswith("The newest sample of app01, from ") and text.endswith(
        "was 31.5 %: before the window, not its value.") for text in badges)
    why = ("The last 5 minutes (5 minutes) holds no sample of CPU for these objects: XorMon's samples of it are 20 "
           "minutes apart, longer than the window.")
    assert why in badges
    assert not [one for one in message["claims"] if one["kind"] == "value"]


def test_a_property_named_state_is_said_as_a_configuration_property_apart_from_health(store, ctx, clock, fake_ng):
    held = _held(store, ctx, clock, fake_ng)
    server = held.obj("p10-srv-01", "p10-1", kind="server")
    state = held.measure("state", "State", None, kind="property")
    props = held.result("read_properties", {"rows": [{"item_id": server.item_id, "object_ref": server.ref,
                                                      "name": "p10-srv-01",
                                                      "properties": {"state": {"value": "operating"}}}],
                                            "read_at": clock()},
                        subject=Subject(object_refs=[server.ref]), args={"properties": ["state"],
                                                                         "property_refs": [state.ref]})
    health = held.result("health", {"rows": [{"item_id": server.item_id, "object_ref": server.ref,
                                              "name": "p10-srv-01", "state": "unknown", "as_of": clock()}]},
                         subject=Subject(object_refs=[server.ref]))
    message = held.compose({"kind": "property", "result_refs": [props.ref], "property": "state"},
                           {"kind": "state", "result_refs": [health.ref], "row": {"object_ref": server.ref}})
    texts = [claim["text"] for claim in message["claims"]]
    assert texts[0].startswith("p10-srv-01 Reported state: Operating (as read ")
    assert texts[1].startswith("p10-srv-01 health: unknown")
    assert "healthy" not in " ".join(texts)


def test_a_property_that_is_no_word_of_health_keeps_its_name(store, ctx, clock, fake_ng):
    """The counterpart: "Power state" and "OS" are not words of health alone, and are said as XorMon names them."""
    held = _held(store, ctx, clock, fake_ng)
    server = held.obj("p10-srv-01", "p10-1", kind="server")
    power = held.measure("power_state", "Power state", None, kind="property")
    props = held.result("read_properties", {"rows": [{"item_id": server.item_id, "object_ref": server.ref,
                                                      "name": "p10-srv-01",
                                                      "properties": {"power_state": {"value": "on"}}}],
                                            "read_at": clock()},
                        subject=Subject(object_refs=[server.ref]), args={"properties": ["power_state"],
                                                                         "property_refs": [power.ref]})
    [claim] = held.compose({"kind": "property", "result_refs": [props.ref], "property": "power_state"})["claims"]
    assert claim["text"].startswith("p10-srv-01 Power state: On (as read ")


def test_a_window_with_a_value_offers_no_sample_from_before_it(store, ctx, clock, fake_ng):
    """The counterpart: a window that holds its value says it, and nothing from before it is offered."""
    held = _held(store, ctx, clock, fake_ng)
    app = held.obj("app01", "vm-1")
    cpu = held.measure("cpu_util", "CPU", "%")
    window = window_of({"kind": "rolling", "rolling": "lastHour"}, timezone=ctx.timezone, now_ms=clock())
    result = held.result("read_metrics", {"rows": [{"item_id": app.item_id, "object_ref": app.ref, "name": "app01",
                                                    "unit": "%", "value": 12.0, "text": "12 %"}],
                                          "set": None, "windows": [window.to_json()]},
                         window=window, subject=Subject(object_refs=[app.ref], measure_refs=[cpu.ref]),
                         values_mode="avg", args={"measure_ref": cpu.ref})
    message = held.compose({"kind": "value", "result_refs": [result.ref], "row": {"object_ref": app.ref}})
    assert message["claims"][0]["value"]["number"] == 12.0
    assert not [one for one in message["blocks"][0]["badges"] if "newest sample" in one["text"]]
