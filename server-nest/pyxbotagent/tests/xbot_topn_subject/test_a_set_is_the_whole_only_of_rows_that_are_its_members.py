"""A set is a ranking's whole only when each ranked row is one of its members and it holds every one ranked."""

from __future__ import annotations

from pyxbotagent.agent import prompt
from pyxbotagent.core.refs import Subject
from pyxbotagent.core.threads import working_state

from .conftest import ranking_lines
from .test_the_ranked_whole_beside_the_rows_shown import (READ, SCOPE, TOP, TOP3, VMS, answered, ranking, result, said,
                                                          selection)
from .test_zz_review5_event_ranking import _top3_events_of_146_vms

EVENTS_READ = {"scope": SCOPE, "period": {"kind": "calendar", "calendar": "today"}, "order": "newest_first"}


def test_events_read_for_a_held_set_are_taken_from_their_own_stored_result(store, ctx, clock, fake_ng):
    _asked, text = _top3_events_of_146_vms(store, ctx, clock, fake_ng)
    assert ranking_lines(text) == [
        "- Ranking: the 3 shown are the first 3 of the 8 that r_2 ranked (newest first by the time the alert fired) "
        'with alert_events {"subject": {"selection_ref": "s_1"}, "period": {"kind": "calendar", "calendar": '
        '"today"}}. Another place of that ranking (its other end, a place past the 3) is taken from all 8: '
        "read_result r_2, which holds them all in that order."]


def test_events_of_a_scope_are_taken_from_the_stored_result_that_holds_them_all():
    results = [result("r_1", "alert_events", EVENTS_READ, Subject(scope=SCOPE), 8, row_kind="event")]
    records = [said(1, "the 3 newest alert events of VMs"), answered(1, [ranking("r_1", TOP, None, 8)])]
    state = working_state(records, turn_seq=2, objects=VMS, selections=[], results=results)
    [line] = ranking_lines(prompt.working_state_text(state, objects=VMS, selections=[]))
    assert line.endswith("is taken from all 8: read_result r_1, which holds them all in that order.")


def test_a_held_set_smaller_than_what_was_ranked_is_not_its_whole():
    fewer = selection("s_1", "list_objects", {"scope": SCOPE}, list(range(1, 9)), "r_1")
    args = {"subject": {"selection_ref": "s_1"}, "measure_ref": "m_1", "period": {"kind": "latest"}, "ordering": TOP3}
    results = [result("r_1", "list_objects", {"scope": SCOPE}, Subject(scope=SCOPE), 8, row_kind="object"),
               result("r_2", "read_metrics", args, Subject(selection_ref="s_1"), 3)]
    records = [said(1, "Top 3 VMs by CPU"), answered(1, [ranking("r_2", TOP, None, 10)])]
    state = working_state(records, turn_seq=2, objects=VMS, selections=[fewer], results=results)
    [whole] = state.ranked
    assert whole.selection_ref is None and "s_1" not in state.subject_refs
    [line] = ranking_lines(prompt.working_state_text(state, objects=VMS, selections=[fewer]))
    assert line.endswith("is taken from all 10: make that call again with its direction or limit changed.")


def test_rows_that_are_not_one_object_each_name_no_set_whatever_tool_read_them():
    held = selection("s_1", "list_objects", {"scope": SCOPE}, list(range(1, 11)), "r_1")
    args = {"subject": {"selection_ref": "s_1"}, "measure_ref": "m_1", "period": {"kind": "latest"}, "ordering": TOP3}
    results = [result("r_1", "list_objects", {"scope": SCOPE}, Subject(scope=SCOPE), 10, row_kind="object"),
               result("r_2", "read_metrics", args, Subject(selection_ref="s_1"), 3, row_kind="alert")]
    records = [said(1, "Top 3 by CPU"), answered(1, [ranking("r_2", TOP, None, 10)])]
    state = working_state(records, turn_seq=2, objects=VMS, selections=[held], results=results)
    [line] = ranking_lines(prompt.working_state_text(state, objects=VMS, selections=[held]))
    assert "read s_1" not in line and "s_1" not in state.subject_refs
    assert line.endswith("is taken from all 10: make that call again with its direction or limit changed.")


def test_counterpart_a_cut_ranking_with_no_read_that_reaches_all_it_ranked_says_no_line():
    results = [result("r_1", "alert_events", EVENTS_READ, Subject(scope=SCOPE), 8, row_kind="event")]
    records = [said(1, "the 3 newest alert events of VMs"), answered(1, [ranking("r_1", TOP, None, 20)])]
    state = working_state(records, turn_seq=2, objects=VMS, selections=[], results=results)
    # the stored result keeps 8 of the 20 and its call has no ordering to change
    assert "- Ranking:" not in prompt.working_state_text(state, objects=VMS, selections=[])


def test_counterpart_a_measured_ranking_over_a_held_set_of_all_it_ranked_names_that_set():
    held = selection("s_1", "list_objects", {"scope": SCOPE}, list(range(1, 11)), "r_1")
    args = {**READ, "subject": {"selection_ref": "s_1"}, "ordering": TOP3}
    results = [result("r_1", "list_objects", {"scope": SCOPE}, Subject(scope=SCOPE), 10, row_kind="object"),
               result("r_2", "read_metrics", args, Subject(selection_ref="s_1"), 3)]
    records = [said(1, "Top 3 VMs by CPU"), answered(1, [ranking("r_2", TOP, None, 10)])]
    state = working_state(records, turn_seq=2, objects=VMS, selections=[held], results=results)
    [line] = ranking_lines(prompt.working_state_text(state, objects=VMS, selections=[held]))
    assert line.endswith("is taken from all 10: read s_1, which holds them all, or make that call again with its "
                         "direction or limit changed.")
