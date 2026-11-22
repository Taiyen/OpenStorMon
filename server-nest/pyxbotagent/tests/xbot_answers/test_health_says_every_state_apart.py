"""XBOT-011 and XBOT-020: a health answer says every state apart. Unknown, no state and no row are not decided;
ignored and test count neither as ok nor as an error and are said apart in one sentence; a connection error is not a
health error; "critical" health is NG's error state and the answer says so. Nothing is said as none or all when not
every device could be decided. Every name and id is made up."""

from __future__ import annotations

import pytest

from pyxbotagent.core.parts import SET_NOTE, judged_of
from pyxbotagent.tools import state

ESTATE = {"object_refs": [], "selection_ref": None}
# two estates of the same shape: a storage and a network one
ESTATES = [("3par", "device", "arr"), ("fortigate", "device", "gw")]


def _estate(rows, platform, kind, name, *, ignored=3):
    s = rows.status
    return [s("d1", f"{name}-1", "error", platform=platform, kind=kind, note="Sensor alarms: 1"),
            s("d2", f"{name}-2", "ok", platform=platform, kind=kind),
            s("d3", f"{name}-3", "warning", platform=platform, kind=kind),
            s("d4", f"{name}-4", "unknown", platform=platform, kind=kind),
            # a lost connection is its connection, not its health
            s("d9", f"{name}-9", "ok", platform=platform, kind=kind, connection="error"),
            *[s(f"i{number}", f"{name}-i{number}", "error" if number == 0 else "ok", platform=platform, kind=kind,
                ignored=True) for number in range(ignored)]]


def _said(message):
    return [claim["text"] for claim in message["claims"]]


def _badges(message):
    return [badge["text"] for block in message["blocks"] for badge in block["badges"]]


@pytest.mark.parametrize("platform, kind, name", ESTATES)
def test_an_overview_counts_each_state_and_says_the_ignored_ones_apart(bench, rows, platform, kind, name):
    bench.ng.add("GET", "global_status", response=_estate(rows, platform, kind, name))
    ref = bench.run("health", {}, sentence="does any device have trouble?").answer.refs_out.result_ref
    message, _ = bench.compose({"kind": "count", "result_refs": [ref], "subject": ESTATE},
                               asked=[{"form": "yes_no", "about": []}])
    [claim] = message["claims"]
    # the unknown device could be in trouble too, so the verdict is not whole and says that device apart
    assert claim["verification"]["passed"] and claim["complete"] is False
    assert claim["text"].startswith(f"Yes, 3 devices have trouble: {name}-1 (health error), {name}-3 (health "
                                    f"warning), {name}-9 (connection error).")
    assert "(1 in error, 1 in warning, 1 unknown, 2 ok, 3 ignored)" in claim["text"]
    assert f"1 is unknown to XorMon: {name}-4" in claim["text"]
    assert not [one for one in _badges(message) if "ignored" in one]
    # the connection error of one device is not counted as a health error
    assert "2 in error" not in claim["text"]


def test_an_overview_decides_whether_anything_is_in_trouble(bench, rows):
    from pyxbotagent.compose.asked import coverage_gaps

    bench.ng.add("GET", "global_status", response=_estate(rows, "3par", "device", "arr"))
    ref = bench.run("health", {}).answer.refs_out.result_ref
    env = bench.env(asked=[{"form": "yes_no", "about": []}])
    from pyxbotagent.compose import compose_answer

    composed = compose_answer([{"kind": "count", "result_refs": [ref], "subject": ESTATE}], env)
    assert coverage_gaps(composed, env) == []


@pytest.mark.parametrize("platform, kind, name", ESTATES)
def test_critical_health_is_read_as_ngs_error_and_said_so(bench, rows, platform, kind, name, collection_ok):
    collection_ok()
    bench.ng.add("GET", "global_status", response=_estate(rows, platform, kind, name, ignored=0)[:3])
    answer = bench.run("health", {"severity": "critical"}, sentence="devices with critical health status").answer
    assert [row["name"] for row in answer.rows] == [f"{name}-1"]
    assert answer.summary["severity_asked"] == "error" and answer.summary["severity_named_as"] == "critical"
    assert judged_of(answer.summary) == {"passed": 1, "not_passed": 2, "undecided": 0, "ignored": 0, "set_size": 3}
    message, _ = bench.compose({"kind": "count", "result_refs": [answer.refs_out.result_ref], "subject": ESTATE})
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["count"] == 1 and claim["complete"] is True
    assert "health error" in claim["text"] and "critical" not in claim["text"]
    assert "Critical health is XorMon's health state error." in _badges(message)


def test_an_unknown_word_for_a_health_state_is_still_refused_with_the_known_ones(bench):
    outcome = bench.run("health", {"severity": "major"})
    assert outcome.refusal_code == "unknown_scope_value"
    assert outcome.refusal.detail["severities"] == list(state.HEALTH_STATES)


@pytest.mark.parametrize("draft", ["absence", "count"])
@pytest.mark.parametrize("platform, kind, name", ESTATES)
def test_no_device_in_error_is_never_said_while_one_is_unknown(bench, rows, draft, platform, kind, name):
    s = rows.status
    bench.ng.add("GET", "global_status", response=[
        s("d2", f"{name}-2", "ok", platform=platform, kind=kind),
        s("d4", f"{name}-4", "unknown", platform=platform, kind=kind),
        s("d9", f"{name}-9", "ok", platform=platform, kind=kind, connection="error"),
        s("i0", f"{name}-i0", "error", platform=platform, kind=kind, ignored=True)])
    answer = bench.run("health", {"severity": "error"}).answer
    # error is the health state alone, so the connection error is no hit; the unknown one stays undecided
    assert judged_of(answer.summary) == {"passed": 0, "not_passed": 2, "undecided": 1, "ignored": 1, "set_size": 4}
    message, _ = bench.compose({"kind": draft, "result_refs": [answer.refs_out.result_ref], "subject": ESTATE})
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["verification"]["passed"] and claim["complete"] is False
    assert claim["text"].startswith("XorMon shows no device with health error among the 2 it can tell of the 4 objects "
                                    "on XorMon's Health status page, so health error cannot be ruled out")
    assert f"1 is unknown to XorMon: {name}-4 (XorMon gives no reason, so it could not be checked)" in claim["text"]
    assert "None" not in claim["text"] and "No " not in claim["text"] and "1 ignored" in claim["text"]


def test_nothing_decided_says_only_why_it_cannot_be_said(bench, rows, collection_ok):
    collection_ok()
    s = rows.status
    # the run of XBOT-020: one unknown, the rest ignored
    bench.ng.add("GET", "global_status", response=[
        s("d4", "arr-4", "unknown"), *[s(f"i{number}", f"vm-{number}", "ok", platform="vmware", kind="vm",
                                         ignored=True) for number in range(64)]])
    answer = bench.run("health", {"severity": "critical"}).answer
    message, _ = bench.compose({"kind": "absence", "result_refs": [answer.refs_out.result_ref], "subject": ESTATE})
    [claim] = message["claims"]
    assert claim["text"] == ("Whether any of the 65 objects on XorMon's Health status page has health error cannot be "
                             "said: XorMon watches 1 of them, and 1 is unknown to XorMon: arr-4 (XorMon gives no reason, so "
                             "it could not be checked); 64 are ignored by XorMon.")
    assert claim["complete"] is False and claim["count"] == 0
    assert answer.summary[SET_NOTE] == "Critical health is NG's health state error."


def test_counterexample_a_whole_read_with_ignored_devices_still_says_none(bench, rows, collection_ok):
    collection_ok()
    s = rows.status
    bench.ng.add("GET", "global_status", response=[s("d2", "arr-2", "ok"), s("d3", "arr-3", "warning"),
                                                   s("i0", "arr-i0", "error", ignored=True)])
    answer = bench.run("health", {"severity": "error"}).answer
    message, _ = bench.compose({"kind": "absence", "result_refs": [answer.refs_out.result_ref], "subject": ESTATE})
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["verification"]["passed"] and claim["complete"] is True
    assert claim["text"].startswith("No device has health error. XorMon watches 2 of the 3 objects")
    assert "1 ignored" in claim["text"]


def test_more_found_than_zero_over_a_read_not_decided_whole_names_what_could_not_be_checked(bench, rows):
    s = rows.status
    bench.ng.add("GET", "global_status", response=[
        s("d1", "arr-1", "error"), s("d5", "arr-5", "error"), s("d4", "arr-4", "unknown"), s("d2", "arr-2", "ok")])
    answer = bench.run("health", {"severity": "error"}).answer
    message, _ = bench.compose({"kind": "count", "result_refs": [answer.refs_out.result_ref], "subject": ESTATE})
    [claim] = message["claims"]
    assert claim["count"] == 2 and claim["complete"] is False
    assert claim["text"].startswith("2 devices have health error: arr-1, arr-5.")
    assert "1 is unknown to XorMon: arr-4 (XorMon gives no reason, so it could not be checked)" in claim["text"]
    table = next(block for block in message["blocks"] if block["type"] == "table")
    assert table["title"] == "2 devices have health error"


def test_absences_of_many_objects_one_read_came_back_without_are_one_overview(bench, rows):
    s = rows.status
    held = [bench.obj(f"dev-{number}", f"d{number}", how="listed") for number in range(6)]
    selection = bench.selection(held)
    # the run of XBOT-011: a read of a set, some rows unknown or ignored, the rest without a row
    bench.ng.add("GET", "global_status", response=[
        s("d0", "dev-0", "unknown"), s("d1", "dev-1", "ok"), s("d2", "dev-2", "ok", ignored=True)])
    answer = bench.run("health", {"subject": {"selection_ref": selection.ref}}).answer
    ref = answer.refs_out.result_ref
    drafts = [{"kind": "absence", "result_refs": [ref], "subject": {"object_refs": [one.ref], "selection_ref": None}}
              for one in held[3:]]
    message, _ = bench.compose(*drafts)
    [claim] = message["claims"]
    assert claim["kind"] == "count" and claim["verification"]["passed"]
    assert "(1 unknown, 1 ok, 1 ignored)" in claim["text"]
    assert "XorMon's Health status page shows no row for 3 of the objects asked" in claim["text"]
