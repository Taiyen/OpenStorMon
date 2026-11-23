"""A measure found for an earlier question is read in a later turn only when that turn looked it up again, or when
the read carries the last answer's measure (dbcc6a03 turn 3: "show all totals under eu-central-1" read CPU Cores
Available, found two turns before, without a lookup)."""

from __future__ import annotations

from typing import Any

import pytest

from pyxbotagent.agent.loop import TurnBinding
from pyxbotagent.core.envelope import ToolAnswer
from pyxbotagent.core.errors import Refusal
from pyxbotagent.core.model import Grain
from pyxbotagent.core.refs import (Freshness, MeasureOrigin, MeasureRef, Recipe, Result, Subject, pending_data)
from pyxbotagent.core.threads import Focus, WorkingState
from pyxbotagent.tools.registry import ToolOutcome

EC2 = {"class": "cloud", "platform": "aws", "kind": "ec2"}
LATEST = {"kind": "latest"}


def measure(store, ctx, label: str, *, turn_seq: int = 1, offered_under: str | None = None) -> str:
    ref = store.allocate_ref(ctx, "m")
    store.put_measure_ref(ctx, MeasureRef(ref=ref, measure_kind="metric", grain=Grain(platform="aws", kind="ec2"),
                                          key=label.replace(" ", ""), label=label, source="ng-metadata",
                                          origin=MeasureOrigin(turn_seq=turn_seq, how="capabilities",
                                                               offered_under=offered_under)))
    return ref


def read(ref: str, **more: Any) -> dict[str, Any]:
    return {"subject": {"scope": EC2}, "measure_ref": ref, "period": LATEST, **more}


def binding(read_last: tuple[str, ...] = (), *, turn_seq: int = 3, sentence: str = "show all totals under it",
            **more: Any) -> TurnBinding:
    state = WorkingState(turn_seq=turn_seq, focus=Focus("none"), measure_refs=read_last)
    return TurnBinding(sentence, state, turn_seq=turn_seq, read_last=read_last, **more)


def refused(gate: TurnBinding, args: dict[str, Any], store, tctx) -> Refusal:
    with pytest.raises(Refusal) as caught:
        gate.check("read_metrics", args, store=store, tctx=tctx, made_now=set())
    return caught.value


def passes(gate: TurnBinding, args: dict[str, Any], store, tctx) -> list[str]:
    gate.check("read_metrics", args, store=store, tctx=tctx, made_now=set())
    return gate.carried_in(args)


def offer(tool: str, extras: dict[str, Any] | None = None, **summary: Any) -> ToolOutcome:
    return ToolOutcome(tool=tool, answer=ToolAnswer(tool=tool, summary=summary, extras=extras or {}), refusal=None)


def offered(*refs: str) -> dict[str, Any]:
    return {"measures": [{"ref": ref, "label": ref, "unit": None, "measure_kind": "metric", "family": None}
                         for ref in refs]}


def test_the_last_answers_measure_is_read_without_a_refusal_and_marked_carried(store, ctx, tctx):
    # the cheaper gate: Haiku sent it again anyway, so the answer's line is the safeguard, not a refusal
    cores = measure(store, ctx, "CPU Cores Available")
    for sent in (read(cores), read(cores, carried=True)):
        assert passes(binding((cores,)), sent, store, tctx) == [cores]


def test_an_older_measure_is_refused_once_before_the_tool_runs_carried_or_not(store, ctx, tctx):
    cores, memory = measure(store, ctx, "CPU Cores Available"), measure(store, ctx, "Memory")
    gate = binding((cores,))
    # a measure an earlier offer listed but the last answer did not read: the sentence's words are looked up
    told = refused(gate, read(memory, carried=True), store, tctx)
    assert told.code == "malformed_request" and told.detail["measure_refs"] == [memory]
    assert "carried: true keeps only a measure the last answer read" in told.detail["next_step"]
    assert "not read by the last answer" in told.message and "find_concepts" in told.detail["next_step"]
    # sent again as it was, it passes, carried: its answer says so
    assert passes(gate, read(memory), store, tctx) == [memory]


def test_a_measure_a_lookup_of_this_turn_offered_is_read_as_found(store, ctx, tctx):
    # capabilities keeps what its word covered under that word
    cores = measure(store, ctx, "CPU Cores Available", offered_under="cores")
    assert passes(binding((cores,)), read(cores), store, tctx) == [cores]
    gate = binding((cores,), sentence="and its cores?")
    gate.saw({"scope": EC2, "query": "cores"}, offer("capabilities", offered(cores), usual_measure=cores), store,
             tctx)
    assert passes(gate, read(cores), store, tctx) == []


def test_an_offer_whose_word_found_nothing_offers_nothing(store, ctx, tctx):
    # dbcc6a03 replayed: 'totals' matched nothing and the whole offer came back with the old measure in it
    cores = measure(store, ctx, "CPU Cores Available", offered_under="cpu")
    for args in ({"scope": EC2, "query": "totals"}, {"scope": EC2}):
        gate = binding()
        gate.saw(args, offer("capabilities", offered(cores)), store, tctx)
        assert refused(gate, read(cores), store, tctx).detail["measure_refs"] == [cores]
    gate = binding()
    gate.saw({"words": ["totals"]}, offer("find_concepts", {"candidates": [{"ref": cores}]}, matched=False,
                                          words=["totals"]), store, tctx)
    assert refused(gate, read(cores), store, tctx).detail["measure_refs"] == [cores]


def test_the_last_answers_measure_looked_up_by_words_the_person_did_not_say_stays_carried(store, ctx, tctx):
    # smoke after the review: "show all totals under eu-central-1" looked up 'cpu cores available' itself
    cores = measure(store, ctx, "CPU Cores Available", offered_under="cpu cores available")
    gate = binding((cores,), sentence="show all totals under eu-central-1")
    gate.saw({"scope": EC2, "query": "cpu cores available"}, offer("capabilities", offered(cores)), store, tctx)
    assert passes(gate, read(cores), store, tctx) == [cores]
    # the person's own word looked up: found for this question
    gate = binding((cores,), sentence="and the cpu cores available under eu-central-1?")
    gate.saw({"scope": EC2, "query": "cpu cores available"}, offer("capabilities", offered(cores)), store, tctx)
    assert passes(gate, read(cores), store, tctx) == []


def test_a_match_of_find_concepts_is_an_offer(store, ctx, tctx):
    cores = measure(store, ctx, "CPU Cores Available")
    gate = binding((cores,), sentence="and its cores?")
    gate.saw({"words": ["cores"]}, offer("find_concepts", {"candidates": [{"ref": cores}]}, matched=True,
                                         words=["cores"]), store, tctx)
    assert passes(gate, read(cores), store, tctx) == []


def test_a_read_naming_measures_back_offers_none_of_them(store, ctx, tctx):
    cores, beside = measure(store, ctx, "CPU Cores Available"), measure(store, ctx, "CPU Cores Used")
    gate = binding((cores,))
    # a read's answer names its own measure and what NG shows beside it; the turn looked neither up
    gate.saw(read(cores), offer("read_metrics", measure_refs=[cores, beside]), store, tctx)
    assert passes(gate, read(cores), store, tctx) == [cores]
    assert refused(gate, read(beside), store, tctx).detail["measure_refs"] == [beside]


@pytest.mark.parametrize("tool", ["reload_result", "read_result", "pick_from_result"])
def test_an_earlier_result_shown_again_offers_nothing(store, ctx, tctx, tool):
    cores = measure(store, ctx, "CPU Cores Available")
    gate = binding((cores,))
    # dbcc6a03 replayed: the last answer's read was reloaded, then its measure read over another scope
    gate.saw({"result_ref": "r_3"}, offer(tool, measure_refs=[cores]), store, tctx)
    assert passes(gate, read(cores), store, tctx) == [cores]


def test_a_measure_named_by_a_refusals_call_put_right_is_offered(store, ctx, tctx):
    usage, variant = measure(store, ctx, "CPU"), measure(store, ctx, "CPU Avg", turn_seq=3)
    gate = binding()
    told = Refusal("unknown_measure", "CPU Avg is NG's own metric, not the avg of CPU.",
                   detail={"retry_with": read(usage, values="avg")})
    gate.saw(read(variant), ToolOutcome(tool="read_metrics", answer=None, refusal=told.body(tool="read_metrics")),
             store, tctx)
    assert passes(gate, read(usage, values="avg"), store, tctx) == []


def test_a_measure_made_in_this_turn_or_the_turn_asked_is_its_own(store, ctx, tctx):
    asked_turn = measure(store, ctx, "Throughput", turn_seq=2)
    older = measure(store, ctx, "Latency", turn_seq=1)
    gate = binding(turn_seq=3, answering=2)
    assert passes(gate, read(asked_turn), store, tctx) == []
    assert refused(gate, read(older), store, tctx).detail["measure_refs"] == [older]


def test_a_click_on_a_measure_the_question_offered_reads_it(store, ctx, tctx):
    picked, other = measure(store, ctx, "CPU in cores"), measure(store, ctx, "CPU in Hz")
    gate = binding(turn_seq=3, answering=2, asked_measures=[picked, "o_1"])
    assert passes(gate, read(picked), store, tctx) == []
    assert refused(gate, read(other), store, tctx).detail["measure_refs"] == [other]


def test_more_of_a_value_reads_the_last_answers_measure_again_as_it_was(store, ctx, tctx, clock):
    cores = measure(store, ctx, "CPU Cores Available")
    now = clock()
    total = Result(ref="r_4", tool="read_metrics", recipe=Recipe(tool="read_metrics", args=read(cores)),
                   subject=Subject(scope=EC2, measure_refs=[cores]), shape="rows", complete=True,
                   freshness=Freshness(read_at=now), data=pending_data(now), created_at=now)
    gate = binding((cores,), sentence="show all", rested_on=[total])
    assert gate.nothing_to_page
    # the binding keeps such a sentence on the last answer's reads: their measure is no new question's
    assert passes(gate, read(cores), store, tctx) == []


def test_finding_tools_and_measures_unknown_to_the_thread_are_left_to_the_tools(store, ctx, tctx):
    gate = binding()
    gate.check("capabilities", {"scope": EC2, "query": "total"}, store=store, tctx=tctx, made_now=set())
    # m_9 is held by no one: the tool says so itself
    assert passes(gate, read("m_9"), store, tctx) == []


def test_show_all_sent_with_carried_passes_as_without_it(store, ctx, tctx, clock):
    # the working state tells the model to mark the read; the binding of "show all" compares it without the mark
    cores = measure(store, ctx, "CPU Cores Available")
    now = clock()
    total = Result(ref="r_4", tool="read_metrics", recipe=Recipe(tool="read_metrics", args=read(cores)),
                   subject=Subject(scope=EC2, measure_refs=[cores]), shape="rows", complete=True,
                   freshness=Freshness(read_at=now), data=pending_data(now), created_at=now)
    for sent in (read(cores, carried=True), read(cores)):
        gate = binding((cores,), sentence="show all", rested_on=[total])
        assert passes(gate, sent, store, tctx) == []
    gate = binding((cores,), sentence="show all", rested_on=[total])
    gate.check("read_metrics", read(cores), store=store, tctx=tctx, made_now=set(), carries=True)


def test_a_reply_typed_to_the_chats_question_reads_its_measures_and_says_so(store, ctx, tctx):
    asked_for = measure(store, ctx, "CPU", turn_seq=2)
    before = measure(store, ctx, "Memory", turn_seq=1)
    other = measure(store, ctx, "Disk", turn_seq=1)
    option = measure(store, ctx, "CPU cores", turn_seq=1)
    gate = binding(turn_seq=3, asked_in=2, asked_over=[before], asked_measures=[option])
    # found for the question asked, or read by the answer before it: no refusal, said as taken from it
    assert passes(gate, read(asked_for), store, tctx) == [asked_for]
    assert passes(gate, read(before), store, tctx) == [before]
    assert {asked_for, before} <= gate.previous
    # the option the question offered is the person's own choice; anything else is refused once
    assert passes(gate, read(option), store, tctx) == []
    assert refused(gate, read(other), store, tctx).detail["measure_refs"] == [other]
