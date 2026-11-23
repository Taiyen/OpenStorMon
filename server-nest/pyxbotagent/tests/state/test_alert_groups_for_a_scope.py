"""Alert groups are filtered to the scope's platform/kind in code; none matching is a result, never the whole list."""

from __future__ import annotations

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.testing import StaticCatalog

GROUPS = {"message": "ok", "data": [
    {"alerting_group_id": "g-1", "label": "Ping", "alertType": "metric", "class": "storage", "hw_type": "customip",
     "subsystem": "device", "disabled": False, "alerts": [{"alerting_id": "a-1"}]},
    {"alerting_group_id": "g-2", "label": "AlertGroup1", "alertType": "metric", "class": "storage", "hw_type": None,
     "subsystem": "device", "disabled": False, "alerts": [{"alerting_id": "a-2"}]},
    {"alerting_group_id": "g-3", "label": "VM CPU", "alertType": "metric", "class": "virtualization",
     "hw_type": "vmware", "subsystem": "vm", "disabled": False, "alerts": [{"alerting_id": "a-3"}]},
]}


def _claims(ctx, store, fake_ng, clock, kind: str, ref: str):
    env = ComposeEnv(ctx=ctx, store=store, ng=fake_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={ref})
    message = build_message(compose_answer([{"kind": kind, "result_refs": [ref]}], env), thread_id=ctx.thread_id,
                            turn_seq=1, created_at=clock(), trace=[], usage=None, turn_ms=0)
    assert not schemas.errors(message, "message"), schemas.errors(message, "message")
    return message["claims"]


def test_the_groups_for_a_platform_and_kind_are_judged_over_every_group(run, fake_ng):
    fake_ng.add("GET", "alerting/groups", response=GROUPS)
    answer = run("alert_rules", {"platform": "vmware", "kind": "vm"}).answer
    assert [row["name"] for row in answer.rows] == ["VM CPU"]
    assert answer.narrowed.asked == 3 and answer.narrowed.outside == 2


def test_no_group_for_the_scope_is_none_passed_never_the_whole_list(run, fake_ng, store, ctx, clock):
    fake_ng.add("GET", "alerting/groups", response={"message": "ok", "data": GROUPS["data"][:2]})
    answer = run("alert_rules", {"platform": "vmware", "kind": "vm"}).answer
    assert answer.rows == [] and answer.narrowed.outside == answer.narrowed.asked == 2
    [claim] = _claims(ctx, store, fake_ng, clock, "count", answer.refs_out.result_ref)
    assert claim["kind"] == "none_passed" and claim["verification"]["passed"]
    assert "platform is vmware; kind is vm" in claim["text"] and "Ping" not in claim["text"]


def test_counterpart_without_a_scope_every_group_is_listed(run, fake_ng):
    fake_ng.add("GET", "alerting/groups", response=GROUPS)
    answer = run("alert_rules", {}).answer
    assert len(answer.rows) == 3 and answer.narrowed is None
