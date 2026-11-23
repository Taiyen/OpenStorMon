"""Events said only from NG's alert rules, which found nothing, are sent on to the device's own events.

Decided from the reads the answer stands on and what they returned, with or without a declaration of the ask.
"""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv
from pyxbotagent.compose.base import Part
from pyxbotagent.compose.evidence import evidence_unmet, rule_reads_alone
from pyxbotagent.core.parts import EmptyMeaning
from pyxbotagent.core.period import window_of
from pyxbotagent.core.refs import Freshness, Recipe, Result, Subject, pending_data
from pyxbotagent.testing import StaticCatalog
from tests.xbot_v6_events.conftest import NOT_SHOWN, SENT_BACK, WEEK

NOTHING = EmptyMeaning(statement="No NG alert rule is firing now for this scope.", does_not_mean=["healthy"])
BACKUP = {"scope": {"class": "backup"}}
TAPE = {"scope": {"class": "tape"}}


@pytest.fixture
def read(store, ctx, clock):
    """A stored read of one tool with its arguments and a passed part over it, as the composer binds them."""
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog())

    def part(tool: str, args: dict[str, Any] | None = None, *, empty: bool = True, kind: str = "absence") -> Part:
        window = window_of(WEEK, timezone=ctx.timezone, now_ms=clock()) if tool == "alert_events" else None
        made = Result(ref=store.allocate_ref(ctx, "r"), tool=tool, recipe=Recipe(tool=tool, args=args or {},
                                                                                window=window),
                      subject=Subject(), shape="rows", columns=[], row_count=0 if empty else 1, summary={},
                      empty=NOTHING if empty else None, window=window, complete=True,
                      freshness=Freshness(read_at=clock()), values_mode=None, data=pending_data(clock()),
                      created_at=clock())
        kept = store.put_result(ctx, made, {"rows": [] if empty else [{"item_id": "a"}]})
        env.fresh_results.add(kept.ref)
        return Part(claim={"kind": kind, "source": {"result_refs": [kept.ref]}, "verification": {"passed": True}},
                    block="text")

    part.env = env
    return part


def _refused(tool: str) -> Part:
    return Part(claim={"kind": "unavailable", "tool": tool, "source": {"result_refs": []},
                       "verification": {"passed": True}}, block="text")


def _calls(told: str) -> list[dict[str, Any]]:
    """The platform_events arguments the correction gives, in order."""
    held = told[told.index("read platform_events with ") + len("read platform_events with "):told.index(" and draft")]
    return [json.loads(one) for one in held.split("; ")]


@pytest.mark.parametrize("tool", ["alerts_active", "alert_events"])
def test_an_answer_that_says_only_an_empty_rule_read_is_sent_to_platform_events_over_the_same_subject(read, tool):
    part = read(tool, {"subject": {"scope": {"platform": "commvault"}}})

    told, said = rule_reads_alone(read.env, [part])

    assert told.startswith(f"r_1 ({tool}) holds only NG's alert rules, which found nothing here")
    assert _calls(told) == [{"subject": {"scope": {"platform": "commvault"}}}]
    assert said == NOT_SHOWN


def test_the_period_the_level_and_a_count_of_the_rule_read_are_carried_to_platform_events(read):
    part = read("alert_events", {"subject": {"object_ref": "o_1"}, "period": WEEK, "level": "critical",
                                 "count_only": True})

    told, _said = rule_reads_alone(read.env, [part])

    assert _calls(told) == [{"subject": {"object_ref": "o_1"}, "period": WEEK, "severity": ["critical"],
                             "count_only": True}]


def test_what_fires_now_is_read_from_every_event_ng_keeps_and_a_level_ng_leaves_undefined_is_not_a_severity(read):
    part = read("alerts_active", {"subject": {"object_ref": "o_1"}, "period": {"kind": "latest"},
                                  "level": "undefined"})

    told, _said = rule_reads_alone(read.env, [part])

    assert _calls(told) == [{"subject": {"object_ref": "o_1"}}]


def test_whats_broken_in_two_classes_names_both_subjects_once_beside_the_health_read(read):
    # backup-tape-hw-0441: health of each class, then NG's rules of each class, all empty
    parts = [read("health", {"subject": BACKUP}), read("health", {"subject": TAPE}),
             read("alerts_active", {"subject": BACKUP}), read("alerts_active", {"subject": TAPE}),
             read("alerts_active", {"subject": BACKUP})]

    told, _said = rule_reads_alone(read.env, parts)

    assert told.startswith("r_3 (alerts_active) and r_4 (alerts_active) and r_5 (alerts_active) hold only")
    assert _calls(told) == [{"subject": BACKUP}, {"subject": TAPE}]


@pytest.mark.parametrize("beside", ["platform_events", "logs"])
def test_counterexample_the_devices_own_events_read_beside_answer_whatever_they_found(read, beside):
    rules = read("alert_events", {"subject": {"object_ref": "o_1"}, "period": WEEK})
    for empty in (True, False):
        assert rule_reads_alone(read.env, [rules, read(beside, {}, empty=empty, kind="count")]) is None


@pytest.mark.parametrize("refused", ["platform_events", "logs"])
def test_counterexample_a_refusal_of_the_devices_own_events_said_beside_is_the_explanation(read, refused):
    rules = read("alerts_active", {"subject": {"object_ref": "o_1"}})
    assert rule_reads_alone(read.env, [rules, _refused(refused)]) is None
    # a refusal of another reader explains nothing about them
    assert rule_reads_alone(read.env, [rules, _refused("read_metrics")]) is not None


def test_counterexample_a_rule_read_that_found_something_is_what_the_answer_says(read):
    found = read("alert_events", {"subject": {"object_ref": "o_1"}, "period": WEEK}, empty=False, kind="count")
    assert rule_reads_alone(read.env, [read("alerts_active", {"subject": {"object_ref": "o_1"}}), found]) is None


def test_counterexample_an_answer_without_a_rule_read_is_not_read_here(read):
    assert rule_reads_alone(read.env, [read("health", {"subject": BACKUP}), read("list_objects", {})]) is None
    assert rule_reads_alone(read.env, []) is None


@pytest.mark.parametrize("declared", ["rule_events", "rule_config"])
def test_counterexample_an_ask_declared_about_ng_rules_is_answered_by_them(read, declared):
    part = read("alerts_active", {"subject": {"scope": {"platform": "commvault"}}})
    read.env.asked = [{"form": "count", "about": [], "evidence": declared}]
    assert rule_reads_alone(read.env, [part]) is None
    unmet = evidence_unmet(read.env, read.env.asked[0], [part])
    # rule events are given by the empty read; a rule configuration is still asked of alert_rules, never of devices
    assert unmet is None if declared == "rule_events" else "read alert_rules" in unmet[0] and SENT_BACK not in unmet[0]


@pytest.mark.parametrize("declared", ["events", None])
def test_a_declared_ask_of_events_or_of_no_source_is_sent_on_the_same_way(read, declared):
    part = read("alerts_active", {"subject": {"scope": {"platform": "commvault"}}})
    item = {"form": "count", "about": [], **({"evidence": declared} if declared else {})}
    read.env.asked = [item]

    told, said = evidence_unmet(read.env, item, [part])

    assert told.startswith("r_1 (alerts_active) holds only NG's alert rules") and said == NOT_SHOWN


def test_a_declared_ask_of_health_wants_health_first_and_then_sends_the_empty_rule_read_on(read):
    rules = read("alerts_active", {"subject": BACKUP})
    item = {"form": "which", "about": [], "evidence": "health"}
    read.env.asked = [item]
    health_missing = "The requested NG health status is not shown in this answer."
    assert evidence_unmet(read.env, item, [rules])[1] == health_missing

    told, said = evidence_unmet(read.env, item, [read("health", {"subject": BACKUP}, kind="state"), rules])

    assert told.startswith("r_1 (alerts_active) holds only NG's alert rules") and said == NOT_SHOWN
