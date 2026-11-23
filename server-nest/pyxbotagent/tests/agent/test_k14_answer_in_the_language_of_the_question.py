"""K14: the answer is said in the language of the question. The composer writes English; one last pass of the turn's
own model translates the finished message, a check keeps every number, name, unit, time and link as written (any
change keeps the English), code keeps reading the English, and an English question asks the model nothing more.
Every name, number and sentence here is made up; the stand-in model "translates" by marking each text."""

from __future__ import annotations

import json
from typing import Any, Callable

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.base import AdapterError
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.translation import SAY_TOOL, Kept, kept_of, translate, what_changed
from pyxbotagent.core import schemas
from pyxbotagent.core.language import english_of, is_english, language_code, said_in, text_slots

TODAY = {"kind": "calendar", "calendar": "today"}
MARK = {"cs": "Česky: ", "de": "Auf Deutsch: "}


def _value(obj: str, result: str, measure: str) -> dict:
    return {"kind": "value", "subject": {"object_refs": [obj], "selection_ref": None}, "result_refs": [result],
            "measure_ref": measure, "row": {"object_ref": obj}}


def _compose(*claims: dict, language: str | None = None):
    args: dict[str, Any] = {"claims": list(claims)}
    if language is not None:
        args["language"] = language
    return tool_calls(("compose_answer", args))


def _translator(language: str, change: Callable[[str], str] = lambda text: text):
    """A stand-in model that says every text it is given in `language` (a marked copy), then applies `change`."""
    def answer(request: dict) -> dict:
        asked = json.loads(request["messages"][-1]["content"])
        return tool_calls((SAY_TOOL, {"texts": [change(MARK[language] + one) for one in asked["texts"]]}))
    return answer


#: The person's own words for today, as a model sends them beside a period the parser reads in English only.
SAID_TODAY = {"cs": "dnes", "de": "heute"}


def _read_value(name: str, measure: str, language: str | None = None) -> list:
    period = {**TODAY, "words": SAID_TODAY[language]} if language in SAID_TODAY else TODAY
    return [tool_calls(("search_objects", {"query": name})),
            tool_calls(("read_metrics", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": period}))]


def _valid(message: dict) -> None:
    problems = schemas.errors(message, "message")
    assert not problems, problems


# the same class of question over two objects and two languages
CASES = [("app01", "25 %", "cs", "Jaké bylo dnes průměrné vytížení CPU na app01?"),
         ("app02", "40.5 %", "de", "Wie hoch war heute die CPU-Auslastung von app02?")]


@pytest.mark.parametrize("name, value, language, sentence", CASES)
def test_a_question_in_another_language_is_answered_in_it_with_every_number_as_read(turn, store, ctx, kit, name,
                                                                                    value, language, sentence):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn(sentence, [*_read_value(name, measure, language), _compose(_value("o_1", "r_1", measure),
                                                                           language=language),
                                      _translator(language)])
    _valid(message)
    assert message["language"] == language
    slots = text_slots(message)
    assert slots and all(text.startswith(MARK[language]) for _path, text in slots)
    block = message["blocks"][0]
    assert value in block["fallback_text"] and name in block["fallback_text"]
    assert block["config"]["value"]["text"] == value  # data is never translated
    claim = message["claims"][0]
    assert claim["text"].startswith(f"CPU of {name} today so far")  # the claims stay the canonical English
    english = english_of(message)
    assert "language" not in english and "english" not in english
    assert english["blocks"][0]["fallback_text"] == claim["text"]
    assert not any(text.startswith(MARK[language]) for _path, text in text_slots(english))
    # the last pass is the turn's own model, held to the one tool that hands the texts back
    last = model.requests[-1]
    assert [one["name"] for one in last["tools"]] == [SAY_TOOL] and last["tool_choice"] == {"name": SAY_TOOL}
    asked = json.loads(last["messages"][-1]["content"])
    assert claim["text"] in asked["texts"] and name in asked["keep_as_written"]
    assert asked["language"] == language
    assert message["usage"]["model_calls"] == 4 and len(store.list_model_calls(ctx)) == 4
    assert message["trace"][-2]["summary"].endswith(f"-> {SAY_TOOL}")
    assert message["trace"][-1]["summary"].startswith(f"answer said in {language}")


@pytest.mark.parametrize("name, value, language, sentence", CASES)
def test_a_translation_that_changes_a_number_keeps_the_english_answer(turn, store, ctx, kit, name, value, language,
                                                                      sentence):
    measure = kit.seed_cpu(store, ctx)
    changed = value.replace("5", "6", 1)
    message, model = turn(sentence, [*_read_value(name, measure, language), _compose(_value("o_1", "r_1", measure),
                                                                           language=language),
                                     _translator(language, lambda text: text.replace(value, changed))])
    _valid(message)
    assert "language" not in message and "english" not in message
    assert not any(text.startswith(MARK[language]) for _path, text in text_slots(message))
    assert message["blocks"][0]["fallback_text"] == message["claims"][0]["text"]
    assert len(model.requests) == 4  # it was asked, and its answer was not used
    assert message["trace"][-1]["summary"] == f"answer kept in English: saying it in {language} changed a number"
    assert message["trace"][-1]["ok"] is False


@pytest.mark.parametrize("language", ["en", "en-GB", None])
@pytest.mark.parametrize("name", ["app01", "app02"])
def test_an_english_question_asks_the_model_nothing_more(turn, store, ctx, kit, language, name):
    measure = kit.seed_cpu(store, ctx)
    # a fourth model call would find no scripted answer and fail the turn
    message, model = turn(f"What was the CPU of {name} today?",
                          [*_read_value(name, measure), _compose(_value("o_1", "r_1", measure), language=language)])
    _valid(message)
    assert len(model.requests) == 3 and message["usage"]["model_calls"] == 3
    assert "language" not in message and "english" not in message
    assert message["blocks"][0]["fallback_text"].startswith(f"CPU of {name} today so far")


def test_a_model_that_fails_to_translate_keeps_the_english_answer(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, _ = turn("Jaké bylo dnes vytížení CPU na app01?", [
        *_read_value("app01", measure, "cs"), _compose(_value("o_1", "r_1", measure), language="cs"),
        AdapterError("timeout", "The language model did not answer within 30 s.")])
    _valid(message)
    assert "language" not in message
    assert message["trace"][-1]["summary"].startswith("answer kept in English: the model could not say it in cs")


def test_a_question_and_its_options_are_asked_in_czech_and_a_click_keeps_the_language(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    asked, _ = turn("Jaké je dnes vytížení CPU na db01?", [
        tool_calls(("search_objects", {"query": "db01"})),
        _compose(_value("o_1", "r_9", measure), language="cs"), _translator("cs")])
    _valid(asked)
    block = asked["blocks"][0]
    assert block["type"] == "question" and asked["language"] == "cs"
    config = block["config"]
    assert config["question"] == 'Česky: Several objects match "db01". Which one do you mean?'
    assert [one["label"] for one in config["options"]] == ["Česky: db01 · vmware · under cluster-a",
                                                           "Česky: db01 · hyperv · under host-b"]
    # what the click is resolved against keeps the English, and the option ids stay the same
    [question] = store.open_questions(ctx)
    assert [one["label"] for one in question.claim["options"]] == ["db01 · vmware · under cluster-a",
                                                                   "db01 · hyperv · under host-b"]
    option = config["options"][0]["id"]
    # the click carries no words; the model names no language, the conversation's own is kept
    answer, model = turn("", [
        tool_calls(("read_metrics", {"subject": {"object_ref": "o_1"}, "measure_ref": measure,
                                     "period": {**TODAY, "words": "dnes"}})),
        _compose(_value("o_1", "r_1", measure)), _translator("cs")],
        answer_to={"question_id": question.question_id, "option_id": option})
    _valid(answer)
    assert answer["language"] == "cs" and answer["blocks"][0]["fallback_text"].startswith("Česky: CPU of db01")
    # the model read the earlier answer in English
    said = json.dumps(model.requests[0]["messages"], ensure_ascii=False)
    assert "Several objects match" in said and "Česky" not in said


def test_the_next_turn_reads_the_earlier_answer_in_english(turn, store, ctx, kit, world):
    measure = kit.seed_cpu(store, ctx)
    first, _ = turn("Jaké bylo dnes vytížení CPU na app01?", [
        *_read_value("app01", measure, "cs"), _compose(_value("o_1", "r_1", measure), language="cs"), _translator("cs")])
    assert first["language"] == "cs"
    kit.looks_up(world)
    second, model = turn("What was the CPU of app02 today?", [
        tool_calls(("search_objects", {"query": "app02"})),
        tool_calls(("capabilities", {"object_ref": "o_2", "query": "CPU"})),
        tool_calls(("read_metrics", {"subject": {"object_ref": "o_2"}, "measure_ref": measure, "period": TODAY})),
        _compose(_value("o_2", "r_2", measure), language="en")])
    # the sentence names its measure: looked up, so nothing is said as assumed
    assert not [badge for block in second["blocks"] for badge in block["badges"] if "Assumed" in badge["text"]]
    said = json.dumps(model.requests[0]["messages"], ensure_ascii=False)
    assert first["claims"][0]["text"] in said and "Česky" not in said


# what must stay as written, one class at a time, each over more than one object or form
@pytest.mark.parametrize("english, said, changed", [
    ("CPU of app01: average 25 %.", "Vytížení CPU na app01: průměr 26 %.", "a number"),
    ("Capacity of pool7 is 1.5 TB.", "Kapacita pool7 je 15 TB.", "a number"),
    ("CPU of app01: average 25 %.", "Vytížení CPU na App01: průměr 25 %.", "the name app01"),
    ("Serial number of compellent01.", "Sériové číslo compellent01u.", "the name compellent01"),
    ("Temperature of Switch01 is 38 °C.", "Teplota Switch01 je 38 stupňů.", "a unit"),
    ("Latency of vol3 is 4 ms.", "Latence vol3 jsou 4 sekundy.", "a unit"),
    ("latest 38 °C as of Sep 29 06:40.", "poslední 38 °C k 29. září 06:40.", "a time"),
    ("today so far (Sep 24 00:00-10:00, Europe/Prague)", "dnes (Sep 24 00:00-10:00, Evropa/Praha)",
     "the name Europe/Prague"),
    ("See [Tags](/docs/tags.html).", "Viz [Štítky](/docs/stitky.html).", "a link"),
    ("CPU of app01.", "", "a text came back empty"),
])
def test_a_change_of_what_stays_as_written_is_found(english, said, changed):
    kept = Kept(names=("app01", "compellent01", "Switch01", "vol3", "pool7", "Europe/Prague"),
                units=("%", "°C", "ms", "TB"))
    assert what_changed(english, said, kept) == changed


@pytest.mark.parametrize("english, said", [
    ("CPU of app01 and app02: 25 % and 40.5 %.", "Vytížení CPU: app02 40.5 %, app01 25 %."),
    ("Temperature of Switch01 is 38.5 °C as of Sep 29 06:40.", "Teplota Switch01 je 38,5 °C (Sep 29 06:40)."),
    ("Latency of vol3 is 4 ms.", "Latence vol3 je 4 ms."),
])
def test_a_translation_that_keeps_every_mark_passes(english, said):
    kept = Kept(names=("app01", "app02", "Switch01", "vol3"), units=("%", "°C", "ms"))
    assert what_changed(english, said, kept) is None


def test_the_names_units_and_zones_to_keep_come_from_the_message():
    message = {"blocks": [{"config": {"subject": {"label": "esx-7", "item_id": "i-1"},
                                      "rows_inline": [[{"text": "lun 12", "item_id": "i-2"}]],
                                      "window": {"label": "today so far", "from": 1, "to": 2,
                                                 "timezone": "Europe/Prague", "assumed": False},
                                      "value": {"number": 3, "unit": "GB", "text": "3 GB"}}}],
               "claims": [{"value": {"number": 3, "unit": "GB"}}]}
    kept = kept_of(message, known=["cluster-a"])
    assert set(kept.names) == {"cluster-a", "esx-7", "lun 12", "Europe/Prague"}
    assert kept.units == ("GB",)


def test_code_reads_the_english_wherever_a_text_was_translated():
    message = {"blocks": [{"id": "b_1", "type": "text", "title": "Health", "fallback_text": "app01 is OK.",
                           "badges": [{"kind": "note", "text": "Times are in UTC."}],
                           "config": {"markdown": "app01 is OK.", "citations": []}},
                          {"id": "b_2", "type": "question", "title": None, "fallback_text": "Which one?",
                           "badges": [], "config": {"question": "Which one?", "options": [
                               {"id": "a", "label": "db01 · vmware", "hint": None}], "allow_free_text": False}}],
               "standing": {"text": "Carrying: app01", "refs": ["o_1"]}}
    slots = text_slots(message)
    assert [path for path, _text in slots] == [
        ("blocks", 0, "title"), ("blocks", 0, "fallback_text"), ("blocks", 0, "badges", 0, "text"),
        ("blocks", 0, "config", "markdown"), ("blocks", 1, "fallback_text"), ("blocks", 1, "config", "question"),
        ("blocks", 1, "config", "options", 0, "label"), ("standing", "text")]
    said = said_in(message, "cs", [(path, f"CS {text}") for path, text in slots])
    assert said["language"] == "cs" and len(said["english"]) == len(slots)
    assert said["blocks"][1]["config"]["options"][0] == {"id": "a", "label": "CS db01 · vmware", "hint": None}
    assert message["blocks"][0]["title"] == "Health"  # the English message itself is left as it was
    assert english_of(said) == message


@pytest.mark.parametrize("value, code", [("cs", "cs"), ("CS", "cs"), ("pt-BR", "pt-BR"), ("Czech", None),
                                         ("", None), (None, None), ("c", None)])
def test_a_language_is_read_only_as_a_language_code(value, code):
    assert language_code(value) == code


@pytest.mark.parametrize("code, english", [("en", True), ("en-US", True), (None, True), ("cs", False),
                                           ("de", False)])
def test_english_is_english_whatever_its_region(code, english):
    assert is_english(code) is english


def _card(title: str, sentence: str) -> dict:
    return {"blocks": [{"id": "b_1", "type": "text", "title": title, "fallback_text": sentence, "badges": [],
                        "config": {"markdown": sentence, "citations": []}}], "claims": [], "standing": None}


def _translate(message: dict, adapter: ScriptedAdapter, *, max_output_tokens: int = 2000):
    return translate(message, "cs", adapter=adapter, profile_id="P-TEST", max_output_tokens=max_output_tokens,
                     timeout_s=10.0, metadata={"thread_id": None, "turn_seq": 1, "call_no": 4}, known=["app01"])


@pytest.mark.parametrize("message, max_output_tokens, note", [
    (_card("app01", "app01"), 2000, "nothing to say in cs: the answer holds no words"),
    (_card("app01", "25 % · 40.5 %"), 2000, "nothing to say in cs: the answer holds no words"),
    (_card("Health", "app01 is OK. " * 60), 100, "answer kept in English: too long to say in cs in one pass"),
])
def test_an_answer_with_no_words_or_too_many_asks_the_model_nothing(message, max_output_tokens, note):
    model = ScriptedAdapter([])  # any call would fail the test
    said = _translate(message, model, max_output_tokens=max_output_tokens)
    assert said.note == note and said.message is message and model.requests == []


@pytest.mark.parametrize("answer", [
    tool_calls((SAY_TOOL, {"texts": ["Zdraví"]})),  # one text of two
    tool_calls(("compose_answer", {"claims": []})),  # another tool
    tool_calls((SAY_TOOL, {"texts": "not a list"})),
])
def test_an_answer_that_does_not_hand_back_every_text_keeps_the_english(answer):
    message = _card("Health", "app01 is OK.")
    said = _translate(message, ScriptedAdapter([answer]))
    assert said.message is message and not said.ok
    assert said.note == "answer kept in English: the model did not hand back every text in cs"
