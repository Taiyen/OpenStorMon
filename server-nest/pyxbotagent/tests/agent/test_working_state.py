from __future__ import annotations

from typing import Any

from pyxbotagent.agent import prompt
from pyxbotagent.core.ids import new_uuid
from pyxbotagent.core.refs import ObjectRef, Order, Origin, Recipe, Selection, SelectionOrigin
from pyxbotagent.core.threads import MessageRecord, QuestionRecord, working_state
from pyxbotagent.testing import SAMPLE_NOW_MS, chat_context

THREAD = chat_context().thread_id


def said(seq: int, text: str) -> MessageRecord:
    return MessageRecord(message_id=new_uuid(), thread_id=THREAD, seq=seq, role="user", text=text,
                         created_at=SAMPLE_NOW_MS)


def answered(seq: int, *, claims: list[dict[str, Any]] = (), blocks: list[dict[str, Any]] = (),
             trace: list[dict[str, Any]] = ()) -> MessageRecord:
    return MessageRecord(message_id=new_uuid(), thread_id=THREAD, seq=seq, role="assistant", created_at=SAMPLE_NOW_MS,
                         message={"claims": list(claims), "blocks": list(blocks), "trace": list(trace)})


def step(tool: str, refs_in: list[str] = (), refs_out: list[str] = (), *, code: str | None = None) -> dict[str, Any]:
    return {"kind": "tool", "tool": tool, "refs_in": list(refs_in), "refs_out": list(refs_out), "ok": code is None,
            "refusal_code": code, "summary": f"{tool}"}


def claim(kind: str, *, objects: list[str] = (), selection: str | None = None, passed: bool = True,
          reason: str | None = None, text: str = "A sentence.", **extra: Any) -> dict[str, Any]:
    return {"kind": kind, "subject": {"object_refs": list(objects), "selection_ref": selection},
            "verification": {"passed": passed}, "reason_code": reason, "text": text, "source": {"result_refs": []},
            **extra}


def obj(ref: str, name: str, *, how: str = "named", turn: int = 1, status: str = "determined",
        from_ref: str | None = None, kind: str = "vm") -> ObjectRef:
    return ObjectRef(ref=ref, item_id=f"item-{name}", platform="vmware", kind=kind, name=name, verified_by="search",
                     verified_at=SAMPLE_NOW_MS, status=status, candidates_found=2 if status == "candidate" else 1,
                     origin=Origin(turn_seq=turn, how=how, phrase=name if how in ("named", "address") else None,
                                   from_ref=from_ref))


def listing(ref: str, members: list[ObjectRef], result_ref: str, *, turn: int = 1) -> Selection:
    return Selection(ref=ref, recipe=Recipe(tool="list_objects", args={}), item_ids=[one.item_id for one in members],
                     order=Order(label="as NG lists them"), complete=True, total_count=len(members),
                     origin=SelectionOrigin(turn_seq=turn, operation="tool"), result_ref=result_ref,
                     created_at=SAMPLE_NOW_MS)


def table(result_ref: str, shown: int, total: int, title: str = "Listed") -> dict[str, Any]:
    return {"type": "table", "title": title, "claim_ids": ["c_1"],
            "config": {"rows_inline": [["row"]] * shown, "total_rows": total,
                       "data_ref": {"ref": result_ref, "kind": "rows", "total": total}}}


def relations(result_ref: str, claims: int, total: int, title: str) -> dict[str, Any]:
    return {"type": "relations", "title": title, "claim_ids": [f"c_{n + 1}" for n in range(claims)],
            "config": {"nodes": [], "edges": [], "data_ref": {"ref": result_ref, "kind": "nodes", "total": total}}}


HOSTS = [obj(f"o_{n}", f"esxi-0{n}", how="listed", from_ref="s_1", kind="esxi") for n in (1, 2, 3)]
RANKING_NOT_ANSWERED = [
    said(1, "Which ESXi host has the highest CPU utilization?"),
    answered(1, claims=[claim("unavailable", reason="ng_error")], blocks=[{"type": "text", "config": {}}],
             trace=[step("platforms"), step("list_objects", [], ["o_1", "o_2", "o_3", "s_1", "r_1"]),
                    step("capabilities", ["o_1"], ["m_2"]), step("read_metrics", ["s_1", "m_2"], code="ng_error")]),
]


def test_a_turn_that_confirmed_nothing_leaves_it_nothing_to_point_at():
    state = working_state(RANKING_NOT_ANSWERED, turn_seq=2, objects=HOSTS,
                          selections=[listing("s_1", HOSTS, "r_1")])
    assert state.focus.state == "none" and state.focus.turn_seq == 1
    assert not {"o_1", "o_2", "o_3", "s_1"} & state.visible
    assert state.last.outcome == "not_answered" and state.last.reason == "ng_error"
    text = prompt.working_state_text(state, objects=HOSTS)
    assert "- Subject: none confirmed - turn 1 asked about something it did not answer" in text
    assert "never take an object found along the way or the first row of a list" in text
    assert '- Last turn (1): "Which ESXi host has the highest CPU utilization?" - ended without an answer (ng_error).' \
        in text


def test_a_read_that_brought_nothing_back_keeps_the_subject():
    # counterpart to the one above: a read with no data still leaves app01 as "it"
    app01 = obj("o_1", "app01")
    records = [said(1, "CPU of app01 today?"),
               answered(1, claims=[claim("unavailable", reason="ng_error")],
                        trace=[step("search_objects", [], ["o_1"]), step("read_metrics", ["o_1", "m_1"],
                                                                         code="ng_error")])]
    state = working_state(records, turn_seq=2, objects=[app01])
    assert (state.focus.state, state.focus.object_refs) == ("confirmed", ("o_1",))
    assert "got no answer; that does not change what it is about" in state.focus.why
    assert state.measure_refs == ("m_1",)
    assert "- Subject: o_1 app01 (vm, vmware) - turn 1 read it and got no answer" in prompt.working_state_text(
        state, objects=[app01])


def test_an_answer_about_an_object_makes_it_the_subject_even_when_the_answer_is_that_nothing_was_there():
    app01 = obj("o_1", "app01")
    records = [said(1, "CPU of app01 today?"),
               answered(1, claims=[claim("absence", objects=["o_1"], measure_ref="m_1")],
                        trace=[step("search_objects", [], ["o_1"]), step("read_metrics", ["o_1", "m_1"], ["r_1"])])]
    state = working_state(records, turn_seq=2, objects=[app01])
    assert (state.focus.state, state.focus.object_refs, state.focus.why) == (
        "confirmed", ("o_1",), "the answer of turn 1 was about it")


def test_candidates_the_person_has_not_picked_are_not_a_subject_yet_and_a_pick_makes_one():
    first, second = obj("o_1", "db01", status="candidate"), obj("o_2", "db01", status="candidate")
    question = claim("question", objects=["o_1", "o_2"], why="ambiguous_object",
                     options=[{"object_ref": "o_1"}, {"object_ref": "o_2"}])
    records = [said(1, "CPU of db01 today?"), answered(1, claims=[question], trace=[step("search_objects")])]
    open_one = QuestionRecord(owner_id=THREAD, question_id="q_1", turn_seq=1, claim=question)
    waiting = working_state(records, turn_seq=2, objects=[first, second], open_question=open_one)
    assert (waiting.focus.state, waiting.focus.object_refs) == ("choosing", ("o_1", "o_2"))
    assert "Nothing is read about them until the person picks one." in prompt.working_state_text(
        waiting, objects=[first, second])
    # the person clicks the first option in turn 2: code confirmed it before the model is asked
    picked = first.model_copy(update={"status": "confirmed", "origin": Origin(turn_seq=2, how="picked")})
    state = working_state(records, turn_seq=2, objects=[picked, second])
    assert (state.focus.state, state.focus.object_refs) == ("confirmed", ("o_1",))


def test_a_turn_that_only_paged_an_earlier_result_keeps_the_subject_before_it():
    app01 = obj("o_1", "app01")
    records = [said(1, "Where does app01 live?"),
               answered(1, claims=[claim("relation", objects=["o_1"])], trace=[step("relations", ["o_1"], ["r_1"])]),
               said(2, "show more"),
               answered(2, claims=[claim("unavailable", reason="result_expired")],
                        trace=[step("read_result", ["r_1"], code="result_expired")])]
    state = working_state(records, turn_seq=3, objects=[app01])
    assert (state.focus.state, state.focus.object_refs, state.focus.turn_seq) == ("confirmed", ("o_1",), 1)


def test_objects_of_a_list_an_answer_showed_are_ones_the_person_can_point_at():
    records = [said(1, "List the ESXi hosts."),
               answered(1, claims=[claim("count", selection="s_1")], blocks=[table("r_1", 3, 3)],
                        trace=[step("list_objects", [], ["o_1", "o_2", "o_3", "s_1", "r_1"])])]
    state = working_state(records, turn_seq=2, objects=HOSTS, selections=[listing("s_1", HOSTS, "r_1")])
    assert {"o_1", "o_2", "o_3", "s_1"} <= state.visible
    assert (state.focus.state, state.focus.selection_ref) == ("confirmed", "s_1")


def test_the_last_answer_says_how_much_of_each_list_it_showed():
    app006 = obj("o_1", "lnx-app-006")
    records = [said(1, "Where does lnx-app-006 live?"),
               answered(1, claims=[claim("relation", objects=["o_1"]), claim("relation", objects=["o_1"])],
                        blocks=[relations("r_1", 2, 6, "Related to lnx-app-006"), table("r_2", 10, 10)],
                        trace=[step("relations", ["o_1"], ["s_1", "r_1"])])]
    parents = Selection(ref="s_1", recipe=Recipe(tool="relations", args={}), item_ids=["a", "b", "c", "d", "e", "f"],
                        order=Order(label="as NG lists them"), complete=True, total_count=6,
                        origin=SelectionOrigin(turn_seq=1, operation="tool"), result_ref="r_1",
                        created_at=SAMPLE_NOW_MS)
    state = working_state(records, turn_seq=2, objects=[app006], selections=[parents])
    shown = {one.result_ref: one for one in state.shown}
    assert (shown["r_1"].shown, shown["r_1"].total, shown["r_1"].more, shown["r_1"].selection_ref) == (2, 6, True, "s_1")
    assert (shown["r_2"].shown, shown["r_2"].total, shown["r_2"].more) == (10, 10, False)
    assert [one.result_ref for one in state.more_to_show()] == ["r_1"]
    text = prompt.working_state_text(state, objects=[app006], selections=[parents])
    assert ('- Shown in the last answer (turn 1): r_1 "Related to lnx-app-006": 2 of 6 shown, the rest is stored '
            '(read_result r_1 offset 2), its set s_1; r_2 "Listed": all 10 shown, nothing is left (more of it: '
            'read_result r_2 offset 10, then one count draft over it).') in text
    assert "r_1 \"Related to lnx-app-006\": all" not in text


def _five_turns() -> list[MessageRecord]:
    records = []
    for seq in range(1, 6):
        records += [said(seq, f"Question number {seq}?"),
                    answered(seq, claims=[claim("value", objects=[f"o_{seq}"], text=f"Answer number {seq}.")],
                             blocks=[{"type": "value", "fallback_text": f"Answer number {seq}.", "config": {}}],
                             trace=[step("read_metrics", [f"o_{seq}", "m_1"], ["r_1"])])]
    return records


def test_the_newest_three_turns_are_read_whole_and_older_ones_in_one_line_each():
    messages, in_lines = prompt.history_messages(_five_turns(), before_seq=6)
    assert in_lines == 2
    overview = messages[0]
    assert overview["role"] == "system" and overview["content"].startswith(prompt.OLDER_TURNS_HEAD)
    assert overview["content"].splitlines()[1:] == [
        '- turn 1: "Question number 1?" -> answered: Answer number 1.',
        '- turn 2: "Question number 2?" -> answered: Answer number 2.']
    assert [(one["role"], one["content"]) for one in messages[1:]] == [
        (role, f"{'Question' if role == 'user' else 'Answer'} number {seq}{'?' if role == 'user' else '.'}")
        for seq in (3, 4, 5) for role in ("user", "assistant")]


def test_three_turns_or_fewer_are_all_read_whole():
    messages, in_lines = prompt.history_messages(_five_turns(), before_seq=4)
    assert in_lines == 0 and [one["role"] for one in messages] == ["user", "assistant"] * 3


def test_what_only_older_turns_were_about_is_marked_older():
    objects = [obj(f"o_{seq}", f"vm-{seq}", turn=seq) for seq in range(1, 6)]
    state = working_state(_five_turns(), turn_seq=6, objects=objects)
    assert state.recent_from == 3
    text = prompt.state_text(now_ms=SAMPLE_NOW_MS, timezone="Europe/Prague", objects=objects, measures=[],
                             selections=[], results=[], open_question=None, notes=[], left_out_turns=2,
                             working=state)
    assert "- o_1 vm-1 · vm · vmware (determined, older: last in turn 1)" in text
    assert "- o_2 vm-2 · vm · vmware (determined, older: last in turn 2)" in text
    assert "- o_3 vm-3 · vm · vmware (determined, older: last in turn 3)" in text
    assert "- o_5 vm-5 · vm · vmware (determined)" in text
    assert "2 earlier turn(s) are said above in one line each" in text


def test_the_working_state_is_read_first_after_the_instructions():
    records = _five_turns()
    messages = prompt.conversation_messages(
        records, turn_seq=6, kinds=["value"], objects=[obj("o_5", "vm-5", turn=5)], measures=[], selections=[],
        results=[], open_question=None, notes=["o_5 is now confirmed"], page=None, now_ms=SAMPLE_NOW_MS,
        timezone="Europe/Prague", sentence="And its memory?")
    assert [one["role"] for one in messages[:3]] == ["system", "system", "system"]
    assert messages[0]["cache_boundary"] and not any(one["cache_boundary"] for one in messages[1:])
    assert messages[1]["content"].startswith(prompt.WORKING_STATE_HEAD)
    assert "- Subject: o_5 vm-5 (vm, vmware) - the answer of turn 5 was about it." in messages[1]["content"]
    assert messages[2]["content"].startswith(prompt.OLDER_TURNS_HEAD)
    assert messages[-2]["role"] == "system" and messages[-2]["content"].startswith("Now:")
    assert "Resolved by code this turn: o_5 is now confirmed" in messages[-2]["content"]
    assert messages[-1] == prompt.chat_message("user", "And its memory?")


def test_the_first_turn_carries_nothing_from_before():
    messages = prompt.conversation_messages(
        [], turn_seq=1, kinds=["value"], objects=[], measures=[], selections=[], results=[], open_question=None,
        notes=[], page=None, now_ms=SAMPLE_NOW_MS, timezone="Europe/Prague", sentence="CPU of app01?")
    assert messages[1]["content"] == prompt.FIRST_TURN_STATE
    assert [one["role"] for one in messages] == ["system", "system", "system", "user"]
