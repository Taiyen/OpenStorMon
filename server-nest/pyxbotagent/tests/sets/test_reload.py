"""Reloading a result re-reads the same objects if they're still held, refuses if the set is gone, and never overwrites the old ref."""

from __future__ import annotations

import pytest

import pyxbotagent.tools.sets as sets
from pyxbotagent.core import schemas
from pyxbotagent.core.envelope import RefsOut, ToolAnswer
from pyxbotagent.core.period import parse_period, window_of
from pyxbotagent.core.refs import HOUR_MS, Freshness, Recipe, Result, Subject, pending_data
from pyxbotagent.testing import SAMPLE_NOW_MS
from pyxbotagent.tools.registry import Registry

TODAY = {"kind": "calendar", "calendar": "today"}
LAST_DAY = {"kind": "rolling", "rolling": "lastDay"}


@pytest.fixture
def rerun(monkeypatch):
    """A stand-in for the measuring tool: it keeps what it was asked and stores one result for it."""
    registry = Registry()
    asked: list[dict] = []

    @registry.tool("read_metrics")
    def read_metrics(tctx, store, ng, args):
        asked.append(args)
        window = window_of(args["period"], timezone=tctx.call.timezone, now_ms=tctx.now_ms())
        ref = store.allocate_ref(tctx.call, "r")
        now = tctx.now_ms()
        store.put_result(tctx.call, Result(
            ref=ref, tool="read_metrics", recipe=Recipe(tool="read_metrics", args=args, window=window,
                                                        period_asked=parse_period(args["period"])),
            subject=Subject(selection_ref=args["subject"].get("selection_ref")), shape="rows", window=window,
            complete=True, freshness=Freshness(read_at=now), data=pending_data(now), created_at=now),
            {"rows": [{"item_id": "id-1", "cpu": 12.0}]})
        return ToolAnswer(tool="read_metrics", refs_out=RefsOut(result_ref=ref), window=window,
                          extras={"windows": [window.to_json()], "set_value": None, "unit": "%"})

    monkeypatch.setattr(sets, "_tools_registry", lambda: registry)
    return asked


def _measured(make_set, period):
    window = window_of(period, timezone="Europe/Prague", now_ms=SAMPLE_NOW_MS)
    args = {"subject": {"scope": {"kind": "vm"}}, "measure_ref": "m_1", "period": period, "values": "avg"}
    return make_set(["id-1", "id-2"], tool="read_metrics", args=args, window=window, period=parse_period(period))


def test_expired_data_is_read_again_for_the_same_objects_with_the_same_bounds(call, make_set, rerun, clock, store,
                                                                                ctx):
    sel, old = _measured(make_set, TODAY)
    clock.advance(25 * HOUR_MS)
    outcome = call("reload_result", {"result_ref": old.ref})
    assert outcome.ok, outcome.to_json()
    sent = rerun[0]
    assert sent["subject"] == {"selection_ref": sel.ref}  # the same members, not the scope again
    assert sent["period"] == {"kind": "explicit", "start": old.window.from_, "end": old.window.to}
    answer = outcome.answer
    assert answer.extras["reloaded_from"] == old.ref and answer.extras["same_window"] is True
    assert "same 2 objects" in answer.notes[0]
    new = store.get_result(ctx, answer.refs_out.result_ref)
    assert new.ref != old.ref and new.reloaded_from == old.ref
    assert store.get_selection(ctx, sel.ref).item_ids == ["id-1", "id-2"]  # the set stays as it was
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")


def test_named_days_are_read_again_with_the_same_bounds(call, make_set, rerun, clock):
    named = {"kind": "date", "date": "2026-09-20", "through": "2026-09-22"}
    _sel, old = _measured(make_set, named)
    clock.advance(25 * HOUR_MS)
    answer = call("reload_result", {"result_ref": old.ref}).answer
    assert rerun[0]["period"] == {"kind": "explicit", "start": old.window.from_, "end": old.window.to}
    assert answer.extras["same_window"] is True and "same window as before" in answer.notes[0]


def test_a_rolling_window_moves_and_says_so(call, make_set, rerun, clock):
    _sel, old = _measured(make_set, LAST_DAY)
    clock.advance(25 * HOUR_MS)
    answer = call("reload_result", {"result_ref": old.ref}).answer
    assert rerun[0]["period"] == LAST_DAY
    assert answer.extras["same_window"] is False
    assert "new window" in answer.notes[0]


def test_a_gone_set_is_refused_and_never_replaced(call, rerun, store, ctx, clock):
    lost = store.allocate_ref(ctx, "s")  # the set this result was read for is no longer held
    ref = store.allocate_ref(ctx, "r")
    args = {"subject": {"selection_ref": lost}, "measure_ref": "m_1", "period": TODAY}
    store.put_result(ctx, Result(ref=ref, tool="read_metrics", recipe=Recipe(tool="read_metrics", args=args),
                                 subject=Subject(selection_ref=lost), shape="rows", complete=True,
                                 freshness=Freshness(read_at=SAMPLE_NOW_MS), data=pending_data(SAMPLE_NOW_MS),
                                 created_at=SAMPLE_NOW_MS), {"rows": []})
    clock.advance(25 * HOUR_MS)
    for tool in ("reload_result", "read_result"):
        outcome = call(tool, {"result_ref": ref})
        assert outcome.refusal_code == "selection_expired"
        assert outcome.refusal.detail["access"]["outcome"] == "identity_expired"
        assert outcome.refusal.detail["ask"] == "confirm_new_selection"
    assert rerun == []  # nothing was run in place of the lost set
    assert store.list_selections(ctx) == []


def test_a_set_computed_here_is_not_reloaded(call, make_set, allow, rerun):
    a, _ = make_set(["id-1"])
    allow(["id-1"])
    union = call("combine_selections", {"op": "union", "a": a.ref, "b": a.ref}).answer
    outcome = call("reload_result", {"result_ref": union.refs_out.result_ref})
    assert outcome.refusal_code == "unsupported" and "read_selection" in outcome.refusal.detail["next_step"]
    assert "read_selection" not in outcome.refusal.message and "r_" not in outcome.refusal.message
