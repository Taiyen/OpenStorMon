"""A period said in another language reads the window it reads in English, vouched for by the person's own words."""

from __future__ import annotations

import json

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.translation import SAY_TOOL
from pyxbotagent.core.errors import Refusal
from pyxbotagent.core.period import TurnWindow, window_of
from pyxbotagent.testing import SAMPLE_NOW_MS
from tests.agent.test_loop_rules import CARRIED_CPU

PRAGUE = "Europe/Prague"
LAST_WEEK = {"kind": "rolling", "rolling": "lastWeek"}
CALENDAR_WEEK = {"kind": "calendar", "calendar": "last_week"}
LAST_DAY = {"kind": "rolling", "rolling": "lastDay"}
LAST_HOUR = {"kind": "rolling", "rolling": "lastHour"}
LAST_MONTH_ROLLING = {"kind": "rolling", "rolling": "lastMonth"}
TODAY = {"kind": "calendar", "calendar": "today"}
YESTERDAY = {"kind": "calendar", "calendar": "yesterday"}
LATEST = {"kind": "latest"}
WORDS_STEP = "their own words for it, exactly as written in the sentence"
PREVIOUS = {"kind": "previous"}


def bounds(period: dict) -> tuple[int, int]:
    window = window_of({k: v for k, v in period.items() if k != "words"}, timezone=PRAGUE, now_ms=SAMPLE_NOW_MS)
    return window.from_, window.to


@pytest.mark.parametrize("english, other, period", [
    ("CPU of app01 last week", ("Jaké bylo CPU app01 minulý týden?", "minulý týden"), LAST_WEEK),
    ("CPU of app01 in the last hour", ("Jaké je vytížení CPU na app01 za poslední hodinu?", "za poslední hodinu"),
     LAST_HOUR),
    ("CPU of app01 over the last 7 days", ("Wie war die CPU von app01 in den letzten 7 Tagen?", "letzten 7 Tagen"),
     {"kind": "rolling", "rolling": "lastWeek"}),
    ("CPU of app01 yesterday", ("Quel était le CPU de app01 hier ?", "hier"), YESTERDAY),
])
def test_a_period_named_in_another_language_reads_the_same_window_without_a_note(english, other, period):
    sentence, words = other
    said_in_english = TurnWindow(english)
    said_in_english.check(period)
    assert said_in_english.accepted(period) is None
    said_otherwise = TurnWindow(sentence)
    said_otherwise.check({**period, "words": words})
    assert said_otherwise.accepted({**period, "words": words}) is None
    assert bounds(period) == bounds({**period, "words": words})


def test_a_follow_up_naming_another_period_in_czech_is_asked_for_the_persons_words():
    english = TurnWindow("and last week?", standing=LAST_DAY)
    english.check(LAST_WEEK)
    assert english.accepted(LAST_WEEK) is None
    czech = TurnWindow("a minulý týden?", standing=LAST_DAY)
    with pytest.raises(Refusal) as refused:
        czech.check(LAST_WEEK)
    assert refused.value.detail["why"] == "standing"
    # the model reads what puts it right: the person's own words for the period, as written
    assert WORDS_STEP in refused.value.detail["next_step"]
    assert "names no period" not in refused.value.message
    czech.check({**LAST_WEEK, "words": "minulý týden"})
    assert czech.accepted({**LAST_WEEK, "words": "minulý týden"}) is None


def test_counterexample_a_silent_follow_up_still_keeps_the_conversations_window():
    window = TurnWindow("A app02?", standing=YESTERDAY)
    with pytest.raises(Refusal) as refused:
        window.check(TODAY)
    assert refused.value.detail["why"] == "standing"
    assert [one["calendar"] for one in refused.value.detail["offer"]] == ["yesterday"]
    # words the sentence does not say vouch for nothing
    with pytest.raises(Refusal):
        window.check({**TODAY, "words": "dnes"})
    window.check(YESTERDAY)
    assert window.accepted(YESTERDAY) is None


@pytest.mark.parametrize("sentence, words, period", [
    ("CPU of app01 over the last 2 quarters", "last 2 quarters", {**LAST_MONTH_ROLLING, "count": 6}),
    ("Wie war die CPU von app01 in den letzten 2 Jahren?", "in den letzten 2 Jahren",
     {**LAST_MONTH_ROLLING, "count": 24}),
    ("Jaké bylo CPU app01 za poslední 2 roky?", "za poslední 2 roky", {**LAST_DAY, "count": 730}),
    ("Jaké bylo CPU app01 za poslední 2 čtvrtletí?", "za poslední 2 čtvrtletí",
     {**LAST_MONTH_ROLLING, "count": 6}),
    # a number that is not the period's own count: an object's name, a top count, a time of day
    ("Jaké je CPU vm-12 za poslední hodinu?", "vm-12 za poslední hodinu", LAST_HOUR),
    ("Top 5 VM podle CPU za poslední hodinu", "Top 5 VM podle CPU za poslední hodinu", LAST_HOUR),
    ("Jaké je CPU app01 od 8 hodin?", "od 8 hodin", {**LAST_HOUR, "count": 4}),
], ids=["en_quarters", "de_years", "cs_years", "cs_quarters", "cs_name", "cs_top", "cs_clock"])
def test_counterexample_a_period_sent_with_the_persons_words_is_taken_as_sent(sentence, words, period):
    window = TurnWindow(sentence)
    window.check({**period, "words": words})
    assert window.accepted({**period, "words": words}) is None


@pytest.mark.parametrize("period, said", [(LAST_HOUR, "the last hour, ending now"), (LATEST, "the newest sample")])
def test_a_period_read_without_words_on_a_sentence_naming_none_is_asked_about_once(period, said):
    window = TurnWindow("Jaké je vytížení CPU na app01 za poslední hodinu?")
    window.room_for_a_read = True
    window.check(period)
    assert window.accepted(period).startswith("no period was read from the question")
    with pytest.raises(Refusal) as refused:
        window.ask_for_words("cs")
    assert refused.value.code == "period_mismatch" and refused.value.detail["why"] == "words_missing"
    assert said in refused.value.message and "names no period" not in refused.value.message
    assert WORDS_STEP in refused.value.detail["next_step"]
    assert "send compose_answer again" in refused.value.detail["next_step"]
    # the model that answers that the person named none is taken at its word
    window.ask_for_words("cs")


@pytest.mark.parametrize("language", ["en", "en-GB", None])
def test_counterexample_an_answer_in_english_is_not_asked_for_the_words(language):
    window = TurnWindow("Show CPU of app01")
    window.room_for_a_read = True
    window.check(LAST_HOUR)
    assert window.accepted(LAST_HOUR).startswith("no period was read from the question")
    window.ask_for_words(language)


@pytest.mark.parametrize("sentence, standing, periods", [
    ("CPU of app01 in the last hour", None, [LAST_HOUR]),
    ("Jaké je CPU app01 za poslední hodinu?", None, [{**LAST_HOUR, "words": "za poslední hodinu"}]),
    ("Jaké je CPU app01 za poslední hodinu?", None, [LAST_HOUR, {**LAST_HOUR, "words": "za poslední hodinu"}]),
    ("A app02?", YESTERDAY, [YESTERDAY]),
    ("Jaké je CPU app01?", None, []),
], ids=["named_in_english", "sent_with_words", "read_again_with_words", "the_conversations_window", "nothing_read"])
def test_counterexample_nothing_is_asked_when_no_window_was_taken_unnamed(sentence, standing, periods):
    window = TurnWindow(sentence, standing=standing)
    window.room_for_a_read = True
    for period in periods:
        window.check(period)
        window.accepted(period)
    window.ask_for_words("cs")


def test_counterexample_an_answer_is_not_asked_for_the_words_when_no_read_again_fits():
    window = TurnWindow("Jaké je vytížení CPU na app01 za poslední hodinu?")
    window.check(LAST_HOUR)
    assert window.accepted(LAST_HOUR).startswith("no period was read from the question")
    window.ask_for_words("cs")


def test_a_czech_read_after_the_answers_language_is_known_is_asked_for_the_words_before_it_runs():
    # a question composed in Czech first, then the hour read without words
    window = TurnWindow("Jaké je vytížení CPU na esxi-04.dr.lab.local za poslední hodinu?")
    window.room_for_a_read = True
    window.ask_for_words("cs")
    with pytest.raises(Refusal) as refused:
        window.check(LAST_HOUR)
    assert refused.value.code == "period_mismatch" and refused.value.detail["why"] == "words_missing"
    assert "the last hour, ending now" in refused.value.message and "names no period" not in refused.value.message
    assert WORDS_STEP in refused.value.detail["next_step"]
    assert "send the same call again" in refused.value.detail["next_step"]
    words = {**LAST_HOUR, "words": "za poslední hodinu"}
    window.check(words)
    assert window.accepted(words) is None
    window.ask_for_words("cs")


@pytest.mark.parametrize("period", [LAST_HOUR, LATEST])
def test_counterexample_a_czech_read_naming_no_period_sent_again_as_it_was_keeps_its_note(period):
    window = TurnWindow("Jaké je vytížení CPU na app01?")
    window.room_for_a_read = True
    window.ask_for_words("cs")
    with pytest.raises(Refusal):
        window.check(period)
    window.check(period)
    assert window.accepted(period).startswith("no period was read from the question")
    # asked once a turn: the answer over that read is not asked again
    window.ask_for_words("cs")


@pytest.mark.parametrize("sentence, standing, language, room, earlier, period", [
    ("Jaké je CPU app01?", None, "cs", False, [], LAST_HOUR),
    ("Show CPU of app01", None, "en", True, [], LAST_HOUR),
    ("Jaké je CPU app01?", None, None, True, [], LAST_HOUR),
    (None, None, "cs", True, [], LAST_HOUR),
    ("A app02?", YESTERDAY, "cs", True, [], YESTERDAY),
    ("Jaké je CPU app01 za poslední hodinu?", None, "cs", True, [{**LAST_HOUR, "words": "za poslední hodinu"}],
     LAST_HOUR),
    ("Jaké je CPU app01 za poslední hodinu?", None, "cs", True, [], {**LAST_HOUR, "words": "za poslední hodinu"}),
    ("Jaké je CPU app01?", None, "cs", True, [], PREVIOUS),
], ids=["no_read_again_fits", "english", "language_not_known_yet", "no_sentence", "the_conversations_window",
        "named_earlier_this_turn", "sent_with_words", "beside_another_period"])
def test_counterexample_a_read_is_not_asked_for_words_it_does_not_need_or_has_no_room_to_send(
        sentence, standing, language, room, earlier, period):
    window = TurnWindow(sentence, standing=standing)
    window.room_for_a_read = room
    window.ask_for_words(language)
    for one in earlier:
        window.check(one)
        window.accepted(one)
    window.check(period)


def _value(measure: str, result: str) -> dict:
    return {"kind": "value", "subject": {"object_refs": ["o_1"], "selection_ref": None}, "result_refs": [result],
            "measure_ref": measure, "row": {"object_ref": "o_1"}}


def _said_in_czech(request: dict) -> dict:
    asked = json.loads(request["messages"][-1]["content"])
    return tool_calls((SAY_TOOL, {"texts": [f"Česky: {text}" for text in asked["texts"]]}))


def _assumed(message: dict) -> list[dict]:
    return [badge for block in message["blocks"] for badge in block["badges"] if badge["kind"] == "assumed"]


def _read_series(measure: str, period: dict, **more):
    return tool_calls(("read_series", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": period,
                                       **more}))


def _refusals(message: dict) -> list[str]:
    return [step["refusal_code"] for step in message["trace"] if step["refusal_code"]]


def _told(model, number: int) -> dict:
    return json.loads(model.requests[number]["messages"][-1]["content"])["error"]


_LOOP_ASKS = pytest.mark.xfail(strict=True, reason="needs the loop to set window.room_for_a_read on every model "
                                                   "call and to call window.ask_for_words(language) before it takes "
                                                   "compose_answer")


@_LOOP_ASKS
def test_the_czech_last_hour_sent_without_words_is_asked_for_them_and_not_said_to_be_assumed(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    # the hour first read without words, then read again with the person's words once asked for them
    message, model = turn("Jaké je vytížení CPU na app01 za poslední hodinu?", [
        tool_calls(("search_objects", {"query": "app01"})),
        _read_series(measure, LAST_HOUR),
        tool_calls(("compose_answer", {"claims": [_value(measure, "r_1")], "language": "cs"})),
        _read_series(measure, {**LAST_HOUR, "words": "za poslední hodinu"}),
        tool_calls(("compose_answer", {"claims": [_value(measure, "r_2")], "language": "cs"})),
        _said_in_czech,
    ], scripted_language=None)
    assert _refusals(message) == ["period_mismatch"]
    told = _told(model, 3)
    assert told["detail"]["why"] == "words_missing" and WORDS_STEP in told["detail"]["next_step"]
    [claim] = message["claims"]
    assert claim["window"]["label"] == "the last hour, ending now" and claim["window"]["note"] is None
    assert not _assumed(message)


@_LOOP_ASKS
def test_counterexample_a_czech_question_naming_no_period_keeps_its_note_once_the_model_says_so(
        turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    compose = tool_calls(("compose_answer", {"claims": [_value(measure, "r_1")], "language": "cs"}))
    message, model = turn("Jaké je vytížení CPU na app01?", [
        tool_calls(("search_objects", {"query": "app01"})),
        _read_series(measure, LAST_HOUR),
        compose,
        compose,
        _said_in_czech,
    ], scripted_language=None)
    assert _refusals(message) == ["period_mismatch"] and _told(model, 3)["detail"]["why"] == "words_missing"
    [claim] = message["claims"]
    assert claim["window"]["note"] == "no period was read from the question, so the last hour, ending now was used"
    assert _assumed(message)


def _question(text: str) -> dict:
    return {"kind": "question", "result_refs": [], "question": {
        "text": text, "options": [{"object_ref": "o_1"}], "why": "ambiguous_object", "allow_free_text": True}}


@_LOOP_ASKS
def test_a_czech_hour_read_after_a_question_is_asked_for_the_words_while_a_read_again_fits(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    # a question offering one object sends the turn to put it right, and that round reads the hour without words
    message, model = turn("Jaké je vytížení CPU na app01 za poslední hodinu?", [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("compose_answer", {"claims": [_question("Který objekt app01 máte na mysli?")],
                                       "language": "cs"})),
        _read_series(measure, LAST_HOUR),
        _read_series(measure, {**LAST_HOUR, "words": "za poslední hodinu"}),
        tool_calls(("compose_answer", {"claims": [_value(measure, "r_1")], "language": "cs"})),
        _said_in_czech,
    ], scripted_language=None)
    assert _refusals(message) == ["period_mismatch"]
    told = _told(model, 3)
    assert told["detail"]["why"] == "words_missing" and WORDS_STEP in told["detail"]["next_step"]
    assert model.requests[4]["tool_choice"] == {"name": "compose_answer"}
    [claim] = message["claims"]
    assert claim["kind"] == "value" and claim["verification"]["passed"]
    assert claim["window"]["label"] == "the last hour, ending now" and claim["window"]["note"] is None
    assert not _assumed(message)


def test_counterexample_a_czech_read_is_not_refused_when_only_compose_answer_fits_after_it(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    # the round's second call reads the hour: a refusal there would leave the forced last call nothing to answer
    message, model = turn("Jaké je vytížení CPU na app01 za poslední hodinu?", [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("compose_answer", {"claims": [_question("Který objekt app01 máte na mysli?")],
                                       "language": "cs"})),
        tool_calls(("search_objects", {"query": "app01"})),
        _read_series(measure, LAST_HOUR),
        tool_calls(("compose_answer", {"claims": [_value(measure, "r_1")], "language": "cs"})),
        _said_in_czech,
    ], scripted_language=None)
    assert not _refusals(message)
    [claim] = message["claims"]
    assert claim["kind"] == "value" and claim["verification"]["passed"]
    assert claim["window"]["note"] == "no period was read from the question, so the last hour, ending now was used"
    assert _assumed(message)


def test_a_czech_period_read_without_its_words_while_there_is_room_is_asked_for_them(turn, store, ctx, kit):
    # 11 Oct: with room to read again, a window sent without the person's words is not read; sent with
    # "za poslední hodinu" it is, and the answer never says no period was read from the question
    measure = kit.seed_cpu(store, ctx)
    message, model = turn("Jaké je vytížení CPU na app01 za poslední hodinu?", [
        tool_calls(("search_objects", {"query": "app01"})),
        _read_series(measure, LAST_HOUR),
        _read_series(measure, {**LAST_HOUR, "words": "za poslední hodinu"}),
        tool_calls(("compose_answer", {"claims": [_value(measure, "r_1")], "language": "cs"})),
        _said_in_czech,
    ], scripted_language=None)
    assert _refusals(message) == ["malformed_request"]
    [claim] = message["claims"]
    assert claim["kind"] == "value" and claim["verification"]["passed"]
    assert not _assumed(message)


def test_czech_and_last_week_after_the_last_24_hours_reads_the_week_with_the_persons_words(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    turn("Ukaž CPU app01 za posledních 24 hodin jako graf", [
        tool_calls(("search_objects", {"query": "app01"})),
        _read_series(measure, {**LAST_DAY, "words": "za posledních 24 hodin"}),
        tool_calls(("compose_answer", {"claims": [_value(measure, "r_1")]})),
    ])
    # the week sent first without the person's words
    message, model = turn("a minulý týden?", [
        _read_series(measure, CALENDAR_WEEK, carried=True),
        _read_series(measure, {**CALENDAR_WEEK, "words": "minulý týden"}, carried=True),
        tool_calls(("compose_answer", {"claims": [_value(measure, "r_2")]})),
    ])
    assert _refusals(message) == ["period_mismatch"]
    told = _told(model, 1)
    assert told["detail"]["why"] == "standing" and "names no period" not in told["message"]
    assert WORDS_STEP in told["detail"]["next_step"]
    [claim] = message["claims"]
    assert claim["window"]["label"] == "last calendar week, Monday to Sunday"
    assert (claim["window"]["from"], claim["window"]["to"]) == bounds(CALENDAR_WEEK)
    # the week is the person's own; only the measure kept from the question before is said as assumed
    assert [badge["text"] for badge in _assumed(message)] == [CARRIED_CPU]


def test_an_english_chart_naming_no_period_asks_which_one(turn, store, ctx, kit):
    # 11 Oct: a chart reads over a period; one nobody named is not read, and the question is asked
    measure = kit.seed_cpu(store, ctx)
    message, model = turn("Show CPU of app01", [
        tool_calls(("search_objects", {"query": "app01"})),
        _read_series(measure, LAST_HOUR),
        tool_calls(("compose_answer", {"claims": [{"kind": "question", "result_refs": [], "question": {
            "text": "Which period do you mean?", "why": "missing_period", "allow_free_text": True,
            "options": [{"value": "today"}, {"value": "lastDay"}]}}], "language": "en"})),
    ])
    assert "reads over a period, so ask which one" in json.dumps(_told(model, 2))
    [claim] = message["claims"]
    assert claim["kind"] == "question" and claim["verification"]["passed"], claim
