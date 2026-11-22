"""Live 10 Oct (gpt-4.1): "How was the health of SIM - compellent yesterday?" read the health state twice (two
views) and said "ignored, the time of this state was not given" twice, once per read. One state of one object read
twice is said once; the same words of another set, window or table stay two answers."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools.registry import REGISTRY, load_tool_modules

load_tool_modules()


def named(store, ctx, clock) -> ObjectRef:
    obj = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="cmp-dev", class_="storage", platform="compellent",
                    kind="device", name="SIM - compellent", verified_by="search", verified_at=clock(),
                    status="determined", candidates_found=1,
                    origin=Origin(turn_seq=1, how="named", phrase="SIM - compellent"))
    store.put_object_ref(ctx, obj)
    return obj


def health_twice(store, ctx, clock, fake_ng, obj: ObjectRef) -> list[str]:
    row = {"item_id": obj.item_id, "label": obj.name, "hw_type": "compellent", "subsystem": "device", "status": "ok",
           "ignored": True, "connection_status": "unknown", "data_status": "unknown"}
    fake_ng.add("GET", "global_status", params={"item_id": obj.item_id}, response=[row])
    tctx = tool_ctx(call=ctx, sentence="How is the health of SIM - compellent?", catalog=StaticCatalog(),
                    clock=clock)
    refs = []
    for view in ("verdict", "all_states"):
        outcome = REGISTRY.call("health", tctx, store, fake_ng, {"subject": {"object_ref": obj.ref}, "view": view})
        assert outcome.ok, outcome.to_json()
        refs.append(outcome.answer.refs_out.result_ref)
    return refs


def message_of(store, ctx, clock, fake_ng, refs: list[str], drafts: list[dict[str, Any]]) -> dict[str, Any]:
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results=set(refs), sentence="How is the health of SIM - compellent?")
    return build_message(compose_answer(drafts, env), thread_id=ctx.thread_id, turn_seq=1, created_at=clock(),
                         trace=[], usage=None, turn_ms=0)


def test_one_objects_state_read_twice_is_said_once(store, ctx, clock, fake_ng):
    obj = named(store, ctx, clock)
    refs = health_twice(store, ctx, clock, fake_ng, obj)
    message = message_of(store, ctx, clock, fake_ng, refs, [
        {"kind": "state", "result_refs": [ref], "row": {"object_ref": obj.ref}} for ref in refs])
    states = [one for one in message["claims"] if one["kind"] == "state" and one["verification"]["passed"]]
    assert len(states) == 1, [one["text"] for one in message["claims"]]
    assert len([one for one in message["blocks"] if one["type"] == "value"]) == 1


def test_counterexample_the_states_of_two_objects_are_both_said(store, ctx, clock, fake_ng):
    obj = named(store, ctx, clock)
    other = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="cmp-dev-2", class_="storage", platform="compellent",
                      kind="device", name="SIM - compellent - 2", verified_by="search", verified_at=clock(),
                      status="determined", candidates_found=1,
                      origin=Origin(turn_seq=1, how="named", phrase="SIM - compellent - 2"))
    store.put_object_ref(ctx, other)
    rows = [{"item_id": one.item_id, "label": one.name, "hw_type": "compellent", "subsystem": "device",
             "status": "ok", "ignored": True, "connection_status": "unknown", "data_status": "unknown"}
            for one in (obj, other)]
    fake_ng.add("GET", "global_status", params={"hw_type": "compellent"}, response=rows)
    tctx = tool_ctx(call=ctx, sentence="How is the health of SIM - compellent and SIM - compellent - 2?",
                    catalog=StaticCatalog(), clock=clock)
    outcome = REGISTRY.call("health", tctx, store, fake_ng, {"subject": {"object_refs": [obj.ref, other.ref]}})
    assert outcome.ok, outcome.to_json()
    ref = outcome.answer.refs_out.result_ref
    message = message_of(store, ctx, clock, fake_ng, [ref], [
        {"kind": "state", "result_refs": [ref], "row": {"object_ref": one.ref}} for one in (obj, other)])
    assert len([one for one in message["claims"] if one["kind"] == "state" and one["verification"]["passed"]]) == 2


def part(kind: str, text: str, ref: str, objects: list[str], *, window: Any = None, badge: str | None = None,
         block: str = "value") -> Any:
    from pyxbotagent.compose.base import Part
    claim = {"kind": kind, "text": text, "source": {"result_refs": [ref]}, "verification": {"passed": True},
             "subject": {"object_refs": objects, "selection_ref": None}, "window": window}
    return Part(claim=claim, block=block, covers=list(objects),
                badges=[{"kind": "note", "text": badge}] if badge else [])


def said_once(*parts: Any) -> list[Any]:
    from pyxbotagent.compose.base import Composed
    from pyxbotagent.compose.claims import _said_once
    composed = Composed(parts=list(parts))
    _said_once(composed)
    return composed.parts


def test_one_said_twice_keeps_what_the_other_rested_on_and_covered():
    [kept] = said_once(part("state", "SIM - compellent health: ignored.", "r_1", ["o_1"]),
                       part("state", "SIM - compellent health: ignored.", "r_2", ["o_1"], badge="read twice"))
    assert kept.claim["source"]["result_refs"] == ["r_1", "r_2"] and kept.covers == ["o_1"]
    assert [one["text"] for one in kept.badges] == ["read twice"]


@pytest.mark.parametrize("second", [
    part("count", "NG counts 12 VMware VMs.", "r_2", []),  # two sets with equal counts: no objects named
    part("value", "CPU of db01: 40 %.", "r_2", ["o_1"], window={"label": "yesterday"}),  # another window
    part("value", "CPU of db01: 40 %.", "r_2", ["o_1"], block="table"),  # a table of its own
])
def test_counterexample_the_same_words_of_another_set_window_or_table_stay_two_answers(second):
    first = part(second.claim["kind"], second.claim["text"], "r_1", list(second.claim["subject"]["object_refs"]),
                 block=second.block)
    assert len(said_once(first, second)) == 2
