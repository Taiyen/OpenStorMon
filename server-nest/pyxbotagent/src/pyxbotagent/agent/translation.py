"""The answer said in the language of the question: one pass of the turn's own model over the finished message's
texts (pyxbotagent.core.language), then a check that every number, name, unit, time and link stayed as written.
Any change, or no usable answer, keeps the English message; texts handed back still in English are asked once more
(Translation.echoed)."""

from __future__ import annotations

import json
import re
import time
from collections import Counter
from dataclasses import dataclass
from datetime import datetime
from functools import lru_cache
from typing import Any, Iterable, Sequence

from ..adapters.base import AdapterError, ChatAdapter
from ..core.language import said_in, text_slots
from ..core.tokens import estimate_tokens
from .prompt import chat_message

SAY_TOOL = "say_in_language"
#: What the person reads while the answer is put into their language.
TRANSLATING_NOTE = "Writing the answer in the language of the question…"
#: Output tokens a translation takes per estimated token of English (the estimate over-counts about that much).
OUTPUT_PER_INPUT = 1
#: A translation longer than this many times its English (plus a little) is an answer, not a translation.
LONGEST_SHARE = 4
LONGEST_EXTRA = 200

RULES = ("You translate the texts of an answer about a monitored IT installation from English into the language "
         "{language} (a BCP 47 code) and hand them back with {tool}: one text for each text given, in the same "
         "order. Translate only: never add, drop, merge, shorten or answer anything. Copy exactly as written: every "
         "number, every name in keep_as_written, every unit, every time and date ('Sep 24 10:00'), every time zone, "
         "every link and every markdown mark ([text](link), **, `code`, list marks). Say the rest in plain, "
         "natural words of that language; no text comes back in English.")
#: Said beside the rules when the model's last answer handed the texts back as they were given.
AGAIN = " Your last answer handed the texts back in English, as given: this time say each one in {language}."

_DIGITS = re.compile(r"\d+")
_LINKS = re.compile(r"\]\(([^)\s]+)\)|(https?://[^\s)\]>]+)")


@lru_cache(maxsize=1)
def _times() -> re.Pattern[str]:
    """A time as the composer writes it ('Sep 24 10:00', 'Jan 1, 2024 01:00'), or a clock time alone."""
    months = "|".join(datetime(2000, month, 1).strftime("%b") for month in range(1, 13))
    return re.compile(rf"\b(?:{months}) \d{{1,2}}(?:, \d{{4}})? \d{{2}}:\d{{2}}\b|\b\d{{1,2}}:\d{{2}}\b")


@dataclass(frozen=True)
class Kept:
    """What a translation must leave as written, besides numbers, times and links."""

    names: tuple[str, ...] = ()
    units: tuple[str, ...] = ()


def _found(pattern: re.Pattern[str], text: str) -> Counter[str]:
    return Counter("".join(one) if isinstance(one, tuple) else one for one in pattern.findall(text))


def _names(text: str, names: Sequence[str]) -> Counter[str]:
    """How often each name stands in the text as a whole word; a longer name is counted before a name inside it."""
    counts: Counter[str] = Counter()
    for name in sorted(names, key=len, reverse=True):
        pattern = re.compile(rf"(?<!\w){re.escape(name)}(?!\w)")
        found = len(pattern.findall(text))
        if found:
            counts[name] = found
            text = pattern.sub(" ", text)
    return counts


def _units(text: str, units: Sequence[str]) -> Counter[str]:
    """How often each unit follows a number."""
    return Counter({unit: len(re.findall(rf"\d[   ]?{re.escape(unit)}(?!\w)", text)) for unit in units})


def what_changed(english: str, said: Any, kept: Kept) -> str | None:
    """What a translation changed of what must stay as written, in words for the trace; None when nothing did."""
    if not isinstance(said, str) or not said.strip():
        return "a text came back empty"
    if len(said) > LONGEST_SHARE * len(english) + LONGEST_EXTRA:
        return "a text came back far longer than its English"
    if _found(_LINKS, english) != _found(_LINKS, said):
        return "a link"
    if _found(_times(), english) != _found(_times(), said):
        return "a time"
    before, after = _names(english, kept.names), _names(said, kept.names)
    if before != after:
        name = next(one for one in (before | after) if before[one] != after[one])
        return f"the name {name}"
    if _units(english, kept.units) != _units(said, kept.units):
        return "a unit"
    if _found(_DIGITS, english) != _found(_DIGITS, said):
        return "a number"
    return None


def _walk(value: Any) -> Iterable[dict[str, Any]]:
    if isinstance(value, dict):
        yield value
        for one in value.values():
            yield from _walk(one)
    elif isinstance(value, list):
        for one in value:
            yield from _walk(one)


def kept_of(message: dict[str, Any], known: Iterable[str] = ()) -> Kept:
    """The names (objects the message or the conversation names, time zones) and units the message carries."""
    names: list[str] = list(known)
    units: list[str] = []
    for one in _walk({key: message.get(key) for key in ("blocks", "claims")}):
        if "item_id" in one:
            names += [one.get("label"), one.get("text"), one.get("name")]  # an object as a block or a row names it
        names.append(one.get("timezone"))
        units.append(one.get("unit"))

    def usable(values: list[Any], shortest: int) -> tuple[str, ...]:
        return tuple(dict.fromkeys(value.strip() for value in values if isinstance(value, str)
                                   and len(value.strip()) >= shortest and not value.strip().isdigit()))

    return Kept(names=usable(names, 2), units=usable(units, 1))


@dataclass
class Translation:
    """The message the person reads, what the trace says of how it came to be, and the model's answer (if asked)."""

    message: dict[str, Any]
    note: str
    ok: bool
    request: dict[str, Any] | None = None
    response: dict[str, Any] | None = None
    ms: int = 0
    #: The model handed the texts back in English, unchanged: worth asking once more.
    echoed: bool = False


def say_tool(count: int) -> dict[str, Any]:
    return {"name": SAY_TOOL, "description": "Hands back every text, in the order given, in the asked language.",
            "parameters": {"type": "object", "additionalProperties": False, "required": ["texts"],
                           "properties": {"texts": {"type": "array", "items": {"type": "string"},
                                                    "minItems": count, "maxItems": count}}}}


def request_of(texts: Sequence[str], language: str, kept: Kept, *, profile_id: str, max_output_tokens: int,
               metadata: dict[str, Any], again: bool = False) -> dict[str, Any]:
    names = [name for name in kept.names if any(name in text for text in texts)]
    asked = json.dumps({"language": language, "keep_as_written": names, "texts": list(texts)}, ensure_ascii=False)
    rules = RULES.format(language=language, tool=SAY_TOOL) + (AGAIN.format(language=language) if again else "")
    return {"profile_id": profile_id,
            "messages": [chat_message("system", rules), chat_message("user", asked)],
            "tools": [say_tool(len(texts))], "tool_choice": {"name": SAY_TOOL},
            "max_output_tokens": max_output_tokens, "stream": False, "metadata": metadata}


def _texts_of(response: dict[str, Any]) -> Any:
    call = next((one for one in response.get("tool_calls") or [] if one.get("name") == SAY_TOOL), None)
    if call is None or not call.get("arguments_valid", True):
        return None
    texts = (call.get("arguments") or {}).get("texts")
    if isinstance(texts, str):  # some models send a list as its JSON text
        try:
            texts = json.loads(texts)
        except ValueError:
            return None
    return texts


def _echoed(texts: Sequence[str], said: Sequence[Any]) -> bool:
    """Every text of more than one word came back exactly as given (a lone word may read the same in both)."""
    sentences = [(english, one) for english, one in zip(texts, said) if len(english.split()) > 1]
    return bool(sentences) and all(english == one for english, one in sentences)


def translate(message: dict[str, Any], language: str, *, adapter: ChatAdapter, profile_id: str,
              max_output_tokens: int, timeout_s: float, metadata: dict[str, Any],
              known: Iterable[str] = (), again: bool = False) -> Translation:
    """The message said in `language`, or the English message with why it stayed English; `again` asks once more
    after an answer that handed the texts back in English."""
    kept = kept_of(message, known)
    slots = [(path, text) for path, text in text_slots(message)
             if any(char.isalpha() for char in text) and text.strip() not in kept.names]
    texts = list(dict.fromkeys(text for _path, text in slots))
    if not texts:
        return Translation(message, f"nothing to say in {language}: the answer holds no words", ok=True)
    if OUTPUT_PER_INPUT * sum(estimate_tokens(one) for one in texts) > max_output_tokens:
        return Translation(message, f"answer kept in English: too long to say in {language} in one pass", ok=False)
    request = request_of(texts, language, kept, profile_id=profile_id, max_output_tokens=max_output_tokens,
                         metadata=metadata, again=again)
    started = time.monotonic()
    try:
        response = adapter.complete(request, timeout_s=timeout_s)
    except AdapterError as exc:
        return Translation(message, f"answer kept in English: the model could not say it in {language} "
                                    f"({exc.message})", ok=False, ms=int((time.monotonic() - started) * 1000))
    ms = int(response.get("latency_ms") or (time.monotonic() - started) * 1000)
    said = _texts_of(response)
    if not isinstance(said, list) or len(said) != len(texts):
        return Translation(message, f"answer kept in English: the model did not hand back every text in {language}",
                           ok=False, request=request, response=response, ms=ms)
    for english, one in zip(texts, said):
        changed = what_changed(english, one, kept)
        if changed is not None:
            return Translation(message, f"answer kept in English: saying it in {language} changed {changed}",
                               ok=False, request=request, response=response, ms=ms)
    if _echoed(texts, said):
        return Translation(message, f"answer kept in English: the model handed the texts back in English, not in "
                                    f"{language}", ok=False, request=request, response=response, ms=ms, echoed=True)
    by_text = dict(zip(texts, said))
    return Translation(said_in(message, language, [(path, by_text[text]) for path, text in slots]),
                       f"answer said in {language}: {len(texts)} text(s), every number, name, unit, time and link "
                       "as written", ok=True, request=request, response=response, ms=ms)


__all__ = ["Kept", "SAY_TOOL", "TRANSLATING_NOTE", "Translation", "kept_of", "request_of", "say_tool", "translate",
           "what_changed"]
