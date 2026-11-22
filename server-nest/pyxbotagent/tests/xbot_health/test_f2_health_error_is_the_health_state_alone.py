"""F2: health with severity error lists the devices whose health is error; an unknown device (one XorMon lost the
connection to) is its own state, and a connection or data error is said beside, never as a health error."""

from __future__ import annotations

import pytest

from pyxbotagent.core.parts import SET_NOTE, judged_of

ESTATE = {"object_refs": [], "selection_ref": None}
WHICH = [{"form": "which", "about": []}]


def _estate(lab):
    s = lab.status
    # the training estate: two arrays in health error, the unreachable vsp-a, and the rest
    return [s("e1", "arr-e1", "error", platform="hitachi", kind="device", note="Sensor alarms: 1"),
            s("e2", "arr-e2", "error", platform="hitachi", kind="device", note="Pool full"),
            s("u1", "vsp-a", "unknown", platform="hitachi", kind="device", connection="error", data="unknown",
              note="TCP connection to 10.0.0.7:443 failed"),
            s("o1", "arr-ok", "ok", platform="hitachi", kind="device"),
            s("w1", "arr-w", "warning", platform="hitachi", kind="device"),
            s("d1", "sw-d", "ok", platform="hitachi", kind="device", data="error")]


@pytest.mark.parametrize("severity", ["error", "critical"])
def test_the_error_set_is_the_devices_with_health_error(run, lab, fake_ng, store, ctx, severity):
    fake_ng.add("GET", "global_status", response=_estate(lab))
    answer = run("health", {"severity": severity}, sentence="Which devices are in error?").answer
    assert [row["name"] for row in answer.rows] == ["arr-e1", "arr-e2"]
    assert not [row for row in answer.rows if row.get("shown_by")]
    # vsp-a's health is unknown: undecided, as the verdict's unknown list says it, never passed or not passed
    assert judged_of(answer.summary) == {"passed": 2, "not_passed": 3, "undecided": 1, "ignored": 0, "masked": 1,
                                         "set_size": 6}
    verdict = store.get_result(ctx, answer.refs_out.result_ref).summary["verdict"]
    assert verdict["hit_count"] == 2 and [one["name"] for one in verdict["unknown"]] == ["vsp-a"]
    # the connection and data errors are said beside, as their own states
    assert "NG shows 2 devices in error for their connection or data, not their health: vsp-a (connection; health " \
           "unknown), sw-d (data; health ok)." in answer.summary[SET_NOTE]


def test_the_answer_names_the_error_devices_and_says_the_unknown_one_apart(run, compose, lab, fake_ng,
                                                                          collection_ok):
    collection_ok()
    fake_ng.add("GET", "global_status", response=_estate(lab))
    answer = run("health", {"severity": "error"}, sentence="Which devices are in error?").answer
    message = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref], "subject": ESTATE},
                      asked=WHICH)
    [claim] = message["claims"]
    assert claim["verification"]["passed"]
    lead = claim["text"].split(". ")[0]
    assert lead.startswith("2 devices have health error: arr-e1") and "arr-e2" in lead and "vsp-a" not in lead
    assert "1 is unknown to XorMon: vsp-a (TCP connection to 10.0.0.7:443 failed)" in claim["text"]
    assert "vsp-a has health error" not in claim["text"] and "Critical)" not in claim["text"]


def test_warning_lists_health_warning_alone_and_leaves_the_unknown_device_its_own_state(run, lab, fake_ng, store,
                                                                                        ctx):
    fake_ng.add("GET", "global_status", response=_estate(lab))
    answer = run("health", {"severity": "warning"}, sentence="Which devices have a warning?").answer
    assert [row["name"] for row in answer.rows] == ["arr-w"]
    verdict = store.get_result(ctx, answer.refs_out.result_ref).summary["verdict"]
    assert [one["name"] for one in verdict["unknown"]] == ["vsp-a"]


@pytest.mark.parametrize("severity, names", [
    ("down", ["vsp-a", "sw-d"]),
    ("trouble", ["arr-e1", "arr-e2", "vsp-a", "sw-d", "arr-w"]),
])
def test_counterexample_the_groups_still_list_a_connection_or_data_error(run, lab, fake_ng, severity, names):
    fake_ng.add("GET", "global_status", response=_estate(lab))
    answer = run("health", {"severity": severity}).answer
    assert sorted(row["name"] for row in answer.rows) == sorted(names)
    assert {row["name"]: row.get("shown_by") for row in answer.rows}["vsp-a"] == "connection"


@pytest.mark.parametrize("severity", ["error", "warning"])
def test_a_named_unreachable_device_is_never_said_out_of_the_state(run, compose, lab, fake_ng, store, ctx, clock,
                                                                    severity):
    from pyxbotagent.core.refs import ObjectRef, Origin

    held = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id="u1", class_="storage", platform="hitachi",
                     kind="device", name="vsp-a", verified_by="search", verified_at=clock(), status="determined",
                     candidates_found=1, origin=Origin(turn_seq=1, how="named", phrase="vsp-a"))
    store.put_object_ref(ctx, held)
    vsp_a = next(row for row in _estate(lab) if row["label"] == "vsp-a")
    fake_ng.add("GET", "global_status", params={"item_id": "u1"}, response=[vsp_a])
    answer = run("health", {"subject": {"object_ref": held.ref}, "severity": severity},
                 sentence=f"Is vsp-a in {severity}?").answer
    assert judged_of(answer.summary)["undecided"] == 1 and judged_of(answer.summary)["masked"] == 1
    message = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref],
                       "subject": {"object_refs": [held.ref], "selection_ref": None}},
                      asked=[{"form": "yes_no", "about": [held.ref]}])
    [claim] = message["claims"]
    # its health is unknown while the connection fails: never a no
    assert claim["text"] == (f"Whether there are objects with health {severity} cannot be said: none of the 1 could "
                             "be checked.")
    badges = " ".join(badge["text"] for block in message["blocks"] for badge in block["badges"])
    assert "XorMon shows vsp-a in error for its connection; its own health state is unknown." in badges
