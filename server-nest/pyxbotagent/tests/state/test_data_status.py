"""data_status answers the direct questions about collection from NG's own data status: whether NG collects an object
now (lost connection, failing collection, since when, NG's reason), or the outages NG recorded over some days (30
when the question names none, and the answer says so). An NG without that door is refused in plain words."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.compose import ComposeEnv, build_message, compose_answer
from pyxbotagent.core import schemas
from pyxbotagent.testing import SAMPLE_NOW_MS, StaticCatalog
from pyxbotagent.tools import data_status as _registers  # noqa: F401 - registers the tool

NOW = SAMPLE_NOW_MS  # Sep 24 10:00 in Prague
MINUTE = 60_000
HOUR = 60 * MINUTE
DAY = 24 * HOUR


def connection(label: str, platform: str, *, asked: list[str] = (), devices: list[str] = (),
               link: tuple[str, str | None] = ("ok", None), data: tuple[str, str | None] = ("ok", None),
               events: list[dict[str, Any]] = (), total: int | None = None) -> dict[str, Any]:
    return {"asked_item_ids": list(asked),
            "connection": {"hostcfg_id": f"hc-{label}", "label": label, "hw_type": platform,
                           "hw_type_label": platform.title(), "enabled": True},
            "devices": [{"item_id": f"dev-{one}", "label": one} for one in devices],
            "state": {"connection": {"status": link[0], "updated_at": NOW - 5 * MINUTE, "reason": link[1]},
                      "data": {"status": data[0], "updated_at": NOW - 5 * MINUTE, "reason": data[1]}},
            "last_success_at": NOW - 5 * DAY, "runs": None, "events": list(events),
            "events_total": len(events) if total is None else total}


def outage(kind: str, started: int, ended: int | None, reason: str = "Connection failed!") -> dict[str, Any]:
    return {"type": kind, "status": "error", "started_at": started, "ended_at": ended, "reason": reason}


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


def test_every_connection_with_a_problem_is_listed_with_since_and_ngs_reason(run, fake_ng, compose):
    fake_ng.add("POST", "data_status", body={"start": NOW, "end": NOW, "problems_only": True}, response={"data": [
        connection("Morphverze3", "morpheus", link=("error", "Connection failed!"),
                   events=[outage("connection", NOW - 4 * DAY, None)]),
        connection("sy", "synology", devices=["sy"], data=("error", "no available stats: error")),
    ]})

    outcome = run("data_status", {})

    assert outcome.ok, outcome.refusal
    rows = outcome.answer.rows
    assert [(row["name"], row["state"], row["situation"]) for row in rows] == [
        ("Morphverze3", "error", "XorMon cannot connect"), ("sy", "error", "data collection is failing")]
    assert rows[0]["since"] == NOW - 4 * DAY and rows[0]["reason"] == "Connection failed!"
    [claim] = compose({"kind": "count", "result_refs": [outcome.answer.refs_out.result_ref]})
    assert claim["verification"]["passed"] and claim["count"] == 2
    assert "connections with a connection or data problem" in claim["text"]


def test_a_named_object_is_said_in_its_state_with_since_when(run, fake_ng, put_object, compose):
    obj = put_object("fw-1", "FgT1", platform="fortigate", kind="device")
    fake_ng.add("POST", "data_status", body={"start": NOW, "end": NOW, "item_ids": ["fw-1"]}, response={"data": [
        connection("fortigate-dc1", "fortigate", asked=["fw-1"], devices=["FgT1"], link=("error", "Timeout"),
                   events=[outage("connection", NOW - 3 * HOUR, None, "Timeout")])]})

    outcome = run("data_status", {"object_refs": [obj]})

    [claim] = compose({"kind": "state", "result_refs": [outcome.answer.refs_out.result_ref],
                       "row": {"object_ref": obj}})
    assert claim["verification"]["passed"], claim
    assert claim["text"].startswith("FgT1 data collection: error - Timeout, since Sep 24 07:00")


def test_the_outages_of_some_days_are_counted_and_listed_newest_first(run, fake_ng, put_object, compose):
    obj = put_object("fw-1", "FgT1", platform="fortigate", kind="device")
    drops = [outage("connection", NOW - 7 * DAY + index * HOUR, NOW - 7 * DAY + index * HOUR + 5 * MINUTE)
             for index in range(13)]
    fake_ng.add("POST", "data_status", body={"start": NOW - 14 * DAY, "end": NOW, "item_ids": ["fw-1"]},
                response={"data": [connection("fortigate-dc1", "fortigate", asked=["fw-1"], events=drops)]})

    outcome = run("data_status", {"object_refs": [obj], "op": "outages", "days": 14},
                  sentence="Did FgT1 lose connection in the last 14 days?")

    assert outcome.ok, outcome.refusal
    rows = outcome.answer.rows
    assert len(rows) == 13 and rows[0]["started"] > rows[-1]["started"]
    assert outcome.answer.window.label == "the last 14 days, ending now"
    [claim] = compose({"kind": "count", "result_refs": [outcome.answer.refs_out.result_ref]})
    assert claim["verification"]["passed"] and claim["count"] == 13
    assert "13 connection and data outages" in claim["text"]


def test_a_window_without_an_outage_is_an_absence_for_the_object(run, fake_ng, put_object, compose):
    obj = put_object("cmp-1", "compellent01", platform="compellent", kind="device")
    fake_ng.add("POST", "data_status", body={"start": NOW - 7 * DAY, "end": NOW, "item_ids": ["cmp-1"]},
                response={"data": [connection("compellent01", "compellent", asked=["cmp-1"])]})

    outcome = run("data_status", {"object_refs": [obj], "op": "outages", "days": 7})

    assert outcome.answer.empty is not None
    [claim] = compose({"kind": "absence", "result_refs": [outcome.answer.refs_out.result_ref],
                       "subject": {"object_refs": [obj]}})
    assert claim["verification"]["passed"], claim
    assert claim["text"].startswith("XorMon recorded no connection or data outage for compellent01 in the last 7 days")


def test_no_days_asked_reads_the_last_30_and_says_so(run, fake_ng):
    fake_ng.add("POST", "data_status", body={"start": NOW - 30 * DAY, "end": NOW, "problems_only": True},
                response={"data": [connection("compellent01", "compellent",
                                              events=[outage("connection", NOW - 29 * DAY, NOW - 10 * DAY)])]})

    outcome = run("data_status", {"op": "outages"})

    assert outcome.answer.window.label == "the last 30 days, ending now"
    assert outcome.answer.window.note == "no period was asked; the last 30 days are read"
    assert any("the last 30 days were read" in note for note in outcome.answer.notes)


def test_an_ng_without_the_door_is_refused_in_plain_words(run, put_object):
    obj = put_object("fw-1", "FgT1", platform="fortigate", kind="device")

    outcome = run("data_status", {"object_refs": [obj]})

    assert not outcome.ok and outcome.refusal.code == "unsupported"
    assert outcome.refusal.message == "This NG does not tell whether it collects the data of its objects."


def test_a_connection_ng_is_set_to_ignore_says_so_with_the_reason_given(run, fake_ng, put_object):
    obj = put_object("arr-1", "lab-array", platform="compellent", kind="device")
    row = connection("lab-array", "compellent", asked=["arr-1"], devices=["lab-array"],
                     link=("error", "Connection failed!"))
    row["connection"].update({"ignored": True, "ignore_reason": "lab array, rebuilt weekly"})
    fake_ng.add("POST", "data_status", body={"start": NOW, "end": NOW, "item_ids": ["arr-1"]},
                response={"data": [row]})

    outcome = run("data_status", {"object_refs": [obj]})

    assert outcome.ok, outcome.refusal
    [one] = outcome.answer.rows
    assert (one["state"], one["situation"], one["reason"]) == (
        "ignored", "XorMon is set to ignore its connection and data state", "lab array, rebuilt weekly")


def test_an_object_with_no_connection_and_its_own_open_outage_is_failing_not_uncollected(run, fake_ng, put_object):
    obj = put_object("lnx-1", "linux01", platform="linux", kind="device")
    fake_ng.add("POST", "data_status", body={"start": NOW, "end": NOW, "item_ids": ["lnx-1"]}, response={"data": [{
        "asked_item_ids": ["lnx-1"], "connection": None, "recorded_for": {"item_id": "lnx-1", "label": "linux01"},
        "devices": [{"item_id": "lnx-1", "label": "linux01"}], "state": {"connection": None, "data": None},
        "last_success_at": None, "runs": None, "events_total": 1,
        "events": [outage("data", NOW - 2 * DAY, None, "No performance data received from OS Agent in the last "
                                                        "3 hours")]}]})

    outcome = run("data_status", {"object_refs": [obj]})

    [one] = outcome.answer.rows
    assert (one["situation"], one["since"]) == ("data collection is failing", NOW - 2 * DAY)
