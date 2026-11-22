"""What a turn's tool calls may be about, checked before any tool runs: candidates are never read before a choice,
only what the person can point at counts as "it", and a shown list is paged, never read anew."""

from __future__ import annotations

import dataclasses
import json
from typing import Any

import pytest

from pyxbotagent.adapters.scripted import tool_calls
from pyxbotagent.agent.loop import KIND_BOUND_TOOLS, NOTHING_CONFIRMED, TurnBinding, asks_only_to_continue
from pyxbotagent.agent.turns import TurnOutput, book_for
from pyxbotagent.compose.display import column
from pyxbotagent.core.envelope import RefsOut, ToolAnswer
from pyxbotagent.core.errors import Refusal
from pyxbotagent.core.ids import new_uuid
from pyxbotagent.core.model import MESSAGE_CONTRACT, Grain
from pyxbotagent.core.refs import (Freshness, MeasureOrigin, MeasureRef, ObjectRef, Order, Origin, Recipe, Result,
                             Selection, SelectionOrigin, Subject, pending_data)
from pyxbotagent.core.threads import MessageRecord, working_state
from pyxbotagent.testing import SAMPLE_NOW_MS, ask_request, chat_context

TODAY = {"kind": "calendar", "calendar": "today"}
THREAD = chat_context().thread_id


def refusal_of(call) -> Refusal | None:
    try:
        call()
    except Refusal as exc:
        return exc
    return None


def _shown(*lists: tuple[str, int, int]) -> list[MessageRecord]:
    """One committed turn whose answer showed these lists: (result ref, rows shown, rows stored)."""
    blocks = [{"type": "table", "title": "Related objects", "claim_ids": [],
               "config": {"rows_inline": [["row"]] * shown, "data_ref": {"ref": ref, "kind": "rows", "total": total}}}
              for ref, shown, total in lists]
    return [MessageRecord(message_id=new_uuid(), thread_id=THREAD, seq=1, role="user", text="Where does it live?",
                          created_at=SAMPLE_NOW_MS),
            MessageRecord(message_id=new_uuid(), thread_id=THREAD, seq=1, role="assistant", created_at=SAMPLE_NOW_MS,
                          message={"claims": [], "blocks": blocks, "trace": []})]


def _set_of(ref: str, result_ref: str) -> Selection:
    return Selection(ref=ref, recipe=Recipe(tool="relations", args={}), item_ids=["a"], order=Order(label="as listed"),
                     complete=True, total_count=1, origin=SelectionOrigin(turn_seq=1, operation="tool"),
                     result_ref=result_ref, created_at=SAMPLE_NOW_MS)


def _binding(sentence: str, *lists: tuple[str, int, int]) -> TurnBinding:
    state = working_state(_shown(*lists), turn_seq=2, selections=[_set_of("s_1", "r_1"), _set_of("s_2", "r_2")])
    return TurnBinding(sentence, state, turn_seq=2)


@pytest.mark.parametrize("sentence", ["show more", "showing all", "next", "the rest", "Show me the rest, please.",
                                      "all of them", "show the full list"])
def test_a_sentence_asking_only_for_more_continues(sentence):
    assert asks_only_to_continue(sentence)


@pytest.mark.parametrize("sentence", ["show all devices under Tape", "and its memory?", "show them", "", None,
                                      "top 5 VMs by CPU", "show all VMs in cluster Production"])
def test_a_sentence_that_asks_for_anything_else_does_not(sentence):
    assert not asks_only_to_continue(sentence)


def test_the_rest_of_the_one_list_shown_is_paged_and_nothing_is_read_anew(store, ctx, tctx):
    binding = _binding("showing all", ("r_1", 2, 6))
    new_read = refusal_of(lambda: binding.check("relations", {"object_ref": "o_1", "direction": "parents"},
                                                 store=store, tctx=tctx, made_now=set()))
    assert new_read is not None and new_read.code == "malformed_request"
    assert new_read.detail["continues"] == "r_1" and (new_read.detail["shown"], new_read.detail["total"]) == (2, 6)
    assert "Page r_1 with read_result (offset 2)" in new_read.detail["next_step"]
    assert "r_1" not in new_read.message and "read_result" not in new_read.message  # the sentence is for the person
    for name, args in (("read_result", {"result_ref": "r_1", "paging": {"offset": 2}}),
                       ("read_selection", {"selection_ref": "s_1"})):
        binding.check(name, args, store=store, tctx=tctx, made_now=set())
    other = refusal_of(lambda: binding.check("read_result", {"result_ref": "r_9"}, store=store, tctx=tctx,
                                             made_now=set()))
    assert other is not None and other.code == "malformed_request"
    assert "(Related objects, 2 of 6 shown)" in binding.said() and "r_1" not in binding.said()


def test_a_sentence_that_says_what_it_wants_is_not_a_continuation(store, ctx, tctx):
    binding = _binding("show all devices under Tape", ("r_1", 2, 6))
    assert binding.continued == () and binding.said() is None
    binding.check("list_objects", {"scope": {"class": "tape", "kind": "library"}}, store=store, tctx=tctx,
                  made_now=set())


def test_a_list_shown_whole_leaves_nothing_to_continue(store, ctx, tctx):
    # a list already shown whole: only its end is read, so the answer can say every row is shown above
    binding = _binding("show all", ("r_1", 10, 10))
    assert binding.continued == () and [one.result_ref for one in binding.shown_whole] == ["r_1"]
    new_read = refusal_of(lambda: binding.check("list_objects", {"scope": {"kind": "vm"}}, store=store, tctx=tctx,
                                                 made_now=set()))
    assert new_read is not None and new_read.code == "malformed_request"
    assert "every row of it is shown above already" in new_read.message and "r_1" not in new_read.message
    assert "read_result r_1 offset 10" in new_read.detail["next_step"]
    binding.check("read_result", {"result_ref": "r_1", "paging": {"offset": 10}}, store=store, tctx=tctx,
                  made_now=set())


def test_counterexample_a_whole_list_and_a_sentence_asking_for_something_else_reads_it(store, ctx, tctx):
    binding = _binding("show all VMs in cluster Production", ("r_1", 10, 10))
    assert binding.shown_whole == () and binding.continued == ()
    binding.check("list_objects", {"scope": {"kind": "vm"}}, store=store, tctx=tctx, made_now=set())


def test_with_several_lists_shown_which_one_is_asked_first(store, ctx, tctx):
    binding = _binding("show more", ("r_1", 2, 6), ("r_2", 2, 7), ("r_3", 1, 1))
    assert [one.result_ref for one in binding.continued] == ["r_1", "r_2"]
    refused = refusal_of(lambda: binding.check("read_result", {"result_ref": "r_1"}, store=store, tctx=tctx,
                                               made_now=set()))
    assert refused is not None and refused.code == "ambiguous_subject"
    assert [one["result_ref"] for one in refused.detail["lists"]] == ["r_1", "r_2"]
    assert "options are the sets of those lists (s_1, s_2)" in refused.detail["next_step"]


def _hold(store, ctx, *objects: ObjectRef) -> None:
    for one in objects:
        assert store.allocate_ref(ctx, "o") == one.ref
        store.put_object_ref(ctx, one)


def _object(ref: str, name: str, *, status: str = "determined", kind: str = "vm", how: str = "named",
            turn: int = 1) -> ObjectRef:
    return ObjectRef(ref=ref, item_id=f"item-{ref}", platform="vmware", kind=kind, name=name, verified_by="search",
                     verified_at=SAMPLE_NOW_MS, status=status, candidates_found=2 if status == "candidate" else 1,
                     origin=Origin(turn_seq=turn, how=how, phrase=name if how == "named" else None))


def test_nothing_is_read_about_candidates_before_the_person_picks(store, ctx, tctx):
    _hold(store, ctx, _object("o_1", "db01", status="candidate"), _object("o_2", "db01", status="candidate"),
          _object("o_3", "app01"))
    binding = TurnBinding("CPU of db01 and app01?", None, turn_seq=1)
    for args in ({"subject": {"object_ref": "o_1"}, "measure_ref": "m_1", "period": TODAY},
                 {"subject": {"object_refs": ["o_1", "o_2"]}, "measure_ref": "m_1", "period": TODAY}):
        refused = refusal_of(lambda: binding.check("read_metrics", args, store=store, tctx=tctx, made_now=set()))
        assert refused is not None and refused.code == "ambiguous_subject"
        assert "the name db01" in refused.message and "o_1" not in refused.message
    # the counterparts: an object that is not a candidate is read, and finding tools are never held back
    binding.check("read_metrics", {"subject": {"object_ref": "o_3"}, "measure_ref": "m_1", "period": TODAY},
                  store=store, tctx=tctx, made_now=set())
    binding.check("capabilities", {"object_ref": "o_1"}, store=store, tctx=tctx, made_now=set())


def test_a_tool_bound_to_kinds_may_be_sent_candidates_none_of_its_kinds(store, ctx, tctx):
    assert "esxi" not in KIND_BOUND_TOOLS["advisor"] and "vm" in KIND_BOUND_TOOLS["advisor"]
    _hold(store, ctx, *[_object(f"o_{n}", "esxi-01", status="candidate", kind="esxi") for n in (1, 2)],
          *[_object(f"o_{n}", "vm11-1", status="candidate", kind="vm") for n in (3, 4)])
    binding = TurnBinding("Is esxi-01 oversized?", None, turn_seq=1)
    binding.check("advisor", {"subject": {"object_refs": ["o_1", "o_2"]}}, store=store, tctx=tctx, made_now=set())
    # the counterpart: candidates of a kind it covers are asked about first
    refused = refusal_of(lambda: binding.check("advisor", {"subject": {"object_refs": ["o_3", "o_4"]}}, store=store,
                                               tctx=tctx, made_now=set()))
    assert refused is not None and refused.code == "ambiguous_subject"


def test_an_object_only_come_across_in_an_earlier_turn_is_not_what_the_question_is_about(store, ctx, tctx):
    listed = _object("o_1", "esxi-01", kind="esxi", how="listed")
    named = _object("o_2", "app01")
    _hold(store, ctx, listed, named)
    state = working_state([], turn_seq=2, objects=[listed, named])
    binding = TurnBinding("And which VMs are running on it?", state, turn_seq=2)
    refused = refusal_of(lambda: binding.check("relations", {"object_ref": "o_1", "direction": "children"},
                                               store=store, tctx=tctx, made_now=set()))
    assert refused is not None and refused.code == "ambiguous_subject"
    assert refused.detail["object_refs"] == ["o_1"]
    # no turn confirmed anything yet: the person reads that "it" points at nothing, and is asked which object
    assert refused.message == NOTHING_CONFIRMED and refused.detail["for_person"] is True
    # the counterparts: what the person named, and what a tool of this very turn found, are read
    binding.check("relations", {"object_ref": "o_2", "direction": "children"}, store=store, tctx=tctx,
                  made_now=set())
    binding.check("relations", {"object_ref": "o_1", "direction": "children"}, store=store, tctx=tctx,
                  made_now={"o_1"})


def _stand_in(world, name: str, answer: Any = None) -> list[dict[str, Any]]:
    """A tool that records the arguments it ran with and answers `answer` (a refusal is raised)."""
    ran: list[dict[str, Any]] = []

    @world.registry.tool(name)
    def run(tctx, store, ng, args):
        ran.append(args)
        if isinstance(answer, Refusal):
            raise answer
        return answer(tctx, store, args) if callable(answer) else ToolAnswer(
            tool=name, refs_out=RefsOut(), extras={"available_kinds": []} if name == "relations" else {})

    return ran


def _list_hosts(tctx, store, args) -> ToolAnswer:
    """What a listing keeps: its objects (listed, not named), the set and the rows behind it."""
    ctx = tctx.call
    selection, result = store.allocate_ref(ctx, "s"), store.allocate_ref(ctx, "r")
    held = []
    for name in ("esxi-01", "esxi-02"):
        one = ObjectRef(ref=store.allocate_ref(ctx, "o"), item_id=f"host-{name}", platform="vmware", kind="esxi",
                        name=name, verified_by="listing", verified_at=tctx.now_ms(), status="determined",
                        candidates_found=1, origin=Origin(turn_seq=ctx.turn_seq, how="listed", from_ref=selection))
        store.put_object_ref(ctx, one)
        held.append(one)
    items = [one.item_id for one in held]
    store.put_selection(ctx, Selection(ref=selection, recipe=Recipe(tool="list_objects", args=args), item_ids=items,
                                       order=Order(label="as NG lists them"), complete=True, total_count=len(items),
                                       origin=SelectionOrigin(turn_seq=ctx.turn_seq, operation="tool"),
                                       result_ref=result, created_at=tctx.now_ms()))
    store.put_result(ctx, Result(ref=result, tool="list_objects", recipe=Recipe(tool="list_objects", args=args),
                                 subject=Subject(selection_ref=selection), shape="rows", row_count=len(items),
                                 complete=True, freshness=Freshness(read_at=tctx.now_ms()),
                                 data=pending_data(tctx.now_ms()), created_at=tctx.now_ms()),
                     {"rows": [{"item_id": item} for item in items]})
    return ToolAnswer(tool="list_objects", refs_out=RefsOut(object_refs=[one.summary() for one in held],
                                                            selection_ref=selection, result_ref=result),
                      extras={"count": len(items), "count_only": False})


def _told(model, call: int) -> dict[str, Any]:
    """The refusal the model read before its call number `call` (from 1)."""
    return json.loads(model.requests[call - 1]["messages"][-1]["content"])["error"]


def _compose(*claims: dict[str, Any]):
    return tool_calls(("compose_answer", {"claims": list(claims)}))


def _unavailable(reason: str) -> dict[str, Any]:
    return {"kind": "unavailable", "result_refs": [], "unavailable_reason": reason}


def _value(obj: str, result: str, measure: str) -> dict[str, Any]:
    return {"kind": "value", "subject": {"object_refs": [obj], "selection_ref": None}, "result_refs": [result],
            "measure_ref": measure, "row": {"object_ref": obj}}


@pytest.mark.usefixtures("chosen_windows_allowed")
def test_after_a_ranking_ng_did_not_answer_it_points_at_no_host_listed_along_the_way(turn, world, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    _stand_in(world, "list_objects", _list_hosts)
    relations = _stand_in(world, "relations")
    world.refuse_metrics = Refusal("ng_error", "NG closed the connection without answering.")
    first, _ = turn("Which ESXi host has the highest CPU utilization?", [
        tool_calls(("list_objects", {"scope": {"platform": "vmware", "kind": "esxi"}})),
        tool_calls(("read_metrics", {"subject": {"selection_ref": "s_1"}, "measure_ref": measure, "period": TODAY})),
        _compose(_unavailable("ng_error")),
    ])
    assert [claim["reason_code"] for claim in first["claims"]] == ["ng_error"]
    message, model = turn("And which VMs are running on it?", [
        tool_calls(("relations", {"object_ref": "o_1", "direction": "children", "kind": "vm"})),
        _compose(_unavailable("ambiguous_subject")),
    ])
    assert relations == []  # nothing was read about a host nobody named or saw
    told = _told(model, 2)
    assert told["code"] == "ambiguous_subject" and told["detail"]["object_refs"] == ["o_1"]
    assert told["detail"]["subject"] == "none" and "working state" in told["detail"]["next_step"]
    claim = message["claims"][0]
    assert claim["kind"] == "unavailable" and claim["reason_code"] == "ambiguous_subject"


@pytest.mark.usefixtures("chosen_windows_allowed")
def test_after_a_read_of_a_named_object_brought_nothing_its_memory_is_still_that_object(turn, world, store, ctx, kit):
    cpu = kit.seed_cpu(store, ctx)
    memory = store.allocate_ref(ctx, "m")
    store.put_measure_ref(ctx, MeasureRef(ref=memory, measure_kind="metric", grain=Grain(platform="vmware", kind="vm"),
                                          key="mem_util", unit="%", label="Memory", source="ng-metadata",
                                          origin=MeasureOrigin(turn_seq=1, how="capabilities")))
    world.refuse_metrics = Refusal("ng_error", "NG closed the connection without answering.")
    turn("What is the CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("read_metrics", {"subject": {"object_ref": "o_1"}, "measure_ref": cpu, "period": TODAY})),
        _compose(_unavailable("ng_error")),
    ])
    world.refuse_metrics = None
    # a memory word is looked up in its own turn: the offer keeps the measure under it again
    kit.looks_up(world)
    message, _ = turn("And its memory?", [
        tool_calls(("capabilities", {"object_ref": "o_1", "query": "memory"})),
        tool_calls(("read_metrics", {"subject": {"object_ref": "o_1"}, "measure_ref": memory, "period": TODAY})),
        _compose(_value("o_1", "r_1", memory)),
    ])
    assert [name for name, _ in world.sentences].count("read_metrics") == 2
    claim = message["claims"][0]
    assert claim["kind"] == "value" and claim["verification"]["passed"] and claim["subject"]["object_refs"] == ["o_1"]


def test_a_candidate_is_not_read_before_the_pick_and_the_picked_one_is(turn, world, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    first, model = turn("CPU of db01 today?", [
        tool_calls(("search_objects", {"query": "db01"})),
        tool_calls(("read_metrics", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": TODAY})),
        _compose(_value("o_1", "r_1", measure)),
    ])
    assert "read_metrics" not in [name for name, _ in world.sentences]
    told = _told(model, 3)
    assert told["code"] == "ambiguous_subject" and told["detail"]["object_refs"] == ["o_1"]
    claim = first["claims"][0]
    assert claim["kind"] == "question" and claim["why"] == "ambiguous_object"
    message, _ = turn("", [
        tool_calls(("read_metrics", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": TODAY})),
        _compose(_value("o_1", "r_1", measure)),
    ], answer_to={"question_id": claim["question_id"], "option_id": "1"})
    assert [name for name, _ in world.sentences].count("read_metrics") == 1
    assert message["claims"][0]["verification"]["passed"] and message["claims"][0]["value"]["number"] == 12.0


def test_the_advisor_is_sent_hosts_of_one_name_it_refuses_by_kind_but_not_vms_of_one_name(turn, world, kit,
                                                                                           monkeypatch):
    monkeypatch.setitem(kit.OBJECTS, "esxi-01", [
        {"item_id": f"host-{side}", "name": "esxi-01", "platform": "vmware", "kind": "esxi", "parent": f"dc-{side}"}
        for side in "ab"])
    advisor = _stand_in(world, "advisor", Refusal(
        "unsupported", "NG's advisor gives right-sizing advice only for objects of kind vm, server, node or pool; "
                       "esxi-01 is of kind esxi (vmware), which it does not cover.",
        detail={"not_covered": [{"platform": None, "kind": "esxi"}], "object_refs": ["o_1", "o_2"]}))
    message, _ = turn("Is ESXi host esxi-01 oversized?", [
        tool_calls(("search_objects", {"query": "esxi-01"})),
        tool_calls(("advisor", {"subject": {"object_refs": ["o_1", "o_2"]}})),
        _compose(_unavailable("unsupported")),
    ])
    assert len(advisor) == 1  # it ran, refused both by kind and read nothing: no choice was needed
    assert message["claims"][0]["reason_code"] == "unsupported"
    # the counterpart: VMs are of a kind the advisor covers, so which one is meant is asked first
    message, model = turn("Is db01 oversized?", [
        tool_calls(("search_objects", {"query": "db01"})),
        tool_calls(("advisor", {"subject": {"object_refs": ["o_3", "o_4"]}})),
        _compose({"kind": "question", "result_refs": [], "question": {
            "text": "", "why": "ambiguous_object", "allow_free_text": True,
            "options": [{"object_ref": "o_3"}, {"object_ref": "o_4"}]}}),
    ])
    assert len(advisor) == 1 and _told(model, 3)["code"] == "ambiguous_subject"
    assert message["claims"][0]["kind"] == "question"


def _seed_a_long_list(store, clock, *, total: int = 25) -> None:
    """A committed first turn whose answer showed 20 of the 25 VMs it listed (the rest is stored)."""

    def work(handle):
        buffer, ctx = handle.store, handle.ctx
        selection, result = buffer.allocate_ref(ctx, "s"), buffer.allocate_ref(ctx, "r")
        items = [f"vm-{n:02d}" for n in range(1, total + 1)]
        for item in items:
            buffer.put_object_ref(ctx, ObjectRef(
                ref=buffer.allocate_ref(ctx, "o"), item_id=item, platform="vmware", kind="vm", name=item,
                verified_by="listing", verified_at=clock(), status="determined", candidates_found=1,
                origin=Origin(turn_seq=handle.seq, how="listed", from_ref=selection)))
        buffer.put_selection(ctx, Selection(ref=selection, recipe=Recipe(tool="list_objects", args={}), item_ids=items,
                                            order=Order(label="as NG lists them"), complete=True, total_count=total,
                                            origin=SelectionOrigin(turn_seq=handle.seq, operation="tool"),
                                            result_ref=result, created_at=clock()))
        buffer.put_result(ctx, Result(ref=result, tool="list_objects", recipe=Recipe(tool="list_objects", args={}),
                                      subject=Subject(selection_ref=selection), shape="rows", row_count=total,
                                      complete=True, freshness=Freshness(read_at=clock()), data=pending_data(clock()),
                                      created_at=clock()), {"rows": [{"item_id": item} for item in items]})
        table = {"id": "b_1", "type": "table", "state": "ready", "title": f"{total} VMs",
                 "fallback_text": f"{total} VMs.", "claim_ids": [], "badges": [], "error": None,
                 "config": {"columns": [column("name", "Name")],
                            "rows_inline": [[item] for item in items[:20]],
                            "data_ref": {"ref": result, "kind": "rows", "total": total, "series_index": None,
                                         "page_size": 100, "state": "present"},
                            "total_rows": total, "order": None, "status_palette": None, "collapsed": False,
                            "window": None}}
        return TurnOutput(message={
            "schema_version": MESSAGE_CONTRACT, "id": new_uuid(), "thread_id": ctx.thread_id, "turn_seq": handle.seq,
            "role": "assistant", "state": "ready", "handler": "agent", "created_at": clock(), "blocks": [table],
            "claims": [], "trace": [], "usage": None, "standing": None, "error": None, "turn_ms": 1})

    answer = book_for(store, clock=clock).run(ask_request("List the VMs.", turn_token="seed-1", now_ms=clock()), work)
    assert answer["state"] == "ready"


def test_showing_all_pages_the_list_already_shown_and_reads_nothing_anew(turn, world, store, clock):
    _seed_a_long_list(store, clock)
    relations = _stand_in(world, "relations")
    pages = _stand_in(world, "read_result", lambda tctx, held, args: ToolAnswer(
        tool="read_result", refs_out=RefsOut(result_ref=args["result_ref"]), extras={}))
    message, model = turn("showing all", [
        tool_calls(("relations", {"object_ref": "o_1", "direction": "parents"})),
        tool_calls(("read_result", {"result_ref": "r_1", "paging": {"offset": 20}})),
        _compose(_unavailable("malformed_request")),
    ])
    assert relations == [] and [one["result_ref"] for one in pages] == ["r_1"]
    told = _told(model, 2)
    assert told["code"] == "malformed_request" and told["detail"]["continues"] == "r_1"
    assert "read_result (offset 20)" in told["detail"]["next_step"]
    checks = [step["summary"] for step in message["trace"] if step["kind"] == "check"]
    assert any("(25 VMs, 20 of 25 shown); nothing new is read for it" in one for one in checks)


def test_a_sentence_naming_something_new_after_a_long_list_reads_it(turn, world, store, clock):
    """Counterpart: a sentence naming something new is not a continuation, and a VM the list showed can be pointed at."""
    _seed_a_long_list(store, clock)
    relations = _stand_in(world, "relations")
    turn("Show all parents of vm-01", [
        tool_calls(("relations", {"object_ref": "o_1", "direction": "parents"})),
        _compose(_unavailable("unsupported")),
    ])
    assert relations == [{"object_ref": "o_1", "direction": "parents"}]


def test_what_this_turn_found_again_counts_as_this_turns_in_every_round_of_it(store, ctx, clock, tctx):
    """An object a tool re-finds in a later round is the turn's own again, even if the listing kept its older origin."""
    from pyxbotagent.agent.turns import TurnBuffer

    listed = _object("o_1", "esxi-01", kind="esxi", how="listed")
    _hold(store, ctx, listed)
    buffer = TurnBuffer(store, ctx.with_turn(2), seq=2, clock=clock, result_data_hours=24)
    turn_ctx = dataclasses.replace(tctx, call=ctx.with_turn(2))
    binding = TurnBinding("Which VMs run on it?", working_state([], turn_seq=2, objects=[listed]), turn_seq=2)
    refused = refusal_of(lambda: binding.check("relations", {"object_ref": "o_1", "direction": "children"},
                                               store=buffer, tctx=turn_ctx, made_now=set()))
    assert refused is not None and refused.code == "ambiguous_subject"
    buffer.put_object_ref(ctx.with_turn(2), listed)  # listed again in this turn: it keeps its origin
    assert buffer.refs_kept(ctx.with_turn(2)) == {"o_1"}
    binding.check("relations", {"object_ref": "o_1", "direction": "children"}, store=buffer, tctx=turn_ctx,
                  made_now=set())


#: Sentences asking only for more or all of something, naming nothing new.
BARE_MORE = ["show more", "showing all", "next", "the rest", "Show me the rest, please.", "all of them",
             "show the full list", "list all", "show everything"]


def _answered(*claims: dict[str, Any], blocks: list[dict[str, Any]], asked: str = "How many ports under Switch01?",
              trace: list[dict[str, Any]] | None = None) -> list[MessageRecord]:
    return [MessageRecord(message_id=new_uuid(), thread_id=THREAD, seq=1, role="user", text=asked,
                          created_at=SAMPLE_NOW_MS),
            MessageRecord(message_id=new_uuid(), thread_id=THREAD, seq=1, role="assistant", created_at=SAMPLE_NOW_MS,
                          message={"claims": list(claims), "blocks": blocks, "trace": trace or []})]


def _claim(kind: str, *, objects: list[str], results: list[str], **more: Any) -> dict[str, Any]:
    return {"id": "c_1", "kind": kind, "turn_seq": 1, "subject": {"object_refs": objects, "selection_ref": None},
            "source": {"result_refs": results}, "text": "placeholder", "verification": {"passed": True}, **more}


def _no_list_answer(shape: str) -> list[MessageRecord]:
    """One committed turn about o_1 whose answer shows no list: its one block has no stored rows behind it."""
    value = {"type": "value", "claim_ids": ["c_1"], "title": "Port Count",
             "config": {"subject": {"text": "Switch01"}, "value": {"number": 28, "unit": None, "text": "28"}}}
    text = {"type": "text", "claim_ids": ["c_1"], "title": None, "config": {"markdown": "placeholder", "citations": []}}
    claims = {"property": (_claim("property", objects=["o_1"], results=["r_1"]), value),
              "value": (_claim("value", objects=["o_1"], results=["r_1"]), value),
              "existence": (_claim("existence", objects=["o_1"], results=["r_1"]), text),
              "refusal": (_claim("unavailable", objects=["o_1"], results=[], reason_code="ng_error"), text)}
    claim, block = claims[shape]
    return _answered(claim, blocks=[block])


def _switch_and_app(store, ctx) -> list[ObjectRef]:
    held = [_object("o_1", "Switch01", kind="switch"), _object("o_2", "app01")]
    _hold(store, ctx, *held)
    return held


@pytest.mark.parametrize("shape", ["property", "value", "existence", "refusal"])
@pytest.mark.parametrize("sentence", BARE_MORE)
def test_more_after_an_answer_without_a_list_stays_on_its_subject(sentence, shape, store, ctx, tctx):
    held = _switch_and_app(store, ctx)
    state = working_state(_no_list_answer(shape), turn_seq=2, objects=held)
    assert state.focus.state == "confirmed" and state.focus.object_refs == ("o_1",) and state.shown == ()
    binding = TurnBinding(sentence, state, turn_seq=2)
    for name, args in (("devices", {}), ("list_objects", {"scope": {"kind": "vm"}}),
                       ("search_objects", {"query": "Switch01"}),
                       ("read_metrics", {"subject": {"object_ref": "o_2"}, "measure_ref": "m_1", "period": TODAY})):
        refused = refusal_of(lambda: binding.check(name, args, store=store, tctx=tctx, made_now=set()))
        assert refused is not None and refused.code == "malformed_request", name
        assert "Switch01" in refused.message and "o_1" not in refused.message  # the sentence is for the person
        assert refused.detail["subject_refs"] == ["o_1"] and "o_1" in refused.detail["next_step"]
    # the counterparts: what belongs to the subject is read, and so is what a call about it made this turn
    for name, args, made in (("relations", {"object_ref": "o_1", "direction": "children"}, set()),
                             ("list_objects", {"scope": {"kind": "port", "container_ref": "o_1"}}, set()),
                             ("capabilities", {"object_ref": "o_1"}, set()),
                             ("read_selection", {"selection_ref": "s_3"}, {"s_3"})):
        binding.check(name, args, store=store, tctx=tctx, made_now=made)
    assert "stay on what that answer was about" in binding.said() and "o_1" not in binding.said()


def test_counterexample_after_an_answer_without_a_list_a_sentence_naming_what_it_wants_reads_it(store, ctx, tctx):
    held = _switch_and_app(store, ctx)
    binding = TurnBinding("list all ports", working_state(_no_list_answer("property"), turn_seq=2, objects=held),
                          turn_seq=2)
    assert binding.said() is None
    binding.check("list_objects", {"scope": {"kind": "port"}}, store=store, tctx=tctx, made_now=set())


def test_more_while_the_person_has_not_picked_between_candidates_asks_which_one_first(store, ctx, tctx):
    held = [_object("o_1", "db01", status="candidate"), _object("o_2", "db01", status="candidate")]
    _hold(store, ctx, *held)
    question = _claim("question", objects=["o_1", "o_2"], results=[], why="ambiguous_object",
                      options=[{"id": "1", "object_ref": "o_1"}, {"id": "2", "object_ref": "o_2"}])
    state = working_state(_answered(question, blocks=[], asked="CPU of db01?"), turn_seq=2, objects=held)
    assert state.focus.state == "choosing" and state.shown == ()
    binding = TurnBinding("all of them", state, turn_seq=2)
    for name, args in (("devices", {}), ("list_objects", {"scope": {"kind": "vm"}}),
                       ("search_objects", {"query": "db01"})):
        refused = refusal_of(lambda: binding.check(name, args, store=store, tctx=tctx, made_now=set()))
        assert refused is not None and refused.code == "ambiguous_subject", name
        assert refused.detail["object_refs"] == ["o_1", "o_2"] and "the name db01" in refused.message
    assert "asked first" in binding.said()


@pytest.mark.parametrize("earlier", ["none", "nothing_answered"])
def test_more_with_nothing_earlier_to_stay_on_asks_what_is_meant(earlier, store, ctx, tctx):
    records = [] if earlier == "none" else _answered(
        _claim("unavailable", objects=[], results=[], reason_code="ng_error"), blocks=[], asked="How many VMs?",
        trace=[{"kind": "tool", "tool": "list_objects", "refs_in": []}])
    seq = 1 if earlier == "none" else 2
    state = working_state(records, turn_seq=seq)
    assert state.focus.state == "none"
    binding = TurnBinding("list all", state, turn_seq=seq)
    for name, args in (("devices", {}), ("list_objects", {"scope": {"kind": "vm"}})):
        refused = refusal_of(lambda: binding.check(name, args, store=store, tctx=tctx, made_now=set()))
        assert refused is not None and refused.code == "ambiguous_subject", name
        assert refused.detail["subject"] == "none" and "missing_scope" in refused.detail["next_step"]
        assert refused.detail["for_person"] is True
    assert "asked first" in binding.said()


def _vm_count(store, ctx, clock, scope: dict[str, Any]) -> Result:
    """A count NG made without reading rows (no set, no object): what 'how many VMware VMs' rests on."""
    now = clock()
    return store.put_result(ctx, Result(
        ref=store.allocate_ref(ctx, "r"), tool="list_objects",
        recipe=Recipe(tool="list_objects", args={"scope": scope, "count_only": True}), subject=Subject(scope=scope),
        shape="value", summary={"count": 146, "count_only": True}, complete=True, freshness=Freshness(read_at=now),
        data=pending_data(now), created_at=now), {"count": 146, "count_only": True})


def test_more_after_a_count_without_an_object_reads_that_same_count_as_a_list(store, ctx, tctx, clock):
    from pyxbotagent.agent.loop import last_answer_results

    counted = _vm_count(store, ctx, clock, {"platform": "vmware", "kind": "vm"})
    value = {"type": "value", "claim_ids": ["c_1"], "title": "146 VMs", "config": {"value": {"number": 146}}}
    records = _answered(_claim("count", objects=[], results=[counted.ref]), blocks=[value],
                        asked="How many VMware VMs are there?")
    assert last_answer_results(records, store.list_results(ctx)) == (counted,)
    state = working_state(records, turn_seq=2)
    assert state.focus.state == "none" and state.shown == ()
    binding = TurnBinding("list all", state, turn_seq=2, rested_on=(counted,))
    # the same read, written as the person or the model says the key, only without count_only
    binding.check("list_objects", {"scope": {"platform": "VMware", "kind": "vm"}}, store=store, tctx=tctx,
                  made_now=set())
    binding.check("read_result", {"result_ref": counted.ref}, store=store, tctx=tctx, made_now=set())
    for name, args in (("list_objects", {"scope": {"kind": "vm"}}), ("devices", {})):
        refused = refusal_of(lambda: binding.check(name, args, store=store, tctx=tctx, made_now=set()))
        assert refused is not None and refused.code == "malformed_request", name
        assert '"platform": "vmware"' in refused.detail["next_step"] and "count_only" not in refused.detail["next_step"]
        assert counted.ref not in refused.message


def test_list_all_after_one_value_is_bound_to_its_object_through_the_whole_turn(turn, world, store, ctx, kit):
    measure = kit.seed_cpu(store, ctx)
    devices = _stand_in(world, "devices")
    relations = _stand_in(world, "relations")
    first, _ = turn("What is the CPU of app01 today?", [
        tool_calls(("search_objects", {"query": "app01"})),
        tool_calls(("read_metrics", {"subject": {"object_ref": "o_1"}, "measure_ref": measure, "period": TODAY})),
        _compose(_value("o_1", "r_1", measure)),
    ])
    assert first["claims"][0]["verification"]["passed"]
    message, model = turn("list all", [
        tool_calls(("devices", {})),
        tool_calls(("relations", {"object_ref": "o_1", "direction": "children"})),
        _compose(_unavailable("unsupported")),
    ])
    assert devices == [] and relations == [{"object_ref": "o_1", "direction": "children"}]
    told = _told(model, 2)
    assert told["code"] == "malformed_request" and "app01" in told["message"]
    assert told["detail"]["subject_refs"] == ["o_1"]
    checks = [step["summary"] for step in message["trace"] if step["kind"] == "check"]
    assert any("stay on what that answer was about" in one for one in checks)


def _count_or_list(tctx, store, args) -> ToolAnswer:
    if not args.get("count_only"):
        return _list_hosts(tctx, store, args)
    ctx = tctx.call
    counted = _vm_count(store, ctx, tctx.now_ms, args["scope"])
    return ToolAnswer(tool="list_objects", refs_out=RefsOut(result_ref=counted.ref),
                      extras={"count": 146, "count_only": True})


def test_list_all_after_a_count_of_a_whole_kind_lists_that_kind_and_nothing_wider(turn, world):
    listed = _stand_in(world, "list_objects", _count_or_list)
    counted = {"scope": {"platform": "vmware", "kind": "vm"}, "count_only": True}
    first, _ = turn("How many VMware VMs are there?", [
        tool_calls(("list_objects", counted)),
        _compose({"kind": "count", "result_refs": ["r_1"]}),
    ])
    assert first["claims"][0]["kind"] == "count"
    _message, model = turn("list all", [
        tool_calls(("list_objects", {"scope": {"kind": "vm"}})),
        tool_calls(("list_objects", {"scope": {"platform": "vmware", "kind": "vm"}})),
        _compose(_unavailable("unsupported")),
    ])
    assert listed == [counted, {"scope": {"platform": "vmware", "kind": "vm"}}]
    told = _told(model, 2)
    assert told["code"] == "malformed_request" and '"platform": "vmware"' in told["detail"]["next_step"]


def test_objects_a_relation_found_under_an_object_the_person_named_are_read_in_the_next_turn(store, ctx, tctx):
    # 4 Oct (container-cloud-0700): the nodes found under SIM - kubernetes, which the person named, were refused
    # after the click that answered the period question
    cluster = _object("o_1", "SIM - kubernetes", kind="cluster")
    node = ObjectRef(ref="o_2", item_id="item-o_2", platform="vmware", kind="node", name="k8s-node-001",
                     verified_by="relation", verified_at=SAMPLE_NOW_MS, status="determined", candidates_found=1,
                     origin=Origin(turn_seq=1, how="relation_of", phrase=None, from_ref="o_1"))
    _hold(store, ctx, cluster, node)
    state = working_state([], turn_seq=2, objects=[cluster, node])
    binding = TurnBinding("today so far", state, turn_seq=2)
    binding.check("read_series", {"subject": {"object_refs": ["o_2"]}, "measure_ref": "m_1", "period": TODAY},
                  store=store, tctx=tctx, made_now=set())
