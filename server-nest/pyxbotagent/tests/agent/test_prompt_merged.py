"""Checks the merged prompt instructions: each rule/draft shape said once, and old shortcuts don't creep back in."""

from __future__ import annotations

from pyxbotagent.agent import prompt
from pyxbotagent.compose import COMPOSED_KINDS


def _text() -> str:
    return prompt.instructions(COMPOSED_KINDS)


def _shape_line(kind: str) -> str:
    """The one line of the draft shapes that starts with the kind."""
    lines = [line for line in _text().split("\n") if line.startswith(f"- {kind}: ")]
    assert len(lines) == 1, kind
    return lines[0]


def _rule_numbers() -> list[int]:
    numbers = []
    for line in _text().split("\n"):
        head, dot, _rest = line.partition(". ")
        if dot and head.isdigit():
            numbers.append(int(head))
    return numbers


def test_every_draft_shape_is_said_once():
    text = _text()
    for kind in COMPOSED_KINDS:
        assert text.count(f"\n- {kind}: ") == 1, kind


def test_the_rules_are_numbered_once_and_in_order():
    numbers = _rule_numbers()
    assert numbers == list(range(1, len(numbers) + 1)) and len(numbers) >= 10


def test_a_map_is_counted_whole_and_never_drawn_as_edges():
    assert "topology (a map: its whole table of paths)" in _shape_line("count")
    assert "never relation drafts" in _shape_line("count")
    # counter-case: the relation shape no longer offers a map
    assert "topology" not in _shape_line("relation")


def test_a_failed_draft_is_put_right_or_refused_never_answered_by_another_question():
    text = _text()
    assert "put each right once" in text
    assert "never answer a different question than the person asked" in text
    assert "the other drafts stand" not in text  # old wording that let a silent refusal stand is gone


def test_nothing_is_changed_is_said_only_for_a_request_to_change():
    line = _shape_line("unavailable")
    assert "change_requested when the person asks to change something" in line and "only then" in line
    # counter-case: no other place of the instructions tells the person that nothing is changed
    assert _text().count("nothing is ever changed") == 1


def test_the_shortcuts_the_instructions_refuse_stay_refused():
    text = _text()
    # several containers of one name are not one scope, and what a kind records never picks the object
    assert "several objects of one kind wearing it are never one scope" in text
    assert "What NG records for a kind never picks a candidate" in text
    # a property is not health, and the newest sample outside the window is not its value
    assert "silent health is never replaced by the property" in text
    assert "never the value of the window" in text
    # a change has two readings, and a map or a page is never chosen or made up for the person
    assert "never choose silently" in text
    assert "Never pick a map for the person" in text and "Never make a link up" in text


def test_a_step_is_asked_only_of_measured_values():
    text = _text()
    assert "said of measured values are part of the question" in text
    # counter-case: a sentence that says no step gets none ("which reports run every day" is not a step)
    assert "Send no step the sentence does not ask for" in text


def test_the_single_option_is_decided_but_a_view_is_folded_only_on_proof():
    text = _text()
    assert "A question with a single option is not asked" in text
    assert "folded in only on NG's own proof" in text
    # counter-case: two objects NG lists one under the other are never one object
    assert "they are not one object - ask which one is meant" in text


def test_the_tool_descriptions_keep_their_examples_whole():
    metrics = prompt.tool_description("read_metrics")
    assert "{kind: previous}" in metrics and "{kind: start_to_end}" in metrics
    assert "change and direction" in metrics
    assert "step by step" in prompt.tool_description("read_series")
    assert "axis 'column'" in prompt.tool_description("narrow_selection")
    assert "as its ref says them" in prompt.tool_description("list_topology_types")
