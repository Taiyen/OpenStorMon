"""The answer check binds platform_events and configuration_changes to evidence families of their own."""

from __future__ import annotations

import pytest

from pyxbotagent.agent import prompt
from pyxbotagent.agent.runner import default_registry
from pyxbotagent.compose import SeenRefusal, compose_answer
from pyxbotagent.compose.asked import asked_of
from pyxbotagent.compose.evidence import evidence_parts, evidence_unmet

FAMILIES = ("inventory", "metric", "property", "health", "rule_events", "rule_config", "logs", "device_events",
            "config_changes", "events")
READERS = {"list_objects": "inventory", "read_metrics": "metric", "read_properties": "property",
           "health": "health", "alerts_active": "rule_events", "alert_events": "rule_events",
           "alert_rules": "rule_config", "logs": "logs", "platform_events": "device_events",
           "configuration_changes": "config_changes"}
EVENT_READERS = ("alerts_active", "alert_events", "logs", "platform_events")
SAID = {"device_events": "The requested device-reported events are not shown in this answer.",
        "config_changes": "The requested recorded configuration changes are not shown in this answer.",
        "events": "The requested events are not shown in this answer."}


def _asked_evidence(tool_name: str) -> dict:
    tools = {one["name"]: one for one in prompt.tool_schemas(default_registry(), [tool_name])}
    asked = tools[tool_name]["parameters"]["properties"]["asked"]
    held = next(one for one in [asked, *asked.get("allOf", [])] if "items" in one and "type" in one)
    return held["items"]["properties"]["evidence"]


@pytest.mark.parametrize("tool,family", [("platform_events", "device_events"),
                                         ("configuration_changes", "config_changes")])
def test_each_v4_reader_answers_its_own_family_and_no_other(stored, tool, family):
    part = stored(tool)
    assert evidence_parts(stored.env, {"evidence": family}, [part]) == [part]
    assert evidence_unmet(stored.env, {"evidence": family}, [part]) is None
    for other in set(FAMILIES) - {family, "events"}:
        assert evidence_parts(stored.env, {"evidence": other}, [part]) == [], other
        assert evidence_unmet(stored.env, {"evidence": other}, [part]) is not None, other


@pytest.mark.parametrize("tool", sorted(set(READERS) - {"platform_events", "configuration_changes"}))
@pytest.mark.parametrize("family", ["device_events", "config_changes"])
def test_no_other_reader_gives_a_v4_family(stored, tool, family):
    part = stored(tool)
    assert evidence_parts(stored.env, {"evidence": family}, [part]) == []
    told, said = evidence_unmet(stored.env, {"evidence": family}, [part])
    assert ("platform_events" if family == "device_events" else "configuration_changes") in told
    assert said == SAID[family]


@pytest.mark.parametrize("tool", EVENT_READERS)
def test_events_whose_source_is_not_said_are_given_by_any_event_reader_and_by_nothing_else(stored, tool):
    part = stored(tool)
    assert evidence_parts(stored.env, {"evidence": "events"}, [part]) == [part]
    assert evidence_unmet(stored.env, {"evidence": "events"}, [part]) is None
    # 'Never substitute a similarly named metric for log events' holds for events of any source
    ranking = stored("read_metrics", kind="ranking")
    assert evidence_parts(stored.env, {"evidence": "events"}, [ranking]) == []
    assert evidence_parts(stored.env, {"evidence": "events"}, [ranking, part]) == [part]


@pytest.mark.parametrize("tool", sorted(set(READERS) - set(EVENT_READERS)))
def test_events_are_never_given_by_a_metric_a_property_a_listing_or_recorded_changes(stored, tool):
    part = stored(tool, kind="ranking" if tool == "read_metrics" else "count")
    told, said = evidence_unmet(stored.env, {"evidence": "events"}, [part])
    assert all(one in told for one in ("alert_events", "platform_events", "logs"))
    assert said == SAID["events"]


@pytest.mark.parametrize("declared", ["rule_events", "logs", "device_events"])
def test_counterexample_a_named_event_source_still_wants_that_source(stored, declared):
    others = [stored(tool) for tool in EVENT_READERS if READERS[tool] != declared]
    assert evidence_parts(stored.env, {"evidence": declared}, others) == []


@pytest.mark.parametrize("refused,explains,not_explains", [
    ("platform_events", ("device_events", "events"), ("logs", "rule_events", "config_changes")),
    ("configuration_changes", ("config_changes",), ("property", "inventory", "events", "device_events")),
    ("logs", ("logs", "events"), ("device_events", "config_changes")),
    ("read_metrics", ("metric",), ("events", "device_events", "config_changes"))])
def test_a_refusal_explains_only_the_family_of_its_own_reader(stored, refused, explains, not_explains):
    env = stored.env
    env.refusals = [SeenRefusal(tool=refused, code="unsupported", message="NG has nothing of this kind here.")]
    composed = compose_answer([{"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported"}], env)
    [part] = composed.parts
    assert part.claim["verification"]["passed"] and part.claim["tool"] == refused
    for family in explains:
        assert evidence_unmet(env, {"form": "count", "about": [], "evidence": family}, composed.parts) is None
    for family in not_explains:
        assert evidence_unmet(env, {"form": "count", "about": [], "evidence": family}, composed.parts), family


def test_the_declaration_offered_to_the_model_holds_the_new_families_and_is_kept():
    for tool_name in ("compose_answer", "aggregate_objects"):
        evidence = _asked_evidence(tool_name)
        assert {"device_events", "config_changes", "events"} <= set(evidence["enum"]), tool_name
    described = _asked_evidence("compose_answer")["description"]
    assert "device_events for a device's own events and alerts" in described
    assert "events for rule_events, device_events or logs when whose is not said" in described
    assert "config_changes for recorded changes" in described
    kept = asked_of([{"form": "count", "about": [], "evidence": family}
                     for family in ("device_events", "config_changes", "events")])
    assert [one["evidence"] for one in kept] == ["device_events", "config_changes", "events"]


def test_rule_13_names_every_family_the_check_knows():
    rule = " ".join(prompt.INSTRUCTIONS.split())
    said = rule[rule.index("evidence distinguishes"):rule.index("Leave it null")]
    for family in FAMILIES:
        assert f"{family} " in said or f"{family}," in said, family
    assert "Never substitute a similarly named metric for log events" in rule
