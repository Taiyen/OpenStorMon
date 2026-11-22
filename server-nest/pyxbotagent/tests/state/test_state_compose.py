"""The contract between the state tools and the composer: what a state tool stores is what the composer reads back."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.testing.shown import shown
from pyxbotagent.compose.sentences import moment
from pyxbotagent.core import schemas
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog
from pyxbotagent.tools import state

TODAY = {"kind": "calendar", "calendar": "today"}
TODAY_FROM, TODAY_TO = "2026-09-23T22:00:00.000Z", "2026-09-24T08:00:00.000Z"
FIRST_PAGE = {"page": 1, "limit": state.ALERT_PAGE}
ESTATE: dict[str, Any] = {"object_refs": [], "selection_ref": None}


def about(*refs: str) -> dict[str, Any]:
    return {"object_refs": list(refs), "selection_ref": None}


def fired(item_id: str, name: str, at: str | None) -> dict[str, Any]:
    return {"item_id": item_id, "label": name, "hw_type": "vmware", "subsystem": "vm", "overlimit": "97",
            "triggered": at}


def active_event(rule_id: str, level: str, *items: dict[str, Any]) -> dict[str, Any]:
    return {"alerting_id": rule_id, "state": "active", "level": level,
            "metric": {"key": "cpu_util", "label": "CPU utilization", "unit": "%"}, "limit": 90,
            "triggered": max(item["triggered"] for item in items),
            "alerting_group": {"alerting_group_id": "g-1", "label": "VM CPU"}, "items": list(items)}


def active_answer(*events: dict[str, Any]) -> dict[str, Any]:
    return {"as_of": "2026-09-24T07:59:30.000Z", "state": "active", "count": len(events), "page": 1,
            "limit": state.ALERT_PAGE, "events": list(events)}


def history_event(event_id: str, at: str, *items: dict[str, Any], level: str = "major") -> dict[str, Any]:
    return {"alerting_history_id": event_id, "triggered": at, "level": level,
            "metric": {"key": "cpu_util", "label": "CPU utilization", "unit": "%"}, "limit": 90,
            "alerting_group": {"alerting_group_id": "g-1", "label": "VM CPU"}, "items": list(items),
            "items_count": len(items), "items_dropped": 0}


def ms(iso: str) -> int:
    return state._time_ms(iso)


@pytest.fixture
def compose(ctx, store, clock):
    def claims(*drafts: dict[str, Any]) -> list[dict[str, Any]]:
        for draft in drafts:
            schemas.validate(draft, "claim#/$defs/ClaimDraft")
        env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                         fresh_results={one.ref for one in store.list_results(ctx)})
        composed = compose_answer(list(drafts), env)
        message = build_message(composed, thread_id=ctx.thread_id, turn_seq=1, created_at=clock(), trace=[],
                                usage=None, turn_ms=0)
        assert not schemas.errors(message, "message")
        for claim in message["claims"]:
            print(f"{claim['kind']}: {claim['text']}")  # shown when a test fails
        return message["claims"]

    return claims


def passed(claim: dict[str, Any], kind: str) -> dict[str, Any]:
    assert claim["kind"] == kind and claim["verification"]["passed"], claim["text"]
    return claim


def test_three_alert_events_on_one_vm_count_three_events_not_one_object(run, fake_ng, put_object, compose):
    ref = put_object("i-1", "app01")
    fake_ng.add("GET", "alerting/events", params={"from": TODAY_FROM, "to": TODAY_TO, "item_ref": "i-1", **FIRST_PAGE},
                response={"from": TODAY_FROM, "to": TODAY_TO, "count": 3, "events": [
                    history_event(f"e-{number}", f"2026-09-24T0{number}:00:00.000Z", fired("i-1", "app01", None))
                    for number in (7, 6, 5)]})
    result_ref = run("alert_events", {"subject": {"object_ref": ref}, "period": TODAY},
                     sentence="How many alerts did app01 have today?").answer.refs_out.result_ref
    [claim] = compose({"kind": "count", "subject": about(ref), "result_refs": [result_ref]})
    assert passed(claim, "count")["count"] == 3 and claim["counted"] == "events"
    assert claim["text"].startswith("3 alert events")


def test_events_counted_in_code_over_two_objects_count_each_event(run, fake_ng, put_object, compose):
    first, second = put_object("i-1", "app01"), put_object("i-2", "app02")
    fake_ng.add("GET", "alerting/events",
                params={"from": TODAY_FROM, "to": TODAY_TO, "hw_type": "vmware", "subsystem": "vm", **FIRST_PAGE},
                response={"from": TODAY_FROM, "to": TODAY_TO, "count": 4, "events": [
                    history_event("e-4", "2026-09-24T07:00:00.000Z", fired("i-9", "db09", None)),
                    history_event("e-3", "2026-09-24T06:00:00.000Z", fired("i-1", "app01", None)),
                    history_event("e-2", "2026-09-24T05:00:00.000Z", fired("i-1", "app01", None)),
                    history_event("e-1", "2026-09-24T04:00:00.000Z", fired("i-1", "app01", None))]})
    answer = run("alert_events", {"subject": {"object_refs": [first, second]}, "period": TODAY},
                 sentence="alerts on app01 and app02 today").answer
    [claim] = compose({"kind": "count", "subject": about(first, second), "result_refs": [answer.refs_out.result_ref]})
    # e-4 fired on db09, another VM of the same platform, not one of the asked objects
    assert passed(claim, "count")["count"] == 3


def test_two_rules_firing_on_three_objects_are_two_active_alerts(run, fake_ng, compose):
    fake_ng.add("GET", "alerting/active", params=FIRST_PAGE, response=active_answer(
        active_event("a-1", "major", fired("i-1", "app01", "2026-09-24T07:50:00.000Z")),
        active_event("a-2", "critical", fired("i-2", "app02", "2026-09-24T07:55:00.000Z"),
                     fired("i-3", "app03", "2026-09-24T07:40:00.000Z"))))
    result_ref = run("alerts_active", {}).answer.refs_out.result_ref
    [claim] = compose({"kind": "count", "subject": ESTATE, "result_refs": [result_ref]})
    assert passed(claim, "count")["count"] == 2
    assert claim["text"].startswith("2 active alert rules (on 3 objects)")


def test_log_lines_are_counted_as_lines(run, fake_ng, put_object, compose):
    ref = put_object("i-1", "app01")
    start = (SAMPLE_NOW_MS - 10 * 3_600_000) // 1000
    fake_ng.add("POST", "logs", body={"start": start, "end": SAMPLE_NOW_MS // 1000, "item_ids": ["i-1"]},
                response={"items": [
                    {"log_id": 1, "time": "2026-09-24T05:00:00.000Z", "message": "disk slow", "severity": "err"},
                    {"log_id": 2, "time": "2026-09-24T07:00:00.000Z", "message": "disk slow", "severity": "err"}]})
    result_ref = run("logs", {"subject": {"object_ref": ref}, "period": TODAY},
                     sentence="log lines of app01 today").answer.refs_out.result_ref
    [claim] = compose({"kind": "count", "subject": about(ref), "result_refs": [result_ref]})
    assert passed(claim, "count")["count"] == 2 and claim["text"].startswith("2 log lines")


def test_a_count_asked_alone_that_could_not_be_read_whole_is_never_a_total(run, estate, fake_ng, compose, stored,
                                                                            monkeypatch):
    monkeypatch.setattr(state, "ALERT_PAGE", 2)
    monkeypatch.setattr(state, "MAX_ALERT_PAGES", 1)
    estate.architecture()
    for platform in ("vmware", "hyperv"):
        base = {"from": TODAY_FROM, "to": TODAY_TO, "subsystem": "vm", "hw_type": platform}
        fake_ng.add("GET", "alerting/events", params={**base, "page": 1, "limit": 2}, response={
            "from": TODAY_FROM, "to": TODAY_TO, "count": 5, "events": [
                history_event(f"{platform}-{number}", f"2026-09-24T0{number}:00:00.000Z",
                              fired(f"{platform}-i", "vm01", None)) for number in (7, 6)]})
    answer = run("alert_events", {"period": TODAY, "count_only": True,
                                  "subject": {"scope": {"kind": "vm", "platforms": ["vmware", "hyperv"]}}},
                 sentence="How many VM alerts today?").answer
    assert answer.rows == [] and answer.page.count_only
    assert any("not a total" in note for note in answer.notes)
    result, data = stored(answer.refs_out.result_ref)
    assert answer.extras["count"] == 4 and data["count"] is None and data["count_only"] is False
    assert not result.complete and "count" not in result.summary
    [claim] = compose({"kind": "count", "subject": ESTATE, "result_refs": [answer.refs_out.result_ref]})
    assert claim["kind"] == "unavailable" and not claim["verification"]["passed"]
    assert any(check.startswith("R-COMPLETE") for check in claim["verification"]["failed"])


def test_nothing_critical_firing_is_said_with_its_level_never_as_nothing_firing(run, fake_ng, compose):
    fake_ng.add("GET", "alerting/active", params={"level": "critical", **FIRST_PAGE}, response=active_answer())
    result_ref = run("alerts_active", {"level": "critical"},
                     sentence="Is anything critical firing?").answer.refs_out.result_ref
    absence, zero = compose({"kind": "absence", "subject": ESTATE, "result_refs": [result_ref]},
                            {"kind": "count", "subject": ESTATE, "result_refs": [result_ref]})
    said = "No alert from NG rules of level critical is active right now."
    assert passed(absence, 'absence')['text'] == shown(said) and passed(zero, 'count')['text'] == shown(said)
    assert zero["count"] == 0
    assert set(absence["does_not_mean"]) == {"healthy", "no problems", "no vendor events", "nothing is watched"}


def test_a_zero_count_of_one_level_of_events_says_the_level(run, fake_ng, compose):
    fake_ng.add("GET", "alerting/events", params={"from": TODAY_FROM, "to": TODAY_TO, "level": "critical",
                                                 "count": True},
                response={"from": TODAY_FROM, "to": TODAY_TO, "count": 0})
    result_ref = run("alert_events", {"period": TODAY, "level": "critical", "count_only": True},
                     sentence="How many critical alerts today?").answer.refs_out.result_ref
    [claim] = compose({"kind": "count", "subject": ESTATE, "result_refs": [result_ref]})
    assert passed(claim, "count")["count"] == 0
    assert claim["text"].startswith("No alert from XorMon rules of level critical was recorded today so far (")


def test_an_empty_status_page_is_said_as_no_rows_never_as_no_device_of_that_status(run, fake_ng, compose):
    fake_ng.add("GET", "global_status", response=[])
    result_ref = run("health", {"severity": "error"}, sentence="What is in error?").answer.refs_out.result_ref
    [claim] = compose({"kind": "absence", "subject": ESTATE, "result_refs": [result_ref]})
    assert passed(claim, "count")["text"] == ("XorMon's Health status page returned no rows, so it is not known whether "
                                              "any device has health error.")
    assert claim["complete"] is False


def test_a_health_state_is_the_objects_own_word_with_its_time(run, fake_ng, put_object, compose, ctx):
    ref = put_object("d-1", "vc01", kind="vcenter")
    updated = SAMPLE_NOW_MS - 60_000
    fake_ng.add("GET", "global_status", params={"item_id": "d-1"}, response=[
        {"item_id": "d-1", "label": "vc01", "hw_type": "vmware", "subsystem": "vcenter", "status": "warning",
         "updatedAt": updated, "connection_status": "ok", "data_status": "ok", "ignored": False}])
    result_ref = run("health", {"subject": {"object_ref": ref}}).answer.refs_out.result_ref
    [claim] = compose({"kind": "state", "subject": about(ref), "result_refs": [result_ref],
                       "row": {"object_ref": ref}})
    assert passed(claim, "state")["state"] == "warning" and claim["as_of"] == updated and claim["fresh"]
    assert f"(as of {moment(updated, ctx.timezone)})" in claim["text"]


def test_an_active_alert_says_since_when_it_fires_not_when_it_was_read(run, fake_ng, put_object, compose, ctx):
    ref = put_object("i-1", "app01")
    fake_ng.add("GET", "alerting/active", params={"item_ref": "i-1", **FIRST_PAGE}, response=active_answer(
        active_event("a-1", "major", fired("i-1", "app01", "2026-09-24T07:10:00.000Z"))))
    result_ref = run("alerts_active", {"subject": {"object_ref": ref}}).answer.refs_out.result_ref
    [claim] = compose({"kind": "state", "subject": about(ref), "result_refs": [result_ref],
                       "row": {"object_ref": ref}})
    assert passed(claim, "state")["state"] == "active"
    assert f"since {moment(ms('2026-09-24T07:10:00.000Z'), ctx.timezone)}" in claim["text"]
    assert f"since {moment(ms('2026-09-24T07:59:30.000Z'), ctx.timezone)}" not in claim["text"]


def _forecast(run, fake_ng, put_object, days_to_90: Any, days_to_100: Any) -> tuple[str, str]:
    ref = put_object("p-1", "pool01", platform="3par", kind="pool")
    fake_ng.add("POST", "exporter/capacity", body={
        "format": "json", "include_analyzer_state": True, "uuids": ["p-1"],
        "subject": {"hw_type": "3par", "subsystem": "pool"}, "subsystem": "pool"}, response={
        "analyzer_active": True, "items": [{"item_id": "p-1", "label": "pool01", "parent": "array01", "data": {
            "capacity_total": 100, "capacity_used": 70, "days_to_90%": days_to_90, "days_to_100%": days_to_100}}]})
    answer = run("capacity_forecast", {"subject": {"object_ref": ref}}, sentence="When is pool01 full?").answer
    return ref, answer.refs_out.result_ref


def test_a_forecast_says_both_levels_as_a_prediction(run, fake_ng, put_object, compose):
    ref, result_ref = _forecast(run, fake_ng, put_object, 40, 75)
    [claim] = compose({"kind": "forecast", "subject": about(ref), "result_refs": [result_ref],
                       "row": {"object_ref": ref}})
    text = passed(claim, "forecast")["text"]
    assert claim["is_prediction"] is True and "prediction" in text
    assert "40 days" in text and "90 %" in text and "75 days" in text and "100 %" in text
    assert claim["computed_at"] is None and "computed" not in text


def test_a_forecast_beyond_the_horizon_is_said_as_further_than_it(run, fake_ng, put_object, compose):
    ref, result_ref = _forecast(run, fake_ng, put_object, 40, "365+")
    [claim] = compose({"kind": "forecast", "subject": about(ref), "result_refs": [result_ref],
                       "row": {"object_ref": ref}})
    text = passed(claim, "forecast")["text"]
    assert "40 days" in text and "365" in text and "prediction" in text


def test_advice_is_said_with_ngs_numbers_and_as_nothing_changed(run, fake_ng, put_object, compose):
    ref = put_object("i-1", "app01")
    fake_ng.add("POST", "advisor", body={"hw_type": "vmware", "kind": "vm", "window": "week", "item_ids": ["i-1"]},
                response={"hw_type": "vmware", "kind": "vm", "window": "week", "savings": None, "items": [
                    {"item_id": "i-1", "label": "app01", "parent": "cluster-a", "score": 40,
                     "cpu": {"current": 8, "advice": 4, "diff": -4, "status": "noted",
                             "reason": "VP (8) is oversized. Consider reducing to 4."},
                     "memory": None}]})
    result_ref = run("advisor", {"subject": {"object_ref": ref}},
                     sentence="Should app01 be resized?").answer.refs_out.result_ref
    [claim] = compose({"kind": "recommendation", "subject": about(ref), "result_refs": [result_ref],
                       "row": {"object_ref": ref}})
    text = passed(claim, "recommendation")["text"]
    assert claim["applied"] is False and "Nothing was changed" in text
    assert "8" in text and "4" in text


def _health_of(run, fake_ng, put_object, device: dict[str, Any]) -> tuple[str, str]:
    ref = put_object(device["item_id"], device["label"], platform="3par", kind="storage")
    row = {"class": "Storage", "hw_type": "3par", "hw_type_label": "HPE 3PAR", "updatedAt": SAMPLE_NOW_MS - 60_000,
           "note": "", "connection_status": "ok", "data_status": "ok", "ignored": False, "ignore_reason": None,
           "parent": "array-conn", "url": "/api/menu/v1/page/3par/health-status", "subsystem": "storage", **device}
    fake_ng.add("GET", "global_status", params={"item_id": device["item_id"]}, response=[row])
    answer = run("health", {"subject": {"object_ref": ref}}, sentence=f"What's wrong with {device['label']}?").answer
    return ref, answer.refs_out.result_ref


def _state_of(compose, ref: str, result_ref: str) -> dict[str, Any]:
    [claim] = compose({"kind": "state", "subject": about(ref), "result_refs": [result_ref],
                       "row": {"object_ref": ref}})
    return passed(claim, "state")


def test_what_is_wrong_with_a_device_says_ngs_own_reason(run, fake_ng, put_object, compose):
    ref, result_ref = _health_of(run, fake_ng, put_object, {
        "item_id": "d-1", "label": "array-b", "status": "error",
        "note": "Drive 3 predicts a failure\nSSD wear 92 %\nInlet temperature 38 °C"})
    claim = _state_of(compose, ref, result_ref)
    assert claim["state"] == "error"
    assert "Drive 3 predicts a failure; SSD wear 92 %; Inlet temperature 38 °C" in claim["text"]


def test_a_state_ng_explains_with_nothing_says_so(run, fake_ng, put_object, compose):
    ref, result_ref = _health_of(run, fake_ng, put_object, {"item_id": "d-2", "label": "array-c", "status": "error"})
    claim = _state_of(compose, ref, result_ref)
    assert shown(state.NO_REASON_SAYS) in claim['text']


def test_an_ignored_device_says_why_ng_ignores_it(run, fake_ng, put_object, compose):
    ref, result_ref = _health_of(run, fake_ng, put_object, {
        "item_id": "d-3", "label": "array-d", "status": "ignored", "ignored": True,
        "ignore_reason": "being replaced", "note": "Drive 3 predicts a failure"})
    claim = _state_of(compose, ref, result_ref)
    assert claim["state"] == "ignored" and "being replaced" in claim["text"]


def test_an_ignored_device_is_ignored_whatever_status_its_row_carries(run, fake_ng, put_object, compose):
    ref, result_ref = _health_of(run, fake_ng, put_object, {
        "item_id": "d-5", "label": "array-e", "status": "error", "ignored": True, "ignore_reason": "being replaced"})
    claim = _state_of(compose, ref, result_ref)
    assert claim["state"] == "ignored" and "being replaced" in claim["text"]


def test_an_ok_device_without_a_note_gets_no_invented_reason(run, fake_ng, put_object, compose, ctx):
    ref, result_ref = _health_of(run, fake_ng, put_object, {"item_id": "d-4", "label": "array-a", "status": "ok"})
    claim = _state_of(compose, ref, result_ref)
    assert claim["text"] == (f"array-a health: ok (as of {moment(SAMPLE_NOW_MS - 60_000, ctx.timezone)}).")
    assert claim["detail"] is None


def test_an_active_alert_says_the_rule_that_fires_with_ngs_value(run, fake_ng, put_object, compose):
    ref = put_object("i-1", "app01")
    fake_ng.add("GET", "alerting/active", params={"item_ref": "i-1", **FIRST_PAGE}, response=active_answer(
        active_event("a-1", "major", fired("i-1", "app01", "2026-09-24T07:10:00.000Z"))))
    result_ref = run("alerts_active", {"subject": {"object_ref": ref}}).answer.refs_out.result_ref
    claim = _state_of(compose, ref, result_ref)
    assert "CPU utilization: value 97 %, limit 90 % (alert group VM CPU)" in claim["text"]


def _capacity(run, fake_ng, put_object, *, active: bool, data: dict[str, Any] | None, ids: tuple[str, ...] = ("p-1",),
              name: str = "array_total") -> tuple[list[str], str]:
    refs = [put_object(item_id, f"{name}{index or ''}", platform="3par", kind="pool")
            for index, item_id in enumerate(ids)]
    items = [{"item_id": item_id, "label": f"{name}{index or ''}", "parent": "array01", "data": data}
             for index, item_id in enumerate(ids) if data is not None]
    fake_ng.add("POST", "exporter/capacity", body={
        "format": "json", "include_analyzer_state": True, "uuids": list(ids),
        "subject": {"hw_type": "3par", "subsystem": "pool"}, "subsystem": "pool"},
        response={"analyzer_active": active, "items": items})
    subject = {"object_ref": refs[0]} if len(refs) == 1 else {"object_refs": refs}
    answer = run("capacity_forecast", {"subject": subject}).answer
    return refs, answer.refs_out.result_ref


NO_ANALYZER = ("NG has no capacity forecast for array_total: NG's capacity analyzer is not running, so it computes no "
               "forecast. Its capacity now, as NG last read it: Capacity total 100, Capacity used 70, Capacity free "
               "30.")
USED_NOW = {"capacity_total": 100, "capacity_used": 70, "capacity_free": 30}


def _never_nonsense(claim: dict[str, Any]) -> None:
    for word in ("cannot be said", "not empty", "malformed"):
        assert word not in claim["text"], claim["text"]


def test_an_absence_drafted_over_a_capacity_read_without_forecasts_is_said_as_its_forecast(run, fake_ng, put_object,
                                                                                           compose):
    [ref], result_ref = _capacity(run, fake_ng, put_object, active=False, data=dict(USED_NOW))
    [claim] = compose({"kind": "absence", "subject": about(ref), "result_refs": [result_ref]})
    passed(claim, "forecast")
    assert claim['is_prediction'] is True and claim['text'] == shown(NO_ANALYZER)
    _never_nonsense(claim)


def test_the_same_absence_naming_no_object_is_said_the_same_way(run, fake_ng, put_object, compose):
    _refs, result_ref = _capacity(run, fake_ng, put_object, active=False, data=dict(USED_NOW))
    [claim] = compose({"kind": "absence", "subject": ESTATE, "result_refs": [result_ref]})
    assert passed(claim, 'forecast')['text'] == shown(NO_ANALYZER)


def test_an_absence_over_real_forecasts_says_them_as_a_prediction(run, fake_ng, put_object, compose):
    [ref], result_ref = _capacity(run, fake_ng, put_object, active=True,
                                  data={**USED_NOW, "days_to_90%": 40, "days_to_100%": "365+"})
    [claim] = compose({"kind": "absence", "subject": about(ref), "result_refs": [result_ref]})
    text = passed(claim, "forecast")["text"]
    assert "40 days" in text and "90 %" in text and "more than 365 days" in text and "prediction" in text


def test_an_absence_over_two_objects_rows_is_one_forecast_each(run, fake_ng, put_object, compose):
    refs, result_ref = _capacity(run, fake_ng, put_object, active=False, data=dict(USED_NOW), ids=("p-1", "p-2"))
    claims = compose({"kind": "absence", "subject": ESTATE, "result_refs": [result_ref]})
    assert [passed(claim, "forecast")["subject"]["object_refs"] for claim in claims] == [[ref] for ref in refs]


def test_counterexample_a_read_that_returned_no_capacity_values_stays_an_absence(run, fake_ng, put_object, compose):
    [ref], result_ref = _capacity(run, fake_ng, put_object, active=True, data=None)
    [claim] = compose({"kind": "absence", "subject": about(ref), "result_refs": [result_ref]})
    assert passed(claim, "absence")["text"].startswith("XorMon has no capacity values for ")


def test_counterexample_an_object_the_read_came_back_without_stays_its_absence(run, fake_ng, put_object, compose):
    first = put_object("p-1", "array_total", platform="3par", kind="pool")
    second = put_object("p-2", "array_other", platform="3par", kind="pool")
    fake_ng.add("POST", "exporter/capacity", body={
        "format": "json", "include_analyzer_state": True, "uuids": ["p-1", "p-2"],
        "subject": {"hw_type": "3par", "subsystem": "pool"}, "subsystem": "pool"},
        response={"analyzer_active": False, "items": [{"item_id": "p-1", "label": "array_total", "parent": "a",
                                                       "data": dict(USED_NOW)}]})
    result_ref = run("capacity_forecast", {"subject": {"object_refs": [first, second]}}).answer.refs_out.result_ref
    [claim] = compose({"kind": "absence", "subject": about(second), "result_refs": [result_ref]})
    assert passed(claim, "absence")["subject"]["object_refs"] == [second]
    assert "array_other" in claim["text"]


def test_a_failed_draft_over_a_held_read_says_no_answer_was_made_and_what_can_be_asked(run, fake_ng, put_object,
                                                                                        compose):
    [ref], result_ref = _capacity(run, fake_ng, put_object, active=False, data=dict(USED_NOW))
    [claim] = compose({"kind": "none_passed", "subject": about(ref), "result_refs": [result_ref]})
    assert claim["kind"] == "unavailable" and not claim["verification"]["passed"]
    assert claim["reason_code"] == "internal_error"
    assert claim["text"].endswith("You can ask me to show the capacity forecast of array_total.")
    _never_nonsense(claim)
    assert "nothing" not in claim["text"] and "none passed" not in claim["text"]
