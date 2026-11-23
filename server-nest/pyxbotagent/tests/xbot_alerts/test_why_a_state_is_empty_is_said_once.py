"""Why a group's state is left empty is said once per reason, with a count that agrees with its words."""

from __future__ import annotations

from pyxbotagent.testing.shown import shown
from tests.xbot_alerts._notes import state_note, state_badges

import pytest


STATE_DOOR = "alerting/alerts/group/status"
NG_FAILED = "NG ran into an error of its own while answering"
NOT_ACCEPTED = "I asked NG for it in a form NG does not accept"


def _asked_state_of(fake_ng) -> list[str]:
    return [path.rsplit("/", 1)[1] for _method, path, _payload in fake_ng.requests if path.startswith(STATE_DOOR)]


def _badges(message) -> list[str]:
    return state_badges(message)


def _lab_with_two_fired(fake_ng, lab) -> None:
    fake_ng.add("GET", "alerting/groups", response={"message": "ok", "data": lab.lab_groups(
        latency_fired_s=lab.NOW_S - 20 * lab.MINUTE_S)})


def _state(fake_ng, lab, group_id: str, rule_id: str, fired_s: int) -> None:
    fake_ng.add("GET", f"{STATE_DOOR}/{group_id}", response={"message": "ok", "data": [
        lab.status(rule_id, group_id, active=True, fired_s=fired_s)]})


@pytest.mark.parametrize("unanswered", [{"kind": "timeout"}, {"kind": "connection"}])
def test_two_fired_groups_whose_first_state_read_goes_unanswered(run, fake_ng, compose, lab, unanswered):
    _lab_with_two_fired(fake_ng, lab)
    fake_ng.add("GET", f"{STATE_DOOR}/g-io", error=unanswered)
    _state(fake_ng, lab, "g-lat", "a-lat", lab.NOW_S - 20 * lab.MINUTE_S)
    answer = run("alert_rules", {}, sentence="Give me a list of all alerts.").answer
    assert _asked_state_of(fake_ng) == ["g-io"]
    assert answer.summary["triggered_groups"] == 0 and answer.summary["state_unknown_groups"] == 2
    said = ("The state of 2 alert groups is left empty: NG did not answer the read of one, so the other one was not "
            "asked.")
    assert state_note(answer.summary) == said
    assert shown(said) in _badges(compose({'kind': 'count', 'result_refs': [answer.refs_out.result_ref]}))


def test_counterexample_the_last_state_read_unanswered_is_said_of_that_one(run, fake_ng, lab):
    _lab_with_two_fired(fake_ng, lab)
    _state(fake_ng, lab, "g-io", "a-io", lab.NOW_S - 2 * lab.MINUTE_S)
    fake_ng.add("GET", f"{STATE_DOOR}/g-lat", error={"kind": "timeout"})
    answer = run("alert_rules", {}).answer
    assert _asked_state_of(fake_ng) == ["g-io", "g-lat"]
    assert answer.summary["triggered_groups"] == 1 and answer.summary["state_unknown_groups"] == 1
    assert state_note(answer.summary) == "The state of 1 alert group is left empty: NG did not answer this read."


@pytest.mark.parametrize("first, second, words", [(500, 503, NG_FAILED), (502, 500, NG_FAILED),
                                                  (400, 404, NOT_ACCEPTED)])
def test_two_statuses_said_in_the_same_words_are_said_once(run, fake_ng, compose, lab, first, second, words):
    _lab_with_two_fired(fake_ng, lab)
    fake_ng.add("GET", f"{STATE_DOOR}/g-io", error={"status": first, "body": "boom"})
    fake_ng.add("GET", f"{STATE_DOOR}/g-lat", error={"status": second, "body": "boom"})
    answer = run("alert_rules", {}).answer
    assert _asked_state_of(fake_ng) == ["g-io", "g-lat"]
    assert answer.summary["state_unknown_groups"] == 2
    said = f"The state of 2 alert groups is left empty: {words}."
    assert state_note(answer.summary) == said
    badges = _badges(compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]}))
    assert shown(said) in badges
    assert sum((badge.count(shown(words)) for badge in badges)) == 1


def test_counterexample_statuses_said_in_different_words_keep_a_sentence_each(run, fake_ng, lab):
    _lab_with_two_fired(fake_ng, lab)
    fake_ng.add("GET", f"{STATE_DOOR}/g-io", error={"status": 500, "body": "boom"})
    fake_ng.add("GET", f"{STATE_DOOR}/g-lat", error={"status": 404, "body": "gone"})
    answer = run("alert_rules", {}).answer
    assert answer.summary["state_unknown_groups"] == 2
    assert state_note(answer.summary) == (f"The state of 1 alert group is left empty: {NG_FAILED}. "
                                        f"The state of 1 alert group is left empty: {NOT_ACCEPTED}.")
