"""A device NG shows in error or warning by its connection or data is said apart, never as that health state."""

from __future__ import annotations

import pytest

from pyxbotagent.core.parts import SET_NOTE, judged_of

ESTATE = {"object_refs": [], "selection_ref": None}
PLATFORMS = [("vmware", "vm"), ("hyperv", "vm")]


def _badges(message):
    return " ".join(badge["text"] for block in message["blocks"] for badge in block["badges"])


def _estate(lab, platform, kind):
    s = lab.status
    return [s("d1", "arr-1", "error", platform=platform, kind=kind, note="Sensor alarms: 1"),
            # NG turns the health of a device it lost the connection to into unknown
            s("d2", "gw-2", "unknown", platform=platform, kind=kind, connection="error", data="unknown",
              note="TCP connection to 10.0.0.2:443 failed"),
            s("d3", "sw-3", "ok", platform=platform, kind=kind, data="error"),
            s("d4", "host-4", "ok", platform=platform, kind=kind),
            s("d5", "vc-5", "warning", platform=platform, kind=kind, connection="warning"),
            s("d6", "old-6", "unknown", platform=platform, kind=kind, connection="error", ignored=True,
              note="Device is disabled")]


@pytest.mark.parametrize("platform, kind", PLATFORMS)
def test_a_severity_read_says_the_devices_ng_shows_in_it_by_their_connection_or_data(run, lab, fake_ng, platform,
                                                                                       kind):
    fake_ng.add("GET", "global_status", response=_estate(lab, platform, kind))
    answer = run("health", {"severity": "critical"}, sentence="devices with critical health status").answer
    # error is the health state alone; a connection or data error is said beside, the masked health is unknown
    assert [(row["name"], row["state"], row.get("shown_by")) for row in answer.rows] == [("arr-1", "error", None)]
    assert judged_of(answer.summary) == {"passed": 1, "not_passed": 3, "undecided": 1, "ignored": 1, "masked": 1,
                                         "set_size": 6}
    assert answer.summary[SET_NOTE] == ("Critical health is NG's health state error. NG shows 2 devices in error for "
                                        "their connection or data, not their health: gw-2 (connection; health "
                                        "unknown), sw-3 (data; health ok).")
    # an ignored device is left out of what is said beside
    assert [one["name"] for one in answer.summary["shown_beside_health"]] == ["gw-2", "sw-3"]
    assert answer.summary["verdict"]["ignored"] == 1 and answer.summary["verdict"]["hit_count"] == 1


@pytest.mark.parametrize("platform, kind", PLATFORMS)
def test_one_device_in_error_by_its_connection_is_unknown_and_said_beside_never_as_a_health_error(
        run, compose, lab, fake_ng, platform, kind, collection_ok):
    collection_ok()
    s = lab.status
    # the lab install of XBOT-020: one device NG shows red by its connection, one ok, the rest ignored
    fake_ng.add("GET", "global_status", response=[
        s("m1", "appliance-1", "unknown", platform=platform, kind=kind, connection="error", data="unknown",
          note="cloud1: Error: license expired\nTCP connection to 10.0.0.9:443 failed"),
        s("p1", "server-1", "ok", platform=platform, kind=kind),
        *[s(f"i{number}", f"array-{number}", "unknown", platform=platform, kind=kind, connection="unknown",
            data="unknown", ignored=True, note="Device is disabled", updated=None) for number in range(3)]])
    answer = run("health", {"severity": "critical"}).answer
    assert answer.rows == []
    message = compose({"kind": "absence", "result_refs": [answer.refs_out.result_ref], "subject": ESTATE})
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and claim["complete"] is False
    assert claim["text"].startswith("XorMon shows no device with health error among the 1 it can tell of the 5 "
                                    "objects on XorMon's Health status page, so health error cannot be ruled out: 1 "
                                    "is unknown to XorMon: appliance-1 (cloud1: Error: license expired; TCP "
                                    "connection to 10.0.0.9:443 failed).")
    assert _badges(message) == ("Critical health is XorMon's health state error. XorMon shows appliance-1 in error for "
                                "its connection; its own health state is unknown.")
    # never said as a device of health error
    assert "appliance-1 has health error" not in claim["text"]


@pytest.mark.parametrize("platform, kind", PLATFORMS)
def test_an_overview_says_the_device_ng_shows_in_error_by_its_connection(run, compose, lab, fake_ng, platform, kind):
    s = lab.status
    fake_ng.add("GET", "global_status", response=[
        s("m1", "appliance-1", "unknown", platform=platform, kind=kind, connection="error", data="unknown"),
        s("p1", "server-1", "ok", platform=platform, kind=kind),
        s("i0", "array-0", "unknown", platform=platform, kind=kind, ignored=True, note="Device is disabled")])
    answer = run("health", {}, sentence="does any device have trouble?").answer
    message = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref], "subject": ESTATE},
                      asked=[{"form": "yes_no", "about": []}])
    [claim] = message["claims"]
    assert claim["verification"]["passed"]
    # the count keeps NG's health states; the connection error is said in the verdict, not as a health error
    assert "(1 unknown, 1 ok, 1 ignored)" in claim["text"] and "in error" not in claim["text"]
    assert claim["text"].startswith("Yes, 1 device has trouble: appliance-1 (connection error).")


def test_a_device_in_warning_by_its_data_and_one_listed_as_ok_with_a_lost_connection_are_said(run, lab, fake_ng):
    s = lab.status
    fake_ng.add("GET", "global_status", response=[
        s("a1", "lun-1", "ok", platform="hyperv", data="warning"),
        s("a2", "lun-2", "ok", platform="hyperv", connection="error"),
        s("a3", "lun-3", "ok", platform="hyperv")])
    ok = run("health", {"severity": "ok"}).answer
    # a device ok in its health stays listed as ok, and NG's error beside it is said
    assert [row["name"] for row in ok.rows] == ["lun-1", "lun-2", "lun-3"]
    note = ok.summary[SET_NOTE]
    assert "NG shows lun-2 in error for its connection; its own health state is ok." in note
    assert "NG shows lun-1 in warning for its data; its own health state is ok." in note
    assert note.index("lun-2 in error") < note.index("lun-1 in warning")


@pytest.mark.parametrize("platform, kind", PLATFORMS)
def test_counterexample_no_sentence_where_the_health_state_already_says_the_problem(run, lab, fake_ng, platform,
                                                                                   kind):
    s = lab.status
    fake_ng.add("GET", "global_status", response=[
        s("e1", "arr-1", "error", platform=platform, kind=kind, connection="error"),
        s("e2", "arr-2", "error", platform=platform, kind=kind, data="warning"),
        s("o1", "arr-3", "ok", platform=platform, kind=kind),
        s("u1", "arr-4", "unknown", platform=platform, kind=kind, connection="unknown", data="unknown"),
        s("i1", "arr-5", "ok", platform=platform, kind=kind, connection="error", ignored=True)])
    answer = run("health", {}).answer
    assert "shown_beside_health" not in answer.summary
    assert "NG shows" not in answer.summary.get(SET_NOTE, "")
    unknown = run("health", {"severity": "unknown"}).answer
    # unknown and ok are no problem NG shows red or orange, so nothing is said beside a read of them
    assert [row["name"] for row in unknown.rows] == ["arr-4"] and "NG shows" not in unknown.summary.get(SET_NOTE, "")


def test_asked_for_warning_a_device_ng_lists_under_warning_by_its_data_is_said_with_its_own_health(run, lab, fake_ng):
    s = lab.status
    fake_ng.add("GET", "global_status", response=[
        s("e2", "arr-2", "error", platform="hyperv", data="warning"), s("o1", "arr-3", "ok", platform="hyperv")])
    answer = run("health", {"severity": "warning"}).answer
    assert answer.rows == []
    assert answer.summary[SET_NOTE] == "NG shows arr-2 in warning for its data; its own health state is error."
