"""Records listed over several objects answer for each only when the listing is whole; for one object, always."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from tests.xbot_v4_events.conftest import CLUSTER
from tests.xbot_v4_fix_evid.test_critical_events_on_a_cluster_end_with_the_critical_alert import WEEK
from tests.xbot_v4_fix_keep.conftest import badges, composed, summaries

NOT_ANSWERED = "was found but not answered"
NOT_COMPLETE = "so the comparison is not complete"


def _three_events(lab) -> None:
    lab.nutanix("2026-09-20T08:00:00", "kCritical", "Disk bad sectors.")
    lab.nutanix("2026-09-21T08:00:00", "kWarning", "Disk slow.")
    lab.openshift("2026-09-22T08:00:00", "BackOff", "Back-off restarting failed container")


def _both_sides(lab, hold) -> tuple[str, str, str]:
    _three_events(lab)
    return hold("ntnx-1"), hold("ocp-1"), lab.objects["ocp-1"][0]


def _compare(events_turn, cluster: str, other: str, name: str, read: dict[str, Any]):
    asked = [{"form": "compare", "about": [cluster, other], "quantity": "events in the last 7 days",
              "evidence": "device_events"}]
    return events_turn(f"which has more events in the last 7 days, {CLUSTER} or {name}?", [
        tool_calls(("platform_events", {"subject": {"object_refs": [cluster, other]}, "period": WEEK} | read)),
        composed([{"kind": "count", "result_refs": ["r_1"]}], asked),
        tool_calls()])


def test_a_count_only_total_over_both_sides_leaves_the_comparison_open(lab, hold, events_turn):
    cluster, other, name = _both_sides(lab, hold)

    message, _model = _compare(events_turn, cluster, other, name, {"count_only": True})

    checks = summaries(message, "check")
    assert any(f"compare: {cluster} (" in one and f"compare: {other} (" in one for one in checks), checks
    assert sum(NOT_COMPLETE in one for one in badges(message)) == 2, badges(message)


def test_a_listing_cut_short_over_both_sides_leaves_the_unlisted_side_open(lab, hold, events_turn):
    cluster, other, name = _both_sides(lab, hold)

    message, _model = _compare(events_turn, cluster, other, name, {"limit": 1})

    assert any(f"compare: {cluster} (" in one for one in summaries(message, "check")), summaries(message, "check")
    assert any(one.startswith(CLUSTER) and NOT_COMPLETE in one for one in badges(message)), badges(message)


def test_counterexample_a_whole_listing_over_both_sides_answers_each_of_them(lab, hold, events_turn):
    cluster, other, name = _both_sides(lab, hold)

    message, model = _compare(events_turn, cluster, other, name, {})

    assert summaries(message, "check") == []
    assert len(model.requests) == 2
    assert not any(NOT_COMPLETE in one for one in badges(message)), badges(message)


@pytest.mark.parametrize("read", [{}, {"limit": 1}], ids=["whole", "cut_short"])
def test_a_listing_read_for_one_named_object_answers_for_it_whole_or_cut_short(lab, hold, events_turn, read):
    _three_events(lab)
    cluster = hold("ntnx-1")
    asked = [{"form": "count", "about": [cluster], "quantity": "events in the last 7 days",
              "evidence": "device_events"}]

    message, model = events_turn(f"how many events did {CLUSTER} have in the last 7 days?", [
        tool_calls(("platform_events", {"subject": {"object_ref": cluster}, "period": WEEK} | read)),
        composed([{"kind": "count", "result_refs": ["r_1"]}], asked),
        tool_calls(),
        tool_calls()])

    assert summaries(message, "check") == []
    assert len(model.requests) == 2
    [claim] = message["claims"]
    assert claim["count"] == 2 and claim["verification"]["passed"]
    assert not any(NOT_ANSWERED in one for one in badges(message)), badges(message)
