"""Which parts of the first answer the repair of an evidence gap keeps beside its own: found records, nothing else."""

from __future__ import annotations

import pytest

from pyxbotagent.agent.runner import found_beside
from pyxbotagent.compose import Composed, Gap

EVIDENCE_GAP = Gap("evidence", "the request needs NG alert-rule events", "not shown")
RECORD_READERS = ("platform_events", "configuration_changes", "logs", "alert_events")


def _asked(stored, evidence: str = "rule_events") -> None:
    stored.env.asked = [{"form": "count", "about": [], "quantity": "alerts", "evidence": evidence}]


def _found(stored, tool: str, count: int = 6):
    part = stored(tool)
    part.claim["count"] = count
    return part


@pytest.mark.parametrize("tool", RECORD_READERS)
def test_a_verified_count_a_record_reader_found_is_kept_ahead_of_the_repair(stored, tool):
    _asked(stored, "device_events" if tool == "alert_events" else "rule_events")
    found, repair = _found(stored, tool), stored("alerts_active" if tool != "alert_events" else "platform_events",
                                                 kind="absence")

    extended = found_beside(Composed(parts=[repair]), Composed(parts=[found]), [EVIDENCE_GAP], stored.env)

    assert extended is not None and extended.parts == [found, repair]
    assert any("kept beside the repair" in one for one in extended.notes)


@pytest.mark.parametrize("tool,kind", [("read_metrics", "value"), ("read_metrics", "ranking"),
                                       ("read_properties", "property"), ("list_objects", "count"),
                                       ("health", "count")])
def test_counterexample_a_part_of_no_record_reader_is_not_kept(stored, tool, kind):
    _asked(stored)
    other = stored(tool, kind=kind)
    other.claim["count"] = 3

    assert found_beside(Composed(parts=[stored("alerts_active", kind="absence")]), Composed(parts=[other]),
                        [EVIDENCE_GAP], stored.env) is None


def test_counterexample_a_part_that_failed_its_check_is_not_kept(stored):
    _asked(stored)
    failed = _found(stored, "platform_events")
    failed.claim["verification"] = {"passed": False}

    assert found_beside(Composed(parts=[stored("alerts_active", kind="absence")]), Composed(parts=[failed]),
                        [EVIDENCE_GAP], stored.env) is None


@pytest.mark.parametrize("kind,count", [("absence", None), ("none_passed", None), ("count", 0)])
def test_counterexample_a_part_that_found_nothing_is_not_kept(stored, kind, count):
    _asked(stored)
    empty = stored("platform_events", kind=kind)
    empty.claim["count"] = count

    assert found_beside(Composed(parts=[stored("alerts_active", kind="absence")]), Composed(parts=[empty]),
                        [EVIDENCE_GAP], stored.env) is None


@pytest.mark.parametrize("gap", [Gap("named", "o_1 was named by the person", "o_1 was found but not answered"),
                                 Gap("count", "no draft gives how many", "How many there are is not given here.")])
def test_counterexample_a_repair_of_another_gap_keeps_the_old_rule(stored, gap):
    _asked(stored)

    assert found_beside(Composed(parts=[stored("alerts_active", kind="absence")]),
                        Composed(parts=[_found(stored, "platform_events")]), [gap], stored.env) is None


def test_counterexample_nothing_is_kept_when_nothing_was_declared(stored):
    stored.env.asked = None

    assert found_beside(Composed(parts=[stored("alerts_active", kind="absence")]),
                        Composed(parts=[_found(stored, "platform_events")]), [EVIDENCE_GAP], stored.env) is None
