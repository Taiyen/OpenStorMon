"""A state is written only when NG says yes or no, and one state read NG leaves unanswered stops the rest."""

from __future__ import annotations

from tests.xbot_alerts._notes import state_note, state_badges

from typing import Any

import pytest

from pyxbotagent.core import schemas
from pyxbotagent.testing.shown import shown
from pyxbotagent.core.deadline import NgCallNotSent
from pyxbotagent.testing import StaticCatalog, tool_ctx
from pyxbotagent.tools import collection
from pyxbotagent.tools.registry import call_tool

STATE_DOOR = "alerting/alerts/group/status"


def _asked_state_of(fake_ng) -> list[str]:
    return [path.rsplit("/", 1)[1] for _method, path, _payload in fake_ng.requests if path.startswith(STATE_DOOR)]


def _badges(message) -> list[str]:
    return state_badges(message)


def _unsaid(row: dict[str, Any], how: str) -> dict[str, Any]:
    if how == "missing":
        row.pop("isAlertActive")
    else:
        row["isAlertActive"] = {"null": None, "a word": "true"}[how]
    return row


def _lab_with_latency_state(fake_ng, lab, fired_lat: int, latency_rows: list[dict[str, Any]]) -> None:
    fake_ng.add("GET", "alerting/groups", response={"message": "ok", "data": lab.lab_groups(latency_fired_s=fired_lat)})
    fake_ng.add("GET", f"{STATE_DOOR}/g-io", response={"message": "ok", "data": [
        lab.status("a-io", "g-io", active=True, fired_s=lab.NOW_S - 2 * lab.MINUTE_S)]})
    fake_ng.add("GET", f"{STATE_DOOR}/g-lat", response={"message": "ok", "data": latency_rows})


@pytest.mark.parametrize("how", ["null", "missing", "a word", "left out"])
def test_a_status_row_that_says_neither_yes_nor_no_leaves_the_group_empty(run, fake_ng, compose, lab, how):
    fired_lat = lab.NOW_S - 20 * lab.MINUTE_S
    row = lab.status("a-lat", "g-lat", active=False, fired_s=fired_lat)
    _lab_with_latency_state(fake_ng, lab, fired_lat, [] if how == "left out" else [_unsaid(row, how)])
    answer = run("alert_rules", {}, sentence="Give me a list of all alerts.").answer
    rows = {row["name"]: row for row in answer.rows}
    assert rows["Gateway latency"]["state"] is None
    assert rows["Gateway latency"]["last_fired"] == fired_lat * 1000
    assert rows["Array IO"]["state"] == "triggered"
    assert answer.summary["triggered_groups"] == 1 and answer.summary["state_unknown_groups"] == 1
    said = "The state of 1 alert group is left empty: NG answered without it."
    assert state_note(answer.summary) == said
    assert shown(said) in _badges(compose({'kind': 'count', 'result_refs': [answer.refs_out.result_ref]}))


def test_counterexample_a_status_row_that_says_no_is_not_triggered(run, fake_ng, lab):
    fired_lat = lab.NOW_S - 20 * lab.MINUTE_S
    _lab_with_latency_state(fake_ng, lab, fired_lat, [lab.status("a-lat", "g-lat", active=False, fired_s=fired_lat)])
    answer = run("alert_rules", {}).answer
    rows = {row["name"]: row for row in answer.rows}
    assert rows["Gateway latency"]["state"] == "not triggered"
    assert answer.summary["triggered_groups"] == 1 and answer.summary["state_unknown_groups"] == 0
    assert state_note(answer.summary) == ""


def test_a_group_with_one_rule_said_no_and_one_unsaid_stays_empty(run, fake_ng, lab):
    fired = lab.NOW_S - 3 * lab.MINUTE_S
    fake_ng.add("GET", "alerting/groups", response={"message": "ok", "data": [
        lab.group("g-vm", "VM pressure", "virtualization", "vmware", "vm",
                  lab.rule("a-cpu", "cpu_util", 90, "major", fired_s=fired),
                  lab.rule("a-mem", "mem_used", 95, "warning", fired_s=fired))]})
    fake_ng.add("GET", f"{STATE_DOOR}/g-vm", response={"message": "ok", "data": [
        lab.status("a-cpu", "g-vm", active=False, fired_s=fired),
        _unsaid(lab.status("a-mem", "g-vm", active=False, fired_s=fired), "null")]})
    answer = run("alert_rules", {}).answer
    [row] = answer.rows
    assert row["state"] is None
    assert answer.summary["state_unknown_groups"] == 1


def test_the_rules_of_one_group_keep_an_unsaid_state_empty(run, fake_ng, lab):
    fired = lab.NOW_S - 3 * lab.MINUTE_S
    rules = [lab.rule("a-cpu", "cpu_util", 90, "major", fired_s=fired),
             lab.rule("a-mem", "mem_used", 95, "warning", fired_s=fired)]
    fake_ng.add("GET", "alerting/groups", response={"message": "ok", "data": [
        lab.group("g-vm", "VM pressure", "virtualization", "vmware", "vm", *rules)]})
    fake_ng.add("GET", "alerting/alerts/g-vm", response={"message": "ok", "data": rules})
    fake_ng.add("GET", f"{STATE_DOOR}/g-vm", response={"message": "ok", "data": [
        lab.status("a-cpu", "g-vm", active=False, fired_s=fired),
        _unsaid(lab.status("a-mem", "g-vm", active=False, fired_s=fired), "missing")]})
    answer = run("alert_rules", {"group": "VM pressure"}).answer
    rows = {row["name"]: row for row in answer.rows}
    assert rows["cpu_util above 90"]["state"] == "not triggered"
    assert rows["mem_used above 95"]["state"] is None
    assert answer.summary["triggered_rules"] == 0 and answer.summary["state_unknown_rules"] == 1
    assert state_note(answer.summary) == "The state of 1 alert rule is left empty: NG answered without it."


def _three_fired_groups(fake_ng, lab) -> None:
    fake_ng.add("GET", "alerting/groups", response={"message": "ok", "data": [
        lab.group(f"g-{n}", f"Group {n}", "storage", "3par", "pool",
                  lab.rule(f"a-{n}", "used", 90, "major", fired_s=lab.NOW_S - (n + 1) * lab.MINUTE_S))
        for n in range(3)]})


@pytest.mark.parametrize("unanswered", [{"kind": "timeout"}, {"kind": "connection"}])
def test_a_state_read_ng_leaves_unanswered_stops_the_rest(run, fake_ng, stored, compose, lab, unanswered):
    _three_fired_groups(fake_ng, lab)
    fake_ng.add("GET", f"{STATE_DOOR}/g-0", error=unanswered)
    for n in (1, 2):
        fake_ng.add("GET", f"{STATE_DOOR}/g-{n}", response={"message": "ok", "data": [
            lab.status(f"a-{n}", f"g-{n}", active=True, fired_s=lab.NOW_S - (n + 1) * lab.MINUTE_S)]})
    answer = run("alert_rules", {}).answer
    assert _asked_state_of(fake_ng) == ["g-0"]
    _result, data = stored(answer.refs_out.result_ref)
    assert [row["state"] for row in data["rows"]] == [None, None, None]
    assert answer.summary["triggered_groups"] == 0 and answer.summary["state_unknown_groups"] == 3
    said = ("The state of 3 alert groups is left empty: NG did not answer the read of one, so the other 2 were not "
            "asked.")
    assert state_note(answer.summary) == said
    assert shown(said) in _badges(compose({'kind': 'count', 'result_refs': [answer.refs_out.result_ref]}))


def test_counterexample_a_state_read_ng_answered_with_an_error_does_not_stop_the_rest(run, fake_ng, lab):
    _three_fired_groups(fake_ng, lab)
    fake_ng.add("GET", f"{STATE_DOOR}/g-0", error={"status": 500, "body": "boom"})
    for n in (1, 2):
        fake_ng.add("GET", f"{STATE_DOOR}/g-{n}", response={"message": "ok", "data": [
            lab.status(f"a-{n}", f"g-{n}", active=n == 1, fired_s=lab.NOW_S - (n + 1) * lab.MINUTE_S)]})
    answer = run("alert_rules", {}).answer
    assert _asked_state_of(fake_ng) == ["g-0", "g-1", "g-2"]
    assert [row["state"] for row in answer.rows] == [None, "triggered", "not triggered"]
    assert answer.summary["state_unknown_groups"] == 1
    assert state_note(answer.summary) == ("The state of 1 alert group is left empty: NG ran into an error of its own "
                                        "while answering.")


class _Limits:
    """The NG client of a test that keeps the time limit each GET was sent with."""

    def __init__(self, inner) -> None:
        self._inner = inner
        self.limits: list[tuple[str, float | None]] = []

    def get(self, path, params=None, *, timeout_s=None):
        self.limits.append((path, timeout_s))
        return self._inner.get(path, params, timeout_s=timeout_s)

    def post(self, path, body=None, *, timeout_s=None):
        return self._inner.post(path, body, timeout_s=timeout_s)

    def take_calls(self):
        return self._inner.take_calls()


def test_each_state_read_is_a_short_side_read(ctx, store, fake_ng, clock, lab):
    _three_fired_groups(fake_ng, lab)
    for n in range(3):
        fake_ng.add("GET", f"{STATE_DOOR}/g-{n}", response={"message": "ok", "data": [
            lab.status(f"a-{n}", f"g-{n}", active=False, fired_s=lab.NOW_S - (n + 1) * lab.MINUTE_S)]})
    ng = _Limits(fake_ng)
    outcome = call_tool("alert_rules", tool_ctx(call=ctx, catalog=StaticCatalog(), clock=clock), store, ng, {})
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    limits = [limit for path, limit in ng.limits if path.startswith(STATE_DOOR)]
    assert len(limits) == 3
    assert all(limit is not None and 0 < limit <= collection.TIMEOUT_S for limit in limits)
    assert [row["state"] for row in outcome.answer.rows] == ["not triggered"] * 3


class _NoTimeLeft(_Limits):
    """The NG client of a turn with no time left for a state read, as TimedNg refuses one."""

    def get(self, path, params=None, *, timeout_s=None):
        if path.startswith(STATE_DOOR):
            self.limits.append((path, timeout_s))
            raise NgCallNotSent(path, 0.5)
        return super().get(path, params, timeout_s=timeout_s)


def test_a_state_read_the_turn_had_no_time_for_says_so_and_stops_the_rest(ctx, store, fake_ng, clock, compose, lab):
    _three_fired_groups(fake_ng, lab)
    ng = _NoTimeLeft(fake_ng)
    outcome = call_tool("alert_rules", tool_ctx(call=ctx, catalog=StaticCatalog(), clock=clock), store, ng, {})
    schemas.validate(outcome.to_json(), "tool-envelope#/$defs/ToolResult")
    answer = outcome.answer
    assert [path for path, _limit in ng.limits if path.startswith(STATE_DOOR)] == [f"{STATE_DOOR}/g-0"]
    assert [row["state"] for row in answer.rows] == [None, None, None]
    assert answer.summary["state_unknown_groups"] == 3
    said = "The state of 3 alert groups is left empty: the answer had no time left to read them."
    assert state_note(answer.summary) == said
    assert said in _badges(compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]}))
