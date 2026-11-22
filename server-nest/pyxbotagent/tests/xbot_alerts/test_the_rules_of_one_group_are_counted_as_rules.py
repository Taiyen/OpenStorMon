"""Beside one group's rules, why their state is empty is counted in rules, the rows the table shows."""

from __future__ import annotations

from tests.xbot_alerts._notes import state_note, state_badges

from typing import Any

import pytest

from pyxbotagent.core import schemas
from pyxbotagent.testing.shown import shown
from pyxbotagent.core.deadline import NgCallNotSent
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools.registry import call_tool

STATE_DOOR = "alerting/alerts/group/status"
NG_FAILED = "NG ran into an error of its own while answering"
NOT_ACCEPTED = "I asked NG for it in a form NG does not accept"
UNANSWERED = "NG did not answer this read"


def _badges(message) -> list[str]:
    return state_badges(message)


def _vm_pressure(fake_ng, lab) -> list[dict[str, Any]]:
    """One group with three rules that fired and one that never did."""
    fired = lab.NOW_S - 3 * lab.MINUTE_S
    rules = [lab.rule("a-cpu", "cpu_util", 90, "major", fired_s=fired),
             lab.rule("a-mem", "mem_used", 95, "warning", fired_s=fired - lab.MINUTE_S),
             lab.rule("a-swap", "swap_used", 50, "warning", fired_s=fired - 2 * lab.MINUTE_S),
             lab.rule("a-rdy", "cpu_ready", 10, "info", fired_s=None)]
    fake_ng.add("GET", "alerting/groups", response={"message": "ok", "data": [
        lab.group("g-vm", "VM pressure", "virtualization", "vmware", "vm", *rules)]})
    fake_ng.add("GET", "alerting/alerts/g-vm", response={"message": "ok", "data": rules})
    return rules


def _states_by_rule(answer) -> dict[str, str | None]:
    return {row["name"]: row["state"] for row in answer.rows}


@pytest.mark.parametrize("error, words", [({"status": 500, "body": "boom"}, NG_FAILED),
                                          ({"status": 503, "body": "busy"}, NG_FAILED),
                                          ({"status": 404, "body": "gone"}, NOT_ACCEPTED),
                                          ({"kind": "timeout"}, UNANSWERED),
                                          ({"kind": "connection"}, UNANSWERED)])
def test_the_rules_a_failed_state_read_left_empty_are_counted_as_rules(run, fake_ng, compose, lab, error, words):
    _vm_pressure(fake_ng, lab)
    fake_ng.add("GET", f"{STATE_DOOR}/g-vm", error=error)
    answer = run("alert_rules", {"group": "VM pressure"}, sentence="Show me the rules of VM pressure.").answer
    assert _states_by_rule(answer) == {"cpu_util above 90": None, "mem_used above 95": None,
                                       "swap_used above 50": None, "cpu_ready above 10": "not triggered"}
    assert answer.summary["state_unknown_rules"] == 3 and answer.summary["triggered_rules"] == 0
    said = f"The state of 3 alert rules is left empty: {words}."
    assert state_note(answer.summary) == said
    badges = _badges(compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]}))
    assert shown(said) in badges
    assert not any("alert group" in badge for badge in badges)


class _NoTimeLeft:
    """The NG client of a turn with no time left for a state read, as TimedNg refuses one."""

    def __init__(self, inner) -> None:
        self._inner = inner

    def get(self, path, params=None, *, timeout_s=None):
        if path.startswith(STATE_DOOR):
            raise NgCallNotSent(path, 0.5)
        return self._inner.get(path, params, timeout_s=timeout_s)

    def post(self, path, body=None, *, timeout_s=None):
        return self._inner.post(path, body, timeout_s=timeout_s)

    def take_calls(self):
        return self._inner.take_calls()


def test_the_rules_a_state_read_had_no_time_for_are_counted_as_rules(ctx, store, fake_ng, clock, compose, lab):
    _vm_pressure(fake_ng, lab)
    outcome = call_tool("alert_rules", tool_ctx(call=ctx, catalog=StaticCatalog(), clock=clock), store,
                        _NoTimeLeft(fake_ng), {"group": "VM pressure"})
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    answer = outcome.answer
    assert answer.summary["state_unknown_rules"] == 3
    said = "The state of 3 alert rules is left empty: the answer had no time left to read them."
    assert state_note(answer.summary) == said
    assert said in _badges(compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]}))


def test_one_rule_left_empty_by_a_failed_read_is_said_as_one(run, fake_ng, lab):
    fired = lab.NOW_S - 3 * lab.MINUTE_S
    rules = [lab.rule("a-cpu", "cpu_util", 90, "major", fired_s=fired),
             lab.rule("a-rdy", "cpu_ready", 10, "info", fired_s=None)]
    fake_ng.add("GET", "alerting/groups", response={"message": "ok", "data": [
        lab.group("g-vm", "VM pressure", "virtualization", "vmware", "vm", *rules)]})
    fake_ng.add("GET", "alerting/alerts/g-vm", response={"message": "ok", "data": rules})
    fake_ng.add("GET", f"{STATE_DOOR}/g-vm", error={"status": 500, "body": "boom"})
    answer = run("alert_rules", {"group": "VM pressure"}).answer
    assert answer.summary["state_unknown_rules"] == 1
    assert state_note(answer.summary) == f"The state of 1 alert rule is left empty: {NG_FAILED}."


def test_counterexample_the_group_listing_of_the_same_failure_is_counted_in_groups(run, fake_ng, compose, lab):
    _vm_pressure(fake_ng, lab)
    fake_ng.add("GET", f"{STATE_DOOR}/g-vm", error={"status": 500, "body": "boom"})
    answer = run("alert_rules", {}).answer
    [row] = answer.rows
    assert row["state"] is None and answer.summary["state_unknown_groups"] == 1
    said = f"The state of 1 alert group is left empty: {NG_FAILED}."
    assert state_note(answer.summary) == said
    assert shown(said) in _badges(compose({'kind': 'count', 'result_refs': [answer.refs_out.result_ref]}))


def test_counterexample_rules_ng_answered_for_carry_no_empty_state_sentence(run, fake_ng, lab):
    rules = _vm_pressure(fake_ng, lab)
    fake_ng.add("GET", f"{STATE_DOOR}/g-vm", response={"message": "ok", "data": [
        lab.status(one["alerting_id"], "g-vm", active=one["alerting_id"] == "a-cpu", fired_s=one["triggered"])
        for one in rules]})
    answer = run("alert_rules", {"group": "VM pressure"}).answer
    assert _states_by_rule(answer) == {"cpu_util above 90": "triggered", "mem_used above 95": "not triggered",
                                       "swap_used above 50": "not triggered", "cpu_ready above 10": "not triggered"}
    assert answer.summary["state_unknown_rules"] == 0 and answer.summary["triggered_rules"] == 1
    assert state_note(answer.summary) == ""
