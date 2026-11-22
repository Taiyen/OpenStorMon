"""A turn asked for all alerts, replayed call by call, lists the alert groups with XorMon's state of each now."""

from __future__ import annotations

from tests.xbot_alerts._notes import state_badges

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.core import schemas
from pyxbotagent.tools import state

SENTENCE = "Give me a list of all alerts."
STATE_DOOR = "alerting/alerts/group/status"


def _cell(value):
    return value["text"] if isinstance(value, dict) else value


@pytest.mark.parametrize("latency_minutes_ago, latency_state", [(20, "triggered"), (4 * 60, "not triggered")])
def test_all_alerts_are_listed_with_ngs_state_of_each(turn, world, fake_ng, lab, latency_minutes_ago, latency_state):
    world.registry.tool("alert_rules")(state.alert_rules)
    fired_lat = lab.NOW_S - latency_minutes_ago * lab.MINUTE_S
    fake_ng.add("GET", "alerting/groups", response={"message": "ok", "data": lab.lab_groups(latency_fired_s=fired_lat)})
    fake_ng.add("GET", f"{STATE_DOOR}/g-io", response={"message": "ok", "data": [
        lab.status("a-io", "g-io", active=True, fired_s=lab.NOW_S - 2 * lab.MINUTE_S)]})
    fake_ng.add("GET", f"{STATE_DOOR}/g-lat", response={"message": "ok", "data": [
        lab.status("a-lat", "g-lat", active=latency_state == "triggered", fired_s=fired_lat)]})
    asked = [{"form": "contents", "about": ["r_1"]}]
    message, _ = turn(SENTENCE, [
        tool_calls(("alert_rules", {})),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_1"]}], "asked": asked,
                                       "language": "en"})),
        tool_calls(("compose_answer", {"claims": [{"kind": "existence", "result_refs": ["r_1"],
                                                   "entity_kind": "alert_rule"}], "asked": asked,
                                       "language": "en"}))])
    assert not schemas.errors(message, "message")
    [table] = [block for block in message["blocks"] if block["type"] == "table"]
    labels = [column["label"] for column in table["config"]["columns"]]
    assert "State" in labels and "Last fired" in labels
    state_at, fired_at = labels.index("State"), labels.index("Last fired")
    rows = {_cell(row[0]): row for row in table["config"]["rows_inline"]}
    assert len(rows) == 6
    assert rows["Array IO"][state_at] == "triggered"
    assert rows["Gateway latency"][state_at] == latency_state
    assert rows["Gateway latency"][fired_at]["time"] == fired_lat * 1000
    assert rows["Reach"][state_at] == "not triggered" and rows["Reach"][fired_at] is None


def _badges(message) -> list[str]:
    return state_badges(message)


def test_the_person_is_told_why_a_state_is_empty(turn, world, fake_ng, lab):
    world.registry.tool("alert_rules")(state.alert_rules)
    fired_lat = lab.NOW_S - 20 * lab.MINUTE_S
    fake_ng.add("GET", "alerting/groups", response={"message": "ok", "data": lab.lab_groups(latency_fired_s=fired_lat)})
    fake_ng.add("GET", f"{STATE_DOOR}/g-io", response={"message": "ok", "data": [
        lab.status("a-io", "g-io", active=True, fired_s=lab.NOW_S - 2 * lab.MINUTE_S)]})
    fake_ng.add("GET", f"{STATE_DOOR}/g-lat", error={"status": 500, "body": "Cannot convert undefined to object"})
    asked = [{"form": "contents", "about": ["r_1"]}]
    message, _ = turn(SENTENCE, [
        tool_calls(("alert_rules", {})),
        tool_calls(("compose_answer", {"claims": [{"kind": "count", "result_refs": ["r_1"]}], "asked": asked,
                                       "language": "en"})),
        tool_calls(("compose_answer", {"claims": [{"kind": "existence", "result_refs": ["r_1"],
                                                   "entity_kind": "alert_rule"}], "asked": asked,
                                       "language": "en"}))])
    assert not schemas.errors(message, "message")
    [table] = [block for block in message["blocks"] if block["type"] == "table"]
    labels = [column["label"] for column in table["config"]["columns"]]
    rows = {_cell(row[0]): row for row in table["config"]["rows_inline"]}
    assert rows["Gateway latency"][labels.index("State")] is None
    assert rows["Array IO"][labels.index("State")] == "triggered"
    said = "The state of 1 alert group is left empty: XorMon ran into an error of its own while answering."
    assert said in _badges(message)
