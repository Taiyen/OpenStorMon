"""The live turns of the events class replayed exactly as Haiku made them, without a declaration of the ask.

Needs the coverage_gaps call site of compose/asked.py (requests_to_others of V6-EVENTS): an answer that says events
only from NG's alert rules, which found nothing, is sent back once for platform_events over the same subject and
period, whether or not the ask was declared.
"""

from __future__ import annotations

import json

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.runner import default_registry, run_turn
from pyxbotagent.core.config import Config
from pyxbotagent.core.runtime import Runtime
from pyxbotagent.testing import StaticCatalog, ask_request, credentials, turn_world
from tests.xbot_v6_events.conftest import (CLUSTER, CLUSTER_ASKED, COMMVAULT, COMMVAULT_ASKED, NOT_SHOWN, WEEK, badges,
                                           by_tool, cluster_keeps_its_critical_alert, commvault_alerts, composed,
                                           sent_back)


def _told(model, after: int) -> str:
    """The first correction the model was told in reply to its compose_answer call of model request `after`."""
    reply = [one for one in model.requests[after + 1]["messages"] if one.get("role") == "tool"][-1]
    return json.loads(reply["content"])["error"]["detail"]["errors"][0]


def test_ev2_unread_commvault_alerts_end_with_the_six_alert_objects(lab, rules, events_turn):
    commvault_alerts(lab)

    # ev-2 (be9d5e3b) and backup-tape-hw-0428 (90a638e1) made the same three calls
    message, model = events_turn(COMMVAULT_ASKED, [
        tool_calls(("search_objects", {"query": "commvault"})),
        tool_calls(("alerts_active", {"subject": COMMVAULT})),
        composed([{"kind": "count", "result_refs": ["r_1"]}]),
        tool_calls(("platform_events", {"subject": COMMVAULT})),
        tool_calls(("platform_events", {"subject": COMMVAULT, "record_kind": "alert"})),
        composed([{"kind": "count", "result_refs": ["r_1"]}, {"kind": "count", "result_refs": ["r_2"]}]),
        tool_calls()])

    assert len(sent_back(message)) == 1 and len(model.requests) == 6
    assert 'read platform_events with {"subject":{"scope":{"platform":"commvault"}}} and draft' in _told(model, 2)
    tools = by_tool(message)
    assert [one["count"] for one in tools["alerts_active"]] == [0]
    [own] = tools["platform_events"]
    assert own["verification"]["passed"] and own["count"] == 6
    assert NOT_SHOWN not in badges(message)


def test_ev1_critical_events_on_the_cluster_end_with_its_critical_alert(lab, rules, events_turn):
    cluster_keeps_its_critical_alert(lab)
    own_read = {"subject": {"object_ref": "o_1"}, "period": WEEK, "severity": ["critical"]}
    nothing_fired = {"kind": "absence", "result_refs": ["r_2"], "subject": {"object_refs": ["o_1"]}}

    # ev-1 turn 1 (efbb637f)
    message, model = events_turn(CLUSTER_ASKED, [
        tool_calls(("search_objects", {"query": CLUSTER})),
        tool_calls(("alert_events", {"subject": {"object_ref": "o_1"}, "period": WEEK, "level": "critical"})),
        composed([nothing_fired]),
        tool_calls(("platform_events", own_read)),
        composed([nothing_fired, {"kind": "count", "result_refs": ["r_3"]}]),
        tool_calls()])

    assert len(sent_back(message)) == 1
    assert f"read platform_events with {json.dumps(own_read, separators=(',', ':'))} and draft" in _told(model, 2)
    [own] = by_tool(message)["platform_events"]
    assert own["verification"]["passed"] and own["count"] == 1
    assert "Disk Bad Sectors" in json.dumps([one for one in message["blocks"] if one["type"] == "table"])
    assert NOT_SHOWN not in badges(message)


@pytest.fixture
def thread(events_ng, clock, store, labelled):
    """Turns of one thread over the lab: say(sentence, steps, token) -> (message, scripted model)."""
    runtime = Runtime(config=Config(), clock=clock, store=store, catalog=StaticCatalog(),
                      ng_factory=lambda ctx, creds: events_ng)

    def say(sentence, steps, token):
        model = ScriptedAdapter(steps)
        message = run_turn(ask_request(sentence, credentials=credentials(model=turn_world.model_config()),
                                       turn_token=token), runtime, adapter_factory=lambda choice: model,
                           registry=default_registry(), environ={})
        return message, model
    return say


def test_ev1_turn_2_how_many_events_counts_the_clusters_own_events_beside_the_rules(lab, rules, thread):
    cluster_keeps_its_critical_alert(lab)
    nothing_fired = {"kind": "absence", "result_refs": ["r_2"], "subject": {"object_refs": ["o_1"]}}
    thread(CLUSTER_ASKED, [
        tool_calls(("search_objects", {"query": CLUSTER})),
        tool_calls(("alert_events", {"subject": {"object_ref": "o_1"}, "period": WEEK, "level": "critical"})),
        composed([nothing_fired]),
        tool_calls(("platform_events", {"subject": {"object_ref": "o_1"}, "period": WEEK, "severity": ["critical"]})),
        composed([nothing_fired, {"kind": "count", "result_refs": ["r_3"]}]),
        tool_calls()], "turn-ev1-1")
    own_count = {"subject": {"object_ref": "o_1"}, "period": WEEK, "count_only": True}

    # ev-1 turn 2 (f44df561): the earlier read again, then a count of NG's rule events in the week
    message, model = thread("how many events did it have in the last 7 days?", [
        tool_calls(("read_result", {"result_ref": "r_2"})),
        tool_calls(("alert_events", {"subject": {"object_ref": "o_1"}, "period": WEEK, "count_only": True})),
        composed([{"kind": "count", "result_refs": ["r_4"]}]),
        tool_calls(("platform_events", own_count)),
        composed([{"kind": "count", "result_refs": ["r_4"]}, {"kind": "count", "result_refs": ["r_5"]}]),
        tool_calls()], "turn-ev1-2")

    assert len(sent_back(message)) == 1
    assert f"read platform_events with {json.dumps(own_count, separators=(',', ':'))} and draft" in _told(model, 2)
    tools = by_tool(message)
    assert [one["count"] for one in tools["alert_events"]] == [0]
    [own] = tools["platform_events"]
    assert own["verification"]["passed"] and own["count"] == 3, own["text"]
    assert NOT_SHOWN not in badges(message)


def test_whats_broken_in_backups_and_tapes_names_both_classes_in_one_send_back(lab, rules, events_turn):
    # backup-tape-hw-0441 (ba6a8d7a), its two empty reads of NG's rules; the two health reads beside are not replayed
    message, model = events_turn("whats broken today in backups and tapes", [
        tool_calls(("alerts_active", {"subject": {"scope": {"class": "backup"}}})),
        tool_calls(("alerts_active", {"subject": {"scope": {"class": "tape"}}})),
        composed([{"kind": "absence", "result_refs": ["r_1"]}, {"kind": "absence", "result_refs": ["r_2"]}]),
        composed([{"kind": "absence", "result_refs": ["r_1"]}, {"kind": "absence", "result_refs": ["r_2"]}]),
        tool_calls()])

    assert len(sent_back(message)) == 1
    assert ('read platform_events with {"subject":{"scope":{"class":"backup"}}}; '
            '{"subject":{"scope":{"class":"tape"}}} and draft') in _told(model, 2)
    # the model read nothing more: the first answer stands and says what it lacks
    assert NOT_SHOWN in badges(message)


def test_network_1161_a_refusal_left_unsaid_is_said_beside_the_empty_rule_read(lab, hold, rules, events_turn):
    vm = hold("vm-1")
    month = {"kind": "rolling", "rolling": "lastMonth"}
    nothing_fired = {"kind": "absence", "result_refs": ["r_1"], "subject": {"object_refs": [vm]}}

    # network-1161 turn 2 (fa387d58): platform_events refused for want of an event table, then NG's rules
    message, model = events_turn("which of those flapped", [
        tool_calls(("platform_events", {"subject": {"object_refs": [vm]}, "period": None, "text": "flap"})),
        tool_calls(("alert_events", {"subject": {"object_refs": [vm]}, "period": month})),
        composed([nothing_fired]),
        composed([nothing_fired, {"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported",
                                  "subject": {"object_refs": [vm]}}]),
        tool_calls()])

    assert len(sent_back(message)) == 1
    [refused] = [one for one in message["claims"] if one["kind"] == "unavailable"]
    assert refused["verification"]["passed"] and "no event table" in refused["text"]
    assert NOT_SHOWN not in badges(message)


def test_counterexample_the_products_own_alerts_read_beside_are_not_sent_back(lab, rules, events_turn):
    commvault_alerts(lab)

    # storage-file-object-2066 read both sources and said both
    message, _model = events_turn(COMMVAULT_ASKED, [
        tool_calls(("alerts_active", {"subject": COMMVAULT}),
                   ("platform_events", {"subject": COMMVAULT, "record_kind": "alert"})),
        composed([{"kind": "count", "result_refs": ["r_1"]}, {"kind": "count", "result_refs": ["r_2"]}]),
        tool_calls()])

    assert not sent_back(message)
    assert set(by_tool(message)) == {"alerts_active", "platform_events"}


def test_counterexample_an_answer_over_rule_reads_that_found_an_event_is_not_sent_back(lab, rules, events_turn,
                                                                                     hold):
    from tests.xbot_v6_events.conftest import history_event

    cluster = hold("ntnx-1")
    rules.append(history_event("ntnx-1", CLUSTER))
    message, _model = events_turn(CLUSTER_ASKED, [
        tool_calls(("alert_events", {"subject": {"object_ref": cluster}, "period": WEEK})),
        composed([{"kind": "count", "result_refs": ["r_1"]}]),
        tool_calls()])

    assert not sent_back(message)
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["count"] == 1
