"""An answer that shows times says their zone once, in plain words, unless a text on screen already names it."""

from __future__ import annotations

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.compose import build_message
from pyxbotagent.compose.base import Composed, Part
from pyxbotagent.compose.sentences import TimesSaid, moment, times_of, window_phrase
from pyxbotagent.core import schemas
from pyxbotagent.testing import SAMPLE_NOW_MS, SAMPLE_THREAD_ID, chat_context

LATEST = {"kind": "latest"}
TODAY = {"kind": "calendar", "calendar": "today"}
HOUR_MS = 3_600_000


def _note(zone: str) -> str:
    return f"Times are in {zone}, the time zone set in your user profile."


def _notes(message: dict) -> list[str]:
    return [badge["text"] for block in message["blocks"] for badge in block["badges"] if badge["kind"] == "note"
            and "time zone" in badge["text"]]


def _right_now(turn, store, ctx, world, clock, kit, zone: str, *, period: dict = LATEST, values: str = "last"):
    measure = kit.seed_cpu(store, ctx)
    world.latest_sample_at = clock() - 5 * 60_000
    message, _ = turn("What is the CPU usage of app01 right now?", [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("read_metrics", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": period,
                                     "values": values})),
        tool_calls(("compose_answer", {"language": "en", "claims": [
            {"kind": "value", "subject": {"object_refs": ["o_1"], "selection_ref": None}, "result_refs": ["r_1"],
             "measure_ref": measure, "row": {"object_ref": "o_1"}}]}))],
        context=chat_context(now_ms=clock(), timezone=zone))
    assert not schemas.errors(message, "message")
    return message


@pytest.mark.parametrize("zone, said, clock_said", [("Etc/UTC", "UTC", "07:55"),
                                                    ("Europe/Prague", "Europe/Prague", "09:55")])
def test_a_value_right_now_says_its_zone_once_in_plain_words(turn, store, ctx, world, clock, kit, zone, said,
                                                             clock_said):
    message = _right_now(turn, store, ctx, world, clock, kit, zone)
    assert message["claims"][0]["text"].endswith(f"as of Sep 24 {clock_said}.")
    assert _notes(message) == [_note(said)]


def test_counterexample_a_period_said_with_its_bounds_needs_no_note(turn, store, ctx, world, clock, kit):
    message = _right_now(turn, store, ctx, world, clock, kit, "Etc/UTC", period=TODAY, values="avg")
    assert "Etc/UTC" in message["claims"][0]["text"] and _notes(message) == []


def test_counterexample_a_chart_under_a_sentence_naming_the_zone_needs_no_note(turn, store, ctx, clock, kit):
    measure = kit.seed_cpu(store, ctx)
    drafts = [{"kind": "value", "subject": {"object_refs": ["o_1"], "selection_ref": None}, "result_refs": ["r_1"],
               "measure_ref": measure, "row": {"object_ref": "o_1", **row}} for row in ({}, {"pick": "max"})]
    message, _ = turn("Show CPU of app01 over the last 24 hours as a graph", [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("read_series", {"subject": {"object_ref": "o_1"}, "measure_ref": measure,
                                    "period": {"kind": "rolling", "rolling": "lastDay"}})),
        tool_calls(("compose_answer", {"language": "en", "claims": drafts}))],
        context=chat_context(now_ms=clock(), timezone="Etc/UTC"))
    assert [block["type"] for block in message["blocks"]] == ["text", "timeseries"]
    assert "Etc/UTC" in message["blocks"][0]["config"]["markdown"] and _notes(message) == []


WINDOW = {"kind": "rolling", "label": "the last 24 hours, ending now", "from": SAMPLE_NOW_MS - 24 * HOUR_MS,
          "to": SAMPLE_NOW_MS, "timezone": "Etc/UTC"}


def _claim(text: str) -> dict:
    return {"id": "c_1", "kind": "value", "text": text, "verification": {"passed": True}}


def _message(part: Part, times: TimesSaid) -> dict:
    return build_message(Composed(parts=[part], times=times), thread_id=SAMPLE_THREAD_ID, turn_seq=1,
                         created_at=SAMPLE_NOW_MS, trace=[], usage=None, turn_ms=0)


def _table(zone: str, *, timed: bool) -> tuple[Part, TimesSaid]:
    """A listing whose hidden sentence says the window's bounds; its rows show when each event fired."""
    times = TimesSaid(now_ms=SAMPLE_NOW_MS)
    window = {**WINDOW, "timezone": zone}
    with times_of(times):
        text = f"3 alert events (on 1 Device) {window_phrase(window)}."
        fired = SAMPLE_NOW_MS - HOUR_MS
        cell = {"text": moment(fired, zone), "time": fired} if timed else "warning"
    config = {"columns": [{"key": "level", "label": "Fired" if timed else "Level"}], "rows_inline": [[cell]] * 3,
              "window": {**window, "assumed": False}}
    return Part(claim=_claim(text), block="table", config=config, title="3 alert events on 1 Device"), times


@pytest.mark.parametrize("zone, said", [("Etc/UTC", "UTC"), ("Etc/GMT-2", "UTC+02:00"),
                                        ("Europe/Prague", "Europe/Prague")])
def test_times_in_a_table_say_their_zone_when_only_its_fallback_named_it(zone, said):
    message = _message(*_table(zone, timed=True))
    assert zone in message["blocks"][0]["fallback_text"]
    assert _notes(message) == [_note(said)]


def test_counterexample_a_table_that_shows_no_time_needs_no_note():
    message = _message(*_table("Etc/UTC", timed=False))
    assert _notes(message) == []


def test_a_value_whose_words_name_the_zone_is_not_told_the_zone_again():
    times = TimesSaid(now_ms=SAMPLE_NOW_MS)
    with times_of(times):
        read = moment(SAMPLE_NOW_MS, "Etc/UTC")
    config = {"subject": {"label": "Nightly report"}, "measure": {"label": "Schedule"}, "window": None,
              "value": {"number": None, "unit": None, "text": "every day at 01:00 (Etc/UTC)"}, "at": SAMPLE_NOW_MS}
    part = Part(claim=_claim("Nightly report runs every day at 01:00 (Etc/UTC)."), block="value", config=config,
                title="Schedule")
    message = _message(part, times)
    assert read and _notes(message) == []


def test_counterexample_a_value_whose_words_name_no_zone_is_told_it():
    times = TimesSaid(now_ms=SAMPLE_NOW_MS)
    with times_of(times):
        read = moment(SAMPLE_NOW_MS, "Etc/UTC")
    config = {"subject": {"label": "Nightly report"}, "measure": {"label": "Last run"}, "window": None,
              "value": {"number": None, "unit": None, "text": read}, "at": SAMPLE_NOW_MS}
    part = Part(claim=_claim(f"Nightly report last ran {read}."), block="value", config=config, title="Last run")
    assert _notes(_message(part, times)) == [_note("UTC")]
