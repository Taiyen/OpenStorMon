"""A condition over a relation tool says how it judged the set, so a partial read is 'at least', never 'none'."""

from __future__ import annotations

from pyxbotagent.core.parts import judged_of

GROUPS = [
    {"custom_group_id": "g-1", "label": "prod vms", "class": "virtualization", "hw_type": "virtx", "subsystem": "vm",
     "shared": True},
    {"custom_group_id": "g-2", "label": "all servers", "class": "virtualization", "hw_type": None, "subsystem": None,
     "shared": False},
    {"custom_group_id": "g-3", "label": "arrays", "class": "storage", "hw_type": "arrayx", "subsystem": "device",
     "shared": False},
]
DAILY = {"report_id": "r-1", "label": "morning", "disabled": False, "schedule": {"freq": "DAILY"},
         "last_run_at": None, "shared": True, "recipients": [], "items_count": 1}
DAILY_OFF = {**DAILY, "report_id": "r-2", "label": "switched off", "disabled": True}
NEVER = {**DAILY, "report_id": "r-3", "label": "by hand", "schedule": None}


def test_groups_for_a_platform_say_how_every_group_was_judged(run, estate):
    estate.ng.add("GET", "custom_groups", response=GROUPS)
    answer = run("custom_groups", {"op": "list", "platform": "virtx"}).answer
    assert [one["name"] for one in answer.rows] == ["prod vms", "all servers"]
    assert answer.summary["judged"] == {"set_size": 3, "passed": 2, "not_passed": 1, "undecided": 0}


def test_reports_on_a_schedule_say_how_every_report_was_judged(run, estate):
    estate.ng.add("GET", "reports", params={"schedule": "daily"}, response=[DAILY, DAILY_OFF])
    estate.ng.add("GET", "reports", response=[DAILY, DAILY_OFF, NEVER])
    answer = run("reports", {"op": "list", "schedule": "daily"}).answer
    assert [one["name"] for one in answer.rows] == ["morning"]
    assert judged_of(answer.summary) == {"set_size": 3, "passed": 1, "not_passed": 2, "undecided": 0}
    assert answer.summary["judged"]["on_schedule_but_disabled"] == 1


def _host(estate):
    return estate.hold("x-1", "esx-a", "virtx", "esx")


def test_children_of_a_kind_read_whole_are_judged_whole(run, estate, compose):
    host = _host(estate)
    estate.below("x-1", estate.row("m-1", "vm-1", "virtx", "vm"), estate.row("m-2", "vm-2", "virtx", "vm"),
                 kind="vm")
    answer = run("relations", {"object_ref": host.ref, "direction": "children", "kind": "vm"}).answer
    assert answer.summary["judged"] == {"passed": 2, "undecided": 0}
    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]},
                      fresh=[answer.refs_out.result_ref])
    assert claim["count"] == 2 and claim["complete"] is True, claim


def test_children_of_a_kind_partly_hidden_are_said_as_at_least(run, estate, compose):
    host = _host(estate)
    estate.below("x-1", estate.row("m-1", "vm-1", "virtx", "vm"), kind="vm", hidden=2)
    answer = run("relations", {"object_ref": host.ref, "direction": "children", "kind": "vm"}).answer
    assert answer.summary["judged"] == {"passed": 1, "undecided": 2}
    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]},
                      fresh=[answer.refs_out.result_ref])
    assert claim["verification"]["passed"], claim
    assert claim["complete"] is False and "at least" in claim["text"].lower()


def test_children_of_a_kind_all_hidden_are_never_none(run, estate, compose):
    host = _host(estate)
    estate.below("x-1", kind="vm", hidden=2)
    answer = run("relations", {"object_ref": host.ref, "direction": "children", "kind": "vm"}).answer
    assert answer.summary["judged"] == {"passed": 0, "undecided": 2}
    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]},
                      fresh=[answer.refs_out.result_ref])
    assert claim["count"] == 0 and claim["complete"] is False
    assert "cannot be said" in claim["text"], claim


def test_no_child_of_a_kind_where_ng_counts_every_one_stays_a_true_none(run, estate, compose):
    # the counterpart: NG narrows to the kind before it hides anything, so the others hidden are of other kinds
    host = _host(estate)
    estate.below("x-1", kind="vm")
    estate.below("x-1", hidden=3)
    answer = run("relations", {"object_ref": host.ref, "direction": "children", "kind": "vm"}).answer
    assert answer.summary["judged"] == {"set_size": 3, "passed": 0, "not_passed": 3, "undecided": 0}
    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]},
                      fresh=[answer.refs_out.result_ref])
    assert claim["verification"]["passed"] and claim["count"] == 0 and claim["complete"] is True, claim
