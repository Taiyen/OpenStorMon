"""A repair round that drafts only the read it was sent for is shown beside the first answer, as Haiku did live:
the six Commvault alerts must not be lost because the repair left out the empty NG-rule count."""

from __future__ import annotations

from pyxbotagent.adapters.scripted import tool_calls
from tests.xbot_v6_events.conftest import (COMMVAULT, COMMVAULT_ASKED, NOT_SHOWN, badges, by_tool, commvault_alerts,
                                           composed, sent_back)


def test_ev2_live_repair_with_only_the_device_alerts_keeps_both_parts(lab, rules, events_turn):
    commvault_alerts(lab)
    message, model = events_turn(COMMVAULT_ASKED, [
        tool_calls(("search_objects", {"query": "commvault"})),
        tool_calls(("alerts_active", {"subject": COMMVAULT})),
        composed([{"kind": "count", "result_refs": ["r_1"]}]),
        tool_calls(("platform_events", {"subject": COMMVAULT})),
        tool_calls(("platform_events", {"subject": COMMVAULT, "record_kind": "alert"})),
        # turn 9c0bb70d on .40: the repair drafted the device alerts alone
        composed([{"kind": "count", "result_refs": ["r_2"]}]),
        tool_calls()])
    assert len(sent_back(message)) == 1, message["trace"]
    tools = by_tool(message)
    assert [one["count"] for one in tools["alerts_active"]] == [0]
    [own] = tools["platform_events"]
    assert own["verification"]["passed"] and own["count"] == 6
    assert NOT_SHOWN not in badges(message)
    assert not any("the first answer stands" in step["summary"] for step in message["trace"]), message["trace"]


def test_a_repair_that_adds_nothing_verified_leaves_the_first_answer(lab, rules, events_turn):
    message, _model = events_turn(COMMVAULT_ASKED, [
        tool_calls(("search_objects", {"query": "commvault"})),
        tool_calls(("alerts_active", {"subject": COMMVAULT})),
        composed([{"kind": "count", "result_refs": ["r_1"]}]),
        composed([{"kind": "count", "result_refs": ["r_1"]}]),
        tool_calls()])
    assert "platform_events" not in by_tool(message)
    assert any("the first answer stands" in step["summary"] for step in message["trace"]), message["trace"]
