"""The state tools (alerts, health, logs, advisor, forecast) against recorded NG answers, door by door."""

from __future__ import annotations

import pytest

from pyxbotagent.core import schemas
from pyxbotagent.core.envelope import COUNT_ONLY_SAYS, EMPTY_MEANINGS
from pyxbotagent.core.errors import Refusal
from pyxbotagent.core.refs import (Freshness, GrainCount, Order, Recipe, Result, Selection, SelectionOrigin, Subject,
                             pending_data)
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog, tool_ctx
from pyxbotagent.tools import state
from pyxbotagent.tools.identity import ROW_KINDS
from pyxbotagent.tools.registry import REGISTRY, load_tool_modules

STATE_TOOLS = ("alerts_active", "alert_events", "alert_rules", "health", "logs", "advisor", "capacity_forecast")
TODAY = {"kind": "calendar", "calendar": "today"}
# the samples are held at 2026-09-24 08:00 UTC, 10:00 in Prague: today began at 22:00 UTC the day before
TODAY_FROM, TODAY_TO = "2026-09-23T22:00:00.000Z", "2026-09-24T08:00:00.000Z"
FIRST_PAGE = {"page": 1, "limit": state.ALERT_PAGE}


def active_event(rule_id, level, *items, metric="cpu_util"):
    return {"alerting_id": rule_id, "state": "active", "level": level,
            "metric": {"key": metric, "label": "CPU utilization", "unit": "%"}, "limit": 90,
            "triggered": max(item["triggered"] for item in items),
            "alerting_group": {"alerting_group_id": "g-1", "label": "VM CPU", "class": "virtualization",
                               "hw_type": "vmware", "subsystem": "vm", "disabled": False},
            "items": list(items)}


def fired(item_id, name, at, *, platform="vmware", kind="vm"):
    return {"item_id": item_id, "label": name, "hw_type": platform, "subsystem": kind, "overlimit": "97",
            "triggered": at}


def history_event(event_id, level, at, *items, hidden=0):
    return {"alerting_history_id": event_id, "triggered": at, "level": level,
            "metric": {"key": "cpu_util", "label": "CPU utilization", "unit": "%"}, "limit": 90, "targets": [],
            "alerting_group": {"alerting_group_id": "g-1", "label": "VM CPU", "alert_type": "metric"},
            "items": list(items), "items_count": len(items) + hidden, "items_dropped": hidden}


def active_answer(*events, as_of="2026-09-24T07:59:30.000Z"):
    return {"as_of": as_of, "state": "active", "activity_semantics": "product_repeat_window", "count": len(events),
            "page": 1, "limit": state.ALERT_PAGE, "events": list(events)}


def test_the_seven_tools_register_under_their_signatures():
    assert "state" in load_tool_modules()
    for name in STATE_TOOLS:
        assert name in REGISTRY and name in schemas.tool_names()


def test_no_empty_meaning_of_a_state_tool_reads_as_good_news():
    for key, (statement, does_not_mean) in EMPTY_MEANINGS.items():
        if key.split("/", 1)[0] not in STATE_TOOLS:
            continue
        said = statement.lower()
        assert does_not_mean, key
        for good_news in ("healthy", "no problem", "no error", "right-sized", "not filling"):
            assert good_news not in said, key


def test_what_fires_now_is_read_without_a_period_newest_first(run, fake_ng, stored):
    fake_ng.add("GET", "alerting/active", params=FIRST_PAGE, response=active_answer(
        active_event("a-1", "major", fired("i-1", "app01", "2026-09-24T07:50:00.000Z")),
        active_event("a-2", "critical", fired("i-2", "app02", "2026-09-24T07:55:00.000Z"),
                     fired("i-3", "app03", "2026-09-24T07:40:00.000Z"))))
    outcome = run("alerts_active", {}, sentence="What is firing right now?")
    assert outcome.ok, outcome.refusal
    answer = outcome.answer
    [(_method, _path, params)] = [one for one in fake_ng.requests
                                  if one[1] not in ("architecture/classes", "data_status")]
    assert "from" not in params and "to" not in params
    assert [row["name"] for row in answer.rows] == ["app02", "app01", "app03"]
    assert answer.page.order == state.ACTIVE_ORDER
    assert answer.extras["levels"] == {"critical": 1, "major": 1}
    assert answer.extras["read_at"] == SAMPLE_NOW_MS
    assert answer.empty is None
    assert all("item_id" not in row and row["object_ref"].startswith("o_") for row in answer.rows)
    assert len(answer.refs_out.object_refs) == 3
    result, data = stored(answer.refs_out.result_ref)
    assert [row["item_id"] for row in data["rows"]] == ["i-2", "i-1", "i-3"]
    assert data["rows"][0]["state"] == "active" and data["as_of"] is not None
    # as_of is kept beside the rows, not in them, since in a row it would read as when the alert began
    assert all("as_of" not in row for row in data["rows"])
    assert data["count"] == 2 and result.summary["count"] == 2
    assert result.window is None and result.complete


def test_right_now_sent_as_a_period_is_answered_and_any_other_period_points_to_events(fake_ng, store, ctx, clock):
    # calling the tool directly, bypassing the schema, to prove the tool itself refuses too
    tctx = tool_ctx(call=ctx, sentence="What is firing right now?", catalog=StaticCatalog(), clock=clock)
    fake_ng.add("GET", "alerting/active", params=FIRST_PAGE, response=active_answer())
    answer = state.alerts_active(tctx, store, fake_ng, {"period": {"kind": "latest"}})
    asked = len(fake_ng.requests)
    # the alert door, and NG's data status beside it
    assert answer.rows == [] and answer.empty is not None and asked == 2
    with pytest.raises(Refusal) as refused:
        state.alerts_active(tctx, store, fake_ng, {"period": {"kind": "calendar", "calendar": "today"}})
    assert refused.value.code == "unsupported" and "alert history" in refused.value.message
    assert "alert_events" not in refused.value.message and "alert_events" in refused.value.detail["next_step"]
    assert len(fake_ng.requests) == asked


def test_nothing_firing_for_one_object_is_not_healthy(run, fake_ng, put_object):
    ref = put_object("i-1", "app01")
    fake_ng.add("GET", "alerting/active", params={"item_ref": "i-1", **FIRST_PAGE}, response=active_answer())
    outcome = run("alerts_active", {"subject": {"object_ref": ref}})
    answer = outcome.answer
    assert answer.rows == [] and answer.empty is not None
    assert answer.empty.statement == EMPTY_MEANINGS["alerts_active"][0]
    assert "healthy" in answer.empty.does_not_mean and "no problems" in answer.empty.does_not_mean


def test_several_objects_are_read_by_their_grain_and_the_others_dropped(run, fake_ng, put_object):
    first, second = put_object("i-1", "app01"), put_object("i-2", "app02")
    fake_ng.add("GET", "alerting/active", params={"hw_type": "vmware", "subsystem": "vm", **FIRST_PAGE},
                response=active_answer(active_event("a-1", "major", fired("i-1", "app01", "2026-09-24T07:50:00Z"),
                                                    fired("i-9", "db09", "2026-09-24T07:51:00Z"))))
    answer = run("alerts_active", {"subject": {"object_refs": [first, second]}}).answer
    assert [row["object_ref"] for row in answer.rows] == [first]
    assert answer.extras["objects_without_active_alerts"] == [f"{second} (app02)"]
    assert answer.refs_out.object_refs == []


def test_events_of_today_are_read_over_calendar_bounds(run, fake_ng):
    fake_ng.add("GET", "alerting/events", params={"from": TODAY_FROM, "to": TODAY_TO, **FIRST_PAGE}, response={
        "from": TODAY_FROM, "to": TODAY_TO, "count": 2, "page": 1, "limit": state.ALERT_PAGE,
        "events": [history_event("e-2", "critical", "2026-09-24T07:00:00.000Z", fired("i-2", "app02", None)),
                   history_event("e-1", "major", "2026-09-24T06:00:00.000Z", fired("i-1", "app01", None),
                                 hidden=2)]})
    answer = run("alert_events", {"period": TODAY}, sentence="Which alerts fired today?").answer
    assert answer.window.kind == "calendar" and answer.window.label == "today so far"
    assert answer.page.order == state.ALERT_ORDERS["newest_first"]
    assert [row["event_id"] for row in answer.rows] == ["e-2", "e-1"]
    assert answer.extras == {"count": 2, "count_only": False, "levels": {"critical": 1, "major": 1}}
    assert answer.coverage.items_dropped.acl == 2


def test_a_calendar_word_answered_over_a_rolling_period_is_refused_before_ng(run, fake_ng):
    outcome = run("alert_events", {"period": {"kind": "rolling", "rolling": "lastDay"}},
                  sentence="How many alerts did we have today?")
    assert outcome.refusal_code == "period_mismatch"
    assert fake_ng.requests == []


def test_a_count_alone_reads_no_rows_and_a_zero_says_what_it_does_not_mean(run, fake_ng):
    fake_ng.add("GET", "alerting/events", params={"from": TODAY_FROM, "to": TODAY_TO, "count": True},
                response={"from": TODAY_FROM, "to": TODAY_TO, "count": 0})
    answer = run("alert_events", {"period": TODAY, "count_only": True}).answer
    assert answer.page.count_only and answer.page.shows == COUNT_ONLY_SAYS and answer.rows == []
    assert answer.extras["count"] == 0 and answer.extras["count_only"] is True
    assert answer.empty is not None
    assert answer.empty.statement == EMPTY_MEANINGS["alert_events"][0]
    assert {"healthy", "no problems"} <= set(answer.empty.does_not_mean)


def test_a_count_over_several_platforms_counts_each_event_once(run, estate, fake_ng):
    estate.architecture()
    shared = history_event("e-1", "major", "2026-09-24T07:00:00.000Z", fired("i-1", "app01", None),
                           fired("h-1", "hv01", None, platform="hyperv"))
    for platform in ("vmware", "hyperv"):
        fake_ng.add("GET", "alerting/events",
                    params={"from": TODAY_FROM, "to": TODAY_TO, "subsystem": "vm", "hw_type": platform, **FIRST_PAGE},
                    response={"from": TODAY_FROM, "to": TODAY_TO, "count": 1, "events": [shared]})
    answer = run("alert_events", {"period": TODAY, "count_only": True,
                                  "subject": {"scope": {"kind": "vm", "platforms": ["vmware", "hyperv"]}}}).answer
    assert answer.extras["count"] == 1 and answer.rows == [] and answer.page.count_only
    assert [one.platform for one in answer.coverage.platforms] == ["vmware", "hyperv"]


def test_the_oldest_are_read_from_the_oldest_end(run, fake_ng, monkeypatch):
    monkeypatch.setattr(state, "ALERT_PAGE", 2)
    monkeypatch.setattr(state, "MAX_ALERT_PAGES", 2)
    window = {"from": TODAY_FROM, "to": TODAY_TO, "limit": 2}

    def page(number, *events):
        return {"from": TODAY_FROM, "to": TODAY_TO, "count": 7, "page": number, "limit": 2, "events": list(events)}

    def event(number):
        return history_event(f"e-{number}", "warning", f"2026-09-24T0{number}:00:00.000Z",
                             fired("i-1", "app01", None))

    fake_ng.add("GET", "alerting/events", params={**window, "page": 1}, response=page(1, event(7), event(6)))
    fake_ng.add("GET", "alerting/events", params={**window, "page": 3}, response=page(3, event(3), event(2)))
    fake_ng.add("GET", "alerting/events", params={**window, "page": 4}, response=page(4, event(1)))
    answer = run("alert_events", {"period": TODAY, "order": "oldest_first"}).answer
    assert [params["page"] for _m, path, params in fake_ng.requests if path == "alerting/events"] == [1, 3, 4]
    assert [row["event_id"] for row in answer.rows] == ["e-1", "e-2", "e-3"]
    assert answer.page.order == state.ALERT_ORDERS["oldest_first"]
    assert "not all there is" in answer.page.shows and "oldest 3" in answer.page.note
    assert answer.extras["count"] == 7


def test_right_now_on_events_points_to_what_fires_now(run, fake_ng):
    outcome = run("alert_events", {"period": {"kind": "latest"}})
    assert outcome.refusal_code == "unsupported" and "alerts_active" not in outcome.refusal.message
    assert "alerts_active" in outcome.refusal.detail["next_step"]
    assert fake_ng.requests == []


GROUPS = {"message": "Alerting configurations fetched successfully", "data": [
    {"alerting_group_id": "g-1", "label": "VM CPU", "alertType": "metric", "class": "virtualization",
     "hw_type": "vmware", "subsystem": "vm", "disabled": False, "alerts": [{"alerting_id": "a-1"}, {"alerting_id": "a-2"}]},
    {"alerting_group_id": "g-2", "label": "Pool space", "alertType": "metric", "class": "storage", "hw_type": "3par",
     "subsystem": "pool", "disabled": True, "alerts": []},
]}


def test_alert_groups_and_the_rules_of_one_group(run, fake_ng):
    fake_ng.add("GET", "alerting/groups", response=GROUPS)
    listing = run("alert_rules", {}).answer
    assert [row["name"] for row in listing.rows] == ["VM CPU", "Pool space"]
    assert listing.extras == {"groups": 2, "rules": 2}
    assert any("not that anything fired" in note for note in listing.notes)

    fake_ng.add("GET", "alerting/alerts/g-1", response={"message": "Alerts fetched successfully", "data": [
        {"alerting_id": "a-1", "metric": "cpu_util", "limit": 90, "level": "major", "limitGreaterThan": True},
        {"alerting_id": "a-2", "metric": "mem_used", "limit": 10, "level": "warning", "limitGreaterThan": False}]})
    rules = run("alert_rules", {"group": "vm  cpu"}).answer
    assert [row["name"] for row in rules.rows] == ["cpu_util above 90", "mem_used below 10"]
    assert rules.extras == {"groups": 1, "rules": 2}

    unknown = run("alert_rules", {"group": "Disk latency"})
    assert unknown.refusal_code == "unknown_item"
    assert unknown.refusal.detail["groups"] == ["VM CPU", "Pool space"]


def status_row(item_id, name, status, *, platform="vmware", kind="vcenter", updated=SAMPLE_NOW_MS - 60_000,
               connection="ok", data="ok", note="", ignored=False, ignore_reason=None, parent="conn-1"):
    """One row of NG's status page as api/public/v1/global_status answers it."""
    return {"item_id": item_id, "label": name, "hw_type": platform, "hw_type_label": platform.upper(),
            "class": "Virtualization", "subsystem": kind, "status": status, "updatedAt": updated,
            "connection_status": connection, "data_status": data, "connection_updated_at": updated,
            "data_updated_at": updated, "note": note, "ignored": ignored, "ignore_reason": ignore_reason,
            "parent": parent, "url": f"/api/menu/v1/page/{platform}/health-status"}


def device(item_id, name, status, *, updated=SAMPLE_NOW_MS - 60_000, kind="vcenter"):
    return status_row(item_id, name, status, updated=updated, kind=kind)


def test_a_health_state_comes_only_from_the_exact_objects_row(run, fake_ng, put_object, stored):
    first, second = put_object("d-1", "vc01", kind="host"), put_object("d-2", "vc02", kind="host")
    # d-7 wears the second object's name but is a different device, so it says nothing about it
    fake_ng.add("GET", "global_status", params={"hw_type": "vmware"}, response=[
        device("d-1", "vc01", "ok", updated=None), device("d-7", "vc02", "error")])
    answer = run("health", {"subject": {"object_refs": [first, second]}}).answer
    assert [(row["object_ref"], row["state"]) for row in answer.rows] == [(first, "ok")]
    assert answer.missing_ids == ["d-2"]
    assert answer.extras["by_status"] == {"ok": 1}
    assert any("vc02" in note and "cannot be determined" in note for note in answer.notes)
    assert any("no time" in note for note in answer.notes)
    _result, data = stored(answer.refs_out.result_ref)
    assert data["rows"][0]["as_of"] is None


@pytest.mark.parametrize(("item_id", "name", "platform", "kind"), [
    ("i-1", "app01", "vmware", "vm"), ("fgt-2_device", "gw-2", "fortigate", "device")])
def test_no_health_row_for_an_object_cannot_be_read_as_healthy(run, fake_ng, put_object, item_id, name, platform,
                                                               kind):
    ref = put_object(item_id, name, platform=platform, kind=kind)
    fake_ng.add("GET", "global_status", params={"item_id": item_id}, response=[])
    answer = run("health", {"subject": {"object_ref": ref}}).answer
    assert answer.rows == [] and answer.missing_ids == [item_id]
    assert "cannot be determined" in answer.empty.statement
    assert {"healthy", "no problems"} <= set(answer.empty.does_not_mean)


@pytest.mark.parametrize(("platform", "asked", "sibling", "state_word", "note"), [
    # a gateway and the switch it manages share one connection
    ("fortigate", "fgt-1_device", "fgt-1_managedswitch_S124", "error", "Sensor alarms: 1"),
    # one backup connection holds two servers
    ("veeam", "vbr-conn_1", "vbr-conn_3", "warning", "Repository almost full"),
])
def test_an_asked_device_behind_a_shared_connection_gets_its_own_row(run, fake_ng, put_object, stored, platform,
                                                                    asked, sibling, state_word, note):
    ref = put_object(asked, "gw-a", platform=platform, kind="device")
    fake_ng.add("GET", "global_status", params={"item_id": asked}, response=[
        status_row(sibling, "sw-b", "ok", platform=platform, kind="device"),
        status_row(asked, "gw-a", state_word, platform=platform, kind="device", note=note)])
    answer = run("health", {"subject": {"object_ref": ref}}).answer
    assert [(row["object_ref"], row["state"], row["reason"]) for row in answer.rows] == [(ref, state_word, note)]
    assert answer.missing_ids == [] and answer.empty is None
    _result, data = stored(answer.refs_out.result_ref)
    assert [row["item_id"] for row in data["rows"]] == [asked]


def test_a_device_the_status_page_shows_without_a_connection_is_read(run, fake_ng, store, ctx):
    fake_ng.add("GET", "global_status", response=[
        status_row("7d1453c6", "backup-x", "warning", platform="commvault", kind="device", parent="",
                   note="2 component(s) in error state"),
        status_row("conn-9_device", "gw-9", "error", platform="fortigate", kind="device", parent=None)])
    answer = run("health", {}).answer
    assert [(row["name"], row["state"]) for row in answer.rows] == [("gw-9", "error"), ("backup-x", "warning")]
    # the refs point at the status items themselves, so their links and stored rows open
    made = {store.get_object_ref(ctx, one.ref).item_id for one in answer.refs_out.object_refs}
    assert made == {"7d1453c6", "conn-9_device"}


@pytest.mark.parametrize(("severity", "kept"), [("error", ["d-1"]), ("ignored", ["d-4"]), ("ok", ["d-3"])])
def test_severity_keeps_that_health_state_from_one_read(run, fake_ng, severity, kept):
    fake_ng.add("GET", "global_status", response=[
        ng_health_row("d-1", "array-a", "error"), ng_health_row("d-2", "array-b", "warning"),
        ng_health_row("d-3", "array-c", "ok"),
        ng_health_row("d-4", "array-d", "error", ignored=True, ignore_reason="being replaced"),
        ng_health_row("d-5", "array-e", "undefined")])
    answer = run("health", {"severity": severity}).answer
    assert [row["name"] for row in answer.rows] == [{"d-1": "array-a", "d-3": "array-c", "d-4": "array-d"}[one]
                                                    for one in kept]
    assert answer.extras["by_status"] == {severity: 1}
    assert answer.summary["rows_in_other_states"] == 4
    # one read of every state, no read per state
    assert [path for _method, path, _payload in fake_ng.requests
            if path.startswith(("global_status", "health_status"))] == ["global_status"]


def test_an_asked_device_in_another_state_is_not_said_to_have_no_row(run, fake_ng, put_object):
    first, second = put_object("d-1", "vc01", kind="host"), put_object("d-2", "vc02", kind="host")
    fake_ng.add("GET", "global_status", params={"hw_type": "vmware"}, response=[
        device("d-1", "vc01", "ok", kind="host"), device("d-2", "vc02", "warning", kind="host")])
    answer = run("health", {"subject": {"object_refs": [first, second]}, "severity": "error"}).answer
    assert answer.rows == [] and answer.missing_ids == []
    assert "another health state" in answer.empty.statement and "cannot be determined" not in answer.empty.statement
    assert any("vc01" in note and "vc02" in note and "another health state" in note for note in answer.notes)


@pytest.mark.parametrize(("health_word", "connection", "data", "note"), [
    ("unknown", "ok", "error", "no available stats: error"),
    ("unknown", "error", "ok", "Connection refused"),
])
def test_connection_and_data_states_are_in_every_row_and_counted(run, fake_ng, stored, health_word, connection,
                                                                 data, note):
    fake_ng.add("GET", "global_status", response=[
        ng_health_row("d-1", "array-a", "ok"),
        ng_health_row("d-2", "sy", health_word, connection=connection, data=data, note=note)])
    answer = run("health", {}).answer
    row = next(one for one in answer.rows if one["name"] == "sy")
    assert (row["state"], row["connection_state"], row["data_state"]) == (health_word, connection, data)
    assert row["reason"] == note
    assert answer.summary["by_status"] == {"ok": 1, health_word: 1}
    assert answer.summary["by_connection"] == _counted_states(["ok", connection])
    assert answer.summary["by_data"] == _counted_states(["ok", data])
    result, _data = stored(answer.refs_out.result_ref)
    columns = {column.key: column for column in result.columns}
    assert columns["connection_state"].label == "Connection" and columns["data_state"].label == "Data"
    assert columns["connection_state"].palette == columns["data_state"].palette == "health"


def _counted_states(words):
    out = {}
    for word in words:
        out[word] = out.get(word, 0) + 1
    return out


def test_rows_come_worst_first_and_newest_first_within_a_state(run, fake_ng):
    old, new = SAMPLE_NOW_MS - 3_600_000, SAMPLE_NOW_MS - 60_000
    fake_ng.add("GET", "global_status", response=[
        ng_health_row("d-1", "ok-new", "ok", updated=new), ng_health_row("d-2", "none", "undefined", updated=None),
        ng_health_row("d-3", "warn-old", "warning", updated=old),
        ng_health_row("d-4", "error-old", "error", updated=old),
        ng_health_row("d-5", "warn-new", "warning", updated=new), ng_health_row("d-6", "unknown", "unknown"),
        ng_health_row("d-7", "ignored", "ignored", ignored=True), ng_health_row("d-8", "test", "test")])
    answer = run("health", {}).answer
    assert [row["name"] for row in answer.rows] == ["error-old", "warn-new", "warn-old", "unknown", "ok-new",
                                                    "ignored", "test", "none"]
    assert answer.page.order == state.HEALTH_ORDER and "worst" in state.HEALTH_ORDER


@pytest.mark.parametrize("missing_word", ["undefined", None])
def test_no_health_state_from_ng_is_never_a_state_or_ok(run, fake_ng, stored, missing_word):
    fake_ng.add("GET", "global_status", response=[
        status_row("vbr-conn_3", "vbr-b", missing_word, platform="veeam", kind="device"),
        ng_health_row("d-9", "array-z", missing_word, data="error", note="no available stats: error")])
    answer = run("health", {}).answer
    assert [row["state"] for row in answer.rows] == [None, None]
    assert answer.extras["by_status"] == {"(none)": 2}
    assert any("no health state" in note and "not ok" in note for note in answer.notes)
    _result, data = stored(answer.refs_out.result_ref)
    detail = {row["name"]: row["detail"] for row in data["rows"]}
    assert detail == {"vbr-b": state.NO_HEALTH_SAYS, "array-z": f"{state.NO_HEALTH_SAYS}; no available stats: error"}
    # asked for ok, a device without a health state is not among them
    fake_ng.add("GET", "global_status", response=[status_row("vbr-conn_3", "vbr-b", missing_word)])
    assert run("health", {"severity": "ok"}).answer.rows == []


def test_an_unknown_severity_is_refused_with_the_known_ones(run, fake_ng):
    # critical is NG's own name for error (XBOT-020), so another word stands for an unknown one
    outcome = run("health", {"severity": "major"})
    assert outcome.refusal_code == "unknown_scope_value"
    assert outcome.refusal.detail["severities"] == list(state.HEALTH_STATES)
    assert fake_ng.requests == []


def test_a_scope_is_checked_before_any_door_is_asked(run, estate):
    estate.architecture()
    outcome = run("health", {"subject": {"scope": {"kind": "vm", "platform": "3par"}}})
    assert outcome.refusal_code == "unknown_scope_value"
    assert not estate.asked("global_status")


def test_advice_is_never_a_change_made(run, fake_ng, put_object, stored):
    first, second = put_object("i-1", "app01"), put_object("i-2", "app02")
    fake_ng.add("POST", "advisor", body={"hw_type": "vmware", "kind": "vm", "window": "week",
                                        "item_ids": ["i-1", "i-2"]},
                response={"hw_type": "vmware", "kind": "vm", "window": "week", "savings": None, "items": [
                    {"item_id": "i-1", "label": "app01", "parent": "cluster-a", "score": 40,
                     "cpu": {"current": 8, "advice": 4, "diff": -4, "status": "decrease", "reason": "low use"},
                     "memory": None}]})
    answer = run("advisor", {"subject": {"object_refs": [first, second]}}).answer
    assert answer.extras == {"advised": 1, "of_total": 2, "applied": False, "advisor_window": "week"}
    assert answer.rows[0]["applied"] is False and answer.rows[0]["object_ref"] == first
    assert answer.missing_ids == ["i-2"]
    assert any("nothing was changed" in note for note in answer.notes)
    _result, data = stored(answer.refs_out.result_ref)
    assert data["applied"] is False and all(row["applied"] is False for row in data["rows"])


def test_advice_for_a_kind_the_advisor_does_not_know_is_refused(run, fake_ng, put_object):
    ref = put_object("h-1", "esx01", kind="host")
    outcome = run("advisor", {"subject": {"object_ref": ref}})
    assert outcome.refusal_code == "unsupported"
    assert outcome.refusal.detail["advisor_kinds"] == list(state.ADVISOR_KINDS)
    assert fake_ng.requests == []


def test_a_forecast_is_a_prediction_with_its_horizon_and_no_invented_time(run, estate, fake_ng, stored):
    estate.architecture()
    fake_ng.add("POST", "exporter/capacity", body={
        "format": "json", "include_analyzer_state": True, "subject": {"subsystem": "pool", "hw_type": "3par"},
        "subsystem": "pool"}, response={"analyzer_active": True, "items": [
            {"item_id": "p-1", "label": "pool01", "parent": "array01",
             "data": {"capacity_total": 100, "capacity_used": 70, "days_to_90%": 40, "days_to_100%": "365+"}},
            {"item_id": "p-2", "label": "pool02", "parent": "array01",
             "data": {"capacity_total": None, "days_to_90%": None, "days_to_100%": None, "days_reason": "no_total"}}]})
    answer = run("capacity_forecast", {"subject": {"scope": {"kind": "pool", "platform": "3par"}}}).answer
    assert answer.extras["computed_at"] is None and answer.extras["is_prediction"] is True
    assert answer.summary["with_forecast"] == 1 and answer.summary["horizon"] == state.FORECAST_HORIZON
    assert any("prediction, not a measurement" in note for note in answer.notes)
    assert [row["days_to_100"] for row in answer.rows] == ["365+", None]
    assert answer.rows[1]["days_reason"] == "no_total"
    _result, data = stored(answer.refs_out.result_ref)
    assert all(row["is_prediction"] is True and row["computed_at"] is None for row in data["rows"])


def test_rows_read_while_the_analyzer_is_off_say_that_is_why_they_have_no_forecast(run, estate, fake_ng):
    estate.architecture()
    fake_ng.add("POST", "exporter/capacity", body={
        "format": "json", "include_analyzer_state": True, "subject": {"subsystem": "pool", "hw_type": "3par"},
        "subsystem": "pool"}, response={"analyzer_active": False, "items": [
            {"item_id": "p-1", "label": "pool01", "parent": "array01",
             "data": {"capacity_total": 100, "capacity_used": 70, "capacity_free": 30}},
            {"item_id": "p-2", "label": "pool02", "parent": "array01",
             "data": {"capacity_total": None, "days_reason": "no_total"}}]})
    answer = run("capacity_forecast", {"subject": {"scope": {"kind": "pool", "platform": "3par"}}}).answer
    # NG's own reason stands; a row NG gave none for says the analyzer is off
    assert [row["days_reason"] for row in answer.rows] == ["analyzer_inactive", "no_total"]
    assert answer.summary["without_forecast_by_reason"] == {"analyzer_inactive": 1, "no_total": 1}
    assert any("analyzer is not running" in note for note in answer.notes)


def test_counterexample_an_active_analyzer_never_says_it_is_off(run, estate, fake_ng):
    estate.architecture()
    fake_ng.add("POST", "exporter/capacity", body={
        "format": "json", "include_analyzer_state": True, "subject": {"subsystem": "pool", "hw_type": "3par"},
        "subsystem": "pool"}, response={"analyzer_active": True, "items": [
            {"item_id": "p-1", "label": "pool01", "parent": "array01", "data": {"capacity_total": 100}}]})
    answer = run("capacity_forecast", {"subject": {"scope": {"kind": "pool", "platform": "3par"}}}).answer
    assert answer.rows[0]["days_reason"] is None


def test_a_forecast_of_the_whole_estate_at_once_is_not_asked(run, fake_ng):
    outcome = run("capacity_forecast", {})
    assert outcome.refusal_code == "malformed_request"
    assert fake_ng.requests == []


def test_no_log_line_is_not_no_errors_and_ngs_reason_rides_along(run, fake_ng, put_object):
    ref = put_object("i-1", "app01")
    yesterday = {"kind": "calendar", "calendar": "yesterday"}
    start, end = (SAMPLE_NOW_MS - 10 * 3_600_000 - 86_400_000) // 1000, (SAMPLE_NOW_MS - 10 * 3_600_000) // 1000
    fake_ng.add("POST", "logs", body={"start": start, "end": end, "item_ids": ["i-1"]},
                response={"items": [], "reason": "os_agent_not_present"})
    answer = run("logs", {"subject": {"object_ref": ref}, "period": yesterday}, sentence="errors yesterday?").answer
    assert answer.window.label == "yesterday, midnight to midnight"
    assert answer.extras == {"count": 0, "by_severity": {}}
    assert answer.empty.source == "backend" and "no OS agent" in answer.empty.reason
    assert "no errors" in answer.empty.does_not_mean


def test_log_lines_come_newest_first_and_a_calendar_word_is_kept(run, fake_ng, put_object):
    ref = put_object("i-1", "app01")
    refused = run("logs", {"subject": {"object_ref": ref}, "period": {"kind": "rolling", "rolling": "lastDay"}},
                  sentence="any errors in the log today?")
    assert refused.refusal_code == "period_mismatch"
    start = (SAMPLE_NOW_MS - 10 * 3_600_000) // 1000
    fake_ng.add("POST", "logs", body={"start": start, "end": SAMPLE_NOW_MS // 1000, "item_ids": ["i-1"],
                                      "severity": "err"}, response={"items": [
        {"log_id": 1, "time": "2026-09-24T05:00:00.000Z", "message": "disk slow", "severity": "err", "label": "app01"},
        {"log_id": 2, "time": "2026-09-24T07:00:00.000Z", "message": "disk gone", "severity": "err", "label": "app01"}]})
    answer = run("logs", {"subject": {"object_ref": ref}, "period": TODAY, "severity": "err"},
                 sentence="any errors in the log today?").answer
    assert [row["message"] for row in answer.rows] == ["disk gone", "disk slow"]
    assert answer.page.order == state.LOGS_ORDER and answer.extras["count"] == 2


def ng_health_row(item_id, name, status, *, note="", ignored=False, ignore_reason=None,
                  updated=SAMPLE_NOW_MS - 60_000, kind="storage", connection="ok", data="ok"):
    return status_row(item_id, name, status, platform="3par", kind=kind, updated=updated, note=note,
                      ignored=ignored, ignore_reason=ignore_reason, connection=connection, data=data)


def test_a_health_row_keeps_ngs_own_reason_for_its_state(run, fake_ng, stored):
    fake_ng.add("GET", "global_status", response=[
        ng_health_row("d-1", "array-a", "ok"),
        ng_health_row("d-2", "array-b", "error", note="Drive 3 predicts a failure\nFan 2 is slow\n"),
        ng_health_row("d-3", "array-c", "error"),
        ng_health_row("d-4", "array-d", "ignored", ignored=True, ignore_reason="being replaced")])
    answer = run("health", {}, sentence="What's wrong with the arrays?").answer
    by_name = {row["name"]: row for row in answer.rows}
    assert by_name["array-b"]["reason"] == "Drive 3 predicts a failure; Fan 2 is slow"
    assert by_name["array-b"]["reason_from"] == "NG's reason on its status page"
    assert by_name["array-d"]["reason"] == "being replaced"
    assert by_name["array-d"]["reason_from"] == "NG's reason for ignoring it"
    assert by_name["array-c"]["reason"] is None and by_name["array-a"]["reason"] is None
    assert all("detail" not in row for row in answer.rows)
    assert answer.summary["rows_with_ng_reason"] == 2
    result, data = stored(answer.refs_out.result_ref)
    detail = {row["name"]: row["detail"] for row in data["rows"]}
    assert detail == {"array-a": None, "array-b": "Drive 3 predicts a failure; Fan 2 is slow",
                      "array-c": state.NO_REASON_SAYS, "array-d": "being replaced"}
    assert "reason" in [column.key for column in result.columns]


def test_what_fires_now_and_the_health_status_say_they_are_two_sources(run, fake_ng):
    fake_ng.add("GET", "alerting/active", params=FIRST_PAGE, response=active_answer())
    fake_ng.add("GET", "global_status", response=[ng_health_row("d-2", "array-b", "error")])
    firing = run("alerts_active", {}, sentence="Which items are in error right now?").answer
    health = run("health", {}, sentence="Which items are in error right now?").answer
    assert firing.rows == [] and [row["state"] for row in health.rows] == ["error"]
    assert firing.summary["source"] == state.ALERTS_SOURCE and "health" in firing.summary["source"]
    assert health.summary["source"] == state.HEALTH_SOURCE and "alerts_active" in health.summary["source"]


def test_alert_rows_name_the_rule_they_fired_under(run, fake_ng, stored):
    other = history_event("e-3", "warning", "2026-09-24T05:00:00.000Z", fired("i-2", "app02", None))
    other["metric"] = {"key": "io_rate"}  # a metric with no label from NG
    other["limit"] = 1
    other["alerting_group"] = {"alerting_group_id": "g-2", "label": "IO", "alert_type": "metric"}
    fake_ng.add("GET", "alerting/events", params={"from": TODAY_FROM, "to": TODAY_TO, **FIRST_PAGE}, response={
        "from": TODAY_FROM, "to": TODAY_TO, "count": 3, "events": [
            history_event("e-2", "major", "2026-09-24T07:00:00.000Z", fired("i-1", "app01", None)),
            history_event("e-1", "major", "2026-09-24T06:00:00.000Z", fired("i-1", "app01", None)), other]})
    answer = run("alert_events", {"period": TODAY}, sentence="Which alerts fired today?").answer
    assert [row["rule"] for row in answer.rows] == ["cpu_util at 90", "cpu_util at 90", "io_rate at 1"]
    assert answer.summary["rules"] == [
        {"rule": "cpu_util at 90", "group": "VM CPU", "metric": "CPU utilization", "level": "major", "events": 2},
        {"rule": "io_rate at 1", "group": "IO", "metric": "io_rate", "level": "warning", "events": 1}]
    assert answer.summary["rules_total"] == 2 and answer.summary["rules_over"] == "every event of the window"
    assert answer.summary["source"] == state.EVENTS_SOURCE
    result, data = stored(answer.refs_out.result_ref)
    metric_column = next(column for column in result.columns if column.label == "Metric")
    assert [row[metric_column.key] for row in data["rows"]] == ["CPU utilization", "CPU utilization", "io_rate"]


def test_the_rule_of_a_fired_alert_reads_the_way_alert_rules_names_it(run, fake_ng):
    fake_ng.add("GET", "alerting/groups", response=GROUPS)
    fake_ng.add("GET", "alerting/alerts/g-1", response={"data": [
        {"alerting_id": "a-1", "metric": "cpu_util", "limit": 90, "level": "major"}]})
    fake_ng.add("GET", "alerting/active", params=FIRST_PAGE, response=active_answer(
        active_event("a-1", "major", fired("i-1", "app01", "2026-09-24T07:50:00.000Z"))))
    [configured] = run("alert_rules", {"group": "VM CPU"}).answer.rows
    [firing] = run("alerts_active", {}).answer.rows
    assert firing["rule"] == configured["name"] == "cpu_util at 90"
    assert firing["group"] == configured["group"] == "VM CPU"


def test_every_state_result_says_what_its_rows_are(run, fake_ng, put_object, stored):
    ref = put_object("i-1", "app01")
    fake_ng.add("GET", "alerting/active", params=FIRST_PAGE, response=active_answer())
    fake_ng.add("GET", "alerting/events", params={"from": TODAY_FROM, "to": TODAY_TO, **FIRST_PAGE},
                response={"from": TODAY_FROM, "to": TODAY_TO, "count": 0, "events": []})
    fake_ng.add("GET", "alerting/groups", response=GROUPS)
    fake_ng.add("GET", "alerting/alerts/g-1", response={"data": []})
    fake_ng.add("GET", "global_status", response=[])
    start = (SAMPLE_NOW_MS - 10 * 3_600_000) // 1000
    fake_ng.add("POST", "logs", body={"start": start, "end": SAMPLE_NOW_MS // 1000, "item_ids": ["i-1"]},
                response={"items": []})
    fake_ng.add("POST", "advisor", body={"hw_type": "vmware", "kind": "vm", "window": "week", "item_ids": ["i-1"]},
                response={"items": []})
    fake_ng.add("POST", "exporter/capacity", body={
        "format": "json", "include_analyzer_state": True, "uuids": ["i-1"],
        "subject": {"hw_type": "vmware", "subsystem": "vm"}, "subsystem": "vm"}, response={"items": []})
    calls = {
        "alert": ("alerts_active", {}), "event": ("alert_events", {"period": TODAY}),
        "group": ("alert_rules", {}), "rule": ("alert_rules", {"group": "VM CPU"}), "health": ("health", {}),
        "log_line": ("logs", {"subject": {"object_ref": ref}, "period": TODAY}),
        "advice": ("advisor", {"subject": {"object_ref": ref}}),
        "forecast": ("capacity_forecast", {"subject": {"object_ref": ref}}),
    }
    for kind, (name, args) in calls.items():
        outcome = run(name, args, sentence="today")
        assert outcome.ok, (name, outcome.refusal)
        answer = outcome.answer
        assert answer.summary["row_kind"] == kind and kind in ROW_KINDS, name
        assert answer.summary["rows_are"], name
        result, _data = stored(answer.refs_out.result_ref)
        assert result.summary["row_kind"] == kind, name


def _all_vmware_vms(run, estate, fake_ng, ids):
    estate.architecture()
    fake_ng.add("POST", "architecture/items",
                body={"subject": {"subsystem": "vm", "hw_type": "vmware"}, "page": 1, "limit": 1000},
                response={"count": len(ids), "page": 1, "limit": 1000,
                          "items": [{"item_id": one, "label": f"vm-{one}", "hw_type": "vmware", "subsystem": "vm",
                                     "parent": "esx-a"} for one in ids]})
    listed = run("list_objects", {"scope": {"platform": "vmware", "kind": "vm"}})
    assert listed.ok, listed.refusal
    return listed.answer.refs_out.selection_ref


def _advice(item_id):
    return {"item_id": item_id, "label": f"vm-{item_id}", "parent": "esx-a", "score": 40,
            "cpu": {"current": 8, "advice": 4, "diff": -4, "status": "decrease", "reason": "low use"}, "memory": None}


def test_a_listed_kind_is_read_as_that_kind_not_as_its_ids(run, estate, fake_ng):
    ids = ["i-1", "i-2", "i-3"]
    selection = _all_vmware_vms(run, estate, fake_ng, ids)
    # i-9 is returned by NG but was added after the listing, so it is not one of the set
    fake_ng.add("POST", "advisor", body={"hw_type": "vmware", "kind": "vm", "window": "week"},
                response={"hw_type": "vmware", "kind": "vm", "window": "week", "savings": None,
                          "items": [_advice("i-1"), _advice("i-2"), _advice("i-9")]})
    advice = run("advisor", {"subject": {"selection_ref": selection}}).answer
    assert [row["name"] for row in advice.rows] == ["vm-i-1", "vm-i-2"]
    assert advice.missing_ids == ["i-3"]
    assert any("1 more object" in note and "it is left out" in note for note in advice.notes)
    assert advice.summary["set_read_as"] == {"scope": {"kind": "vm", "platforms": ["vmware"]}}

    start = (SAMPLE_NOW_MS - 10 * 3_600_000) // 1000
    fake_ng.add("POST", "logs", body={"start": start, "end": SAMPLE_NOW_MS // 1000,
                                      "subject": {"subsystem": "vm", "hw_type": "vmware"}}, response={"items": []})
    lines = run("logs", {"subject": {"selection_ref": selection}, "period": TODAY}, sentence="errors today?")
    assert lines.ok, lines.refusal

    fake_ng.add("POST", "exporter/capacity", body={
        "format": "json", "include_analyzer_state": True, "subject": {"hw_type": "vmware", "subsystem": "vm"},
        "subsystem": "vm"}, response={"analyzer_active": True, "items": []})
    forecast = run("capacity_forecast", {"subject": {"selection_ref": selection}})
    assert forecast.ok, forecast.refusal
    for path in ("advisor", "logs", "exporter/capacity"):
        [body] = estate.asked(path)
        assert "item_ids" not in body and "uuids" not in body, path


def test_a_set_ng_cannot_name_by_a_scope_is_still_read_by_its_ids(run, estate, fake_ng, store, ctx):
    ids = ["i-1", "i-2"]
    args = {"scope": {"platform": "vmware", "kind": "vm"}, "names": ["app"]}
    result_ref, selection_ref = store.allocate_ref(ctx, "r"), store.allocate_ref(ctx, "s")
    recipe = Recipe(tool="list_objects", args=args)
    store.put_result(ctx, Result(
        ref=result_ref, tool="list_objects", recipe=recipe, subject=Subject(selection_ref=selection_ref),
        shape="rows", columns=[], row_count=2, summary={"row_kind": "object", "rows_are": "monitored objects"},
        complete=True, freshness=Freshness(read_at=SAMPLE_NOW_MS), data=pending_data(SAMPLE_NOW_MS),
        created_at=SAMPLE_NOW_MS), {"rows": [{"item_id": one, "label": one} for one in ids]})
    store.put_selection(ctx, Selection(
        ref=selection_ref, recipe=recipe, item_ids=ids,
        grains=[GrainCount(platform="vmware", kind="vm", count=2)], order=Order(label="by name"), complete=True,
        total_count=2, origin=SelectionOrigin(turn_seq=1, operation="tool"), result_ref=result_ref,
        created_at=SAMPLE_NOW_MS))
    fake_ng.add("POST", "advisor", body={"hw_type": "vmware", "kind": "vm", "window": "week", "item_ids": ids},
                response={"items": [_advice("i-1")]})
    answer = run("advisor", {"subject": {"selection_ref": selection_ref}}).answer
    assert answer.summary["set_read_as"] == "ids" and answer.missing_ids == ["i-2"]
