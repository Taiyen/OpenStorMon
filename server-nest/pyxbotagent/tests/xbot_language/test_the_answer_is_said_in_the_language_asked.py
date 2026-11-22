"""A question is answered in its own language. compose_answer always names the language (the schema requires it); a
call that names none is refused once with a one-line hint, never when the refusal could cost the answer. Texts the
model hands back still in English are asked once more, and an English question asks the model nothing more. Whole
turns run through the shared turn fixture (tests/conftest.py); every name and number is made up."""

from __future__ import annotations

import json
from typing import Any

import pytest

from pyxbotagent.adapters import ScriptedAdapter
from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.loop import LANGUAGE_MISSING, LoopLimits, run_loop
from pyxbotagent.agent.prompt import chat_message
from pyxbotagent.agent.translation import SAY_TOOL, translate
from pyxbotagent.core import schemas
from pyxbotagent.core.language import text_slots
from pyxbotagent.tools.registry import Registry

TODAY = {"kind": "calendar", "calendar": "today"}
LEFT_OUT = object()
MARK = "Česky: "
# the same class of question over two objects
CZECH = [("app01", "Jaké bylo dnes průměrné vytížení CPU na app01?"),
         ("app02", "Jaké bylo dnes vytížení CPU na app02?")]


def _read(name: str, measure: str, words: str | None = None) -> list:
    """The read a model sends, with the person's own words for today when the sentence says it in Czech."""
    period = {**TODAY, "words": words} if words else TODAY
    return [tool_calls(("search_objects", {"query": name})),
            tool_calls(("read_metrics", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": period}))]


def _compose(measure: str, language: Any = LEFT_OUT) -> dict:
    args: dict[str, Any] = {"claims": [{"kind": "value", "result_refs": ["r_1"], "measure_ref": measure,
                                        "row": {"object_ref": "o_1"}}]}
    if language is not LEFT_OUT:
        args["language"] = language
    return tool_calls(("compose_answer", args))


def _translator(request: dict) -> dict:
    asked = json.loads(request["messages"][-1]["content"])
    return tool_calls((SAY_TOOL, {"texts": [MARK + one for one in asked["texts"]]}))


def _echo(request: dict) -> dict:
    """A model that hands every text back as it was given, in English."""
    return tool_calls((SAY_TOOL, {"texts": json.loads(request["messages"][-1]["content"])["texts"]}))


def _refusals(message: dict) -> list[str]:
    return [step["summary"] for step in message["trace"] if step["kind"] == "tool" and not step["ok"]]


@pytest.mark.parametrize("name, sentence", CZECH)
def test_a_czech_question_named_czech_is_said_in_czech(turn, store, ctx, kit, name, sentence):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn(sentence, [*_read(name, measure, "dnes"), _compose(measure, "cs"), _translator])
    assert message["language"] == "cs"
    assert all(text.startswith(MARK) for _path, text in text_slots(message))
    assert len(model.requests) == 4 and model.requests[-1]["tool_choice"] == {"name": SAY_TOOL}
    assert not _refusals(message)


@pytest.mark.parametrize("missing", [LEFT_OUT, "", None, "Czech"])
@pytest.mark.parametrize("name, sentence", CZECH)
def test_a_compose_without_a_language_is_refused_once_and_then_said_in_czech(turn, store, ctx, kit, name, sentence,
                                                                             missing):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn(sentence, [*_read(name, measure, "dnes"), _compose(measure, missing), _compose(measure, "cs"),
                                     _translator], scripted_language=None)
    [refused] = _refusals(message)
    assert refused == f"compose_answer refused (malformed_request): {LANGUAGE_MISSING}"
    assert LANGUAGE_MISSING in json.dumps(model.requests[3]["messages"][-1], ensure_ascii=False)
    assert "\n" not in LANGUAGE_MISSING  # one line
    assert message["language"] == "cs" and len(model.requests) == 5


@pytest.mark.parametrize("language", ["en", "en-GB"])
@pytest.mark.parametrize("name", ["app01", "app02"])
def test_an_english_question_asks_the_model_nothing_more(turn, store, ctx, kit, name, language):
    measure = kit.seed_cpu(store, ctx)
    # a fourth model call would find no scripted answer and fail the turn
    message, model = turn(f"What was the CPU of {name} today?", [*_read(name, measure), _compose(measure, language)],
                          scripted_language=None)
    assert len(model.requests) == 3 and message["usage"]["model_calls"] == 3
    assert "language" not in message and not _refusals(message)
    assert message["blocks"][0]["fallback_text"].startswith(f"CPU of {name} today so far")


def test_a_model_that_never_names_the_language_is_asked_once_and_answered_in_english(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn("What was the CPU of app01 today?",
                          [*_read("app01", measure), _compose(measure), _compose(measure)], scripted_language=None)
    assert len(_refusals(message)) == 1 and len(model.requests) == 4
    assert "language" not in message and message["blocks"][0]["fallback_text"].startswith("CPU of app01")


@pytest.mark.parametrize("left_s, request_timeout_s", [(12.0, 30.0), (25.0, 60.0)])
def test_a_turn_short_of_time_takes_the_drafts_without_a_language(tctx, store, left_s, request_timeout_s):
    # one more model call would not fit: the answer is never lost for a missing language
    drafts = {"claims": [{"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported"}]}
    model = ScriptedAdapter([tool_calls(("compose_answer", drafts))], language=None)
    out = run_loop(adapter=model, profile_id="P-GPT41", messages=[chat_message("user", "Jak se máš?")],
                   tools=[{"name": "compose_answer"}], registry=Registry(), tctx=tctx, store=store, ng=None,
                   limits=LoopLimits(request_timeout_s=request_timeout_s), checkpoint=lambda: None,
                   remaining_s=lambda: left_s, clock=tctx.now, turn_seq=1, thread_id=None)
    assert out.end == "composed" and out.language is None and len(model.requests) == 1


@pytest.mark.parametrize("name, sentence", CZECH)
def test_texts_handed_back_in_english_are_asked_once_more(turn, store, ctx, kit, name, sentence):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn(sentence, [*_read(name, measure, "dnes"), _compose(measure, "cs"), _echo, _translator])
    assert message["language"] == "cs" and len(model.requests) == 5
    assert "handed the texts back in English" in model.requests[-1]["messages"][0]["content"]
    assert "handed the texts back in English" not in model.requests[-2]["messages"][0]["content"]
    notes = [step["summary"] for step in message["trace"] if step["kind"] == "check"]
    assert "the model handed the texts back in English, not in cs; asked once more" in notes
    assert notes[-1].startswith("answer said in cs")


def test_texts_handed_back_in_english_twice_keep_the_english_answer_and_say_why(turn, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    message, model = turn(CZECH[0][1], [*_read("app01", measure, "dnes"), _compose(measure, "cs"), _echo, _echo])
    assert "language" not in message and len(model.requests) == 5
    assert message["trace"][-1]["summary"] == ("answer kept in English: the model handed the texts back in English, "
                                               "not in cs")
    assert message["trace"][-1]["ok"] is False


def test_a_lone_word_that_reads_the_same_in_both_languages_is_no_echo():
    message = {"blocks": [{"id": "b_1", "type": "text", "title": "CPU", "fallback_text": "app01 is busy.",
                           "badges": [], "config": {"markdown": "app01 is busy.", "citations": []}}],
               "claims": [], "standing": None}
    model = ScriptedAdapter([tool_calls((SAY_TOOL, {"texts": ["CPU", "app01 je vytížený."]}))])
    said = translate(message, "cs", adapter=model, profile_id="P-TEST", max_output_tokens=2000, timeout_s=10.0,
                     metadata={"thread_id": None, "turn_seq": 1, "call_no": 4}, known=["app01"])
    assert said.ok and not said.echoed and said.message["language"] == "cs"


def test_compose_answer_requires_the_language():
    ref = schemas.tool_input_ref("compose_answer")
    drafts = [{"kind": "unavailable", "result_refs": [], "unavailable_reason": "unsupported"}]
    assert schemas.errors({"claims": drafts}, ref) == ["(root): 'language' is a required property"]
    assert not schemas.errors({"claims": drafts, "language": "cs"}, ref)
