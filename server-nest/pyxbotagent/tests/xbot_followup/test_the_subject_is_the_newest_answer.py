"""The subject is the newest thing an answer was about, whatever its shape; what came before is marked older."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.agent import prompt
from pyxbotagent.core.ids import new_uuid
from pyxbotagent.core.refs import (Freshness, ObjectRef, Order, Origin, Recipe, Result, Selection, SelectionOrigin,
                                   Subject, pending_data)
from pyxbotagent.core.threads import MessageRecord, QuestionRecord, working_state
from pyxbotagent.testing import SAMPLE_NOW_MS, chat_context

THREAD = chat_context().thread_id
NOW = SAMPLE_NOW_MS


def said(seq: int, text: str) -> MessageRecord:
    return MessageRecord(message_id=new_uuid(), thread_id=THREAD, seq=seq, role="user", text=text, created_at=NOW)


def answered(seq: int, claims: list[dict[str, Any]], *, blocks: list[dict[str, Any]] = (),
             trace: list[dict[str, Any]] = ()) -> MessageRecord:
    return MessageRecord(message_id=new_uuid(), thread_id=THREAD, seq=seq, role="assistant", created_at=NOW,
                         message={"claims": claims, "blocks": list(blocks), "trace": list(trace)})


def claim(kind: str, results: list[str], *, objects: list[str] = (), selection: str | None = None,
          **more: Any) -> dict[str, Any]:
    return {"kind": kind, "subject": {"object_refs": list(objects), "selection_ref": selection},
            "source": {"result_refs": results}, "verification": {"passed": True}, "text": "A sentence.", **more}


def step(tool: str, refs_in: list[str] = (), refs_out: list[str] = ()) -> dict[str, Any]:
    return {"kind": "tool", "tool": tool, "refs_in": list(refs_in), "refs_out": list(refs_out), "ok": True}


def result(ref: str, tool: str, args: dict[str, Any], subject: Subject, *, shape: str = "rows", rows: int = 0,
           summary: dict[str, Any] | None = None) -> Result:
    return Result(ref=ref, tool=tool, recipe=Recipe(tool=tool, args=args), subject=subject, shape=shape,
                  row_count=rows, summary=summary or {}, complete=True, freshness=Freshness(read_at=NOW),
                  data=pending_data(NOW), created_at=NOW)


def counted(ref: str, scope: dict[str, Any], total: int) -> Result:
    return result(ref, "list_objects", {"scope": scope, "count_only": True}, Subject(scope=scope), shape="value",
                  summary={"count": total, "count_only": True, "row_kind": "object"})


def obj(ref: str, name: str, item_id: str, *, turn: int = 1, how: str = "listed", from_ref: str | None = "s_1",
        status: str = "determined", kind: str = "esxi") -> ObjectRef:
    return ObjectRef(ref=ref, item_id=item_id, platform="vmware", kind=kind, name=name, verified_by="listing",
                     verified_at=NOW, status=status, candidates_found=2 if status == "candidate" else 1,
                     origin=Origin(turn_seq=turn, how=how, from_ref=from_ref,
                                   phrase=name if how == "named" else None))


def listing(ref: str, members: list[ObjectRef], result_ref: str, *, turn: int = 1) -> Selection:
    return Selection(ref=ref, recipe=Recipe(tool="list_objects", args={}), item_ids=[one.item_id for one in members],
                     order=Order(label="as NG lists them"), complete=True, total_count=len(members),
                     origin=SelectionOrigin(turn_seq=turn, operation="tool"), result_ref=result_ref, created_at=NOW)


def table(result_ref: str, shown: int, total: int) -> dict[str, Any]:
    return {"type": "table", "title": "Listed", "claim_ids": ["c_1"],
            "config": {"rows_inline": [["row"]] * shown, "data_ref": {"ref": result_ref, "kind": "rows",
                                                                     "total": total}}}


ESXI = [obj(f"o_{n}", f"esxi-0{n}", f"esxi-{n}") for n in (1, 2, 3)]
ESXI_LIST = result("r_1", "list_objects", {"scope": {"platform": "vmware", "kind": "esxi"}},
                   Subject(scope={"platform": "vmware", "kind": "esxi"}), rows=3)
LISTED = [said(1, "List the ESXi hosts."),
          answered(1, [claim("count", ["r_1"], selection="s_1")], blocks=[table("r_1", 3, 3)],
                   trace=[step("list_objects", [], ["o_1", "o_2", "o_3", "s_1", "r_1"])])]
DATASTORES = counted("r_2", {"platform": "vmware", "kind": "datastore"}, 12)
COUNTED = [said(2, "How many datastores are there?"),
           answered(2, [claim("count", ["r_2"])], blocks=[{"type": "value", "config": {}}],
                    trace=[step("list_objects", [], ["r_2"])])]


def _state(records, *, results, objects=ESXI, selections=None, turn_seq: int = 3, **more):
    return working_state(records, turn_seq=turn_seq, objects=objects,
                         selections=[listing("s_1", ESXI, "r_1")] if selections is None else selections,
                         results=results, **more)


def test_a_count_after_a_listing_is_the_subject_and_the_listing_is_older():
    state = _state(LISTED + COUNTED, results=[ESXI_LIST, DATASTORES])
    focus = state.focus
    assert (focus.state, focus.object_refs, focus.selection_ref, focus.turn_seq) == ("confirmed", (), None, 2)
    [read] = focus.reads
    assert read.result_ref == "r_2" and read.count == 12 and not read.rows_read
    assert read.reads == {"scope": {"platform": "vmware", "kind": "datastore"}}
    assert state.older("s_1") == 1 and state.older("o_2") == 1
    text = prompt.working_state_text(state, objects=ESXI, selections=[listing("s_1", ESXI, "r_1")])
    assert ('- Subject: the 12 object rows r_2 counted with list_objects {"scope": {"platform": "vmware", "kind": '
            '"datastore"}} - the answer of turn 2 was about it. Their rows were not read: "them", "those", '
            '"their ..." mean these object rows; list or read them with list_objects {"scope": {"platform": '
            '"vmware", "kind": "datastore"}} without count_only, never from a set held from before.') in text
    assert "s_1" not in text


def test_counterpart_a_listing_after_a_count_is_the_subject_and_its_members_are_not_older():
    records = [said(1, "How many datastores are there?"),
               answered(1, [claim("count", ["r_2"])], trace=[step("list_objects", [], ["r_2"])]),
               said(2, "List the ESXi hosts."),
               answered(2, [claim("count", ["r_1"], selection="s_1")], blocks=[table("r_1", 3, 3)],
                        trace=[step("list_objects", [], ["o_1", "o_2", "o_3", "s_1", "r_1"])])]
    hosts = [one.model_copy(update={"origin": Origin(turn_seq=2, how="listed", from_ref="s_1")}) for one in ESXI]
    state = _state(records, results=[ESXI_LIST, DATASTORES], objects=hosts,
                   selections=[listing("s_1", hosts, "r_1", turn=2)])
    assert (state.focus.selection_ref, state.focus.reads, state.focus.turn_seq) == ("s_1", (), 2)
    assert state.older("s_1") is None and state.older("o_1") is None


def test_a_set_the_subject_reads_again_keeps_its_members_out_of_older():
    # turn 2 read the CPU of the set listed in turn 1: the hosts are still what the subject is made of
    measured = result("r_3", "read_metrics", {"subject": {"selection_ref": "s_1"}}, Subject(selection_ref="s_1"),
                      rows=3)
    records = LISTED + [said(2, "Their CPU today?"),
                        answered(2, [claim("value", ["r_3"], selection="s_1")],
                                 trace=[step("read_metrics", ["s_1", "m_1"], ["r_3"])])]
    state = _state(records, results=[ESXI_LIST, measured])
    assert (state.focus.selection_ref, state.focus.turn_seq) == ("s_1", 2)
    assert all(state.older(ref) is None for ref in ("s_1", "o_1", "o_2", "o_3"))


def test_a_value_over_a_scope_is_the_subject_as_the_read_that_made_it():
    scope = {"platform": "vmware", "kind": "vm"}
    average = result("r_2", "read_metrics", {"subject": {"scope": scope}, "measure_ref": "m_1"},
                     Subject(scope=scope, measure_refs=["m_1"]), shape="value", rows=0)
    records = LISTED + [said(2, "Average CPU of all VMware VMs today?"),
                        answered(2, [claim("value", ["r_2"], measure_ref="m_1")],
                                 trace=[step("read_metrics", ["m_1"], ["r_2"])])]
    state = _state(records, results=[ESXI_LIST, average])
    [read] = state.focus.reads
    assert read.result_ref == "r_2" and read.rows_read
    text = prompt.working_state_text(state)
    assert ('- Subject: what r_2 read with read_metrics {"subject": {"scope": {"platform": "vmware", "kind": "vm"}}, '
            '"measure_ref": "m_1"} - the answer of turn 2 was about it.') in text
    assert "Their rows were not read" not in text and state.older("s_1") == 1


def test_an_absence_over_a_scope_is_the_subject():
    scope = {"platform": "vmware", "kind": "datastore", "names": ["ds-missing"]}
    nothing = result("r_2", "list_objects", {"scope": scope}, Subject(scope=scope), rows=0,
                     summary={"count": 0, "row_kind": "object"})
    records = LISTED + [said(2, "Is there a datastore ds-missing?"),
                        answered(2, [claim("absence", ["r_2"])], trace=[step("list_objects", [], ["r_2"])])]
    state = _state(records, results=[ESXI_LIST, nothing])
    [read] = state.focus.reads
    assert read.result_ref == "r_2" and read.count == 0
    assert state.older("s_1") == 1


def test_a_result_that_names_its_objects_makes_them_the_subject_when_the_claim_does_not():
    app = obj("o_4", "app01", "vm-app01", turn=2, how="named", from_ref=None, kind="vm")
    value = result("r_2", "read_metrics", {"subject": {"object_ref": "o_4"}}, Subject(object_refs=["o_4"]), rows=1)
    records = LISTED + [said(2, "CPU of app01?"),
                        answered(2, [claim("value", ["r_2"])], trace=[step("read_metrics", ["o_4"], ["r_2"])])]
    state = _state(records, results=[ESXI_LIST, value], objects=[*ESXI, app])
    assert (state.focus.object_refs, state.focus.reads) == (("o_4",), ())


def test_an_answer_that_was_about_no_object_set_or_scope_says_so_and_never_that_it_did_not_answer():
    rules = result("r_2", "alert_rules", {}, Subject(), rows=4)
    records = LISTED + [said(2, "Which alert rules are set?"),
                        answered(2, [claim("count", ["r_2"])], trace=[step("alert_rules", [], ["r_2"])])]
    state = _state(records, results=[ESXI_LIST, rules])
    assert state.focus.state == "none"
    assert state.focus.why == "the answer of turn 2 was about no object or set"
    assert "did not answer" not in prompt.working_state_text(state)


def test_a_count_without_its_stored_result_changes_nothing():
    # the working state of a store that holds no result for the count stays as it was
    state = _state(LISTED + COUNTED, results=[ESXI_LIST])
    assert state.focus.state == "none" and state.focus.reads == ()


def test_candidates_asked_after_a_count_are_still_chosen_first():
    first, second = (obj("o_4", "esxi-09", "esxi-9a", turn=3, how="named", from_ref=None, status="candidate"),
                     obj("o_5", "esxi-09", "esxi-9b", turn=3, how="named", from_ref=None, status="candidate"))
    question = claim("question", [], objects=["o_4", "o_5"], why="ambiguous_object",
                     options=[{"object_ref": "o_4"}, {"object_ref": "o_5"}])
    records = LISTED + COUNTED + [said(3, "CPU of esxi-09?"), answered(3, [question],
                                                                        trace=[step("search_objects")])]
    open_one = QuestionRecord(owner_id=THREAD, question_id="q_1", turn_seq=3, claim=question)
    state = _state(records, results=[ESXI_LIST, DATASTORES], objects=[*ESXI, first, second], turn_seq=4,
                   open_question=open_one)
    assert (state.focus.state, state.focus.object_refs, state.focus.reads) == ("choosing", ("o_4", "o_5"), ())
    assert state.older("s_1") is None  # nothing is marked older while the person has not chosen
    picked = first.model_copy(update={"status": "confirmed", "origin": Origin(turn_seq=4, how="picked")})
    state = _state(records, results=[ESXI_LIST, DATASTORES], objects=[*ESXI, picked, second], turn_seq=4)
    assert (state.focus.state, state.focus.object_refs) == ("confirmed", ("o_4",))


def test_a_count_keeps_the_platform_it_was_read_with():
    scope = {"platform": "kubernetes", "class": "container", "kind": "cluster"}
    clusters = counted("r_2", scope, 1)
    records = LISTED + [said(2, "How many Kubernetes clusters?"),
                        answered(2, [claim("count", ["r_2"])], trace=[step("list_objects", [], ["r_2"])])]
    state = _state(records, results=[ESXI_LIST, clusters])
    text = prompt.working_state_text(state)
    assert ('- Subject: the 1 object row r_2 counted with list_objects {"scope": {"platform": "kubernetes", "class": '
            '"container", "kind": "cluster"}}') in text


def test_show_more_of_a_list_still_pages_it_after_the_change():
    thirty = [obj(f"o_{n}", f"vm-{n:02d}", f"vm-{n}", kind="vm") for n in range(1, 31)]
    vms = result("r_1", "list_objects", {"scope": {"platform": "vmware", "kind": "vm"}},
                 Subject(scope={"platform": "vmware", "kind": "vm"}), rows=30)
    records = [said(1, "List the VMware VMs."),
               answered(1, [claim("count", ["r_1"], selection="s_1")], blocks=[table("r_1", 10, 30)],
                        trace=[step("list_objects", [], ["s_1", "r_1"])]),
               said(2, "show more"),
               answered(2, [claim("count", ["r_1"], selection="s_1")],
                        blocks=[{**table("r_1", 10, 30), "config": {**table("r_1", 10, 30)["config"], "offset": 10}}],
                        trace=[step("read_result", ["r_1"])])]
    state = working_state(records, turn_seq=3, objects=thirty, selections=[listing("s_1", thirty, "r_1")],
                          results=[vms])
    assert (state.focus.selection_ref, state.focus.reads) == ("s_1", ())
    assert [(one.result_ref, one.shown, one.total) for one in state.more_to_show()] == [("r_1", 20, 30)]
    assert state.older("o_25") is None


ESXI_01 = obj("o_1", "esxi-01", "esxi-1", how="named", from_ref=None)
HOST_CPU = result("r_1", "read_metrics", {"subject": {"object_ref": "o_1"}}, Subject(object_refs=["o_1"]), rows=1)
ON_IT = {"container_ref": "o_1", "kind": "vm"}
ASKED_OF_THE_HOST = [said(1, "CPU of esxi-01?"),
                     answered(1, [claim("value", ["r_1"], objects=["o_1"])],
                              trace=[step("read_metrics", ["o_1", "m_1"], ["r_1"])])]


def _on_the_host(asked: str, claims: list[dict[str, Any]], made: Result, *, objects=(ESXI_01,)):
    records = ASKED_OF_THE_HOST + [said(2, asked), answered(2, claims,
                                                            trace=[step(made.tool, ["o_1"], [made.ref])])]
    return working_state(records, turn_seq=3, objects=list(objects), selections=[], results=[HOST_CPU, made])


def test_a_count_under_a_held_object_keeps_it_as_it_and_the_counted_rows_as_them():
    state = _on_the_host("How many VMs are on it?", [claim("count", ["r_2"])], counted("r_2", ON_IT, 12))
    focus = state.focus
    assert (focus.state, focus.object_refs, focus.selection_ref, focus.turn_seq) == ("confirmed", ("o_1",), None, 2)
    [read] = focus.reads
    assert read.result_ref == "r_2" and not read.rows_read
    assert "o_1" in state.subject_refs and state.older("o_1") is None
    text = prompt.working_state_text(state, objects=[ESXI_01])
    assert ('- Subject: the 12 object rows r_2 counted with list_objects {"scope": {"container_ref": "o_1", "kind": '
            '"vm"}} - the answer of turn 2 was about it. "it", "its ..." mean o_1 esxi-01 (esxi, vmware), which that '
            'read was made under. Their rows were not read: "them", "those", "their ..." mean these object rows; list '
            'or read them with list_objects {"scope": {"container_ref": "o_1", "kind": "vm"}} without count_only, '
            'never from a set held from before.') in text


def test_a_value_read_over_the_objects_under_a_held_object_keeps_it_as_it():
    average = result("r_2", "read_metrics", {"subject": {"scope": ON_IT}, "measure_ref": "m_1"},
                     Subject(scope=ON_IT, measure_refs=["m_1"]), rows=4, summary={"row_kind": "measurement"})
    state = _on_the_host("Average CPU of the VMs on it today?", [claim("value", ["r_2"], measure_ref="m_1")], average)
    [read] = state.focus.reads
    assert (state.focus.object_refs, read.result_ref, read.rows_read) == (("o_1",), "r_2", True)
    assert "o_1" in state.subject_refs
    text = prompt.working_state_text(state, objects=[ESXI_01])
    assert ('- Subject: what r_2 read with read_metrics {"subject": {"scope": {"container_ref": "o_1", "kind": "vm"}}, '
            '"measure_ref": "m_1"} (4 measurement rows) - the answer of turn 2 was about it. "it", "its ..." mean '
            'o_1 esxi-01 (esxi, vmware), which that read was made under. "them", "those", "their ..." mean the '
            'measurement rows of r_2.') in text


def test_counterpart_an_object_the_person_never_saw_is_not_what_it_means_after_a_count_under_it():
    # the host was only found along the way to the count, so "it" is not taken to be that host
    app = obj("o_9", "app01", "vm-app01", how="named", from_ref=None, kind="vm")
    found = obj("o_1", "esxi-01", "esxi-1", how="relation_of", from_ref="o_9")
    records = [said(1, "How many VMs share a host with app01?"),
               answered(1, [claim("count", ["r_2"])], trace=[step("relations", ["o_9"], ["o_1", "r_1"]),
                                                             step("list_objects", ["o_1"], ["r_2"])])]
    state = working_state(records, turn_seq=2, objects=[app, found], results=[counted("r_2", ON_IT, 12)])
    assert (state.focus.object_refs, [one.result_ref for one in state.focus.reads]) == ((), ["r_2"])
    text = prompt.working_state_text(state, objects=[app, found])
    assert '"it", "its ..." mean' not in text and "Their rows were not read" in text


def test_a_zero_count_says_no_rows_are_left_to_read():
    state = _state(LISTED + COUNTED, results=[ESXI_LIST, counted("r_2", {"platform": "vmware", "kind": "datastore"},
                                                                  0)])
    text = prompt.working_state_text(state)
    assert "- Subject: the 0 object rows r_2 counted with list_objects" in text
    assert "Their rows were not read" not in text


def test_a_long_read_is_said_cut():
    scope = {"platform": "vmware", "kind": "vm", "names": [f"application-server-{n:03d}" for n in range(60)]}
    state = _state(LISTED + COUNTED, results=[ESXI_LIST, counted("r_2", scope, 60)])
    [read] = state.focus.reads
    call = read.call()
    assert len(call) <= 300 and call.endswith("...")


def test_a_turn_without_an_answer_over_a_scope_says_it_got_none():
    scope = {"platform": "vmware", "kind": "datastore"}
    failed = result("r_2", "list_objects", {"scope": scope}, Subject(scope=scope), rows=0)
    records = LISTED + [said(2, "List the datastores."),
                        answered(2, [claim("unavailable", ["r_2"], reason_code="ng_error")],
                                 trace=[step("list_objects", [], ["r_2"])])]
    state = _state(records, results=[ESXI_LIST, failed])
    assert [one.result_ref for one in state.focus.reads] == ["r_2"]
    assert state.focus.why == "turn 2 asked about it and got no answer; that does not change what it is about"


def test_a_turn_that_answered_from_a_read_of_an_object_never_says_it_got_no_answer():
    rules = result("r_2", "alert_rules", {"object_ref": "o_1"}, Subject(), rows=2)
    state = _on_the_host("Which alert rules watch it?", [claim("count", ["r_2"])], rules)
    assert (state.focus.object_refs, state.focus.reads) == (("o_1",), ())
    assert state.focus.why == "turn 2 read it for its answer"


def clicked(seq: int) -> MessageRecord:
    return MessageRecord(message_id=new_uuid(), thread_id=THREAD, seq=seq, role="user", text=None, created_at=NOW)


def picked(one: ObjectRef, turn: int, how: str = "picked") -> ObjectRef:
    return one.model_copy(update={"status": "confirmed", "origin": Origin(turn_seq=turn, how=how)})


def same_named(turn: int) -> list[ObjectRef]:
    return [obj(ref, "esxi-09", item_id, turn=turn, how="named", from_ref=None, status="candidate")
            for ref, item_id in (("o_4", "esxi-9a"), ("o_5", "esxi-9b"))]


APP01 = obj("o_3", "app01", "vm-app01", how="named", from_ref=None, kind="vm")
WHICH_ESXI_09 = claim("question", [], objects=["o_4", "o_5"], why="ambiguous_object",
                      options=[{"object_ref": "o_4"}, {"object_ref": "o_5"}])
COMPARE_ASKED = [said(1, "Compare the CPU of app01 and esxi-09"),
                 answered(1, [WHICH_ESXI_09], trace=[step("search_objects")])]


def _held_text(state, objects) -> str:
    return prompt.state_text(now_ms=NOW, timezone="Europe/Prague", objects=objects, measures=[], selections=[],
                             results=[], open_question=None, notes=[], working=state)


@pytest.mark.parametrize("how", ["picked", "corrected"])
def test_a_pick_keeps_what_the_question_it_answered_also_named(how):
    first, second = same_named(1)
    objects = [APP01, picked(first, 2, how), second]
    state = working_state(COMPARE_ASKED, turn_seq=2, objects=objects, selections=[], results=[])
    assert state.focus.object_refs == ("o_4",)
    assert state.older("o_3") is None
    text = _held_text(state, objects)
    assert "- o_3 app01 · vm · vmware (determined)" in text and "app01 · vm · vmware (determined, older" not in text


def test_a_pick_answered_in_an_earlier_turn_keeps_what_its_question_named():
    # the pick's answer read only the picked host, so app01 was last about the turn that asked
    host_cpu = result("r_1", "read_metrics", {"subject": {"object_ref": "o_4"}}, Subject(object_refs=["o_4"]), rows=1)
    records = COMPARE_ASKED + [clicked(2), answered(2, [claim("value", ["r_1"], objects=["o_4"])],
                                                    trace=[step("read_metrics", ["o_4", "m_1"], ["r_1"])])]
    first, second = same_named(1)
    state = working_state(records, turn_seq=3, objects=[APP01, picked(first, 2), second], selections=[],
                          results=[host_cpu])
    assert state.focus.object_refs == ("o_4",)
    assert state.older("o_3") is None


def test_counterpart_what_came_before_the_question_a_pick_answered_is_still_older():
    records = LISTED + [said(2, "CPU of esxi-09?"), answered(2, [WHICH_ESXI_09], trace=[step("search_objects")])]
    first, second = same_named(2)
    state = _state(records, results=[ESXI_LIST], objects=[*ESXI, picked(first, 3), second])
    assert state.focus.object_refs == ("o_4",)
    assert state.older("s_1") == 1 and state.older("o_1") == 1
    assert state.older("o_4") is None and state.older("o_5") is None


def test_a_count_made_under_the_picked_object_is_what_them_means_after_the_pick():
    scope = {"container_ref": "o_4", "kind": "vm", "conditions": "running"}
    records = [said(1, "How many VMs are running on esxi-09?"),
               answered(1, [WHICH_ESXI_09], trace=[step("search_objects")]),
               clicked(2), answered(2, [claim("count", ["r_2"])], trace=[step("list_objects", ["o_4"], ["r_2"])])]
    first, second = same_named(1)
    objects = [picked(first, 2), second]
    state = working_state(records, turn_seq=3, objects=objects, selections=[], results=[counted("r_2", scope, 7)])
    focus = state.focus
    [read] = focus.reads
    assert (focus.object_refs, read.result_ref, read.rows_read) == (("o_4",), "r_2", False)
    assert "o_4" in state.subject_refs and state.older("o_4") is None
    text = prompt.working_state_text(state, objects=objects)
    assert ('- Subject: the 7 object rows r_2 counted with list_objects {"scope": {"container_ref": "o_4", "kind": '
            '"vm", "conditions": "running"}} - the answer of turn 2 was about it. "it", "its ..." mean o_4 esxi-09 '
            '(esxi, vmware), which that read was made under.') in text
    assert ('list or read them with list_objects {"scope": {"container_ref": "o_4", "kind": "vm", "conditions": '
            '"running"}} without count_only') in text


@pytest.mark.parametrize("made", ["objects", "set"])
def test_what_a_read_was_made_over_is_not_the_subject_when_the_person_never_saw_it(made):
    # the hosts were found only along the way to the average, so it stays on app01, which the person named
    app = obj("o_9", "app01", "vm-app01", how="named", from_ref=None, kind="vm")
    found = [obj(f"o_{n}", f"esxi-0{n}", f"esxi-{n}", how="relation_of", from_ref="o_9") for n in (1, 2)]
    over = {"object_refs": ["o_1", "o_2"]} if made == "objects" else {"selection_ref": "s_3"}
    average = result("r_2", "read_metrics", {"subject": over, "measure_ref": "m_1"},
                     Subject(**over, measure_refs=["m_1"]), shape="value")
    inputs = over.get("object_refs") or [over["selection_ref"]]
    records = [said(1, "Average CPU of the hosts app01 runs on?"),
               answered(1, [claim("value", ["r_2"], measure_ref="m_1")],
                        trace=[step("relations", ["o_9"], ["o_1", "o_2", "s_3", "r_1"]),
                               step("read_metrics", [*inputs, "m_1"], ["r_2"])])]
    state = working_state(records, turn_seq=2, objects=[app, *found], selections=[listing("s_3", found, "r_1")],
                          results=[average])
    assert (state.focus.object_refs, state.focus.selection_ref) == (("o_9",), None)
    text = prompt.working_state_text(state, objects=[app, *found])
    assert "- Subject: o_9 app01 (vm, vmware) - turn 1 read it" in text


@pytest.mark.parametrize(("tool", "kind", "rows"), [("read_series", "series", "series rows"),
                                                    ("read_properties", "properties", "properties rows"),
                                                    ("health", "health", "health rows"),
                                                    ("advisor", "advice", "advice rows"),
                                                    ("topology", "topology_row", "topology rows"),
                                                    ("relations", "related_object", "related object rows")])
def test_the_rows_of_a_read_are_said_by_their_kind_without_a_made_up_plural(tool, kind, rows):
    read = result("r_2", tool, {"scope": ON_IT}, Subject(scope=ON_IT), rows=4, summary={"row_kind": kind})
    state = _on_the_host("And the rows of the VMs on it?", [claim("count", ["r_2"])], read)
    text = prompt.working_state_text(state, objects=[ESXI_01])
    assert f"(4 {rows})" in text and f"mean the {rows} of r_2." in text


TOGETHER = ('"them", "those", "their ..." mean the rows of all of these together, never of one alone, each read on its '
            'own: ')


def test_two_values_over_two_scopes_in_one_answer_are_both_the_subject():
    vms, hosts = {"platform": "vmware", "kind": "vm"}, {"platform": "vmware", "kind": "esxi"}
    reads = [result(ref, "read_metrics", {"subject": {"scope": scope}, "measure_ref": measure},
                    Subject(scope=scope, measure_refs=[measure]), shape="value")
             for ref, scope, measure in (("r_1", vms, "m_1"), ("r_2", hosts, "m_2"))]
    records = [said(1, "Average CPU of VMware VMs and of ESXi hosts today?"),
               answered(1, [claim("value", ["r_1"], measure_ref="m_1"), claim("value", ["r_2"], measure_ref="m_2")],
                        trace=[step("read_metrics", ["m_1"], ["r_1"]), step("read_metrics", ["m_2"], ["r_2"])])]
    state = working_state(records, turn_seq=2, objects=[], selections=[], results=reads)
    text = prompt.working_state_text(state)
    assert ('- Subject: what r_1 read with read_metrics {"subject": {"scope": {"platform": "vmware", "kind": "vm"}}, '
            '"measure_ref": "m_1"}; what r_2 read with read_metrics {"subject": {"scope": {"platform": "vmware", '
            '"kind": "esxi"}}, "measure_ref": "m_2"} - the answer of turn 1 was about it. ' + TOGETHER +
            'what r_1 read (make its read again as a list); what r_2 read (make its read again as a list); never from '
            'a set marked older.') in text
    assert ("- The last answer read: m_1; m_2. An offer, not this question's measures: read them again only when the "
            "sentence returns to them, with carried: true.") in text
    assert [one.result_ref for one in state.focus.reads] == ["r_1", "r_2"]


def test_a_pick_answered_with_two_counts_under_the_picked_object_keeps_both():
    vms, stores = {"container_ref": "o_4", "kind": "vm"}, {"container_ref": "o_4", "kind": "datastore"}
    records = [said(1, "How many VMs and datastores are on esxi-09?"),
               answered(1, [WHICH_ESXI_09], trace=[step("search_objects")]),
               clicked(2), answered(2, [claim("count", ["r_2"]), claim("count", ["r_3"])],
                                    trace=[step("list_objects", ["o_4"], ["r_2"]),
                                           step("list_objects", ["o_4"], ["r_3"])])]
    first, second = same_named(1)
    objects = [picked(first, 2), second]
    state = working_state(records, turn_seq=3, objects=objects, selections=[],
                          results=[counted("r_2", vms, 7), counted("r_3", stores, 3)])
    text = prompt.working_state_text(state, objects=objects)
    assert ('- Subject: the 7 object rows r_2 counted with list_objects {"scope": {"container_ref": "o_4", "kind": '
            '"vm"}}; the 3 object rows r_3 counted with list_objects {"scope": {"container_ref": "o_4", "kind": '
            '"datastore"}} - the answer of turn 2 was about it. "it", "its ..." mean o_4 esxi-09 (esxi, vmware), which '
            'those reads were made under. ' + TOGETHER) in text
    assert ('the object rows r_3 counted (list them with list_objects {"scope": {"container_ref": "o_4", "kind": '
            '"datastore"}} without count_only)') in text
    assert state.focus.object_refs == ("o_4",) and [one.result_ref for one in state.focus.reads] == ["r_2", "r_3"]


HOSTS_3PAR = {"platform": "3par", "kind": "host"}
VMS_ON_IT = counted("r_2", {"container_ref": "o_4", "kind": "vm"}, 7)
VALUE_OF_IT = result("r_2", "read_metrics", {"subject": {"object_ref": "o_4"}}, Subject(object_refs=["o_4"]), rows=1)
#: Two answers about esxi-09 and something else: what was asked, the claims, the steps and what they read.
ABOUT_IT_AND_MORE = {
    "a count under it and one elsewhere": ("How many VMs are on esxi-09 and how many 3PAR hosts are there?",
                                           [claim("count", ["r_2"]), claim("count", ["r_3"])],
                                           [step("list_objects", ["o_4"], ["r_2"]), step("list_objects", [], ["r_3"])],
                                           [VMS_ON_IT, counted("r_3", HOSTS_3PAR, 6)]),
    "a value of it and a count": ("CPU of esxi-09 and how many 3PAR hosts are there?",
                                  [claim("value", ["r_2"], objects=["o_4"]), claim("count", ["r_3"])],
                                  [step("read_metrics", ["o_4"], ["r_2"]), step("list_objects", [], ["r_3"])],
                                  [VALUE_OF_IT, counted("r_3", HOSTS_3PAR, 6)]),
}


def _answered_about_it(answer: str, *, picked_first: bool):
    """The answer given after the person picked esxi-09 from two of that name, or at once when only one wore it."""
    asked, claims, trace, results = ABOUT_IT_AND_MORE[answer]
    first, second = same_named(1)
    if picked_first:
        records = [said(1, asked), answered(1, [WHICH_ESXI_09], trace=[step("search_objects")]),
                   clicked(2), answered(2, claims, trace=trace)]
        objects = [picked(first, 2), second]
    else:
        records = [said(1, asked), answered(1, claims, trace=trace)]
        objects = [first.model_copy(update={"status": "determined"})]
    state = working_state(records, turn_seq=len(records) // 2 + 1, objects=objects, selections=[], results=results)
    return state, objects


def test_a_pick_answered_with_a_count_under_the_picked_object_and_one_elsewhere_keeps_both():
    state, objects = _answered_about_it("a count under it and one elsewhere", picked_first=True)
    text = prompt.working_state_text(state, objects=objects)
    assert ('- Subject: the 7 object rows r_2 counted with list_objects {"scope": {"container_ref": "o_4", "kind": '
            '"vm"}}; the 6 object rows r_3 counted with list_objects {"scope": {"platform": "3par", "kind": "host"}} '
            '- the answer of turn 2 was about it. "it", "its ..." mean o_4 esxi-09 (esxi, vmware), which the read r_2 '
            'was made under. ' + TOGETHER + 'the object rows r_2 counted (list them with list_objects {"scope": '
            '{"container_ref": "o_4", "kind": "vm"}} without count_only); the object rows r_3 counted (list them with '
            'list_objects {"scope": {"platform": "3par", "kind": "host"}} without count_only); never from a set marked '
            'older.') in text
    assert state.focus.object_refs == ("o_4",) and [one.result_ref for one in state.focus.reads] == ["r_2", "r_3"]


def test_a_pick_answered_with_a_value_of_the_picked_object_and_a_count_keeps_both():
    state, objects = _answered_about_it("a value of it and a count", picked_first=True)
    text = prompt.working_state_text(state, objects=objects)
    assert ('- Subject: o_4 esxi-09 (esxi, vmware); the 6 object rows r_3 counted with list_objects {"scope": '
            '{"platform": "3par", "kind": "host"}} - the answer of turn 2 was about it. Their rows were not read: '
            '"them", "those", "their ..." mean these object rows; list or read them with list_objects {"scope": '
            '{"platform": "3par", "kind": "host"}} without count_only, never from a set held from before.') in text
    assert "made under" not in text
    assert state.focus.object_refs == ("o_4",) and [one.result_ref for one in state.focus.reads] == ["r_3"]


@pytest.mark.parametrize("answer", list(ABOUT_IT_AND_MORE))
def test_an_answer_is_about_the_same_things_whether_its_object_was_picked_or_named(answer):
    after_pick, _ = _answered_about_it(answer, picked_first=True)
    at_once, _ = _answered_about_it(answer, picked_first=False)
    assert (after_pick.focus.object_refs, after_pick.focus.selection_ref, after_pick.focus.reads) == (
        at_once.focus.object_refs, at_once.focus.selection_ref, at_once.focus.reads)
    assert after_pick.focus.reads and after_pick.focus.turn_seq == 1


def test_a_pick_answered_with_a_list_of_what_is_under_the_picked_object_keeps_both_and_the_members_current():
    vms = [obj(f"o_{n}", f"vm-{n}", f"vm-{n}", turn=2, from_ref="s_2", kind="vm") for n in (6, 7)]
    scope = {"container_ref": "o_4", "kind": "vm"}
    listed = result("r_2", "list_objects", {"scope": scope}, Subject(scope=scope), rows=2,
                    summary={"row_kind": "object"})
    records = [said(1, "List the VMs on esxi-09"), answered(1, [WHICH_ESXI_09], trace=[step("search_objects")]),
               clicked(2), answered(2, [claim("count", ["r_2"], selection="s_2")], blocks=[table("r_2", 2, 2)],
                                    trace=[step("list_objects", ["o_4"], ["o_6", "o_7", "s_2", "r_2"])])]
    first, second = same_named(1)
    objects, selections = [picked(first, 2), second, *vms], [listing("s_2", vms, "r_2", turn=2)]
    state = working_state(records, turn_seq=3, objects=objects, selections=selections, results=[listed])
    assert (state.focus.object_refs, state.focus.selection_ref, state.focus.reads) == (("o_4",), "s_2", ())
    assert all(state.older(ref) is None for ref in ("o_4", "s_2", "o_6", "o_7"))
    assert ("- Subject: o_4 esxi-09 (esxi, vmware); s_2 (2 objects, as NG lists them) - the answer of turn 2 was "
            "about it.") in prompt.working_state_text(state, objects=objects, selections=selections)


def test_a_pick_answered_with_a_comparison_keeps_the_other_side_in_the_subject():
    both = result("r_1", "read_metrics", {"subject": {"object_refs": ["o_3", "o_4"]}},
                  Subject(object_refs=["o_3", "o_4"]), rows=2)
    records = COMPARE_ASKED + [clicked(2), answered(2, [claim("comparison", ["r_1"], objects=["o_3", "o_4"])],
                                                    trace=[step("read_metrics", ["o_3", "o_4", "m_1"], ["r_1"])])]
    first, second = same_named(1)
    objects = [APP01, picked(first, 2), second]
    state = working_state(records, turn_seq=3, objects=objects, selections=[], results=[both])
    assert state.focus.object_refs == ("o_4", "o_3") and state.focus.turn_seq == 1
    assert ("- Subject: o_4 esxi-09 (esxi, vmware); o_3 app01 (vm, vmware) - the answer of turn 2 was about it."
            in prompt.working_state_text(state, objects=objects))


def test_counterpart_a_pick_answered_only_about_the_picked_object_keeps_it_alone():
    first, second = same_named(1)
    objects = [picked(first, 2), second]
    records = [said(1, "CPU of esxi-09?"), answered(1, [WHICH_ESXI_09], trace=[step("search_objects")]),
               clicked(2), answered(2, [claim("value", ["r_2"], objects=["o_4"])],
                                    trace=[step("read_metrics", ["o_4"], ["r_2"])])]
    state = working_state(records, turn_seq=3, objects=objects, selections=[], results=[VALUE_OF_IT])
    assert (state.focus.object_refs, state.focus.selection_ref, state.focus.reads) == (("o_4",), None, ())
    assert "- Subject: o_4 esxi-09 (esxi, vmware) - the person picked it in turn 2." in prompt.working_state_text(
        state, objects=objects)


def test_a_read_made_under_a_held_set_beside_one_made_elsewhere_says_which_one_was_made_under_it():
    in_set = counted("r_2", {"selection_ref": "s_1", "conditions": "powered on"}, 2)
    records = LISTED + [said(2, "How many of them are powered on, and how many 3PAR hosts are there?"),
                        answered(2, [claim("count", ["r_2"]), claim("count", ["r_3"])],
                                 trace=[step("list_objects", ["s_1"], ["r_2"]), step("list_objects", [], ["r_3"])])]
    state = _state(records, results=[ESXI_LIST, in_set, counted("r_3", HOSTS_3PAR, 6)])
    text = prompt.working_state_text(state, objects=ESXI, selections=[listing("s_1", ESXI, "r_1")])
    assert '"it", "its ..." mean s_1 (3 objects, as NG lists them), which the read r_2 was made under. ' in text
    assert "those reads were made under" not in text


def test_an_answer_about_an_object_and_a_count_keeps_both():
    hosts = {"platform": "3par", "kind": "host"}
    records = [said(1, "CPU of esxi-01 and how many 3PAR hosts are there?"),
               answered(1, [claim("value", ["r_1"], objects=["o_1"]), claim("count", ["r_2"])],
                        trace=[step("read_metrics", ["o_1", "m_1"], ["r_1"]), step("list_objects", [], ["r_2"])])]
    state = working_state(records, turn_seq=2, objects=[ESXI_01], selections=[],
                          results=[HOST_CPU, counted("r_2", hosts, 6)])
    text = prompt.working_state_text(state, objects=[ESXI_01])
    assert ('- Subject: o_1 esxi-01 (esxi, vmware); the 6 object rows r_2 counted with list_objects {"scope": '
            '{"platform": "3par", "kind": "host"}} - the answer of turn 1 was about it. Their rows were not read: '
            '"them", "those", "their ..." mean these object rows; list or read them with list_objects {"scope": '
            '{"platform": "3par", "kind": "host"}} without count_only, never from a set held from before.') in text
    # the count was not made under the host, so nothing says it was
    assert "made under" not in text
    assert state.focus.object_refs == ("o_1",) and [one.result_ref for one in state.focus.reads] == ["r_2"]


def test_an_answer_listing_a_set_and_counting_a_scope_means_both_by_them():
    records = [said(1, "List the ESXi hosts and how many datastores are there?"),
               answered(1, [claim("count", ["r_1"], selection="s_1"), claim("count", ["r_2"])],
                        blocks=[table("r_1", 3, 3)],
                        trace=[step("list_objects", [], ["o_1", "o_2", "o_3", "s_1", "r_1"]),
                               step("list_objects", [], ["r_2"])])]
    state = _state(records, results=[ESXI_LIST, DATASTORES], turn_seq=2)
    text = prompt.working_state_text(state, objects=ESXI, selections=[listing("s_1", ESXI, "r_1")])
    assert ('- Subject: s_1 (3 objects, as NG lists them); the 12 object rows r_2 counted with list_objects {"scope": '
            '{"platform": "vmware", "kind": "datastore"}} - the answer of turn 1 was about it. ' + TOGETHER +
            'the members of s_1; the object rows r_2 counted (list them with list_objects {"scope": {"platform": '
            '"vmware", "kind": "datastore"}} without count_only); never from a set marked older.') in text
    assert state.focus.selection_ref == "s_1" and [one.result_ref for one in state.focus.reads] == ["r_2"]


def test_counterpart_a_count_and_a_listing_of_the_same_scope_are_said_once_as_the_listed_set():
    scope = {"platform": "vmware", "kind": "esxi"}
    records = [said(1, "How many ESXi hosts are there? List them."),
               answered(1, [claim("count", ["r_2"]), claim("count", ["r_1"], selection="s_1")],
                        blocks=[table("r_1", 3, 3)], trace=[step("list_objects", [], ["r_2"]),
                                                            step("list_objects", [], ["o_1", "o_2", "o_3", "s_1",
                                                                                      "r_1"])])]
    state = _state(records, results=[ESXI_LIST, counted("r_2", scope, 3)], turn_seq=2)
    text = prompt.working_state_text(state, objects=ESXI, selections=[listing("s_1", ESXI, "r_1")])
    assert "- Subject: s_1 (3 objects, as NG lists them) - the answer of turn 1 was about it." in text
    assert "counted with" not in text


def test_counterpart_the_same_count_made_twice_is_one_subject_the_newest():
    scope = {"platform": "vmware", "kind": "datastore"}
    records = LISTED + [said(2, "How many datastores are there, counted again?"),
                        answered(2, [claim("count", ["r_2"]), claim("count", ["r_3"])],
                                 trace=[step("list_objects", [], ["r_2"]), step("list_objects", [], ["r_3"])])]
    state = _state(records, results=[ESXI_LIST, counted("r_2", scope, 12), counted("r_3", scope, 12)])
    text = prompt.working_state_text(state)
    assert ('- Subject: the 12 object rows r_3 counted with list_objects {"scope": {"platform": "vmware", "kind": '
            '"datastore"}} - the answer of turn 2 was about it. Their rows were not read:') in text
    assert "r_2" not in text


@pytest.mark.parametrize("tool", ["capabilities", "search_objects"])
@pytest.mark.parametrize("scoped", [True, False])
def test_a_lookup_that_found_nothing_keeps_the_subject_with_or_without_a_scope(tool, scoped):
    scope = {"platform": "vmware", "kind": "vm"}
    nothing = result("r_2", tool, {"query": "disk latency", **({"scope": scope} if scoped else {})},
                     Subject(scope=scope) if scoped else Subject(), rows=0, summary={"row_kind": "measure"})
    records = ASKED_OF_THE_HOST + [said(2, "Does XorMon record disk latency for VMware VMs?"),
                                   answered(2, [claim("absence", ["r_2"])], trace=[step(tool, [], ["r_2"])])]
    state = working_state(records, turn_seq=3, objects=[ESXI_01], selections=[], results=[HOST_CPU, nothing])
    assert (state.focus.object_refs, state.focus.turn_seq) == (("o_1",), 1)
    assert state.older("o_1") is None
    assert "- Subject: o_1 esxi-01 (esxi, vmware) - the answer of turn 1 was about it." in prompt.working_state_text(
        state, objects=[ESXI_01])
