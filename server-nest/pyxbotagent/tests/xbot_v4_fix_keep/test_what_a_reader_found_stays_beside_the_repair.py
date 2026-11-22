"""What a record reader found about the asked subject is never dropped by the repair of an evidence gap."""

from __future__ import annotations

import json

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.testing.shown import shown
from pyxbotagent.core.refs import ObjectRef, Origin
from pyxbotagent.testing import SAMPLE_NOW_MS
from tests.xbot_v4_events.conftest import CLASS_OF, CLUSTER, at
from tests.xbot_v4_events.test_commvault_alerts_come_from_its_alert_objects import alerts
from tests.xbot_v4_fix_evid.test_critical_events_on_a_cluster_end_with_the_critical_alert import (
    ASKED, WEEK, _asked, _cluster_keeps_its_open_critical_alert, _night_calls, _states_the_critical_alert)
from tests.xbot_v4_fix_evid.test_device_errors_and_product_alerts_reach_platform_events import (
    COMMVAULT, COMMVAULT_ASKED, _no_rule_fires_on_commvault)
from tests.xbot_v4_fix_keep.conftest import badges, composed, summaries

NO_RULE_FIRES = "No alert from NG rules is active on the Commvault objects right now."
NO_LOG_LINES = "NG has no log lines of severity critical for NTNX-57A7B317-NUTANIX-1 in the last 7 days"


def _commvault_night(asked, first_claims):
    """The product's own alerts are read first, then the NG rules the check sends the model to."""
    return [tool_calls(("platform_events", {"subject": COMMVAULT, "record_kind": "alert"})),
            composed(first_claims, asked),
            tool_calls(("alerts_active", {"subject": COMMVAULT})),
            composed([{"kind": "absence", "result_refs": ["r_2"]}], asked),
            tool_calls()]


def _six_commvault_alerts(message) -> None:
    counted = [one for one in message["claims"] if one["source"]["tool"] == "platform_events"]
    assert len(counted) == 1, [one["text"] for one in message["claims"]]
    assert counted[0]["count"] == 6 and counted[0]["verification"]["passed"]


def test_unread_commvault_alerts_declared_as_ng_rule_events_keep_the_six_alerts(lab, events_ng, events_turn):
    alerts(lab)
    _no_rule_fires_on_commvault(events_ng)
    asked = [{"form": "count", "about": [], "quantity": "unread Commvault alerts", "evidence": "rule_events"}]

    message, model = events_turn(COMMVAULT_ASKED, _commvault_night(asked, [{"kind": "count", "result_refs": ["r_1"]}]))

    # the check still demands the declared source
    assert any("the request needs NG alert-rule events" in one for one in summaries(message, "check"))
    assert len(model.requests) == 4
    assert [one["source"]["tool"] for one in message["claims"]] == ["platform_events", "alerts_active"]
    _six_commvault_alerts(message)
    assert message['claims'][1]['text'] == shown(NO_RULE_FIRES) and message['claims'][1]['verification']['passed']
    assert not any("not shown in this answer" in one for one in badges(message))


def test_critical_events_declared_as_log_lines_keep_the_critical_alert(lab, hold, events_turn, no_log_lines):
    cluster = _cluster_keeps_its_open_critical_alert(lab, hold)
    absence_of_logs = [{"kind": "absence", "result_refs": ["r_2"], "subject": {"object_refs": [cluster]}}]

    message, model = events_turn(ASKED, _night_calls(cluster, _asked(cluster, "logs"), absence_of_logs))

    assert any("the request needs OS-agent log lines" in one for one in summaries(message, "check"))
    assert len(model.requests) == 4
    assert [one["source"]["tool"] for one in message["claims"]] == ["platform_events", "logs"]
    _states_the_critical_alert(message)
    assert message['claims'][1]['text'].startswith(shown(NO_LOG_LINES))
    assert not any("not shown in this answer" in one or "not answered" in one for one in badges(message))


def test_a_draft_that_failed_its_check_is_not_kept_beside_the_repair(lab, events_ng, events_turn):
    alerts(lab)
    _no_rule_fires_on_commvault(events_ng)
    asked = [{"form": "count", "about": [], "quantity": "unread Commvault alerts", "evidence": "rule_events"}]
    first = [{"kind": "count", "result_refs": ["r_1"]}, {"kind": "ranking", "result_refs": ["r_1"]}]

    message, _model = events_turn(COMMVAULT_ASKED, _commvault_night(asked, first))

    assert any("check(s) of meaning failed" in one for one in summaries(message, "check"))
    assert all(one["verification"]["passed"] for one in message["claims"])
    assert [(one["source"]["tool"], one["kind"]) for one in message["claims"]] == [
        ("platform_events", "count"), ("alerts_active", "absence")]
    _six_commvault_alerts(message)


def test_counterexample_events_of_another_object_are_not_kept(lab, hold, events_turn, no_log_lines, store, ctx):
    cluster = _cluster_keeps_its_open_critical_alert(lab, hold)
    lab.objects["ntnx-2"] = ("NTNX-OTHER-CLUSTER", "nutanix", "cluster", None)
    lab.table.append(("nutanix_event", "ntnx-2", at("2026-09-22T08:00:00"), ["kCritical", "Disk offline."]))
    other = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="ntnx-2", class_=CLASS_OF["nutanix"],
                      platform="nutanix", kind="cluster", name="NTNX-OTHER-CLUSTER", verified_by="listing",
                      verified_at=SAMPLE_NOW_MS, status="determined", candidates_found=1,
                      origin=Origin(turn_seq=1, how="listed"))
    store.put_object_ref(ctx, other)
    asked = _asked(cluster, "logs")

    # the sentence names no kind, so the other cluster's count is verified and only the subject tells it apart
    message, _model = events_turn(f"anything critical on {CLUSTER} in the last 7 days?", [
        tool_calls(("platform_events", {"subject": {"object_ref": other.ref}, "period": WEEK,
                                        "severity": ["critical"]})),
        composed([{"kind": "count", "result_refs": ["r_1"]}], asked),
        tool_calls(("logs", {"subject": {"object_ref": cluster}, "period": WEEK, "severity": "critical"})),
        composed([{"kind": "absence", "result_refs": ["r_2"], "subject": {"object_refs": [cluster]}}], asked),
        tool_calls()])

    checks = summaries(message, "check")
    assert any("the request needs OS-agent log lines" in one for one in checks), checks
    assert not any("check(s) of meaning failed" in one for one in checks), checks
    [claim] = message["claims"]
    assert claim['source']['tool'] == 'logs' and claim['text'].startswith(shown(NO_LOG_LINES))
    assert "Disk offline" not in json.dumps(message["blocks"])


def test_counterexample_a_repair_that_reads_the_same_source_again_replaces_what_it_said(lab, events_ng, events_turn):
    alerts(lab)
    _no_rule_fires_on_commvault(events_ng)
    asked = [{"form": "count", "about": [], "quantity": "unread Commvault alerts", "evidence": "rule_events"}]

    message, _model = events_turn(COMMVAULT_ASKED, [
        tool_calls(("platform_events", {"subject": COMMVAULT, "record_kind": "alert"})),
        composed([{"kind": "count", "result_refs": ["r_1"]}], asked),
        tool_calls(("alerts_active", {"subject": COMMVAULT}),
                   ("platform_events", {"subject": COMMVAULT, "record_kind": "alert", "severity": ["critical"]})),
        composed([{"kind": "absence", "result_refs": ["r_2"]}, {"kind": "count", "result_refs": ["r_3"]}], asked),
        tool_calls()])

    counted = [one for one in message["claims"] if one["source"]["tool"] == "platform_events"]
    assert [one["source"]["result_refs"] for one in counted] == [["r_3"]], [one["text"] for one in counted]
    assert not any("kept beside the repair" in one for one in summaries(message, "check"))
