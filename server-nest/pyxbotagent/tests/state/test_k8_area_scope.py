"""Health and alerts are read for a whole area: a class or platforms alone, with no kind. The alert doors are asked
for the class or platform itself; NG's health door takes no class, so the estate is read once and kept to the
class's platforms. A class NG lists with nothing in use is a definite empty answer, and its absence is verified."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog
from pyxbotagent.tools import state

FIRST_PAGE = {"page": 1, "limit": state.ALERT_PAGE}
TODAY_FROM, TODAY_TO = "2026-09-23T22:00:00.000Z", "2026-09-24T08:00:00.000Z"


def _row(item_id: str, name: str, platform: str, kind: str, status: str = "ok") -> dict[str, Any]:
    return {"item_id": item_id, "label": name, "hw_type": platform, "subsystem": kind, "status": status,
            "updatedAt": SAMPLE_NOW_MS - 60_000, "connection_status": "ok", "data_status": "ok", "note": "",
            "ignored": False, "ignore_reason": None, "parent": None}


ESTATE_ROWS = [_row("v-1", "vc01", "vmware", "vcenter"), _row("h-1", "hv01", "hyperv", "host", "warning"),
               _row("s-1", "array-a", "3par", "storage", "error")]


def _active() -> dict[str, Any]:
    return {"as_of": "2026-09-24T07:59:30.000Z", "state": "active", "count": 0, "page": 1,
            "limit": state.ALERT_PAGE, "events": []}


def _asked(fake_ng, path: str) -> list[Any]:
    return [payload for _method, asked, payload in fake_ng.requests if asked == path]


@pytest.mark.parametrize("class_, kept", [("storage", ["array-a"]), ("virtualization", ["hv01", "vc01"])])
def test_health_of_a_class_reads_the_estate_once_and_keeps_its_platforms(run, estate, class_, kept):
    estate.architecture()
    estate.ng.add("GET", "global_status", response=ESTATE_ROWS)
    outcome = run("health", {"subject": {"scope": {"class": class_}}})
    assert outcome.ok, outcome.to_json()
    assert sorted(row["name"] for row in outcome.answer.rows) == kept
    assert _asked(estate.ng, "global_status") == [None]


@pytest.mark.parametrize("platform, kept", [("hyperv", ["hv01"]), ("3par", ["array-a"])])
def test_health_of_a_platform_alone_reads_that_platform_of_every_kind(run, estate, platform, kept):
    estate.architecture()
    estate.ng.add("GET", "global_status", response=ESTATE_ROWS)
    outcome = run("health", {"subject": {"scope": {"platform": platform}}})
    assert outcome.ok, outcome.to_json()
    assert [row["name"] for row in outcome.answer.rows] == kept
    # NG's status page is read once and kept to the platform here
    assert _asked(estate.ng, "global_status") == [None]


@pytest.mark.parametrize("scope, sent", [({"class": "storage"}, {"class": "storage"}),
                                         ({"platform": "hyperv"}, {"hw_type": "hyperv"})])
def test_alerts_of_an_area_ask_ngs_door_for_that_area(run, estate, scope, sent):
    estate.architecture()
    estate.ng.add("GET", "alerting/active", params={**sent, **FIRST_PAGE}, response=_active())
    estate.ng.add("GET", "alerting/events", params={"from": TODAY_FROM, "to": TODAY_TO, **sent, **FIRST_PAGE},
                  response={"count": 0, "page": 1, "limit": state.ALERT_PAGE, "events": []})
    assert run("alerts_active", {"subject": {"scope": scope}}).ok
    events = run("alert_events", {"subject": {"scope": scope}, "period": {"kind": "calendar", "calendar": "today"}},
                 sentence="what fired today")
    assert events.ok, events.to_json()


def test_a_scope_with_nothing_to_name_is_refused_before_ng_is_asked(run, estate):
    estate.architecture()
    outcome = run("health", {"subject": {"scope": {"platform": None, "class": None}}})
    assert outcome.refusal_code == "malformed_request"
    assert _asked(estate.ng, "global_status") == []


@pytest.mark.parametrize("tool, args", [
    ("health", {}),
    ("alerts_active", {}),
])
def test_a_class_ng_lists_with_nothing_in_use_is_a_definite_empty_answer(run, fake_ng, store, ctx, clock, tool,
                                                                        args):
    fake_ng.add("GET", "architecture/classes", response=[
        {"class": "virtualization", "label": "Virtualization", "active": True},
        {"class": "backup", "label": "Backup", "active": False}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_types", response=[{"hw_type": "vmware",
                                                                                 "label": "VMware"}])
    outcome = run(tool, {**args, "subject": {"scope": {"class": "backup"}}})
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.empty.statement == "Nothing in the Backup area is monitored in this installation."
    # nothing was read from the door: NG itself says the area is not in use
    assert not _asked(fake_ng, "global_status") and not _asked(fake_ng, "alerting/active")
    env = ComposeEnv(ctx=ctx, store=store, ng=None, clock=clock, turn_seq=1, catalog=StaticCatalog(),
                     fresh_results={outcome.answer.refs_out.result_ref})
    message = build_message(compose_answer([{"kind": "absence", "result_refs": [outcome.answer.refs_out.result_ref]}],
                                           env), thread_id=ctx.thread_id, turn_seq=1, created_at=clock(), trace=[],
                            usage=None, turn_ms=0)
    assert not schemas.errors(message, "message")
    [claim] = message["claims"]
    assert claim["verification"]["passed"] and "Backup area" in claim["text"]


def test_other_tools_still_need_a_kind(run, estate):
    estate.architecture()
    outcome = run("logs", {"subject": {"scope": {"class": "storage"}}, "period": {"kind": "latest"}})
    assert outcome.refusal_code == "malformed_request"


@pytest.mark.parametrize("scope, fixed", [
    ({"class": "compute", "platform": "hyperv"}, {"platform": "hyperv"}),
    ({"class": "arrays", "platforms": ["3par"]}, {"platforms": ["3par"]}),
])
def test_an_area_with_a_class_word_ng_does_not_list_comes_back_put_right(run, estate, scope, fixed):
    estate.architecture()
    outcome = run("alerts_active", {"subject": {"scope": scope}})
    assert outcome.refusal_code == "unknown_scope_value"
    assert outcome.refusal.detail["retry_with"] == {"subject": {"scope": fixed}}


def _ng_defines(fake_ng, platform: str) -> None:
    fake_ng.add("POST", "architecture/items", body={"subject": {"hw_type": platform}, "count": True},
                response={"count": 0})


@pytest.mark.parametrize("tool", ["health", "alerts_active"])
def test_an_area_with_a_platform_not_in_use_beside_one_in_use_is_put_right_without_it(run, estate, tool):
    estate.architecture()
    _ng_defines(estate.ng, "oracledb")
    outcome = run(tool, {"subject": {"scope": {"platforms": ["vmware", "oracledb"]}}})
    # never an empty answer that drops the platform in use
    assert outcome.refusal_code == "unknown_scope_value"
    assert outcome.refusal.detail["retry_with"] == {"subject": {"scope": {"platforms": ["vmware"]}}}
    assert not _asked(estate.ng, "global_status") and not _asked(estate.ng, "alerting/active")


def test_an_area_of_platforms_all_not_in_use_is_the_answer(run, estate):
    estate.architecture()
    for platform in ("oracledb", "mssql"):
        _ng_defines(estate.ng, platform)
    outcome = run("health", {"subject": {"scope": {"platforms": ["oracledb", "mssql"]}}})
    assert outcome.ok, outcome.to_json()
    assert outcome.answer.empty.statement == "oracledb and mssql are not monitored in this installation."


def test_an_area_with_a_class_not_in_use_beside_a_platform_in_use_is_put_right(run, fake_ng):
    fake_ng.add("GET", "architecture/classes", response=[
        {"class": "virtualization", "label": "Virtualization", "active": True},
        {"class": "backup", "label": "Backup", "active": False}])
    fake_ng.add("GET", "architecture/class/virtualization/hw_types", response=[{"hw_type": "vmware",
                                                                                 "label": "VMware"}])
    for tool in ("health", "alerts_active"):
        outcome = run(tool, {"subject": {"scope": {"class": "backup", "platform": "vmware"}}})
        assert outcome.refusal_code == "unknown_scope_value" and "for_person" not in outcome.refusal.detail
        assert outcome.refusal.detail["retry_with"] == {"subject": {"scope": {"platform": "vmware"}}}


def test_an_area_with_a_class_in_use_beside_another_platform_reads_the_platform(run, estate):
    estate.architecture()
    estate.ng.add("GET", "global_status", response=ESTATE_ROWS)
    outcome = run("health", {"subject": {"scope": {"class": "storage", "platform": "hyperv"}}})
    assert outcome.ok, outcome.to_json()
    assert [row["name"] for row in outcome.answer.rows] == ["hv01"]
    assert any("the platforms decide the area" in note for note in outcome.answer.notes)
