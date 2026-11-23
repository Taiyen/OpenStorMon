"""The working state keeps what a ranking was cut from beside the rows it showed, however the whole was read."""

from __future__ import annotations

from typing import Any

from pyxbotagent.agent import prompt
from pyxbotagent.core.ids import new_uuid
from pyxbotagent.core.refs import (Freshness, ObjectRef, Order, Origin, Recipe, Result, Selection, SelectionOrigin,
                                   Subject, pending_data)
from pyxbotagent.core.threads import MessageRecord, working_state
from pyxbotagent.testing import SAMPLE_NOW_MS, chat_context

from .conftest import ranking_lines

THREAD = chat_context().thread_id
NOW = SAMPLE_NOW_MS
SCOPE = {"platform": "vmware", "kind": "vm"}
READ = {"subject": {"scope": SCOPE}, "measure_ref": "m_1", "period": {"kind": "latest"}}
TOP3 = {"direction": "desc", "limit": 3}
ORDER = {"by": "cpu", "direction": "desc", "label": "highest average CPU first"}


def said(seq: int, text: str) -> MessageRecord:
    return MessageRecord(message_id=new_uuid(), thread_id=THREAD, seq=seq, role="user", text=text, created_at=NOW)


def answered(seq: int, claims: list[dict[str, Any]]) -> MessageRecord:
    return MessageRecord(message_id=new_uuid(), thread_id=THREAD, seq=seq, role="assistant", created_at=NOW,
                         message={"claims": claims, "blocks": [], "trace": []})


def ranking(result: str, shown: list[str], selection: str | None, of_total: int, *,
            passed: bool = True) -> dict[str, Any]:
    return {"kind": "ranking", "subject": {"object_refs": shown, "selection_ref": selection},
            "source": {"result_refs": [result]}, "verification": {"passed": passed}, "text": "Top.", "order": ORDER,
            "top": [{"position": n, "object_ref": ref} for n, ref in enumerate(shown, start=1)], "of_total": of_total}


def count(result: str, selection: str) -> dict[str, Any]:
    return {"kind": "count", "subject": {"object_refs": [], "selection_ref": selection},
            "source": {"result_refs": [result]}, "verification": {"passed": True}, "text": "Listed."}


def result(ref: str, tool: str, args: dict[str, Any], subject: Subject, rows: int, *,
           row_kind: str = "measurement") -> Result:
    return Result(ref=ref, tool=tool, recipe=Recipe(tool=tool, args=args), subject=subject, shape="rows",
                  row_count=rows, summary={"row_kind": row_kind}, complete=True, freshness=Freshness(read_at=NOW),
                  data=pending_data(NOW), created_at=NOW)


def vm(n: int, *, turn: int = 1) -> ObjectRef:
    return ObjectRef(ref=f"o_{n}", item_id=f"vm-{n}", platform="vmware", kind="vm", name=f"app-{n:02d}",
                     verified_by="listing", verified_at=NOW, status="determined", candidates_found=1,
                     origin=Origin(turn_seq=turn, how="listed", from_ref=None))


def selection(ref: str, tool: str, args: dict[str, Any], members: list[int], result_ref: str, *, turn: int = 1,
              derived: list[str] = ()) -> Selection:
    return Selection(ref=ref, recipe=Recipe(tool=tool, args=args), item_ids=[f"vm-{n}" for n in members],
                     order=Order(label="highest average CPU first"), complete=True, total_count=len(members),
                     origin=SelectionOrigin(turn_seq=turn, operation="tool", derived_from=list(derived)),
                     result_ref=result_ref, created_at=NOW)


VMS = [vm(n) for n in range(1, 11)]
TOP = ["o_1", "o_2", "o_3"]


def test_a_ranking_read_over_a_set_made_along_the_way_keeps_that_set_as_its_whole():
    listed = selection("s_1", "list_objects", {"scope": SCOPE}, list(range(1, 11)), "r_1")
    ranked_args = {"subject": {"selection_ref": "s_1"}, "measure_ref": "m_1", "period": {"kind": "latest"},
                   "ordering": TOP3}
    top = selection("s_2", "read_metrics", ranked_args, [1, 2, 3], "r_2", derived=["s_1"])
    results = [result("r_1", "list_objects", {"scope": SCOPE}, Subject(scope=SCOPE), 10),
               result("r_2", "read_metrics", ranked_args, Subject(selection_ref="s_1"), 3)]
    records = [said(1, "Top 3 VMs by CPU"), answered(1, [ranking("r_2", TOP, "s_2", 10)])]
    state = working_state(records, turn_seq=2, objects=VMS, selections=[listed, top], results=results)
    [whole] = state.ranked
    assert (whole.selection_ref, whole.shown, whole.total) == ("s_1", 3, 10)
    assert "s_1" in state.visible and "s_1" in state.subject_refs
    # the whole is what the ranking was about; its members it never showed are not taken as shown
    assert "o_7" not in state.visible
    assert (state.focus.selection_ref, state.focus.object_refs) == ("s_2", tuple(TOP))
    text = prompt.working_state_text(state, objects=VMS, selections=[listed, top])
    assert ranking_lines(text) == [
        "- Ranking: the 3 shown are the first 3 of the 10 that r_2 ranked (highest average CPU first) with "
        'read_metrics {"subject": {"selection_ref": "s_1"}, "measure_ref": "m_1", "period": {"kind": "latest"}, '
        '"ordering": {"direction": "desc", "limit": 3}}. Another place of that ranking (its other end, a place '
        "past the 3) is taken from all 10: read s_1, which holds them all, or make that call again with its "
        "direction or limit changed."]


def test_a_ranking_drafted_shorter_than_its_ordered_read_keeps_the_read_set_as_its_whole():
    args = {**READ, "ordering": {"direction": "desc", "limit": 10}}
    ordered = selection("s_1", "read_metrics", args, list(range(1, 11)), "r_1")
    results = [result("r_1", "read_metrics", args, Subject(scope=SCOPE), 10)]
    records = [said(1, "Top 3 VMs by CPU"), answered(1, [ranking("r_1", TOP, "s_1", 10)])]
    state = working_state(records, turn_seq=2, objects=VMS, selections=[ordered], results=results)
    [whole] = state.ranked
    assert whole.selection_ref == "s_1"
    text = prompt.working_state_text(state, objects=VMS, selections=[ordered])
    assert "read s_1, which holds them all" in text and "mean only" not in text


def test_a_ranking_drafted_from_a_read_without_an_ordering_is_not_told_to_add_one():
    everything = selection("s_1", "read_metrics", READ, list(range(1, 11)), "r_1")
    results = [result("r_1", "read_metrics", READ, Subject(scope=SCOPE), 10)]
    records = [said(1, "Top 3 VMs by CPU"), answered(1, [ranking("r_1", TOP, "s_1", 10)])]
    state = working_state(records, turn_seq=2, objects=VMS, selections=[everything], results=results)
    [line] = ranking_lines(prompt.working_state_text(state, objects=VMS, selections=[everything]))
    # the call has no direction or limit to change, and not every tool takes an ordering
    assert line.endswith("is taken from all 10: read s_1, which holds them all.")


def test_the_same_read_shown_before_the_ranking_is_its_whole_and_is_not_older():
    everything = selection("s_1", "read_metrics", READ, list(range(1, 11)), "r_1")
    ranked_args = {**READ, "ordering": TOP3}
    top = selection("s_2", "read_metrics", ranked_args, [1, 2, 3], "r_2", turn=2)
    results = [result("r_1", "read_metrics", READ, Subject(scope=SCOPE), 10),
               result("r_2", "read_metrics", ranked_args, Subject(scope=SCOPE), 3)]
    records = [said(1, "CPU of every VM"), answered(1, [count("r_1", "s_1")]),
               said(2, "and the top 3?"), answered(2, [ranking("r_2", TOP, "s_2", 10)])]
    state = working_state(records, turn_seq=3, objects=VMS, selections=[everything, top], results=results)
    [whole] = state.ranked
    assert whole.selection_ref == "s_1" and state.focus.turn_seq == 2
    assert state.older("s_1") is None


def test_counterpart_an_unranked_read_of_another_measure_is_not_the_whole():
    other = selection("s_1", "read_metrics", {**READ, "measure_ref": "m_2"}, list(range(1, 11)), "r_1")
    ranked_args = {**READ, "ordering": TOP3}
    top = selection("s_2", "read_metrics", ranked_args, [1, 2, 3], "r_2")
    results = [result("r_1", "read_metrics", {**READ, "measure_ref": "m_2"}, Subject(scope=SCOPE), 10),
               result("r_2", "read_metrics", ranked_args, Subject(scope=SCOPE), 3)]
    records = [said(1, "Top 3 VMs by CPU"), answered(1, [ranking("r_2", TOP, "s_2", 10)])]
    state = working_state(records, turn_seq=2, objects=VMS, selections=[other, top], results=results)
    [whole] = state.ranked
    assert whole.selection_ref is None and "s_1" not in state.visible
    text = prompt.working_state_text(state, objects=VMS, selections=[other, top])
    assert "is taken from all 10: make that call again with its direction or limit changed." in text


def test_counterpart_a_ranking_that_failed_its_checks_says_nothing_it_ranked():
    everything = selection("s_1", "read_metrics", READ, list(range(1, 11)), "r_1")
    ranked_args = {**READ, "ordering": TOP3}
    top = selection("s_2", "read_metrics", ranked_args, [1, 2, 3], "r_2")
    results = [result("r_1", "read_metrics", READ, Subject(scope=SCOPE), 10),
               result("r_2", "read_metrics", ranked_args, Subject(scope=SCOPE), 3)]
    records = [said(1, "Top 3 VMs by CPU"), answered(1, [ranking("r_2", TOP, "s_2", 10, passed=False)])]
    state = working_state(records, turn_seq=2, objects=VMS, selections=[everything, top], results=results)
    assert state.ranked == () and "s_1" not in state.visible
    assert "- Ranking:" not in prompt.working_state_text(state, objects=VMS, selections=[everything, top])


def test_counterpart_an_earlier_top_of_the_same_read_is_not_the_whole():
    top3 = selection("s_1", "read_metrics", {**READ, "ordering": TOP3}, [1, 2, 3], "r_1")
    top5_args = {**READ, "ordering": {"direction": "desc", "limit": 5}}
    top5 = selection("s_2", "read_metrics", top5_args, [1, 2, 3, 4, 5], "r_2", turn=2)
    results = [result("r_1", "read_metrics", {**READ, "ordering": TOP3}, Subject(scope=SCOPE), 3),
               result("r_2", "read_metrics", top5_args, Subject(scope=SCOPE), 5)]
    shown = ["o_1", "o_2", "o_3", "o_4", "o_5"]
    records = [said(1, "Top 3 VMs by CPU"), answered(1, [ranking("r_1", TOP, "s_1", 10)]),
               said(2, "and the top 5?"), answered(2, [ranking("r_2", shown, "s_2", 10)])]
    state = working_state(records, turn_seq=3, objects=VMS, selections=[top3, top5], results=results)
    [whole] = state.ranked
    assert whole.selection_ref is None and "s_1" not in state.subject_refs


def test_counterpart_the_ranking_read_cut_by_its_limit_is_not_its_own_whole():
    args = {**READ, "ordering": {"direction": "desc", "limit": 8}}
    ordered = selection("s_1", "read_metrics", args, list(range(1, 9)), "r_1")
    results = [result("r_1", "read_metrics", args, Subject(scope=SCOPE), 8)]
    records = [said(1, "Top 3 VMs by CPU"), answered(1, [ranking("r_1", TOP, "s_1", 10)])]
    state = working_state(records, turn_seq=2, objects=VMS, selections=[ordered], results=results)
    [whole] = state.ranked
    assert whole.selection_ref is None
    text = prompt.working_state_text(state, objects=VMS, selections=[ordered])
    assert "is taken from all 10: make that call again with its direction or limit changed." in text


def test_counterpart_an_unordered_read_holding_fewer_than_were_ranked_is_not_the_whole():
    fewer = selection("s_1", "read_metrics", READ, list(range(1, 9)), "r_1")
    ranked_args = {**READ, "ordering": TOP3}
    top = selection("s_2", "read_metrics", ranked_args, [1, 2, 3], "r_2", turn=2)
    results = [result("r_1", "read_metrics", READ, Subject(scope=SCOPE), 8),
               result("r_2", "read_metrics", ranked_args, Subject(scope=SCOPE), 3)]
    records = [said(1, "CPU of every VM"), answered(1, [count("r_1", "s_1")]),
               said(2, "and the top 3?"), answered(2, [ranking("r_2", TOP, "s_2", 10)])]
    state = working_state(records, turn_seq=3, objects=VMS, selections=[fewer, top], results=results)
    [whole] = state.ranked
    assert whole.selection_ref is None
