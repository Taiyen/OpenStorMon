"""An empty NG rule engine result is neither a device health verdict nor an absence of vendor events."""

from __future__ import annotations

import pytest

from pyxbotagent.testing.shown import shown
from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.testing import StaticCatalog
from pyxbotagent.tools.state import ALERT_PAGE

TODAY = {"kind": "calendar", "calendar": "today"}
BOUNDS = {"from": "2026-09-23T22:00:00.000Z", "to": "2026-09-24T08:00:00.000Z"}


def _request(tool, ref, level):
    args = {"subject": {"object_ref": ref}, **({"level": level} if level else {})}
    params = {"item_ref": "node-a", "page": 1, "limit": ALERT_PAGE, **({"level": level} if level else {})}
    if tool == "alert_events":
        args["period"] = TODAY
        params.update(BOUNDS)
    return args, params


def _compose(ctx, store, clock, ref, kind):
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={ref})
    message = build_message(compose_answer([{"kind": kind, "result_refs": [ref]}], env),
                            thread_id=ctx.thread_id, turn_seq=1, created_at=clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message")
    return message


@pytest.mark.parametrize("tool", ["alerts_active", "alert_events"])
@pytest.mark.parametrize("level", [None, "critical"])
@pytest.mark.parametrize("kind", ["absence", "count"])
def test_empty_result_and_sentence_name_rules_source_scope_level_and_time(
        run, fake_ng, put_object, stored, ctx, store, clock, tool, level, kind):
    obj = put_object("node-a", "archive-node")
    args, params = _request(tool, obj, level)
    path = "alerting/active" if tool == "alerts_active" else "alerting/events"
    fake_ng.add("GET", path, params=params, response={"count": 0, "events": []})
    outcome = run(tool, args)
    assert outcome.ok
    answer = outcome.answer
    assert "NG" in answer.empty.statement and "rule" in answer.empty.statement.lower()
    assert {"healthy", "no problems", "no vendor events", "nothing is watched"} <= set(answer.empty.does_not_mean)
    result, data = stored(answer.refs_out.result_ref)
    assert result.summary["source"] == answer.summary["source"] and "NG" in result.summary["source"]
    assert not data["rows"]
    message = _compose(ctx, store, clock, result.ref, kind)
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["kind"] == kind
    assert "XorMon rules" in claim["text"] and "archive-node" in claim["text"]
    assert ("right now" if tool == "alerts_active" else "today so far") in claim["text"]
    if level:
        assert level in claim["text"]
    if kind == "absence":
        assert claim["statement"] == shown(answer.empty.statement)
    else:
        assert claim["count"] == 0
    visible = "\n".join(block["fallback_text"] for block in message["blocks"])
    assert claim["text"] in visible and "healthy" not in visible.lower() and "nothing is watched" not in visible


@pytest.mark.parametrize("tool", ["alerts_active", "alert_events"])
def test_unavailable_rule_engine_read_is_an_error_with_no_empty_result(run, fake_ng, put_object, store, ctx, tool):
    obj = put_object("node-a", "archive-node")
    args, params = _request(tool, obj, None)
    path = "alerting/active" if tool == "alerts_active" else "alerting/events"
    fake_ng.add("GET", path, params=params, error={"status": 503, "body": "unavailable"})
    outcome = run(tool, args)
    assert not outcome.ok and outcome.refusal.code == "ng_error"
    assert not store.list_results(ctx)
