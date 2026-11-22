"""Checks the round-4 prompt rules replaced their old wording (never both at once)."""

from __future__ import annotations

from pyxbotagent.agent import prompt
from pyxbotagent.agent.loop import STEP_NOTES
from pyxbotagent.compose import COMPOSED_KINDS


def _text() -> str:
    return prompt.instructions(COMPOSED_KINDS)


def test_names_given_in_part_are_searched_as_a_set():
    text = _text()
    assert "never turn 'starts with SIM' into the name 'SIM', nor widen it to contains" in text
    assert "summary.name_filter says the operation was not confirmed" in text
    assert "only asks to find or list what wears some words is answered with the found set" in text
    assert "prefix, suffix or contains answers the set" in prompt.tool_description("search_objects")


def test_a_word_that_is_a_class_and_a_kind_is_never_chosen_for_the_person():
    assert "read both readings and draft both" in _text()


def test_a_measure_in_several_units_is_asked_about_and_never_picked_silently():
    text = _text()
    assert "never pick one silently" in text
    assert "read the percent one" not in text  # the old silent default is gone


def test_a_course_is_drafted_without_a_pick_and_a_pick_only_for_a_named_statistic():
    text = _text()
    assert "draft the value over it without row.pick" in text
    assert "Send row.pick only for the statistic the person named" in text
    assert "only for the statistic the person named (no pick: the course with its average and peak)" in text


def test_a_list_shown_whole_is_answered_as_shown():
    text = _text()
    assert "is read with read_result at offset N and answered with one count draft over it" in text
    assert "never draft its first page again" in text


def test_a_call_already_tried_is_not_made_again():
    assert "is not made again with the same arguments" in _text()


def test_what_is_x_is_a_card_of_its_properties_never_an_existence_over_the_search():
    text = _text()
    assert "never an existence over the search result for this question" in text
    assert "'what is X' is answered from it" not in text  # the one-line existence over the search is gone
    assert "for 'what is X', every property ref capabilities offers for X" in prompt.tool_description(
        "read_properties")


def test_a_withheld_metric_and_an_unconfirmed_unit_are_said():
    text = _text()
    assert "names the asked metric as withheld" in text and "answer with no other metric in its place" in text
    assert "never converted; the answer says once that the unit is not confirmed" in text


def test_the_reports_door_says_it_keeps_only_enabled_reports():
    assert "keeps only the enabled reports" in prompt.tool_description("reports")


def test_each_rule_is_said_once_and_the_braces_survive():
    text = _text()
    for said in ("name_op:", "never pick one silently", "already tried", "without row.pick"):
        assert text.count(said) == 1, said
    assert "{{" not in text and "}}" not in text


def test_the_about_step_has_a_sentence_of_its_own():
    named, bare = STEP_NOTES["about"]
    assert named is None and bare == "Checking what I can help with…"
