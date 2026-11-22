"""'What errors did the tape library log' reads the library's event objects, never an empty stand-in."""

from __future__ import annotations

from .conftest import LIBRARY, SCALAR

ASKED = "what errors did the tape library log this week"
THIS_WEEK = {"kind": "calendar", "calendar": "this_week"}


def libraries(lab) -> None:
    lab.ts4500("ev-1", "2026-09-18T08:22:00", "error", "The library reported a general system error")
    lab.ts4500("ev-2", "2026-09-17T08:00:00", "warning", "Cleaning cartridge expires soon")
    lab.ts4500("ev-3", "2026-09-10T08:00:00", "error", "Drive communication lost")
    lab.ts4500("ev-4", None, "error", "An event NG keeps without a time")


def test_the_devices_without_an_event_table_say_which_kind_holds_their_events(lab, run, hold):
    libraries(lab)
    devices = [hold("lib-1"), hold("lib-2")]

    outcome = run("platform_events", {"subject": {"object_refs": devices}, "period": THIS_WEEK,
                                      "severity": ["error"]}, sentence=ASKED)

    assert outcome.answer is None and outcome.refusal.code == "unsupported"
    assert "no event table" in outcome.refusal.message
    told = outcome.refusal.detail["next_step"]
    assert "record_kind" in told and "Events (event)" in told and "RAS Event (event)" in told


def test_none_this_week_says_the_last_error_ng_keeps_for_the_library(lab, run, hold, compose):
    libraries(lab)
    devices = [hold("lib-1"), hold("lib-2")]

    events = run("platform_events", {"subject": {"object_refs": devices}, "record_kind": "event",
                                     "period": THIS_WEEK, "severity": ["error"]}, sentence=ASKED)

    answer = events.answer
    assert answer is not None, events.refusal
    assert answer.rows == [] and answer.summary["count"] == 0
    [claim] = compose({"kind": "absence", "result_refs": [answer.refs_out.result_ref]})
    assert claim["verification"]["passed"], claim
    text = claim["text"]
    # NG types no time for the Scalar's RAS events, so the Scalar is named as not read, never as keeping none
    assert text.startswith(f"XorMon keeps no event of severity error for {LIBRARY} this week so far")
    assert SCALAR not in text.split(";")[0]
    assert "XorMon keeps 4 IBM TS4500 Events objects, 3 with a time, from Sep 10 10:00 to Sep 18 10:22" in text
    assert "the newest matching one is from Sep 18 10:22" in text
    assert f"{SCALAR} was not read: XorMon declares no time for Quantum Scalar RAS Event objects" in text
    assert any("no time NG declares" in note for note in answer.notes)


def test_the_errors_of_a_longer_window_are_listed_newest_first_with_their_text(lab, run, hold, compose):
    libraries(lab)
    library = hold("lib-1")

    answer = run("platform_events", {"subject": {"object_ref": library}, "record_kind": "event",
                                     "period": {"kind": "rolling", "rolling": "lastWeek", "count": 3},
                                     "severity": ["error"]}).answer

    assert [row["description"] for row in answer.rows] == ["The library reported a general system error",
                                                           "Drive communication lost"]
    assert [row["device"] for row in answer.rows] == [LIBRARY, LIBRARY]
    assert answer.summary["count"] == 2 and answer.summary["severity_read_as"] == ["error"]
    # each event object gets a ref, so a follow-up can read its other properties
    assert [one.name for one in answer.refs_out.object_refs][:2] == ["event ev-1", "event ev-3"]
    [claim] = compose({"kind": "count", "result_refs": [answer.refs_out.result_ref]})
    assert claim["verification"]["passed"] and claim["count"] == 2


def test_events_of_another_library_are_never_read_as_this_ones(lab, run, hold):
    libraries(lab)
    lab.objects["lib-9"] = ("Other TS4500", "ibmts4500", "device", None)
    lab.record("ev-9", "ibmts4500", "event", "lib-9", timestamp="1789720000", severity="error",
               description="Not this library")
    library = hold("lib-1")

    answer = run("platform_events", {"subject": {"object_ref": library}, "record_kind": "event"}).answer

    assert "Not this library" not in [row.get("description") for row in answer.rows]
    # without a period the event NG keeps no time for is one of every event NG keeps, listed last
    assert answer.summary["count"] == 4
    assert answer.rows[-1]["description"] == "An event NG keeps without a time" and answer.rows[-1]["time"] is None


def test_a_text_finds_an_event_object_ng_keeps_only_by_its_label(lab, run, hold):
    libraries(lab)
    lab.objects["ev-5"] = ("Media error - Frame 1, Position 10", "ibmts4500", "event", "lib-1")
    lab.records["ev-5"] = {}

    answer = run("platform_events", {"subject": {"object_ref": hold("lib-1")}, "record_kind": "event",
                                     "text": "media error"}).answer

    assert answer.summary["count"] == 1 and [row["name"] for row in answer.rows] == [
        "Media error - Frame 1, Position 10"]
