"""XorMon's connection and data problems are no alerts, and no health row says since when: an alert or health answer says
the problems XorMon holds (open now, or overlapping the window read) beside its own answer, from XorMon's data status, with
since when and XorMon's reason. An XorMon without that door gives the answer it gave before."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog
from pyxbotagent.tools import state
from pyxbotagent.tools.state import iso_time

NOW = SAMPLE_NOW_MS  # Sep 24 10:00 in Prague
MINUTE = 60_000
HOUR = 60 * MINUTE
DAY = 24 * HOUR
WEEK = {"kind": "rolling", "rolling": "lastWeek"}
PAGE = {"page": 1, "limit": state.ALERT_PAGE}


def problem(label: str, platform: str, *, asked: list[str] = (), link=("ok", None), data=("ok", None),
            events: list[dict[str, Any]] = (), runs: dict | None = None) -> dict[str, Any]:
    return {"asked_item_ids": list(asked),
            "connection": {"hostcfg_id": f"hc-{label}", "label": label, "hw_type": platform,
                           "hw_type_label": platform, "enabled": True},
            "devices": [], "state": {"connection": {"status": link[0], "updated_at": NOW, "reason": link[1]},
                                     "data": {"status": data[0], "updated_at": NOW, "reason": data[1]}},
            "last_success_at": None, "runs": runs, "events": list(events), "events_total": len(events)}


def lost(since: int, until: int | None = None, reason: str = "Connection failed!") -> dict[str, Any]:
    return {"type": "connection", "status": "error", "started_at": since, "ended_at": until, "reason": reason}


@pytest.fixture
def compose(ctx, store, clock):
    def claims(*drafts: dict[str, Any]) -> list[dict[str, Any]]:
        env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                         fresh_results={one.ref for one in store.list_results(ctx)})
        message = build_message(compose_answer(list(drafts), env), thread_id=ctx.thread_id, turn_seq=1,
                                created_at=clock(), trace=[], usage=None, turn_ms=0)
        assert not schemas.errors(message, "message")
        return message["claims"]

    return claims


def _no_events(fake_ng) -> None:
    fake_ng.add("GET", "alerting/events", params={"from": iso_time(NOW - 7 * DAY), "to": iso_time(NOW), **PAGE},
                response={"count": 0, "page": 1, "limit": state.ALERT_PAGE, "events": []})


def test_no_alert_in_a_week_still_says_the_connections_ng_has_lost(run, fake_ng, compose):
    _no_events(fake_ng)
    fake_ng.add("POST", "data_status", body={"start": NOW - 7 * DAY, "end": NOW, "problems_only": True},
                response={"data": [
                    problem("Morphverze3", "morpheus", link=("error", "Connection failed!"),
                            events=[lost(NOW - 4 * DAY)]),
                    problem("Morphverze3ReadUser", "morpheus", link=("error", "Connection failed!"),
                            events=[lost(NOW - 4 * DAY)])]})

    outcome = run("alert_events", {"period": WEEK}, sentence="Were there any alerts in the last 7 days?")

    [claim] = compose({"kind": "absence", "result_refs": [outcome.answer.refs_out.result_ref]})
    assert claim["verification"]["passed"], claim
    assert claim["text"].startswith("No alert from XorMon rules was recorded in the last 7 days, ending now (")
    assert claim["text"].endswith("Not an alert, but XorMon has lost the connection to Morphverze3 and "
                                  "Morphverze3ReadUser since Sep 20 10:00 (Connection failed!).")
    assert any(line.startswith("R-COLLECTION") for line in claim["verification"]["checks"])


def test_an_outage_that_ended_inside_the_window_is_said_from_when_to_when(run, fake_ng, compose):
    _no_events(fake_ng)
    fake_ng.add("POST", "data_status", body={"start": NOW - 7 * DAY, "end": NOW, "problems_only": True},
                response={"data": [problem("compellent01", "compellent",
                                           events=[lost(NOW - 30 * DAY, NOW - 2 * DAY - 5 * HOUR)])]})

    outcome = run("alert_events", {"period": WEEK}, sentence="Were there any alerts in the last 7 days?")

    [claim] = compose({"kind": "absence", "result_refs": [outcome.answer.refs_out.result_ref]})
    assert claim["text"].endswith("Not an alert, but XorMon could not connect to compellent01 from Aug 25 10:00 to Sep 22 "
                                  "05:00 (Connection failed!).")


def test_a_health_read_names_the_device_ng_gets_no_data_from_with_since_and_reason(run, fake_ng, compose):
    fake_ng.add("GET", "global_status", response={"statusCode": 200, "data": []})
    fake_ng.add("POST", "data_status", body={"start": NOW, "end": NOW, "problems_only": True}, response={"data": [
        problem("sy", "synology", data=("error", "no available stats: error"),
                runs={"kept": 235, "kept_since": NOW - 3 * DAY, "last_at": NOW, "last_status": "error",
                      "last_success_at": None, "failed_since_success": 235})]})

    outcome = run("health", {}, sentence="Which devices are in error or warning right now?")

    [claim] = compose({"kind": "absence", "result_refs": [outcome.answer.refs_out.result_ref]})
    assert claim["text"].endswith("Beside the health status, XorMon has failed to collect data from sy since at least "
                                  "Sep 21 10:00 (no available stats: error).")


def test_what_fires_now_on_one_object_says_its_lost_connection(run, fake_ng, put_object, compose):
    ref = put_object("fw-1", "FgT1", platform="fortigate", kind="device")
    fake_ng.add("GET", "alerting/active", params={"item_ref": "fw-1", **PAGE},
                response={"as_of": "2026-09-24T07:59:30.000Z", "state": "active", "count": 0, "page": 1,
                          "limit": state.ALERT_PAGE, "events": []})
    fake_ng.add("POST", "data_status", body={"start": NOW, "end": NOW, "item_ids": ["fw-1"], "problems_only": True},
                response={"data": [problem("fortigate-dc1", "fortigate", asked=["fw-1"], link=("error", "Timeout"),
                                           events=[lost(NOW - 3 * HOUR, reason="Timeout")])]})

    outcome = run("alerts_active", {"subject": {"object_ref": ref}}, sentence="Is anything firing on FgT1?")

    [claim] = compose({"kind": "absence", "result_refs": [outcome.answer.refs_out.result_ref],
                       "subject": {"object_refs": [ref]}})
    # the lost connection is fortigate-dc1, not the device it collects
    assert claim["text"] == ("No alert from XorMon rules is active on FgT1 right now. Not an alert, but XorMon has lost the connection to "
                             "fortigate-dc1, the connection that collects FgT1, since Sep 24 07:00 (Timeout).")


def test_counterexample_an_ng_without_the_door_answers_as_before(run, fake_ng, compose):
    _no_events(fake_ng)

    outcome = run("alert_events", {"period": WEEK}, sentence="Were there any alerts in the last 7 days?")

    [claim] = compose({"kind": "absence", "result_refs": [outcome.answer.refs_out.result_ref]})
    assert claim["text"].startswith("No alert from XorMon rules was recorded in the last 7 days, ending now (")
    assert "scope" not in claim["text"] and "window" not in claim["text"]
    assert not [line for line in claim["verification"]["checks"] if line.startswith("R-COLLECTION")]


def test_a_health_card_shows_no_sentence_so_the_problem_stands_beside_it(run, fake_ng, put_object, ctx, store,
                                                                        clock):
    ref = put_object("br-1", "brocade01", platform="sanbrcd", kind="device")
    fake_ng.add("GET", "global_status", params={"item_id": "br-1"}, response={"statusCode": 200, "data": [{
        "item_id": "br-1", "label": "brocade01", "hw_type": "sanbrcd", "hw_type_label": "Brocade", "class": "SAN",
        "subsystem": "device", "status": "warning", "updatedAt": NOW - MINUTE, "connection_status": "ok",
        "data_status": "error", "connection_updated_at": NOW, "data_updated_at": NOW, "note": "SNMP timeout",
        "ignored": False, "ignore_reason": None, "parent": None, "url": None}]})
    fake_ng.add("POST", "data_status", body={"start": NOW, "end": NOW, "item_ids": ["br-1"], "problems_only": True},
                response={"data": [problem("brocade01", "sanbrcd", asked=["br-1"], data=("error", "SNMP timeout"),
                                           events=[{"type": "data", "status": "error", "started_at": NOW - 2 * DAY,
                                                    "ended_at": None, "reason": "SNMP timeout"}])]})

    outcome = run("health", {"subject": {"object_ref": ref}}, sentence="What is the health of brocade01?")

    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={outcome.answer.refs_out.result_ref})
    message = build_message(compose_answer([{"kind": "state", "result_refs": [outcome.answer.refs_out.result_ref],
                                             "row": {"object_ref": ref}}], env),
                            thread_id=ctx.thread_id, turn_seq=1, created_at=clock(), trace=[], usage=None, turn_ms=0)
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and "XorMon has failed" not in claim["text"]
    [block] = message["blocks"]
    assert block["type"] == "value"
    assert {"kind": "note", "text": "Beside the health status, XorMon has failed to collect data from brocade01 since "
                                    "Sep 22 10:00 (SNMP timeout)."} in block["badges"]


def test_a_scope_of_a_class_and_kind_keeps_only_the_problems_of_the_platforms_it_covers(run, estate, compose):
    estate.architecture()
    estate.ng.add("GET", "alerting/active", params={"subsystem": "volume", "class": "storage", **PAGE},
                  response={"as_of": "2026-09-24T07:59:30.000Z", "state": "active", "count": 0, "page": 1,
                            "limit": state.ALERT_PAGE, "events": []})
    estate.ng.add("POST", "data_status", body={"start": NOW, "end": NOW, "problems_only": True}, response={"data": [
        problem("Morphverze3", "morpheus", link=("error", "Connection failed!"), events=[lost(NOW - 4 * DAY)]),
        problem("3par01", "3par", link=("error", "Timeout"), events=[lost(NOW - 3 * HOUR, reason="Timeout")])]})

    outcome = run("alerts_active", {"subject": {"scope": {"class": "storage", "kind": "volume"}}},
                  sentence="Is anything firing on storage volumes?")

    assert outcome.ok, outcome.to_json()
    [claim] = compose({"kind": "absence", "result_refs": [outcome.answer.refs_out.result_ref]})
    assert claim["text"].endswith("Not an alert, but XorMon has lost the connection to 3par01 since Sep 24 07:00 "
                                  "(Timeout).")
    assert "Morphverze3" not in claim["text"]


def test_counterexample_a_connection_ng_is_set_to_ignore_is_no_problem_beside_an_alert(run, fake_ng, compose):
    _no_events(fake_ng)
    ignored = problem("lab-array", "compellent", link=("error", "Connection failed!"), events=[lost(NOW - DAY)])
    ignored["connection"].update({"ignored": True, "ignore_reason": "lab array, rebuilt weekly"})
    fake_ng.add("POST", "data_status", body={"start": NOW - 7 * DAY, "end": NOW, "problems_only": True},
                response={"data": [ignored]})

    outcome = run("alert_events", {"period": WEEK}, sentence="Were there any alerts in the last 7 days?")

    [claim] = compose({"kind": "absence", "result_refs": [outcome.answer.refs_out.result_ref]})
    assert claim["text"].startswith("No alert from XorMon rules was recorded in the last 7 days, ending now (")
