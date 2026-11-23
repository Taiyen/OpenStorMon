"""Step sentences name the product only as XorMon, never as NG."""

from __future__ import annotations

from pyxbotagent.agent import runner
from pyxbotagent.agent.loop import COMPOSING_NOTE, GENERIC_STEP_NOTE, NEXT_STEP_NOTE, STEP_NOTES
from pyxbotagent.agent.turns import UNDERSTANDING


def _words(sentence: str) -> set[str]:
    words, word = set(), ""
    for char in f"{sentence} ":
        if char.isalnum():
            word += char
        elif word:
            words.add(word)
            word = ""
    return words


def _sentences() -> list[str]:
    said = [UNDERSTANDING, NEXT_STEP_NOTE, COMPOSING_NOTE, GENERIC_STEP_NOTE, *runner.RUNNER_NOTES]
    for named, bare in STEP_NOTES.values():
        said += [one for one in (named, bare) if one]
    return said


def _other_names(sentence: str, others: list[str]) -> list[str]:
    return [name for name in others if name in _words(sentence)]


#: 7 Oct (Lukáš): the chat says the product as XorMon only; the DTO's XBOT_PRODUCT_NAME ("NG") is the UI's, its
#: change is left to the UI team.
PRODUCT_NAME, OTHER_NAMES = "XorMon", ["NG", "Xormon"]


def test_every_step_sentence_names_the_product_only_by_its_one_name():
    for sentence in _sentences():
        assert _other_names(sentence, OTHER_NAMES) == [], sentence
    assert any(PRODUCT_NAME in _words(sentence) for sentence in _sentences())


def test_counterexample_a_step_sentence_with_another_name_is_caught():
    assert _other_names("Looking it up in NG…", OTHER_NAMES) == ["NG"]
    assert _other_names("Reading the data from XorMon…", OTHER_NAMES) == []
