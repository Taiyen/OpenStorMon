from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, SeenRefusal, build_message, compose_answer, partial_badges
from pyxbotagent.core import schemas
from pyxbotagent.core.envelope import EMPTY_MEANINGS
from pyxbotagent.core.model import Grain
from pyxbotagent.core.parts import EmptyMeaning
from pyxbotagent.core.period import window_of
from pyxbotagent.core.refs import (Column, Freshness, GrainCount, MeasureOrigin, MeasureRef, ObjectRef, Order, Origin,
                             Parent, Recipe, Result, Selection, SelectionOrigin, Subject, pending_data)
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools import state  # noqa: F401 - registers the state tools
from pyxbotagent.tools.registry import REGISTRY

TODAY = {"kind": "calendar", "calendar": "today"}
TODAY_FROM, TODAY_TO = "2026-09-23T22:00:00.000Z", "2026-09-24T08:00:00.000Z"
MARKER = "ZZMARKER-99-percent"


class World:
    def __init__(self, store, ctx, clock, fake_ng) -> None:
        self.store, self.ctx, self.clock, self.ng = store, ctx, clock, fake_ng
        self.fresh: set[str] = set()
        self.refusals: list[SeenRefusal] = []

    def obj(self, name: str, item_id: str, *, platform: str = "vmware", kind: str = "vm", parent: str | None = None,
            status: str = "determined", phrase: str | None = "same", how: str = "named", turn: int = 1) -> ObjectRef:
        made = ObjectRef(ref=self.store.allocate_ref(self.ctx, "o"), item_id=item_id, platform=platform, kind=kind,
                         name=name, parent=Parent(item_id=f"p-{parent}", name=parent) if parent else None,
                         verified_by="search", verified_at=self.clock(), status=status, candidates_found=1,
                         origin=Origin(turn_seq=turn, how=how, phrase=name if phrase == "same" else phrase))
        self.store.put_object_ref(self.ctx, made)
        return made

    def metric(self, key: str = "cpu_usage_proc", label: str = "Usage") -> MeasureRef:
        made = MeasureRef(ref=self.store.allocate_ref(self.ctx, "m"), measure_kind="metric",
                          grain=Grain(platform="vmware", kind="vm"), key=key, unit="%", label=label,
                          source="ng-metadata", origin=MeasureOrigin(turn_seq=1, how="capabilities"))
        self.store.put_measure_ref(self.ctx, made)
        return made

    def result(self, tool: str, data: Any, *, args: dict[str, Any] | None = None, shape: str = "rows",
               window: Any = None, values_mode: str | None = None, empty: EmptyMeaning | None = None,
               complete: bool = True, subject: Subject | None = None, summary: dict[str, Any] | None = None,
               columns: list[Column] | None = None) -> Result:
        now = self.clock()
        made = Result(ref=self.store.allocate_ref(self.ctx, "r"), tool=tool,
                      recipe=Recipe(tool=tool, args=dict(args or {}), window=window), subject=subject or Subject(),
                      shape=shape, columns=list(columns or []), summary=dict(summary or {}), window=window,
                      values_mode=values_mode, empty=empty, complete=complete, freshness=Freshness(read_at=now),
                      data=pending_data(now), created_at=now)
        kept = self.store.put_result(self.ctx, made, data)
        self.fresh.add(kept.ref)
        return kept

    def selection(self, item_ids: list[str], *, result: Result | None = None, args: dict[str, Any] | None = None
                  ) -> Selection:
        made = Selection(ref=self.store.allocate_ref(self.ctx, "s"),
                         recipe=result.recipe if result else Recipe(tool="list_objects", args=dict(args or {})),
                         item_ids=item_ids, grains=[GrainCount(platform="vmware", kind="vm", count=len(item_ids))],
                         order=Order(label="in the order XorMon listed them"), complete=True, total_count=len(item_ids),
                         origin=SelectionOrigin(turn_seq=1, operation="tool"),
                         result_ref=result.ref if result else None, created_at=self.clock())
        self.store.put_selection(self.ctx, made)
        return made

    def env(self, turn: int = 1) -> ComposeEnv:
        return ComposeEnv(ctx=self.ctx, store=self.store, ng=self.ng, clock=self.clock, turn_seq=turn,
                          catalog=StaticCatalog(), fresh_results=set(self.fresh), refusals=list(self.refusals))

    def compose(self, *drafts: Any, turn: int = 1) -> dict[str, Any]:
        composed = compose_answer(list(drafts), self.env(turn))
        message = build_message(composed, thread_id=self.ctx.thread_id, turn_seq=turn, created_at=self.clock(),
                                trace=[], usage=None, turn_ms=0,
                                extra_badges=partial_badges(composed, self.store, self.ctx, turn))
        problems = schemas.errors(message, "message")
        assert not problems, problems
        return message

    def call(self, name: str, args: dict[str, Any], sentence: str = "probe") -> Any:
        tctx = tool_ctx(call=self.ctx, sentence=sentence, catalog=StaticCatalog(), clock=self.clock)
        outcome = REGISTRY.call(name, tctx, self.store, self.ng, args)
        assert outcome.ok, outcome.refusal
        self.fresh.update(ref for ref in outcome.refs_out() if ref.startswith("r_"))
        return outcome.answer


@pytest.fixture
def world(store, ctx, clock, fake_ng) -> World:
    return World(store, ctx, clock, fake_ng)


def only(message: dict[str, Any]) -> dict[str, Any]:
    assert len(message["claims"]) == 1, message["claims"]
    return message["claims"][0]


def failed_rule(claim: dict[str, Any]) -> str:
    assert claim["kind"] == "unavailable" and not claim["verification"]["passed"], claim
    return claim["verification"]["failed"][0].split(":", 1)[0]


def said(message: dict[str, Any]) -> str:
    import json
    return " ".join([one["text"] for one in message["claims"]]
                    + [json.dumps(block, ensure_ascii=False) for block in message["blocks"]])


def health_device(index: int, status: str = "ok") -> dict[str, Any]:
    return {"item_id": f"vm-{index}", "label": f"v-{index}", "hw_type": "vmware", "subsystem": "vm", "status": status,
            "updatedAt": "2026-09-24T07:00:00.000Z", "connection_status": "ok", "data_status": "ok"}


def test_a_health_count_over_a_stored_set_counts_the_rows_ng_answered_not_the_set(world):
    listing = world.result("list_objects", [], args={"scope": {"platform": "vmware", "kind": "vm"}})
    asked = world.selection([f"vm-{index}" for index in range(39)], result=listing)
    world.ng.add("GET", "global_status", response=[])
    answer = world.call("health", {"subject": {"selection_ref": asked.ref}})
    for hint in (asked.ref, None):
        claim = only(world.compose({"kind": "count", "subject": {"object_refs": [], "selection_ref": hint},
                                    "result_refs": [answer.refs_out.result_ref]}))
        # nothing came back for the 39: the count is zero and says so in words of its own, never "39 objects"
        assert claim["kind"] == "count" and claim["count"] == 0, claim
        assert "39" not in claim["text"]
        assert "it is not known whether anything is wrong" in claim["text"]
        assert "shows no row for 5 of the objects asked" in claim["text"]
        assert "34 more of the objects asked" in claim["text"]
        assert "were not read by their own health row" in claim["text"]
        assert "connection and data status could not be fully checked" in claim["text"]


def test_a_count_of_one_state_over_a_stored_set_says_that_state_and_the_set_only_as_context(world):
    listing = world.result("list_objects", [], args={"scope": {"platform": "vmware", "kind": "vm"}})
    asked = world.selection([f"vm-{index}" for index in range(39)], result=listing)
    # one read of every state: the others are left out by the state asked
    world.ng.add("GET", "global_status",
                 response=[health_device(0, "warning"), health_device(1, "warning"), health_device(2, "ok"),
                           health_device(99, "error")])
    answer = world.call("health", {"subject": {"selection_ref": asked.ref}, "severity": "warning"})
    claim = only(world.compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]}))
    assert claim["count"] == 2
    # 36 of the 39 have no row on NG's status page: 5 are read by their own row, the rest said as not read
    assert claim["text"].startswith("2 devices have health warning: ")
    assert "39" not in claim["text"] and "could not be checked" not in claim["text"]
    assert "XorMon's Health status page shows no row for 5 of the objects asked" in claim["text"]
    assert "31 more of the objects asked have no row on XorMon's Health status page and were not read" in claim["text"]
    assert not claim["complete"]
    assert claim["subject"]["selection_ref"] == asked.ref


def test_a_set_the_draft_names_must_be_the_results_own(world, collection_ok):
    collection_ok()
    listing = world.result("list_objects", [], args={"scope": {"platform": "vmware", "kind": "vm"}})
    unrelated = world.selection([f"vm-{index}" for index in range(146)], result=listing)
    world.ng.add("GET", "global_status", params={}, response=[health_device(0)])
    answer = world.call("health", {})
    refused = only(world.compose({"kind": "count", "subject": {"selection_ref": unrelated.ref},
                                  "result_refs": [answer.refs_out.result_ref]}))
    assert failed_rule(refused) == "R-SUBJECT" and "146" not in refused["text"]
    claim = only(world.compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]}))
    assert claim["count"] == 0 and claim["text"].startswith("No device has trouble. XorMon watches 1 of the 1 object ")


def _fired(item_id: str, name: str) -> dict[str, Any]:
    return {"item_id": item_id, "label": name, "hw_type": "vmware", "subsystem": "vm", "overlimit": "97",
            "triggered": None}


def _event(event_id: str, at: str, *items: dict[str, Any], level: str = "major") -> dict[str, Any]:
    return {"alerting_history_id": event_id, "triggered": at, "level": level,
            "metric": {"key": "cpu_util", "label": "CPU utilization", "unit": "%"}, "limit": 90,
            "alerting_group": {"alerting_group_id": "g-1", "label": "VM CPU"}, "items": list(items),
            "items_count": len(items), "items_dropped": 0}


def test_a_ranking_of_events_over_a_stored_set_is_of_the_events_not_of_the_set(world):
    listing = world.result("list_objects", [], args={"scope": {"platform": "vmware", "kind": "vm"}})
    asked = world.selection([f"vm-{index}" for index in range(146)], result=listing)
    world.ng.add("GET", "alerting/events",
                 params={"from": TODAY_FROM, "to": TODAY_TO, "hw_type": "vmware", "subsystem": "vm", "page": 1,
                         "limit": 1000},
                 response={"from": TODAY_FROM, "to": TODAY_TO, "count": 3,
                           "events": [_event(f"e-{index}", f"2026-09-24T0{7 - index}:00:00.000Z",
                                             _fired(f"vm-{index}", f"v-{index}")) for index in range(3)]})
    answer = world.call("alert_events", {"subject": {"selection_ref": asked.ref}, "period": TODAY})
    ref = answer.refs_out.result_ref
    ranking = only(world.compose({"kind": "ranking", "subject": {"selection_ref": asked.ref}, "result_refs": [ref]}))
    assert ranking["of_total"] == 3 and ranking["text"].endswith("; of 3.")
    count = only(world.compose({"kind": "count", "result_refs": [ref]}))
    # the count says what it counts (events, on how many objects) and for which set it was read
    # the objects every event fired on are one kind of one platform, said by NG's labels
    assert count["count"] == 3 and count["text"].startswith("3 alert events (on 3 VMware VMs; for the 146 objects "
                                                            "asked)")


def test_a_set_a_draft_names_never_makes_an_empty_answer_about_an_object(world):
    app = world.obj("app01", "vm-app01")
    other = world.selection([app.item_id], args={"scope": {"platform": "vmware"}})
    empty = world.result("alerts_active", {"rows": []}, subject=Subject(scope={"platform": "hyperv", "kind": "vm"}),
                         empty=EmptyMeaning(statement="No alert is firing now for this scope.",
                                            does_not_mean=["healthy"]))
    hinted = only(world.compose({"kind": "absence", "subject": {"object_refs": [app.ref], "selection_ref": other.ref},
                                 "result_refs": [empty.ref]}))
    assert failed_rule(hinted) == "R-SUBJECT"
    bare = only(world.compose({"kind": "absence", "subject": {"object_refs": [app.ref]}, "result_refs": [empty.ref]}))
    assert failed_rule(bare) == "R-ROW-FOR-TARGET"


def _one_read(world: World) -> tuple[ObjectRef, MeasureRef, Result]:
    app = world.obj("app01", "vm-app01")
    cpu = world.metric()
    window = window_of(TODAY, timezone=world.ctx.timezone, now_ms=world.clock())
    row = {"item_id": app.item_id, "object_ref": app.ref, "name": app.name, "unit": "%", "value": 25.0,
           "text": "25 %"}
    result = world.result("read_metrics", {"rows": [row], "set": None}, args={"measure_ref": cpu.ref},
                          window=window, values_mode="avg",
                          subject=Subject(object_refs=[app.ref], measure_refs=[cpu.ref]))
    return app, cpu, result


def test_drafts_without_subject_or_measure_have_the_shape_of_a_draft():
    bare = [{"kind": "value", "result_refs": ["r_1"]}, {"kind": "count", "result_refs": ["r_1"]},
            {"kind": "comparison", "result_refs": ["r_1"], "row": {"position": 0}, "row_b": {"position": 1}},
            {"kind": "relation", "result_refs": ["r_1"], "row": {"position": 0}},
            {"kind": "existence", "result_refs": ["r_1"], "row": {"position": 0}},
            {"kind": "value", "result_refs": ["r_1"], "subject": {"object_refs": ["o_1"]}},
            {"kind": "value", "result_refs": ["r_1"], "measure_ref": ""}]
    for draft in bare:
        assert not schemas.errors(draft, "claim#/$defs/ClaimDraft"), draft
    assert not schemas.errors({"claims": bare, "language": "en"}, schemas.tool_input_ref("compose_answer"))
    # the shape is still closed: no field a draft does not have, no number typed by the model
    assert schemas.errors({"kind": "value", "result_refs": ["r_1"], "value": 99}, "claim#/$defs/ClaimDraft")


def test_the_subject_and_the_measure_are_read_from_the_result(world):
    app, cpu, result = _one_read(world)
    claim = only(world.compose({"kind": "value", "result_refs": [result.ref]}))
    assert claim["kind"] == "value" and claim["measure_ref"] == cpu.ref
    assert claim["subject"]["object_refs"] == [app.ref] and claim["text"].startswith("CPU usage of app01 today")


def test_a_hint_that_disagrees_fails_its_claim_alone(world):
    app, _cpu, result = _one_read(world)
    memory = world.metric(key="mem_usage", label="Usage")
    message = world.compose({"kind": "value", "result_refs": [result.ref], "measure_ref": memory.ref},
                            {"kind": "value", "result_refs": [result.ref], "row": {"object_ref": app.ref}})
    refused, kept = message["claims"]
    assert failed_rule(refused) == "R-MEASURE" and kept["verification"]["passed"]


def test_a_draft_of_the_wrong_shape_fails_alone_and_its_words_are_never_shown(world):
    _app, _cpu, result = _one_read(world)
    message = world.compose({"kind": "value", "result_refs": [result.ref], "note": "x", "value": MARKER},
                            {"kind": "value", "result_refs": [result.ref]})
    # the verified claim answers from the same read, so the draft that failed only by its shape is left out
    [kept] = message["claims"]
    assert kept["verification"]["passed"]
    assert MARKER not in said(message)
    # the counter-case: over a read no verified claim answers from, the failed draft is still said
    _app2, _cpu2, other = _one_read(world)
    message = world.compose({"kind": "value", "result_refs": [other.ref], "note": "x", "value": MARKER},
                            {"kind": "value", "result_refs": [result.ref]})
    refused, kept = message["claims"]
    assert failed_rule(refused) == "R-DRAFT" and kept["verification"]["passed"]
    assert MARKER not in said(message) and MARKER not in " ".join(refused["verification"]["failed"])


def test_a_state_reads_its_object_from_the_row_the_draft_points_at(world):
    app = world.obj("app01", "vm-app01")
    rows = [{"item_id": app.item_id, "object_ref": app.ref, "name": "app01", "state": "warning",
             "as_of": world.clock() - 60_000}]
    result = world.result("health", {"rows": rows})
    for row in ({"object_ref": app.ref}, {"position": 0}):
        claim = only(world.compose({"kind": "state", "result_refs": [result.ref], "row": row}))
        assert claim["state"] == "warning" and claim["subject"]["object_refs"] == [app.ref]


def test_a_relation_is_read_from_how_the_result_was_read(world):
    host = world.obj("esxi-04", "esx-4", kind="esxi")
    vm = world.obj("vm1", "vm-1", how="relation_of", phrase=None)
    rows = [{"item_id": vm.item_id, "object_ref": vm.ref, "name": "vm1", "platform": "vmware", "kind": "vm"}]
    result = world.result("relations", {"rows": rows}, shape="relations",
                          args={"object_ref": host.ref, "direction": "children"},
                          subject=Subject(object_refs=[host.ref]))
    claim = only(world.compose({"kind": "relation", "result_refs": [result.ref], "row": {"position": 0}}))
    assert claim["relation"] == "child" and claim["text"] == "vm1 (vm) is a child of esxi-04."


def test_a_listing_of_objects_backs_their_existence_said_as_ng_lists_them(world):
    host = world.obj("esxi-04", "esx-4", kind="esxi")
    rows = [{"item_id": f"vm-{index}", "object_ref": None, "name": f"vm{index}", "platform": "vmware",
             "kind": "vm"} for index in range(2)]
    result = world.result("relations", {"rows": rows}, shape="relations",
                          args={"object_ref": host.ref, "direction": "children"},
                          subject=Subject(object_refs=[host.ref]))
    message = world.compose(*[{"kind": "existence", "entity_kind": "device", "result_refs": [result.ref],
                               "row": {"position": index}} for index in range(2)])
    assert [one["text"] for one in message["claims"]] == ["XorMon lists 'vm0' (vm, vmware).", "XorMon lists 'vm1' (vm, vmware)."]
    assert {one["entity_kind"] for one in message["claims"]} == {"object"}
    wrong = only(world.compose({"kind": "existence", "entity_kind": "report", "result_refs": [result.ref],
                                "row": {"position": 0}}))
    assert failed_rule(wrong) == "R-SOURCE" and "r_" not in wrong["text"]


def test_one_property_read_needs_no_name_in_the_draft(world):
    app = world.obj("app01", "vm-app01")
    rows = [{"item_id": app.item_id, "object_ref": app.ref, "name": "app01", "properties": {"os": "Linux"}}]
    result = world.result("read_properties", {"rows": rows}, args={"properties": ["os"]},
                          subject=Subject(object_refs=[app.ref]))
    claim = only(world.compose({"kind": "property", "result_refs": [result.ref]}))
    assert claim["property"] == "os" and claim["value"] == "Linux"


ABSENCE_TOOLS = [name for name, sig in schemas.tool_signatures().items() if "absence" in (sig.get("x-claims") or [])]


@pytest.mark.parametrize("tool", ABSENCE_TOOLS)
def test_every_tool_that_offers_an_absence_backs_it_with_its_own_statement(world, tool):
    statement = f"Nothing came back from {tool.replace('_', ' ')} for this scope."
    result = world.result(tool, {"rows": []}, subject=Subject(scope={"platform": "vmware", "kind": "vm"}),
                          empty=EmptyMeaning(statement=statement, does_not_mean=["nothing exists"]))
    claim = only(world.compose({"kind": "absence", "result_refs": [result.ref]}))
    assert claim["kind"] == "absence" and claim["text"] == statement


def test_an_absence_is_offered_by_every_tool_that_keeps_an_empty_answer_and_value_only_where_a_measure_is():
    signatures = schemas.tool_signatures()
    for tool in ("alert_events", "topology", "capacity_forecast", "search_objects", "logs", "advisor", "tags"):
        assert "absence" in signatures[tool]["x-claims"], tool
    assert "value" not in signatures["alert_events"]["x-claims"]


def test_no_critical_events_is_said_as_count_and_as_absence_alike(world):
    app = world.obj("NIMBLE-01", "st-1", platform="nimble", kind="storage")
    world.ng.add("GET", "alerting/events",
                 params={"from": TODAY_FROM, "to": TODAY_TO, "item_ref": app.item_id, "level": "critical",
                         "page": 1, "limit": 1000},
                 response={"from": TODAY_FROM, "to": TODAY_TO, "count": 0, "events": []})
    answer = world.call("alert_events", {"subject": {"object_ref": app.ref}, "period": TODAY, "level": "critical"})
    ref = answer.refs_out.result_ref
    absence = only(world.compose({"kind": "absence", "subject": {"object_refs": [app.ref]}, "result_refs": [ref]}))
    count = only(world.compose({"kind": "count", "result_refs": [ref]}))
    assert absence["kind"] == "absence" and count["kind"] == "count" and count["count"] == 0
    # the level asked is said in the person's words, never the tool's "this scope in this window"
    assert absence["text"] == count["text"]
    assert absence["text"].startswith("No alert from XorMon rules of level critical was recorded for NIMBLE-01 today so far (")


def test_events_carry_no_value(world):
    rows = [{"item_id": "vm-1", "name": "v-1", "level": "warning", "time": world.clock()}]
    events = world.result("alert_events", {"rows": rows, "events": [], "count": 1}, args={"period": TODAY})
    claim = only(world.compose({"kind": "value", "result_refs": [events.ref], "row": {"position": 0}}))
    assert claim["kind"] == "unavailable" and "r_" not in claim["text"] and "alert_events" not in claim["text"]


def test_a_second_view_of_an_answered_object_is_not_left_unanswered(world):
    vm = world.obj("lnx-app-006", "5001-aa06", turn=2)
    view = world.obj("lnx-app-006", "esx-06_vm_5001-aa06", kind="esxi_vm", parent="esxi-06", turn=2)
    rows = [{"item_id": vm.item_id, "object_ref": vm.ref, "name": vm.name, "state": "ok", "as_of": world.clock()}]
    result = world.result("health", {"rows": rows})
    message = world.compose({"kind": "state", "result_refs": [result.ref], "row": {"object_ref": vm.ref}}, turn=2)
    assert not [one for block in message["blocks"] for one in block["badges"] if one["kind"] == "partial"], view


def test_the_object_an_answer_was_read_from_is_answered(world):
    host = world.obj("esxi-04", "esx-4", kind="esxi", turn=2)
    rows = [{"item_id": f"vm-{index}", "object_ref": None, "name": f"vm{index}", "platform": "vmware",
             "kind": "vm"} for index in range(3)]
    result = world.result("relations", {"rows": rows}, shape="relations",
                          args={"object_ref": host.ref, "direction": "children"},
                          subject=Subject(object_refs=[host.ref]), summary={"count": 3})
    message = world.compose({"kind": "count", "result_refs": [result.ref]}, turn=2)
    assert only(message)["count"] == 3
    assert not [one for block in message["blocks"] for one in block["badges"] if one["kind"] == "partial"]


def test_a_name_the_assistant_searched_on_its_own_is_not_named(world):
    world.obj("app02", "vm-app02", phrase=None, turn=2)
    named = world.obj("app03", "vm-app03", turn=2)
    empty = world.result("alerts_active", {"rows": []}, subject=Subject(scope={"platform": "vmware"}),
                         empty=EmptyMeaning(statement="No alert is firing now for this scope.",
                                            does_not_mean=["healthy"]))
    message = world.compose({"kind": "absence", "result_refs": [empty.ref]}, turn=2)
    partial = [one["text"] for block in message["blocks"] for one in block["badges"] if one["kind"] == "partial"]
    assert partial == [f"{named.name} was found but not answered"]


def _partial(message: dict[str, Any]) -> list[str]:
    return [one["text"] for block in message["blocks"] for one in block["badges"] if one["kind"] == "partial"]


NO_ALERT = EmptyMeaning(statement=EMPTY_MEANINGS["alerts_active"][0], does_not_mean=["healthy"])


def test_an_empty_read_for_one_object_answers_that_object_when_the_draft_names_none(world):
    app = world.obj("app03", "vm-app03", turn=2)
    empty = world.result("alerts_active", {"rows": []}, args={"subject": {"object_refs": [app.ref]}},
                         subject=Subject(object_refs=[app.ref]), empty=NO_ALERT)
    message = world.compose({"kind": "absence", "result_refs": [empty.ref]}, turn=2)
    claim = only(message)
    assert claim["kind"] == "absence" and claim["verification"]["passed"], claim
    assert claim["subject"]["object_refs"] == [app.ref]
    assert "app03" in claim["text"]
    assert _partial(message) == []


def test_an_empty_read_for_several_objects_answers_each_of_them(world):
    first, second = world.obj("app03", "vm-app03", turn=2), world.obj("app04", "vm-app04", turn=2)
    empty = world.result("alerts_active", {"rows": []}, args={"subject": {"object_refs": [first.ref, second.ref]}},
                         subject=Subject(object_refs=[first.ref, second.ref]), empty=NO_ALERT)
    message = world.compose({"kind": "absence", "result_refs": [empty.ref]}, turn=2)
    claim = only(message)
    assert claim["kind"] == "absence" and claim["verification"]["passed"], claim
    assert claim["subject"]["object_refs"] == [first.ref, second.ref]
    assert _partial(message) == []


def test_a_zero_count_over_an_empty_read_answers_the_object_it_was_read_for(world):
    app = world.obj("app03", "vm-app03", turn=2)
    empty = world.result("alerts_active", {"rows": [], "events": [], "count": 0},
                         args={"subject": {"object_refs": [app.ref]}}, subject=Subject(object_refs=[app.ref]),
                         empty=NO_ALERT)
    message = world.compose({"kind": "count", "result_refs": [empty.ref]}, turn=2)
    claim = only(message)
    assert claim["kind"] == "count" and claim["count"] == 0, claim
    assert claim["subject"]["object_refs"] == [app.ref]
    assert _partial(message) == []


def test_an_absence_naming_its_object_keeps_it_over_the_read(world):
    first, second = world.obj("app03", "vm-app03", turn=2), world.obj("app04", "vm-app04", turn=2)
    empty = world.result("alerts_active", {"rows": []}, args={"subject": {"object_refs": [first.ref, second.ref]}},
                         subject=Subject(object_refs=[first.ref, second.ref]), empty=NO_ALERT)
    claim = only(world.compose({"kind": "absence", "result_refs": [empty.ref],
                                "subject": {"object_refs": [second.ref]}}, turn=2))
    assert claim["kind"] == "absence" and claim["subject"]["object_refs"] == [second.ref]


def test_a_failed_claim_does_not_answer_what_it_was_read_from(world):
    host = world.obj("DR", "cl-dr", kind="cluster", turn=2)
    result = world.result("relations", {"rows": []}, shape="relations",
                          args={"object_ref": host.ref, "direction": "children"},
                          subject=Subject(object_refs=[host.ref]), complete=False)
    message = world.compose({"kind": "count", "result_refs": [result.ref]}, turn=2)
    assert message["claims"][0]["kind"] == "unavailable"
    # the unavailable claim is not about DR by name, and nothing verified rests on it: DR is marked
    partial = [one["text"] for block in message["blocks"] for one in block["badges"] if one["kind"] == "partial"]
    assert partial == ["DR was found but not answered"]


def test_which_object_offers_everything_the_words_found(world):
    found = [world.obj("db01", f"vm-db01-{side}", status="candidate", parent=side) for side in "abc"]
    other = world.obj("app01", "vm-app01")
    message = world.compose({"kind": "question", "result_refs": [], "question": {
        "text": "", "why": "ambiguous_object", "allow_free_text": True,
        "options": [{"object_ref": found[1].ref}, {"object_ref": other.ref}, {"object_ref": found[0].ref}]}})
    claim = only(message)
    assert [one["object_ref"] for one in claim["options"]] == [found[1].ref, found[0].ref, found[2].ref]
    assert claim["question"] == 'Several objects match "db01". Which one do you mean?'


def test_a_failed_check_is_said_without_refs_rules_or_tool_names(world):
    advice = world.result("advisor", {"rows": []})
    message = world.compose({"kind": "value", "result_refs": [advice.ref], "row": {"position": 0}})
    text = only(message)["text"]
    assert "r_" not in text and "advisor" not in text and "R-" not in text
    # what was read and what the answer lacks; never the check's own sentence
    assert text == ("I could not answer this question: I read the sizing advice, but that read does not "
                    "answer this question as it was asked. You can ask me to show the sizing advice.")


def test_an_unavailable_reason_never_quotes_what_the_model_sent(world):
    world.refusals.append(SeenRefusal(tool="compose_answer", code="malformed_request",
                                      message=f"The claim drafts do not match compose_answer: claims/0/note: "
                                              f"'{MARKER}' is too long"))
    message = world.compose({"kind": "unavailable", "result_refs": [], "unavailable_reason": "malformed_request"})
    assert MARKER not in said(message) and "compose_answer" not in said(message)
    # NG failing on a read is said as that; what NG did is for the log
    world.refusals.append(SeenRefusal(tool="read_metrics", code="ng_error",
                                      message="XorMon closed the connection without answering; nothing was read."))
    kept = only(world.compose({"kind": "unavailable", "result_refs": [], "unavailable_reason": "ng_error"}))
    assert kept["text"] == "I could not answer this question: XorMon did not answer this read."


def test_rows_of_a_listing_whose_table_is_shown_are_not_repeated_as_failures(world):
    host = world.obj("esxi-04", "esx-4", kind="esxi")
    rows = [{"item_id": f"vm-{index}", "object_ref": None, "name": f"vm{index}", "platform": "vmware",
             "kind": "vm"} for index in range(3)]
    result = world.result("relations", {"rows": rows}, shape="relations",
                          args={"object_ref": host.ref, "direction": "children"},
                          subject=Subject(object_refs=[host.ref]), summary={"count": 3})
    drafts = [{"kind": "count", "result_refs": [result.ref]}]
    drafts += [{"kind": "relation", "relation": "parent", "result_refs": [result.ref], "row": {"position": index}}
               for index in range(3)]
    message = world.compose(*drafts)
    assert [one["kind"] for one in message["claims"]] == ["count"]
    assert message["blocks"][0]["type"] == "table" and message["blocks"][0]["config"]["total_rows"] == 3


def test_the_same_failure_for_several_drafts_is_said_once(world):
    advice = world.result("advisor", {"rows": []})
    message = world.compose(*[{"kind": "value", "result_refs": [advice.ref], "row": {"position": index}}
                              for index in range(3)])
    assert len(message["claims"]) == 3 and len(message["blocks"]) == 1
    assert message["blocks"][0]["config"]["markdown"] == \
        ("I could not answer this question: I read the sizing advice, but that read does not answer this "
         "question as it was asked. You can ask me to show the sizing advice.")


def test_a_claim_said_twice_in_one_answer_is_said_once(world):
    _app, _cpu, result = _one_read(world)
    message = world.compose({"kind": "value", "result_refs": [result.ref]},
                            {"kind": "value", "result_refs": [result.ref], "row": {"position": 0}})
    assert len(message["claims"]) == 1 and len(message["blocks"]) == 1


def test_an_unsaid_period_is_asked_for_in_the_instructions():
    from pyxbotagent.agent import prompt
    from pyxbotagent.compose import COMPOSED_KINDS
    text = prompt.instructions(COMPOSED_KINDS)
    assert "never choose one yourself" in text and "subject.scope" in text
    assert "as the person wrote it, whole" in text and "one measure" in text.casefold()


def _expired_scope_read(world: World) -> Result:
    # a scope whose data is gone: no set, no object refs any more
    rows = [{"item_id": "vm-1", "name": "v-1"}]
    result = world.result("list_objects", rows, subject=Subject(scope={"platform": "vmware", "kind": "vm"}),
                          summary={"count": 1})
    world.fresh.discard(result.ref)
    world.clock.advance(25 * 3_600_000)
    return result


def test_a_set_no_longer_held_asks_for_a_new_selection_and_a_click_says_so(world):
    from pyxbotagent.compose import resolve_answer
    from pyxbotagent.core.ask import AnswerToQuestion
    from pyxbotagent.testing import ask_request
    expired = _expired_scope_read(world)
    env = world.env()
    composed = compose_answer([{"kind": "count", "result_refs": [expired.ref]}], env)
    claim = composed.parts[0].claim
    assert claim["kind"] == "question" and claim["why"] == "confirm_new_selection"
    assert [one["label"] for one in claim["options"]] == ["Make a new selection"]
    for question in composed.questions:
        world.store.put_question(world.ctx, question)
    click = ask_request("", context=world.ctx, answer_to=AnswerToQuestion(question_id=claim["question_id"],
                                                                            option_id="1"))
    resolution = resolve_answer(store=world.store, durable=world.store, ctx=world.ctx, turn_seq=2, request=click,
                                catalog=StaticCatalog(), now_ms=world.clock())
    assert resolution.ask_again is None and resolution.answered == claim["question_id"]
    assert "new selection" in resolution.notes[0] and "never as the earlier set" in resolution.notes[0]


def test_words_typed_into_a_question_of_values_are_its_answer_never_the_same_question_again(world):
    from pyxbotagent.compose import resolve_answer
    from pyxbotagent.core.ask import AnswerToQuestion
    from pyxbotagent.testing import ask_request
    env = world.env()
    composed = compose_answer([{"kind": "question", "result_refs": [], "question": {
        "text": "", "why": "missing_period", "allow_free_text": True,
        "options": [{"value": "today"}, {"value": "yesterday"}]}}], env)
    claim = composed.parts[0].claim
    for question in composed.questions:
        world.store.put_question(world.ctx, question)
    for typed, expected in (("yesterday please", "names 'yesterday'"), ("the whole of last week", "own words")):
        request = ask_request("", context=world.ctx, answer_to=AnswerToQuestion(
            question_id=claim["question_id"], free_text=typed))
        resolution = resolve_answer(store=world.store, durable=world.store, ctx=world.ctx, turn_seq=2,
                                    request=request, catalog=StaticCatalog(), now_ms=world.clock())
        assert resolution.ask_again is None and expected in resolution.notes[0], resolution.notes


def test_a_set_made_anew_by_the_same_request_says_the_earlier_one_is_kept(world):
    from pyxbotagent.core.refs import RelatedTo
    rows = [{"item_id": "vm-1", "name": "v-1"}, {"item_id": "vm-2", "name": "v-2"}]
    first = world.result("list_objects", rows, subject=Subject(scope={"platform": "vmware", "kind": "vm"}))
    earlier = world.selection(["vm-1", "vm-2"], result=first)
    again = world.result("list_objects", rows, subject=Subject(scope={"platform": "vmware", "kind": "vm"}))
    newer = world.selection(["vm-1", "vm-2"], result=again)
    world.store.put_selection(world.ctx, newer.model_copy(update={"related_to": RelatedTo(
        ref=earlier.ref, relation="explicit_new_selection")}))
    message = world.compose({"kind": "count", "result_refs": [again.ref]})
    notes = [one["text"] for block in message["blocks"] for one in block["badges"]]
    assert any("a new selection" in one and "earlier set is still held" in one for one in notes)


def test_a_state_says_ngs_reason_and_says_when_ng_gave_none(world):
    eseries = world.obj("SIM - eseries", "st-es", platform="eseries", kind="storage")
    morpheus = world.obj("HPEMorpheus", "st-hm", platform="hpe", kind="storage")
    plain = world.obj("pve001", "pv-1", platform="proxmox", kind="node")
    at = world.clock() - 60_000
    rows = [{"item_id": eseries.item_id, "object_ref": eseries.ref, "name": eseries.name, "state": "error",
             "note": "drive predicted failure in slot 06:01", "as_of": at},
            {"item_id": morpheus.item_id, "object_ref": morpheus.ref, "name": morpheus.name, "state": "error",
             "note": None, "as_of": at},
            {"item_id": plain.item_id, "object_ref": plain.ref, "name": plain.name, "state": "error", "as_of": at}]
    result = world.result("health", {"rows": rows})
    texts = [one["text"] for one in world.compose(*[{"kind": "state", "result_refs": [result.ref],
                                                     "row": {"position": index}} for index in range(3)])["claims"]]
    assert "error - drive predicted failure in slot 06:01" in texts[0]
    assert "error - XorMon gives no reason for it" in texts[1]
    # a row that does not keep the field says nothing about a reason: none is claimed either way
    assert "reason" not in texts[2] and texts[2].startswith("pve001 health: error (as of ")


def test_a_property_read_by_its_key_is_said_in_the_keys_words(world):
    host = world.obj("hvehost7", "hv-7", platform="hyperv", kind="server")
    rows = [{"item_id": host.item_id, "object_ref": host.ref, "name": "hvehost7",
             "properties": {"server_type": "Standalone"}}]
    result = world.result("read_properties", {"rows": rows}, args={"properties": ["server_type"]},
                          subject=Subject(object_refs=[host.ref]))
    claim = only(world.compose({"kind": "property", "result_refs": [result.ref], "property": "server_type"}))
    assert claim["text"].startswith("hvehost7 Server type: Standalone (as read ")


def test_an_item_id_in_a_refusal_is_not_read_by_the_person(world):
    world.refusals.append(SeenRefusal(tool="health", code="no_access",
                                      message="the public API refused access to one of the asked objects "
                                              "(6947625b-1111-2222-3333-444455556666)."))
    claim = only(world.compose({"kind": "unavailable", "result_refs": [], "unavailable_reason": "no_access"}))
    assert "6947625b" not in claim["text"]
    assert claim["text"] == ("I could not answer this question: XorMon did not confirm that you may see every object "
                             "asked about, so nothing of them is shown.")


def test_an_object_read_beside_the_answered_one_but_not_answered_is_still_marked(world):
    app, app2 = world.obj("app01", "vm-app01", turn=2), world.obj("app02", "vm-app02", turn=2)
    cpu = world.metric()
    window = window_of(TODAY, timezone=world.ctx.timezone, now_ms=world.clock())
    rows = [{"item_id": one.item_id, "object_ref": one.ref, "name": one.name, "unit": "%", "value": value}
            for one, value in ((app, 25.0), (app2, 40.0))]
    result = world.result("read_metrics", {"rows": rows, "set": None},
                          args={"subject": {"object_refs": [app.ref, app2.ref]}, "measure_ref": cpu.ref},
                          window=window, values_mode="avg",
                          subject=Subject(object_refs=[app.ref, app2.ref], measure_refs=[cpu.ref]))
    message = world.compose({"kind": "value", "result_refs": [result.ref], "row": {"object_ref": app.ref}}, turn=2)
    partial = [one["text"] for block in message["blocks"] for one in block["badges"] if one["kind"] == "partial"]
    assert partial == ["app02 was found but not answered"]
