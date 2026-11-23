"""A cut ranking of alert events read for a held set of VMs: the set holds the VMs, not the events ranked."""

from __future__ import annotations

from typing import Any

from pyxbotagent.agent import prompt
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer, partial_badges
from pyxbotagent.core import schemas
from pyxbotagent.core.ids import new_uuid
from pyxbotagent.core.refs import Freshness, GrainCount, Order, Recipe, Result, Selection, SelectionOrigin, Subject
from pyxbotagent.core.refs import pending_data
from pyxbotagent.core.threads import MessageRecord, working_state
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools import state  # noqa: F401 - registers the state tools
from pyxbotagent.tools.registry import REGISTRY

from .conftest import ranking_lines

TODAY = {"kind": "calendar", "calendar": "today"}
TODAY_FROM, TODAY_TO = "2026-09-23T22:00:00.000Z", "2026-09-24T08:00:00.000Z"
ASKED = "the 3 newest alert events of these VMs"


def _fired(item_id: str, name: str) -> dict[str, Any]:
    return {"item_id": item_id, "label": name, "hw_type": "vmware", "subsystem": "vm", "overlimit": "97",
            "triggered": None}


def _event(event_id: str, at: str, *items: dict[str, Any]) -> dict[str, Any]:
    return {"alerting_history_id": event_id, "triggered": at, "level": "major",
            "metric": {"key": "cpu_util", "label": "CPU utilization", "unit": "%"}, "limit": 90,
            "alerting_group": {"alerting_group_id": "g-1", "label": "VM CPU"}, "items": list(items),
            "items_count": len(items), "items_dropped": 0}


def _top3_events_of_146_vms(store, ctx, clock, fake_ng) -> tuple[str, str]:
    """Turn 1 ranks the 3 newest of 8 events read for a held set of 146 VMs; returns the set and turn 2's state."""
    now = clock()
    scope = {"platform": "vmware", "kind": "vm"}
    listing = store.put_result(ctx, Result(
        ref=store.allocate_ref(ctx, "r"), tool="list_objects", recipe=Recipe(tool="list_objects", args={"scope": scope}),
        subject=Subject(scope=scope), shape="rows", complete=True, freshness=Freshness(read_at=now),
        data=pending_data(now), created_at=now), [])
    asked = Selection(ref=store.allocate_ref(ctx, "s"), recipe=listing.recipe,
                      item_ids=[f"vm-{index}" for index in range(146)],
                      grains=[GrainCount(platform="vmware", kind="vm", count=146)],
                      order=Order(label="in the order NG listed them"), complete=True, total_count=146,
                      origin=SelectionOrigin(turn_seq=1, operation="tool"), result_ref=listing.ref, created_at=now)
    store.put_selection(ctx, asked)
    fake_ng.add("GET", "alerting/events",
                params={"from": TODAY_FROM, "to": TODAY_TO, "hw_type": "vmware", "subsystem": "vm", "page": 1,
                        "limit": 1000},
                response={"from": TODAY_FROM, "to": TODAY_TO, "count": 8,
                          "events": [_event(f"e-{index}", f"2026-09-24T0{7 - index}:00:00.000Z",
                                            _fired(f"vm-{index}", f"v-{index}")) for index in range(8)]})
    tctx = tool_ctx(call=ctx, sentence=ASKED, catalog=StaticCatalog(), clock=clock)
    outcome = REGISTRY.call("alert_events", tctx, store, fake_ng,
                            {"subject": {"selection_ref": asked.ref}, "period": TODAY})
    assert outcome.ok, outcome.refusal
    ref = outcome.answer.refs_out.result_ref
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={ref}, refusals=[])
    composed = compose_answer([{"kind": "ranking", "result_refs": [ref], "top_n": 3}], env)
    message = build_message(composed, thread_id=ctx.thread_id, turn_seq=1, created_at=now, trace=[], usage=None,
                            turn_ms=0, extra_badges=partial_badges(composed, store, ctx, 1))
    assert not schemas.errors(message, "message")
    [claim] = message["claims"]
    assert claim["kind"] == "ranking" and claim["of_total"] == 8 and len(claim["top"]) == 3
    records = [MessageRecord(message_id=new_uuid(), thread_id=ctx.thread_id, seq=1, role="user", text=ASKED,
                             created_at=now),
               MessageRecord(message_id=new_uuid(), thread_id=ctx.thread_id, seq=1, role="assistant",
                             message=message, created_at=now)]
    selections = store.list_selections(ctx)
    held = working_state(records, turn_seq=2, objects=store.list_object_refs(ctx), selections=selections,
                         results=store.list_results(ctx))
    text = prompt.working_state_text(held, objects=store.list_object_refs(ctx), selections=selections)
    print(text)
    return asked.ref, text


def test_a_set_of_vms_is_not_said_to_hold_all_the_events_ranked(store, ctx, clock, fake_ng):
    asked, text = _top3_events_of_146_vms(store, ctx, clock, fake_ng)
    for line in ranking_lines(text):
        # the 146 VMs the events were read for are not the 8 events the ranking ranked
        assert f"read {asked}, which holds them all" not in line


def test_follow_up_a_ranking_of_events_is_not_told_to_add_an_argument_its_tool_does_not_take(store, ctx, clock,
                                                                                               fake_ng):
    _asked, text = _top3_events_of_146_vms(store, ctx, clock, fake_ng)
    for line in ranking_lines(text):
        assert "again with an ordering" not in line
