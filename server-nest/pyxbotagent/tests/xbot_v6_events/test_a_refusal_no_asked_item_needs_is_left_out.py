"""A refusal of a read no asked item needs is no "I could not answer" beside an answer that gives the whole ask.

.40 turn 6b95f7ef, "Which alerts are active right now?": NG's rules answered, platform_events refused "right now",
and the answer said both the alerts and that it could not answer the question. With every asked item declaring its
source, a refusal of a source another read gave is left out and any other is a note; one the ask needs stays as it was.
"""

from __future__ import annotations

from typing import Any, Callable

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.compose import ComposeEnv, SeenRefusal, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.testing import StaticCatalog
from pyxbotagent.tools.state import ALERT_PAGE
from tests.xbot_v4_events.conftest import run  # noqa: F401
from tests.xbot_v6_events.conftest import composed

ASKED = "Which alerts are active right now?"
RIGHT_NOW = {"kind": "latest", "words": "right now"}
ACTIVE = {"form": "which", "about": [], "evidence": "events", "in_state": "active"}
DEVICES = {"form": "count", "about": [], "quantity": "events the devices reported", "evidence": "device_events"}
COUNT = {"kind": "count", "result_refs": ["r_1"],
         "note": "NG alert rules firing now: one rule on two objects; mention it is not health status."}
REFUSED = {"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported",
           "note": "Devices' own events cannot be read as 'active right now'; they are read over a period."}
REASON = "Events are read over a period; right now holds no events of its own."
CANNOT = f"I could not answer this question: {REASON[:1].lower()}{REASON[1:]}"
WEEK = {"kind": "rolling", "rolling": "lastWeek"}
TABLE_NOTES = ["XorMon rule coverage was not verified by this activity read; device health is a separate source.",
               "Times are in Europe/Prague, the time zone set in your user profile."]


def _active(*items: tuple[str, str]) -> dict[str, Any]:
    """NG's alerting of what fires now: AG_02's latency rule on these objects, as on .40."""
    fired = [{"item_id": item_id, "label": name, "hw_type": "vmware", "subsystem": "vm", "overlimit": "61",
              "triggered": "2026-09-24T07:50:00.000Z"} for item_id, name in items]
    events = [{"alerting_id": "a-2", "state": "active", "level": "critical",
               "metric": {"key": "latency", "label": "Latency", "unit": "ms"}, "limit": 50,
               "triggered": "2026-09-24T07:50:00.000Z",
               "alerting_group": {"alerting_group_id": "g-2", "label": "AG_02"}, "items": fired}] if fired else []
    return {"as_of": "2026-09-24T07:59:30.000Z", "state": "active", "count": len(events), "page": 1,
            "limit": ALERT_PAGE, "events": events}


@pytest.fixture
def firing(lab, events_ng):
    """The rule fires on vm01 and vm02 at the first read of what fires now, and on nothing at the second; the
    cluster logged one event this week."""
    lab.objects["vm-2"] = ("vm02", "vmware", "vm", "vc-1")
    lab.nutanix("2026-09-23T08:00:00", "kCritical", "Disk bad sectors.")
    for answer in (_active(("vm-1", "vm01"), ("vm-2", "vm02")), _active()):
        events_ng.add("GET", "alerting/active", params={"page": 1, "limit": ALERT_PAGE}, response=answer)


@pytest.fixture
def answer(firing, run, ctx, store, clock, events_ng) -> Callable[..., dict[str, Any]]:
    """What the person reads of drafts over this turn's reads (r_1 rules found, r_2 rules empty, r_3 the devices' own
    events of the week) beside the platform_events refusal, of the whole estate or of `refused_for`."""
    fresh = {run("alerts_active", {"period": RIGHT_NOW}).answer.refs_out.result_ref,
             run("alerts_active", {"period": RIGHT_NOW}).answer.refs_out.result_ref,
             run("platform_events", {"period": WEEK}).answer.refs_out.result_ref}

    def message(drafts: list[dict[str, Any]], asked: list[dict[str, Any]], *,
                refused_for: str | None = None) -> dict[str, Any]:
        subject = {"subject": {"object_ref": refused_for}} if refused_for else {}
        outcome = run("platform_events", {**subject, "period": RIGHT_NOW, "limit": 50})
        seen = SeenRefusal.of("platform_events", outcome.refusal.code, outcome.refusal.message,
                              refs=outcome.refs_in, detail=outcome.refusal.detail)
        env = ComposeEnv(ctx=ctx, store=store, ng=events_ng, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                         fresh_results=fresh, refusals=[seen], asked=asked)
        built = build_message(compose_answer(drafts, env), thread_id=ctx.thread_id, turn_seq=1, created_at=clock(),
                              trace=[], usage=None, turn_ms=0)
        assert not schemas.errors(built, "message")
        return built

    return message


def said(message: dict[str, Any]) -> str:
    return " ".join(str(block["fallback_text"]) for block in message["blocks"])


def notes(message: dict[str, Any]) -> list[str]:
    return [badge["text"] for block in message["blocks"] for badge in block["badges"]]


def test_the_live_turn_shows_the_active_alerts_and_the_refusal_as_a_note(firing, events_turn):
    message, _model = events_turn(ASKED, [
        tool_calls(("alerts_active", {"period": RIGHT_NOW})),
        tool_calls(("platform_events", {"period": RIGHT_NOW, "limit": 50})),
        composed([COUNT, REFUSED], [ACTIVE]),
        tool_calls()])

    [table] = message["blocks"]
    assert table["type"] == "table" and table["title"] == "1 active alert rule on 2 VMware VMs"
    assert [badge["text"] for badge in table["badges"]] == [TABLE_NOTES[0], REASON, TABLE_NOTES[1]]
    assert [claim["kind"] for claim in message["claims"]] == ["count"]
    assert "could not answer" not in str(message["blocks"])


def test_a_refusal_of_a_source_another_read_gave_is_left_out(answer):
    # the devices' own events read over the week: the refused "right now" read of them says nothing more
    message = answer([COUNT, {"kind": "count", "result_refs": ["r_3"]}, REFUSED], [ACTIVE])
    assert "could not answer" not in said(message) and REASON not in notes(message)
    assert [claim["kind"] for claim in message["claims"]] == ["count", "count"]


@pytest.mark.parametrize("asked", [
    [ACTIVE, {"form": "which", "about": [], "evidence": "events", "quantity": "device events of the last hour"}],
    [{"form": "which", "about": [], "evidence": "events", "quantity": "device events and active alerts"}],
], ids=["alerts-and-device-events", "one-item-naming-both"])
def test_a_refusal_of_a_source_no_read_gave_stays_beside_the_alerts(answer, asked):
    message = answer([COUNT, REFUSED], asked)
    assert "could not answer" not in said(message) and REASON in notes(message)


def test_counterexample_a_refusal_alone_still_says_it_could_not_answer(answer):
    assert "could not answer" not in said(answer([COUNT, REFUSED], [ACTIVE]))
    assert said(answer([REFUSED], [ACTIVE])) == CANNOT


def test_counterexample_an_item_only_the_refusal_answers_keeps_it(answer):
    assert "could not answer" not in said(answer([COUNT, REFUSED], [ACTIVE]))
    both = said(answer([COUNT, REFUSED], [ACTIVE, DEVICES]))
    assert both.startswith("1 active alert rule") and both.endswith(CANNOT)


def test_counterexample_a_refusal_beside_rules_that_found_nothing_stays(answer):
    # NG's rules alone, finding nothing, are not the devices' own events: the refusal says why those are not read
    assert "could not answer" not in said(answer([COUNT, REFUSED], [ACTIVE]))
    assert said(answer([{"kind": "count", "result_refs": ["r_2"]}, REFUSED], [ACTIVE])).endswith(CANNOT)


def test_counterexample_a_refusal_for_the_object_asked_stays_when_the_ask_says_no_source(answer):
    which = {"form": "which", "about": ["o_1"], "in_state": "active"}
    declared = answer([COUNT, REFUSED], [{**which, "evidence": "events"}], refused_for="o_1")
    assert "could not answer" not in said(declared) + " ".join(notes(declared))
    assert said(answer([COUNT, REFUSED], [which], refused_for="o_1")).endswith(
        "I could not answer this for vm01: events are read over a period; right now holds no events of its own.")


@pytest.mark.parametrize("devices", [{"form": "count", "about": [], "quantity": "events the devices reported"},
                                     {"form": "which", "about": [], "quantity": "device events"}],
                         ids=["count", "which"])
def test_counterexample_an_item_with_no_declared_source_keeps_the_refusal_as_it_was(answer, devices):
    rules = {**ACTIVE, "evidence": "rule_events"}
    assert REASON in notes(answer([COUNT, REFUSED], [rules, {**devices, "evidence": "events"}]))
    assert said(answer([COUNT, REFUSED], [rules, devices])).endswith(CANNOT)
