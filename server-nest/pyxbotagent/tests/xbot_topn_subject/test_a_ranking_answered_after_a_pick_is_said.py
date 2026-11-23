"""A pick's focus keeps the turn that asked, and the rankings said are those of the turn the pick was answered in."""

from __future__ import annotations

from typing import Any

from pyxbotagent.agent import prompt
from pyxbotagent.core.ids import new_uuid
from pyxbotagent.core.refs import ObjectRef, Origin, Subject
from pyxbotagent.core.threads import MessageRecord, working_state

from .conftest import ranking_lines
from .test_the_ranked_whole_beside_the_rows_shown import (NOW, THREAD, TOP, VMS, answered, ranking, result, said,
                                                           selection)

UNDER = {"subject": {"container_ref": "o_11"}, "measure_ref": "m_1", "period": {"kind": "latest"}}
TOP3 = {**UNDER, "ordering": {"direction": "desc", "limit": 3}}
WHICH = {"kind": "question", "subject": {"object_refs": [], "selection_ref": None},
         "options": [{"id": "1", "object_ref": "o_11"}, {"id": "2", "object_ref": "o_12"}],
         "verification": {"passed": True}, "text": "Which esx-01?"}


def host(n: int, *, how: str, turn: int) -> ObjectRef:
    return ObjectRef(ref=f"o_{n}", item_id=f"esx-{n}", platform="vmware", kind="esxi", name="esx-01",
                     verified_by="listing", verified_at=NOW, status="determined", candidates_found=2,
                     origin=Origin(turn_seq=turn, how=how, from_ref=None))


def picked(seq: int) -> MessageRecord:
    return MessageRecord(message_id=new_uuid(), thread_id=THREAD, seq=seq, role="user", text="the first one",
                         created_at=NOW)


def _after_the_pick(first: list[dict[str, Any]], second: list[dict[str, Any]]):
    hosts = [host(11, how="picked", turn=2), host(12, how="listed", turn=1)]
    whole = selection("s_1", "read_metrics", UNDER, list(range(1, 11)), "r_1", turn=2)
    top = selection("s_2", "read_metrics", TOP3, [1, 2, 3], "r_2", turn=2)
    results = [result("r_1", "read_metrics", UNDER, Subject(scope={"kind": "vm"}), 10),
               result("r_2", "read_metrics", TOP3, Subject(scope={"kind": "vm"}), 3),
               result("r_3", "read_metrics", {**UNDER, "subject": {"object_refs": ["o_11"]}},
                      Subject(object_refs=["o_11"]), 1)]
    records = [said(1, "Top 3 VMs on esx-01 by CPU"), answered(1, first), picked(2), answered(2, second)]
    objects = VMS + hosts
    state = working_state(records, turn_seq=3, objects=objects, selections=[whole, top], results=results)
    return state, prompt.working_state_text(state, objects=objects, selections=[whole, top])


def test_a_cut_ranking_answered_right_after_a_pick_is_said_with_its_whole():
    state, text = _after_the_pick([WHICH], [ranking("r_2", TOP, "s_2", 10)])
    assert state.focus.turn_seq == 1
    assert [(one.result_ref, one.selection_ref) for one in state.ranked] == [("r_2", "s_1")]
    assert "s_1" in state.subject_refs and state.older("s_1") is None
    [line] = ranking_lines(text)
    assert line.startswith("- Ranking: the 3 shown are the first 3 of the 10 that r_2 ranked")
    assert line.endswith("is taken from all 10: read s_1, which holds them all, or make that call again with its "
                         "direction or limit changed.")


def test_counterpart_a_pick_answered_about_the_host_alone_says_no_ranking_of_the_turn_that_asked():
    value = {"kind": "value", "subject": {"object_refs": ["o_11"], "selection_ref": None},
             "source": {"result_refs": ["r_3"]}, "verification": {"passed": True}, "text": "CPU of esx-01."}
    state, text = _after_the_pick([ranking("r_2", TOP, "s_2", 10), WHICH], [value])
    assert state.focus.object_refs == ("o_11",)
    assert state.ranked == () and ranking_lines(text) == []
