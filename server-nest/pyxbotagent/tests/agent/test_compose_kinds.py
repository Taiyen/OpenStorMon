from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.agent.loop import _draft_problems
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer, page_of
from pyxbotagent.compose.sentences import distribution_sentence
from pyxbotagent.core import schemas
from pyxbotagent.core.model import Grain
from pyxbotagent.core.parts import EmptyMeaning, Narrowed
from pyxbotagent.core.period import window_of
from pyxbotagent.core.refs import (Column, Freshness, GrainCount, MeasureOrigin, MeasureRef, ObjectRef, Order, Origin,
                             Parent, Recipe, Result, Selection, SelectionOrigin, Subject, pending_data)
from pyxbotagent.testing import StaticCatalog

HOUR_MS = 3_600_000
TODAY = {"kind": "calendar", "calendar": "today"}
LAST_WEEK = {"kind": "calendar", "calendar": "last_week"}


class World:
    def __init__(self, store, ctx, clock, fake_ng) -> None:
        self.store, self.ctx, self.clock, self.ng = store, ctx, clock, fake_ng
        self.fresh: set[str] = set()

    def obj(self, name: str, item_id: str, *, platform: str = "vmware", kind: str = "vm", parent: str | None = None,
            status: str = "determined", found: int = 1, phrase: str | None = None, how: str = "named") -> ObjectRef:
        ref = self.store.allocate_ref(self.ctx, "o")
        made = ObjectRef(ref=ref, item_id=item_id, platform=platform, kind=kind, name=name,
                         parent=Parent(item_id=f"p-{parent}", name=parent) if parent else None,
                         verified_by="search", verified_at=self.clock(), status=status, candidates_found=found,
                         origin=Origin(turn_seq=1, how=how, phrase=phrase or name))
        self.store.put_object_ref(self.ctx, made)
        return made

    def metric(self, *, key: str = "cpu_usage_proc", label: str | None = "Usage", unit: str | None = "%",
               kind: str = "metric") -> MeasureRef:
        ref = self.store.allocate_ref(self.ctx, "m" if kind == "metric" else "p")
        made = MeasureRef(ref=ref, measure_kind=kind, grain=Grain(platform="vmware", kind="vm"), key=key, unit=unit,
                          label=label, source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities"))
        self.store.put_measure_ref(self.ctx, made)
        return made

    def window(self, period: dict[str, Any] = TODAY, **extra: Any):
        return window_of(period, timezone=self.ctx.timezone, now_ms=self.clock(), **extra)

    def result(self, tool: str, data: Any, *, args: dict[str, Any] | None = None, shape: str = "rows",
               window: Any = None, values_mode: str | None = None, columns: list[Column] | None = None,
               empty: EmptyMeaning | None = None, narrowed: Narrowed | None = None, complete: bool = True,
               subject: Subject | None = None, summary: dict[str, Any] | None = None, rows: int = 0,
               latest: int | None = None) -> Result:
        ref = self.store.allocate_ref(self.ctx, "r")
        now = self.clock()
        result = Result(ref=ref, tool=tool, recipe=Recipe(tool=tool, args=dict(args or {}), window=window),
                        subject=subject or Subject(), shape=shape, columns=list(columns or []), row_count=rows,
                        summary=dict(summary or {}), window=window, values_mode=values_mode, empty=empty,
                        narrowed=narrowed, complete=complete,
                        freshness=Freshness(read_at=now, latest_sample_at=latest), data=pending_data(now),
                        created_at=now)
        kept = self.store.put_result(self.ctx, result, data)
        self.fresh.add(ref)
        return kept

    def selection(self, item_ids: list[str], *, result: Result, complete: bool = True, total: int | None = None,
                  filters: list[Any] | None = None, grains: list[GrainCount] | None = None) -> Selection:
        ref = self.store.allocate_ref(self.ctx, "s")
        made = Selection(ref=ref, recipe=result.recipe, item_ids=item_ids, grains=list(grains or []),
                         order=Order(label="in the order XorMon listed them"), filters=list(filters or []),
                         complete=complete, total_count=len(item_ids) if total is None else total,
                         origin=SelectionOrigin(turn_seq=1, operation="tool"), result_ref=result.ref,
                         created_at=self.clock())
        self.store.put_selection(self.ctx, made)
        return made

    def compose(self, *drafts: dict[str, Any], freshness_s: int = 900):
        env = ComposeEnv(ctx=self.ctx, store=self.store, ng=self.ng, clock=self.clock, turn_seq=1,
                         catalog=StaticCatalog(), state_freshness_s=freshness_s, fresh_results=set(self.fresh))
        composed = compose_answer(list(drafts), env)
        message = build_message(composed, thread_id=self.ctx.thread_id, turn_seq=1, created_at=self.clock(),
                                trace=[], usage=None, turn_ms=0)
        problems = schemas.errors(message, "message")
        assert not problems, problems
        return message


@pytest.fixture
def world(store, ctx, clock, fake_ng) -> World:
    return World(store, ctx, clock, fake_ng)


def subject(*refs: str, selection: str | None = None) -> dict[str, Any]:
    return {"object_refs": list(refs), "selection_ref": selection}


def metric_row(obj: ObjectRef, value: float | None, **extra: Any) -> dict[str, Any]:
    return {"item_id": obj.item_id, "object_ref": obj.ref, "name": obj.name, "platform": obj.platform,
            "kind": obj.kind, "parent": obj.parent.name if obj.parent else None, "unit": "%", "value": value,
            "text": "no value" if value is None else f"{value:g} %", **extra}


METRIC_COLUMNS = [Column(key="name", label="Object", kind="text"),
                  Column(key="platform", label="Platform", kind="text"),
                  Column(key="value", label="Usage", unit="%", kind="number")]


def only(message: dict[str, Any]) -> dict[str, Any]:
    assert len(message["claims"]) == 1, message["claims"]
    return message["claims"][0]


def failed_rule(claim: dict[str, Any]) -> str:
    assert claim["kind"] == "unavailable" and not claim["verification"]["passed"], claim
    return claim["verification"]["failed"][0].split(":", 1)[0]


def test_a_value_names_its_measure_with_the_family_its_key_says(world):
    app = world.obj("app01", "vm-1")
    cpu = world.metric()
    window = world.window()
    result = world.result("read_metrics", {"rows": [metric_row(app, 25.0)], "set": None, "windows": [window.to_json()]},
                          args={"measure_ref": cpu.ref, "period": TODAY}, window=window, values_mode="avg",
                          subject=Subject(object_refs=[app.ref], measure_refs=[cpu.ref]), rows=1)
    message = world.compose({"kind": "value", "subject": subject(app.ref), "result_refs": [result.ref],
                             "measure_ref": cpu.ref, "row": {"object_ref": app.ref}})
    claim = only(message)
    assert claim["text"].startswith("CPU usage of app01 today so far (")
    block = message["blocks"][0]
    assert block["type"] == "value" and block["config"]["measure"]["label"] == "CPU usage"
    assert message["standing"]["text"] == "Follow-up questions will be about CPU usage of app01 today so far, unless you say otherwise"


def test_the_newest_value_says_when_its_sample_was_taken(world, clock):
    app = world.obj("pve001", "px-1", platform="proxmox")
    cpu = world.metric(key="cpu", label="CPU %")
    window = world.window({"kind": "latest"})
    sample = clock() - 5 * 60_000
    result = world.result("read_metrics", {"rows": [metric_row(app, 16.0)], "set": None}, window=window,
                          values_mode="last", subject=Subject(object_refs=[app.ref], measure_refs=[cpu.ref]),
                          rows=1, latest=sample)
    claim = only(world.compose({"kind": "value", "subject": subject(app.ref), "result_refs": [result.ref],
                                "measure_ref": cpu.ref, "row": {"object_ref": app.ref}}))
    assert claim["at"] == sample
    assert claim["text"].endswith("latest 16 % as of Sep 24 09:55.")


def test_a_value_of_a_series_is_drawn_as_a_chart_with_its_stats(world):
    app = world.obj("app01", "vm-1")
    cpu = world.metric()
    window = world.window()
    points = [[window.from_ + hour * HOUR_MS, value] for hour, value in enumerate([10.0, None, 97.5, 20.0])]
    result = world.result("read_series", {"series": [{"item_id": app.item_id, "object_ref": app.ref, "name": app.name,
                                                       "unit": "%", "points": points}]}, shape="series", window=window,
                          subject=Subject(object_refs=[app.ref], measure_refs=[cpu.ref]), rows=1)
    message = world.compose({"kind": "value", "subject": subject(app.ref), "result_refs": [result.ref],
                             "measure_ref": cpu.ref, "row": {"object_ref": app.ref, "pick": "max"}})
    claim = only(message)
    assert claim["value"]["number"] == 97.5 and claim["source"]["derived"] == {"operation": "max",
                                                                              "from_result": result.ref}
    block = message["blocks"][0]
    assert block["type"] == "timeseries"
    series = block["config"]["series"][0]
    assert series["points_inline"][1] == [points[1][0], None]  # a missing sample stays missing
    assert series["data_ref"] == {"ref": result.ref, "kind": "points", "total": 4, "series_index": 0,
                                  "page_size": 100, "state": "present"}
    assert block["config"]["stats"]["peak"]["value"]["number"] == 97.5


def test_a_total_over_a_set_is_a_value_of_the_set(world):
    cpu = world.metric()
    window = world.window()
    result = world.result("read_metrics", {"rows": [], "set": {"value": 120.0, "unit": "%", "text": "120 %",
                                                               "items_count": 12, "mode": "sum",
                                                               "items_dropped": {"acl": 0, "no_data": 2}}},
                          window=window, values_mode="avg", subject=Subject(measure_refs=[cpu.ref]))
    message = world.compose({"kind": "value", "subject": subject(), "result_refs": [result.ref],
                             "measure_ref": cpu.ref, "row": {}})
    claim = only(message)
    assert claim["kind"] == "value" and claim["values_mode"] == "sum"
    assert claim["text"].startswith("CPU usage across 14 objects") and claim["text"].endswith(
        ": total 120 % of the 12 that have a value (2 have no value, left out of the total).")
    assert any("2 objects" in badge["text"] for badge in message["blocks"][0]["badges"])


def _listing(world, names: list[str], *, complete: bool = True, total: int | None = None, filters=None):
    rows = [{"ref": None, "item_id": f"vm-{name}", "name": name, "class": "virtualization", "platform": "vmware",
             "kind": "vm", "parent": "cluster-a"} for name in names]
    result = world.result("list_objects", rows, args={"scope": {"platform": "vmware", "kind": "vm"}},
                          columns=[Column(key="name", label="Name", kind="text"),
                                   Column(key="platform", label="Platform", kind="text"),
                                   Column(key="kind", label="Kind", kind="text")],
                          empty=EmptyMeaning(statement="No object was returned for this request.",
                                             does_not_mean=["none exist"]) if not names else None,
                          complete=complete, subject=Subject(scope={"platform": "vmware", "kind": "vm"}),
                          summary={"count": total if total is not None else len(names)} if total else {},
                          rows=len(names))
    selection = world.selection([row["item_id"] for row in rows], result=result, complete=complete, total=total,
                                filters=filters, grains=[GrainCount(platform="vmware", kind="vm",
                                                                    count=total or len(names))])
    return result, selection


def test_a_count_is_the_whole_selection_and_shows_the_listing(world):
    result, selection = _listing(world, [f"app{number:02d}" for number in range(25)])
    message = world.compose({"kind": "count", "subject": subject(selection=selection.ref),
                             "result_refs": [result.ref]})
    claim = only(message)
    assert claim["count"] == 25 and claim["complete"] and not claim["count_only"]
    assert claim["text"] == "25 objects (vmware vm: 25)."
    block = message["blocks"][0]
    assert block["type"] == "table" and len(block["config"]["rows_inline"]) == 20
    assert block["config"]["data_ref"]["total"] == 25
    page = page_of(world.store.get_result(world.ctx, result.ref), world.store.read_result_data(world.ctx, result.ref),
                   offset=0, limit=20, access_checked_at=world.clock())
    assert page["rows"] == block["config"]["rows_inline"] and page["columns"] == block["config"]["columns"]
    assert not schemas.errors(page, "data-ref#/$defs/DataPage")


def test_a_count_of_part_of_a_set_is_refused_unless_ng_counted_the_whole(world):
    partial, selection = _listing(world, ["a", "b"], complete=False)
    claim = only(world.compose({"kind": "count", "subject": subject(selection=selection.ref),
                                "result_refs": [partial.ref]}))
    assert failed_rule(claim) == "R-COMPLETE"
    counted, selection = _listing(world, ["a", "b"], complete=False, total=900)
    claim = only(world.compose({"kind": "count", "subject": subject(selection=selection.ref),
                                "result_refs": [counted.ref]}))
    assert claim["count"] == 900 and "900 objects" in claim["text"]


def test_a_count_of_members_cut_short_is_not_a_count(world):
    rows = [{"object_ref": None, "item_id": f"vm-{number}", "name": f"app{number:02d}", "class": "virtualization",
             "platform": "vmware", "kind": "vm"} for number in range(30)]
    result = world.result("custom_groups", {"rows": rows, "group": {"custom_group_id": "7", "name": "Production"}},
                          args={"op": "members", "group": "Production"}, complete=False, summary={"count": 30},
                          rows=30)
    selection = world.selection([row["item_id"] for row in rows], result=result, complete=False)
    claim = only(world.compose({"kind": "count", "subject": subject(selection=selection.ref),
                                "result_refs": [result.ref]}))
    assert failed_rule(claim) == "R-COMPLETE"


def test_a_count_only_answer_says_no_rows_were_read(world):
    result = world.result("list_objects", {"count": 42, "count_only": True}, shape="value",
                          subject=Subject(scope={"platform": "vmware", "kind": "vm"}), summary={"count": 42,
                                                                                               "count_only": True})
    message = world.compose({"kind": "count", "subject": subject(), "result_refs": [result.ref]})
    claim = only(message)
    assert claim["count_only"] and claim["text"] == "XorMon counts 42 objects (vmware vm)."
    assert message["blocks"][0]["type"] == "value" and message["blocks"][0]["config"]["value"]["number"] == 42


def test_a_zero_count_is_the_empty_statement_and_never_under_a_filter(world):
    empty, selection = _listing(world, [])
    claim = only(world.compose({"kind": "count", "subject": subject(selection=selection.ref),
                                "result_refs": [empty.ref]}))
    # the person reads what was listed, by its platform and kind, never the statement written for the assistant
    assert claim["count"] == 0 and claim["text"] == "XorMon lists none of the vmware vms now."
    from pyxbotagent.core.refs import Filter
    filtered, selection = _listing(world, [], filters=[Filter(key="name", op="contains", value="x", source="user")])
    claim = only(world.compose({"kind": "count", "subject": subject(selection=selection.ref),
                                "result_refs": [filtered.ref]}))
    assert failed_rule(claim) == "R-COUNT-ZERO"


def test_a_ranking_says_its_order_and_of_how_many(world):
    cpu = world.metric()
    window = world.window()
    objs = [world.obj(f"vm{number}", f"vm-{number}") for number in range(4)]
    rows = [metric_row(objs[0], 97.0), metric_row(objs[1], 80.5), metric_row(objs[2], 61.0), metric_row(objs[3], None)]
    result = world.result("read_metrics", {"rows": rows, "set": None}, columns=METRIC_COLUMNS,
                          args={"measure_ref": cpu.ref, "ordering": {"direction": "desc", "limit": 4}},
                          window=window, values_mode="avg", narrowed=Narrowed(by="ranking", asked=120, outside=116),
                          summary={"order": "highest avg CPU usage first", "measure": {"key": cpu.key}},
                          subject=Subject(scope={"platform": "vmware"}, measure_refs=[cpu.ref]), rows=4)
    message = world.compose({"kind": "ranking", "subject": subject(), "result_refs": [result.ref], "top_n": 3})
    claim = only(message)
    assert claim["order"]["direction"] == "desc" and claim["of_total"] == 120
    assert [one["value"]["number"] for one in claim["top"]] == [97.0, 80.5, 61.0]
    assert claim["text"].startswith("Top 3 vms by CPU usage (highest average CPU usage first), today so far (")
    assert claim["text"].endswith(": 1. vm0 97 %; 2. vm1 80.5 %; 3. vm2 61 %; of 120.")
    block = message["blocks"][0]
    assert block["type"] == "table" and block["config"]["order"] == "highest average CPU usage first"
    assert len(block["config"]["rows_inline"]) == 3 and block["config"]["data_ref"]["total"] == 4


def test_two_objects_compare_in_one_window_with_the_delta_computed_here(world):
    cpu = world.metric()
    window = world.window()
    first, second = world.obj("app01", "vm-1"), world.obj("app02", "vm-2")
    result = world.result("read_metrics", {"rows": [metric_row(first, 25.0), metric_row(second, 40.5)]},
                          window=window, values_mode="avg", rows=2,
                          subject=Subject(object_refs=[first.ref, second.ref], measure_refs=[cpu.ref]))
    message = world.compose({"kind": "comparison", "subject": subject(first.ref, second.ref),
                             "result_refs": [result.ref], "measure_ref": cpu.ref,
                             "row": {"object_ref": first.ref}, "row_b": {"object_ref": second.ref}})
    claim = only(message)
    assert claim["delta"]["number"] == 15.5 and claim["delta"]["direction"] == "up"
    assert claim["text"].endswith(": app01 average 25 % vs app02 average 40.5 % (+15.5 percentage points).")
    assert message["blocks"][0]["type"] == "comparison"


def test_one_object_in_two_windows_runs_from_the_earlier_window(world):
    cpu = world.metric()
    today, last_week = world.window(), world.window(LAST_WEEK)
    app = world.obj("esxi-04", "esx-4", kind="esxi")
    row = metric_row(app, 46.0, compare_value=35.0, compare_text="35 %")
    result = world.result("read_metrics", {"rows": [row], "windows": [today.to_json(), last_week.to_json()]},
                          window=today, values_mode="avg", rows=1,
                          subject=Subject(object_refs=[app.ref], measure_refs=[cpu.ref]))
    claim = only(world.compose({"kind": "comparison", "subject": subject(app.ref), "result_refs": [result.ref],
                                "measure_ref": cpu.ref, "row": {"object_ref": app.ref},
                                "row_b": {"object_ref": app.ref}}))
    assert [one["value"]["number"] for one in claim["sides"]] == [35.0, 46.0]
    assert claim["text"].startswith("CPU usage of esxi-04: last calendar week, Monday to Sunday (")
    assert "→ today so far" in claim["text"] and claim["delta"]["number"] == 11.0


def test_a_side_singled_out_from_several_found_is_said_by_its_place(world):
    cpu = world.metric()
    window = world.window()
    first, second = world.obj("app01", "vm-1", found=2, parent="cluster-a"), world.obj("app02", "vm-2")
    world.obj("app01", "vm-9", found=2, parent="cluster-b", status="candidate")
    result = world.result("read_metrics", {"rows": [metric_row(first, 25.0), metric_row(second, 40.5)]},
                          window=window, values_mode="avg", rows=2,
                          subject=Subject(object_refs=[first.ref, second.ref], measure_refs=[cpu.ref]))
    claim = only(world.compose({"kind": "comparison", "subject": subject(first.ref, second.ref),
                                "result_refs": [result.ref], "measure_ref": cpu.ref,
                                "row": {"object_ref": first.ref}, "row_b": {"object_ref": second.ref}}))
    assert claim["text"].endswith(": app01 on cluster-a average 25 % vs app02 average 40.5 % "
                                  "(+15.5 percentage points).")
    today, last_week = world.window(), world.window(LAST_WEEK)
    # nothing else of its name is held: the words found three, so where it is says which one
    host = world.obj("esxi-04", "esx-4", kind="esxi", found=3, parent="dc-east")
    row = metric_row(host, 46.0, compare_value=35.0, compare_text="35 %")
    both = world.result("read_metrics", {"rows": [row], "windows": [today.to_json(), last_week.to_json()]},
                        window=today, values_mode="avg", rows=1,
                        subject=Subject(object_refs=[host.ref], measure_refs=[cpu.ref]))
    claim = only(world.compose({"kind": "comparison", "subject": subject(host.ref), "result_refs": [both.ref],
                                "measure_ref": cpu.ref, "row": {"object_ref": host.ref},
                                "row_b": {"object_ref": host.ref}}))
    assert claim["text"].startswith("CPU usage of esxi-04 on dc-east: last calendar week")


def test_sides_in_different_units_are_not_compared(world):
    cpu = world.metric()
    window = world.window()
    first, second = world.obj("app01", "vm-1"), world.obj("app02", "vm-2")
    rows = [metric_row(first, 25.0), {**metric_row(second, 4.0), "unit": "GHz"}]
    result = world.result("read_metrics", {"rows": rows}, window=window, values_mode="avg", rows=2,
                          subject=Subject(object_refs=[first.ref, second.ref], measure_refs=[cpu.ref]))
    claim = only(world.compose({"kind": "comparison", "subject": subject(first.ref, second.ref),
                                "result_refs": [result.ref], "measure_ref": cpu.ref,
                                "row": {"object_ref": first.ref}, "row_b": {"object_ref": second.ref}}))
    assert failed_rule(claim) == "R-COMPARABLE"


def _health(world, obj: ObjectRef, row: dict[str, Any], tool: str = "health") -> Result:
    return world.result(tool, {"rows": [{"item_id": obj.item_id, "object_ref": obj.ref, "name": obj.name, **row}]},
                        subject=Subject(object_refs=[obj.ref]), rows=1)


def test_a_state_is_the_word_of_the_exact_objects_row_with_its_time(world, clock):
    app = world.obj("array01", "st-1", platform="storwize", kind="device")
    fresh = _health(world, app, {"status": "warning", "time": clock() - 60_000})
    message = world.compose({"kind": "state", "subject": subject(app.ref), "result_refs": [fresh.ref],
                             "row": {"object_ref": app.ref}})
    claim = only(message)
    assert claim["state"] == "warning" and claim["fresh"]
    assert claim["text"] == "array01 health: warning (as of Sep 24 09:59)."
    block = message["blocks"][0]
    assert block["config"]["status"] == "warning" and block["config"]["status_palette"] == "health"


def test_a_state_without_a_time_is_not_fresh_and_says_so(world, clock):
    app = world.obj("array01", "st-1", platform="storwize", kind="device")
    untimed = _health(world, app, {"status": "ok"})
    claim = only(world.compose({"kind": "state", "subject": subject(app.ref), "result_refs": [untimed.ref],
                                "row": {"object_ref": app.ref}}))
    assert claim["as_of"] is None and not claim["fresh"] and claim["text"].endswith("(time not given).")
    old = _health(world, app, {"status": "ok", "time": clock() - 3 * HOUR_MS})
    message = world.compose({"kind": "state", "subject": subject(app.ref), "result_refs": [old.ref],
                             "row": {"object_ref": app.ref}})
    claim = only(message)
    assert not claim["fresh"] and "older than 15 min" in claim["text"]
    assert any(badge["kind"] == "stale" for badge in message["blocks"][0]["badges"])


def test_an_active_alert_is_active_as_of_ngs_moment_and_says_since_when(world, clock):
    app = world.obj("app01", "vm-1")
    computed = clock() - 60_000
    row = {"platform": "vmware", "kind": "vm", "state": "active", "level": "critical", "metric": "cpu_usage_proc",
           "metric_label": "CPU usage", "unit": "%", "limit": 95, "overlimit": 3, "triggered_at": clock() - HOUR_MS,
           "rule_id": "7", "group": "VM CPU", "group_id": "3", "as_of": computed}
    alert = world.result("alerts_active", {"rows": [{"item_id": app.item_id, "object_ref": app.ref, "name": app.name,
                                                     **row}], "events": [], "as_of": computed},
                         subject=Subject(object_refs=[app.ref]), rows=1)
    claim = only(world.compose({"kind": "state", "subject": subject(app.ref), "result_refs": [alert.ref],
                                "row": {"object_ref": app.ref}}))
    assert claim["fresh"] and claim["as_of"] == computed and claim["severity"] == "critical"
    assert claim["text"] == ("app01 alert: active, critical - CPU usage, since Sep 24 09:00 (as of "
                             "Sep 24 09:59).")


def test_a_state_of_another_objects_row_is_never_said(world, clock):
    first, second = world.obj("app01", "vm-1"), world.obj("app02", "vm-2")
    result = _health(world, second, {"status": "critical", "time": clock()})
    claim = only(world.compose({"kind": "state", "subject": subject(first.ref), "result_refs": [result.ref],
                                "row": {"object_ref": first.ref}}))
    assert failed_rule(claim) == "R-ROW-FOR-TARGET" and "critical" not in claim["text"]


def _empty_alerts(world, obj: ObjectRef, *, complete: bool = True) -> Result:
    return world.result("alerts_active", {"rows": []}, subject=Subject(object_refs=[obj.ref]), complete=complete,
                        empty=EmptyMeaning(statement="Nothing is firing now for this scope.",
                                           does_not_mean=["healthy", "no problems"]))


def test_an_absence_is_the_tools_statement_word_for_word(world):
    # the tool's statement stays in the claim for the assistant; the person reads it said with the object's name
    app = world.obj("app01", "vm-1")
    result = _empty_alerts(world, app)
    message = world.compose({"kind": "absence", "subject": subject(app.ref), "result_refs": [result.ref]})
    claim = only(message)
    assert claim["statement"] == "Nothing is firing now for this scope."
    assert claim["text"] == "No alert from XorMon rules is active on app01 right now."
    assert claim["does_not_mean"] == ["healthy", "no problems"] and claim["checked"]["complete"] is True
    shown = json.dumps(message["blocks"])
    assert "healthy" not in shown and "no problems" not in shown


def test_an_absence_about_one_singled_out_of_several_says_where_it_is(world):
    app = world.obj("app01", "vm-1", found=3, parent="cluster-a")
    world.obj("app01", "vm-2", found=3, parent="cluster-b", status="candidate")
    message = world.compose({"kind": "absence", "subject": subject(app.ref),
                             "result_refs": [_empty_alerts(world, app).ref]})
    assert only(message)["text"] == "No alert from XorMon rules is active on app01 on cluster-a right now."
    assert not any("one of" in badge["text"] for badge in message["blocks"][0]["badges"])


def test_an_absence_needs_a_complete_empty_answer_about_the_subject(world):
    app, other = world.obj("app01", "vm-1"), world.obj("app02", "vm-2")
    assert failed_rule(only(world.compose({"kind": "absence", "subject": subject(app.ref),
                                           "result_refs": [_empty_alerts(world, app, complete=False).ref]}))) \
        == "R-COMPLETE"
    assert failed_rule(only(world.compose({"kind": "absence", "subject": subject(app.ref),
                                           "result_refs": [_empty_alerts(world, other).ref]}))) == "R-ROW-FOR-TARGET"
    # an absence over a read that holds the object's row is said as what that read gives for it: its state
    full = _health(world, app, {"status": "ok"}, tool="alerts_active")
    state = only(world.compose({"kind": "absence", "subject": subject(app.ref), "result_refs": [full.ref]}))
    assert state["kind"] == "state" and state["verification"]["passed"] and state["subject"]["object_refs"] == [app.ref]


def test_a_filter_that_kept_nothing_is_none_passed_over_the_whole_set(world):
    cpu = world.metric()
    window = world.window()
    by = "filter: avg CPU usage above 95 % at any sample in the window"
    result = world.result("read_metrics", {"rows": [], "set": None}, window=window, values_mode="avg",
                          args={"measure_ref": cpu.ref, "filter": {"op": "gt", "value": 95}},
                          narrowed=Narrowed(by=by, asked=120, outside=120),
                          empty=EmptyMeaning(statement="No object of this set was returned by this ranking or filter "
                                                       "in this window.", does_not_mean=["zero"]),
                          subject=Subject(scope={"platform": "vmware"}, measure_refs=[cpu.ref]))
    claim = only(world.compose({"kind": "none_passed", "subject": subject(), "result_refs": [result.ref]}))
    assert claim["set_size"] == 120 and claim["filter"]["op"] == "gt"
    said = "average CPU usage above 95 % at any sample"
    assert claim["text"].startswith(f'None of the 120 objects matched "{said}", today so far (')
    # an absence drafted over a filtered read is said as none_passed, not as "nothing there"
    passed_none = only(world.compose({"kind": "absence", "subject": subject(), "result_refs": [result.ref]}))
    assert passed_none["kind"] == "none_passed" and passed_none["text"] == claim["text"]
    from pyxbotagent.core.refs import Filter
    filtered, selection = _listing(world, [], filters=[Filter(key="name", op="contains", value="x", source="user")])
    assert failed_rule(only(world.compose({"kind": "absence", "subject": subject(selection=selection.ref),
                                           "result_refs": [filtered.ref]}))) == "R-EMPTY-STATEMENT"


def _forecast_row(pool: ObjectRef, **days: Any) -> dict[str, Any]:
    return {"item_id": pool.item_id, "object_ref": pool.ref, "name": pool.name, "parent": None, "platform": "storwize",
            "kind": "pool", "capacity": {"used_percent": 71}, "days_to_90": None, "days_to_100": None,
            "days_reason": None, "has_forecast": True, "is_prediction": True,
            "horizon": "up to 365 days ahead; 365+ means further away than that", "computed_at": None, **days}


def test_a_forecast_is_said_as_a_prediction(world):
    pool = world.obj("pool1", "pl-1", platform="storwize", kind="pool")
    result = world.result("capacity_forecast", {"rows": [_forecast_row(pool, days_to_90=42, days_to_100="365+")],
                                                "analyzer_active": True},
                          subject=Subject(object_refs=[pool.ref]), rows=1)
    message = world.compose({"kind": "forecast", "subject": subject(pool.ref), "result_refs": [result.ref],
                             "row": {"object_ref": pool.ref}})
    claim = only(message)
    assert claim["is_prediction"] is True and claim["days_to_threshold"] == 42
    assert claim["threshold"]["text"] == "90 %" and claim["computed_at"] is None
    assert claim["text"] == ("Forecast for pool1: 42 days to 90 %, more than 365 days to 100 %. A prediction, not a "
                             "measurement.")
    wrong = world.result("read_metrics", {"rows": []}, subject=Subject(object_refs=[pool.ref]))
    assert failed_rule(only(world.compose({"kind": "forecast", "subject": subject(pool.ref),
                                           "result_refs": [wrong.ref], "row": {"object_ref": pool.ref}}))) \
        == "R-SOURCE"


def test_no_forecast_is_said_with_ngs_reason_and_predicts_nothing(world):
    pool = world.obj("pool1", "pl-1", platform="storwize", kind="pool")
    result = world.result("capacity_forecast", {"rows": [_forecast_row(pool, has_forecast=False,
                                                                       days_reason="not enough history")]},
                          subject=Subject(object_refs=[pool.ref]), rows=1)
    claim = only(world.compose({"kind": "forecast", "subject": subject(pool.ref), "result_refs": [result.ref],
                                "row": {"object_ref": pool.ref}}))
    assert claim["days_to_threshold"] is None and claim["predicted"] is None
    # the read holds the capacity used now, so it is said, not only offered
    assert claim["text"] == ("XorMon has no capacity forecast for pool1: not enough history. Its capacity now, as XorMon last "
                             "read it: Used percent 71.")
    assert claim["capacity_now"] == {"used_percent": "Used percent 71"}


def test_advice_is_never_a_change(world):
    app = world.obj("app01", "vm-1")
    row = {"item_id": app.item_id, "object_ref": app.ref, "name": "app01", "parent": "cluster-a", "platform": "vmware",
           "kind": "vm", "score": 40, "advisor_window": "week", "applied": False,
           "cpu": {"current": 8, "advice": 4, "diff": -4, "status": "oversized",
                   "reason": "peak usage stayed under 30 %"},
           "memory": None}
    result = world.result("advisor", {"rows": [row], "savings": [], "applied": False}, args={"window": "week"},
                          subject=Subject(object_refs=[app.ref]), rows=1)
    claim = only(world.compose({"kind": "recommendation", "subject": subject(app.ref), "result_refs": [result.ref],
                                "row": {"object_ref": app.ref}}))
    assert claim["applied"] is False and claim["advisor_window"] == "week"
    assert claim["text"] == ("Advisor suggests for app01: CPU oversized (current 8, recommended 4); peak usage "
                             "stayed under 30 %. Nothing was changed.")


def test_a_property_is_the_asked_one_as_read(world, clock):
    app = world.obj("app01", "vm-1")
    os_ref = world.metric(key="guest_os", label="Guest OS", unit=None, kind="property")
    cell = {"value": "Linux", "unit": None, "raw": "Linux", "type": "string", "label": "Guest OS", "text": "Linux"}
    result = world.result("read_properties", {"rows": [{"item_id": app.item_id, "object_ref": app.ref,
                                                        "name": "app01", "properties": {"guest_os": cell}}],
                                              "read_at": clock()},
                          args={"property_refs": [os_ref.ref]}, subject=Subject(object_refs=[app.ref]), rows=1)
    message = world.compose({"kind": "property", "subject": subject(app.ref), "result_refs": [result.ref],
                             "row": {"object_ref": app.ref}, "property": "guest_os"})
    claim = only(message)
    assert claim["value"] == "Linux" and claim["as_of"] == clock()
    assert claim["text"] == "app01 Guest OS: Linux (as read Sep 24 10:00)."
    assert message["blocks"][0]["config"]["measure"]["ref"] == os_ref.ref
    claim = only(world.compose({"kind": "property", "subject": subject(app.ref), "result_refs": [result.ref],
                                "row": {"object_ref": app.ref}, "property": "cpu_count"}))
    assert failed_rule(claim) == "R-PROPERTY-ASKED"


def test_a_property_never_places_its_subject_by_the_value_it_says(world, clock):
    # two app01 held, told apart by their hosts; the property asked is the host the claim itself says
    app = world.obj("app01", "vm-1", parent="esx-1")
    world.obj("app01", "vm-2", parent="esx-2", status="candidate", found=2)
    host_ref = world.metric(key="host", label="Host", unit=None, kind="property")
    cell = {"value": "esx-1", "unit": None, "raw": "esx-1", "type": "string", "label": "Host", "text": "esx-1"}
    result = world.result("read_properties", {"rows": [{"item_id": app.item_id, "object_ref": app.ref,
                                                        "name": "app01", "properties": {"host": cell}}],
                                              "read_at": clock()},
                          args={"property_refs": [host_ref.ref]}, subject=Subject(object_refs=[app.ref]), rows=1)
    claim = only(world.compose({"kind": "property", "subject": subject(app.ref), "result_refs": [result.ref],
                                "row": {"object_ref": app.ref}, "property": "host"}))
    assert claim["text"] == "app01 Host: esx-1 (as read Sep 24 10:00)."


def test_things_of_one_listing_are_drawn_as_its_table(world):
    rows = [{"name": "Weekly capacity", "schedule": "weekly"}, {"name": "Daily health", "schedule": "daily"}]
    result = world.result("reports", {"rows": rows}, args={"op": "list"}, rows=2)
    message = world.compose(*[{"kind": "existence", "result_refs": [result.ref], "entity_kind": "report",
                               "row": {"position": index}} for index in range(2)])
    assert [one["text"] for one in message["claims"]] == ["XorMon lists the report 'Weekly capacity' (schedule: weekly).",
                                                         "XorMon lists the report 'Daily health' (schedule: daily)."]
    assert [one["type"] for one in message["blocks"]] == ["table"]
    assert message["blocks"][0]["claim_ids"] == [one["id"] for one in message["claims"]]
    single = world.compose({"kind": "existence", "result_refs": [result.ref], "entity_kind": "report",
                            "row": {"position": 1}})
    assert single["blocks"][0]["type"] == "text"
    wrong = world.compose({"kind": "existence", "result_refs": [result.ref], "entity_kind": "tag",
                           "row": {"position": 0}})
    assert failed_rule(only(wrong)) == "R-SOURCE"


def test_relations_of_one_object_share_one_graph_in_the_direction_they_were_read(world):
    host = world.obj("esxi-01", "esx-1", kind="esxi")
    vms = [world.obj(f"vm{number}", f"vm-{number}", how="relation_of") for number in range(2)]
    rows = [{"item_id": one.item_id, "object_ref": one.ref, "name": one.name, "platform": "vmware", "kind": "vm"}
            for one in vms]
    result = world.result("relations", {"rows": rows}, shape="relations",
                          args={"object_ref": host.ref, "direction": "children"},
                          subject=Subject(object_refs=[host.ref]), rows=2)
    message = world.compose(*[{"kind": "relation", "subject": subject(host.ref), "result_refs": [result.ref],
                               "relation": "child", "row": {"object_ref": one.ref}} for one in vms])
    assert [one["text"] for one in message["claims"]] == ["vm0 (vm) is a child of esxi-01.",
                                                         "vm1 (vm) is a child of esxi-01."]
    graph = message["blocks"]
    assert len(graph) == 1 and graph[0]["type"] == "relations"
    assert [node["label"] for node in graph[0]["config"]["nodes"]] == ["esxi-01", "vm0", "vm1"]
    upward = world.compose({"kind": "relation", "subject": subject(host.ref), "result_refs": [result.ref],
                            "relation": "parent", "row": {"object_ref": vms[0].ref}})
    assert failed_rule(only(upward)) == "R-SOURCE"


def _ancestry(world, vm: ObjectRef) -> tuple[Result, ObjectRef, ObjectRef]:
    cluster = world.obj("cluster-a", "cl-1", kind="cluster", how="relation_of")
    vcenter = world.obj("vcenter-a", "vc-1", kind="vcenter", how="relation_of")
    rows = [{"item_id": one.item_id, "object_ref": one.ref, "name": one.name, "platform": "vmware",
             "kind": one.kind, "depth": depth} for one, depth in ((cluster, 1), (vcenter, 2))]
    result = world.result("relations", {"rows": rows}, shape="relations",
                          args={"object_ref": vm.ref, "direction": "ancestry"},
                          subject=Subject(object_refs=[vm.ref]), rows=2)
    return result, cluster, vcenter


def test_a_parent_is_only_the_nearest_level_of_an_ancestry(world):
    vm = world.obj("vm01", "vm-1")
    result, cluster, vcenter = _ancestry(world, vm)

    def draft(relation: str, row: dict[str, Any]) -> dict[str, Any]:
        return {"kind": "relation", "subject": subject(vm.ref), "result_refs": [result.ref], "relation": relation,
                "row": row}

    assert failed_rule(only(world.compose(draft("parent", {"object_ref": vcenter.ref})))) == "R-ROW-FOR-TARGET"
    by_position = only(world.compose(draft("parent", {"position": 1})))
    assert failed_rule(by_position) == "R-ROW-FOR-TARGET" and "depth 2" in by_position["verification"]["failed"][0]
    assert only(world.compose(draft("ancestor", {"object_ref": vcenter.ref})))["text"] == \
        "vcenter-a (vcenter) is above vm01."
    assert only(world.compose(draft("parent", {"object_ref": cluster.ref})))["text"] == \
        "The parent of vm01 is cluster-a (cluster)."


@pytest.mark.parametrize("parent", [None, "cluster-a"])
def test_a_relation_of_one_singled_out_of_several_is_not_said_as_one_of_them(world, parent):
    db = world.obj("db01", "vm-1", found=2, parent=parent)
    result, cluster, _vcenter = _ancestry(world, db)
    message = world.compose({"kind": "relation", "subject": subject(db.ref), "result_refs": [result.ref],
                             "relation": "parent", "row": {"object_ref": cluster.ref}})
    claim = only(message)
    # its name alone, never placed by the parent the claim answers; the count stays in the claim
    assert claim["text"] == "The parent of db01 is cluster-a (cluster)."
    assert claim["subject"]["subject_count_found"] == 2
    assert message["blocks"][0]["config"]["root"]["label"] == "db01"


@pytest.mark.parametrize(("parents", "relation", "row", "told", "said"), [
    # the parent tells the two apart, and it is what the claim answers: the next place that differs is said
    (("esx-1", "esx-2"), "parent", ("p-esx-1", "esx-1", "esxi", 1), "db01 under Gold",
     "The parent of db01 under Gold is esx-1 (esxi)."),
    # the cluster tells them apart, and it is what the claim answers: the vCenter is said
    (("esx-1", "esx-1"), "ancestor", ("cl-vm-1", "Gold", "cluster", 2), "db01 on esx-1 under vc-east",
     "Gold (cluster) is above db01 on esx-1 under vc-east."),
])
def test_a_relation_never_places_its_subject_by_the_place_it_answers(world, fake_ng, parents, relation, row, told,
                                                                     said):
    for item, cluster, vcenter in (("vm-1", "Gold", "vc-east"), ("vm-2", "Silver", "vc-west")):
        fake_ng.add("GET", f"architecture/relations/{item}", params={"direction": "ancestry", "depth": 3}, response={
            "items": [{"item_id": f"cl-{item}", "label": cluster, "hw_type": "vmware", "subsystem": "cluster",
                       "depth": 2, "is_root": False},
                      {"item_id": f"vc-{item}", "label": vcenter, "hw_type": "vmware", "subsystem": "vcenter",
                       "depth": 3, "is_root": True}]})
    db = world.obj("db01", "vm-1", parent=parents[0])
    world.obj("db01", "vm-2", parent=parents[1], status="candidate", found=2)
    item, name, kind, depth = row
    result = world.result("relations", {"rows": [{"item_id": item, "name": name, "platform": "vmware", "kind": kind,
                                                  "depth": depth}]},
                          shape="relations", args={"object_ref": db.ref, "direction": "ancestry"},
                          subject=Subject(object_refs=[db.ref]), rows=1)
    message = world.compose({"kind": "relation", "subject": subject(db.ref), "result_refs": [result.ref],
                             "relation": relation, "row": {"position": 0}})
    assert only(message)["text"] == said
    assert message["blocks"][0]["config"]["root"]["label"] == told


def test_a_distribution_says_its_bins_and_what_had_no_value(world):
    cpu = world.metric()
    window = world.window()
    histogram = {"platform": "vmware", "kind": "vm", "key": "cpu_usage_proc", "label": "Usage", "unit": "%",
                 "item_count": 40, "measured_count": 35, "missing_count": 5,
                 "bins": [{"lower": 0, "upper": 50, "count": 30}, {"lower": 50, "upper": 100, "count": 5}]}
    result = world.result("distribution", {"histograms": [histogram], "rows": [], "windows": [window.to_json()]},
                          shape="distribution", window=window, values_mode="avg",
                          subject=Subject(scope={"platform": "vmware"}, measure_refs=[cpu.ref]))
    message = world.compose({"kind": "distribution", "subject": subject(), "result_refs": [result.ref]})
    claim = only(message)
    assert claim["missing_count"] == 5 and claim["bins"][-1]["upper_inclusive"] is True
    said = distribution_sentence(measure="CPU usage", items=40, singular="vm", plural="vms", window=claim["window"],
                                 bins=[(0, 50, 30), (50, 100, 5)], unit="%", missing=5)
    assert claim["text"] == said
    assert said.endswith(": of the 35 with a value, 30 vms (86 %) are at 0\u201350 % and 5 vms (14 %) at 50\u2013100 %; "
                         "5 vms have no value.")
    assert message["blocks"][0]["type"] == "distribution"


def test_a_documentation_answer_is_only_an_accepted_passage_with_its_citation(world):
    hit = {"chunk_id": "c1", "page": "alerting.md", "title": "Alerting", "heading": "Rules", "score": 0.9,
           "text": "Alert rules are grouped.", "citation": "Source: **Alerting** - XorMon documentation", "images": []}
    accepted = world.result("search_docs", {"band": "accept", "hits": [hit], "pages": [], "index_version": "d1"},
                            shape="hits")
    message = world.compose({"kind": "doc_answer", "result_refs": [accepted.ref], "doc_hit": "c1"})
    claim = only(message)
    assert claim["passage"] == "Alert rules are grouped." and claim["band"] == "accept"
    assert message["blocks"][0]["config"]["citations"] == [{"title": "Alerting", "url": None}]
    unsure = world.result("search_docs", {"band": "clarify", "hits": [hit], "pages": [], "index_version": "d1"},
                          shape="hits")
    claim = only(world.compose({"kind": "doc_answer", "result_refs": [unsure.ref], "doc_hit": "c1"}))
    assert failed_rule(claim) == "R-DOC-ACCEPT" and claim["reason_code"] == "unsupported"


def test_one_answer_with_every_block_type_is_a_valid_message(world, clock):
    cpu = world.metric()
    window = world.window()
    app, other = world.obj("app01", "vm-1"), world.obj("app02", "vm-2")
    rows = [metric_row(app, 25.0), metric_row(other, 40.5)]
    metrics = world.result("read_metrics", {"rows": rows}, window=window, values_mode="avg", rows=2,
                           columns=METRIC_COLUMNS, args={"ordering": {"direction": "desc", "limit": 2}},
                           narrowed=Narrowed(by="ranking", asked=2, outside=0),
                           subject=Subject(object_refs=[app.ref, other.ref], measure_refs=[cpu.ref]))
    samples = [[window.from_, 5.0], [window.from_ + HOUR_MS, 9.0]]
    series = world.result("read_series", {"series": [{"item_id": app.item_id, "object_ref": app.ref, "unit": "%",
                                                       "points": samples}]},
                          shape="series", window=window, subject=Subject(object_refs=[app.ref],
                                                                         measure_refs=[cpu.ref]))
    histogram = {"platform": "vmware", "kind": "vm", "key": "cpu", "item_count": 2, "measured_count": 2,
                 "missing_count": 0, "bins": [{"lower": 0, "upper": 50, "count": 2}]}
    spread = world.result("distribution", {"histograms": [histogram]}, shape="distribution", window=window,
                          subject=Subject(measure_refs=[cpu.ref]))
    tree = world.result("relations", {"rows": [{"item_id": other.item_id, "object_ref": other.ref,
                                                "name": other.name, "kind": "vm"}]}, shape="relations",
                        args={"object_ref": app.ref, "direction": "parents"}, subject=Subject(object_refs=[app.ref]))
    message = world.compose(
        {"kind": "value", "subject": subject(app.ref), "result_refs": [metrics.ref], "measure_ref": cpu.ref,
         "row": {"object_ref": app.ref}},
        {"kind": "ranking", "subject": subject(), "result_refs": [metrics.ref]},
        {"kind": "comparison", "subject": subject(app.ref, other.ref), "result_refs": [metrics.ref],
         "measure_ref": cpu.ref, "row": {"object_ref": app.ref}, "row_b": {"object_ref": other.ref}},
        {"kind": "value", "subject": subject(app.ref), "result_refs": [series.ref], "measure_ref": cpu.ref,
         "row": {"object_ref": app.ref, "pick": "max"}},
        {"kind": "distribution", "subject": subject(), "result_refs": [spread.ref]},
        {"kind": "relation", "subject": subject(app.ref), "result_refs": [tree.ref], "relation": "parent",
         "row": {"object_ref": other.ref}},
        {"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported"},
        {"kind": "question", "result_refs": [], "question": {"text": "", "why": "missing_period",
                                                             "allow_free_text": True,
                                                             "options": [{"value": "today"}, {"value": "lastDay"}]}},
    )
    assert [one["type"] for one in message["blocks"]] == ["value", "table", "comparison", "timeseries",
                                                          "distribution", "relations", "text", "question"]
    for claim in message["claims"]:
        assert claim["verification"]["passed"], claim
        assert not schemas.errors(claim, "claim#/$defs/Claim")
    assert [one["label"] for one in message["claims"][-1]["options"]] == ["today so far",
                                                                         "the last 24 hours, ending now"]


def test_later_pages_of_a_chart_and_of_a_distribution_are_valid_data_pages(world):
    cpu = world.metric()
    window = world.window()
    app = world.obj("app01", "vm-1")
    points = [[window.from_ + minute * 60_000, float(minute)] for minute in range(250)]
    series = world.result("read_series", {"series": [{"item_id": app.item_id, "object_ref": app.ref, "unit": "%",
                                                       "points": points}]}, shape="series", window=window,
                          subject=Subject(object_refs=[app.ref], measure_refs=[cpu.ref]))
    message = world.compose({"kind": "value", "subject": subject(app.ref), "result_refs": [series.ref],
                             "measure_ref": cpu.ref, "row": {"object_ref": app.ref}})
    # the course's sentence stands above its chart (a text block first); the chart is found by its type
    assert [block["type"] for block in message["blocks"]] == ["text", "timeseries"]
    [chart] = [block for block in message["blocks"] if block["type"] == "timeseries"]
    drawn = chart["config"]["series"][0]
    assert len(drawn["points_inline"]) == 200 and drawn["data_ref"]["total"] == 250
    page = page_of(series, world.store.read_result_data(world.ctx, series.ref), offset=200, limit=100,
                   series_index=0, access_checked_at=world.clock())
    assert page["kind"] == "points" and page["points"][0] == points[200] and page["next_offset"] is None
    assert not schemas.errors(page, "data-ref#/$defs/DataPage")
    spread = world.result("distribution", {"histograms": [], "rows": [metric_row(app, 5.0)]}, shape="distribution",
                          window=window, columns=METRIC_COLUMNS)
    page = page_of(spread, world.store.read_result_data(world.ctx, spread.ref), access_checked_at=world.clock())
    assert page["kind"] == "items" and page["items"][0]["value"] == 5.0
    assert not schemas.errors(page, "data-ref#/$defs/DataPage")


def test_a_draft_over_data_the_composer_cannot_read_is_unavailable_and_the_rest_stands(world, clock):
    app = world.obj("app01", "vm-1")
    odd = world.result("health", {"rows": [{"item_id": app.item_id, "status": {"nested": ["not", "a", "word"]},
                                            "time": object()}]}, subject=Subject(object_refs=[app.ref]))
    fine = _health(world, app, {"status": "ok", "time": clock()})
    message = world.compose({"kind": "state", "subject": subject(app.ref), "result_refs": [odd.ref],
                             "row": {"object_ref": app.ref}},
                            {"kind": "state", "subject": subject(app.ref), "result_refs": [fine.ref],
                             "row": {"object_ref": app.ref}})
    unreadable, readable = message["claims"]
    assert unreadable["kind"] == "unavailable" and readable["kind"] == "state" and readable["state"] == "ok"


def test_a_member_of_a_custom_group_is_said_as_a_member_of_that_group(world):
    app = world.obj("app01", "vm-1")
    rows = [{"object_ref": app.ref, "item_id": app.item_id, "name": "app01", "class": "virtualization",
             "platform": "vmware", "kind": "vm"}]
    result = world.result("custom_groups", {"rows": rows, "group": {"custom_group_id": "7", "name": "Production"}},
                          args={"op": "members", "group": "Production"}, rows=1)
    message = world.compose({"kind": "relation", "subject": subject(app.ref), "result_refs": [result.ref],
                             "relation": "member_of", "row": {"object_ref": app.ref}})
    claim = only(message)
    assert claim["text"] == "app01 is a member of Production (custom group)."
    assert claim["to_label"] == "Production" and claim["to_ref"] is None
    assert message["blocks"][0]["type"] == "relations"


def test_the_fullest_bin_picked_by_code_is_a_count_that_says_where_it_came_from(world):
    spread = world.result("distribution", {"histograms": []}, shape="distribution")
    picked = {"rule": "bin_with_most", "item_id": None, "object_ref": None, "unit": None, "position": 0,
              "bin_index": 1, "column": "count", "value": 12, "bin": {"lower": 20, "upper": 40, "count": 12},
              "group": {"platform": "vmware", "kind": "vm", "unit_shortcut": "%"}}
    result = world.result("pick_from_result", {"rows": [picked]}, shape="value", rows=1,
                          summary={"derived": {"operation": "bin_count", "from_result": spread.ref},
                                   "rule": "bin_with_most"})
    claim = only(world.compose({"kind": "count", "subject": subject(), "result_refs": [result.ref]}))
    assert claim["count"] == 12 and claim["text"] == "12 objects (in the fullest bin, 20-40 %)."
    assert claim["source"]["derived"] == {"operation": "bin_count", "from_result": spread.ref}


def _cpu_of_app(world):
    app = world.obj("app01", "vm-1")
    cpu = world.metric()
    window = world.window()
    result = world.result("read_metrics", {"rows": [metric_row(app, 25.0)], "set": None, "windows": [window.to_json()]},
                          args={"measure_ref": cpu.ref, "period": TODAY}, window=window, values_mode="avg",
                          subject=Subject(object_refs=[app.ref], measure_refs=[cpu.ref]), rows=1)
    return app, cpu, result


def test_a_subject_hint_sent_as_null_is_no_hint(world):
    # a null hint must compose the same as leaving the key out entirely
    app, cpu, result = _cpu_of_app(world)
    plain = {"kind": "value", "result_refs": [result.ref], "measure_ref": cpu.ref, "row": {"object_ref": app.ref}}
    expected = only(world.compose(plain))
    for nulled in ({**plain, "subject": None}, {**plain, "subject": {"object_refs": None, "selection_ref": None}}):
        assert _draft_problems({"claims": [nulled]}) == ([], {}), nulled
        claim = only(world.compose(nulled))
        assert (claim["kind"], claim["text"], claim["subject"], claim["value"]) == \
            (expected["kind"], expected["text"], expected["subject"], expected["value"])


def test_counterexample_a_subject_hint_that_names_another_object_still_fails_its_claim(world):
    app, cpu, result = _cpu_of_app(world)
    other = world.obj("app02", "vm-2")
    claim = only(world.compose({"kind": "value", "result_refs": [result.ref], "measure_ref": cpu.ref,
                                "subject": {"object_refs": [other.ref], "selection_ref": None},
                                "row": {"object_ref": app.ref}}))
    assert failed_rule(claim) == "R-ROW-FOR-TARGET"


def test_an_option_label_sent_as_null_is_no_hint(world):
    def question(options):
        return {"kind": "question", "result_refs": [], "question": {"text": "", "why": "missing_period",
                                                                    "allow_free_text": True, "options": options}}

    left_out = question([{"value": "today"}, {"value": "lastDay"}])
    nulled = question([{"value": "today", "label": None}, {"value": "lastDay", "label": None}])
    assert _draft_problems({"claims": [nulled]}) == ([], {})
    expected, claim = only(world.compose(left_out)), only(world.compose(nulled))
    assert [one["label"] for one in claim["options"]] == [one["label"] for one in expected["options"]] == \
        ["today so far", "the last 24 hours, ending now"]
    assert claim["text"] == expected["text"]
