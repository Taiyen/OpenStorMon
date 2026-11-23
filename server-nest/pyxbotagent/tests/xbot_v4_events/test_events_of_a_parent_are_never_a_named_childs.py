"""A named object reads only the event objects that are it or that NG relates to it, never its parent's."""

from __future__ import annotations

from .conftest import CLIENT, COMMCELL, LIBRARY

LAST_DAY = {"kind": "rolling", "rolling": "lastDay"}


def alerts(lab) -> None:
    lab.commvault_alert("al-1", "2026-09-20T08:00:00", "Critical", "Disk library offline")
    lab.commvault_alert("al-2", "2026-09-19T08:00:00", "Critical", "Backup job failed", client="sql-prod-01.corp.local")
    lab.commvault_alert("al-3", "2026-09-18T08:00:00", "Warning", "Storage threshold reached", client=CLIENT)


def test_a_named_client_is_refused_with_the_object_ng_ties_the_alerts_to(lab, run, hold, events_ng):
    alerts(lab)

    outcome = run("platform_events", {"subject": {"object_ref": hold("cl-1")}, "record_kind": "alert"})

    assert outcome.answer is None and outcome.refusal.code == "unsupported"
    assert outcome.refusal.message.startswith(f"NG relates no Commvault Alert object to {CLIENT}")
    assert outcome.refusal.detail["tied_to"] == [COMMCELL]
    told = outcome.refusal.detail["next_step"]
    assert COMMCELL in told and f"Never say {CLIENT} has none" in told
    # NG's relations were asked what lies below the client before anything was refused
    assert ("GET", "architecture/relations/cl-1", {"direction": "children", "kind": "alert",
                                                   "hw_type": "commvault"}) in events_ng.requests


def test_a_named_client_with_none_in_the_window_is_never_given_the_commcells_alerts(lab, run, hold):
    alerts(lab)

    outcome = run("platform_events", {"subject": {"object_ref": hold("cl-1")}, "record_kind": "alert",
                                      "period": LAST_DAY})

    assert outcome.answer is None and outcome.refusal.code == "unsupported"
    assert "3 Commvault Alert objects" not in str(outcome.refusal.to_json())


def test_a_named_alert_object_reads_only_itself(lab, run, hold):
    alerts(lab)

    answer = run("platform_events", {"subject": {"object_ref": hold("al-1")}, "record_kind": "alert"}).answer

    assert answer.summary["count"] == 1 and [row["name"] for row in answer.rows] == ["alert al-1"]


def test_the_device_ng_ties_the_alerts_to_reads_them_all(lab, run, hold, compose):
    alerts(lab)

    answer = run("platform_events", {"subject": {"object_ref": hold("cv-1")}, "record_kind": "alert"}).answer

    assert answer.summary["count"] == 3
    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]})
    assert claim["verification"]["passed"] and claim["count"] == 3


def test_an_object_ng_relations_list_the_events_below_reads_only_those(lab, run, hold, events_ng):
    alerts(lab)
    lab.links["cl-1"] = ["al-3"]

    answer = run("platform_events", {"subject": {"object_ref": hold("cl-1")}, "record_kind": "alert"}).answer

    assert answer.summary["count"] == 1 and [row["info"] for row in answer.rows] == ["Storage threshold reached"]


def test_a_library_reads_the_events_ng_relations_list_below_it(lab, run, hold):
    lab.ts4500("ev-1", "2026-09-18T08:22:00", "error", "The library reported a general system error")
    lab.ts4500("ev-2", "2026-09-17T08:00:00", "warning", "Cleaning cartridge expires soon")
    lab.links["tsl-1"] = ["ev-1", "ev-2"]

    answer = run("platform_events", {"subject": {"object_ref": hold("tsl-1")}, "record_kind": "event"}).answer

    assert answer.summary["count"] == 2 and [row["device"] for row in answer.rows] == [LIBRARY, LIBRARY]


def test_a_client_beside_the_commcell_is_named_as_not_read_and_the_commcell_answers(lab, run, hold, compose):
    alerts(lab)
    asked = [hold("cv-1"), hold("cl-1")]

    answer = run("platform_events", {"subject": {"object_refs": asked}, "record_kind": "alert",
                                     "period": LAST_DAY}).answer

    assert answer.summary["count"] == 0 and answer.summary["read_for"] == COMMCELL
    [claim] = compose({"kind": "absence", "result_refs": [answer.refs_out.result_ref]})
    assert claim["verification"]["passed"], claim
    lead = claim["text"].split(";")[0]
    assert lead.startswith(f"XorMon keeps no event for {COMMCELL} in the last 24 hours") and CLIENT not in lead
    assert f"{CLIENT} was not read: XorMon relates no Commvault Alert object to it" in claim["text"]


def test_the_alerts_whose_properties_name_the_client_are_counted_as_exactly_that(lab, run, compose):
    alerts(lab)

    answer = run("platform_events", {"subject": {"scope": {"platform": "commvault"}}, "record_kind": "alert",
                                     "text": CLIENT}).answer

    assert answer.summary["count"] == 1
    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]})
    assert claim["verification"]["passed"] and claim["text"].startswith(f'1 vendor event containing "{CLIENT}"')


def test_a_scope_of_clients_is_never_given_the_commcells_alerts(lab, run):
    alerts(lab)

    outcome = run("platform_events", {"subject": {"scope": {"platform": "commvault", "kind": "client"}},
                                      "record_kind": "alert"})

    assert outcome.answer is None and outcome.refusal.code == "unsupported"
    assert outcome.refusal.message.startswith("NG relates no Commvault Alert object to the Commvault Client objects")
    assert outcome.refusal.detail["tied_to"] == [COMMCELL]


def test_a_scope_of_the_devices_or_of_the_alerts_themselves_reads_every_alert(lab, run):
    alerts(lab)

    for kind in ("device", "alert"):
        answer = run("platform_events", {"subject": {"scope": {"platform": "commvault", "kind": kind}},
                                         "record_kind": "alert"}).answer
        assert answer.summary["count"] == 3, kind
