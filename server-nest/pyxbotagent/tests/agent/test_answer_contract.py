"""What a stored result can tell an answer: nothing is re-asked of the draft, and a result that doesn't answer the
question is never dressed up as one. Results are built in the shapes the tools write; every name, id and number is a
placeholder."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer, measure_name
from pyxbotagent.core import schemas
from pyxbotagent.core.envelope import EMPTY_MEANINGS
from pyxbotagent.core.model import Grain
from pyxbotagent.core.parts import EmptyMeaning, Narrowed
from pyxbotagent.core.period import window_of
from pyxbotagent.core.refs import (Column, Filter, Freshness, GrainCount, MeasureOrigin, MeasureRef, ObjectRef, Order,
                             Origin, Parent, Recipe, Result, Selection, SelectionOrigin, Subject, pending_data)
from pyxbotagent.testing import StaticCatalog

TODAY = {"kind": "calendar", "calendar": "today"}
THIS_WEEK = {"kind": "calendar", "calendar": "this_week"}
LAST_WEEK = {"kind": "calendar", "calendar": "last_week"}
DAY_MS = 86_400_000
#: Words a person never reads about a draft that failed.
CHECK_WORDS = ("does not back", "cannot be compared", "was not empty", "draft", "row_b", "R-", "r_", "missing_ids")


class World:
    """Refs and results kept the way the tools keep them, and the composer over them."""

    def __init__(self, store, ctx, clock) -> None:
        self.store, self.ctx, self.clock = store, ctx, clock
        self.fresh: set[str] = set()

    def obj(self, name: str, item_id: str, *, platform: str = "vmware", kind: str = "vm",
            parent: str | None = None) -> ObjectRef:
        made = ObjectRef(ref=self.store.allocate_ref(self.ctx, "o"), item_id=item_id, platform=platform, kind=kind,
                         name=name, parent=Parent(item_id=f"p-{parent}", name=parent) if parent else None,
                         verified_by="search", verified_at=self.clock(), status="determined", candidates_found=1,
                         origin=Origin(turn_seq=1, how="named", phrase=name))
        self.store.put_object_ref(self.ctx, made)
        return made

    def measure(self, *, key: str = "cpu_usage_proc", label: str = "Usage", unit: str | None = "%",
                kind: str = "metric") -> MeasureRef:
        made = MeasureRef(ref=self.store.allocate_ref(self.ctx, "m" if kind == "metric" else "p"), measure_kind=kind,
                          grain=Grain(platform="vmware", kind="vm"), key=key, unit=unit, label=label,
                          source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities"))
        self.store.put_measure_ref(self.ctx, made)
        return made

    def window(self, period: dict[str, Any] = TODAY):
        return window_of(period, timezone=self.ctx.timezone, now_ms=self.clock())

    def result(self, tool: str, data: Any, *, args: dict[str, Any] | None = None, shape: str = "rows",
               window: Any = None, values_mode: str | None = None, columns: list[Column] | None = None,
               empty: EmptyMeaning | None = None, narrowed: Narrowed | None = None, complete: bool = True,
               subject: Subject | None = None, summary: dict[str, Any] | None = None,
               missing: list[str] | None = None) -> Result:
        now = self.clock()
        made = Result(ref=self.store.allocate_ref(self.ctx, "r"), tool=tool,
                      recipe=Recipe(tool=tool, args=dict(args or {}), window=window), subject=subject or Subject(),
                      shape=shape, columns=list(columns or []), summary=dict(summary or {}), window=window,
                      values_mode=values_mode, empty=empty, narrowed=narrowed, missing_ids=list(missing or []),
                      complete=complete, freshness=Freshness(read_at=now), data=pending_data(now), created_at=now)
        kept = self.store.put_result(self.ctx, made, data)
        self.fresh.add(kept.ref)
        return kept

    def selection(self, item_ids: list[str], *, result: Result, filters: list[Filter] | None = None) -> Selection:
        made = Selection(ref=self.store.allocate_ref(self.ctx, "s"), recipe=result.recipe, item_ids=item_ids,
                         grains=[GrainCount(platform="vmware", kind="vm", count=len(item_ids))] if item_ids else [],
                         order=Order(label="in the order XorMon listed them"), filters=list(filters or []), complete=True,
                         total_count=len(item_ids), origin=SelectionOrigin(turn_seq=1, operation="tool"),
                         result_ref=result.ref, created_at=self.clock())
        self.store.put_selection(self.ctx, made)
        return made

    def compose(self, *drafts: dict[str, Any]) -> dict[str, Any]:
        env = ComposeEnv(ctx=self.ctx, store=self.store, ng=None, clock=self.clock, turn_seq=1,
                         catalog=StaticCatalog(), fresh_results=set(self.fresh))
        composed = compose_answer(list(drafts), env)
        message = build_message(composed, thread_id=self.ctx.thread_id, turn_seq=1, created_at=self.clock(),
                                trace=[], usage=None, turn_ms=0)
        problems = schemas.errors(message, "message")
        assert not problems, problems
        return message


@pytest.fixture
def world(store, ctx, clock) -> World:
    return World(store, ctx, clock)


def _row(obj: ObjectRef, value: float | None, unit: str = "%", **extra: Any) -> dict[str, Any]:
    return {"item_id": obj.item_id, "object_ref": obj.ref, "name": obj.name, "platform": obj.platform,
            "kind": obj.kind, "unit": unit, "value": value, "text": None if value is None else f"{value:g} {unit}",
            **extra}


def _texts(message: dict[str, Any]) -> str:
    return " ".join([one["text"] for one in message["claims"]]
                    + [json.dumps(block, ensure_ascii=False) for block in message["blocks"]])


def _power_read(world: World, *, two_periods: bool) -> tuple[ObjectRef, MeasureRef, Result]:
    host = world.obj("esxi-04.dr.lab.local", "esx-04", kind="esxi")
    power = world.measure(key="power", label="Power usage", unit="W")
    this_week, last_week = world.window(THIS_WEEK), world.window(LAST_WEEK)
    row = _row(host, 327.8, "W", **({"compare_value": 306.5, "compare_text": "306.5 W"} if two_periods else {}))
    windows = [this_week.to_json()] + ([last_week.to_json()] if two_periods else [])
    args = {"subject": {"object_ref": host.ref}, "measure_ref": power.ref, "period": THIS_WEEK,
            **({"compare_period": LAST_WEEK} if two_periods else {})}
    result = world.result("read_metrics", {"rows": [row], "set": None, "windows": windows}, args=args,
                          window=this_week, values_mode="avg",
                          subject=Subject(object_refs=[host.ref], measure_refs=[power.ref]))
    return host, power, result


def test_a_read_of_two_periods_is_compared_across_them_when_the_draft_names_one_side(world):
    host, _power, result = _power_read(world, two_periods=True)
    message = world.compose({"kind": "comparison", "result_refs": [result.ref], "row": {"object_ref": host.ref}})
    [claim] = message["claims"]
    assert claim["kind"] == "comparison" and claim["verification"]["passed"], claim
    # the change runs from the earlier period to the later one, both copied from the read
    assert [side["value"]["number"] for side in claim["sides"]] == [306.5, 327.8]
    assert claim["delta"]["direction"] == "up"
    assert claim["text"].startswith("Power usage of esxi-04.dr.lab.local: last calendar week")
    assert " → this week so far" in claim["text"]


def test_a_read_of_one_period_stays_one_side_and_says_so_in_plain_words(world):
    host, _power, result = _power_read(world, two_periods=False)
    message = world.compose({"kind": "comparison", "result_refs": [result.ref], "row": {"object_ref": host.ref}})
    [claim] = message["claims"]
    assert claim["kind"] == "unavailable" and claim["verification"]["failed"][0].startswith("R-COMPARABLE")
    assert claim["text"].startswith("I could not answer this for esxi-04.dr.lab.local: I read Power usage of "
                                    "esxi-04.dr.lab.local this week so far")
    assert "but only one side of the comparison. You can ask me to show Power usage of esxi-04.dr.lab.local this " \
           "week so far" in claim["text"]
    assert claim["reason_code"] == "internal_error"
    assert not any(word in claim["text"] for word in CHECK_WORDS)


def _two_libraries(world: World) -> tuple[ObjectRef, ObjectRef, MeasureRef, Result]:
    first, second = world.obj("lib-1", "tape-1", platform="quantum", kind="library"), \
        world.obj("lib-2", "tape-2", platform="quantum", kind="library")
    capacity = world.measure(key="capacity_used", label="Capacity used", unit="TB")
    window = world.window()
    result = world.result("read_metrics", {"rows": [_row(first, 55.0, "TB")], "set": None,
                                           "windows": [window.to_json()]},
                          args={"subject": {"object_refs": [first.ref, second.ref]}, "measure_ref": capacity.ref},
                          window=window, values_mode="avg", complete=False, missing=[second.item_id],
                          subject=Subject(object_refs=[first.ref, second.ref], measure_refs=[capacity.ref]))
    return first, second, capacity, result


def test_an_object_a_read_came_back_without_is_said_for_it_beside_the_values_of_the_others(world):
    first, second, capacity, result = _two_libraries(world)
    message = world.compose({"kind": "value", "result_refs": [result.ref], "row": {"object_ref": first.ref}},
                            {"kind": "absence", "result_refs": [result.ref], "subject": {"object_refs": [second.ref]}})
    value, absence = message["claims"]
    assert value["kind"] == "value" and value["verification"]["passed"]
    assert absence["kind"] == "absence" and absence["verification"]["passed"], absence
    assert absence["text"].startswith(f"XorMon has no value of {measure_name(capacity)} for lib-2 today so far (")
    assert absence["subject"]["object_refs"] == [second.ref]
    # the tool's own statement stays in the claim for the assistant; the person never reads its field names
    assert absence["statement"] == EMPTY_MEANINGS["read_metrics/objects"][0]
    assert "missing_ids" not in _texts(message)


def test_an_absence_naming_none_is_said_for_the_one_object_the_read_came_back_without(world):
    first, second, capacity, result = _two_libraries(world)
    message = world.compose({"kind": "value", "result_refs": [result.ref], "row": {"object_ref": first.ref}},
                            {"kind": "absence", "result_refs": [result.ref]})
    _value, absence = message["claims"]
    assert absence["kind"] == "absence" and absence["verification"]["passed"], absence
    assert absence["subject"]["object_refs"] == [second.ref]
    assert absence["text"].startswith(f"XorMon has no value of {measure_name(capacity)} for lib-2 today so far (")


def test_an_object_with_a_value_is_never_said_to_have_none(world):
    first, _second, _capacity, result = _two_libraries(world)
    message = world.compose({"kind": "absence", "result_refs": [result.ref], "subject": {"object_refs": [first.ref]}})
    [claim] = message["claims"]
    assert claim["kind"] == "unavailable" and claim["verification"]["failed"][0].startswith("R-EMPTY-STATEMENT")
    # the rule rejected what the draft said; the person hears only that no answer was made, and what to ask instead
    assert "could not put an answer together from it" in claim["text"]
    assert claim["text"].endswith("You can ask me to show Capacity used of lib-1 and lib-2 today so far.")
    assert claim["reason_code"] == "internal_error" and claim["reason"].endswith("could not put an answer together "
                                                                                 "from it.")
    assert "cannot be said" not in claim["text"] and "not empty" not in claim["text"]
    assert "55" not in claim["text"]


def _narrowed(world: World, kept: int) -> tuple[Selection, Result]:
    vms = [world.obj(f"vm-{index}", f"vm-{index}") for index in range(10)]
    listing = world.result("list_objects", [{"item_id": one.item_id, "name": one.name} for one in vms],
                           args={"scope": {"kind": "vm"}}, subject=Subject(scope={"kind": "vm"}))
    whole = world.selection([one.item_id for one in vms], result=listing)
    conditions = [{"key": "ip_address", "op": "ge", "value": "10.22"},
                  {"key": "ip_address", "op": "le", "value": "12.22"}]
    passed = vms[:kept]
    empty = None if kept else EmptyMeaning(statement='No member of the list matched "ip_address from '
                                                     '10.22 to 12.22".', does_not_mean=["none exist"])
    result = world.result("narrow_selection", [{"item_id": one.item_id, "object_ref": one.ref, "name": one.name}
                                                for one in passed],
                          args={"selection_ref": whole.ref, "conditions": conditions},
                          narrowed=Narrowed(by="ip_address from 10.22 to 12.22", asked=10, outside=10 - kept),
                          empty=empty, columns=[Column(key="name", label="Name", kind="text")],
                          subject=Subject(selection_ref=whole.ref))
    narrowed = world.selection([one.item_id for one in passed], result=result,
                               filters=[Filter(key=one["key"], op=one["op"], value=one["value"], source="narrow")
                                        for one in conditions])
    return narrowed, result


@pytest.mark.parametrize("kind", ["absence", "count"])
def test_a_narrowing_that_kept_nothing_is_said_as_none_passed_whatever_was_drafted(world, kind):
    narrowed, result = _narrowed(world, kept=0)
    message = world.compose({"kind": kind, "result_refs": [result.ref], "subject": {"selection_ref": narrowed.ref}})
    [claim] = message["claims"]
    assert claim["kind"] == "none_passed" and claim["verification"]["passed"], claim
    assert claim["text"] == 'None of the 10 objects matched "ip_address from 10.22 to 12.22".'
    # a filter that let nothing through never shows the set it filtered
    assert [block["type"] for block in message["blocks"]] == ["text"]
    assert "vm-3" not in _texts(message)


def test_a_narrowing_that_kept_some_counts_them_and_is_never_none(world):
    narrowed, result = _narrowed(world, kept=2)
    message = world.compose({"kind": "count", "result_refs": [result.ref], "subject": {"selection_ref": narrowed.ref}})
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["count"] == 2
    table = message["blocks"][0]
    assert table["type"] == "table" and table["config"]["total_rows"] == 2


def _properties(world: World) -> tuple[list[ObjectRef], MeasureRef, MeasureRef, Result]:
    vms = [world.obj(f"pve-vm-{index}", f"pve-{index}", platform="proxmox") for index in range(4)]
    memory = world.measure(key="maxmem", label="Max memory", unit="GB", kind="property")
    disk = world.measure(key="maxdisk", label="Max disk", unit="GB", kind="property")
    listing = world.result("list_objects", [{"item_id": one.item_id, "name": one.name} for one in vms],
                           subject=Subject(scope={"platform": "proxmox", "kind": "vm"}))
    whole = world.selection([one.item_id for one in vms], result=listing)
    rows = [{"item_id": one.item_id, "object_ref": one.ref, "name": one.name,
             "properties": {"maxmem": {"value": 4 * (index + 1), "unit": "GB", "text": f"{4 * (index + 1)} GB"},
                            "maxdisk": {"value": 32, "unit": "GB", "text": "32 GB"}}}
            for index, one in enumerate(vms)]
    result = world.result("read_properties", {"rows": rows, "read_at": world.clock()},
                          args={"subject": {"selection_ref": whole.ref}, "property_refs": [memory.ref, disk.ref]},
                          columns=[Column(key="name", label="Name", kind="text"),
                                   Column(key="properties.maxmem", label="Max memory", unit="GB", kind="number"),
                                   Column(key="properties.maxdisk", label="Max disk", unit="GB", kind="number")],
                          subject=Subject(selection_ref=whole.ref, measure_refs=[memory.ref, disk.ref]))
    return vms, memory, disk, result


def test_properties_read_for_a_set_without_one_object_are_the_table_of_that_read(world):
    _vms, _memory, _disk, result = _properties(world)
    message = world.compose({"kind": "property", "result_refs": [result.ref], "property": "maxmem"},
                            {"kind": "property", "result_refs": [result.ref], "property": "maxdisk"})
    assert [claim["kind"] for claim in message["claims"]] == ["property", "property"]
    assert all(claim["verification"]["passed"] for claim in message["claims"])
    [table] = message["blocks"]
    assert table["type"] == "table" and table["config"]["total_rows"] == 4
    assert message["claims"][0]["text"].startswith("Max memory: pve-vm-0 4 GB, pve-vm-1 8 GB, pve-vm-2 12 GB and 1 "
                                                   "more (as read ")


def test_a_property_the_read_did_not_ask_for_is_never_shown_and_one_object_is_its_own_card(world):
    vms, _memory, _disk, result = _properties(world)
    [refused] = world.compose({"kind": "property", "result_refs": [result.ref], "property": "cpus"})["claims"]
    assert refused["kind"] == "unavailable" and refused["verification"]["failed"][0].startswith("R-PROPERTY-ASKED")
    one = world.compose({"kind": "property", "result_refs": [result.ref], "property": "maxmem",
                         "row": {"object_ref": vms[1].ref}})
    assert [block["type"] for block in one["blocks"]] == ["value"]
    assert one["claims"][0]["text"].startswith("pve-vm-1 Max memory: 8 GB (as read ")


def _iops_series(world: World, summary: dict[str, Any]) -> tuple[ObjectRef, Result]:
    array = world.obj("NIMBLE-01", "nb-1", platform="nimble", kind="storage")
    iops = world.measure(key="iops", label="IOPS", unit="IOPS")
    window = world.window(THIS_WEEK)
    points = [[window.from_ + day * DAY_MS, value] for day, value in enumerate((9000.0, 10013.0, 9500.0))]
    result = world.result("read_series", {"series": [{"item_id": array.item_id, "object_ref": array.ref,
                                                      "name": array.name, "unit": "IOPS", "points": points}]},
                          args={"subject": {"object_ref": array.ref}, "measure_ref": iops.ref}, shape="series",
                          window=window, summary=summary,
                          subject=Subject(object_refs=[array.ref], measure_refs=[iops.ref]))
    return array, result


def test_the_highest_of_daily_averages_is_said_as_that_days_average_never_as_a_peak(world):
    array, result = _iops_series(world, {"bucket_minutes": 1440, "step": {"every": "day", "values": "avg"}})
    message = world.compose({"kind": "value", "result_refs": [result.ref],
                             "row": {"object_ref": array.ref, "pick": "max"}})
    [claim] = message["claims"]
    assert claim["kind"] == "value" and claim["verification"]["passed"], claim
    assert "highest daily average 10013 IOPS on " in claim["text"]
    said = _texts(message).casefold()
    assert "maximum" not in said and "peak" not in json.dumps(message["blocks"][0]["config"]["stats"]).casefold()
    assert message["blocks"][0]["config"]["stats"] is None and claim["at"] is None


def test_a_series_of_samples_keeps_its_peak_and_the_time_it_was_reached(world):
    # five-minute points are NG's own samples: their highest is a peak at a moment
    array, result = _iops_series(world, {"bucket_minutes": 5})
    message = world.compose({"kind": "value", "result_refs": [result.ref],
                             "row": {"object_ref": array.ref, "pick": "max"}})
    [claim] = message["claims"]
    assert "maximum 10013 IOPS at " in claim["text"] and claim["at"] is not None
    assert message["blocks"][0]["config"]["stats"]["peak"]["value"]["number"] == 10013.0


def test_the_highest_of_hourly_averages_is_said_as_that_hours_average_never_as_a_peak(world):
    # counterpart: hourly points are averages of NG's samples, whose highest went higher than any of them
    array, result = _iops_series(world, {"bucket_minutes": 60})
    message = world.compose({"kind": "value", "result_refs": [result.ref],
                             "row": {"object_ref": array.ref, "pick": "max"}})
    [claim] = message["claims"]
    assert claim["verification"]["passed"], claim
    assert "highest hourly average 10013 IOPS in the hour from " in claim["text"]
    said = _texts(message).casefold()
    assert "maximum" not in said and "peak" not in said
    assert message["blocks"][0]["config"]["stats"] is None and claim["at"] is None


def test_a_reports_schedule_is_said_in_words_never_as_raw_json(world):
    result = world.result("reports", {"rows": [{"name": "Weekly capacity", "schedule": {"freq": "daily",
                                                                                          "time": "06:00"}}]},
                          args={"op": "detail"})
    message = world.compose({"kind": "property", "result_refs": [result.ref], "property": "schedule",
                             "row": {"position": 0}})
    [claim] = message["claims"]
    assert claim["verification"]["passed"], claim
    assert "Freq: Daily; Time: 06:00" in claim["text"]
    [block] = message["blocks"]
    assert all('{"' not in text for text in (claim["text"], block["fallback_text"],
                                             block["config"]["value"]["text"]))
    # a structure NG keeps as JSON text is said in words the same way
    kept_as_text = world.result("reports", {"rows": [{"name": "Monthly", "schedule": '{"freq": "monthly"}'}]},
                                args={"op": "detail"})
    [said] = world.compose({"kind": "property", "result_refs": [kept_as_text.ref], "property": "schedule",
                            "row": {"position": 0}})["claims"]
    assert "Freq: Monthly" in said["text"] and '{"' not in said["text"]
