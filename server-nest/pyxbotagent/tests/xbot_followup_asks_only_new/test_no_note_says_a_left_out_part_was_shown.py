"""No note on the follow-up answer says a part that was left out is shown."""

from __future__ import annotations

from .test_the_cores_then_threads_turns_replayed import _cores_turn, _threads_steps, shown_notes


def test_the_threads_answer_says_only_the_threads_as_shown(ask):
    refs: dict[str, str] = {}
    _cores_turn(ask, refs)
    second, _model = ask("and how many threads?", _threads_steps(refs))
    shown = shown_notes(second)
    assert not any("cores" in one.casefold() for one in shown), shown
