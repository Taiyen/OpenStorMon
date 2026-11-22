"""Each alert group says NG's own state of it now and when it last fired; an unknown state is never "not triggered"."""

from __future__ import annotations

from tests.xbot_alerts._notes import state_note, state_badges

import json

from pyxbotagent.tools import state
from pyxbotagent.testing.shown import shown

STATE_DOOR = "alerting/alerts/group/status"


def _asked_state_of(fake_ng) -> list[str]:
    return [path.rsplit("/", 1)[1] for _method, path, _payload in fake_ng.requests if path.startswith(STATE_DOOR)]


def _badges(message) -> list[str]:
    return state_badges(message)


def test_the_groups_that_fired_say_what_ngs_alert_page_shows(run, fake_ng, stored, lab):
    # the tester's view by day: the latency group without its own repeat time fired 20 minutes ago
    fired_lat = lab.NOW_S - 20 * lab.MINUTE_S
    fake_ng.add("GET", "alerting/groups", response={"message": "ok", "data": lab.lab_groups(latency_fired_s=fired_lat)})
    fake_ng.add("GET", f"{STATE_DOOR}/g-io", response={"message": "ok", "data": [
        lab.status("a-io", "g-io", active=True, fired_s=lab.NOW_S - 2 * lab.MINUTE_S)]})
    fake_ng.add("GET", f"{STATE_DOOR}/g-lat", response={"message": "ok", "data": [
        lab.status("a-lat", "g-lat", active=True, fired_s=fired_lat)]})
    outcome = run("alert_rules", {}, sentence="Give me a list of all alerts.")
    rows = {row["name"]: row for row in outcome.answer.rows}
    assert {name: row["state"] for name, row in rows.items()} == {
        "Reach": "not triggered", "Reach 2": "not triggered", "Lock forecast": "not triggered",
        "Gateway latency": "triggered", "Switch CPU": "not triggered", "Array IO": "triggered"}
    assert rows["Gateway latency"]["last_fired"] == fired_lat * 1000
    assert rows["Array IO"]["last_fired"] == (lab.NOW_S - 2 * lab.MINUTE_S) * 1000
    assert rows["Reach"]["last_fired"] is None
    # only the groups that ever fired are asked; a group that never fired is not triggered by NG's own rule
    assert sorted(_asked_state_of(fake_ng)) == ["g-io", "g-lat"]
    assert outcome.answer.summary["triggered_groups"] == 2
    assert outcome.answer.summary["state_unknown_groups"] == 0
    assert state_note(outcome.answer.summary) == ""
    result, _data = stored(outcome.answer.refs_out.result_ref)
    columns = {one.key: one for one in result.columns}
    assert columns["state"].label == "State" and columns["last_fired"].kind == "time"
    assert columns["last_fired"].empty_text == "Never"
    assert not any("not that anything fired" in note for note in outcome.answer.notes)


def test_as_measured_at_night_the_group_that_fired_hours_ago_is_not_triggered(run, fake_ng, lab):
    fired_lat = lab.NOW_S - 4 * 60 * lab.MINUTE_S
    fake_ng.add("GET", "alerting/groups", response={"message": "ok", "data": lab.lab_groups(latency_fired_s=fired_lat)})
    fake_ng.add("GET", f"{STATE_DOOR}/g-io", response={"message": "ok", "data": [
        lab.status("a-io", "g-io", active=True, fired_s=lab.NOW_S - 2 * lab.MINUTE_S)]})
    fake_ng.add("GET", f"{STATE_DOOR}/g-lat", response={"message": "ok", "data": [
        lab.status("a-lat", "g-lat", active=False, fired_s=fired_lat)]})
    rows = {row["name"]: row for row in run("alert_rules", {}).answer.rows}
    assert rows["Gateway latency"]["state"] == "not triggered"
    assert rows["Gateway latency"]["last_fired"] == fired_lat * 1000
    assert rows["Array IO"]["state"] == "triggered"


def test_a_listing_of_all_alerts_shows_the_state_in_its_table(run, fake_ng, compose, lab):
    fired_lat = lab.NOW_S - 20 * lab.MINUTE_S
    fake_ng.add("GET", "alerting/groups", response={"message": "ok", "data": lab.lab_groups(latency_fired_s=fired_lat)})
    fake_ng.add("GET", f"{STATE_DOOR}/g-io", response={"message": "ok", "data": [
        lab.status("a-io", "g-io", active=True, fired_s=lab.NOW_S - 2 * lab.MINUTE_S)]})
    fake_ng.add("GET", f"{STATE_DOOR}/g-lat", response={"message": "ok", "data": [
        lab.status("a-lat", "g-lat", active=True, fired_s=fired_lat)]})
    ref = run("alert_rules", {}, sentence="Give me a list of all alerts.").answer.refs_out.result_ref
    message = compose({"kind": "count", "result_refs": [ref]})
    [block] = message["blocks"]
    config = block["config"]
    labels = [column["label"] for column in config["columns"]]
    assert "State" in labels and "Last fired" in labels
    at = labels.index("State")
    by_name = {row[0] if isinstance(row[0], str) else row[0]["text"]: row for row in config["rows_inline"]}
    assert by_name["Gateway latency"][at] == "triggered" and by_name["Array IO"][at] == "triggered"
    assert by_name["Reach"][at] == "not triggered"


def test_a_group_is_triggered_when_one_of_its_rules_is(run, fake_ng, lab):
    fake_ng.add("GET", "alerting/groups", response={"message": "ok", "data": [
        lab.group("g-vm", "VM pressure", "virtualization", "vmware", "vm",
                  lab.rule("a-cpu", "cpu_util", 90, "major", fired_s=lab.NOW_S - 3 * lab.MINUTE_S),
                  lab.rule("a-mem", "mem_used", 95, "warning", fired_s=lab.NOW_S - 3 * 24 * 3600))]})
    fake_ng.add("GET", f"{STATE_DOOR}/g-vm", response={"message": "ok", "data": [
        lab.status("a-cpu", "g-vm", active=True, fired_s=lab.NOW_S - 3 * lab.MINUTE_S),
        lab.status("a-mem", "g-vm", active=False, fired_s=lab.NOW_S - 3 * 24 * 3600)]})
    [row] = run("alert_rules", {}).answer.rows
    assert row["state"] == "triggered" and row["last_fired"] == (lab.NOW_S - 3 * lab.MINUTE_S) * 1000


def test_the_rules_of_one_group_say_their_own_state(run, fake_ng, lab):
    rules = [lab.rule("a-cpu", "cpu_util", 90, "major", fired_s=lab.NOW_S - 3 * lab.MINUTE_S),
             lab.rule("a-mem", "mem_used", 95, "warning", fired_s=None)]
    fake_ng.add("GET", "alerting/groups", response={"message": "ok", "data": [
        lab.group("g-vm", "VM pressure", "virtualization", "vmware", "vm", *rules)]})
    fake_ng.add("GET", "alerting/alerts/g-vm", response={"message": "ok", "data": rules})
    fake_ng.add("GET", f"{STATE_DOOR}/g-vm", response={"message": "ok", "data": [
        lab.status("a-cpu", "g-vm", active=True, fired_s=lab.NOW_S - 3 * lab.MINUTE_S),
        lab.status("a-mem", "g-vm", active=False, fired_s=None)]})
    answer = run("alert_rules", {"group": "VM pressure"}).answer
    rows = {row["name"]: row for row in answer.rows}
    assert rows["cpu_util above 90"]["state"] == "triggered"
    assert rows["cpu_util above 90"]["last_fired"] == (lab.NOW_S - 3 * lab.MINUTE_S) * 1000
    assert rows["mem_used above 95"]["state"] == "not triggered" and rows["mem_used above 95"]["last_fired"] is None
    assert answer.summary["triggered_rules"] == 1


def test_counterexample_groups_that_say_nothing_of_firing_are_listed_as_before(run, fake_ng, stored):
    # an NG whose groups carry no firing time is not asked a state, and nothing is said of one
    fake_ng.add("GET", "alerting/groups", response={"message": "ok", "data": [
        {"alerting_group_id": "g-1", "label": "VM CPU", "alertType": "metric", "class": "virtualization",
         "hw_type": "vmware", "subsystem": "vm", "disabled": False, "alerts": [{"alerting_id": "a-1"}]}]})
    outcome = run("alert_rules", {})
    [row] = outcome.answer.rows
    assert "state" not in row and "last_fired" not in row
    assert not _asked_state_of(fake_ng)
    result, _data = stored(outcome.answer.refs_out.result_ref)
    assert "state" not in {one.key for one in result.columns}
    assert any("not that anything fired" in note for note in outcome.answer.notes)
    assert "triggered_groups" not in outcome.answer.summary


def test_counterexample_a_state_ng_failed_to_give_is_left_empty_never_not_triggered(run, fake_ng, compose, lab):
    fired_lat = lab.NOW_S - 20 * lab.MINUTE_S
    fake_ng.add("GET", "alerting/groups", response={"message": "ok", "data": lab.lab_groups(latency_fired_s=fired_lat)})
    fake_ng.add("GET", f"{STATE_DOOR}/g-io",
                error={"status": 500, "body": "Cannot convert undefined or null to object"})
    fake_ng.add("GET", f"{STATE_DOOR}/g-lat", response={"message": "ok", "data": [
        lab.status("a-lat", "g-lat", active=True, fired_s=fired_lat)]})
    answer = run("alert_rules", {}, sentence="Give me a list of all alerts.").answer
    rows = {row["name"]: row for row in answer.rows}
    assert rows["Array IO"]["state"] is None
    # when it fired is still NG's own, from the group itself
    assert rows["Array IO"]["last_fired"] == (lab.NOW_S - 2 * lab.MINUTE_S) * 1000
    assert rows["Gateway latency"]["state"] == "triggered"
    # one triggered group is a floor: the one NG failed on may be triggered too
    assert answer.summary["triggered_groups"] == 1 and answer.summary["state_unknown_groups"] == 1
    said = "The state of 1 alert group is left empty: NG ran into an error of its own while answering."
    assert state_note(answer.summary) == said
    message = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]})
    assert shown(said) in _badges(message)
    assert "Cannot convert" not in json.dumps(message) + " ".join(answer.notes)


def test_counterexample_a_switched_off_group_is_not_asked_its_state(run, fake_ng, lab):
    fake_ng.add("GET", "alerting/groups", response={"message": "ok", "data": [
        lab.group("g-io", "Array IO", "storage", None, "device",
                  lab.rule("a-io", "io_rate", 1, "warning", fired_s=lab.NOW_S - 2 * lab.MINUTE_S, repeat=5),
                  disabled=True)]})
    [row] = run("alert_rules", {}).answer.rows
    assert row["state"] is None and row["disabled"] is True
    assert not _asked_state_of(fake_ng)


def _capped() -> str:
    return ("The state of the 1 alert group that fired longest ago is left empty: one answer reads the state of at "
            f"most {state.MAX_STATE_READS}.")


def test_counterexample_past_the_reads_of_one_answer_the_rest_keep_no_state(run, fake_ng, stored, compose, lab):
    many = state.MAX_STATE_READS + 1
    fake_ng.add("GET", "alerting/groups", response={"message": "ok", "data": [
        lab.group(f"g-{n}", f"Group {n:02d}", "storage", "3par", "pool",
                  lab.rule(f"a-{n}", "used", 90, "major", fired_s=lab.NOW_S - n * lab.MINUTE_S))
        for n in range(many)]})
    for n in range(state.MAX_STATE_READS):
        fake_ng.add("GET", f"{STATE_DOOR}/g-{n}", response={"message": "ok", "data": [
            lab.status(f"a-{n}", f"g-{n}", active=True, fired_s=lab.NOW_S - n * lab.MINUTE_S)]})
    answer = run("alert_rules", {}).answer
    _result, data = stored(answer.refs_out.result_ref)
    states = [row["state"] for row in data["rows"]]
    assert states.count("triggered") == state.MAX_STATE_READS and states.count(None) == 1
    assert answer.summary["triggered_groups"] == state.MAX_STATE_READS
    assert answer.summary["state_unknown_groups"] == 1
    assert state_note(answer.summary) == _capped()
    assert _capped() in _badges(compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]}))


def test_past_the_reads_of_one_answer_the_group_that_fired_last_is_read_wherever_ng_lists_it(run, fake_ng, stored,
                                                                                             compose, lab):
    many = state.MAX_STATE_READS + 1
    # NG lists the group that fired most recently last and the one that fired longest ago first
    fired = {n: lab.NOW_S - (many - n) * lab.MINUTE_S for n in range(many)}
    fake_ng.add("GET", "alerting/groups", response={"message": "ok", "data": [
        lab.group(f"g-{n}", f"Group {n:02d}", "storage", "3par", "pool",
                  lab.rule(f"a-{n}", "used", 90, "major", fired_s=fired[n])) for n in range(many)]})
    for n in range(1, many):
        fake_ng.add("GET", f"{STATE_DOOR}/g-{n}", response={"message": "ok", "data": [
            lab.status(f"a-{n}", f"g-{n}", active=n == many - 1, fired_s=fired[n])]})
    answer = run("alert_rules", {}).answer
    _result, data = stored(answer.refs_out.result_ref)
    assert [row["name"] for row in data["rows"]] == [f"Group {n:02d}" for n in range(many)]
    by_name = {row["name"]: row for row in data["rows"]}
    assert by_name[f"Group {many - 1:02d}"]["state"] == "triggered"
    assert by_name["Group 00"]["state"] is None
    assert by_name["Group 00"]["last_fired"] == fired[0] * 1000
    assert "g-0" not in _asked_state_of(fake_ng)
    assert answer.summary["triggered_groups"] == 1 and answer.summary["state_unknown_groups"] == 1
    assert _capped() in _badges(compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]}))


def test_counterexample_a_scoped_listing_asks_the_state_only_of_the_groups_in_scope(run, fake_ng, lab):
    fired_lat = lab.NOW_S - 20 * lab.MINUTE_S
    fake_ng.add("GET", "alerting/groups", response={"message": "ok", "data": lab.lab_groups(latency_fired_s=fired_lat)})
    fake_ng.add("GET", f"{STATE_DOOR}/g-lat", response={"message": "ok", "data": [
        lab.status("a-lat", "g-lat", active=True, fired_s=fired_lat)]})
    answer = run("alert_rules", {"platform": "aws"}).answer
    assert [(row["name"], row["state"]) for row in answer.rows] == [("Gateway latency", "triggered")]
    assert _asked_state_of(fake_ng) == ["g-lat"]
    assert answer.summary["triggered_groups"] == 1 and answer.summary["state_unknown_groups"] == 0


def test_counterexample_the_rules_of_one_group_ng_did_not_answer_for_keep_no_state(run, fake_ng, compose, lab):
    rules = [lab.rule("a-cpu", "cpu_util", 90, "major", fired_s=lab.NOW_S - 3 * lab.MINUTE_S),
             lab.rule("a-mem", "mem_used", 95, "warning", fired_s=None)]
    fake_ng.add("GET", "alerting/groups", response={"message": "ok", "data": [
        lab.group("g-vm", "VM pressure", "virtualization", "vmware", "vm", *rules)]})
    fake_ng.add("GET", "alerting/alerts/g-vm", response={"message": "ok", "data": rules})
    fake_ng.add("GET", f"{STATE_DOOR}/g-vm", error={"kind": "timeout"})
    answer = run("alert_rules", {"group": "VM pressure"}).answer
    rows = {row["name"]: row for row in answer.rows}
    assert rows["cpu_util above 90"]["state"] is None
    # a rule that never fired is not triggered by NG's own rule, whatever the state read did
    assert rows["mem_used above 95"]["state"] == "not triggered"
    assert answer.summary["triggered_rules"] == 0 and answer.summary["state_unknown_rules"] == 1
    said = "The state of 1 alert rule is left empty: NG did not answer this read."
    assert state_note(answer.summary) == said
    assert shown(said) in _badges(compose({'kind': 'count', 'result_refs': [answer.refs_out.result_ref]}))


def test_counterexample_the_rules_of_a_switched_off_group_have_no_unknown_state(run, fake_ng, lab):
    rules = [lab.rule("a-cpu", "cpu_util", 90, "major", fired_s=lab.NOW_S - 3 * lab.MINUTE_S)]
    fake_ng.add("GET", "alerting/groups", response={"message": "ok", "data": [
        lab.group("g-vm", "VM pressure", "virtualization", "vmware", "vm", *rules, disabled=True)]})
    fake_ng.add("GET", "alerting/alerts/g-vm", response={"message": "ok", "data": rules})
    answer = run("alert_rules", {"group": "VM pressure"}).answer
    [row] = answer.rows
    assert row["state"] is None
    assert answer.summary["state_unknown_rules"] == 0 and state_note(answer.summary) == ""
    assert not _asked_state_of(fake_ng)
